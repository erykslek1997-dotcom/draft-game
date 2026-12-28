import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDraft,
  leaguePickSteps,
  currentTeamIndex,
  makePick,
  resolveAiPickIfNeeded,
  applyServerPick,
  applySwap,
  replayRoom,
  type ServerSwap,
  createMultiplayerDraft,
  resolveAutoPick,
  isHumanRosterImpossible,
  autoFinishDraft,
  draftCapLimit,
  draftBombSpan,
  isBombTurn,
  makeBombPick,
  TEAM_COUNT,
  ROUNDS,
  activeDraftPool,
  isPickLegal,
  type DraftState,
} from '../engine/draft';
import { leagueAt } from '../engine/leagues';
import { myStand } from '../online/career';
import { effectiveTalent } from '../engine/grades';
import { aiWorkerClient } from './aiWorkerClient';
import { roomRotation } from '../engine/rotation';
import { playerAutoRotation } from '../engine/rotationSearch';
import { spanOptionsFor } from '../engine/spanOptimizer';
import { aiRotation, finalizeAiRoster } from '../engine/finalizeAiRoster';
import { setAiDraftDebug } from '../engine/aiDrafter';
import { CAP_LIMIT, ROSTER_SIZE, BENCH_SLOT_COUNT } from '../engine/positions';
import { normalizePlayerName } from '../data/schema';
import type { PlayerSpan } from '../data/schema';
import type { Rotation, Team } from '../engine/types';
import DraftBoard from './DraftBoard';
import { AUTO_FINISH_FOR_TESTING } from './testingFlags';
import { NightLottery } from '../night/league';
import { teamCodes } from '../engine/teamNames';
import { Btn, H3, Kv, Mast, NightGame, Prompt, buzz, fmtCaps } from '../night/frame';
import ResultsScreen, { type ChallengeChallenger, type ShareCardStarter } from './ResultsScreen';
import type { FeedbackEntry } from './FeedbackToggle';
import { clearDraftSave, loadDraft, saveDraft, saveSlotFor } from './draftSave';
import type { DailyDraftDay } from '../dailyDraftDay';
import { ModeIntro, introSkipped } from '../night/ModeIntro';
import ModeIntroCard from '../night/ModeIntroCard';
import { clearDailyDraftResult } from './dailyDraftProgress';
import { setBombMask } from './bombMask';
import { BombLanding } from './BombCards';
import { cpuPickDelay } from './aiSpeed';

// 2026-09-17, user's own ask: a real "how to play?" affordance on the lottery screen, now that
// the intro's own always-visible rules list is gone (see App.tsx). This is the same five-item
// copy that used to live there — real engine constants now that we're safely inside the already
// lazy-loaded GameShell, unlike App.tsx's own hand-kept `DISPLAY_*` copies.
// A daily passes its own cap (2026-10-16).
const draftHowToPlay = (cap: number = CAP_LIMIT) => [
  { title: 'Draft', body: `${TEAM_COUNT} teams take turns, ${ROSTER_SIZE} rounds — one player each round, two at every position. You control one team; the rest are CPU.` },
  { title: 'PRIME', body: 'Every player’s number is his PRIME: how good his prime was, in today’s game. 90 is a star, 100 the all-time few.' },
  { title: 'Caps', body: `Every pick costs caps — a player's price is how many shots a game he took in those years. Your whole roster has to fit under ${cap} caps, so the best player isn't always the pick that fits.` },
  { title: 'Pairs', body: 'Two players share each position’s 48 minutes. Each point of PRIME between them is a minute more for the better one, from 24–24 up to 38–10. A star barely needs a backup; two alike split it.' },
  { title: 'Power Ranking', body: 'Every team gets a Team rating — talent, offense, defense, spacing, fit, rotation — and the Power Ranking orders the field before the season tips off.' },
  { title: 'Season', body: '82 games a team, every one played on the game engine. The top six go straight to the playoffs; 7 to 10 meet in the play-in.' },
  { title: 'Leagues', body: 'Every All-Time Draft of your own moves you on the ladder: 40 points for first in the Power Ranking, 25 more for the ring, and the bottom half loses some. A Mini Draft moves you half as far. Ten leagues, from High School to the Hall of Fame; the rivals draft better in each. A rematch or a friend’s board doesn’t count.' },
  { title: 'Daily points', body: 'In a daily, up to 100: 40 for your Power Ranking place, 60 for the season (record and playoffs), plus a streak bonus.' },
];

// 2026-08-16, user's own ask: span selection ("Choose Each Player's Span") and rotation-building
// stopped being their own dedicated full-screen phases here — that whole "screen" is gone, per
// the user's own words ("ten ekran wyrzucamy"). Both now happen INSIDE DraftBoard's Team tab
// (see that file's own docstring on the merged span+rotation section), reachable from the very
// first pick rather than gated until the draft ends, ending in one "Submit Team" action
// (`handleSubmitTeam` below) instead of two separate confirm screens.
type Phase = 'lottery' | 'draft' | 'results';

interface Props {
  /** 2026-09-25: seed + teams of a draft whose lottery the intro already showed while the player
   * data was still loading (see draftSetup.ts) — the draft is built from exactly these. */
  preset?: { seed: number; teams: Team[]; league?: number; unranked?: boolean };
  /** The intro's lottery asked to study the board first: the draft opens with the clock held. */
  studyFirst?: boolean;
  mode: 'developer' | 'player';
  /** 2026-08-07, user explicit ask: manually pick for every one of the 16 teams (not just the
   * one randomly-assigned human slot), with an optional causal reasoning note per pick. Deliberately
   * scoped to the DRAFT phase only — span selection and rotation-building afterward still only
   * involve the one `isHuman`-flagged team, exactly as today; the ask was specifically about
   * describing draft PICKS, not building 16 full rotations by hand. See draft.ts's own
   * `commissionerMode` docstring for why this is a separate flag from `isHuman`. */
  commissionerMode: boolean;
  /** 2026-08-16, user's own ask: whatever the human typed/randomized on the intro screen for
   * their own team's name — passed straight through to `createDraft` so THIS team (whichever
   * random slot it lands on) gets it instead of the normal random "Place Mascot" draw. Empty/
   * unset falls through to that random draw, same as always (see `createInitialTeams`'s own
   * docstring on the trim-and-fallback rule). */
  humanTeamName?: string;
  /** Returns the app to the intro screen — same "no confirmation" testing-convenience shape as
   * the old in-component Reset button had, just lifted up so the intro screen (which doesn't
   * load this module at all) can unmount it entirely. */
  onExit: () => void;
  /** 2026-09-24: continue the draft saved in localStorage (see `draftSave.ts`) instead of starting
   * a new one — the intro's "Continue draft" button. Falls back to a fresh draft if the save is
   * missing or unreadable. */
  resume?: boolean;
  /** Today's daily draft (2026-10-16): its seed, cap (every team) and rule (you only). It keeps
   * its own save, so leaving brings you back to the same draft — one try a day. */
  daily?: DailyDraftDay;
  /** An All-Time room (2026-11-13): the room's log is the draft. */
  mp?: AllTimeMp;
}

