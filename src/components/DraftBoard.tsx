import { spanAwards } from '../engine/spanAwards';
import { offenseRatingGrade, defenseRatingGrade, playmakingRatingGrade, reboundingRatingGrade, shootingGrade } from '../engine/ratingScale';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ROLE_FILTERS, ROLE_POSITIONS, TEAM_KINDS, matchesRoleFilter } from './cardRoles';
import type { PlayerSpan, Position } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { TEAM_COUNT, ROUNDS, currentTeamIndex, dailyAlternative, draftBombSpan, draftCapLimit, isDailyRuleBlocked, isPickLegal, pickBlockReason, pickBudget, playerPositionOf, POSITION_SLOTS, pairsIn, positionFull, type DraftState } from '../engine/draft';
import { dailyRuleWords } from '../dailyDraftDay';
import { dailyRuleBlocks } from '../engine/dailyDraft';
import { ROSTER_SIZE, totalFga, STARTER_SLOTS } from '../engine/positions';
import { effectiveTalent } from '../engine/grades';
import { spanEndYears } from '../engine/era';
import { allStarCount } from '../engine/allStarLookup';
import { spanOptionsFor } from '../engine/spanOptimizer';
import RotationBuilder from './RotationBuilder';
import DepthChartBuilder from './DepthChartBuilder';
import MinutesTable from './MinutesTable';
import { DC, MIN_TABLE, pairsAt, ROT_PAIRS } from '../engine/rotation';
import { PairRotation } from './PairRotation';
import { primeClass, primeOf } from '../engine/prime';
import { capsHint, PickBar } from './PickBar';
import { DRAFT_EXPERIMENT } from '../engine/draftExperiment';
import type { Rotation, Team } from '../engine/types';
import {
  displayTierForSpan,
  tierRank,
} from '../engine/grades';
// The sixth-man-aware version of `tierContextFor` — see `tierContextWithSixthMan`'s own docstring
// for why this lives in `sixthMan.ts` rather than `grades.ts`. Aliased to the same name so every
// existing call site in this file (and `DraftPoolBrowser.tsx`, which imports it from here) keeps
// working unchanged and automatically picks up the 'Sixth Man' relabel.
import { tierContextWithSixthMan as tierContextFor } from '../engine/sixthMan';
import { teamLabel, teamCodes } from '../engine/teamNames';
import type { FeedbackEntry } from './FeedbackToggle';
import { upcomingPicks } from './DraftWarRoom';
import { bestPrimaryAssignment } from '../engine/rotation';
import { draftSaveKeys } from '../draftSaveSummary';
import { saveSlotFor } from './draftSave';
import { BOMB_NAME, isBombMasked, maskName, maskYears } from './bombMask';
import { BOMB_MIN_MINUTES } from '../engine/dailyBomb';
import { PlayerPeekModal } from './PlayerPeekModal';
import { CallSheet, CallWindow, PhoneChip, WarRoomBanner } from './PhoneDesk';
import { CALLS_PER_DRAFT, EMPTY_CALL_LOG, callOptions, logCall, placeCall, type CallId, type CallLog, type CallResult } from '../engine/deskCalls';
import { useBack } from '../night/back';
import { flare } from '../night/groundMood';
import { NSelect, Actions, Btn, CapBar, ClockBar, cx, EmptyNote, FaceContext, H3, Kv, Mast, NFace, NightGame, PhoneDock, Prompt, SubNote, TAP_TO_SHOW, Tally, buzz, fmtCaps, lastName, useStepScroll } from '../night/ui';
import { CapsBar, LoadMore, Notice, PickLog, PlayerTable, PosTabs, type NightRow } from '../night/draft';
import { BoardGrid, NineSlots, StretchTable } from '../night/alltime';
import { hunts } from './collection';
import { flyTo } from '../night/flight';
import { ScoutFile } from '../night/Scout';
import { NightConfirm, NightHowTo, NightSettings } from '../night/Dialogs';

/** Max player rows the Draft tab renders at once. The list is tier-sorted, so this is the top-N
 * players; anyone past it is reachable via search or a position filter (both land well under the
 * cap). Rendering all ~720 as expandable accordion rows was ~11s per keystroke. */
const DRAFT_LIST_LIMIT = 140;
/** 2026-09-14, user-reported live: how many of those (already-capped) rows actually show at once
 * before "See more" is needed — a separate, much smaller number purely for not overwhelming the
 * player with a wall of cards, independent of `DRAFT_LIST_LIMIT`'s own performance reasoning. */
// 2026-11-11 (the user: "zamiast tak długiej listy to lista która się zwija i jest krótsza"): ten
// at first, ten more a click, and "Show fewer" folds it back.
const DRAFT_VISIBLE_DEFAULT = 10;
const DRAFT_VISIBLE_STEP = 10;
/** The caps range's top: no stretch in the pool costs more. */
const CAPS_TOP = 30;

interface Props {
  state: DraftState;
  onPick: (playerId: string) => void;
  /** 'player' hides every judge-metric (TAL/O-TAL/D-TAL/POR/SPC) and sorts by real-world
   * reputation (career All-Star count, then a stable random tiebreak) instead of TAL, so a
   * draft plays like an actual blind scouting exercise off real box stats alone; 'developer'
   * (default) shows everything and sorts by TAL. */
  mode: 'developer' | 'player';
  /** Passed straight through to `DraftHistory` — see its own docstring. Owned by `GameShell` so
   * it survives the phase transition into the results screen's export. */
  pickReactions: Record<number, FeedbackEntry>;
  onPickReactionChange: (pickNumber: number, entry: FeedbackEntry | undefined) => void;
  /** Commissioner Mode's per-pick causal-reasoning notes — same lift-to-GameShell shape as
   * `pickReactions` above, passed straight through to `DraftHistory`. */
  pickReasoning: Record<number, string>;
  onPickReasoningChange: (pickNumber: number, reasoning: string) => void;
  /** 2026-08-16, user's own ask: the old "Choose Each Player's Span" screen and the rotation-
   * builder screen both went away as separate phases — both now live inside the Team tab below
   * (see that tab's own render block for the full rationale), ending in this one callback once
   * the human hits Submit. */
  onSubmitTeam: (roster: PlayerSpan[], rotation: Rotation) => void;
  /** 2026-09-12, user-reported live ("nadal brak korelacji" — the Team tab's own cap meter could
   * show real, saved cap room from a cheaper span swap that the Draft tab's actual pick-legality
   * gate never saw, since a swap was always a local `DraftBoard`-only preview never written back
   * into `state`). Applies a span swap for real, in `GameShell`'s own `draftState` — but ONLY when
   * `setHumanSpan` below has already verified it's safe (never costs more than the span originally
   * drafted, and never busts the real cap) — so every other read of the human's roster
   * (`isPickLegal`'s lookahead included) sees the same, single, real number from that point on. */
  onSwapHumanSpan: (playerName: string, newSpanId: string) => void;
  /** The mode's rules, shown in the "?" dialog next to the tier key. */
  howToPlay?: ReadonlyArray<{ title: string; body: string }>;
  /** 2026-09-24: back to the main menu (after a confirm — the draft is autosaved, see draftSave.ts). */
  onExit: () => void;
  /** 2026-09-25: the Draft Desk is open — GameShell holds CPU picks until it closes. */
  /** 2026-10-22: "Study the board" off the lottery — the clock is held until `onStartClock`. */
  studying?: boolean;
  onStartClock?: () => void;
  /** The CPU teams pick at once until it is your turn. */
  onSkip?: () => void;
  /** An All-Time room (2026-11-13): the pick clock, who runs which team, the live peek; no Desk. */
  online?: OnlineDraft;
}

export interface OnlineDraft {
  /** Seconds left on the pick on the clock. */
  clock: number;
  /** The person on the clock (a friend), shown with the clock; none for a CPU team. */
  pickerName?: string;
  pickerAway?: boolean;
  peekLine?: string;
  sendPeek?: (p: { tab: string; upTo: number | null; eyeing?: string }) => void;
}

export const ALL_POSITIONS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];

// Re-exported so `DraftPoolBrowser.tsx`'s existing `import { naturalPosition } from './DraftBoard'`
// keeps working unchanged — the actual implementation moved to `engine/naturalPosition.ts` (see
// that file's own docstring) specifically so `ResultsScreen.tsx` could use it too without
// statically pulling in this whole (deliberately lazy-loaded) component.
export { naturalPosition } from '../engine/naturalPosition';

export interface PlayerGroup {
  playerName: string;
  spans: PlayerSpan[];
}



/** Same pill shape/pattern as `SpacingTierBadge`, one hue family per band — kept fully distinct
 * from SPACING's own palette (see .rating-* in App.css) so the two badge columns never look like
 * they're describing the same scale when they sit in the same row. Takes a full span rather than
 * the raw TAL value — 2026-08-05, the user's position-based tier-cap rules (`overallTierForSpan`)
 * need O-TAL/D-TAL/FGA/position alongside TAL, the same reason `SpacingTierBadge` already needed
 * the player's identity for the Curry exception, not just the number. */


/** Sub-2-shot players are cap-construction pieces, not ordinary replacement-level players. The
 * underlying tier stays unchanged for talent/minutes rules; this is the explicit roster-role
 * label the AI and UI can share without pretending cheapness is basketball quality. */
function displayedOverallTier(span: PlayerSpan): string {
  // 2026-12-23 (the user: PRIME instead of the tier): his PRIME number.
  return String(primeOf(span));
}

/** 2026-09-12, user's explicit choice ("wariant A") from a 3-option mockup: the Draft tab's
 * player cards drop the text tier badge entirely and carry the tier as a colored frame + corner
 * flag around the whole card instead — same 11-tier palette `OVERALL_TIER_CLASS` already uses for
 * the text badge everywhere else (Team roster table, Rotation, the peek modal — all untouched,
 * this is scoped to the browsing grid only), just reused as a border/corner accent instead of a
 * pill background. `.at-player-card`'s parent `.at-shell` is fixed dark always (see that class's
 * own docstring — a broadcast-board look that deliberately ignores `prefers-color-scheme`), so
 * this reuses each tier's already-defined DARK-mode hue directly rather than forking another
 * light/dark pair that would only ever render one half of. */
/* 2026-09-12, user-reported live ("kolor różowy w all-nba nie do końca mi się podoba"): the
   original `.rating-allnba` hex (#b2a3f2) is a lightened dark-mode derivative of the light-mode
   indigo (#5b3fb0) — brightening it for dark-background contrast pulled it close enough to MVP's
   own pastel pink (#ec8ecb) that the two read as near-neighbors instead of distinct rungs. Shifted
   cooler/bluer (indigo, not lavender) so it stays clearly on the blue side of MVP's pink — same
   "cyan -> indigo -> magenta -> gold" ladder this palette was always meant to read as. */

/** Shared by `OverallTierBadge` and every "TAL {number}" display site — building this once and
 * reusing it for both the badge and the number next to it is what guarantees they can never
 * disagree (see `displayTalentForSpan`'s own docstring for why they used to). `playerName` is
 * needed for the GOAT-tier check (grades.ts) — every other field already came from `span`. */
// Moved to grades.ts (2026-08-14) so aiDrafter.ts (pure engine) can build a real tier-capped
// context too, without an engine file importing a React component — re-exported here (imported
// above) so this file's own and DraftPoolBrowser.tsx's existing call sites are unaffected.
export { tierContextFor };


/** Tooltip for a Draft button — says WHY a pick is blocked instead of one generic "over the cap"
 * line, since since 2026-09-24 a pick can also be blocked for leaving too little for the rest of
 * the roster (`pickBlockReason`'s 'reserve'), not only for busting the cap outright. */
export function draftButtonTitle(state: DraftState, spanId: string, canPick: boolean, currentTeam: Team, label?: string): string | undefined {
  if (!canPick) return `${teamLabel(currentTeam)} is picking…`;
  const reason = pickBlockReason(state, spanId);
  if (reason === 'position') return `You already have two ${playerPositionOf(spanId) ?? 'players at this position'}s. Every position takes two.`;
  if (reason === 'rule' && state.dailyRule) return `Today’s rule: ${dailyRuleWords(state.dailyRule).ruleLine.toLowerCase()}.`;
  if (reason === 'cap') return 'Over the cap. Pick a cheaper player, or cheaper years for this one.';
  if (reason === 'reserve') {
    const budget = pickBudget(state);
    return `You can spend up to ${budget.maxThisPick} caps here. The other ${budget.reserved} are for your last ${budget.slotsLeft - 1} pick${budget.slotsLeft - 1 === 1 ? '' : 's'}.`;
  }
  return label;
}







/** Spans arrive in dataset order, which for the generated players is effectively arbitrary —
 * a player's rows would jump around (2010-12, 2015-17, 2009-11...). Sorted chronologically so
 * an expanded player reads as a career from earliest to latest. `spanEndYears` is the same
 * label-parsing helper the engine uses, so an unparseable label degrades to a stable string
 * compare rather than throwing the order out. */
function byChronology(a: PlayerSpan, b: PlayerSpan): number {
  const aYears = spanEndYears(a.spanLabel);
  const bYears = spanEndYears(b.spanLabel);
  if (aYears.length > 0 && bYears.length > 0 && aYears[0] !== bYears[0]) return aYears[0] - bYears[0];
  return a.spanLabel.localeCompare(b.spanLabel);
}

