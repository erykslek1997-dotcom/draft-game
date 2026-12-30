import type { PlayerSpan, Position } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { peakDraftPool } from './peakDraftPool';
import { draftPool } from '../data/draftPool';
import { draftTeamNames } from './teamNames';
import {
  STARTER_SLOTS,
  TEAM_COUNT,
  totalFga,
  buildCheapestLookup,
  canFillFromLookup,
  MARGIN_PER_CONTENDING_TEAM,
  isRealPositionFit,
  positionFitMultiplier,
  type CheapestLookup,
} from './positions';
import { pickForAi, type AiDraftRuleset } from './aiDrafter';
import { bestPrimaryAssignment } from './rotation';
import { forgetLeaguePlans, leagueSearch, type LeagueTurn } from './leagueAi';
import { effectiveTalent } from './grades';
import { mulberry32, mixSeed, randomSeed } from './rng';
import { dailyRuleBlocks } from './dailyDraft';
import { MINI_ONE_FROM, type DailyRule } from '../dailyDraftDay';
import type { DraftHistoryEntry, Team, Rotation, SlotAssignment } from './types';

/**
 * "Szybka 5" (Quick 5) — 2026-09-11, user's own spec: "normalny 16 drużynowy draft, tylko
 * starting 5... Mini-draft: wybierasz 5 graczy (nie 9), bez etapu budowania rotacji/minut — od
 * razu wynik... pełny draft (kolejne piki, reagowanie na to co bierze AI) zamiast statycznej
 * łamigłówki z gotową pulą kandydatów." A real sequential 16-team draft, same AI reacting pick
 * by pick — just 5 rounds instead of 9, no bench, and a 70-shot cap (hand-estimated start,
 * "tuned not derived" the same way the real 100.9 cap started) instead of 100.9.
 *
 * Deliberately a SEPARATE, self-contained module rather than parameterizing `draft.ts` itself —
 * user's explicit choice (AskUserQuestion): "Osobna, lekka kopia silnika draftu" over "pełna
 * parametryzacja głównego silnika", specifically to keep zero risk to the real 9-man/100.9-cap
 * engine (`draft.ts`, `positions.ts`, `DraftBoard.tsx`, `RotationBuilder.tsx`, `GameShell.tsx` are
 * all untouched by this file). The one piece that genuinely IS reused, not forked, is the AI pick
 * logic itself (`pickForAi`) — see aiDrafter.ts's own `AiDraftRuleset` docstring for why that one
 * function became parameterizable instead of duplicated.
 */

const QUICK_ROSTER_SIZE = STARTER_SLOTS.length; // 5 — no bench slots at all
export const QUICK_ROUNDS = QUICK_ROSTER_SIZE;
const QUICK_CAP_LIMIT = 70;

/** The AI's ruleset for this draft's cap (a daily may set its own). */
const rulesetFor = (state: QuickDraftState): AiDraftRuleset => ({ rosterSize: QUICK_ROSTER_SIZE, capLimit: state.capLimit });

/**
 * 2026-09-11, user's own steer (three asks at once): "ograniczamy do najlepszego sezonu... gracz
 * nie wybiera sezonu, tylko gracza" — one card per player, no span/season choice at all — and
 * "mniejsza liczba graczy (16 x 5)... realnie potrzebujemy 80, więc niech AI draftuje w mniejszej
 * puli, dla użytkownika może zostać więcej." Two separate pools follow from that:
 *
 * `players` (the full candidate universe, ~1223) is `peakDraftPool` — NOT `activeDraftPool`
 * (draft.ts's own 9-man pool, `leanDraftPool`, one-or-many spans per player depending on FGA).
 * `peakDraftPool` already gives exactly one (real, tier-capped-peak) span per player — matches
 * "player, not season" at the DATA level, not just the UI, and is what the human's own board
 * (QuickFive.tsx) shows in full.
 *
 * `AI_POOL` is a further-curated subset for the 15 CPU teams' own picks only — top
 * `AI_POOL_PER_POSITION` players per position by `effectiveTalent`, not the full ~1223. 80 total
 * roster slots exist (16 x 5), so the full pool is real overkill for what the AI actually needs;
 * a smaller pool is both cheaper (less work per `pickForAi` candidate scan, called up to 75 times
 * per draft) and keeps the CPU picks concentrated among recognizable names instead of reaching
 * arbitrarily deep into the database. Sized well above the bare 80-slot minimum (5 positions x 60
 * = up to 300) so there's real redundancy left for the positional-coverage guard below to work
 * with — a pool sized at exactly the 80-slot minimum would starve that guard almost immediately.
 * The human's own turn is NEVER restricted to `AI_POOL` — same "FULL BOARD FOR HUMAN" philosophy
 * as the shots-cap legality checks.
 */
