import type { PlayerSpan, Position } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { franchiseByName } from '../data/franchises';
import { draftPool } from '../data/draftPool';
import { DRAFT_EXPERIMENT } from './draftExperiment';
import { allTimePeakPool } from './peakDraftPool';
import { leanDraftPool } from './leanDraftPool';
// Side effect: fit.ts registers the neighbour-window D-TAL blend (neighbourWindows.ts). Without it
// the AI read a different D-TAL whenever the draft engine loaded before any Fit consumer (scripts,
// tests), so the same seed could draft differently there than in the game.
import './fit';
import { legacyTeamValue } from './legacy';
import { PB2_SCORE, pb2TeamValue, setPb2Fallback } from './pb2Team';
import { createInitialTeams } from './draftSetup';
import {
  ROSTER_SIZE,
  CAP_LIMIT,
  TEAM_COUNT,
  isPickCapLegal,
  totalFga,
  buildCheapestLookup,
  canFillFromLookup,
  MARGIN_PER_CONTENDING_TEAM,
  type CheapestLookup,
} from './positions';
import { pickForAi, rememberedPlan, resetAiPlanMemory, setAiClassicTeamScorer, setAiTeamScorer, setAiStructureHoles, AI_GM_PROFILES, type AiDraftRuleset, type AiDraftStrategy, type AiGmProfile } from './aiDrafter';
import { scoreTeam, spacingLeagueCost, relCost, relFeatures, topTwoUsage } from './scoring';
import { envVar } from './env';
import { autoAssignRotation, MAX_MINUTES_PER_PLAYER } from './rotation';
import { aiMaxOn, AI_MAX_STRATEGY } from './aiMax';
import { mulberry32, mixSeed, randomSeed } from './rng';
import { dailyRuleBlocks } from './dailyDraft';
import { effectiveTalent } from './grades';
import { maxSustainableMinutes } from './durability';
import { forgetLeaguePlans, leaguePick, leagueSearch, slidTooFar, type LeagueTurn } from './leagueAi';
import { PAIRS_FROM, type DailyBomb, type DailyRule } from '../dailyDraftDay';
import { dailyBombSpan } from './dailyBomb';

// The AI's bench picks read the real team score (aiDrafter.ts `setAiTeamScorer`).
// Memoised by the roster's span ids: planned drafting (`AI_PLAN`) scores the same rosters again and
// again across its swap passes and from pick to pick. Cleared when it grows past `TEAM_SCORE_MEMO_MAX`.
const TEAM_SCORE_MEMO_MAX = 50_000;
/** 2026-11-05, the user's structured test draft (structuredRoster.ts), on with STRUCT=1: the AI's
 * team score uses the structured 8-man rotation and charges `STRUCTURE_PROBLEM_COST` team points per
 * break in the structure of a full roster: 100, so the shape comes first and the score decides among
 * shapes that hold (the user: "zrób tak żeby te 3 błędy się nie powtarzały"; at 6 a better centre
 * later made Embiid a 16.7-FGA glue). */
const STRUCTURED_TEST = STRUCTURED_AI;
if (STRUCTURED_AI) setAiStructureHoles((roster) => readStructure(roster).problems.filter((p) => !p.startsWith('glue')).length);
/** Holes cost `STRUCTURE_PROBLEM_COST` each; a glue over the limit costs `STRUCTURE_GLUE_COST_PER_FGA`
 * per shot over it (Brent Barry at 8 FGA ~10 points, Fred Hoiberg at 3.6 about one), or `STRUCT_GLUE`
 * unset, the flat hole cost. */
function structureCost(roster: PlayerSpan[]): number {
  const s = readStructure(roster);
  const bench = benchPriorityCost(s.backups) + starterFloorCost(s.starters);
  return STRUCTURE_PROBLEM_COST * s.problems.length + bench;
}
/**
 * 2026-11-05, the user ("z ławki najważniejszy Guard, później SF/PF i na końcu C"): the AI's shots on
 * the bench go to the guard backup first. A forward backup (SF/PF) costs `BENCH_PRIORITY.forward`
 * points per FGA, a centre backup (any shape with C) `BENCH_PRIORITY.centre`; a guard backup (any
 * shape with PG or SG) nothing.
 */
const BENCH_PRIORITY = {
  forward: 0.3,
  centre: 0.6,
  guard: 0,
};
function benchPriorityCost(backups: { player: PlayerSpan; pair: [Position, Position] }[]): number {
  let cost = 0;
  for (const b of backups) {
    if (b.pair.includes('PG') || b.pair.includes('SG')) {
      cost += BENCH_PRIORITY.guard * b.player.fga;
      continue;
    }
    cost += (b.pair.includes('C') ? BENCH_PRIORITY.centre : BENCH_PRIORITY.forward) * b.player.fga;
  }
  return cost;
}
/**
 * 2026-11-05, the user ("minimum TAL u startera próbujemy 75, minimum spacing drużyny 60?"), on trial:
 * soft floors for the CPU's full rosters — `FLOORS.starterTal` costs `FLOORS.perTal` points per TAL a
 * starter falls short, `FLOORS.spacing` `FLOORS.perSpacing` per point the team's spacing falls short.
 * 0 is off.
 */
const FLOORS = {
  starterTal: 0,
  perTal: 0.3,
  spacing: 60,
  perSpacing: 0.6,
  /** The starting spots the TAL floor covers (the user: SF, SG and PF are the weak ones; PG and C
   * carry the stars). */
  positions: ('PG,SG,SF,PF,C').split(',') as Position[],
};
function starterFloorCost(starters: Partial<Record<Position, PlayerSpan>>): number {
  if (FLOORS.starterTal <= 0) return 0;
  return FLOORS.positions.reduce((sum, slot) => {
    const p = starters[slot];
    return p ? sum + FLOORS.perTal * Math.max(0, FLOORS.starterTal - effectiveTalent(p)) : sum;
  }, 0);
}
const AI_REL = (envVar('AI_REL') ?? '1') === '1';
const AI_USG_K = Number(envVar('AI_USG_K') ?? '1');
const AI_REL_MED = { spacing: 63, size: 71 };
function structuredTeamValue(roster: PlayerSpan[]): number {
  const team = { id: 'ai-eval', name: '', draftSlot: 0, isHuman: false, roster, rotation: structuredRotation(roster) };
  const scored = scoreTeam(team);
  if (roster.length < ROSTER_SIZE) return scored.overallExact;
  // The breakdown's own spacing (one team score a roster, not two).
  const spacingShort = FLOORS.spacing > 0 ? Math.max(0, FLOORS.spacing - scored.spacingScore) : 0;
  // 2026-12-11 (`AI_REL`; the user: the AI should see the league-relative costs the final ranking takes): the spacing and size
  // costs against a finished draft's typical league (scripts/_leagueMed.ts, 64 AI teams: spacing median 63, size 71).
  const rel = AI_REL ? spacingLeagueCost(scored.spacingScore, AI_REL_MED.spacing) + relCost(relFeatures(team, scored), { ...AI_REL_MED, weak: 0, bench: 0 }) : 0;
  // 2026-12-11 (`AI_USG_K`, measurement; the user: Spokane — Harden, Pierce, Payton beside Shaq): the AI's team value pays for
  // the five's two top usage rates over a finished draft's typical league (median 0.607, sd 0.042 over 32 AI teams), per sd past
  // half an sd. The final ranking is left as it is (the judges: series 0.6000 -> 0.5949 with it there).
  const usg = AI_USG_K ? AI_USG_K * Math.max(0, (topTwoUsage(team) - 0.607) / 0.042 - 0.5) : 0;
  return scored.overallExact - structureCost(roster) - FLOORS.perSpacing * spacingShort - rel - usg;
}
const STRUCTURE_PROBLEM_COST = 6;
const teamScoreMemo = new Map<string, number>();
setAiTeamScorer((roster) => {
  const key = roster.map((p) => p.id).sort().join(',');
  const hit = teamScoreMemo.get(key);
  if (hit !== undefined) return hit;
  // 2026-12-22 (`PB2_SCORE=1`): ocena 2.0 (jedna liczba, pb2Team.ts) na skali 1.0 — ten sam rozrzut co overallExact na
  // losowych dziewiątkach (scripts/_pb2scale.ts: sd 3.43×, średnie 10.52 → 85.3).
  const value = PB2_SCORE
    ? 85.3 + 3.43 * (pb2TeamValue(roster, autoAssignRotation(roster)) - 10.52)
    : STRUCTURED_TEST
    ? structuredTeamValue(roster)
    : scoreTeam({ id: 'ai-eval', name: '', draftSlot: 0, isHuman: false, roster, rotation: autoAssignRotation(roster) }).overallExact;
  const valueL = value + legacyTeamValue(roster);
  if (teamScoreMemo.size >= TEAM_SCORE_MEMO_MAX) teamScoreMemo.clear();
  teamScoreMemo.set(key, valueL);
  return valueL;
  return value;
});
// Drafts that are not the nine-man shape (Mini Draft's five) score with the classic rotation.
const classicScoreMemo = new Map<string, number>();
setAiClassicTeamScorer((roster) => {
  const key = roster.map((p) => p.id).sort().join(',');
  const hit = classicScoreMemo.get(key);
  if (hit !== undefined) return hit;
  const value = scoreTeam({ id: 'ai-eval', name: '', draftSlot: 0, isHuman: false, roster, rotation: autoAssignRotation(roster) }).overallExact;
  if (classicScoreMemo.size >= TEAM_SCORE_MEMO_MAX) classicScoreMemo.clear();
  classicScoreMemo.set(key, value);
  return value;
});
import type { DraftHistoryEntry, Team } from './types';
import { isBannedOldWindow } from './oldEra';
import { readStructure, structuredRotation } from './structuredRoster';
import { STRUCTURED_AI } from './structuredMode';