function groupByPlayer(list: PlayerSpan[]): PlayerGroup[] {
  const map = new Map<string, PlayerSpan[]>();
  for (const p of list) {
    const arr = map.get(p.playerName);
    if (arr) arr.push(p);
    else map.set(p.playerName, [p]);
  }
  return Array.from(map.entries()).map(([playerName, spans]) => ({
    playerName,
    spans: [...spans].sort(byChronology),
  }));
}

/* ======================================================================
   2026-08-13 redesign: new `.at-shell` tab shell (Overview/Draft/Team/
   Rotation), scoped under `at-*` classes — see App.css's own header
   comment and draft_game_ui_redesign_spec.md memory for the full design
   history. First rollout pass: shell + the Draft tab fully rebuilt;
   Overview/Team are lighter adaptations of existing data; Rotation is a
   placeholder (real rotation-building only happens after span selection,
   a later phase this pass doesn't touch — see RotationBuilder.tsx).

   Real, honest deviations from the original mockup, made explicit here
   rather than silently:
   - No "Impact" column: `computeImpact`/`impact.ts`, referenced in this
     project's own memory, doesn't exist anywhere in the current engine
     (verified by search, not assumed) — dropped rather than fabricated.
   - O-TAL and D-TAL, and separately O-POR and D-POR, stay as TWO columns
     each rather than the mockup's one combined "Offense/Defense"/
     "Portability" column — the split was itself a deliberate, later,
     explicit user decision this redesign shouldn't quietly undo.
   - The mockup's flat one-row-per-player Draft table (implicitly "your
     peak span") is replaced with the SAME grouped/expandable-per-span
     interaction the app already had: the real draft mechanic depends on
     being able to draft a player's cheaper, non-peak span for cap
     reasons, which a peak-only row can't express.
   - The old per-span "Data" provenance badge (MEASURED/MIXED/MANUAL) is
     dropped from this pass — a real data-QA detail, not a player-facing
     decision signal, and the mockup never had a column for it either.
     Not lost forever, just out of scope for this rollout; re-add if the
     user wants it back.
   ====================================================================== */

// 2026-08-13, user's own follow-up right after the first version shipped: collapse the 4 mockup
// tabs down to 2 — "overview + draft jako jedno z nazwą DRAFT, team + rotation jako jedno z nazwą
// TEAM." Both merged tabs just stack their two former sections vertically in one `.at-card` panel
// rather than getting a real combined layout — a bigger redesign of the merged content wasn't
// asked for, just fewer top-level tabs.
type AtTab = 'draft' | 'team';



/** How long the taken cards take to fold away when the player's own turn comes. */
const GHOST_SWEEP_MS = 1600;