const AI_POOL_PER_POSITION = 60;

const players = peakDraftPool;
const playersById = new Map<string, PlayerSpan>(players.map((p) => [p.id, p]));
// 2026-10-16, the daily drafts: when the day's rule rules out a player's best years (a decade, a
// second MVP-tier player), you may take him in other years — so every window can be picked, and
// drafting one takes all of his.
const allSpansById = new Map<string, PlayerSpan>(draftPool.map((p) => [p.id, p]));
const spanFor = (id: string) => playersById.get(id) ?? allSpansById.get(id);
const spansByNormalizedName = new Map<string, PlayerSpan[]>();
for (const p of draftPool) {
  const key = normalizePlayerName(p.playerName);
  const arr = spansByNormalizedName.get(key);
  if (arr) arr.push(p);
  else spansByNormalizedName.set(key, [p]);
}

const aiPool: PlayerSpan[] = (() => {
  const byPosition = new Map<Position, PlayerSpan[]>();
  for (const p of players) {
    const arr = byPosition.get(p.primaryPosition);
    if (arr) arr.push(p);
    else byPosition.set(p.primaryPosition, [p]);
  }
  const out: PlayerSpan[] = [];
  for (const list of byPosition.values()) {
    out.push(...list.sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).slice(0, AI_POOL_PER_POSITION));
  }
  return out;
})();
const aiPoolIds = new Set(aiPool.map((p) => p.id));

export interface QuickDraftState {
  teams: Team[];
  draftedIds: Set<string>;
  round: number; // 0-indexed
  pickInRound: number; // 0-indexed
  complete: boolean;
  history: DraftHistoryEntry[];
  seed: number;
  /** Every team's cap — `QUICK_CAP_LIMIT`, or the day's in a daily (2026-10-16). */
  capLimit: number;
  /** The day's rule in a daily — the human team's only; the CPU drafts from the whole pool. */
  dailyRule?: DailyRule;
  /** The daily's date (YYYY-MM-DD). */
  dailyDay?: string;
  /** A Duel's small board (2026-11-12): only these players can be drafted. */
  pool?: Set<string>;
  /** Your league (leagues.ts): the rivals draft with leagueAi.ts. Unset in the dailies and the online rooms. */
  league?: number;
  /** A friend's board or the same one again: it doesn't move you on the ladder. */
  unranked?: boolean;
}

/**
 * The Duel's board (2026-11-12, the user: 90 players, "3 elite, 3 ok, 3 tanich" per tier): 18 a
 * position from the seed — six elite (the position's top 15), six solid (its next 60) and six cheap
 * (9 caps or less) — one season per player.
 */
const DUEL_PER_TIER = 6;
const DUEL_ELITE_TOP = 15;
const DUEL_SOLID_TOP = 75;
const DUEL_CHEAP_MAX = 9;
export function duelPool(seed: number): Set<string> {
  const rng = mulberry32(mixSeed(seed, 7));
  const ids = new Set<string>();
  const names = new Set<string>();
  const pick = (list: PlayerSpan[]) => {
    const copy = list.filter((p) => !names.has(p.playerName));
    for (let n = 0; n < DUEL_PER_TIER && copy.length; n++) {
      const p = copy.splice(Math.floor(rng() * copy.length), 1)[0];
      if (names.has(p.playerName)) {
        n--;
        continue;
      }
      names.add(p.playerName);
      ids.add(p.id);
    }
  };
  for (const pos of STARTER_SLOTS) {
    const ranked = players.filter((p) => p.primaryPosition === pos).sort((x, y) => effectiveTalent(y) - effectiveTalent(x));
    pick(ranked.slice(0, DUEL_ELITE_TOP));
    pick(ranked.slice(DUEL_ELITE_TOP, DUEL_SOLID_TOP));
    pick(ranked.filter((p) => p.fga <= DUEL_CHEAP_MAX).slice(0, 120));
  }
  return ids;
}

const availableCache = new WeakMap<QuickDraftState, PlayerSpan[]>();
const lookupCache = new WeakMap<QuickDraftState, CheapestLookup>();
const deadEndCache = new WeakMap<QuickDraftState, boolean>();
const noCapLegalCache = new WeakMap<QuickDraftState, boolean>();

/** Same slot/name-assignment shape as `draft.ts`'s `createInitialTeams`, kept in sync deliberately
 * (a real duplicate, not imported — that function is 9-man/100.9-cap `DraftState`-shaped, this one
 * is `QuickDraftState`-shaped; they'd need a shared generic to actually merge, not worth it for
 * ~15 lines). */