/** A friend's team after the draft: the years they chose and their rotation. */
export interface MpFinal {
  roster: string[];
  rotation: Rotation;
}

/** What the All-Time Draft needs from a multiplayer room (MultiMini.tsx keeps it up to date). */
export interface AllTimeMp {
  roomId: string;
  seed: number;
  mySlot: number;
  /** Players' names by team index; the rest are CPU GMs. */
  names: Map<number, string>;
  /** 2026-12-09: players' own team names by team index (their crests registered under those names). */
  teamNames?: Map<number, string>;
  /** Teams whose player is still here. */
  here: Set<number>;
  /** The room's pick log. */
  picks: string[];
  /** Years swapped live, with where in the log each went in. */
  swaps: (ServerSwap & { id: number })[];
  sendSwap: (atPick: number, playerName: string, spanId: string) => void;
  lastPickAt: number;
  clockS: number;
  now: () => number;
  leader: boolean;
  send: (pickNo: number, playerId: string) => void;
  peekLine?: string;
  sendPeek?: (p: { tab: string; upTo: number | null; eyeing?: string }) => void;
  /** Friends' submitted teams, by team index. */
  finals: Map<number, MpFinal>;
  sendFinal: (f: MpFinal) => void;
  /** The playoffs, round by round together. */
  playoffs?: { gate: number; waiting?: string; onShown: (roundsDone: number) => void };
}

/** Seconds everyone gets after the draft to set the years and the rotation; then it's automatic. */
export const ROTATION_WINDOW_S = 60;
/** How long the other screens give the leader before they send a CPU pick themselves, ms. */
const BACKUP_DELAY_MS = 4000;


/** How long after the rotation clock a screen waits for the teams still on their way, so all start from the same ones, s. */
const FINALS_GRACE_S = 6;

/** A friend's final team on every screen: what they sent, or (out of time) their drafted roster, auto rotation — the same
 * one their own screen makes. 2026-12-24 (e2e/online.mjs: every screen of a room played its own season): the season's
 * seed reads the rotation as it is written, and the database hands its positions back in another order. */
function friendTeam(t: Team, f: MpFinal | undefined): Team {
  if (f) {
    const roster = f.roster.map((id, i) => spanOptionsFor(t.roster[i]?.playerName ?? '').find((o) => o.id === id) ?? t.roster[i]).filter(Boolean) as PlayerSpan[];
    if (roster.length === t.roster.length) return { ...t, roster, rotation: roomRotation(f.rotation) };
  }
  return { ...t, rotation: roomRotation(playerAutoRotation(t.roster)) };
}

/**
 * Everything that touches the draft engine — split out of `App.tsx` (2026-07-30) so the intro
 * screen can render instantly instead of blocking on ~10MB of player/DARKO/WOWYR data. `App.tsx`
 * only loads this component (via `React.lazy`) once the user clicks "Start Draft," at which point
 * the load is expected and can show a real loading state instead of stalling the whole app before
 * it's shown anything at all. See the user's own report: "the game feels slow with loading data."
 * (Docstring for the `GameShell` component below.)
 */

/** Picks resolved per `setTimeout(0)` frame (audit AI-4: one synchronous call froze the page). */
const AUTO_FINISH_CHUNK = 6;
/** How long past its usual pace a CPU pick waits on the AI worker before the page makes it itself. */
// 2026-11-05: 2500 -> 10000. With the structured CPU rosters, a pick made on the page without the
// worker's plan breaks the shape most of the time (28% of teams whole in a test, 100% with plans);
// waiting a little longer for the worker is the better trade.
const WORKER_GRACE_MS = 10000;
/** The human's likeliest picks the worker looks ahead for, and how many CPU picks deep (2026-12-11). */
const SPEC_CANDIDATES = 4;
const SPEC_DEPTH = 6;
const TOTAL_PICKS = TEAM_COUNT * ROUNDS;
/** One slice of a rival's search on the page's own thread. */
const PAGE_SLICE_MS = 10;

/** `?draftSeed=123` on the URL replays a specific draft — the seed `createDraft` logs to the
 * console in dev. Any non-finite value is ignored and a fresh random seed is drawn as usual. */
function seedFromUrl(): number | undefined {
  if (typeof window === 'undefined') return undefined;
  const raw = new URLSearchParams(window.location.search).get('draftSeed');
  if (raw == null) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n >>> 0 : undefined;
}

/** 2026-09-17, "Duel na seedzie" follow-up — see ResultsScreen.tsx's `ChallengeChallenger`
 * docstring for the full "no backend, the URL IS the message" story. Reads the SAME `cn`/`co`/
 * `cr`/`cf`/`cs` params `copyChallengeLink` (ResultsScreen.tsx) writes; any missing/non-finite
 * headline piece and this returns `undefined` rather than a partially-filled comparison, since a
 * still-solo draft (no challenge link, or an old-style link from before this feature shipped) must
 * render exactly like it always has. `cs` (the starting five, "krótkie porównanie składów" —
 * user's own same-day follow-up ask) degrades independently: a missing/malformed roster blob
 * still shows the headline overall/rank comparison, just without the five-slot roster rows, rather
 * than throwing the whole comparison away over one optional field. Read once at mount, same as
 * `seedFromUrl` below — the URL doesn't change mid-draft, and neither should this. */