export { TEAM_COUNT };
export const ROUNDS = ROSTER_SIZE; // 9 rounds x TEAM_COUNT teams

/** The exact pool used by the current draft profile. Exported so regression tests exercise
 * the same full-span/peak-only choice as the browser rather than assuming one of them.
 *
 * `pruneToObservedAiPool` used to filter this pool directly, which meant real gameplay
 * (Commissioner Mode included) was silently restricted to the 216-name AI-calibration test
 * allowlist instead of the full database -- after 3 rounds of a 16-team draft that left only
 * ~168 players. The AI-calibration test now builds its own pruned pool locally in
 * `scripts/analyzeAiAveragePick.ts`; `activeDraftPool` always reflects the real, full player
 * database (modulo the separate `DRAFT_EXPERIMENT.spanPoolMode` span choice, which is unrelated). */
const spanModePool =
  DRAFT_EXPERIMENT.spanPoolMode === 'peak'
    ? allTimePeakPool
    : DRAFT_EXPERIMENT.spanPoolMode === 'lean'
      ? leanDraftPool
      : draftPool;
// 2026-12-02: old-era windows out of the draft but for the all-time greats (oldEra.ts).
export const activeDraftPool: PlayerSpan[] = spanModePool.filter((p) => !isBannedOldWindow(p));
const players = activeDraftPool;
if (PB2_SCORE) setPb2Fallback(activeDraftPool);

export interface DraftState {
  teams: Team[];
  draftedIds: Set<string>;
  round: number; // 0-indexed
  pickInRound: number; // 0-indexed
  complete: boolean;
  history: DraftHistoryEntry[];
  /** A mode where the human manually picks for every team, one pick-and-why at a time. Kept as a
   * separate flag because `isHuman` still identifies the user's own roster for UI/export and the
   * post-draft span/rotation screens. Cap legality is identical in both modes and for every team. */
  commissionerMode: boolean;
  /** The candidate pool this draft draws from -- `activeDraftPool` (the full real database) by
   * default. Only the AI-calibration analysis script overrides this, to a small allowlisted
   * pool, so that experiment stays isolated from real gameplay instead of shrinking it. */
  pool: PlayerSpan[];
  /** uint32 seed for every random draw this draft makes — the human's slot assignment and each
   * AI team's weighted lottery. Random per draft unless `createDraft` is handed one. Logged to the
   * console in dev so a surprising draft can be replayed verbatim by passing the same value back
   * (see `createDraft`). The value pipeline that ranks candidates is fully deterministic; only the
   * final tie-break lottery consumes this. */
  seed: number;
  /** Every team's cap — the real `CAP_LIMIT` unless a daily sets the day's own (2026-10-16).
   * Optional so drafts saved before the dailies load as they were. */
  capLimit?: number;
  /** The day's rule in a daily — the human team's only; the CPU drafts from the whole pool. */
  dailyRule?: DailyRule;
  /** The daily's date (YYYY-MM-DD) — set only in a daily; its save and result go by it. */
  dailyDay?: string;
  /** The Bomb daily: the hidden player who joins the human team in `round` (1-based). His caps
   * and his roster slot are set aside from the first pick; nobody else can draft him. */
  bomb?: { spanId: string; round: number };
  /** The ladder's league (leagues.ts, 1 = High School): the rivals draft with leagueAi.ts. Unset in the dailies, the online
   * rooms, a friend's old link and drafts saved before it: there the rivals are the ones everybody meets. */
  league?: number;
  /** A friend's board or a rematch: played in its league, but it doesn't move you on the ladder. */
  unranked?: boolean;
}

/** This draft's cap: the day's in a daily, else the real one. */
export const draftCapLimit = (state: Pick<DraftState, 'capLimit'>): number => state.capLimit ?? CAP_LIMIT;

// --- One-time-per-dataset lookups, built once at module load rather than re-scanning the
// full player list (thousands of entries) on every single candidate check. ---
// 2026-09-25, user-reported live ("nie mogę wydraftować" — the scouting modal listed a star's other
// years but none could be drafted): these lookups used to cover only the active (lean) pool, which
// keeps just a star's peak windows. They now cover every career window in the database, so the
// human can draft any year the scouting modal shows (the Team tab already let them switch to any
// of them after the pick), and drafting one window retires ALL of that player's windows. The CPU
// teams still choose only from `state.pool`.
const draftPoolIds = new Set(draftPool.map((p) => p.id));
const allKnownSpans = [...draftPool, ...players.filter((p) => !draftPoolIds.has(p.id))];
const playersById = new Map<string, PlayerSpan>(allKnownSpans.map((p) => [p.id, p]));
const spansByNormalizedName = new Map<string, PlayerSpan[]>();
for (const p of allKnownSpans) {
  const key = normalizePlayerName(p.playerName);
  const arr = spansByNormalizedName.get(key);
  if (arr) arr.push(p);
  else spansByNormalizedName.set(key, [p]);
}

// --- Per-DraftState memoization: these are recomputed at most once per state object,
// no matter how many individual candidates ask isPickLegal/strictPickLegal about it
// (the UI asks once per visible row, potentially thousands of times per render). ---
const availableCache = new WeakMap<DraftState, PlayerSpan[]>();
const lookupCache = new WeakMap<DraftState, CheapestLookup>();
const deadEndCache = new WeakMap<DraftState, boolean>();
const noCapLegalCache = new WeakMap<DraftState, boolean>();