function createInitialTeams(humanTeamName: string | undefined, rng: () => number): Team[] {
  const humanIndex = Math.floor(rng() * TEAM_COUNT);
  const trimmedHumanName = humanTeamName?.trim();
  const names = draftTeamNames(TEAM_COUNT, rng, trimmedHumanName);
  if (trimmedHumanName) names[humanIndex] = trimmedHumanName;
  const teams: Team[] = [];
  for (let i = 0; i < TEAM_COUNT; i++) {
    teams.push({ id: `t${i}`, name: names[i], draftSlot: i + 1, isHuman: i === humanIndex, roster: [], rotation: null });
  }
  return teams;
}

export function createQuickDraft(
  humanTeamName?: string,
  seed: number = randomSeed(),
  daily?: { cap: number; rule: DailyRule; day?: string },
): QuickDraftState {
  if (import.meta.env?.DEV) {
    // eslint-disable-next-line no-console
    console.info(`[quickDraft] seed ${seed}`);
  }
  return {
    teams: createInitialTeams(humanTeamName, mulberry32(mixSeed(seed, 0))),
    draftedIds: new Set(),
    round: 0,
    pickInRound: 0,
    complete: false,
    history: [],
    seed,
    capLimit: daily?.cap ?? QUICK_CAP_LIMIT,
    dailyRule: daily && daily.rule.kind !== 'open' ? daily.rule : undefined,
    ...(daily?.day ? { dailyDay: daily.day } : {}),
  };
}

/** Whether today's rule keeps `player` from the team on the clock (the human team only), or his position is taken. */
function ruleBlocks(state: QuickDraftState, player: PlayerSpan): boolean {
  const team = state.teams[currentTeamIndex(state)];
  return (team.isHuman && dailyRuleBlocks(state.dailyRule, player, team.roster)) || quickPositionFull(state, team, player.primaryPosition);
}

/**
 * 2026-12-30 (the user: "tak, dodaj limit w Mini Draft", after a player took four centers in a daily): one player at a
 * position, as the pre-game says ("until you have a starter at every position"). The Duel keeps its free five, and a
 * daily already under way its old rules.
 */
export const onePerPosition = (state: QuickDraftState): boolean => !state.pool && (!state.dailyDay || state.dailyDay >= MINI_ONE_FROM);
const heldAt = (team: Team, pos: Position) => team.roster.filter((p) => p.primaryPosition === pos).length;
export function quickPositionFull(state: QuickDraftState, team: Team, pos: Position): boolean {
  if (!onePerPosition(state)) return false;
  const here = heldAt(team, pos);
  return here > 0 && here >= (team.isHuman && state.dailyRule ? ruleDayLimit(state, team) : 1);
}

/** Cheapest first, one entry a name and position: whom `team` could still take today. */
const openCache = new WeakMap<QuickDraftState, Map<string, { name: string; fga: number; pos: Position }[]>>();
function openTo(state: QuickDraftState, team: Team): { name: string; fga: number; pos: Position }[] {
  const ruled = team.isHuman && !!state.dailyRule, key = ruled ? team.id : '';
  let byTeam = openCache.get(state);
  if (!byTeam) openCache.set(state, (byTeam = new Map()));
  let list = byTeam.get(key);
  if (!list) {
    list = availablePlayers(state)
      .filter((p) => !ruled || !dailyRuleBlocks(state.dailyRule, p, team.roster))
      .map((p) => ({ name: normalizePlayerName(p.playerName), fga: p.fga, pos: p.primaryPosition }))
      .sort((a, b) => a.fga - b.fga);
    byTeam.set(key, list);
  }
  return list;
}

/** What the rest of the five costs at the cheapest after `picked`: one at every open position, and on a day whose rule leaves nobody there, anybody else it lets in. Infinity when there aren't enough. */
function positionReserve(state: QuickDraftState, team: Team, picked: { name: string; pos: Position }): number {
  const open = new Set(STARTER_SLOTS.filter((pos) => pos !== picked.pos && heldAt(team, pos) === 0));
  let left = QUICK_ROSTER_SIZE - team.roster.length - 1, sum = 0;
  const taken = new Set([picked.name]);
  for (const onlyOpen of team.isHuman && state.dailyRule ? [true, false] : [true]) {
    for (const e of openTo(state, team)) {
      if (left <= 0) return sum;
      if (taken.has(e.name) || (onlyOpen && !open.has(e.pos))) continue;
      if (onlyOpen) open.delete(e.pos);
      taken.add(e.name);
      sum += e.fga;
      left--;
    }
  }
  return left > 0 ? Infinity : sum;
}
const marginFor = (state: QuickDraftState, slots: number) => MARGIN_PER_CONTENDING_TEAM * (state.teams.length - 1) * slots;