function challengerFromUrl(): ChallengeChallenger | undefined {
  if (typeof window === 'undefined') return undefined;
  const params = new URLSearchParams(window.location.search);
  const name = params.get('cn');
  const overall = Number(params.get('co'));
  const rank = Number(params.get('cr'));
  const fieldSize = Number(params.get('cf'));
  if (!name || !Number.isFinite(overall) || !Number.isFinite(rank) || !Number.isFinite(fieldSize)) return undefined;
  // 2026-09-17, user-reported live ("link do challange jest ABSURDALNIE długi" — the link is
  // absurdly long): `cs`/`cv`/`cx` used to be JSON objects with named keys, repeated per entry —
  // `cx` alone can carry 9+ rotation entries, so those repeated names (further bloated by percent-
  // encoding) were the dominant cost. All three now decode as plain positional tuples instead
  // (`copyChallengeLink`'s own docstring in ResultsScreen.tsx has the full before/after). No
  // legacy-format fallback: this whole feature shipped within the same session, before any real
  // link was shared outside it.
  let starters: ShareCardStarter[] = [];
  const rawStarters = params.get('cs');
  if (rawStarters) {
    try {
      const parsed: unknown = JSON.parse(rawStarters);
      if (Array.isArray(parsed) && parsed.every((s) => Array.isArray(s) && s.length === 2 && typeof s[0] === 'string' && typeof s[1] === 'string')) {
        starters = (parsed as [string, string][]).map(([position, name]) => ({ position, name }));
      }
    } catch {
      // Malformed/truncated `cs` (a manually-edited URL) — fall back to no roster rows rather
      // than dropping the whole comparison.
    }
  }
  // `cv`, the 7-metric breakdown (fixed order: talent/benchDepth/offense/defense/spacing/fit/
  // rotation) — same degrade-independently shape as `cs` above (a missing/malformed blob just
  // means no per-metric table, not no comparison at all).
  let scores: ChallengeChallenger['scores'];
  const rawScores = params.get('cv');
  if (rawScores) {
    try {
      const parsed: unknown = JSON.parse(rawScores);
      if (Array.isArray(parsed) && parsed.length === 7 && parsed.every((n) => typeof n === 'number')) {
        const [talent, benchDepth, offense, defense, spacing, fit, rotationScore] = parsed as number[];
        scores = { talent, benchDepth, offense, defense, spacing, fit, rotation: rotationScore };
      }
    } catch {
      // Same fallback shape as `cs` above.
    }
  }
  // `cx`, the full per-slot rotation (every contributor + minutes, not just the starter) — same
  // degrade-independently shape as `cs`/`cv` above.
  let rotation: ChallengeChallenger['rotation'];
  const rawRotation = params.get('cx');
  if (rawRotation) {
    try {
      const parsed: unknown = JSON.parse(rawRotation);
      if (
        Array.isArray(parsed) &&
        parsed.every((e) => Array.isArray(e) && e.length === 3 && typeof e[0] === 'string' && typeof e[1] === 'string' && typeof e[2] === 'number')
      ) {
        rotation = (parsed as [string, string, number][]).map(([slot, name, minutes]) => ({ slot, name, minutes }));
      }
    } catch {
      // Same fallback shape as `cs`/`cv` above.
    }
  }
  return { name, overall, rank, fieldSize, starters, scores, rotation };
}

/** Every URL param a duel/challenge link carries (see `seedFromUrl`/`challengerFromUrl`). */
const SHARED_LINK_PARAMS = ['draftSeed', 'lg', 'cn', 'co', 'cr', 'cf', 'cs', 'cv', 'cx'];

/** 2026-09-24: once a shared link's board/challenger have been read into state, drop them from
 * the address bar — otherwise every later "Play again" silently replayed the friend's board and
 * re-showed the same comparison forever. The results screen's own "Rematch" button is now the
 * deliberate way to replay a board. */
function stripSharedLinkParams() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  let changed = false;
  for (const key of SHARED_LINK_PARAMS) {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key);
      changed = true;
    }
  }
  if (changed) window.history.replaceState(window.history.state, '', url.toString());
}

const newDailyDraft = (daily: DailyDraftDay, humanTeamName?: string) =>
  createDraft(false, undefined, humanTeamName, daily.seed, undefined, { day: daily.day, cap: daily.cap, rule: daily.rule, bomb: daily.bomb });

/** A free draft in its league (2026-12-25); `unranked`: a friend's board or a rematch, which don't move you on the ladder. */
const leagueDraft = (humanTeamName: string | undefined, o: { seed?: number; teams?: Team[]; league?: number; unranked?: boolean }, commissionerMode: boolean): DraftState => ({
  ...createDraft(commissionerMode, undefined, humanTeamName, o.seed, o.teams, undefined, o.league),
  ...(o.unranked ? { unranked: true } : {}),
});

/** The Bomb daily hides his name from the whole draft; the results lift it (bombMask.ts). */
function maskBombOf(state: DraftState): DraftState {
  setBombMask(draftBombSpan(state)?.playerName ?? null);
  return state;
}

/** Today's daily from its own save, when that save is today's; an older day's save is dropped. */
function loadDailyDraft(daily: DailyDraftDay) {
  // A rerolled testing day never touches the saved one.
  if (daily.testing) return null;
  const slot = daily.mode === 'bomb' ? 'bomb' : 'daily';
  const saved = loadDraft(slot);
  if (saved && saved.state.dailyDay === daily.day) return saved;
  if (saved) clearDraftSave(slot);
  return null;
}