/** Which draft slot (0 = picks first, ..., TEAM_COUNT-1 = picks last in round 1) the human
 * lands on — randomized per draft rather than always slot 0, like a real draft lottery.
 * Every team gets a random "Place Mascot" name (`teamNames.ts`) plus its 1-based `draftSlot`;
 * names are drawn independently of `humanIndex`, so nothing about a name reveals or depends on
 * where the human landed. Replaced the old sequential "CPU Team A/B/C" + "Your Team" scheme.
 *
 * 2026-08-16, user's own ask: the human can now supply their own team NAME (typed on the intro
 * screen, or that screen's own "🎲 randomize" button) instead of always getting one of the
 * randomly-generated "Place Mascot" names indistinguishable from the 15 CPU teams — the whole
 * point being they can actually recognize their own team on sight, including on the Draft
 * Lottery/Overview grid where all 16 names sit in one list. Only overrides the human's own slot;
 * the other 15 stay on the normal random generator untouched. A blank/whitespace-only
 * `humanTeamName` is treated the same as not passing one at all (falls through to the random
 * draw) rather than shipping a team with an empty name. */
export { createInitialTeams } from './draftSetup';

/**
 * `seed` (uint32) is optional: omitted, a fresh random one is drawn per draft. Pass one to replay
 * a draft — the same seed reproduces the human's slot and every AI lottery outcome exactly (given
 * the same pool). In dev the chosen seed is logged so a surprising draft can be pinned and
 * re-run; a `?draftSeed=` URL param wired through `GameShell` is the usual way to feed one back.
 */
export function createDraft(
  commissionerMode: boolean = false,
  pool: PlayerSpan[] = players,
  humanTeamName?: string,
  seed: number = randomSeed(),
  /** Teams already drawn for this seed (the intro's early lottery, see draftSetup.ts). */
  presetTeams?: Team[],
  /** A daily's cap (every team) and rule (the human only) — 2026-10-16. */
  daily?: { day: string; cap: number; rule: DailyRule; bomb?: DailyBomb },
  league?: number,
): DraftState {
  forgetLeaguePlans();
  planClaimsBySeed.delete(seed);
  // Plan memory is keyed by each team's board seed (`boardSeed` below).
  for (let slot = 0; slot <= 32; slot++) resetAiPlanMemory(mixSeed(seed, 0x7b00 + slot));
  // Optional-chained: `import.meta.env` is undefined when an engine test script runs this under
  // tsx (no Vite), and `.DEV` on undefined would throw.
  if (import.meta.env?.DEV) {
    // eslint-disable-next-line no-console
    console.info(`[draft] seed ${seed} — pass ?draftSeed=${seed} to replay this draft`);
  }
  const bombSpan = daily?.bomb ? dailyBombSpan(seed, daily.bomb.gem) : null;
  // The Bomb is off the board from the start, in every one of his windows.
  const draftedIds = new Set<string>(bombSpan ? (spansByNormalizedName.get(normalizePlayerName(bombSpan.playerName)) ?? [bombSpan]).map((p) => p.id) : []);
  return {
    teams: presetTeams ?? createInitialTeams(humanTeamName, mulberry32(mixSeed(seed, 0))),
    draftedIds,
    round: 0,
    pickInRound: 0,
    complete: false,
    history: [],
    commissionerMode,
    pool,
    seed,
    ...(daily ? { capLimit: daily.cap, dailyRule: daily.rule.kind !== 'open' ? daily.rule : undefined, dailyDay: daily.day } : {}),
    ...(league && !daily ? { league } : {}),
    ...(bombSpan && daily?.bomb ? { bomb: { spanId: bombSpan.id, round: daily.bomb.round } } : {}),
  };
}

/** The Bomb's span — `null` outside the Bomb daily. */
export function draftBombSpan(state: Pick<DraftState, 'bomb'>): PlayerSpan | null {
  return state.bomb ? (playersById.get(state.bomb.spanId) ?? null) : null;
}

/** The Bomb while he is still to come: his caps and his slot are set aside for `team` (the human). */
function reservedBomb(state: DraftState, team: Team): PlayerSpan | null {
  if (!state.bomb || !team.isHuman) return null;
  const span = draftBombSpan(state);
  return span && !team.roster.some((p) => p.id === span.id) ? span : null;
}

/** What `team` has spent, the Bomb's caps included while he is still to come. */
function committedFgas(state: DraftState, team: Team): number[] {
  const bomb = reservedBomb(state, team);
  const fgas = team.roster.map((p) => p.fga);
  return bomb ? [...fgas, bomb.fga] : fgas;
}

/** Roster slots `team` still fills by its own picks (the Bomb's slot is not one of them). */
function ownSlotsLeft(state: DraftState, team: Team): number {
  return ROSTER_SIZE - team.roster.length - (reservedBomb(state, team) ? 1 : 0);
}

/** The human is on the clock in the Bomb's round: this pick is the Bomb, nothing else. */
export function isBombTurn(state: DraftState): boolean {
  if (!state.bomb || state.complete) return false;
  const team = state.teams[currentTeamIndex(state)];
  return team.isHuman && state.round + 1 === state.bomb.round && !!reservedBomb(state, team);
}

/** The Bomb joins the human team — the pick in his round. */
export function makeBombPick(state: DraftState): DraftState {
  if (!isBombTurn(state)) return state;
  const teamIdx = currentTeamIndex(state);
  const team = state.teams[teamIdx];
  const bomb = draftBombSpan(state)!;
  const teams = state.teams.map((t, i) => (i === teamIdx ? { ...t, roster: [...t.roster, bomb] } : t));
  const pickNumber = state.round * TEAM_COUNT + state.pickInRound + 1;
  const history = [...state.history, { pickNumber, teamId: team.id, playerId: bomb.id }];
  return advance({ ...state, teams, history });
}

/** Whether today's rule keeps `player` from the team on the clock (the human team only). */
// 2026-12-22 (`POS_PAIRS`, użytkownik: rotacja w parach PG/PG … C/C): w 10-osobowym drafcie dokładnie dwóch graczy na
// każdą pozycję (główną) — trzeci na tej samej pozycji jest zablokowany, dla każdej drużyny. POS_PAIRS=0 wyłącza.
const POS_PAIRS = (envVar('POS_PAIRS') ?? '1') === '1' && ROSTER_SIZE === 10;
/** 2026-12-22: ile miejsc na pozycji (POS_PAIRS) — dla licznika w UI; null, gdy reguła wyłączona. */
export const POSITION_SLOTS: number | null = POS_PAIRS ? 2 : null;
/** Two at a position in this draft: always, but in a daily only from `PAIRS_FROM` on (its screens promised it before it was so). */
export const pairsIn = (state?: DraftState): boolean => POS_PAIRS && (!state?.dailyDay || state.dailyDay >= PAIRS_FROM);
/** The Bomb's position is a secret until he lands, so before that only your own picks count: he can be the third at his. */
export function positionFull(roster: PlayerSpan[], player: PlayerSpan, state?: DraftState): boolean {
  if (!pairsIn(state)) return false;
  const here = roster.filter((p) => p.primaryPosition === player.primaryPosition).length;
  if (here < 2) return false;
  return !state?.dailyRule || !state.teams.some((t) => t.isHuman && t.roster === roster) || here >= ruleDayLimit(state);
}
function ruleBlocks(state: DraftState, player: PlayerSpan): boolean {
  const team = state.teams[currentTeamIndex(state)];
  if (positionFull(team.roster, player, state)) return true;
  if (!state.dailyRule) return false;
  return team.isHuman && dailyRuleBlocks(state.dailyRule, player, team.roster);
}

/** Today's rule keeps this player from you, given your roster (a daily). `exceptId` leaves one
 * of your own players out of the count — the one whose years you are changing. */
export function isDailyRuleBlocked(state: DraftState, span: PlayerSpan, exceptName?: string): boolean {
  if (!state.dailyRule) return false;
  const roster = state.teams.find((t) => t.isHuman)?.roster ?? [];
  const others = exceptName ? roster.filter((p) => normalizePlayerName(p.playerName) !== normalizePlayerName(exceptName)) : roster;
  return dailyRuleBlocks(state.dailyRule, span, others);
}

/**
 * The years you may take a player in today when the rule rules out the ones on the board (a
 * decade, a second MVP-tier player): his best other window the rule allows — `null` when none
 * does (a franchise block covers his whole career) or the rule doesn't touch him.
 */