/** How many you may have at a position on a day with a rule: one, but a rule can leave nobody for a spot (Villains has no shooting guard), and then two, and more only if two isn't enough. */
const ruleDayLimitCache = new WeakMap<QuickDraftState, number>();
function ruleDayLimit(state: QuickDraftState, team: Team): number {
  let limit = ruleDayLimitCache.get(state);
  if (limit === undefined) {
    const capLeft = state.capLimit - totalFga(team.roster.map((p) => p.fga)), after = QUICK_ROSTER_SIZE - team.roster.length - 1;
    const fits = openTo(state, team).filter((e) => e.fga <= capLeft + 1e-9);
    limit = 1;
    while (limit < QUICK_ROSTER_SIZE && !fits.some((e) => heldAt(team, e.pos) < limit! && (after <= 0 || positionReserve(state, team, e) <= capLeft - e.fga - marginFor(state, after) + 1e-9))) limit++;
    ruleDayLimitCache.set(state, limit);
  }
  return limit;
}

/**
 * The years you may take a player in today when the rule rules out his best ones (a decade, a
 * second MVP-tier player): his best other window the rule allows — `null` when none does (a
 * franchise block covers his whole career) or the rule doesn't touch him.
 */
export function quickDailyAlternative(state: QuickDraftState, playerId: string): PlayerSpan | null {
  const player = spanFor(playerId);
  const rule = state.dailyRule;
  if (!player || !rule) return null;
  const you = state.teams.find((t) => t.isHuman)!, roster = you.roster;
  if (!dailyRuleBlocks(rule, player, roster)) return null;
  const allowed = (spansByNormalizedName.get(normalizePlayerName(player.playerName)) ?? []).filter((s) => !dailyRuleBlocks(rule, s, roster));
  // Years at a position you still need come before years at one you have.
  const fits = allowed.filter((s) => !quickPositionFull(state, you, s.primaryPosition));
  const others = fits.length ? fits : allowed;
  return others.length ? others.reduce((best, s) => (effectiveTalent(s) > effectiveTalent(best) ? s : best)) : null;
}

/** Today's rule keeps this player from you (a daily, on your pick). */
export function isQuickRuleBlocked(state: QuickDraftState, playerId: string): boolean {
  const player = spanFor(playerId);
  return !!player && !!state.dailyRule && dailyRuleBlocks(state.dailyRule, player, state.teams.find((t) => t.isHuman)!.roster);
}

export function snakeOrderIndex(round: number, pickInRound: number): number {
  return round % 2 === 0 ? pickInRound : TEAM_COUNT - 1 - pickInRound;
}

export function currentTeamIndex(state: QuickDraftState): number {
  const n = state.teams.length;
  return state.round % 2 === 0 ? state.pickInRound : n - 1 - state.pickInRound;
}

export function availablePlayers(state: QuickDraftState): PlayerSpan[] {
  let cached = availableCache.get(state);
  if (!cached) {
    cached = players.filter((p) => !state.draftedIds.has(p.id) && (!state.pool || state.pool.has(p.id)));
    availableCache.set(state, cached);
  }
  return cached;
}

function getCheapestLookup(state: QuickDraftState): CheapestLookup {
  let cached = lookupCache.get(state);
  if (!cached) {
    cached = buildCheapestLookup(availablePlayers(state));
    lookupCache.set(state, cached);
  }
  return cached;
}

function advance(state: QuickDraftState): QuickDraftState {
  let { round, pickInRound } = state;
  pickInRound += 1;
  if (pickInRound >= state.teams.length) {
    pickInRound = 0;
    round += 1;
  }
  const complete = round >= QUICK_ROUNDS;
  return { ...state, round, pickInRound, complete };
}

function isCapLegal(currentFgas: number[], candidateFga: number, cap: number): boolean {
  return totalFga([...currentFgas, candidateFga]) <= cap;
}

/** Same three-tier shape as `draft.ts`'s `isPickLegal` — full "can you still fill the five?"
 * lookahead for every team, degrading to plain cap-legal, then a last-resort cheapest-available
 * escape hatch. 2026-09-24: the human used to skip the lookahead here too (same change as
 * draft.ts's `strictPickLegal`) — three ~20-shot stars left ~10 shots for two picks and a board
 * of greyed-out cards; `quickPickBudget` below is what the UI shows so the rule is visible. */