export default function DraftBoard({
  state,
  onPick,
  mode,
  onSubmitTeam,
  onSwapHumanSpan,
  howToPlay = [],
  onExit,
  studying = false,
  onStartClock,
  onSkip,
  online,
}: Props) {
  const showJudgeMetrics = mode === 'developer';
  const [search, setSearch] = useState('');
  // A rival's scouting file (2026-12-25), opened from his column on the draft board.
  const [scout, setScout] = useState<Team | null>(null);
  // 2026-10-14, the list redesign (the user: "gracz może sobie odznaczyć pokazywanie PG, SG itd"):
  // tick the positions the list shows. Until the player touches them, the starter slots already
  // filled are unticked (all shown again once the five is set); a touch makes the choice his.
  const [tab, setTab] = useState<Position | 'ALL' | null>(null);
  // Online: the room sees what you browse while you're on the clock.
  useEffect(() => {
    if (!online?.sendPeek || state.complete || !state.teams[currentTeamIndex(state)].isHuman) return;
    const t = window.setTimeout(() => online.sendPeek?.({ tab: tab ?? 'ALL', upTo: null }), 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, state.history.length]);
  const [roleFilter, setRoleFilter] = useState<string | null>(null);
  const [boardSort, setBoardSort] = useState<'best' | 'value' | 'cheapest' | 'priciest'>('best');
  // 2026-09-14, user-reported live ("rzucamy ponad 100 nazwisk na raz, za dużo informacji dla
  // użytkownika na raz" — throwing 100+ names at once is too much information at once): the
  // DRAFT_LIST_LIMIT=140 cap a few lines down exists for RENDER PERFORMANCE (see its own
  // docstring — an uncapped tier-sorted "ALL" view was ~11s per keystroke), not for how much a
  // person can actually scan at once, and this session's earlier "make it fill the whole screen"
  // pass only made that worse (more columns fit, same huge count). `visibleCount` is a second,
  // independent cap purely for how many of the already-computed `groups` get rendered — "See
  // more" below raises it in one comfortable-screenful steps; switching the search text or
  // position pill (an intentional re-browse) drops it back to the default via the effect below,
  // so a leftover expanded count from one search doesn't carry over and immediately dump a wall of
  // cards under the next one.
  const [visibleCount, setVisibleCount] = useState(DRAFT_VISIBLE_DEFAULT);
  useEffect(() => {
    setVisibleCount(DRAFT_VISIBLE_DEFAULT);
  }, [search, tab, roleFilter, boardSort]);
  const [fgaMin, setFgaMin] = useState('0');
  const [fgaMax, setFgaMax] = useState('30');
  // 2026-09-11, user-reported live ("zacina się jak filtrujemy fga") — every keystroke here used
  // to force the whole `enrichedGroups` memo below (every player group, not just the filtered-out
  // spans) to re-filter and re-run its reduce/sort. Each individual span touch is now cache-hit-
  // cheap (the `tierContextWithSixthMan` cache fix, sixthMan.ts), but the group-level bookkeeping
  // alone still measured 60-180ms per keystroke live — a real stutter while actively typing.
  // Debouncing the value the memo actually reacts to (not what the input displays, which stays
  // instant either way) means typing itself never blocks; only the recompute waits for a pause.
  const [fgaMinDebounced, setFgaMinDebounced] = useState(fgaMin);
  const [fgaMaxDebounced, setFgaMaxDebounced] = useState(fgaMax);
  useEffect(() => {
    const t = setTimeout(() => setFgaMinDebounced(fgaMin), 200);
    return () => clearTimeout(t);
  }, [fgaMin]);
  useEffect(() => {
    const t = setTimeout(() => setFgaMaxDebounced(fgaMax), 200);
    return () => clearTimeout(t);
  }, [fgaMax]);
  // One player's window at a time.
  const [peekPlayer, setPeekPlayer] = useState<string | null>(null);
  // A face on the board or the team opens his card, with Draft when he's still there.
  const openFace = (span: PlayerSpan) => setPeekPlayer(span.playerName);
  // 2026-10-14, the Big Board: your own ranking of who you want next, kept per draft like the
  // saved draft (and dropped with an earlier draft's; the old scouting rounds go too).
  const bigBoardKey = `draftverse.bigboard.v1.${state.seed}`;
  const [bigBoard, setBigBoard] = useState<string[]>(() => {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && ((key.startsWith('draftverse.bigboard.v1.') && key !== bigBoardKey) || key.startsWith('draftverse.scout'))) localStorage.removeItem(key);
      }
      const raw = localStorage.getItem(bigBoardKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  // 2026-10-15, Phone the Desk (PhoneDesk.tsx, engine/deskCalls.ts): the calls used this draft,
  // kept per draft seed like the Big Board.
  const callsKey = `draftverse.calls.v1.${state.seed}`;
  const [callLog, setCallLog] = useState<CallLog>(() => {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.startsWith('draftverse.calls.v1.') && key !== callsKey) localStorage.removeItem(key);
      }
      const raw = localStorage.getItem(callsKey);
      return raw ? { ...EMPTY_CALL_LOG, ...(JSON.parse(raw) as CallLog) } : EMPTY_CALL_LOG;
    } catch {
      return EMPTY_CALL_LOG;
    }
  });
  function saveCallLog(next: CallLog) {
    setCallLog(next);
    try {
      localStorage.setItem(callsKey, JSON.stringify(next));
    } catch {
      // storage unavailable — the calls still count for this session
    }
  }
  const [callSheetOpen, setCallSheetOpen] = useState(false);
  const [activeCall, setActiveCall] = useState<{ result: CallResult | null; number: number | null } | null>(null);
  const [warRoomShowAll, setWarRoomShowAll] = useState(false);
  const callPickNo = state.round * TEAM_COUNT + state.pickInRound;
  const warRoomSet = useMemo(
    () => (callLog.warRoomPick === callPickNo && callLog.warRoom && !warRoomShowAll ? new Set(callLog.warRoom) : null),
    [callLog.warRoomPick, callLog.warRoom, callPickNo, warRoomShowAll],
  );
  useEffect(() => setWarRoomShowAll(false), [callPickNo]);
  function placeDeskCall(id: CallId) {
    setCallSheetOpen(false);
    setActiveCall({ result: null, number: null });
    // A beat for the "dialling" frame: the War Room scores up to forty rosters.
    window.setTimeout(() => {
      const result = placeCall(id, state, state.seed);
      const next = logCall(callLog, result, state);
      saveCallLog(next);
      setActiveCall({ result, number: id === 'moonbat' ? null : next.used.length });
    }, 30);
  }
  function saveBigBoard(next: string[]) {
    setBigBoard(next);
    try {
      localStorage.setItem(bigBoardKey, JSON.stringify(next));
    } catch {
      // storage unavailable — the board still works for this session
    }
  }
  function toggleBigBoard(name: string) {
    saveBigBoard(bigBoard.includes(name) ? bigBoard.filter((n) => n !== name) : [...bigBoard, name]);
  }
  const [activeTab, setActiveTab] = useState<AtTab>('draft');
  // on a phone the role, the sort and the caps wait behind one button, so the players start higher (2026-12-28)
  const [filtersOpen, setFiltersOpen] = useState(false);
  // 2026-10-14 (playtest: "po skończonym drafcie mogłoby przenosić automatycznie do zakładki Team"):
  // the last pick in, the Team tab opens — your years and rotation are what's left to do.
  useEffect(() => {
    if (!state.complete) return;
    setActiveTab('team');
    window.scrollTo({ top: 0 });
  }, [state.complete]);
  const [confirmExit, setConfirmExit] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const closeHelp = useCallback(() => setHelpOpen(false), []);
  // The draft board over the list, one button away (mockup `#board`).
  const [boardShown, setBoardShown] = useState(false);
  useBack((boardShown || (activeTab === 'team' && !state.complete)) && (() => (setBoardShown(false), setActiveTab('draft'))));
  const closeExitDialog = useCallback(() => setConfirmExit(false), []);
  // Collision-safe team codes for the Overview grid's broadcast-style chips — must be computed
  // across the whole `state.teams` list at once, not per-team, since `teamCodes` resolves
  // collisions (e.g. Charleston vs Charlotte both wanting "CHA") relative to every other team's
  // code. Team names/order never change mid-draft (only each team's own `roster` grows), so the
  // actual code assignments are stable for the whole draft even though `state.teams` gets a new
  // array reference on every pick — memoised mainly so the many renders that touch neither (tab
  // switches, search typing, legend toggles) skip redoing the collision pass for nothing.
  const teamCodeByTeamId = useMemo(() => teamCodes(state.teams), [state.teams]);

  const teamIdx = currentTeamIndex(state);
  const currentTeam = state.teams[teamIdx];
  // 2026-08-16, user's own ask: the player list stays browsable during a CPU turn now (it used to
  // disappear behind a full "X is thinking…" placeholder) — this just gates the actual DRAFT
  // action, reused at both `at-draft-btn` call sites below instead of repeating the same
  // condition inline everywhere.
  const canPick = currentTeam.isHuman || state.commissionerMode;
  // Real bug caught while making the change above: the Team tab (cap meter/roster-so-far) and
  // the Draft tab's "Cap remaining" label both read straight off `currentTeam` — fine on your own
  // turn (currentTeam IS the human then), silently wrong on a CPU turn (shows the CPU's cap/
  // roster instead of yours). Invisible before now because a CPU turn used to hide the whole
  // Draft tab behind the placeholder this same pass removed, and apparently nobody opened the
  // Team tab specifically during a CPU turn to notice it there. `humanTeam` is the fix outside
  // Commissioner Mode, where exactly one team is ever really "yours"; INSIDE Commissioner Mode,
  // `currentTeam` stays correct as-is — you're deliberately building whichever team is currently
  // on the clock, not one fixed team, so `teamForPanels` only swaps behavior in normal play.
  const humanTeam = state.teams.find((t) => t.isHuman)!;
  const teamForPanels = state.commissionerMode ? currentTeam : humanTeam;
  // Every team's cap: the real 100.9, or the day's in a daily (2026-10-16).
  const capLimit = draftCapLimit(state);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The Bomb daily: the hidden player still to come sits in his round with his caps set aside.
  const bombSpan = draftBombSpan(state);
  const bombLanded = !!bombSpan && humanTeam.roster.some((p) => p.id === bombSpan.id);
  const bombMinimum = useMemo(
    () => (bombSpan ? { playerId: bombSpan.id, minutes: BOMB_MIN_MINUTES, label: BOMB_NAME } : undefined),
    [bombSpan],
  );

  // 2026-08-16, user's own ask: span selection + rotation-building moved off their own dedicated
  // post-draft screens and into the Team tab below, reachable from the human's very first pick —
  // always against `humanTeam` specifically (never `teamForPanels`), same "Commissioner Mode
  // still only ever builds the ONE isHuman team's span/rotation" scoping this file's own
  // `teamForPanels` comment above already documents for the roster table.
  // Keyed by normalized player name (one entry per drafted PICK, not per real-world player who
  // could have several spans in the pool) — same shape the old SpanSelectionScreen used.
  const [humanSpanSelection, setHumanSpanSelection] = useState<Record<string, string>>({});

  // 2026-09-12, user-reported live ("nadal brak korelacji") + user's own explicit direction
  // ("zamiana w dół = realna, od razu"): the FGA a pick was actually drafted at is the one number
  // `isPickLegal`'s lookahead already promised every OTHER team it wouldn't exceed — so swapping
  // to anything AT OR BELOW that original number can never retroactively invalidate a decision the
  // AI already made, and is safe to commit for real, immediately. Swapping ABOVE it stays exactly
  // what it always was: a local preview, gated for real only at Submit (`chosenRosterOverCap`).
  // A `ref` (not state) because this is pure bookkeeping the render output never reads directly —
  // only `setHumanSpan` below consults it — and it must never reset a key once captured, including
  // across the very re-render a real commit itself causes.
  const originalPeakFgaByKeyRef = useRef<Map<string, number>>(new Map());
  useEffect(() => {
    for (const p of humanTeam.roster) {
      const key = normalizePlayerName(p.playerName);
      if (!originalPeakFgaByKeyRef.current.has(key)) {
        originalPeakFgaByKeyRef.current.set(key, p.fga);
      }
    }
  }, [humanTeam.roster]);

  function setHumanSpan(key: string, spanId: string, playerName: string, options: PlayerSpan[]) {
    const chosen = options.find((o) => o.id === spanId);
    const originalPeakFga = originalPeakFgaByKeyRef.current.get(key);
    if (chosen && originalPeakFga !== undefined && chosen.fga <= originalPeakFga) {
      // Re-verify against the FULL roster, not just this one player — a real commit that would
      // itself bust the cap (e.g. swapping back up toward peak after the freed room from an
      // earlier real downward swap was already spent on a different pick) must still fall back to
      // preview-only, same as any ordinary above-peak swap.
      const wouldBeRoster = humanTeam.roster.map((p) => (normalizePlayerName(p.playerName) === key ? chosen : p));
      if (totalFga(wouldBeRoster.map((p) => p.fga)) <= capLimit) {
        onSwapHumanSpan(playerName, spanId);
        // The real roster (read via `draftedSpan` below) now already reflects this choice — no
        // local override left to fall back from, so a later render doesn't have two conflicting
        // sources of truth for the same key.
        setHumanSpanSelection((prev) => {
          if (!(key in prev)) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
        return;
      }
    }
    setHumanSpanSelection((prev) => ({ ...prev, [key]: spanId }));
  }

  // One entry per drafted pick, options sorted best-TAL-first (same convention the old
  // SpanSelectionScreen used) — recomputed only when the human's own roster actually changes
  // (grows by a pick), not on every render.
  const humanSpanOptions = useMemo(
    () =>
      humanTeam.roster.map((p) => ({
        key: normalizePlayerName(p.playerName),
        playerName: p.playerName,
        draftedSpan: p,
        // 2026-12-22 (PEAK_ONLY, the All-Time Draft): the drafted peak is his only window.
        options: DRAFT_EXPERIMENT.spanPoolMode === 'peak' && !state.dailyDay ? [p] : [...spanOptionsFor(p.playerName)].sort((a, b) => effectiveTalent(b) - effectiveTalent(a)),
      })),
    [humanTeam.roster],
  );
  // The human's roster as it should actually be scored: each drafted pick resolved to whichever
  // span the player chose in the dropdown below, falling back to the drafted (peak) span until
  // they pick something else — same fallback `SpanSelectionScreen` used to seed from.
  // 2026-09-12, user-reported live (Auto-finish appearing to hang on a full 144-pick draft): this
  // used to be a bare `.map()` in the render body — a brand-new array (and options) on every
  // single DraftBoard render, human pick or not. Harmless while the Rotation card unmounted
  // whenever you weren't on the Team tab (see that card's own "always mounted" fix above), but
  // once it stays mounted for the WHOLE draft, an unstable `roster` prop forces it to fully
  // re-render — and re-run its own `optionsFor`/`benchWithMinutes` work — on all 143 OTHER teams'
  // picks too, not just the human's 9. Real `autoFinishDraft` timing in isolation (`tsx`, no React)
  // stayed ~19-20s with or without today's rotation changes — the slowdown was this render, not
  // the engine. Memoized so AI-only picks (`humanSpanOptions`/`humanSpanSelection` both unchanged)
  // return the SAME array reference, letting `RotationBuilder`'s own `React.memo` (see that
  // component) skip re-rendering entirely for them.
  const chosenHumanRoster: PlayerSpan[] = useMemo(
    () =>
      humanSpanOptions.map(({ key, draftedSpan, options }) => {
        const chosenId = humanSpanSelection[key];
        return options.find((o) => o.id === chosenId) ?? draftedSpan;
      }),
    [humanSpanOptions, humanSpanSelection],
  );
  // Same "AI-only picks shouldn't re-render the Rotation card" fix as `chosenHumanRoster` above —
  // an inline `(rotation) => onSubmitTeam(chosenHumanRoster, rotation)` at the call site is a new
  // function every render regardless of any memoization upstream, which alone would defeat
  // `RotationBuilder`'s own `React.memo`. Refs hold the latest values so this callback's identity
  // never changes at all, independent of whether `onSubmitTeam` itself is stable in its parent.
  /** A daily's rule holds for your years too (2026-10-16): the years picker offers no decade and
   * no second MVP-tier stretch the rule keeps from you, read against the years you have chosen
   * for everyone else — so the five you submit always keeps to it. */
  function yearsAllowedToday(spanOpt: { key: string; options: PlayerSpan[] }, selectedId: string): PlayerSpan[] {
    const rule = state.dailyRule;
    if (!rule || state.commissionerMode) return spanOpt.options;
    const others = chosenHumanRoster.filter((p) => normalizePlayerName(p.playerName) !== spanOpt.key);
    return spanOpt.options.filter((o) => o.id === selectedId || !dailyRuleBlocks(rule, o, others));
  }
  const chosenHumanRosterRef = useRef(chosenHumanRoster);
  chosenHumanRosterRef.current = chosenHumanRoster;
  const onSubmitTeamRef = useRef(onSubmitTeam);
  onSubmitTeamRef.current = onSubmitTeam;
  const handleRotationConfirm = useCallback((rotation: Rotation) => {
    onSubmitTeamRef.current(chosenHumanRosterRef.current, rotation);
  }, []);

  // 2026-09-11, user's own inspiration screenshot ("po prawej nasz zespół... jeden element" —
  // Draft and Team merged into one screen, a persistent team sidebar next to the player cards):
  // same optimal starter-slot search `finalizeQuickRotation`/QuickFive's own team panel already
  // use for the identical need there, so this sidebar reads as PG/SG/SF/PF/C coverage instead of
  // draft order. Read-only here (span-swap + full rotation-minute editing stay on the Team tab —
  // deliberately scoped smaller for this pass; see this session's own conversation for why) —
  // this is "what do I already have" at a glance while still browsing the board.
  // 2026-09-12, code-review fix: this briefly read `chosenHumanRoster` (the span-swap PREVIEW),
  // on the stated belief that it'd match "the Team tab's own cap meter right below it" — but the
  // cap bar actually living right below it in this SAME sidebar (`at-draft-sidebar-cap`, a few
  // lines down) deliberately stays on the REAL `currentFgas`/`humanTeam.roster`, precisely to
  // avoid ever promising more draftable room than `isPickLegal` actually enforces (the exact
  // failure mode a real user report already caught once this session for the old inline label).
  // So for one card to ever show an UPWARD (not-yet-committed) span swap, the roster grid/bench
  // here would show the swapped, pricier player while the cap number beside it didn't move —
  // reopening that same "two adjacent numbers disagree" complaint in a new spot. Back to
  // `humanTeam.roster` so every number in this read-only summary card is the same real, enforced
  // state; the Team tab remains the one place an upward swap actually previews (roster table +
  // its own cap meter both already consistently read `chosenHumanRoster`/`displayFgas` there).
  // 2026-11-06, the user ("mam McHale w S5 a podczas draftu jest ławkowiczem"): Your Nine follows the
  // five starting in the rotation; a spot the rotation leaves open falls back to the best fit.
  const [rotationStarters, setRotationStarters] = useState<Partial<Record<Position, string>>>({});
  const humanAssignment = useMemo(() => {
    const auto = bestPrimaryAssignment(humanTeam.roster).assignment;
    const byName = new Map(humanTeam.roster.map((p) => [p.playerName, p]));
    const chosen: Partial<Record<Position, PlayerSpan>> = {};
    // One player, one card: a rotation saved before the move fix (2026-11-11) can still list him at
    // two slots — the first keeps him, the other falls back to the best fit.
    const used = new Set<string>();
    for (const slot of STARTER_SLOTS) {
      const p = rotationStarters[slot] ? byName.get(rotationStarters[slot]!) : undefined;
      if (p && !used.has(p.id)) {
        chosen[slot] = p;
        used.add(p.id);
      }
    }
    for (const slot of STARTER_SLOTS) if (!chosen[slot] && auto[slot] && !used.has(auto[slot]!.id)) {
      chosen[slot] = auto[slot];
      used.add(auto[slot]!.id);
    }
    return chosen;
  }, [humanTeam.roster, rotationStarters]);

  // 2026-10-14: the Draft Desk (three pundits after your third pick) and the rim-pressure note
  // left the free flow with the screen redesign; they come back as lifelines (TODO.md).

  // True whenever the Team tab's roster table is actually showing the human's own roster — always
  // true outside Commissioner Mode (`teamForPanels` IS `humanTeam` then), only sometimes true
  // inside it (only when the human's own team happens to be the one currently on the clock).
  // Gates both the inline span dropdown below and which FGA numbers the cap meter reads.
  const isViewingHumanRoster = teamForPanels.id === humanTeam.id;
  const humanSpanOptionsByKey = new Map(humanSpanOptions.map((o) => [o.key, o]));

  const currentFgas = teamForPanels.roster.map((p) => p.fga);
  const draftComplete = humanTeam.roster.length >= ROSTER_SIZE;
  // 2026-09-12: `currentFgas` above (read straight off `humanTeam.roster`, the REAL `state`) is
  // now already correct on its own for a swapped-down player — see `setHumanSpan`'s own docstring
  // for why a downward swap commits for real into `state` instead of staying a local preview like
  // every earlier iteration of this line did. `displayFgas` only still needs to differ from
  // `currentFgas` for the one case that's genuinely still preview-only: an UPWARD swap (pricier
  // than originally drafted), which `chosenHumanRoster` reflects but `state` deliberately never
  // does until Submit (`chosenRosterOverCap` below is that gate). Both numbers agree automatically
  // for every other case, which is the actual fix for the repeated "brak korelacji" reports.
  const displayFgas = isViewingHumanRoster
    ? [...chosenHumanRoster.map((p) => p.fga), ...(bombSpan && !bombLanded ? [bombSpan.fga] : [])]
    : currentFgas;
  // The human's chosen-span roster measured against the cap — the span dropdown can pick a
  // pricier span than was drafted, and nothing downstream clamps it (see the Submit button).
  const chosenRosterFga = totalFga(chosenHumanRoster.map((p) => p.fga));
  const chosenRosterOverCap = chosenRosterFga > capLimit;

  // 2026-09-02: group the FULL, immutable pool once — not `availablePlayers(state)`, which
  // returns a new array every pick, forcing the expensive per-player enrichment below to re-run
  // on every single CPU pick during an auto-draft (~325 players × 5+ `computeX`, several times a
  // second — the real "bardzo wolno"). Drafted players are filtered out cheaply in `groups`.
  const allGroups = useMemo(() => groupByPlayer(state.pool), [state.pool]);

  // The position he played the most seasons at, so a player appears under exactly one
  // position column instead of every position any single span's primary/secondary touched.
  function careerPosition(g: PlayerGroup): Position {
    const counts = new Map<Position, number>();
    for (const span of g.spans) counts.set(span.primaryPosition, (counts.get(span.primaryPosition) ?? 0) + 1);
    return ALL_POSITIONS.reduce((best, pos) => ((counts.get(pos) ?? 0) > (counts.get(best) ?? 0) ? pos : best), ALL_POSITIONS[0]);
  }

  // 2026-08-19, user's explicit ask ("FULL BOARD FOR HUMAN" / "show everyone" — confirmed via
  // AskUserQuestion, scoped to visibility only): this used to filter down to only cap-legal
  // spans, so a genuinely affordable player could vanish from the list entirely if some OTHER
  // span of theirs happened to fail the lookahead check (`strictPickLegal`, draft.ts — which
  // since 2026-09-24 applies to the human again, gating the Draft button, never visibility). Every undrafted span now stays visible regardless of
  // legality — the actual 100.9 FGA cap itself is untouched and still real; a span that would
  // bust it outright still can't actually be drafted (`isPickLegal` still gates the Draft button
  // itself, at both the collapsed and expanded row below), it just isn't hidden from view first.
  const legalGroups = allGroups;

  const fgaMinNum = Number(fgaMinDebounced);
  const fgaMaxNum = Number(fgaMaxDebounced);
  const fgaFilterActive = Number.isFinite(fgaMinNum) && Number.isFinite(fgaMaxNum);

  // Every judge metric computed exactly once per visible player here, not once per sort
  // comparison and again for display. `Array.sort` on ~325 players calls its comparator
  // roughly n*log2(n) ≈ 2,700 times — the previous version called `computeTalent` fresh
  // inside the comparator every single time (measured: ~2s of a ~2.6s render, purely from
  // that redundancy), then the render below recomputed the same values a second time for
  // display. `showJudgeMetrics` gates the other five so player mode — which never displays
  // or sorts by them — doesn't pay for them at all.
  //
  // 2026-09-01: split into two memos. The expensive per-player enrichment (TAL/tier/O/D/POR/
  // spacing/durability over every span) now runs only when the pool, the FGA range or the mode
  // changes — NOT on every search keystroke or position-pill click, which previously re-ran the
  // whole thing (~325 players × 5+ `computeX` calls) and was the "bardzo wolno" the user hit
  // scrolling the dev list while typing. The cheap filter/sort pass is its own memo.
  const enrichedGroups = useMemo(() => {
    return legalGroups
      .map((g) => ({
        ...g,
        spans: fgaFilterActive ? g.spans.filter((s) => s.fga >= fgaMinNum && s.fga <= fgaMaxNum) : g.spans,
      }))
      .filter((g) => g.spans.length > 0)
      .map((g) => {
      // The specific span behind this player's best TAL — found once here and reused for
      // both the sort key and the header's displayed number/badge below, so a player never
      // sorts by one number while showing another. 2026-08-05: sorting used to read the raw
      // uncapped `computeTalent` while the header displayed the position-tier-capped number
      // (`displayTalentForSpan`) — a capped player (real TAL high, displayed TAL knocked down
      // to their tier's ceiling) could sort *above* an uncapped player with a genuinely
      // higher displayed number, reading as a broken/random order in the list. Both now use
      // the same capped value.
      // 2026-08-05 follow-up: picking by raw `computeTalent` could surface a span whose own
      // tier gate caps it *harder* than a different, lower-raw-TAL span of the same player —
      // David Robinson's highest-TAL span (1993-95, A+ defense) caps to MVP, while a slightly
      // lower-TAL span (1990-92, true S-grade defense) reaches "Legend" uncapped, so
      // showing his max-raw-TAL span was hiding his actual best achievable tier. Picks by the
      // capped/displayed value instead, so "this player's best" always means their best real,
      // in-game result, not just their highest hidden number.
      //
      // 2026-08-13: now computed unconditionally, not just in developer mode. Player mode never
      // *displays* the TAL number behind this pick, but it still needs to know which span the
      // engine rates highest — that's the span whose box-score line appears on the collapsed row,
      // and it anchors `spansByAiValue` below. The engine keeps doing the judging; the player just
      // never sees the number, per the 2026-08-13 "don't show any of what we did" redesign.
      // 2026-09-11, user-reported live ("po wciśnięciu skip długi czas ładowania"): `isSixthMan`
      // only ever affects the TIER label (`overallTierForSpan`'s own `ctx.isSixthMan ? 'Sixth
      // Man' : ...`), never the talent number `displayTalentForSpan` returns — so this comparison
      // (number only, no tier read) can use the already-memoized `effectiveTalent` instead of a
      // fresh, uncached `tierContextFor` on both sides of every reduce step. Byte-identical result.
      const bestTalentSpan = g.spans.reduce(
        (best, s) => (effectiveTalent(s) > effectiveTalent(best) ? s : best),
        g.spans[0],
      );
      // Player-mode only: every one of this player's spans, ranked by the same hidden AI
      // valuation used for `bestTalentSpan` above — lets the expanded row show "the 3 the engine
      // likes best" first (+ a Show more for the rest) without ever surfacing the score or tier
      // that produced the ordering. Skipped in developer mode, which shows spans chronologically
      // instead (`group.spans`, already sorted by `byChronology`).
      const spansByAiValue = showJudgeMetrics
        ? g.spans
        : [...g.spans].sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
      // 2026-09-12, code-review finding: the Biedriņš-fix fallback a few hundred lines down
      // (`target = bestLegal ? best : group.spansByAiValue.find(...) ?? best`) leaned on
      // `spansByAiValue`'s comment claiming it's "already TAL-sorted" — true in player mode, but
      // in developer mode `spansByAiValue` is deliberately `g.spans` (chronological, for browsing
      // a career by season — see the comment above), not value-sorted at all. That silently made
      // the fallback pick the first chronologically-affordable season in developer mode instead
      // of the best-TAL affordable one. A real, always-TAL-sorted list, kept separate from
      // `spansByAiValue` so that one's own developer-mode chronological order stays intact.
      const spansByTal = [...g.spans].sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
      return {
        ...g,
        bestTalentSpan,
        spansByAiValue,
        spansByTal,
        // 2026-08-19, bug found while adding the player-mode tier badge below: the sort comparator's
        // own comment (a few lines down) already claimed this was "computed unconditionally... costs
        // nothing new" for the player-mode tiebreak, but the code here contradicted it — zeroing
        // `bestTalent` in player mode made that tiebreak compare 0-0 for the ~90% of the pool with
        // no real All-Star selections, silently reverting to incidental array order for almost the
        // whole list despite the comment's claim it was fixed. Made genuinely unconditional to match
        // what the comment already said was true; still never DISPLAYED as a raw number in player
        // mode (only the coarser tier badge is), so this doesn't reveal anything new on-screen.
        bestTalent: effectiveTalent(bestTalentSpan),
        // The TAL number the card itself shows for this player's best span — the list is ordered
        // by it so the visible numbers read top to bottom (user's ask: "kolejność od TAL dla
        // spójności").
        // 2026-12-22 (the user: "na ekranie jest inny TAL niż w grze"): the board sorts by the game's own talent.
        bestDisplayTal: effectiveTalent(bestTalentSpan),
        // 2026-08-08, user's v0.2 rating batch: GOAT has no ceiling of its own
        // (`tierCeiling('GOAT')` is `Infinity`), so a GOAT-tier span's `bestTalent` number can
        // land on the exact same value as a merely-Greatest-Peak span (both 98, say) — found
        // via LeBron (GOAT) sorting BELOW Bird (Legend) purely because the tied number
        // fell back to incidental array order. Stored alongside `bestTalent` so the sort below
        // can break that specific tie by tier rank instead.
        // 2026-09-02: `bestTier` is the one quality signal both modes now show in the header
        // (player mode as a bare pill, dev mode as pill + `bestTalent` number). The old
        // per-player `bestOffensiveTalent`/`bestDefensiveTalent`/`bestSpacing`/… aggregates and
        // the `careerAveragesFor` box line were dropped: the condensed header no longer shows
        // them, the expanded per-span table computes its own per-span values, and running six
        // `Math.max(...spans.map(computeX))` for all ~730 players in this memo was pure waste.
        bestTier: displayTierForSpan(tierContextFor(bestTalentSpan)),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legalGroups, fgaFilterActive, fgaMinNum, fgaMaxNum, showJudgeMetrics]);

  // Cheap pass: drop drafted players, then position pill, search box, tier sort. Re-runs on every
  // keystroke AND every pick, but only ever filters/sorts the already-enriched objects above —
  // no `computeX` here. `draftPickSpan` adds every sibling span of a picked player to
  // `state.draftedIds` at once, so a player is all-in or all-out: one `.has` check settles it.
  //
  // 2026-09-02: the result is capped at DRAFT_LIST_LIMIT. Rendering all ~720 players as
  // expandable accordion rows took ~11s per keystroke (measured) — the "bardzo wolno". The list
  // is tier-sorted, so an uncapped "ALL + empty search" view was showing the 400th-best player
  // anyway; capping to the top ~140 and telling the user to search / pick a position for the
  // rest matches the Cap Sheet (which slices at 120) and is instant. Any real search or position
  // filter lands well under the cap.
  // 2026-09-14, user-reported live ("po kilku rundach powinno dobierać widocznych graczy pod
  // brakujące pozycje" — after a few rounds it should pick the visible players for the missing
  // positions): once the human has a few picks in AND isn't already narrowing by position/name
  // (that's the user's own explicit override — never second-guess it), players whose career
  // position (the same one `careerPosition` already uses for the pill filter) still has an open
  // starter slot sort ahead of everyone else, quality-ordered same as before WITHIN each of the
  // two groups. `humanAssignment` (above) already answers "which starter slots are filled" via the
  // exact same `bestPrimaryAssignment` the Draft sidebar's own "Your Five" card reads — reused
  // rather than a second, possibly-divergent notion of "need". 3+ picks ("a few rounds") avoids
  // biasing the very first look at the board, where every slot is open and the bias would be a
  // no-op busywork pass over the whole pool anyway.
  const openStarterPositions = useMemo(
    () => new Set(STARTER_SLOTS.filter((slot) => !humanAssignment[slot])),
    [humanAssignment],
  );
  useEffect(() => setTab(null), [humanTeam.roster.length]);
  const have = useMemo(() => new Set(STARTER_SLOTS.filter((slot) => humanAssignment[slot])), [humanAssignment]);
  // After a pick the list goes back to everyone; it no longer jumps to the next open slot (playtest 2026-10-23).
  const on: Position | 'ALL' = tab ?? 'ALL';
  const hiddenPositions = useMemo<Set<Position>>(() => (on === 'ALL' ? new Set() : new Set(ALL_POSITIONS.filter((pos) => pos !== on))), [on]);
  const shownPositions = ALL_POSITIONS.filter((pos) => !hiddenPositions.has(pos));
  const roleFits = (role: string) => ROLE_POSITIONS[role]?.some((pos) => shownPositions.includes(pos)) ?? true;
  const roleFitsKey = shownPositions.join(',');
  useEffect(() => {
    if (roleFilter && !roleFits(roleFilter)) setRoleFilter(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleFitsKey, roleFilter]);
  const needBiasActive = hiddenPositions.size === 0 && !search && humanTeam.roster.length >= 3 && openStarterPositions.size > 0;

  // 2026-09-27, the user (after the "Druga runda bez chaosu" mockup): while the AI picks, the list
  // no longer reflows under the player's finger. A player the AI takes stays in his place, dimmed
  // and stamped "Taken #18 · BAL"; the taken cards fold away in one slow sweep when the player's
  // own turn comes (`GHOST_SWEEP_MS`). The human's own picks leave at once.
  const spanById = useMemo(() => new Map(state.pool.map((s) => [s.id, s])), [state.pool]);
  const [settledAt, setSettledAt] = useState(state.history.length);
  const settledFrom = Math.min(settledAt, state.history.length);
  const ghosts = useMemo(() => {
    const taken = new Map<string, { pickNumber: number; teamCode: string }>();
    for (const entry of state.history.slice(settledFrom)) {
      if (entry.teamId === humanTeam.id) continue;
      const span = spanById.get(entry.playerId);
      if (!span) continue;
      taken.set(normalizePlayerName(span.playerName), { pickNumber: entry.pickNumber, teamCode: teamCodeByTeamId.get(entry.teamId) ?? '' });
    }
    return taken;
  }, [state.history, settledFrom, humanTeam.id, spanById, teamCodeByTeamId]);
  const hasGhosts = ghosts.size > 0;
  // Skipped to your pick: whoever went on the way is off the list almost at once.
  const skipped = useRef(false);
  useEffect(() => {
    if (!canPick || state.complete || !hasGhosts) return;
    const target = state.history.length;
    const timer = window.setTimeout(() => {
      setSettledAt(target);
    }, skipped.current ? 250 : GHOST_SWEEP_MS);
    skipped.current = false;
    // A pick made mid-sweep (or leaving the screen) settles at once instead of leaving the sweep on.
    return () => {
      window.clearTimeout(timer);
      setSettledAt((at) => Math.max(at, target));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPick, state.complete, hasGhosts]);

  // 2026-12-31 (the user's yes): the list keeps to the players you can take, on a rival's pick to the ones your next one could.
  // In round eight two of a dozen cards could be drafted, on a phone the first one was thirteen cards down. A search still finds
  // everybody, a full position shows its players, and one tap brings all of them back. In a daily there is no way back
  // (2026-12-24, the user: "w daily po prostu powinni być pokazani tylko dostępni").
  const [everyone, setEveryone] = useState(false);
  // The tab of a position you have your two at.
  const tabFull = humanTeam.roster.length < ROSTER_SIZE && on !== 'ALL' && positionFull(humanTeam.roster, { primaryPosition: on } as PlayerSpan, state);
  const showsAll = !state.dailyDay && (everyone || !!search || tabFull);
  const canTake = useMemo(() => {
    if (state.commissionerMode || state.complete) return () => true;
    if (canPick) return (g: { spans: PlayerSpan[] }) => g.spans.some((sp) => isPickLegal(state, sp.id));
    const { maxThisPick } = pickBudget(state, humanTeam), done = humanTeam.roster.length >= ROSTER_SIZE;
    return (g: { spans: PlayerSpan[] }) => g.spans.some((sp) => sp.fga <= maxThisPick && !isDailyRuleBlocked(state, sp) && (done || !positionFull(humanTeam.roster, sp, state)));
  }, [state, canPick, humanTeam]);
  const { groups, totalMatched, open: takeable, closed } = useMemo(() => {
    const q = search.toLowerCase();
    let closed = 0;
    const matched = enrichedGroups
      .filter((g) => !state.draftedIds.has(g.spans[0].id) || ghosts.has(normalizePlayerName(g.playerName)))
      .filter((g) => !hiddenPositions.has(careerPosition(g)))
      .filter((g) => g.playerName.toLowerCase().includes(q))
      .filter((g) => matchesRoleFilter(g.bestTalentSpan, roleFilter))
      .filter((g) => !warRoomSet || warRoomSet.has(normalizePlayerName(g.playerName)))
      .filter((g) => ghosts.has(normalizePlayerName(g.playerName)) || canTake(g) || (closed++, showsAll))
      .sort((a, b) => {
        // Onoffsky's War Room: no order, no numbers — just grouped by position.
        if (warRoomSet) {
          const pos = ALL_POSITIONS.indexOf(careerPosition(a)) - ALL_POSITIONS.indexOf(careerPosition(b));
          if (pos !== 0) return pos;
          return a.playerName.localeCompare(b.playerName);
        }
        // 2026-10-08: the board's own sort (player mode) — cheapest first, or the most TAL for
        // the caps (TAL minus two points a cap, so a 99 costing 21 ranks with an 80 costing 10).
        if (mode === 'player' && boardSort !== 'best') {
          const key = (g: typeof a) =>
            boardSort === 'cheapest' ? -g.bestTalentSpan.fga : boardSort === 'priciest' ? g.bestTalentSpan.fga : g.bestDisplayTal - 2 * g.bestTalentSpan.fga;
          const diff = key(b) - key(a);
          if (diff !== 0) return diff;
        }
        if (needBiasActive) {
          const needDiff = Number(openStarterPositions.has(careerPosition(b))) - Number(openStarterPositions.has(careerPosition(a)));
          if (needDiff !== 0) return needDiff;
        }
        if (mode === 'player') {
          // 2026-08-19, user's explicit ask ("sort players by their tier"): the Tier badge (not a
          // raw number) is the one quality signal Player Mode actually shows on this row — sorting
          // by anything else first meant the visible list order could contradict the visible
          // badges (a "Starter"-tier row appearing above an "All-star"-tier row, say), whenever
          // All-Star count or the hidden raw number disagreed with the tier a span actually landed
          // on (real, not hypothetical — `grades.ts`'s own position-specific tier caps routinely
          // knock a high-raw-TAL span down a tier or more). Tier rank is now the primary key; the
          // previous All-Star-count/raw-`bestTalent` order survives as the tiebreak WITHIN a tier,
          // same "fully deterministic and quality-ordered, never shown to the player" reasoning the
          // 2026-08-16 fix below already established for those two.
          // 2026-09-25, user's ask ("kolejność pokazywania zawodników od TAL dla spójności"): the
          // card shows a TAL number, so the list now follows it; tier, then All-Star count, then the
          // raw number only break ties between equal visible TALs.
          const talDiff = b.bestDisplayTal - a.bestDisplayTal;
          if (talDiff !== 0) return talDiff;
          const tierDiff = tierRank(b.bestTier) - tierRank(a.bestTier);
          if (tierDiff !== 0) return tierDiff;
          const starDiff = allStarCount(b.playerName) - allStarCount(a.playerName);
          if (starDiff !== 0) return starDiff;
          return b.bestTalent - a.bestTalent;
        }
        return b.bestTalent - a.bestTalent || tierRank(b.bestTier) - tierRank(a.bestTier);
      });
    return { groups: matched.slice(0, DRAFT_LIST_LIMIT), totalMatched: matched.length, open: matched.length - matched.filter((g) => ghosts.has(normalizePlayerName(g.playerName))).length, closed };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enrichedGroups, state.draftedIds, ghosts, hiddenPositions, search, mode, needBiasActive, openStarterPositions, roleFilter, boardSort, warRoomSet, showsAll, canTake, state]);
  // Position tab counts: everyone still on the board for the search, role and caps shown.
  const counts = useMemo(() => {
    const c: Record<Position, number> = { PG: 0, SG: 0, SF: 0, PF: 0, C: 0 };
    const q = search.toLowerCase();
    for (const g of enrichedGroups) {
      if (state.draftedIds.has(g.spans[0].id)) continue;
      if (q && !g.playerName.toLowerCase().includes(q)) continue;
      if (!matchesRoleFilter(g.bestTalentSpan, roleFilter) || !(showsAll || canTake(g))) continue;
      c[careerPosition(g)] += 1;
    }
    return c;
  }, [enrichedGroups, state.draftedIds, search, roleFilter, showsAll, canTake]);
  const humanPicksAway = useMemo(() => {
    const start = state.round * TEAM_COUNT + state.pickInRound;
    for (let k = start; k < TEAM_COUNT * ROUNDS; k++) {
      const round = Math.floor(k / TEAM_COUNT);
      const pick = k % TEAM_COUNT;
      const idx = round % 2 === 0 ? pick : TEAM_COUNT - 1 - pick;
      if (state.teams[idx].isHuman) return k - start;
    }
    return null;
  }, [state.round, state.pickInRound, state.teams]);
  // 2026-10-14, the status bar and the "Before you pick again" lane: every pick still to come, yours
  // among them, and the rival picks between now and your next one.
  const upcoming = useMemo(
    () => upcomingPicks(state.round * TEAM_COUNT + state.pickInRound, state.teams.length, ROUNDS),
    [state.round, state.pickInRound, state.teams.length],
  );
  const humanIdx = state.teams.findIndex((t) => t.isHuman);
  const humanUpcoming = upcoming.filter((u) => u.teamIdx === humanIdx);
  const youOnClock = !state.complete && upcoming[0]?.teamIdx === humanIdx;
  const humanBench = humanTeam.roster.filter((p) => !Object.values(humanAssignment).some((a) => a?.id === p.id));

  // 2026-09-24: budget for whoever is on the clock (the human outside Commissioner Mode) — drives
  // the "Your pick" banner, the stuck-board notice below it and the sidebar's own budget line.
  const currentBudget = useMemo(() => pickBudget(state), [state]);
  const anyVisibleLegal = useMemo(
    () =>
      !canPick ||
      hasGhosts || // the players just taken are still folding away, often the whole first ten
      groups.slice(0, visibleCount).some((g) => g.spans.some((s) => isPickLegal(state, s.id))),
    [canPick, hasGhosts, groups, visibleCount, state],
  );
  // The human's own budget (the strip and the "Only what I can afford" switch read it on CPU turns too).
  const humanBudget = useMemo(() => pickBudget(state, humanTeam), [state, humanTeam]);
  /** The best years the board shows for a player: his best, or — when a daily's rule keeps those
   * from you (a decade, a second MVP-tier player) — his best years the rule allows (the user,
   * 2026-10-16: show the best span you can take, no extra words). */
  function shownBest(group: { bestTalentSpan: PlayerSpan }): PlayerSpan {
    if (!state.dailyRule || state.commissionerMode) return group.bestTalentSpan;
    return dailyAlternative(state, group.bestTalentSpan.id) ?? group.bestTalentSpan;
  }
  /** The stretch a player's card drafts: his best, or his best affordable one when the best isn't
   * (see the card grid below). */
  function cardSpanFor(group: { bestTalentSpan: PlayerSpan; spansByTal: PlayerSpan[] }): PlayerSpan {
    const best = shownBest(group);
    if (canPick && isPickLegal(state, best.id)) return best;
    return group.spansByTal.find((s) => canPick && isPickLegal(state, s.id)) ?? best;
  }
  const bigBoardEntries = bigBoard.flatMap((name) => {
    const group = enrichedGroups.find((g) => g.playerName === name);
    if (!group || state.draftedIds.has(group.spans[0].id)) return [];
    const best = shownBest(group);
    const span = canPick && isPickLegal(state, best.id) ? best : cardSpanFor(group);
    return [{ name, span, legal: canPick && isPickLegal(state, span.id) }];
  });
  // QA 2026-12-24: this set the caps to the max rounded down (2.8 → 0–2), which hid the players at
  // 2.1–2.8, and a forced last pick (the cheapest player left, over the max) never showed at all:
  // the draft sat on "None of these fit". It now opens the range and the position of the players
  // you can actually draft.
  /** Every filter off, and only who fits. */
  function showAffordable() {
    setEveryone(false);
    setSearch('');
    setRoleFilter(null);
    setTab('ALL');
    setFgaMin('0');
    setFgaMax('30');
  }

  // A short buzz when you come on the clock (settings: Vibration), and a glint along the line in the ground.
  useEffect(() => {
    if (!youOnClock) return;
    buzz([15, 40, 15]);
    flare();
  }, [youOnClock]);
  // A phone brings your pick to the top when you're on the clock.
  useStepScroll(youOnClock ? `you-${state.history.length}` : null);
  /* ---------------- the night screen (mockup alltime.html #draft, #board, #years, #team) ---------------- */
  const codeOf = (t: Team) => teamCodeByTeamId.get(t.id) ?? '';
  const totalPicks = state.teams.length * ROUNDS;
  const overall = Math.min(state.round * TEAM_COUNT + state.pickInRound + 1, totalPicks);
  const round = Math.min(state.round + 1, ROUNDS);
  const dailyTitle = state.bomb ? `The Bomb, round ${state.bomb.round}` : state.dailyRule ? dailyRuleWords(state.dailyRule).title : state.dailyDay ? 'Open day' : null;
  const title = state.dailyDay || state.bomb ? 'Daily All-Time Draft' : 'All-Time Draft';
  const links = { onMenu: () => setConfirmExit(true), onHowTo: () => setHelpOpen(true), onSettings: () => setSettingsOpen(true) };
  const pickSpans = useMemo(() => {
    const m = new Map<number, PlayerSpan>();
    for (const h of state.history) {
      const sp = spanById.get(h.playerId);
      if (sp) m.set(h.pickNumber, sp);
    }
    return m;
  }, [state.history, spanById]);
  const logRows = state.history.slice(-6).flatMap((h) => {
    const team = state.teams.find((t) => t.id === h.teamId);
    const span = pickSpans.get(h.pickNumber);
    return team && span ? [{ n: h.pickNumber, team, code: codeOf(team), span }] : [];
  });
  /** Who went since your last pick: the ones you starred first, then the best. */
  const gone = state.history
    .slice(state.history.reduce((from, h, i) => (h.teamId === humanTeam.id ? i + 1 : from), 0))
    .flatMap((h) => {
      const span = pickSpans.get(h.pickNumber), team = state.teams.find((t) => t.id === h.teamId);
      return span && team ? [{ n: h.pickNumber, code: codeOf(team), name: maskName(span.playerName), span, starred: bigBoard.some((b) => normalizePlayerName(b) === normalizePlayerName(span.playerName)) }] : [];
    })
    .sort((x, y) => +y.starred - +x.starred || primeOf(y.span) - primeOf(x.span));
  const takenAt = (name: string) => {
    const key = normalizePlayerName(name);
    return state.history.find((h) => {
      const sp = pickSpans.get(h.pickNumber);
      return sp && normalizePlayerName(sp.playerName) === key;
    })?.pickNumber;
  };
  const used = capLimit - humanBudget.capLeft;
  const spotWord = (n: number) => (n === 1 ? 'one spot' : `${['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? n} spots`);
  // 2026-12-22 (two per position): the slots read as pairs — the better of each position's two starts, the other sits under
  // him on the bench row.
  const pairMode = pairsIn(state);
  const byPos = (pos: Position) => humanTeam.roster.filter((p) => p.primaryPosition === pos).sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
  const pairs = pairsAt(humanTeam.roster);
  const lineup = pairMode ? (Object.fromEntries(STARTER_SLOTS.map((pos) => [pos, pairs[pos][0]]).filter(([, p]) => p)) as Partial<Record<Position, PlayerSpan>>) : (humanAssignment as Partial<Record<Position, PlayerSpan>>);
  const pairBench = pairMode ? STARTER_SLOTS.map((pos) => pairs[pos][1]) : undefined;
  // Online: no Desk calls (the room plays on equal terms, 2026-11-13).
  const callsLeft = online ? 0 : CALLS_PER_DRAFT - callLog.used.length;
  const gradeTone = (v: string) => (v === 'S' ? 'top' : v.startsWith('A') ? 'hi' : /^[CDF]/.test(v) ? 'lo' : undefined);
  // 2026-11-12 (the user: "atak, obrona i shooting trochę mało"): Shooting is the engine's spacing
  // (threes and a big's midrange — KG 2004-06 reads C-, not the F of his threes), plus Playmaking
  // and Rebounding on the card's scale; durability shows as a "Max N min" chip where it bites.
  const gradesOf = (sp: PlayerSpan) => ({
    off: offenseRatingGrade(sp),
    def: defenseRatingGrade(sp),
    sht: shootingGrade(sp),
    ply: playmakingRatingGrade(sp),
    reb: reboundingRatingGrade(sp),
  });

  const asideTop = (
    <>
      <Mast title={title} daily={!!dailyTitle} sub={state.complete ? (online ? `Draft done, season in ${fmtClock(online.clock)}` : 'Draft done, set your rotation') : `${dailyTitle ? `${dailyTitle}, ` : ''}Round ${round} of ${ROUNDS}, pick ${overall} of ${totalPicks}`} />
      <Tally
        you={fmtCaps(humanBudget.capLeft)}
        mid={state.complete ? '—' : youOnClock ? 'Now' : humanPicksAway ? `in ${humanPicksAway}` : '—'}
        midK="Your pick"
        ai={`${Math.min(humanTeam.roster.length + (state.complete ? 0 : 1), ROSTER_SIZE)}/${ROSTER_SIZE}`} youK="Caps left" aiK="Round" />
      <CapBar used={used} cap={capLimit} />
    </>
  );

  // The years view (from the list or the team): one player's stretches.
  const [yearsFor, setYearsFor] = useState<{ name: string; from: 'draft' | 'team' } | null>(null);
  useBack(yearsFor && (() => setYearsFor(null)));
  useEffect(() => setYearsFor((y) => (y?.from === 'draft' ? null : y)), [state.history.length]);
  useEffect(() => {
    if (yearsFor) window.scrollTo({ top: 0 });
  }, [yearsFor]);
  const [rotStatus, setRotStatus] = useState<{ valid: boolean; reason?: string }>({ valid: false });
  const submitRef = useRef<(() => void) | null>(null);

  const dialogs = (
    <>
      {scout && (
        <ScoutFile
          teamName={scout.name}
          picks={(state.teams.find((t) => t.id === scout.id) ?? scout).roster.map((p) => ({ name: p.playerName, pos: p.primaryPosition, caps: fmtCaps(p.fga) }))}
          onClose={() => setScout(null)}
        />
      )}
      {settingsOpen && <NightSettings onClose={() => setSettingsOpen(false)} />}
      {confirmExit && (
        <NightConfirm
          title="Leave the draft?"
          lead={
            state.dailyDay ? (
              <>Today’s draft is saved. You can go on with it from the menu, and it is still your one try.</>
            ) : (
              <>
                Your draft is saved. Pick it up again from the menu with <b style={{ color: 'var(--ink)' }}>Continue</b>.
              </>
            )
          }
          yes="Keep drafting"
          no="Back to menu"
          onYes={closeExitDialog}
          onNo={onExit}
        />
      )}
      {helpOpen && (
        <NightHowTo
          lead={`All-Time Draft, ${state.teams.length} teams, ${ROUNDS} rounds, one player a round.`}
          rules={howToPlay.map((r) => [r.title, r.body] as [string, ReactNode])}
          onClose={closeHelp}
        />
      )}
      {callSheetOpen && youOnClock && (
        <CallSheet
          options={callOptions(state, state.seed, callLog)}
          left={callsLeft}
          pickLabel={`Round ${round}, pick ${callPickNo + 1}`}
          onCall={placeDeskCall}
          onClose={() => setCallSheetOpen(false)}
        />
      )}
      {activeCall && (
        <CallWindow
          result={activeCall.result}
          callNumber={activeCall.number}
          starred={(name) => bigBoard.includes(name)}
          onToggleStar={toggleBigBoard}
          onStarAll={(players) => saveBigBoard([...bigBoard, ...players.map((pl) => pl.playerName).filter((n) => !bigBoard.includes(n))])}
          onClose={() => setActiveCall(null)}
        />
      )}
      {peekPlayer &&
        (() => {
          const group = groups.find((g) => g.playerName === peekPlayer) ?? enrichedGroups.find((g) => g.playerName === peekPlayer);
          if (!group) return null;
          return (
            <PlayerPeekModal
              group={group}
              cardSpanId={cardSpanFor(group).id}
              state={state}
              canPick={canPick}
              currentTeam={currentTeam}
              onClose={() => setPeekPlayer(null)}
              onPick={(id) => {
                onPick(id);
                setPeekPlayer(null);
              }}
            />
          );
        })()}
    </>
  );

  /* ---------------- the Team view ---------------- */
  const teamCapUsed = totalFga(displayFgas);
  const startersSet = STARTER_SLOTS.filter((sl) => humanAssignment[sl]).length;
  const canSubmit = state.complete && !chosenRosterOverCap && rotStatus.valid;
  const slotOf = (p: PlayerSpan) => STARTER_SLOTS.find((sl) => humanAssignment[sl]?.id === p.id) ?? 'bench';
  const teamYears = yearsFor?.from === 'team' ? humanSpanOptionsByKey.get(normalizePlayerName(yearsFor.name)) : undefined;
  const rotation = (
    <section className="tm-rot" style={activeTab === 'team' && !teamYears ? undefined : { display: 'none' }}>
      {humanTeam.roster.length === 0 ? (
        <EmptyNote>The rotation opens with your first pick. Set minutes as you go.</EmptyNote>
      ) : (
        ROT_PAIRS && ROSTER_SIZE === 10 ? (
        <PairRotation
          info={(p) => ({ grades: gradesOf(p), tier: displayedOverallTier(p), caps: fmtCaps(p.fga) })}
          roster={chosenHumanRoster}
          rosterComplete={draftComplete}
          persistKey={state.commissionerMode ? undefined : draftSaveKeys(saveSlotFor(state)).rotation}
          onConfirm={handleRotationConfirm}
          confirmDisabled={!state.complete || chosenRosterOverCap}
          confirmDisabledHint={
            !state.complete
              ? `Finish drafting all ${ROSTER_SIZE} picks first.`
              : chosenRosterOverCap
                ? `Your roster costs ${fmtCaps(chosenRosterFga)} caps, over the ${fmtCaps(capLimit)} cap.`
                : undefined
          }
          submitRef={submitRef}
          onStatus={setRotStatus}
          onStarters={setRotationStarters}
        />
        ) : MIN_TABLE ? (
        <MinutesTable
          roster={chosenHumanRoster}
          rosterComplete={draftComplete}
          persistKey={state.commissionerMode ? undefined : draftSaveKeys(saveSlotFor(state)).rotation}
          minMinutes={bombMinimum}
          onConfirm={handleRotationConfirm}
          confirmLabel="Play the season"
          confirmDisabled={!state.complete || chosenRosterOverCap}
          confirmDisabledHint={
            !state.complete
              ? `Finish drafting all ${ROSTER_SIZE} picks first.`
              : chosenRosterOverCap
                ? `Your chosen years cost ${fmtCaps(chosenRosterFga)} caps, over the ${fmtCaps(capLimit)} cap. Pick cheaper years in the roster.`
                : undefined
          }
          submitRef={submitRef}
          onStatus={setRotStatus}
          onStarters={setRotationStarters}
          showSubmit={false}
        />
        ) : DC ? (
        <DepthChartBuilder
          roster={chosenHumanRoster}
          rosterComplete={draftComplete}
          persistKey={state.commissionerMode ? undefined : draftSaveKeys(saveSlotFor(state)).rotation}
          minMinutes={bombMinimum}
          onConfirm={handleRotationConfirm}
          confirmLabel="Play the season"
          confirmDisabled={!state.complete || chosenRosterOverCap}
          confirmDisabledHint={
            !state.complete
              ? `Finish drafting all ${ROSTER_SIZE} picks first.`
              : chosenRosterOverCap
                ? `Your chosen years cost ${fmtCaps(chosenRosterFga)} caps, over the ${fmtCaps(capLimit)} cap. Pick cheaper years in the roster.`
                : undefined
          }
          submitRef={submitRef}
          onStatus={setRotStatus}
          onStarters={setRotationStarters}
          showSubmit={false}
        />
        ) : (
        <RotationBuilder
          roster={chosenHumanRoster}
          rosterComplete={draftComplete}
          seedStrategy="basic"
          persistKey={state.commissionerMode ? undefined : draftSaveKeys(saveSlotFor(state)).rotation}
          minMinutes={bombMinimum}
          onConfirm={handleRotationConfirm}
          confirmLabel="Play the season"
          confirmDisabled={!state.complete || chosenRosterOverCap}
          confirmDisabledHint={
            !state.complete
              ? `Finish drafting all ${ROSTER_SIZE} picks first.`
              : chosenRosterOverCap
                ? `Your chosen years cost ${fmtCaps(chosenRosterFga)} caps, over the ${fmtCaps(capLimit)} cap. Pick cheaper years in the roster.`
                : undefined
          }
          submitRef={submitRef}
          onStatus={setRotStatus}
          onStarters={setRotationStarters}
          showSubmit={false}
        />
        )
      )}
    </section>
  );

  if (activeTab === 'team') {
    const aside = (
      <>
        <Mast title={title} daily={!!dailyTitle} sub={state.complete ? (online ? `Draft done, season in ${fmtClock(online.clock)}` : 'Draft done, set your rotation') : `Round ${round} of ${ROUNDS}, pick ${overall} of ${totalPicks}`} />
        <Tally you={fmtCaps(capLimit - teamCapUsed)} mid={fmtCaps(capLimit)} ai={`${humanTeam.roster.length}/${ROSTER_SIZE}`} youK="Caps left" aiK="Picks" />
        <CapBar used={teamCapUsed} cap={capLimit} />
        <SubNote>
          <b>{fmtCaps(teamCapUsed)} caps</b> used of {fmtCaps(capLimit)}
          {chosenRosterOverCap && ', over the cap'}
        </SubNote>
        <section>
          <H3>Before the season</H3>
          {online && state.complete && <Kv k="Season in" v={fmtClock(online.clock)} gold />}
          <Kv k="Rotation" v={rotStatus.valid ? 'Set' : 'Not set'} />
          <Kv k="Starters" v={startersSet === STARTER_SLOTS.length ? 'Set' : `${startersSet} of 5`} />
          {DRAFT_EXPERIMENT.spanPoolMode !== 'peak' && <Kv k="Years" v="Click to change" />}
        </section>
        {/* 2026-10-29 (playtest 2: the ‹ on Your team threw you to the main menu): from your team the
            back arrow goes one step back — out of a player's years, then to the draft board; the
            menu, with its "leave the draft?" check, is one more tap from there. */}
        <Actions links={{ ...links, onMenu: () => (yearsFor ? setYearsFor(null) : setActiveTab('draft')), menuLabel: yearsFor ? 'Your team' : 'Draft' }}>
          <Btn disabled={!canSubmit} title={!state.complete ? `Finish drafting all ${ROSTER_SIZE} picks first.` : chosenRosterOverCap ? 'Over the cap: pick cheaper years.' : rotStatus.reason} onClick={() => submitRef.current?.()}>
            Play the season
          </Btn>
          {!state.complete && (
            <Btn kind="line" onClick={() => setActiveTab('draft')}>
              Back to the draft
            </Btn>
          )}
        </Actions>
      </>
    );
    let main: ReactNode;
    if (teamYears) {
      const current = chosenHumanRoster.find((pl) => normalizePlayerName(pl.playerName) === teamYears.key) ?? teamYears.draftedSpan;
      const options = [...yearsAllowedToday(teamYears, current.id)].sort((x, y) => x.spanLabel.localeCompare(y.spanLabel));
      const peakId = [...options].sort((x, y) => effectiveTalent(y) - effectiveTalent(x))[0]?.id;
      main = (
        <>
          <div className="prompt">
            <span className="eb">Your team, his years</span>
            <div className="who-head">
              <NFace name={teamYears.playerName} />
              <div>
                <h2>{maskName(teamYears.playerName)}</h2>
                <small>
                  {current.primaryPosition}, {maskYears(teamYears.playerName, current.spanLabel)}, PRIME {displayedOverallTier(current)}
                </small>
              </div>
            </div>
            <p>Which years does he play for you? Cheaper years free caps for the rest.</p>
            {/* A long career's list pushes the bottom Done off the screen (2026-10-30, Malone's 18
                stretches: "zbyt nisko przycisk done") — one more on top. */}
            {options.length > 8 && (
              <div style={{ maxWidth: 320, marginTop: 12 }}>
                <Btn onClick={() => setYearsFor(null)}>Done</Btn>
              </div>
            )}
          </div>
          <section>
            <H3 note={`${options.length} stretches`}>His stretches</H3>
            <StretchTable
              rows={options.map((o) => {
                const g = gradesOf(o);
                return {
                  span: o,
                  tier: displayedOverallTier(o),
                  // 2026-11-04, the user ("fajnie jakbym tu widział OFF DEF 3PT"; 2026-11-12 SHT PLY REB): he is on your team,
                  // so his grades show here.
                  grades: `${g.off}, ${g.def}, ${g.sht}, ${g.ply}, ${g.reb}`,
                  peak: o.id === peakId,
                  current: o.id === current.id,
                  action:
                    o.id === current.id
                      ? null
                      : { label: 'Use', disabled: false, onClick: () => setHumanSpan(teamYears.key, o.id, teamYears.playerName, teamYears.options) },
                };
              })}
            />
            <div style={{ maxWidth: 320, marginTop: 16 }}>
              <Btn onClick={() => setYearsFor(null)}>Done</Btn>
            </div>
          </section>
        </>
      );
    } else {
      main = (
        <>
          <Prompt title={teamLabel(humanTeam)}>
            {state.complete
              ? pairMode ? 'Five pairs share 48 minutes each. The bigger the PRIME gap, the more the better one plays, up to 38. Tap two players to swap their spots.' : `Ten players share 240 minutes. You can still change anyone’s years in the table.`
              : `${humanTeam.roster.length} of ${ROSTER_SIZE} drafted. You can set the minutes now or later.`}
          </Prompt>
          {chosenRosterOverCap && (
            <Notice>
              <b>Over the cap.</b> Your years cost {fmtCaps(chosenRosterFga)} caps, the cap is {fmtCaps(capLimit)}. Pick cheaper years for someone.
            </Notice>
          )}
          {/* 2026-12-22 (the user's team-screen mock-up): with the pairs the ten sit in the rotation below — no second table */}
          {!pairMode && (<section>
            <H3 note="off, def, shooting, playmaking, rebounding">Roster</H3>
            {/* 2026-11-25 (UX review): the phone hides the heading note, so the grade letters get their key here */}
            <p className="rs-key">OFF offense, DEF defense, SHT shooting, PLY playmaking, REB rebounding</p>
            <table className="plist roster">
              <colgroup>
                <col style={{ width: 44 }} />
                <col style={{ width: 64 }} />
                <col style={{ width: 52 }} />
                <col />
                <col className="c-hide" style={{ width: 130 }} />
                <col className="c-hide" style={{ width: 50 }} />
                <col className="c-hide" style={{ width: 50 }} />
                <col className="c-hide" style={{ width: 50 }} />
                <col className="c-hide" style={{ width: 50 }} />
                <col className="c-hide" style={{ width: 50 }} />
                <col style={{ width: 84 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>Rd</th>
                  <th>Slot</th>
                  <th />
                  <th>Player, years</th>
                  <th className="c-hide">PRIME</th>
                  <th className="num c-hide">Off</th>
                  <th className="num c-hide">Def</th>
                  <th className="num c-hide">Sht</th>
                  <th className="num c-hide">Ply</th>
                  <th className="num c-hide">Reb</th>
                  <th className="num">Caps</th>
                </tr>
              </thead>
              <tbody>
                {humanTeam.roster.map((pl, i) => {
                  const spanOpt = humanSpanOptionsByKey.get(normalizePlayerName(pl.playerName));
                  const eff = spanOpt ? (spanOpt.options.find((o) => o.id === (humanSpanSelection[spanOpt.key] ?? spanOpt.draftedSpan.id)) ?? pl) : pl;
                  const sl = slotOf(pl);
                  // 2026-11-06, the user: "zamiast 'bench', zrób B1, B2, B3, B4" — the bench in draft order.
                  const benchNo = sl === 'bench' ? humanTeam.roster.filter((q) => slotOf(q) === 'bench').indexOf(pl) + 1 : 0;
                  const masked = isBombMasked(pl.playerName);
                  const g = gradesOf(eff);
                  return (
                    <tr key={normalizePlayerName(pl.playerName)}>
                      <td className="rd">R{i + 1}</td>
                      <td className={`sl${sl === 'bench' ? ' bn' : ''}`}>{sl === 'bench' ? `B${benchNo}` : sl}</td>
                      <td className="f">
                        <NFace name={pl.playerName} span={pl} />
                      </td>
                      <td>
                        <div className="nm">
                          {masked ? BOMB_NAME : pl.playerName}
                          {/* 2026-10-29 (the user: the tier "obok imienia i nazwiska"): on a phone the tier sits by the name */}
                          {!masked && <span className={`rs-tier ${primeClass(primeOf(eff))}`}>{displayedOverallTier(eff)}</span>}
                        </div>
                        <div className="mt">
                          {masked ? (
                            <i>Revealed on the results, plays {BOMB_MIN_MINUTES}+ min</i>
                          ) : spanOpt && spanOpt.options.length > 1 ? (
                            <button type="button" className="yrs-btn" onClick={() => setYearsFor({ name: pl.playerName, from: 'team' })}>
                              {eff.spanLabel}
                              <small>
                                ▾<span className="chg-w"> change</span>
                              </small>
                            </button>
                          ) : (
                            <span className="yrs-plain">{eff.spanLabel}</span>
                          )}
                          {/* 2026-11-05, the playtest ("za dużo", mockup makieta-sklad): on a phone the
                              four grades share the years' line, two lines a player in all */}
                          {!masked && (
                            <span className="rs-ph rs-g">
                              {(
                                [
                                  ['OFF', g.off],
                                  ['DEF', g.def],
                                  ['SHT', g.sht],
                                  ['PLY', g.ply],
                                  ['REB', g.reb],
                                ] as const
                              ).map(([k, v]) => (
                                <span key={k} title={{ OFF: 'Offense', DEF: 'Defense', SHT: 'Shooting', PLY: 'Playmaking', REB: 'Rebounding' }[k]}>
                                  {k} <b className={gradeTone(v)}>{v}</b>
                                </span>
                              ))}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="tier c-hide">
                        {masked ? '?' : <span className={primeClass(primeOf(eff))}>{displayedOverallTier(eff)}</span>}
                        {!masked && spanAwards(eff.playerName, eff.spanLabel).length > 0 && <span className="rs-aw">{spanAwards(eff.playerName, eff.spanLabel).join(', ')}</span>}
                      </td>
                      <td className="num gd c-hide"><b className={gradeTone(g.off)}>{masked ? '' : g.off}</b></td>
                      <td className="num gd c-hide"><b className={gradeTone(g.def)}>{masked ? '' : g.def}</b></td>
                      <td className="num gd c-hide"><b className={gradeTone(g.sht)}>{masked ? '' : g.sht}</b></td>
                      <td className="num gd c-hide"><b className={gradeTone(g.ply)}>{masked ? '' : g.ply}</b></td>
                      <td className="num gd c-hide"><b className={gradeTone(g.reb)}>{masked ? '' : g.reb}</b></td>
                      <td className="cap num">{fmtCaps(eff.fga)}</td>
                    </tr>
                  );
                })}
                {humanUpcoming.slice(0, ROSTER_SIZE - humanTeam.roster.length).map((u, k) => {
                  const r = humanTeam.roster.length + k + 1;
                  const bombHere = bombSpan && !bombLanded && state.bomb?.round === r;
                  // 2026-10-29 (playtest 1: eight empty "Pick #" rows were half a phone): a phone
                  // shows the next pick and folds the rest into one line (`open-rest`).
                  return (
                    <tr key={u.pick} className={cx('open', k > 0 && !bombHere && 'open-more')}>
                      <td className="rd">R{r}</td>
                      <td className="sl bn">—</td>
                      <td className="f">{bombHere ? <span className="ini">?</span> : null}</td>
                      <td>
                        <div className="nm" style={{ color: 'var(--ink3)' }}>
                          {bombHere ? BOMB_NAME : `Pick #${u.pick}`}
                        </div>
                        {bombHere && <div className="mt">his caps are set aside</div>}
                      </td>
                      <td className="c-hide" />
                      <td className="c-hide" />
                      <td className="c-hide" />
                      <td className="c-hide" />
                      <td className="c-hide" />
                      {bombHere ? <td className="cap num">{fmtCaps(bombSpan.fga)}</td> : <td />}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {/* outside the table: a row spanning its columns re-laid the whole table on a phone, where
                most of them are hidden (2026-10-29, the user: "co tu się odjebało") */}
            {humanUpcoming.slice(1, ROSTER_SIZE - humanTeam.roster.length).length > 0 && (
              <p className="open-rest">
                Then picks{' '}
                {humanUpcoming
                  .slice(1, ROSTER_SIZE - humanTeam.roster.length)
                  .map((u) => `#${u.pick}`)
                  .join(', ')}
              </p>
            )}
          </section>)}
        </>
      );
    }
    return (
      <FaceContext.Provider value={openFace}>
      <NightGame aside={aside} overlay={dialogs}>
        {main}
        {rotation}
        {!teamYears && (
          // The phone's bottom bar (2026-11-12): the season button shows once it can be pressed
          // (playtest 1: a dead button took the room).
          <PhoneDock
            tabs={[
              ...(!state.complete ? [{ label: youOnClock ? 'Your pick' : 'Draft', go: youOnClock, onClick: () => { setBoardShown(false); setActiveTab('draft'); } }] : []),
              // 2026-11-25 (UX review): the same tabs as on the draft (Draft · Board · Team), so the bar doesn't change under the thumb
              ...(!state.complete ? [{ label: 'Board', onClick: () => { setBoardShown(true); setActiveTab('draft'); } }] : []),
              { label: `Team ${humanTeam.roster.length}/${ROSTER_SIZE}`, on: true, onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) },
              ...(state.complete || canSubmit ? [{ label: 'Season', go: true, onClick: () => submitRef.current?.() }] : []),
            ]}
          />
        )}
      </NightGame>
      </FaceContext.Provider>
    );
  }

  /* ---------------- the Draft view ---------------- */
  /** What the others get once you take him; `tight`: he takes a fifth off what each of them could cost, or leaves under half an even share. */
  const thenOf = (sp: PlayerSpan) => {
    const each = Math.max(0, (humanBudget.capLeft - sp.fga) / (humanBudget.slotsLeft - 1));
    return { each, tight: each < Math.max((humanBudget.capLeft / humanBudget.slotsLeft) * 0.8, (capLimit / ROSTER_SIZE) * 0.5) };
  };
  const skip = onSkip && !youOnClock && !studying && (humanPicksAway ?? 0) > 1 ? () => ((skipped.current = true), onSkip()) : undefined;
  /** His card goes to its place in your ten; on a phone your ten is the Team tab. */
  const take = (sp: PlayerSpan) => {
    const i = STARTER_SLOTS.indexOf(sp.primaryPosition), own = document.querySelectorAll(byPos(sp.primaryPosition).length ? '.nine .bench > *' : '.nine .slots > *')[i];
    flyTo(document.querySelector(`.prow[data-id="${CSS.escape(sp.id)}"]`), own?.getClientRects().length ? own : document.querySelector('.ph-dock button:nth-child(3)'));
    onPick(sp.id);
  };
  const bbEntries = bigBoard.map((name) => {
    const live = bigBoardEntries.find((e) => e.name === name);
    return { name, live, taken: live ? undefined : takenAt(name) };
  });
  const aside = (
    <>
      {asideTop}
      <Actions links={links}>
        {state.complete ? (
          <Btn onClick={() => setActiveTab('team')}>Go to your team</Btn>
        ) : (
          <>
            {/* 2026-12-22 (UX review): the team — where the rotation is set — leads, filled */}
            <Btn kind="line" onClick={() => setActiveTab('team')}>
              Your team <small>{humanTeam.roster.length}/{ROSTER_SIZE}</small>
            </Btn>
            <Btn kind="line" onClick={() => setBoardShown((v) => !v)}>
              {boardShown ? 'Hide draft board' : 'Draft board'}
            </Btn>
            {!online && <PhoneChip left={callsLeft} live={youOnClock && callsLeft >= 0} onOpen={() => setCallSheetOpen(true)} />}
          </>
        )}
      </Actions>
      <SubNote>
        {humanBudget.slotsLeft > 0 ? (
          <>
            {/* 2026-12-22 (UX review): the caps left already lead the panel — this line only adds the per-pick average */}
            <span style={{ whiteSpace: 'nowrap' }}>About <b>{fmtCaps(humanBudget.capLeft / humanBudget.slotsLeft)} caps</b> a pick</span> for {spotWord(humanBudget.slotsLeft)}
          </>
        ) : (
          <>
            <b>{fmtCaps(used)} caps</b> used of {fmtCaps(capLimit)}
          </>
        )}
      </SubNote>
      <section>
        <H3 note="starred">Your Big Board</H3>
        {bbEntries.length === 0 ? (
          <EmptyNote>Star players in the list to keep them here.</EmptyNote>
        ) : (
          <ol className="bboard">
            {bbEntries.map((e) => (
              <li key={e.name} className={e.live ? undefined : 'gone'}>
                <button type="button" className="bb-n" onClick={() => setPeekPlayer(e.name)} disabled={!e.live}>
                  {maskName(e.name)}
                </button>
                <span>{e.live ? fmtCaps(e.live.span.fga) : e.taken ? `taken #${e.taken}` : 'gone'}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
      {logRows.length > 0 && <PickLog rows={logRows} title="Latest picks" note="around the league" newestFirst />}
    </>
  );

  const board = (
    <BoardGrid teams={state.teams} rounds={ROUNDS} picks={pickSpans} onClock={state.complete ? null : overall} round={state.round} codeOf={codeOf} onHide={() => setBoardShown(false)} gmOf={online ? (t) => t.gm : undefined} onTeam={state.league ? setScout : undefined} />
  );
  const yearsGroup = yearsFor?.from === 'draft' ? (groups.find((g) => g.playerName === yearsFor.name) ?? enrichedGroups.find((g) => g.playerName === yearsFor.name)) : undefined;

  let main: ReactNode;
  if (yearsGroup) {
    const best = shownBest(yearsGroup);
    const spans = [...yearsGroup.spans].sort((x, y) => x.spanLabel.localeCompare(y.spanLabel));
    const cheapest = spans.filter((sp) => canPick && isPickLegal(state, sp.id)).sort((x, y) => x.fga - y.fga)[0];
    main = (
      <>
        <div className="prompt">
          <span className={`eb${youOnClock ? ' now' : ''}`}>{youOnClock ? `On the clock, Round ${round}, pick ${overall}` : `Pick ${overall}, ${teamLabel(currentTeam)} on the clock`}</span>
          <div className="who-head">
            <NFace name={yearsGroup.playerName} />
            <div>
              <h2>{maskName(yearsGroup.playerName)}</h2>
              <p>Which years? The same player costs less in his cheaper stretches.</p>
            </div>
          </div>
        </div>
        <section>
          <H3 note={`${spans.length} in the pool`}>His stretches</H3>
          <StretchTable
            rows={spans.map((sp) => {
              const g = gradesOf(sp);
              const legal = canPick && isPickLegal(state, sp.id);
              return {
                span: sp,
                tier: displayedOverallTier(sp),
                grades: `${g.off}, ${g.def}, ${g.sht}, ${g.ply}, ${g.reb}`,
                peak: sp.id === best.id,
                action: { label: 'Draft', disabled: !legal, title: draftButtonTitle(state, sp.id, canPick, currentTeam), onClick: () => onPick(sp.id) },
              };
            })}
          />
          {cheapest && cheapest.id !== best.id && best.fga - cheapest.fga >= 0.1 && (
            <p className="empty-note" style={{ marginTop: 12 }}>
              The {cheapest.spanLabel} {lastName(yearsGroup.playerName)} saves <b style={{ color: 'var(--gold)', fontStyle: 'normal' }}>{fmtCaps(best.fga - cheapest.fga)} caps</b> on his best years.
            </p>
          )}
          <div style={{ maxWidth: 320, marginTop: 16 }}>
            <Btn kind="line" onClick={() => setYearsFor(null)}>
              Back to the list
            </Btn>
          </div>
        </section>
      </>
    );
  } else {
    const shown = groups.slice(0, visibleCount);
    const rows: NightRow[] = shown.map((group) => {
      const best = shownBest(group);
      const target = canPick && isPickLegal(state, best.id) ? best : cardSpanFor(group);
      const ghost = ghosts.get(normalizePlayerName(group.playerName));
      const ruled = !ghost && !!state.dailyRule && !state.commissionerMode && isDailyRuleBlocked(state, target);
      const legal = !ghost && canPick && isPickLegal(state, target.id);
      return {
        key: group.playerName,
        span: target,
        tier: displayedOverallTier(target),
        legal,
        title: draftButtonTitle(state, target.id, canPick, currentTeam, `Draft ${maskName(group.playerName)}`),
        ruleNote: !ghost && !state.complete && positionFull(humanTeam.roster, target, state) ? `2 ${target.primaryPosition}s already` : ruled && state.dailyRule ? dailyRuleWords(state.dailyRule).ruleTag : undefined,
        taken: ghost ? `taken #${ghost.pickNumber}, ${ghost.teamCode}` : undefined,
        starred: bigBoard.includes(group.playerName),
        grades: gradesOf(target),
        spans: group.spans.length,
        over: !ghost && !state.complete && target.fga > humanBudget.maxThisPick,
        then: ghost || ruled || state.complete || humanBudget.slotsLeft < 2 || positionFull(humanTeam.roster, target, state) || target.fga > humanBudget.maxThisPick ? undefined : thenOf(target),
      };
    });
    const open = STARTER_SLOTS.filter((sl) => !humanAssignment[sl]), filtersOn = +!!roleFilter + +(boardSort !== 'best') + +(Number(fgaMin) > 0 || (Number(fgaMax) || CAPS_TOP) < CAPS_TOP);
    main = (
      <>
        {boardShown && board}
        <NineSlots
          lineup={lineup}
          bench={pairBench ?? humanBench}
          benchSlots={ROSTER_SIZE - STARTER_SLOTS.length}
          benchLabel={pairMode ? (i) => `${STARTER_SLOTS[i]}, 2nd` : undefined}
          note={`${humanTeam.roster.length} of ${ROSTER_SIZE}, ${teamLabel(humanTeam)}`}
          sel={on === 'ALL' ? null : on}
          onSlot={(pos) => setTab(pos)}
          emptyLabel={(pos) => (pos === on ? `showing ${counts[pos]} ▾` : TAP_TO_SHOW)}
        />
        {state.complete ? (
          <Prompt eb={online ? `Season in ${fmtClock(online.clock)}` : undefined} title="Draft done">
            Set the years and the rotation, then play the season.
          </Prompt>
        ) : youOnClock && pairMode ? (
          <PickBar
            round={round}
            pick={overall}
            clock={online ? fmtClock(online.clock) : undefined}
            capsLeft={fmtCaps(humanBudget.capLeft)}
            hint={capsHint(humanBudget)}
            positions={STARTER_SLOTS.map((pos) => ({ pos, n: byPos(pos).length }))}
            slots={POSITION_SLOTS ?? 2}
            selected={on === 'ALL' ? null : on}
            onPosition={(pos) => setTab((t) => (t === pos ? 'ALL' : pos))}
            gone={gone}
            kinds={humanTeam.roster.length ? TEAM_KINDS.map((kind) => ({ kind, n: humanTeam.roster.filter((p) => matchesRoleFilter(p, kind)).length })) : undefined}
            kind={roleFilter}
            onKind={(kind) => setRoleFilter((k) => (k === kind ? null : kind))}
            full={used / capLimit}
            hunted={[...new Set(hunts().map((h) => h.who))].filter((who) => enrichedGroups.some((g) => g.playerName === who && !state.draftedIds.has(g.spans[0].id)))}
            onHunted={(name) => {
              showAffordable();
              setSearch(name);
            }}
            next={humanUpcoming[1] ? { pick: humanUpcoming[1].pick, away: humanUpcoming[1].pick - overall } : null}
          />
        ) : youOnClock ? (
          // 2026-12-24: the daily and the online room get the same bar as Mini, Draw Five and the Duel. The hard limit only,
          // no advice on who to take (2026-10-22, the playtest); the list marks in red whoever this pick can't afford.
          <ClockBar
            stick
            full={used / capLimit}
            eb={`Round ${round}, pick ${overall}${online ? `, ${fmtClock(online.clock)}` : ''}`}
            title="Your pick"
            capsK="Caps left"
            caps={
              <>
                {fmtCaps(humanBudget.capLeft)} <i>{capsHint(humanBudget)}</i>
              </>
            }
          >
            {!open.length && 'Your five is set, this one is for the bench.'}
          </ClockBar>
        ) : studying ? (
          <div className="study">
            <Prompt title="Before you start" className="ph-keep">
              Nobody is picking yet. Star the players you want, then start the clock.
            </Prompt>
            {onStartClock && <Btn onClick={onStartClock}>Start the clock</Btn>}
          </div>
        ) : (
          // 2026-12-24 (the user, "1. Ok" on the consistency audit): someone else's pick in the same grey bar as Draw Five,
          // Mini and the Duel, with your caps beside it.
          <ClockBar ai stick full={used / capLimit} eb={`On the clock, pick ${overall}${online?.pickerName && !online.pickerAway ? `, ${fmtClock(online.clock)}` : ''}`} title={teamLabel(currentTeam)} capsK="Your caps left" caps={fmtCaps(humanBudget.capLeft)} action={skip && <Btn onClick={skip}>Skip to my pick</Btn>}>
            {online && (online.pickerName ? <b>{online.pickerName}{online.pickerAway ? ' (away, the CPU picks)' : ''} is picking. </b> : 'A CPU GM is picking. ')}
            {online?.peekLine && <span className="mp-peek">{online.peekLine} </span>}
            {humanPicksAway === 1 ? 'Your pick is next.' : humanPicksAway ? `Your pick in ${humanPicksAway} picks.` : 'Your ten are in.'}
          </ClockBar>
        )}
        {state.complete && (
          <div className="btn2" style={{ maxWidth: 360, marginBottom: 24 }}>
            <Btn onClick={() => setActiveTab('team')}>Go to your team</Btn>
          </div>
        )}
        {!state.complete && (
          <section className={cx(!filtersOpen && 'f-shut')}>
            {callLog.warRoomPick === callPickNo && callLog.warRoom && youOnClock && (
              <WarRoomBanner count={callLog.warRoom.length} showAll={warRoomShowAll} onToggle={() => setWarRoomShowAll((v) => !v)} />
            )}
            {tabFull && (canPick || !!state.dailyDay) && !search && (
              <Notice action="Show open positions" onAction={() => setTab('ALL')}>
                <b>You already have {['two', 'three', 'four'][byPos(on as Position).length - 2] ?? byPos(on as Position).length} {on}s.</b>
              </Notice>
            )}
            {canPick && !anyVisibleLegal && !tabFull && (
              <Notice action="Show players that fit" onAction={showAffordable}>
                <b>None of these fit this pick.</b> It can cost up to {fmtCaps(currentBudget.maxThisPick)} caps.
              </Notice>
            )}
            <PosTabs
              counts={counts}
              have={pairMode ? new Set(STARTER_SLOTS.filter((pos) => byPos(pos).length >= 2)) : have}
              filled={pairMode ? (Object.fromEntries(STARTER_SLOTS.map((pos) => [pos, byPos(pos).length])) as Record<Position, number>) : undefined}
              on={on}
              onPick={setTab}
              search={search}
              onSearch={setSearch}
              extra={
                <>
                  <button type="button" className="pt-fil" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
                    Filters{filtersOn > 0 && `, ${filtersOn}`}
                  </button>
                  <span className="pt-more">
                    <span>Role</span>
                    <NSelect label="Role" value={roleFilter ?? ''} onChange={(v) => setRoleFilter(v || null)} options={[{ value: '', label: 'Any' }, ...Object.keys(ROLE_FILTERS).filter(roleFits).map((role) => ({ value: role, label: role }))]} />
                    <span>Sort</span>
                    <NSelect
                      label="Sort"
                      value={boardSort}
                      onChange={setBoardSort}
                      options={[
                        { value: 'best', label: 'Best first' },
                        { value: 'value', label: 'Most for the caps' },
                        { value: 'cheapest', label: 'Cheapest first' },
                        { value: 'priciest', label: 'Most caps first' },
                      ]}
                    />
                  </span>
                </>
              }
            />
            <CapsBar
              lo={Number(fgaMin) || 0}
              hi={Number(fgaMax) || CAPS_TOP}
              top={CAPS_TOP}
              maxPick={canPick ? humanBudget.maxThisPick : null}
              onChange={(lo, hi) => {
                setFgaMin(String(lo));
                setFgaMax(String(hi));
              }}
            />
            {!state.dailyDay && !search && !tabFull && !state.commissionerMode && closed > 0 && (
              <p className="can-take">
                <span>{everyone ? 'Everybody is here, also those you can’t take.' : <><b>{takeable.toLocaleString('en-US')}</b> you can take.</>}</span>
                <button type="button" onClick={() => setEveryone(!everyone)}>
                  {everyone ? 'Only who I can take' : `Show the other ${closed.toLocaleString('en-US')}`}
                </button>
              </p>
            )}
            <PlayerTable rows={rows} variant="alltime" onDraft={take} onOpen={(name) => setPeekPlayer(name)} onYears={(name) => setYearsFor({ name, from: 'draft' })} onStar={toggleBigBoard} waiting={!canPick && !state.complete} />
            {/* 2026-11-13 (UI audit): one clear "Show more" button, the count beside it. */}
            <div className="more more2">
              <span>
                Showing {shown.length} of {totalMatched.toLocaleString('en-US')}
                {totalMatched > groups.length && visibleCount >= groups.length && ', search a name to see the rest'}
              </span>
              {/* Scrolling to the end loads the next ten (2026-11-13: "płynny scroll"). */}
              <LoadMore active={visibleCount < groups.length} onMore={() => setVisibleCount((c) => Math.min(groups.length, c + DRAFT_VISIBLE_STEP))} />
              {visibleCount > DRAFT_VISIBLE_DEFAULT && (
                <button type="button" className="lk-inline" onClick={() => setVisibleCount(DRAFT_VISIBLE_DEFAULT)}>
                  Show fewer
                </button>
              )}
            </div>
          </section>
        )}
      </>
    );
  }
  return (
    <FaceContext.Provider value={openFace}>
    <NightGame className={cx('sidemenu', !state.complete && !studying && 'atd')} aside={aside} overlay={dialogs}>
      {main}
      {rotation}
      {!state.complete && !yearsGroup && (
        // Board · Team · Desk (playtest 2026-10-22), now the phone's bottom bar (2026-11-12).
        <PhoneDock
          tabs={[
            { label: youOnClock ? 'Your pick' : 'Draft', on: !boardShown, go: youOnClock && !boardShown, onClick: () => (boardShown ? setBoardShown(false) : window.scrollTo({ top: 0, behavior: 'smooth' })) },
            { label: 'Board', on: boardShown, onClick: () => setBoardShown((v) => !v) },
            { label: `Team ${humanTeam.roster.length}/${ROSTER_SIZE}`, onClick: () => setActiveTab('team') },
            ...(skip ? [{ label: 'Skip to my pick', go: true, onClick: skip }] : []),
            ...(youOnClock && callsLeft > 0 ? [{ label: `Desk, ${callsLeft}`, onClick: () => setCallSheetOpen(true) }] : []),
          ]}
        />
      )}
    </NightGame>
    </FaceContext.Provider>
  );
}

function fmtClock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`;
}