export function dailyAlternative(state: DraftState, playerId: string): PlayerSpan | null {
  const player = playersById.get(playerId);
  if (!player || !state.dailyRule || !isDailyRuleBlocked(state, player)) return null;
  const others = (spansByNormalizedName.get(normalizePlayerName(player.playerName)) ?? []).filter((s) => !isDailyRuleBlocked(state, s));
  return others.length ? others.reduce((best, s) => (effectiveTalent(s) > effectiveTalent(best) ? s : best)) : null;
}

export function snakeOrderIndex(round: number, pickInRound: number): number {
  return round % 2 === 0 ? pickInRound : TEAM_COUNT - 1 - pickInRound;
}

export function currentTeamIndex(state: DraftState): number {
  return snakeOrderIndex(state.round, state.pickInRound);
}

export function availablePlayers(state: DraftState): PlayerSpan[] {
  let cached = availableCache.get(state);
  if (!cached) {
    cached = state.pool.filter((p) => !state.draftedIds.has(p.id));
    availableCache.set(state, cached);
  }
  return cached;
}

/**
 * True once the pool has run dry enough that the human's roster can never reach
 * `ROSTER_SIZE` players, no matter what happens from here — i.e. fewer unique real players
 * remain undrafted than the human still needs. A conservative, unambiguous check (it doesn't
 * try to account for how many of those remaining players the other teams will also compete
 * for between now and the human's last pick — that would only make this true *earlier*, never
 * later, so this is a lower bound, not an overestimate). Cap exhaustion cannot permanently
 * strand a team because `isPickLegal` has strict, cap-legal and final cheapest-player relief
 * tiers; the pool physically running out is the only unrecoverable case.
 */
export function isHumanRosterImpossible(state: DraftState): boolean {
  const humanTeam = state.teams.find((t) => t.isHuman);
  if (!humanTeam) return false;
  const slotsStillNeeded = ownSlotsLeft(state, humanTeam);
  if (slotsStillNeeded <= 0) return false;
  const uniqueRemaining = new Set(availablePlayers(state).map((p) => normalizePlayerName(p.playerName))).size;
  return uniqueRemaining < slotsStillNeeded;
}

/** Per position (POS_PAIRS): each available player's cheapest window at that primary position, cheapest first. */
const posLookupCache = new WeakMap<DraftState, Map<Position, { name: string; fga: number }[]>>();
function cheapestByPosition(state: DraftState): Map<Position, { name: string; fga: number }[]> {
  let cached = posLookupCache.get(state);
  if (!cached) {
    const per = new Map<Position, Map<string, number>>();
    for (const p of availablePlayers(state)) {
      const m = per.get(p.primaryPosition) ?? new Map<string, number>();
      const key = normalizePlayerName(p.playerName);
      if (!(m.get(key)! <= p.fga)) m.set(key, p.fga);
      per.set(p.primaryPosition, m);
    }
    cached = new Map([...per].map(([pos, m]) => [pos, [...m].map(([name, fga]) => ({ name, fga })).sort((a, b) => a.fga - b.fga)]));
    posLookupCache.set(state, cached);
  }
  return cached;
}

/**
 * QA 2026-12-24: with two players at every position (`POS_PAIRS`, 2026-12-22) the slots left are
 * the positions left, but the reserve still set aside the cheapest players of any position — a
 * team could spend into a last pick at SG whose cheapest SG cost more than was left, and the
 * forced pick (tier 3 of `isPickLegal`) took it over the cap (3 of 4 simulated "best player
 * left" drafts ended 0.1–0.9 over). What filling the open positions — after `picked`, if
 * given — costs at the cheapest: Infinity when a position can't be filled. Null when the rule is off.
 */
function positionReserve(state: DraftState, team: Team, picked?: PlayerSpan): number | null {
  if (!pairsIn(state)) return null;
  if (team.isHuman && (state.dailyRule || state.bomb)) return ruleReserve(state, team, picked);
  const roster = [...team.roster, ...(picked ? [picked] : [])];
  const lookup = cheapestByPosition(state);
  const skip = picked ? normalizePlayerName(picked.playerName) : undefined;
  let sum = 0;
  for (const pos of ['PG', 'SG', 'SF', 'PF', 'C'] as Position[]) {
    let need = 2 - roster.filter((p) => p.primaryPosition === pos).length;
    if (need <= 0) continue;
    for (const e of lookup.get(pos) ?? []) {
      if (e.name === skip) continue;
      sum += e.fga;
      if (--need === 0) break;
    }
    if (need > 0) return Infinity;
  }
  return sum;
}

/** What a day's rule lets the player have, cheapest first, one entry a name and position. */
const allowedCache = new WeakMap<DraftState, { name: string; fga: number; pos: Position }[]>();
function allowedByRule(state: DraftState, roster: PlayerSpan[]): { name: string; fga: number; pos: Position }[] {
  let cached = allowedCache.get(state);
  if (!cached) {
    const best = new Map<string, { name: string; fga: number; pos: Position }>();
    for (const p of availablePlayers(state)) {
      if (dailyRuleBlocks(state.dailyRule, p, roster)) continue;
      const name = normalizePlayerName(p.playerName), key = `${name}|${p.primaryPosition}`;
      if (!(best.get(key)?.fga! <= p.fga)) best.set(key, { name, fga: p.fga, pos: p.primaryPosition });
    }
    cached = [...best.values()].sort((a, b) => a.fga - b.fga);
    allowedCache.set(state, cached);
  }
  return cached;
}

/** `positionReserve` for the player on a day with a rule or the Bomb: only whom the rule lets in, and anybody of them for a spot nobody is left for. */
function ruleReserve(state: DraftState, team: Team, picked?: PlayerSpan): number {
  const bomb = reservedBomb(state, team);
  const roster = [...team.roster, ...(bomb ? [bomb] : []), ...(picked ? [picked] : [])];
  const need = new Map((['PG', 'SG', 'SF', 'PF', 'C'] as Position[]).map((pos) => [pos, 2 - roster.filter((p) => p.primaryPosition === pos).length]));
  const list = allowedByRule(state, team.roster);
  const taken = new Set(picked ? [normalizePlayerName(picked.playerName)] : []);
  let left = ROSTER_SIZE - roster.length, sum = 0;
  for (const spots of [true, false]) {
    for (const e of list) {
      if (left <= 0) return sum;
      if (taken.has(e.name) || (spots && need.get(e.pos)! <= 0)) continue;
      if (spots) need.set(e.pos, need.get(e.pos)! - 1);
      taken.add(e.name);
      sum += e.fga;
      left--;
    }
  }
  return left > 0 ? Infinity : sum;
}

/**
 * How many the player may have at a position on a day with a rule. Two, like everywhere, but a rule can leave nobody for
 * the open spots (Small ball has one center, Villains no shooting guard): then three, and more only if three isn't enough.
 */
const ruleDayLimitCache = new WeakMap<DraftState, number>();
function ruleDayLimit(state: DraftState): number {
  let limit = ruleDayLimitCache.get(state);
  if (limit === undefined) {
    const team = state.teams.find((t) => t.isHuman)!;
    const capLeft = draftCapLimit(state) - totalFga(committedFgas(state, team));
    const after = ownSlotsLeft(state, team) - 1;
    const fits = availablePlayers(state).filter((p) => p.fga <= capLeft + 1e-9 && !dailyRuleBlocks(state.dailyRule, p, team.roster));
    limit = 2;
    while (limit < ROSTER_SIZE) {
      const open = new Set((['PG', 'SG', 'SF', 'PF', 'C'] as Position[]).filter((pos) => team.roster.filter((p) => p.primaryPosition === pos).length < limit!));
      if (fits.some((p) => open.has(p.primaryPosition) && (after <= 0 || ruleReserve(state, team, p) <= capLeft - p.fga - MARGIN_PER_CONTENDING_TEAM * (TEAM_COUNT - 1) * after + 1e-9))) break;
      limit++;
    }
    ruleDayLimitCache.set(state, limit);
  }
  return limit;
}