function strictPickLegal(state: QuickDraftState, playerId: string): boolean {
  const player = spanFor(playerId);
  if (!player || state.draftedIds.has(playerId)) return false;
  if (ruleBlocks(state, player)) return false;

  const team = state.teams[currentTeamIndex(state)];
  const currentFgas = team.roster.map((p) => p.fga);
  if (!isCapLegal(currentFgas, player.fga, state.capLimit)) return false;

  const slotsLeftAfterPick = QUICK_ROSTER_SIZE - team.roster.length - 1;
  if (slotsLeftAfterPick === 0) return true;

  const capRemainingAfterPick = state.capLimit - totalFga([...currentFgas, player.fga]);
  const lookup = getCheapestLookup(state);
  const name = normalizePlayerName(player.playerName);
  if (!canFillFromLookup(lookup, slotsLeftAfterPick, capRemainingAfterPick, name)) return false;
  return !onePerPosition(state) || positionReserve(state, team, { name, pos: player.primaryPosition }) <= capRemainingAfterPick - marginFor(state, slotsLeftAfterPick) + 1e-9;
}

function strictCheckIsDeadEnd(state: QuickDraftState): boolean {
  let cached = deadEndCache.get(state);
  if (cached === undefined) {
    cached = availablePlayers(state).every((p) => !strictPickLegal(state, p.id));
    deadEndCache.set(state, cached);
  }
  return cached;
}

function noCapLegalPickExists(state: QuickDraftState): boolean {
  let cached = noCapLegalCache.get(state);
  if (cached === undefined) {
    const team = state.teams[currentTeamIndex(state)];
    const currentFgas = team.roster.map((p) => p.fga);
    cached = availablePlayers(state).every((p) => ruleBlocks(state, p) || !isCapLegal(currentFgas, p.fga, state.capLimit));
    noCapLegalCache.set(state, cached);
  }
  return cached;
}

export function isQuickPickLegal(state: QuickDraftState, playerId: string): boolean {
  if (state.complete) return false;
  const player = spanFor(playerId);
  if (!player || state.draftedIds.has(playerId)) return false;
  if (ruleBlocks(state, player)) return false;

  if (strictPickLegal(state, playerId)) return true;

  const team = state.teams[currentTeamIndex(state)];
  const currentFgas = team.roster.map((p) => p.fga);
  if (isCapLegal(currentFgas, player.fga, state.capLimit)) return strictCheckIsDeadEnd(state);

  if (!noCapLegalPickExists(state)) return false;
  const cheapestAvailable = [...availablePlayers(state)].filter((p) => !ruleBlocks(state, p)).sort((a, b) => a.fga - b.fga)[0];
  return cheapestAvailable?.id === playerId;
}

/** `draft.ts`'s `pickBudget`, for the 5-round / 70-shot Quick 5 draft. */
export interface QuickPickBudget {
  capLeft: number;
  slotsLeft: number;
  reserved: number;
  maxThisPick: number;
}

export function quickPickBudget(state: QuickDraftState, team: Team = state.teams[currentTeamIndex(state)]): QuickPickBudget {
  const capLeft = state.capLimit - totalFga(team.roster.map((p) => p.fga));
  const slotsLeft = Math.max(0, QUICK_ROSTER_SIZE - team.roster.length);
  const slotsAfter = Math.max(0, slotsLeft - 1);
  let reserved = 0;
  if (slotsAfter > 0) {
    const { sorted } = getCheapestLookup(state);
    for (let i = 0; i < slotsAfter && i < sorted.length; i++) reserved += sorted[i].fga;
    // One at a position: the cheapest way to fill the other spots, with this pick where it leaves the least to set aside.
    if (onePerPosition(state)) {
      const open = STARTER_SLOTS.filter((pos) => heldAt(team, pos) === 0);
      if (open.length) reserved = Math.max(reserved, Math.min(...open.map((pos) => positionReserve(state, team, { name: '', pos }))));
    }
    reserved += marginFor(state, slotsAfter);
  }
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return { capLeft: round1(capLeft), slotsLeft, reserved: round1(reserved), maxThisPick: round1(Math.max(0, capLeft - reserved)) };
}

/** Why `playerId` can't be drafted right now, for button tooltips — `null` when it can. */
export function quickPickBlockReason(state: QuickDraftState, playerId: string): 'cap' | 'reserve' | 'rule' | 'position' | null {
  if (isQuickPickLegal(state, playerId)) return null;
  const player = spanFor(playerId);
  if (!player) return 'cap';
  const team = state.teams[currentTeamIndex(state)];
  if (quickPositionFull(state, team, player.primaryPosition)) return 'position';
  if (ruleBlocks(state, player)) return 'rule';
  return isCapLegal(team.roster.map((p) => p.fga), player.fga, state.capLimit) ? 'reserve' : 'cap';
}