export default function GameShell({ mode, commissionerMode, humanTeamName, onExit, resume = false, preset, daily, studyFirst = false, mp }: Props) {
  const [resumed] = useState(() => (mp ? null : daily ? loadDailyDraft(daily) : resume && !commissionerMode ? loadDraft() : null));
  const [draftState, setDraftState] = useState<DraftState>(() =>
    mp ? replayRoom(createMultiplayerDraft(mp.seed, mp.mySlot, mp.names, mp.teamNames), mp.picks, mp.swaps) : maskBombOf(
      resumed?.state ??
        (daily
          ? newDailyDraft(daily, humanTeamName)
          : leagueDraft(humanTeamName, preset ?? { seed: seedFromUrl(), league: myStand().league, unranked: seedFromUrl() !== undefined }, commissionerMode)),
    ),
  );
  // Held while the draft is on (the initializer above sets it for the first paint); leaving the game
  // lifts it, so nothing else in the app hides a name. The results lift it themselves on the reveal.
  const bombName = draftBombSpan(draftState)?.playerName ?? null;
  const [bombNamed, setBombNamed] = useState(false);
  useEffect(() => {
    setBombMask(bombNamed ? null : bombName);
    return () => setBombMask(null);
  }, [bombName, bombNamed]);
  const howToPlay = draftHowToPlay(draftCapLimit(draftState));
  const [challenger, setChallenger] = useState<ChallengeChallenger | undefined>(() =>
    resumed ? resumed.challenger : challengerFromUrl(),
  );
  useEffect(() => {
    stripSharedLinkParams();
  }, []);
  // Dev-only console hook: `draftDebug()` turns on the per-pick value-breakdown log in
  // `pickForAi`, `draftDebug(false)` turns it back off. Paired with the seed `createDraft` logs,
  // this is the whole "why did the AI take him?" workflow — no UI surface, dev builds only.
  useEffect(() => {
    if (!import.meta.env.DEV || typeof window === 'undefined') return;
    (window as unknown as { draftDebug: (on?: boolean) => string }).draftDebug = (on = true) => {
      setAiDraftDebug(on);
      return `AI draft debug ${on ? 'ON' : 'off'}`;
    };
    return () => setAiDraftDebug(false);
  }, []);
  // 2026-08-16, user's own ask: a visible lottery-reveal moment for the already-randomized slot
  // assignment (see DraftLottery.tsx's own docstring — the randomization itself isn't new, only
  // this reveal step is) runs once, right after Start Draft, before the real board appears.
  // A draft whose lottery already ran on the intro (App.tsx's early lottery) starts on the board.
  const [phase, setPhase] = useState<Phase>(resumed?.season ? 'results' : mp || resumed || preset ? 'draft' : 'lottery');
  // the season of a free draft is kept from its first look to its last game
  const [inSeason, setInSeason] = useState(resumed?.season === true);
  const mpPicks = mp?.picks;
  const mpSwaps = mp?.swaps;
  // Swaps already on this board (by id). A swap goes in where the log says: normally right now
  // (the server takes one only at the board as it stands); one that arrives after later picks
  // rebuilds the board from the start.
  const appliedSwaps = useRef<Set<number>>(new Set(mp?.swaps.map((x) => x.id) ?? []));
  useEffect(() => {
    if (!mp || !mpPicks || !mpSwaps) return;
    const fresh = mpSwaps.filter((x) => !appliedSwaps.current.has(x.id));
    const late = fresh.some((x) => x.atPick < draftState.history.length);
    if (late) {
      for (const x of mpSwaps) appliedSwaps.current.add(x.id);
      setDraftState(replayRoom(createMultiplayerDraft(mp.seed, mp.mySlot, mp.names, mp.teamNames), mpPicks, mpSwaps));
      return;
    }
    if (fresh.length === 0 && mpPicks.length <= draftState.history.length) return;
    setDraftState((s) => {
      let next = s;
      for (let i = next.history.length; i <= mpPicks.length; i++) {
        for (const x of mpSwaps) {
          if (x.atPick === i && !appliedSwaps.current.has(x.id)) {
            appliedSwaps.current.add(x.id);
            next = applySwap(next, x);
          }
        }
        if (i < mpPicks.length && !next.complete) next = applyServerPick(next, mpPicks[i]);
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mpPicks, mpSwaps, draftState.history.length]);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!mp) return;
    const t = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [mp]);
  const [finalTeams, setFinalTeams] = useState<Team[] | null>(resumed?.season ? resumed.state.teams : null);
  // Owned here (not inside DraftBoard) so live in-draft reactions survive the phase transition
  // into ResultsScreen's export — see FeedbackToggle's own docstring for why this replaced the
  // old too_high/too_low dropdown flow.
  const [pickReactions, setPickReactions] = useState<Record<number, FeedbackEntry>>({});
  // 2026-08-07, Commissioner Mode's own per-pick "why" note — deliberately a separate free-text
  // field from `pickReactions` above, not a repurposing of it: `FeedbackEntry` is about flagging
  // a PROBLEM with a pick ("Co jest nie tak?" — what's wrong with this?), which doesn't fit a
  // neutral causal explanation for every single pick, most of which aren't complaints at all.
  const [pickReasoning, setPickReasoning] = useState<Record<number, string>>({});

  function handlePickReactionChange(pickNumber: number, entry: FeedbackEntry | undefined) {
    setPickReactions((prev) => {
      const next = { ...prev };
      if (entry) next[pickNumber] = entry;
      else delete next[pickNumber];
      return next;
    });
  }

  function handlePickReasoningChange(pickNumber: number, reasoning: string) {
    setPickReasoning((prev) => {
      const next = { ...prev };
      if (reasoning.trim()) next[pickNumber] = reasoning;
      else delete next[pickNumber];
      return next;
    });
  }

  // Auto-resolve AI turns during the draft — never in Commissioner Mode, where every team's pick
  // comes from the human via `handlePick` instead (see the effect's own early-return below).
  // `cpuPickDelay` (aiSpeed.ts) paces this effect.
  const [autoFinishing, setAutoFinishing] = useState(false);
  // "Study the board" off the lottery: the CPU teams wait until the player starts the clock.
  const [studying, setStudying] = useState(studyFirst);
  // 2026-11-05: the CPU picks are worked out in a Web Worker (aiWorkerClient.ts, engine/aiWorker.ts),
  // ahead of time — from the lottery on, and right after each human pick for every CPU pick up to the
  // human's next turn — with planned drafting on there. The page only lays each pick down at its
  // usual pace, timed from when the pick came on the clock, so the work hides behind that pace. If
  // the worker isn't available, the page drafts on its own thread as before.
  const ai = aiWorkerClient();
  const [aiTick, setAiTick] = useState(0);
  useEffect(() => ai.subscribe(() => setAiTick((n) => n + 1)), [ai]);
  const turnStartedAt = useRef({ index: -1, at: 0 });
  if (turnStartedAt.current.index !== draftState.history.length) turnStartedAt.current = { index: draftState.history.length, at: Date.now() };
  useEffect(() => {
    if ((phase !== 'draft' && phase !== 'lottery') || draftState.complete || draftState.commissionerMode || autoFinishing) return;
    if (draftState.teams[currentTeamIndex(draftState)].isHuman || draftState.pool !== activeDraftPool) return;
    ai.request(draftState);
  }, [ai, draftState, phase, autoFinishing]);
  // 2026-12-11 (the night measure: the CPU picks right after the human's waited 2-6 s): while the human is on the clock, the
  // worker works out the CPU picks that would follow his likeliest picks — the best legal players on the board (`SPEC_*`).
  useEffect(() => {
    if (mp || phase !== 'draft' || draftState.complete || draftState.commissionerMode || autoFinishing || draftState.pool !== activeDraftPool) return;
    if (!draftState.teams[currentTeamIndex(draftState)].isHuman) return;
    const taken = new Set(draftState.history.map((h) => h.playerId));
    const takenNames = new Set(draftState.teams.flatMap((t) => t.roster.map((p) => p.playerName)));
    const best = new Map<string, { id: string; tal: number }>();
    for (const p of draftState.pool) {
      if (taken.has(p.id) || takenNames.has(p.playerName)) continue;
      const tal = effectiveTalent(p);
      const b = best.get(p.playerName);
      if ((!b || tal > b.tal) && isPickLegal(draftState, p.id)) best.set(p.playerName, { id: p.id, tal });
    }
    const candidates = [...best.values()].sort((a, b) => b.tal - a.tal).slice(0, SPEC_CANDIDATES).map((c) => c.id);
    ai.speculate(draftState, candidates, SPEC_DEPTH);
  }, [ai, draftState, phase, autoFinishing, mp]);
  // Online: the room's log is the draft. A CPU team's pick (or a friend's who left or ran out of
  // time) is sent by the leading screen, the others step in a few seconds later if it didn't;
  // your own waits for you until your clock runs out.
  const mpSend = mp?.send;
  const mpIdx = currentTeamIndex(draftState);
  const mpTiming = mp
    ? { mine: mpIdx === mp.mySlot, owned: mp.names.has(mpIdx), here: mp.here.has(mpIdx), leader: mp.leader, ends: mp.lastPickAt + mp.clockS * 1000, now: mp.now() }
    : null;
  const mpKey = mpTiming ? `${draftState.history.length}|${mpTiming.here}|${mpTiming.leader}|${mpTiming.ends}|${Math.floor(mpTiming.now / 10_000)}|${aiTick}` : null;
  useEffect(() => {
    if (!mpTiming || !mpSend || phase !== 'draft' || draftState.complete) return;
    const pickNo = draftState.history.length + 1;
    let wait: number;
    if (mpTiming.mine) wait = mpTiming.ends - mpTiming.now;
    else if (!mpTiming.owned || !mpTiming.here) wait = cpuPickDelay(draftState.history.length, draftState.teams.length) + (mpTiming.leader ? 0 : BACKUP_DELAY_MS);
    else wait = mpTiming.ends - mpTiming.now + 1000 + (mpTiming.leader ? 0 : BACKUP_DELAY_MS);
    const timer = window.setTimeout(() => {
      const planned = !mpTiming.mine && ai.available ? ai.pickFor(draftState) : undefined;
      const next = planned ? makePick(draftState, planned) : resolveAutoPick(draftState);
      const pick = next && next !== draftState ? next.history[next.history.length - 1] : undefined;
      if (pick) mpSend(pickNo, pick.playerId);
    }, Math.max(0, wait));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mpKey, phase, draftState, mpSend]);

  useEffect(() => {
    if (mp) return;
    if (phase !== 'draft' || draftState.complete || draftState.commissionerMode || autoFinishing || studying) return;
    const teamIdx = currentTeamIndex(draftState);
    if (draftState.teams[teamIdx].isHuman) return;
    const viaWorker = ai.available && draftState.pool === activeDraftPool;
    const planned = viaWorker ? ai.pickFor(draftState) : undefined;
    let delay = cpuPickDelay(draftState.history.length, draftState.teams.length);
    const waited = Date.now() - turnStartedAt.current.at;
    // Still working (or still loading, on a slow phone): its pick re-renders this; past
    // `WORKER_GRACE_MS` over the pace the page makes the pick itself, the old way.
    if (viaWorker && !planned && ai.pending(draftState)) delay += WORKER_GRACE_MS;
    // 2026-12-25: a league rival's search on a page without a worker (an iPhone, a small phone) runs in slices behind the
    // pick's usual pace, so the screen never stops; with a worker it is only the fallback for a late one.
    if (draftState.league && !planned) {
      const layAt = Date.now() + Math.max(0, delay - waited);
      const steps = leaguePickSteps(draftState);
      let timer = window.setTimeout(slice, viaWorker ? Math.max(0, delay - waited) : 0);
      function slice() {
        const until = performance.now() + PAGE_SLICE_MS;
        let step = steps.next();
        while (!step.done && performance.now() < until) step = steps.next();
        if (!step.done) {
          timer = window.setTimeout(slice, 0);
          return;
        }
        const next = step.value;
        if (next) timer = window.setTimeout(() => setDraftState(next), Math.max(0, layAt - Date.now()));
      }
      return () => window.clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      const viaPlan = planned ? makePick(draftState, planned) : draftState;
      const next = viaPlan !== draftState ? viaPlan : resolveAiPickIfNeeded(draftState);
      if (next) setDraftState(next);
    }, Math.max(0, delay - waited));
    return () => clearTimeout(timer);
    // `aiTick`: a pick arriving from the worker re-runs this, so the page lays it down at once instead
    // of waiting out `WORKER_GRACE_MS` and drafting unplanned (2026-11-05: every CPU pick waited the
    // full grace and was made on the page — slow, and the structured rosters broke).
  }, [ai, aiTick, draftState, phase, autoFinishing, studying, mp]);

  // AUTO-FINISH (testing): resolves the draft in small chunks so the page keeps painting the
  // progress, then submits your team as drafted with an auto-built rotation.
  useEffect(() => {
    if (!autoFinishing || phase !== 'draft') return;
    const timer = setTimeout(() => {
      if (draftState.complete) {
        const human = draftState.teams.find((t) => t.isHuman);
        setAutoFinishing(false);
        if (human) handleSubmitTeam(human.roster, playerAutoRotation(human.roster));
        return;
      }
      const next = autoFinishDraft(draftState, AUTO_FINISH_CHUNK);
      if (next.history.length > draftState.history.length) setDraftState(next);
      else setAutoFinishing(false);
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFinishing, draftState, phase]);

  // Once the draft finishes, AI rosters are re-optimized once via the same knapsack
  // `optimizeSpans` used everywhere else (capped at CAP_LIMIT, matching the cap they drafted
  // under), then have their rotation auto-built. The human's roster is left as-is (still peak
  // spans) — they work through their own spans + rotation in DraftBoard's Team tab instead (see
  // that file's own docstring), not on a separate post-draft screen anymore.
  // `aiTeamsFinalized` is a one-shot guard, not a `phase` check like this effect used to use:
  // `phase` no longer changes away from 'draft' the moment the draft completes (the human keeps
  // working in the Team tab, still phase 'draft', until they hit Submit), so without a separate
  // guard this effect would re-fire on every render once `draftState.complete` goes true —
  // each firing produces a NEW `draftState` object, which would just re-trigger itself forever.
  const [aiTeamsFinalized, setAiTeamsFinalized] = useState(resumed?.season === true);
  useEffect(() => {
    if (!draftState.complete || aiTeamsFinalized) return;
    let cancelled = false;
    const finish = (rosterIds: string[][] | null) => {
      if (cancelled) return;
      setDraftState((s) => {
        const cpu = s.teams.filter((t) => !t.isHuman);
        return {
          ...s,
          teams: s.teams.map((t) => {
            // A friend's team waits for what they send (or the clock): see `handleSubmitTeam`.
            if (t.isHuman || t.gm) return t;
            const ids = rosterIds?.[cpu.indexOf(t)];
            const fromWorker = ids?.map((id, i) => spanOptionsFor(t.roster[i].playerName).find((o) => o.id === id));
            const roster = fromWorker && fromWorker.every(Boolean) ? (fromWorker as PlayerSpan[]) : finalizeAiRoster(t, draftCapLimit(s));
            return { ...t, roster, rotation: aiRotation(roster) };
          }),
        };
      });
      setAiTeamsFinalized(true);
    };
    // 2026-11-05: the window search (~2 s for fifteen teams) runs in the worker when it can.
    if (ai.available) void ai.finalize(draftState.teams.filter((t) => !t.isHuman), draftCapLimit(draftState)).then((ids) => finish(ids));
    else finish(null);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftState.complete, aiTeamsFinalized]);

  // 2026-09-24: each phase starts at the top of the page — Submit sits at the very bottom of the
  // Team tab, and the results screen used to open scrolled down to its last row.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [phase]);

  // 2026-09-24: autosave after every pick (and the post-draft AI finalization) while drafting;
  // a submitted team is finished, so its save is dropped, until its season begins.
  useEffect(() => {
    if (commissionerMode || daily?.testing || mp) return;
    if (phase === 'results' && inSeason && finalTeams) saveDraft({ ...draftState, teams: finalTeams }, challenger, true);
    else if (phase === 'results') clearDraftSave(saveSlotFor(draftState));
    else if (phase === 'draft' && draftState.history.length > 0) saveDraft(draftState, challenger);
  }, [draftState, phase, challenger, commissionerMode, daily, mp, inSeason, finalTeams]);

  function handlePick(playerId: string) {
    buzz();
    setStudying(false);
    if (mp) mp.send(draftState.history.length + 1, playerId);
    else setDraftState((s) => makePick(s, playerId));
  }

  // 2026-09-12, user-reported live ("nadal brak korelacji") — `DraftBoard`'s span dropdown used to
  // be a purely local preview (`humanSpanSelection`), never written back here, so a cheaper span
  // swap couldn't free any cap room `isPickLegal`'s own lookahead would actually honor for the
  // REST of the draft — only `DraftBoard`'s own `setHumanSpan` calls this, and only once it has
  // already verified the swap is safe (never costs more than the span originally drafted, and
  // never busts the real cap given everything else already committed) — this just applies it.
  function handleSwapHumanSpan(playerName: string, newSpanId: string) {
    // Online the swap goes through the room's log, so every screen judges the next picks the same way.
    if (mp && !draftState.complete) {
      mp.sendSwap(draftState.history.length, playerName, newSpanId);
      return;
    }
    const key = normalizePlayerName(playerName);
    const newSpan = spanOptionsFor(playerName).find((s) => s.id === newSpanId);
    if (!newSpan) return;
    setDraftState((s) => ({
      ...s,
      teams: s.teams.map((t) =>
        t.isHuman
          ? { ...t, roster: t.roster.map((p) => (normalizePlayerName(p.playerName) === key ? newSpan : p)) }
          : t,
      ),
    }));
  }

  // 2026-09-11, player-skeleton branch: `handleSkipToResults` (Tester-Mode-only "⚡ Skip to
  // Results (dev)") removed along with its button — see GameShell's own top-of-file docstring.

  // 2026-08-16, replaces the old two-step `handleSpanSelectionConfirmed`/`handleRotationConfirmed`
  // pair: DraftBoard's Team tab now collects both the human's final spans AND their rotation
  // itself (see that file's own docstring), and hands both back here at once from a single
  // Submit action — this is the only place either ever gets written into `draftState`/`finalTeams`.
  const [mySubmitted, setMySubmitted] = useState<{ roster: PlayerSpan[]; rotation: Rotation } | null>(null);
  function handleSubmitTeam(roster: PlayerSpan[], rotation: Rotation) {
    if (mp) {
      // Online: send it, then the season waits for everyone (or the clock).
      mp.sendFinal({ roster: roster.map((p) => p.id), rotation });
      setMySubmitted({ roster, rotation });
      return;
    }
    const teams = draftState.teams.map((t) => {
      if (t.isHuman) return { ...t, roster, rotation };
      // Defensive (audit DR-5): the one-shot `aiTeamsFinalized` effect optimizes AI spans and
      // builds their rotations after the draft completes, but the human can Submit on the same
      // render that enabled the button, before that effect fires. Finalize any AI team still
      // missing a rotation here too — `optimizeSpans` + `autoAssignRotation` are deterministic and
      // stable on an already-finalized roster, so this is a no-op once the effect has run.
      if (t.rotation) return t;
      const optimized = finalizeAiRoster(t, draftCapLimit(draftState));
      return { ...t, roster: optimized, rotation: aiRotation(optimized) };
    });
    setFinalTeams(teams);
    setPhase('results');
  }

  // Online: when the draft ends the rotation clock starts; the season opens once every friend has
  // sent their team, or the clock runs out (then the drafted roster, auto rotation — on every screen).
  const draftDoneAt = useRef<number | null>(null);
  if (mp && draftState.complete && draftDoneAt.current === null) draftDoneAt.current = mp.lastPickAt;
  const rotationLeft = mp && draftDoneAt.current !== null ? Math.max(0, Math.ceil((draftDoneAt.current + ROTATION_WINDOW_S * 1000 - mp.now()) / 1000)) : null;
  const graceOver = mp !== undefined && draftDoneAt.current !== null && mp.now() > draftDoneAt.current + (ROTATION_WINDOW_S + FINALS_GRACE_S) * 1000;
  const friendSlots = mp ? [...mp.names.keys()].filter((i) => i !== mp.mySlot) : [];
  const waitingFor = mp ? friendSlots.filter((i) => !mp.finals.has(i) && mp.here.has(i)).map((i) => mp.names.get(i)!) : [];
  useEffect(() => {
    if (!mp || !draftState.complete || !aiTeamsFinalized || phase !== 'draft') return;
    const human = draftState.teams.find((t) => t.isHuman)!;
    const timeUp = rotationLeft === 0;
    if (!mySubmitted && !timeUp) return;
    if (!mySubmitted) {
      const auto = { roster: human.roster, rotation: playerAutoRotation(human.roster) };
      mp.sendFinal({ roster: auto.roster.map((p) => p.id), rotation: auto.rotation });
      setMySubmitted(auto);
      return;
    }
    if (waitingFor.length > 0 && !graceOver) return;
    const mine = { roster: mySubmitted.roster, rotation: roomRotation(mySubmitted.rotation) };
    const teams = draftState.teams.map((t, i) => {
      if (t.isHuman) return { ...t, roster: mine.roster, rotation: mine.rotation };
      if (t.gm) return friendTeam(t, mp.finals.get(i));
      if (t.rotation) return t;
      const optimized = finalizeAiRoster(t, draftCapLimit(draftState));
      return { ...t, roster: optimized, rotation: aiRotation(optimized) };
    });
    setFinalTeams(teams);
    setPhase('results');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mp, draftState, aiTeamsFinalized, mySubmitted, waitingFor.length, rotationLeft === 0, graceOver, phase]);

  // Deliberately immediate, with no confirmation step: this is a testing convenience for
  // restarting a prototype draft quickly, and a confirm dialog would defeat that purpose.
  function handleReset() {
    onExit();
  }

  /** The season has begun, or it is over and nothing is left to come back to. */
  const keepSeason = useCallback((on: boolean) => {
    setInSeason(on);
    if (!on) clearDraftSave();
  }, []);

  /** 2026-09-24: "New draft" / "Rematch this board" on the results screen. With `seed` it's the
   * same board (same draft slots, same CPU tie-breaks) — the deliberate replacement for the old
   * accidental replay through a URL param that never went away; without, a fresh random draft. */
  function handleRematch(seed?: number) {
    const humanName = draftState.teams.find((t) => t.isHuman)?.name ?? humanTeamName;
    if (!daily?.testing) clearDraftSave(saveSlotFor(draftState));
    // A daily replays only in testing, and only today's draft.
    if (daily && !daily.testing) clearDailyDraftResult(daily.mode, daily.day);
    setBombNamed(false);
    setDraftState(maskBombOf(daily ? newDailyDraft(daily, humanName) : leagueDraft(humanName, seed === undefined ? { league: myStand().league } : { seed, league: draftState.league, unranked: true }, commissionerMode)));
    setChallenger(undefined);
    setFinalTeams(null);
    setAiTeamsFinalized(false);
    setInSeason(false);
    setPickReactions({});
    setPickReasoning({});
    setPhase('lottery');
  }

  // Only meaningful mid-draft: once the pool physically runs dry (fewer real players left than
  // the human still needs), their roster can never reach 9 no matter what happens from here.
  const rosterImpossible = phase === 'draft' && isHumanRosterImpossible(draftState);

  return (
    <>
      {rosterImpossible && (
        <div className="nt">
          <div className="drawer-dim" aria-hidden />
          <div className="dlg sm" role="alertdialog" aria-modal="true">
            <div className="dlg-head">
              <h2>The pool ran dry</h2>
            </div>
            <p className="lead">There aren’t enough undrafted players left for your team to ever reach ten.</p>
            <Btn onClick={handleReset}>Back to menu</Btn>
          </div>
        </div>
      )}
      {phase === 'lottery' && (
        <NightLottery
          teams={draftState.teams}
          rounds={ROUNDS}
          title={daily ? 'Daily All-Time Draft' : 'All-Time Draft'}
          sub={`${draftState.teams.length} teams · ${ROUNDS} rounds · a season after`}
          codeOf={(t) => teamCodes(draftState.teams).get(t.id) ?? ''}
          capLimit={draftCapLimit(draftState)}
          scouts={draftState.league !== undefined}
          howItWorks={[
            ...(draftState.league ? [['League', leagueAt(draftState.league).name] as [string, string]] : []),
            ['Each round', '1 player'],
            ['Order', 'Snake'],
            ['Roster', BENCH_SLOT_COUNT === 5 ? '2 per position' : `5 + ${BENCH_SLOT_COUNT} bench`],
            ...(BENCH_SLOT_COUNT === 5 ? [['Minutes', 'starter 34 · bench 14'] as [string, string], ['Players', 'one peak each'] as [string, string]] : []),
            ['PRIME', "each player's prime, in today's game"],
            ['Rivals', `${draftState.teams.length - 1} CPU GMs`],
            ['Then', 'Season + playoffs'],
          ]}
          onDone={() => setPhase('draft')}
          onStudy={
            draftState.history.length === 0
              ? () => {
                  setStudying(true);
                  setPhase('draft');
                }
              : undefined
          }
          links={{ onMenu: handleReset }}
          daily={Boolean(daily)}
          intro={
            // 2026-12-23: the pre-game (ModeIntro.tsx); a daily always shows it, with the day's rule (it took the place
            // of the daily's own rule screen).
            daily || !introSkipped('alltime')
              ? (start) => {
                  const bomb = draftBombSpan(draftState);
                  return (
                    <ModeIntro
                      mode="alltime"
                      cap={draftCapLimit(draftState)}
                      rounds={ROUNDS}
                      teams={draftState.teams}
                      daily={Boolean(daily)}
                      stand={draftState.league && !draftState.unranked ? myStand() : undefined}
                      rules={[
                        ...(daily && daily.rule.kind !== 'open' ? [{ title: daily.title, line: `${daily.ruleLine}. Only you: the CPU teams can still take them.` }] : []),
                        ...(daily?.bomb && bomb
                          ? [{ label: 'Only you', title: `A hidden player joins you in round ${daily.bomb.round}.`, line: `His ${fmtCaps(bomb.fga)} caps are set aside from your first pick; who he is waits for the results.` }]
                          : []),
                      ]}
                      cards={<ModeIntroCard mode="alltime" cap={draftCapLimit(draftState)} />}
                      onStart={start}
                    />
                  );
                }
              : undefined
          }
        />
      )}
      {phase === 'draft' && AUTO_FINISH_FOR_TESTING && !commissionerMode && (
        <div className="nt nt-test">
          <button type="button" className="lk-inline" onClick={() => setAutoFinishing(true)} disabled={autoFinishing}>
            {autoFinishing ? `Finishing… ${draftState.history.length} / ${TOTAL_PICKS}` : 'Auto-finish (testing)'}
          </button>
        </div>
      )}
      {phase === 'draft' && !autoFinishing && isBombTurn(draftState) && (
        <BombLanding
          span={draftBombSpan(draftState)!}
          round={draftState.bomb!.round}
          onContinue={() => setDraftState((s) => makeBombPick(s))}
        />
      )}
      {phase === 'draft' && mp && mySubmitted && (
        <NightGame
          aside={<Mast title="All-Time Draft" sub="Your team is in" />}
        >
          <Prompt eb={`Season tips off in ${Math.floor((rotationLeft ?? 0) / 60)}:${String((rotationLeft ?? 0) % 60).padStart(2, '0')}`} title="Waiting for the room" now>
            {waitingFor.length ? `${waitingFor.join(', ')} still setting the years and the rotation. Anyone out of time plays as drafted, auto rotation.` : 'Everyone is in.'}
          </Prompt>
          {/* 2026-12-24: beside the title a phone never showed it, and the wait was an empty screen. */}
          <section>
            <H3>The room</H3>
            {friendSlots.map((i) => (
              <Kv key={i} k={mp.names.get(i)} v={mp.finals.has(i) ? 'ready ✓' : mp.here.has(i) ? 'setting up…' : 'away · auto'} />
            ))}
          </section>
        </NightGame>
      )}
      {phase === 'draft' && !(mp && mySubmitted) && (
        <DraftBoard
          state={draftState}
          onPick={handlePick}
          mode={mode}
          pickReactions={pickReactions}
          onPickReactionChange={handlePickReactionChange}
          pickReasoning={pickReasoning}
          onPickReasoningChange={handlePickReasoningChange}
          onSubmitTeam={handleSubmitTeam}
          onSwapHumanSpan={handleSwapHumanSpan}
          howToPlay={howToPlay}
          onExit={handleReset}
          studying={studying}
          onStartClock={() => setStudying(false)}
          online={
            mp
              ? {
                  clock: draftState.complete ? (rotationLeft ?? 0) : Math.max(0, Math.ceil((mp.lastPickAt + mp.clockS * 1000 - mp.now()) / 1000)),
                  pickerName: mp.names.get(mpIdx),
                  pickerAway: mp.names.has(mpIdx) && !mp.here.has(mpIdx),
                  peekLine: mp.peekLine,
                  sendPeek: mp.sendPeek,
                }
              : undefined
          }
        />
      )}
      {phase === 'results' && finalTeams && (
        <ResultsScreen
          teams={finalTeams}
          history={draftState.history}
          mode={mode}
          onRestart={handleReset}
          onRematch={handleRematch}
          pickReactions={pickReactions}
          pickReasoning={pickReasoning}
          draftSeed={draftState.seed}
          league={draftState.league}
          unranked={draftState.unranked}
          howToPlay={howToPlay}
          challenger={challenger}
          online={Boolean(mp)}
          inSeason={inSeason}
          onSeason={mp || daily || commissionerMode ? undefined : keepSeason}
          syncPlayoffs={mp?.playoffs}
          daily={daily}
          bomb={daily?.bomb && draftBombSpan(draftState) ? { span: draftBombSpan(draftState)!, gem: daily.bomb.gem, named: bombNamed, onNamed: () => {
                  // Lifted before the re-render, so this very render shows his name everywhere.
                  setBombMask(null);
                  setBombNamed(true);
                } } : undefined}
        />
      )}
    </>
  );
}