function getCheapestLookup(state: DraftState): CheapestLookup {
  let cached = lookupCache.get(state);
  if (!cached) {
    cached = buildCheapestLookup(availablePlayers(state));
    lookupCache.set(state, cached);
  }
  return cached;
}

function advance(state: DraftState): DraftState {
  let { round, pickInRound } = state;
  pickInRound += 1;
  if (pickInRound >= TEAM_COUNT) {
    pickInRound = 0;
    round += 1;
  }
  const complete = round >= ROUNDS;
  return { ...state, round, pickInRound, complete };
}

/**
 * 2026-08-19, user's explicit, direct, escalating ask across several real reproduced cases
 * (Russell Westbrook; a 3-slots-left/11.2-FGA pick) where the "can I still complete my roster"
 * foresight check — not just its contention margin — blocked genuinely cap-legal players from
 * ever showing up for the human. First tried zeroing only the margin (`teamCount=1`); user's own
 * direct follow-up ("FULL BOARD FOR HUMAN" / "IF PLAYER IS AN IDIOT LET HIM BE") asked for the
 * whole foresight check gone for the human's own turn, not just its safety padding — real cap
 * legality on THIS pick only, no lookahead at all. The AI still needs that lookahead (it can't
 * see the human's future choices the way the human can just look at the board again next turn),
 * so this only branches on `team.isHuman` — every AI turn keeps the full, unchanged
 * `canFillFromLookup` tier-1 check, contention margin included. A human who spends into a corner
 * this way isn't stranded regardless: the existing tier-2/tier-3 fallbacks below
 * (`isPickLegal`'s own doc) still guarantee some pick is always possible, over cap if it comes to
 * that — same backstop this project already relies on everywhere else.
 */
function strictPickLegal(state: DraftState, playerId: string): boolean {
  const player = playersById.get(playerId);
  if (!player || state.draftedIds.has(playerId)) return false;

  const team = state.teams[currentTeamIndex(state)];
  const currentFgas = committedFgas(state, team);
  if (ruleBlocks(state, player)) return false;
  if (!isPickCapLegal(currentFgas, player.fga, draftCapLimit(state))) return false;
  // 2026-09-24: the human used to skip the lookahead below (`if (team.isHuman) return true`),
  // which let a normal-looking run of star picks spend ~99 of 100.9 shots with 4 slots still
  // open — every card on the board then went grey with no explanation and the draft sat waiting
  // forever on a pick only the single cheapest player in the whole pool could satisfy (tier 3 of
  // `isPickLegal`). The human now gets the exact same "can you still fill the roster?" check the
  // CPU teams always had; `pickBudget` below is what the UI shows so this never feels arbitrary.

  const slotsLeftAfterPick = ownSlotsLeft(state, team) - 1;
  if (slotsLeftAfterPick <= 0) return true;

  const capRemainingAfterPick = draftCapLimit(state) - totalFga([...currentFgas, player.fga]);
  const lookup = getCheapestLookup(state);
  if (!canFillFromLookup(lookup, slotsLeftAfterPick, capRemainingAfterPick, normalizePlayerName(player.playerName))) return false;
  const byPosition = positionReserve(state, team, player);
  return byPosition === null || byPosition <= capRemainingAfterPick - MARGIN_PER_CONTENDING_TEAM * (TEAM_COUNT - 1) * slotsLeftAfterPick + 1e-9;
}

/**
 * True once every available player fails the strict stranding check — i.e. the other
 * teams' competition for cheap players has already produced a dead end before this
 * pick, regardless of what gets chosen now. This can happen even though every past
 * pick individually passed the strict check at the time it was made, since the other
 * teams also draft from the same shrinking pool between this team's turns.
 */
function strictCheckIsDeadEnd(state: DraftState): boolean {
  let cached = deadEndCache.get(state);
  if (cached === undefined) {
    cached = availablePlayers(state).every((p) => !strictPickLegal(state, p.id));
    deadEndCache.set(state, cached);
  }
  return cached;
}

/** True once no available player is even cap-legal on its own — a team can spend recklessly enough, early enough, that this becomes mathematically unavoidable regardless of strategy from then on. */
function noCapLegalPickExists(state: DraftState): boolean {
  let cached = noCapLegalCache.get(state);
  if (cached === undefined) {
    const team = state.teams[currentTeamIndex(state)];
    const currentFgas = committedFgas(state, team);
    cached = availablePlayers(state).every((p) => ruleBlocks(state, p) || !isPickCapLegal(currentFgas, p.fga, draftCapLimit(state)));
    noCapLegalCache.set(state, cached);
  }
  return cached;
}

/**
 * Whether `playerId` is a legal pick for the team currently on the clock. Three tiers,
 * from strictest to a last-resort escape hatch — each only kicks in once the previous
 * one has been driven to a genuine dead end by the shared pool shrinking (own picks
 * plus the other teams' picks in between this team's turns):
 * 1. Cap-legal AND doesn't leave the team unable to afford filling its remaining slots.
 * 2. If (1) is impossible for every available player, just cap-legal is enough.
 * 3. If even (2) is impossible for every available player (the team spent its way into
 *    a corner), the single cheapest available player is allowed through even over cap —
 *    a full, if imperfect, roster beats a permanently unfillable slot.
 * Shared by `makePick` and the UI, so a button that looks enabled never silently does
 * nothing when clicked.
 */
/**
 * What the team on the clock can spend on THIS pick and still be able to fill every remaining
 * slot — the same cheapest-players-plus-contention-margin reserve `strictPickLegal` enforces,
 * surfaced as a number the UI can show ("max 14.2 shots this pick"). `maxThisPick` is a guide,
 * not the legality rule itself (`isPickLegal` stays the one gate): it assumes the reserve is
 * filled by the currently-cheapest distinct players, which is exactly what the lookahead does
 * except in the rare case where the candidate IS one of those cheapest players.
 */
export interface PickBudget {
  capLeft: number;
  slotsLeft: number;
  /** Shots set aside for the slots after this one. */
  reserved: number;
  maxThisPick: number;
}

export function pickBudget(state: DraftState, team: Team = state.teams[currentTeamIndex(state)]): PickBudget {
  const capLeft = draftCapLimit(state) - totalFga(committedFgas(state, team));
  const slotsLeft = Math.max(0, ownSlotsLeft(state, team));
  const slotsAfter = Math.max(0, slotsLeft - 1);
  let reserved = 0;
  if (slotsAfter > 0) {
    const { sorted } = getCheapestLookup(state);
    for (let i = 0; i < slotsAfter && i < sorted.length; i++) reserved += sorted[i].fga;
    // With the position pairs, the cheapest way to fill what's left after a pick at one of the
    // open positions (the pick goes where it leaves the least to set aside).
    if (positionReserve(state, team) !== null) {
      const roster = [...team.roster, ...(reservedBomb(state, team) ? [reservedBomb(state, team)!] : [])];
      const open = (['PG', 'SG', 'SF', 'PF', 'C'] as Position[]).filter((pos) => roster.filter((p) => p.primaryPosition === pos).length < 2);
      const byPos = open.map((pos) => positionReserve(state, team, { primaryPosition: pos, playerName: '' } as PlayerSpan)!);
      if (byPos.length) reserved = Math.max(reserved, Math.min(...byPos));
    }
    reserved += MARGIN_PER_CONTENDING_TEAM * (TEAM_COUNT - 1) * slotsAfter;
  }
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    capLeft: round1(capLeft),
    slotsLeft,
    reserved: round1(reserved),
    maxThisPick: round1(Math.max(0, capLeft - reserved)),
  };
}