export function makeQuickPick(state: QuickDraftState, playerId: string): QuickDraftState {
  if (!isQuickPickLegal(state, playerId)) return state;

  const teamIdx = currentTeamIndex(state);
  const team = state.teams[teamIdx];
  const player = spanFor(playerId)!;

  const draftedIds = new Set(state.draftedIds);
  const siblings = spansByNormalizedName.get(normalizePlayerName(player.playerName)) ?? [player];
  for (const p of siblings) draftedIds.add(p.id);

  const teams = state.teams.map((t, i) => (i === teamIdx ? { ...t, roster: [...t.roster, player] } : t));
  const pickNumber = state.round * state.teams.length + state.pickInRound + 1;
  const history = [...state.history, { pickNumber, teamId: team.id, playerId: player.id }];

  return advance({ ...state, teams, draftedIds, history });
}

/** Slots `bestPrimaryAssignment` itself would currently leave empty given this partial roster —
 * NOT the same as "no player has real fit here": a per-slot existence check isn't enough, since
 * two players can each individually fit a slot but the actual optimal one-to-one assignment still
 * can't cover both simultaneously (a real bipartite-matching subtlety a naive per-slot check
 * missed in testing — half of all CPU fives still finished with a gap even after the first,
 * per-slot-only version of this guard). Reusing the real search directly instead of re-deriving a
 * simpler approximation of it is what makes this check trustworthy. */
function openSlots(roster: PlayerSpan[]): typeof STARTER_SLOTS {
  const { assignment } = bestPrimaryAssignment(roster);
  return STARTER_SLOTS.filter((slot) => !assignment[slot]);
}

/**
 * 2026-09-11: a 5-round draft is short enough that `pickForAi`'s normal (heavily weighted, not
 * guaranteed) positional-need scoring left roughly half of all CPU fives with an uncovered slot
 * in testing (two SGs and no SF, say) — the extra rounds a 9-man draft has to eventually correct
 * that don't exist here. Rather than touch `pickForAi`'s shared scoring (used by the real 9-man
 * draft too), this narrows the CANDIDATE POOL a CPU team's pick is chosen from toward its own
 * still-open slots whenever any remain.
 *
 * 2026-09-11 CORRECTION (code review caught this — see the review notes, not left silently fixed):
 * the original condition here was `gaps.length >= picksLeftForTeam - 1`, written to fire only "at
 * (or one pick before) the exact tipping point." That was based on a wrong mental model — for a
 * bare 5-slot/5-pick roster, `openSlots` (a real bipartite matching) can never cover MORE slots
 * than players drafted, so `gaps.length >= picksLeftForTeam` is a mathematical invariant, true on
 * EVERY pick, not a threshold that gets crossed near the end. The old condition was therefore a
 * tautology — always true — so simplified to what it actually was doing: lock toward open slots
 * whenever any exist (`gaps.length > 0`), full stop. In practice this locks on nearly every CPU
 * pick, which is why it measured out to a real ~50%->~8% gap-rate improvement in testing — it just
 * wasn't the rare, late-only guard the old comment claimed.
 *
 * A SECOND, more serious bug shipped alongside the first: the fallback tiers below (`legal`, the
 * final exhaustive loop) reused this same narrowed `available` instead of falling back to the full
 * pool the way `draft.ts`'s own `resolveAutomatedPick` always does. If every locked (position-
 * fitting) candidate happened to be cap-illegal while some off-position player was the true
 * cheapest player left, `isQuickPickLegal`'s own last-resort tier (which requires the GLOBAL
 * cheapest, not just cheapest-among-locked) could never be satisfied from a pool that excluded
 * that player — `resolveAutomatedPick` would return null forever for that team's turn, permanently
 * stalling both the live auto-play effect and Auto-finish (its loop breaks on a null result) with
 * no recovery but abandoning the draft. Fixed: the narrowed pool is used ONLY for the first
 * (preferred) attempt; both fallback tiers now always re-widen to the true full `availablePlayers`,
 * exactly mirroring `draft.ts`'s own three-tier shape and its "some pick is always possible"
 * guarantee.
 *
 * CPU-only: the human's own turn follows `onePerPosition` instead (since 2026-12-30).
 */