/** Why `playerId` can't be drafted right now, for button tooltips — `null` when it can. */
/** The primary position of a pool player (UI wording). */
export function playerPositionOf(playerId: string): Position | undefined { return playersById.get(playerId)?.primaryPosition; }
export function pickBlockReason(state: DraftState, playerId: string): 'cap' | 'reserve' | 'rule' | 'position' | null {
  if (isPickLegal(state, playerId)) return null;
  const player = playersById.get(playerId);
  if (!player) return 'cap';
  if (positionFull(state.teams[currentTeamIndex(state)].roster, player, state)) return 'position';
  if (ruleBlocks(state, player)) return 'rule';
  const team = state.teams[currentTeamIndex(state)];
  return isPickCapLegal(committedFgas(state, team), player.fga, draftCapLimit(state)) ? 'reserve' : 'cap';
}

export function isPickLegal(state: DraftState, playerId: string): boolean {
  if (state.complete) return false;
  const player = playersById.get(playerId);
  if (!player || state.draftedIds.has(playerId)) return false;
  if (ruleBlocks(state, player)) return false;
  // The Bomb's round: the pick is his (`makeBombPick`).
  if (isBombTurn(state)) return false;

  // Every team follows the same cap rule. The intro, cap meter and final ranking all present the
  // rosters as comparable under one 100.9-FGA constraint, so silently exempting the human would
  // make both the strategy and the result misleading. Commissioner mode changes who clicks the
  // pick button, not the rules used to validate that pick.
  const team = state.teams[currentTeamIndex(state)];

  if (strictPickLegal(state, playerId)) return true;

  const currentFgas = committedFgas(state, team);
  if (isPickCapLegal(currentFgas, player.fga, draftCapLimit(state))) return strictCheckIsDeadEnd(state);

  if (!noCapLegalPickExists(state)) return false;
  const cheapestAvailable = [...availablePlayers(state)].filter((p) => !ruleBlocks(state, p)).sort((a, b) => a.fga - b.fga)[0];
  return cheapestAvailable?.id === playerId;
}

export function makePick(state: DraftState, playerId: string): DraftState {
  if (!isPickLegal(state, playerId)) return state;

  const teamIdx = currentTeamIndex(state);
  const team = state.teams[teamIdx];
  const player = playersById.get(playerId)!;

  // Every other span of this same real player leaves the pool too — you can't draft
  // one person twice under two different stat windows (matched on a normalized name so
  // e.g. "Nikola Jokić" and "Nikola Jokic" from different data sources count as one person).
  const draftedIds = new Set(state.draftedIds);
  const siblings = spansByNormalizedName.get(normalizePlayerName(player.playerName)) ?? [player];
  for (const p of siblings) draftedIds.add(p.id);

  const teams = state.teams.map((t, i) => (i === teamIdx ? { ...t, roster: [...t.roster, player] } : t));
  const pickNumber = state.round * TEAM_COUNT + state.pickInRound + 1;
  const history = [...state.history, { pickNumber, teamId: team.id, playerId: player.id }];

  return advance({ ...state, teams, draftedIds, history });
}

/**
 * Auto-drafts every remaining pick — including the human's — via `pickForAi`, so a full 144-pick
 * draft can be skipped straight to a finished roster. The user's own ask, for testing: "add
 * auto-finish button. Good for testing." `pickForAi` doesn't care who's on the clock (it only
 * reads roster/cap/available), so this is the same logic every CPU team already uses, run for
 * all `TEAM_COUNT` teams instead of `TEAM_COUNT - 1`.
 *
 * `maxPicks` (audit AI-4) caps how many picks one call resolves — the UI passes a small number
 * and loops with a `setTimeout(0)` yield between chunks so a full auto-finish (~2500 rotation
 * builds) no longer freezes the main thread for several seconds; omitted, it resolves the whole
 * remaining draft in one synchronous call as before (scripts and tests rely on that).
 */
export function autoFinishDraft(state: DraftState, maxPicks: number = Infinity): DraftState {
  let s = state;
  let done = 0;
  while (!s.complete && done < maxPicks) {
    const next = resolveAutomatedPick(s);
    // Never spin synchronously forever if the AI's preferred candidate and the legality engine
    // disagree. `resolveAutomatedPick` already retries from the legal subset; null therefore
    // means there is genuinely no progress available and returning the partial state is safer
    // than freezing the browser.
    if (!next || next === s) break;
    s = next;
    done++;
  }
  return s;
}

/** Makes one automated pick and guarantees that any returned state has advanced. The AI and
 * legality engine intentionally answer slightly different questions (the AI also excludes DNP
 * spans), so an AI-preferred candidate can occasionally be rejected even though another legal
 * option exists. On that rare mismatch, re-run the AI over the actual legal subset, then fall
 * back to a direct legal scan as a final defensive guard. */
/**
 * 2026-09-16, real 16-team AI-draft strategy mix ([[pickforai_stacked_fga_stars_bug]]) — see
 * `AiDraftRuleset`'s own docstring in aiDrafter.ts for the full rationale.
 * 2026-10-07, the user ("a może co draft być to losowe? podczas testingu mam wrażenie że składy są
 * podobne"): each draft now deals the strategies from its own seed instead of fixing them by draft
 * slot, so pick 2 is not always the star-stacker. Every strategy lands on at least
 * `MIN_TEAMS_PER_STRATEGY` and at most `MAX_TEAMS_PER_STRATEGY` teams; the same seed still replays
 * the same draft.
 */
const AI_DRAFT_STRATEGIES: readonly AiDraftStrategy[] = ['starting-five-first', 'stack-stars', 'value-hunter'];
const MIN_TEAMS_PER_STRATEGY = 2;
const MAX_TEAMS_PER_STRATEGY = 8;
const strategyCache = new Map<number, AiDraftStrategy[]>();
function strategyForDraftSlot(seed: number, draftSlot: number): AiDraftStrategy {
  let order = strategyCache.get(seed);
  if (!order) {
    const rng = mulberry32(mixSeed(seed, 0x5f31));
    const draw = () => Array.from({ length: TEAM_COUNT }, () => AI_DRAFT_STRATEGIES[Math.floor(rng() * AI_DRAFT_STRATEGIES.length)]);
    const fits = (o: AiDraftStrategy[]) =>
      AI_DRAFT_STRATEGIES.every((st) => {
        const n = o.filter((x) => x === st).length;
        return n >= MIN_TEAMS_PER_STRATEGY && n <= MAX_TEAMS_PER_STRATEGY;
      });
    let drawn = draw();
    for (let guard = 0; guard < 200 && !fits(drawn); guard++) drawn = draw();
    order = drawn;
    strategyCache.set(seed, order);
  }
  return order[(draftSlot - 1) % order.length];
}

/**
 * 2026-09-27: each draft deals the five GM personalities (aiDrafter.ts `AiGmProfile`) across the
 * 16 draft slots from the draft's own seed, so the same seed replays the same rivals and a new
 * draft meets new ones. Every slot draws its style at random, redrawn until no style lands on more
 * than `MAX_TEAMS_PER_GM_PROFILE` teams; a style may not appear at all. Each GM also draws how
 * hard he leans on his taste (`GM_STRENGTH_MIN`-`GM_STRENGTH_MAX` value points), so one "Defense
 * First" GM mildly prefers defenders and another takes them at almost any cost. The user: "można
 * trafić na 1-8 różnych stylów, nie tylko 3 na każdy", then both "styl może się nie pojawić" and
 * "losowa siła gustu". Kept off `Team` itself: it is derived, so saved drafts need nothing new.
 */