function resolveAutomatedPick(state: QuickDraftState): QuickDraftState | null {
  const teamIdx = currentTeamIndex(state);
  const team = state.teams[teamIdx];
  // Auto-finish (testing) drafts the human team too: it keeps to today's rule like the player must.
  const fullAvailable = (team.isHuman && state.dailyRule) || onePerPosition(state) ? availablePlayers(state).filter((p) => !ruleBlocks(state, p)) : availablePlayers(state);
  if (fullAvailable.length === 0) return null;

  // CPU-only (this function is never called for the human's own turn — see
  // `resolveQuickAiPickIfNeeded`'s own `team.isHuman` guard): the preferred pick is drawn from the
  // curated `aiPool`, not the full board. Falls back to the full pool if the AI pool's own share of
  // what's left is empty (late in a draft, its ~300 players can run out before the full ~1223
  // does) — same "never actually narrower than what's still legal" safety this function's fallback
  // tiers below already guarantee for the position-lock layer.
  const aiAvailable = fullAvailable.filter((p) => aiPoolIds.has(p.id));
  let preferredPool = aiAvailable.length > 0 ? aiAvailable : fullAvailable;

  const gaps = openSlots(team.roster);
  if (gaps.length > 0) {
    // 2026-12-22 (testDailyDraft: 50 of 224 fives with a hole once 2.0 talent reordered the board): a five is judged by its
    // players' PRIMARY positions (`bestPrimaryAssignment`), so the lock reads the primary first; a real secondary fit only
    // when no primary one is left.
    const primary = preferredPool.filter((p) => gaps.includes(p.primaryPosition));
    const locked = primary.length > 0 ? primary : preferredPool.filter((p) => gaps.some((slot) => isRealPositionFit(p, slot)));
    if (locked.length > 0) preferredPool = locked;
  }

  const currentFgas = team.roster.map((p) => p.fga);
  const pickNumber = state.round * state.teams.length + state.pickInRound + 1;
  const rng = mulberry32(mixSeed(state.seed, pickNumber));
  const preferred = pickForAi(team.roster, currentFgas, preferredPool, state.teams.length, pickNumber, rng, rulesetFor(state));
  const preferredState = makeQuickPick(state, preferred.id);
  if (preferredState !== state) return preferredState;

  // Fallback tiers ALWAYS use the true full pool, never `preferredPool` — see this function's own
  // docstring for the stuck-draft bug this fixes.
  const legal = fullAvailable.filter((p) => isQuickPickLegal(state, p.id));
  if (legal.length === 0) return null;

  const fallback = pickForAi(team.roster, currentFgas, legal, state.teams.length, pickNumber, rng, rulesetFor(state));
  const fallbackState = makeQuickPick(state, fallback.id);
  if (fallbackState !== state) return fallbackState;

  for (const player of legal) {
    const next = makeQuickPick(state, player.id);
    if (next !== state) return next;
  }
  return null;
}

/** The same draft with your league's rivals (2026-12-25). */
export function inQuickLeague(state: QuickDraftState, league: number | undefined, unranked = false): QuickDraftState {
  forgetLeaguePlans();
  return league ? { ...state, league, ...(unranked ? { unranked } : {}) } : state;
}

/** `draft.ts`'s `leaguePickSteps` for a five: `next()` until it is done, then the state after the pick. */
export function* quickLeaguePickSteps(state: QuickDraftState): Generator<void, QuickDraftState | null> {
  const teamIdx = currentTeamIndex(state);
  const team = state.teams[teamIdx];
  if (!state.league || state.complete || team.isHuman) return null;
  const n = state.teams.length;
  const made = state.round * n + state.pickInRound;
  const turns: number[] = [];
  for (let k = made; k < QUICK_ROUNDS * n; k++) if ((Math.floor(k / n) % 2 === 0 ? k % n : n - 1 - (k % n)) === teamIdx) turns.push(k - made);
  const turn: LeagueTurn = {
    league: state.league, team, turns, five: true, board: availablePlayers(state), cap: state.capLimit,
    seed: mixSeed(state.seed, 0x1ea000 + made), legal: (p) => isQuickPickLegal(state, p.id),
  };
  const player = yield* leagueSearch(turn);
  const next = player ? makeQuickPick(state, player.id) : state;
  return next !== state ? next : resolveAutomatedPick(state);
}

export function resolveQuickAiPickIfNeeded(state: QuickDraftState): QuickDraftState | null {
  if (state.complete) return null;
  const teamIdx = currentTeamIndex(state);
  const team = state.teams[teamIdx];
  if (team.isHuman) return null;
  if (state.league) {
    const steps = quickLeaguePickSteps(state);
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value;
  }
  return resolveAutomatedPick(state);
}

export function autoFinishQuickDraft(state: QuickDraftState): QuickDraftState {
  let s = state;
  let guard = 0;
  while (!s.complete && guard++ < QUICK_ROUNDS * s.teams.length + 1) {
    const next = resolveAutomatedPick(s);
    if (!next || next === s) break;
    s = next;
  }
  return s;
}

/** Your five so far with one at a position: everybody at his own, a second one (a daily whose rule leaves nobody else) in the open spot he plays best. */
export function fiveSoFar(roster: PlayerSpan[]): Partial<Record<Position, PlayerSpan>> {
  const at: Partial<Record<Position, PlayerSpan>> = {};
  const rest = roster.filter((p) => (at[p.primaryPosition] ? true : ((at[p.primaryPosition] = p), false)));
  for (const p of rest) {
    const open = STARTER_SLOTS.filter((s) => !at[s]).sort((a, b) => positionFitMultiplier(p, b) - positionFitMultiplier(p, a));
    if (open[0]) at[open[0]] = p;
  }
  return at;
}

/** Every finished team gets a fixed 48-min-per-starter rotation — same "bare five, no bench"
 * choice Best Five's own `lineupTeam` makes, and for the same reason: `autoAssignRotation`'s
 * minutes-distribution half is wrong for a roster with no bench to lean on. The SLOT assignment
 * itself (which of the 5 drafted players plays which position) reuses `bestPrimaryAssignment`
 * directly — the same optimal, tier-gated search `autoAssignRotation` uses internally — rather
 * than a naive "primary position, first match wins" guess that could hand a slot to a player who
 * fits it worse than a teammate would. */
export function finalizeQuickRotation(team: Team): Team {
  const { assignment } = bestPrimaryAssignment(team.roster);
  const filled: Partial<Record<Position, PlayerSpan>> = { ...assignment };
  // The optimal one-to-one search above doesn't always reach all 5 slots on a bare 5-man roster
  // (a real, if reduced-by-the-guard-above, bipartite-matching outcome — see
  // `resolveAutomatedPick`'s own docstring). Rather than let a genuinely-drafted 5th player sit
  // completely unused — and every consumer of this rotation (the results screen's composite score
  // included, via `scoreLineup`) silently score the team as a 4-man five — pair up whatever's left
  // over even at imperfect fit, the same "play whoever you have" a real shorthanded team does.
  const usedIds = new Set(Object.values(filled).filter((p): p is PlayerSpan => Boolean(p)).map((p) => p.id));
  const leftoverPlayers = team.roster.filter((p) => !usedIds.has(p.id));
  const openSlotsLeft = STARTER_SLOTS.filter((slot) => !filled[slot]);
  for (let i = 0; i < Math.min(leftoverPlayers.length, openSlotsLeft.length); i++) {
    filled[openSlotsLeft[i]] = leftoverPlayers[i];
  }
  const slots = {} as Rotation['slots'];
  for (const slot of STARTER_SLOTS) {
    const p = filled[slot];
    slots[slot] = p ? [{ playerId: p.id, minutes: 48 } satisfies SlotAssignment] : [];
  }
  return { ...team, rotation: { slots } };
}

/** The CPU's pick for whoever is on the clock, human or not: a player who ran out of time or left
 * a multiplayer room (2026-11-12). Every screen computes the same pick from the same state. */
export function resolveQuickAutoPick(state: QuickDraftState): QuickDraftState | null {
  if (state.complete) return null;
  return resolveAutomatedPick(state);
}

/**
 * A pick that came from the multiplayer room's log. The server checks whose turn it is, not the
 * caps, so a pick this board can't take (a tampered client) becomes the CPU's pick instead: every
 * screen replays the same log the same way, so the boards never drift apart.
 */
export function applyQuickServerPick(state: QuickDraftState, playerId: string): QuickDraftState {
  if (state.complete) return state;
  const next = makeQuickPick(state, playerId);
  if (next !== state) return next;
  return resolveAutomatedPick(state) ?? state;
}

/** A multiplayer board: the room's seed with your team as "the human" (every screen marks its own).
 * Two teams make a Duel: the first two seats, on its small board. */
export function createQuickMultiplayerDraft(seed: number, mySlot: number, teamCount = TEAM_COUNT, cap?: number, gms?: Map<number, string>, teamNames?: Map<number, string>): QuickDraftState {
  const base = createQuickDraft(undefined, seed);
  // 2026-12-09: a player's own team (name and crest) takes the place of the pool team at their seat.
  const teams = base.teams.slice(0, teamCount).map((t, i) => ({ ...t, isHuman: i === mySlot, draftSlot: i + 1, ...(teamNames?.get(i) ? { name: teamNames.get(i)! } : {}), ...(i !== mySlot && gms?.get(i) ? { gm: gms.get(i) } : {}) }));
  return { ...base, teams, ...(cap ? { capLimit: cap } : {}), ...(teamCount === 2 ? { pool: duelPool(seed) } : {}) };
}