const MAX_TEAMS_PER_GM_PROFILE = 8;
const GM_STRENGTH_MIN = 5;
const GM_STRENGTH_MAX = 25;
interface AiGm {
  profile: AiGmProfile;
  strength: number;
}
const gmCache = new Map<number, AiGm[]>();
function aiGmsForSeed(seed: number): AiGm[] {
  let gms = gmCache.get(seed);
  if (!gms) {
    const rng = mulberry32(mixSeed(seed, 0x6d70));
    const draw = () => Array.from({ length: TEAM_COUNT }, () => AI_GM_PROFILES[Math.floor(rng() * AI_GM_PROFILES.length)]);
    const fits = (o: AiGmProfile[]) => AI_GM_PROFILES.every((p) => o.filter((x) => x === p).length <= MAX_TEAMS_PER_GM_PROFILE);
    let order = draw();
    for (let guard = 0; guard < 200 && !fits(order); guard++) order = draw();
    const strengthRng = mulberry32(mixSeed(seed, 0x6d71));
    gms = order.map((profile) => ({ profile, strength: GM_STRENGTH_MIN + strengthRng() * (GM_STRENGTH_MAX - GM_STRENGTH_MIN) }));
    gmCache.set(seed, gms);
  }
  return gms;
}
export function aiProfileForSlot(seed: number, draftSlot: number): AiGmProfile {
  const gms = aiGmsForSeed(seed);
  return gms[(draftSlot - 1) % gms.length].profile;
}
/**
 * 2026-10-14: a franchise's GM keeps one style in every draft (data/franchises.ts `style`, hidden
 * from the player by the user's decision), so the Scranton Moles always lean on defense. The seeded
 * per-slot draw above remains for team names outside the pool (saves from before it). How hard the
 * GM leans on his taste is still drawn per draft. With the pool's mix (13 balanced, 10 paint
 * beasts, 9 defense first, 8 pace and space, 6 old school of 46) fifteen rivals essentially never
 * put more than `MAX_TEAMS_PER_GM_PROFILE` on one style, so no cap is enforced here.
 */
export function aiProfileForTeam(seed: number, team: Team): AiGmProfile {
  return franchiseByName(team.name)?.style ?? aiProfileForSlot(seed, team.draftSlot);
}
function aiProfileStrengthForSlot(seed: number, draftSlot: number): number {
  const gms = aiGmsForSeed(seed);
  return gms[(draftSlot - 1) % gms.length].strength;
}

// 2026-12-16 (`AI_FORECAST`, the user: "jako draftujący … staram się przewidzieć co inna drużyna może wybrać i w ten sposób
// planuję picki"): before each of this team's turns ahead, every team picking in between is predicted to take the best
// talent it can afford, `AI_FORECAST_NEED` points up for a position it has nobody at, down for a third at one. Entry k
// holds the names gone before the k-th turn ahead (entry 0 empty). Read by `AI_REAL2`'s plan.
const AI_FORECAST = (envVar('AI_FORECAST') ?? '0') === '1';
const AI_FORECAST_NEED = Number(envVar('AI_FORECAST_NEED') ?? '4');
// 2026-12-16 (`AI_FORECAST_PLANS`): a rival AI team is predicted to take the best player still left from its own remembered
// plan (its own logic, from its last turn); the talent-and-need guess only when it has none left.
const AI_FORECAST_PLANS = (envVar('AI_FORECAST_PLANS') ?? '0') === '1';
/** 2026-12-17 (`AI_V2`): the rosters of the teams that pick between this pick and this team's next, in order. */
function teamsBefore(state: DraftState, teamIdx: number): PlayerSpan[][] {
  const out: PlayerSpan[][] = [];
  const total = ROSTER_SIZE * TEAM_COUNT;
  for (let n = state.round * TEAM_COUNT + state.pickInRound + 1; n < total; n++) {
    const idx = snakeOrderIndex(Math.floor(n / TEAM_COUNT), n % TEAM_COUNT);
    if (idx === teamIdx) break;
    if (state.teams[idx].roster.length < ROSTER_SIZE) out.push(state.teams[idx].roster);
  }
  return out;
}
function forecastPicks(state: DraftState, teamIdx: number, available: PlayerSpan[]): Set<string>[] {
  const cap = draftCapLimit(state);
  const board = [...available].sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
  const gone = new Set<string>();
  const rosters = state.teams.map((t) => [...t.roster]);
  const out: Set<string>[] = [new Set()];
  const total = ROSTER_SIZE * TEAM_COUNT;
  for (let n = state.round * TEAM_COUNT + state.pickInRound + 1; n < total; n++) {
    const idx = snakeOrderIndex(Math.floor(n / TEAM_COUNT), n % TEAM_COUNT);
    if (idx === teamIdx) { out.push(new Set(gone)); continue; }
    const r = rosters[idx];
    if (r.length >= ROSTER_SIZE) continue;
    const spent = r.reduce((sum, p) => sum + p.fga, 0);
    const counts = new Map<string, number>();
    for (const p of r) counts.set(p.primaryPosition, (counts.get(p.primaryPosition) ?? 0) + 1);
    let best: PlayerSpan | null = null, top = -Infinity, seen = 0;
    if (AI_FORECAST_PLANS && !state.teams[idx].isHuman) {
      const names = new Set(rememberedPlan(mixSeed(state.seed, 0x7b00 + state.teams[idx].draftSlot), state.teams[idx].id) ?? []);
      if (names.size) best = board.find((p) => names.has(normalizePlayerName(p.playerName)) && !gone.has(normalizePlayerName(p.playerName)) && spent + p.fga <= cap) ?? null;
    }
    if (!best) for (const p of board) {
      if (gone.has(normalizePlayerName(p.playerName)) || spent + p.fga > cap) continue;
      const c = counts.get(p.primaryPosition) ?? 0;
      const v = effectiveTalent(p) + (c === 0 ? AI_FORECAST_NEED : c >= 2 ? -AI_FORECAST_NEED : 0);
      if (v > top) { top = v; best = p; }
      if (++seen >= 40) break;
    }
    if (best) { gone.add(normalizePlayerName(best.playerName)); r.push(best); }
  }
  return out;
}

/** A league rival's turn as his search needs it (leagueAi.ts); null outside the leagues and on your own turn. */
function leagueTurn(state: DraftState): LeagueTurn | null {
  const teamIdx = currentTeamIndex(state);
  const team = state.teams[teamIdx];
  if (!state.league || state.complete || team.isHuman) return null;
  const made = state.round * TEAM_COUNT + state.pickInRound;
  const turns: number[] = [];
  for (let n = made; n < ROSTER_SIZE * TEAM_COUNT; n++) if (snakeOrderIndex(Math.floor(n / TEAM_COUNT), n % TEAM_COUNT) === teamIdx) turns.push(n - made);
  const board = availablePlayers(state).filter((p) => maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER) > 0);
  return {
    league: state.league,
    team,
    board,
    cap: draftCapLimit(state),
    turns,
    seed: mixSeed(state.seed, 0x1ea000 + made),
    legal: (p) => isPickLegal(state, p.id),
    must: state.round === 0 ? slidTooFar(state.pool, board, made + 1, state.seed) : undefined,
  };
}

/** The same pick in small steps, for a page that has no worker: `next()` until it is done, then the state after it. */
export function* leaguePickSteps(state: DraftState): Generator<void, DraftState | null> {
  const turn = leagueTurn(state);
  const player = turn ? yield* leagueSearch(turn) : null;
  const next = player ? makePick(state, player.id) : state;
  if (next !== state) return next;
  const plain = resolveAiPickIfNeeded({ ...state, league: undefined });
  return plain && { ...plain, league: state.league };
}

function resolveAutomatedPick(state: DraftState): DraftState | null {
  if (isBombTurn(state)) return makeBombPick(state);
  const turn = leagueTurn(state);
  if (turn) {
    const player = leaguePick(turn);
    const next = player ? makePick(state, player.id) : state;
    if (next !== state) return next;
  }
  const teamIdx = currentTeamIndex(state);
  const team = state.teams[teamIdx];
  // Auto-finish (testing) drafts the human team too: it keeps to today's rule like the player must.
  const available = (team.isHuman && state.dailyRule ? availablePlayers(state).filter((p) => !ruleBlocks(state, p)) : availablePlayers(state)).filter((p) => !positionFull(team.roster, p, state));
  if (available.length === 0) return null;

  const currentFgas = team.roster.map((p) => p.fga);
  const bombAhead = reservedBomb(state, team);
  // Same `pickNumber` formula `makePick` itself uses when recording a history entry (see that
  // function, just below) — computed from the CURRENT (pre-pick) state, since that's the pick
  // about to be made. Feeds `pickForAi`'s "steal" safety net only; see that function's own docstring.
  const pickNumber = state.round * TEAM_COUNT + state.pickInRound + 1;
  // Per-pick seeded stream off the draft's own seed, so the whole draft replays from `state.seed`.
  // One generator instance for both `pickForAi` calls below: if the preferred pick is rejected and
  // the AI re-runs over the legal subset, that second lottery just draws the next value from the
  // same stream — still fully determined by the seed.
  const max = aiMaxOn();
  const rng = max ? () => 0 : mulberry32(mixSeed(state.seed, pickNumber));
  const ruleset: AiDraftRuleset = {
    // Auto-finish for a human with the Bomb still to come: his slot and caps are already spoken for.
    rosterSize: ROSTER_SIZE - (bombAhead ? 1 : 0),
    capLimit: draftCapLimit(state) - (bombAhead?.fga ?? 0),
    strategy: max ? AI_MAX_STRATEGY : strategyForDraftSlot(state.seed, team.draftSlot),
    profile: max ? 'balanced' : aiProfileForTeam(state.seed, team),
    profileStrength: max ? 0 : aiProfileStrengthForSlot(state.seed, team.draftSlot),
    boardSeed: mixSeed(state.seed, 0x7b00 + team.draftSlot),
    planTeam: team.id,
    planClaims: planClaimsFor(state.seed),
    forecast: AI_FORECAST ? forecastPicks(state, teamIdx, available) : undefined,
    between: envVar('AI_V2') === '1' ? teamsBefore(state, teamIdx) : undefined,
  };
  const preferred = pickForAi(team.roster, currentFgas, available, TEAM_COUNT, pickNumber, rng, ruleset);
  const preferredState = makePick(state, preferred.id);
  if (preferredState !== state) return preferredState;

  const legal = available.filter((p) => isPickLegal(state, p.id));
  if (legal.length === 0) return null;

  const fallback = pickForAi(team.roster, currentFgas, legal, TEAM_COUNT, pickNumber, rng, ruleset);
  const fallbackState = makePick(state, fallback.id);
  if (fallbackState !== state) return fallbackState;

  for (const player of legal) {
    const next = makePick(state, player.id);
    if (next !== state) return next;
  }
  return null;
}

/** The AI teams' shared plan claims for one draft (`AiDraftRuleset.planClaims`), by seed; the last
 * few drafts only. Rebuilt as teams replan, so a reloaded draft just starts them afresh. */
const planClaimsBySeed = new Map<number, Map<string, string>>();
function planClaimsFor(seed: number): Map<string, string> {
  let claims = planClaimsBySeed.get(seed);
  if (!claims) {
    if (planClaimsBySeed.size >= 4) planClaimsBySeed.delete(planClaimsBySeed.keys().next().value!);
    claims = new Map();
    planClaimsBySeed.set(seed, claims);
  }
  return claims;
}

/** Resolves the current pick if it belongs to an AI team. Returns null if it's the human's turn or the draft is already complete. */
export function resolveAiPickIfNeeded(state: DraftState): DraftState | null {
  if (state.complete) return null;
  const teamIdx = currentTeamIndex(state);
  const team = state.teams[teamIdx];
  if (team.isHuman) return null;
  return resolveAutomatedPick(state);
}

/** An All-Time room's board (2026-11-13): the room's seed, your team as "the human". */
export function createMultiplayerDraft(seed: number, mySlot: number, gms?: Map<number, string>, teamNames?: Map<number, string>): DraftState {
  const base = createDraft(false, players, undefined, seed);
  // 2026-12-09: a player's own team (name and crest) takes the place of the pool team at their seat.
  return {
    ...base,
    teams: base.teams.map((t, i) => ({ ...t, isHuman: i === mySlot, ...(teamNames?.get(i) ? { name: teamNames.get(i)! } : {}), ...(i !== mySlot && gms?.get(i) ? { gm: gms.get(i) } : {}) })),
  };
}

/**
 * A pick from an All-Time room's log. The CPU's picks are made on one screen (its plan memory is
 * that screen's own), so every screen just lays down what the log says. A pick this board can't
 * take legally still goes in if the player is free (screens may disagree on a cap lookahead edge);
 * a player already gone becomes the cheapest one left — the same on every screen.
 */
export function applyServerPick(state: DraftState, playerId: string): DraftState {
  if (state.complete) return state;
  const legal = makePick(state, playerId);
  if (legal !== state) return legal;
  const free = playersById.get(playerId);
  const player = free && !state.draftedIds.has(playerId) ? free : [...availablePlayers(state)].sort((a, b) => a.fga - b.fga || a.id.localeCompare(b.id))[0];
  if (!player) return state;
  const teamIdx = currentTeamIndex(state);
  const team = state.teams[teamIdx];
  const draftedIds = new Set(state.draftedIds);
  for (const p of spansByNormalizedName.get(normalizePlayerName(player.playerName)) ?? [player]) draftedIds.add(p.id);
  const teams = state.teams.map((t, i) => (i === teamIdx ? { ...t, roster: [...t.roster, player] } : t));
  const pickNumber = state.round * TEAM_COUNT + state.pickInRound + 1;
  return advance({ ...state, teams, draftedIds, history: [...state.history, { pickNumber, teamId: team.id, playerId: player.id }] });
}

/** The CPU's pick for whoever is on the clock, human or not (a player out of time, or gone). */
export function resolveAutoPick(state: DraftState): DraftState | null {
  if (state.complete) return null;
  return resolveAutomatedPick(state);
}

/** A swap of a drafted player's years from an All-Time room's log (2026-11-13: years change live). */
export interface ServerSwap {
  /** Applied once this many picks are in (before the next one). */
  atPick: number;
  slot: number;
  playerName: string;
  spanId: string;
}

/**
 * A team swaps one drafted player's years — only to years no dearer than those drafted, and only
 * if the roster still fits under the cap (the solo game's rule). Anything else changes nothing,
 * the same on every screen.
 */
export function applySwap(state: DraftState, swap: ServerSwap): DraftState {
  const team = state.teams[swap.slot];
  if (!team) return state;
  const key = normalizePlayerName(swap.playerName);
  const at = team.roster.findIndex((p) => normalizePlayerName(p.playerName) === key);
  if (at < 0) return state;
  const next = (spansByNormalizedName.get(key) ?? []).find((p) => p.id === swap.spanId);
  const drafted = state.history.find((h) => h.teamId === team.id && normalizePlayerName(playersById.get(h.playerId)?.playerName ?? '') === key);
  const draftedFga = drafted ? (playersById.get(drafted.playerId)?.fga ?? 0) : team.roster[at].fga;
  if (!next || next.fga > draftedFga) return state;
  const roster = team.roster.map((p, i) => (i === at ? next : p));
  if (totalFga(roster.map((p) => p.fga)) > draftCapLimit(state)) return state;
  return { ...state, teams: state.teams.map((t, i) => (i === swap.slot ? { ...t, roster } : t)) };
}

/** The room's whole log on a fresh board: the swaps go in where they were made. */
export function replayRoom(base: DraftState, picks: string[], swaps: ServerSwap[]): DraftState {
  let s = base;
  const byPick = [...swaps].sort((a, b) => a.atPick - b.atPick);
  let k = 0;
  for (let i = 0; i <= picks.length; i++) {
    while (k < byPick.length && byPick[k].atPick === i) s = applySwap(s, byPick[k++]);
    if (i < picks.length && !s.complete) s = applyServerPick(s, picks[i]);
  }
  return s;
}
