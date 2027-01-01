import { trackEvent } from './online/telemetry';
import { ModeIntro, introSkipped } from './night/ModeIntro';
import { firstDraft, firstDraftOn, newcomer } from './components/firstGame';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import './App.css';
import './night/index.css';
import { BRAND } from './brand';
import { NightMenu } from './night/Menu';
import { useBack, useBackButton } from './night/back';
import { NightConfirm } from './night/Dialogs';
import { IN_GAME, IN_MENU, useGround } from './night/groundMood';
import { stepDone } from './components/pathProgress';
import { RULES } from './components/runRules';
import { draftRules, drawFiveRules, duelRules, miniRules, type Rule } from './howTo';
// Small modules with no player data: the franchise pool (names, codes, logo parts; its one engine
// import is type-only) and the logo kit — safe to pull into the intro screen's eager bundle
// without regressing the "zero engine dependency until Start Draft" load-time split this file's
// own docstrings already care about (see DISPLAY_ROSTER_SIZE's comment below).
import { randomFranchiseName, teamCodes } from './engine/teamNames';
import { franchiseByName, readMyCrest, saveMyCrest } from './data/franchises';
import { generateCrest } from './components/teamLogoKit';
import { initialTeamsForSeed } from './engine/draftSetup';
import { ROSTER_SIZE } from './engine/rosterConstants';
import { randomSeed } from './engine/rng';
import type { Team } from './engine/types';
import { NightLottery } from './night/league';
import { CapsInfoHost } from './components/CapIcon';
import { clearDraftSave, readDraftSaveSummary, type DraftSaveSummary } from './draftSaveSummary';
import { takeModeChallengeFromUrl, type ModeChallenge } from './modeChallenge';
import { AS_NEW_FOR_TESTING, LIVE_TEST_BENCH_FOR_TESTING } from './components/testingFlags';
import { DAILY_REPLAY_FOR_TESTING, localDayKey } from './components/dailyProgress';
import type { DailyDraftDay, DailyDraftMode } from './dailyDraftDay';
import { getLoadStatus, loadGameModule, prefetchGameData, subscribeLoadStatus, type LoadStatus } from './gameLoader';
import { aiWorkerClient } from './components/aiWorkerClient';
import { onlineEnabled } from './online/supabase';
import { roomFromUrl } from './online/multiplayer';
import { myStand } from './online/career';
import { BEST_AI, leagueAt } from './engine/leagues';

/**
 * 2026-09-11, `player-skeleton` branch: the real Tester Mode / Player Mode split (mode picker,
 * `SHOW_DEV_CONTROLS`, Commissioner Mode, DraftPoolBrowser/CapSheet/CardGallery nav) lives on
 * `catch-up-2026-08-14` — see that branch's `App.tsx` for the full history. This branch is
 * deliberately Player Mode ONLY, hardcoded, with no toggle anywhere: "musimy oddzielić tester game
 * od player game, żebym już mógł poprawiać na gotowym do eksportu szkielecie" (separate the
 * tester game from the player game, so there's a real export-ready skeleton to polish). Scope
 * further narrowed same session: "w player game zostawiamy tylko draft i build the best 5" — Card
 * Collection / Browse Draft Pool / Cap Sheet are NOT wired into this branch's nav at all (their
 * component files still exist, untouched, just unreached — reintroducing one later is a small,
 * additive change, not a revert). GameShell.tsx/BestFive.tsx had their own dev-only branches
 * stripped to match; DraftBoard.tsx's ~16 `mode === 'developer'`/`showJudgeMetrics` branches were
 * deliberately left in place (see that file — too much load-bearing history to strip safely in one
 * pass) but are permanently dead code here since `mode` is always `'player'`, never selectable.
 */

// Lazy-loaded so the intro screen renders instantly instead of blocking on the full engine
// import graph (~10MB of player/DARKO/WOWYR data, pulled in transitively by computeTalent's
// real-data corrections) — the user's own report: "the game feels slow with loading data."
// Nothing about showing the intro text or the position/search UI actually needs that data;
// it's only real work once a draft is actually rendered.
// 2026-09-24: routed through `loadGameModule` (gameLoader.ts) so the wait shows a real download
// percentage, then a "Preparing players" stage, instead of one static line of text.
// 2026-09-25: one shared promise, so the intro's early lottery can start preparing the draft module
// (and its player data) before React asks for it.
let gameShellPromise: ReturnType<typeof loadGameShellUncached> | null = null;
function loadGameShellUncached() {
  return loadGameModule(() => import('./components/GameShell'));
}
function loadGameShell() {
  gameShellPromise ??= loadGameShellUncached();
  return gameShellPromise;
}
const GameShell = lazy(loadGameShell);
// 2026-12-30: the film of a first visit gets Draw Five ready while it plays (`getFirstGameReady`), so Play deals the cards at once
let bestFivePromise: ReturnType<typeof loadBestFiveUncached> | null = null;
function loadBestFiveUncached() {
  return loadGameModule(() => import('./components/BestFive'));
}
function loadBestFive() {
  return (bestFivePromise ??= loadBestFiveUncached().catch((e: unknown) => ((bestFivePromise = null), Promise.reject(e))));
}
const BestFive = lazy(loadBestFive);
/** Called when nothing on the screen moves: the page stops for a moment. Nothing happens until the data is here. */
const getFirstGameReady = () => void (getLoadStatus().stage === 'downloaded' && loadBestFive().catch(() => {}));
const ModeIntroCard = lazy(() => import('./night/ModeIntroCard'));
const QuickFive = lazy(() => loadGameModule(() => import('./components/QuickFive')));
const MultiMini = lazy(() => loadGameModule(() => import('./components/MultiMini')));
const TheRun = lazy(() => loadGameModule(() => import('./components/TheRun')));
/** The Collection (2027-01-01), over whatever is on the screen. */
const Collection = lazy(() => loadGameModule(() => import('./night/Collection')));
const LiveTestBench = lazy(() => loadGameModule(() => import('./components/LiveTestBench')));

function useLoadStatus(): LoadStatus {
  const [loadStatus, setLoadStatus] = useState(getLoadStatus);
  useEffect(() => subscribeLoadStatus(setLoadStatus), []);
  return loadStatus;
}

type View = 'intro' | 'game' | 'bestfive' | 'quickfive' | 'daily' | 'livetest' | 'multi' | 'duel' | 'alltimeOnline' | 'run';

/** Roster-size figure shown in the Draft mode card's own one-line description, kept in sync with
 * `engine/positions.ts`'s real `ROSTER_SIZE` by the standing check in
 * `scripts/checkIntroCapLimit.ts` — not imported directly so the intro screen has zero engine
 * dependency (see the lazy-loading note above; even this one constant, pulled through
 * `positions.ts`, would be harmless on its own today, but importing anything from `engine/` here
 * is exactly the seam that regresses back to eager-loading everything if a future edit adds a
 * heavier import to that file without anyone noticing this render path depends on it). */
const DISPLAY_ROSTER_SIZE = 10;
/** Where a first draft puts you: the wait before and after your pick is about the same. */
const MIDDLE = [6, 7, 8, 9, 10];
/** Same hand-kept-constant pattern again, for the Quick 5 mode card's own one-line description —
 * kept in sync with `engine/quickDraft.ts`'s real `QUICK_CAP_LIMIT` by the same standing check
 * (`scripts/checkIntroCapLimit.ts`), extended to cover this one too. */
const DISPLAY_QUICK_CAP_LIMIT = 70;
/** Same hand-kept-constant pattern, revived for the mode cards' own "?" popovers below (2026-09-17,
 * user's own ask — a quick-glance rules check without leaving the menu). Kept in sync with
 * `engine/positions.ts`'s real `CAP_LIMIT`/`BENCH_SLOT_COUNT` by the same standing check. */
const DISPLAY_CAP_LIMIT = 135;
const DISPLAY_BENCH_SLOT_COUNT = 5;

const MODE_HOW_TO_PLAY: Record<'draft' | 'bestfive' | 'quickfive' | 'duel' | 'run', Rule[]> = {
  run: RULES.map(([title, body]) => ({ title, body })),
  duel: duelRules,
  draft: draftRules({ rounds: DISPLAY_ROSTER_SIZE, cap: DISPLAY_CAP_LIMIT }),
  bestfive: drawFiveRules(),
  quickfive: miniRules({ cap: DISPLAY_QUICK_CAP_LIMIT }),
};

/** The name, what is going on, and the ground's line drawing itself behind them; a bar where the browser has no ground. */
function LoadingPanel() {
  const { stage, progress } = useLoadStatus(), [there] = useState(stage === 'ready');
  const downloading = stage === 'idle' || stage === 'download', share = downloading ? progress : null;
  useGround({ load: there ? undefined : stage === 'ready' ? 2 : downloading ? 0.8 * (share ?? 0) : 0.96 });
  if (there) return null;
  return (
    <div className="nt">
      <main className="load" role="status">
        <b>{BRAND}</b>
        <p>
          {downloading ? 'Downloading player data' : 'Preparing players'}
          {share !== null && <em>{Math.round(share * 100)}%</em>}
        </p>
        {!document.querySelector('.ground') && (
          <div className="load-bar" aria-hidden>
            <i className={share === null ? 'indet' : undefined} style={share !== null ? { width: `${share * 100}%` } : undefined} />
          </div>
        )}
      </main>
    </div>
  );
}

/** Small status line under the mode cards while the data downloads in the background. */
function IntroDataStatus() {
  const { stage, progress } = useLoadStatus();
  // Nothing to report when there was no real download to track (dev server, or a failed prefetch
  // that the mode's own import will simply retry).
  if (stage === 'idle' || progress === null) return null;
  // 2026-12-23 (the user crossed out "Player data ready"): only the download in progress is said.
  if (stage !== 'download') return null;
  return (
    <p className="m2-note loading" role="status">
      Loading player data… {Math.round(progress * 100)}%
    </p>
  );
}

/** 2026-09-11, "Duel na seedzie" — read-only mirror of `GameShell.tsx`'s own `seedFromUrl()`, just
 * for the intro screen's own "you're on a shared board" hint below; the actual replay still only
 * ever happens inside `GameShell`'s `createDraft` call, this never touches draft state itself. */
function sharedDraftSeedFromUrl(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('draftSeed');
  if (raw == null) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n >>> 0 : null;
}

/** A friend's board keeps the league he played it in; a link from before the leagues has none. */
function sharedLeagueFromUrl(): number | undefined {
  const n = Number(new URLSearchParams(window.location.search).get('lg'));
  return Number.isInteger(n) && ((n >= 1 && n <= 10) || n === BEST_AI) ? n : undefined;
}

function App() {
  // 2026-09-27: a Mini Draft / Roulette "Challenge a friend" link opens straight on that board.
  const [modeChallenge] = useState<ModeChallenge | null>(() => takeModeChallengeFromUrl());
  const [dailyOffset, setDailyOffset] = useState(0);
  // 2026-11-12: a room's link (?room=CODE), or a refresh during a room's draft, opens the room.
  const [roomCode, setRoomCode] = useState(() => (onlineEnabled ? roomFromUrl() : null));
  const [view, setView] = useState<View>(() =>
    roomCode ? 'multi' : modeChallenge?.mode === 'mini' ? 'quickfive' : modeChallenge?.mode === 'roulette' ? 'bestfive' : 'intro',
  );
  // Today's Mini daily when it was opened from its strip; null for a regular Mini Draft.
  const [miniDaily, setMiniDaily] = useState<DailyDraftDay | null>(null);
  // Today's All-Time daily when it was opened from its strip; null for a regular draft.
  const [allTimeDaily, setAllTimeDaily] = useState<DailyDraftDay | null>(null);
  // Somebody's first game (firstGame.ts): Draw Five without its entry page.
  const [first, setFirst] = useState(false);
  // Testing only: how many days from today each mode's daily strip is rerolled to.
  const [dailyReroll, setDailyReroll] = useState<Record<DailyDraftMode, number>>({ mini: 0, alltime: 0, bomb: 0 });
  // Re-read whenever the intro is shown: GameShell strips a shared link's params from the URL once
  // it has used them (2026-09-24), so the "Duel loaded" banner must not outlive that.
  const sharedDraftSeed = useMemo(() => (view === 'intro' ? sharedDraftSeedFromUrl() : null), [view]);
  // 2026-09-24: the autosaved All-Time Draft (components/draftSave.ts), if any — re-read on every
  // return to the intro, since leaving a draft or finishing one changes it.
  const savedDraft = useMemo<DraftSaveSummary | null>(() => (view === 'intro' ? readDraftSaveSummary() : null), [view]);
  const [resumeDraft, setResumeDraft] = useState(false);
  /** The draft in progress would go: asked before a new one, `best` when that is the testing one. */
  const [confirmNewDraft, setConfirmNewDraft] = useState<false | 'ladder' | 'best'>(false);
  // 2026-09-25, user's ask ("zamiast długiego paska ładowania skracamy go czasowo, ładowanie
  // nadal w tle"): a new draft opens straight on its lottery — seed and teams need no player
  // data (engine/draftSetup.ts) — while the data keeps loading behind it. The draft module is
  // prepared once the reel stops, and the board opens with exactly this seed and these teams.
  const [earlyDraft, setEarlyDraft] = useState<{ seed: number; teams: Team[]; league?: number; unranked?: boolean } | null>(null);
  const [earlyLotteryDone, setEarlyLotteryDone] = useState(false);
  // Somebody's first draft has no lottery: he picks in the middle of the order.
  const [placed, setPlaced] = useState(false);
  // "Study the board" off the lottery: the draft opens with the clock held.
  const [studyBoard, setStudyBoard] = useState(false);
  const prepareDraft = useCallback(() => {
    void loadGameShell();
  }, []);
  /** `best`: the testing draft against the best AI there is (leagues.ts), which counts for nothing. */
  function startNewDraft(best = false) {
    if (savedDraft && !confirmNewDraft) {
      setConfirmNewDraft(best ? 'best' : 'ladder');
      return;
    }
    clearDraftSave();
    setConfirmNewDraft(false);
    setResumeDraft(false);
    setAllTimeDaily(null);
    // 2026-12-25: your league sets the rivals; a friend's board is played in his and doesn't count on the ladder.
    const shared = best ? null : sharedDraftSeedFromUrl();
    const first = !best && shared === null && firstDraft();
    let seed = shared ?? randomSeed(), teams = initialTeamsForSeed(seed, teamName);
    for (let i = 0; first && i < 60 && !MIDDLE.includes(teams.find((t) => t.isHuman)!.draftSlot); i++) {
      seed = randomSeed();
      teams = initialTeamsForSeed(seed, teamName);
    }
    firstDraftOn();
    setPlaced(first);
    setEarlyDraft({ seed, teams, ...(best ? { league: BEST_AI, unranked: true } : shared === null ? { league: myStand().league } : { league: sharedLeagueFromUrl(), unranked: true }) });
    setEarlyLotteryDone(first && introSkipped('alltime'));
    if (first) prepareDraft();
    void prefetchGameData();
    setView('game');
  }
  function continueDraft() {
    setAllTimeDaily(null);
    setResumeDraft(true);
    setEarlyDraft(null);
    setView('game');
  }
  /** The way on from Draw Five: the big draft, or the one you left. */
  const toDraft = () => (readDraftSaveSummary() ? continueDraft() : startNewDraft());
  // 2026-08-16, user's own ask ("żeby wiedział jaką drużynę ma" — so they can actually recognize
  // their own team): the human gets a team of their own, shown on the menu before the draft.
  // 2026-10-14: picked from the franchise pool (data/franchises.ts) with a re-roll instead of typed
  // (user: "wybór z puli z ponownym losowaniem"), so it has a logo like every rival. Threaded through
  // GameShell -> createDraft -> createInitialTeams (draftSetup.ts), which seats it in the human's slot
  // and deals the 15 rivals from the rest of the pool.
  // 2026-12-04 (Eryk): your team is yours to name, and it stays between visits.
  const [teamName, setTeamNameRaw] = useState(() => {
    let name: string;
    try {
      name = localStorage.getItem('primeball.team.v1') || randomFranchiseName();
      localStorage.setItem('primeball.team.v1', name); // the team you were dealt on your first visit is yours
    } catch {
      name = randomFranchiseName();
    }
    // 2026-12-09: a name of your own always has a crest (generated until you design one)
    const crest = readMyCrest();
    if (!franchiseByName(name) && (!crest || crest.name !== name)) saveMyCrest({ name, logo: generateCrest(name) });
    return name;
  });
  /** Renaming keeps a crest you designed; a random pool team brings its own crest. */
  const setTeamName = (name: string, fromPool = false) => {
    const crest = readMyCrest();
    if (fromPool) saveMyCrest(null);
    else if (crest?.designed) saveMyCrest({ ...crest, name });
    else {
      saveMyCrest(null);
      if (!franchiseByName(name)) saveMyCrest({ name, logo: generateCrest(name) });
    }
    setTeamNameRaw(name);
    try {
      localStorage.setItem('primeball.team.v1', name);
    } catch {
      /* private mode: this visit only */
    }
  };
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);
  // 2026-12-24 (pre-launch QA): the phone's Back button in a game left the site, and a Mini Draft with it. Back closes what is
  // open first (`night/back.ts`). Then the All-Time Draft and The Run (both saved) go to the menu; anything else asks.
  const [backAsk, setBackAsk] = useState(false);
  const toMenu = useCallback(() => {
    setRoomCode(null);
    setDailyOffset(0);
    setBackAsk(false);
    setView('intro');
  }, []);
  useBackButton();
  useGround(view === 'intro' ? IN_MENU : IN_GAME);
  useBack(view !== 'intro' && (() => (view === 'game' || view === 'run' ? toMenu() : setBackAsk(true))));
  // 2026-09-24: start downloading the player data as soon as the menu is up — by the time the
  // player has read the modes and picked a team name, most or all of it is already here.
  useEffect(() => {
    // 2026-11-05, the UI audit (the first CPU pick took 4-8 s while the AI worker loaded): once the
    // game data is down, the worker starts too, so its engine is warm before the draft.
    // 2027-01-01: not for somebody's first visit, whose first game has no CPU drafters: the worker is half a megabyte more and
    // reads all the data a second time, on a phone that plays the film.
    const t = setTimeout(() => void prefetchGameData().then(() => (view === 'game' || !newcomer()) && aiWorkerClient()), 300);
    return () => clearTimeout(t);
  }, [view]);
  useEffect(() => {
    if (!confirmNewDraft) return;
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && setConfirmNewDraft(false);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmNewDraft]);

  // opened from the menu, from the news after a draft, from a card: `openCollection`
  const [binder, setBinder] = useState<string | null>(null), closeBinder = useCallback(() => setBinder(null), []);
  useEffect(() => {
    const open = (e: Event) => setBinder(String((e as CustomEvent).detail ?? ''));
    window.addEventListener('primeball:collection', open);
    return () => window.removeEventListener('primeball:collection', open);
  }, []);

  return (
    <div className="app-shell">
      <CapsInfoHost />
      {binder !== null && (
        <Suspense
          fallback={
            <div className="binder-wait">
              <LoadingPanel />
            </div>
          }
        >
          <Collection key={binder} start={binder} onClose={closeBinder} />
        </Suspense>
      )}
      {backAsk && (
        <NightConfirm
          title="Back to the menu?"
          lead={view === 'multi' || view === 'duel' || view === 'alltimeOnline' ? 'The room plays on: the CPU picks for your team. You can come back with the room’s link.' : 'A game in progress here isn’t saved.'}
          yes="Back to menu"
          no="Keep playing"
          onYes={toMenu}
          onNo={() => setBackAsk(false)}
        />
      )}
      {/* 2026-08-16, user's own report: the intro screen's big "All-Time Draft" title and the
          in-draft shell's own "All-Time Draft" wordmark (DraftBoard.tsx's `.at-wordmark`) both
          rendered at once once a draft started, since this header used to show on every view
          unconditionally — same name, twice, one above the other. Scoping it to the intro view
          leaves exactly one: the big title on the splash screen, the compact wordmark once you're
          actually inside a draft. Also trims persistent chrome above the game controls during
          play, which was part of the same "draft bez dodatkowych napisów" ask. */}
      {/* 2026-08-19, "NBA-touch" full redesign: the splash screen picks up the same `.at-shell`
          dark-board tokens/card treatment DraftBoard/DraftLottery/ResultsScreen already use,
          instead of sitting on the plain app-wide light/dark tokens as a visibly different-looking
          "old UI" leftover — the first screen every session sees now matches the rest of the app. */}
      {view === 'intro' && (
        <NightMenu
          teamName={teamName}
          onTeamReroll={() => setTeamName(randomFranchiseName(teamName), true)}
          onTeamName={(name) => setTeamName(name)}
          savedDraft={savedDraft}
          sharedSeed={sharedDraftSeed}
          onContinue={continueDraft}
          onMode={(m) => {
            trackEvent('mode_open', m);
            if (m === 'draft') startNewDraft();
            else if (m === 'quickfive') {
              setMiniDaily(null);
              setView('quickfive');
            } else if (m === 'run') setView('run');
            else {
              setFirst(false);
              setView('bestfive');
            }
          }}
          onStill={getFirstGameReady}
          onFirst={() => {
            trackEvent('mode_open', 'first');
            setFirst(true);
            setView('bestfive');
          }}
          onDailyDrawFive={() => { trackEvent('mode_open', 'daily-drawfive'); setView('daily'); }}
          onDailyDraft={(day) => {
            trackEvent('mode_open', `daily-${day.mode}`);
            if (day.mode === 'mini') {
              setMiniDaily(day);
              setView('quickfive');
              return;
            }
            setAllTimeDaily(day);
            setResumeDraft(false);
            setEarlyDraft(null);
            setConfirmNewDraft(false);
            void prefetchGameData();
            setView('game');
          }}
          dailyOffset={dailyReroll}
          onReroll={(m, n) => setDailyReroll((r) => ({ ...r, [m]: n }))}
          howTo={MODE_HOW_TO_PLAY}
          dataStatus={<IntroDataStatus />}
          stepDone={(m) => m !== 'duel' && m !== 'run' && stepDone(m)}
          onBestAi={AS_NEW_FOR_TESTING ? () => startNewDraft(true) : undefined}
          onLiveTest={LIVE_TEST_BENCH_FOR_TESTING ? () => setView('livetest') : undefined}
          onFriends={onlineEnabled ? () => setView('multi') : undefined}
          onDuel={onlineEnabled ? () => setView('duel') : undefined}
          onAllTimeOnline={onlineEnabled ? () => setView('alltimeOnline') : undefined}
          confirm={
            confirmNewDraft && savedDraft ? (
              <NightConfirm
                title="Start a new draft?"
                lead={savedDraft.season ? `Your season with the ${savedDraft.teamName} will be discarded.` : `Your draft in progress (${savedDraft.teamName}, ${savedDraft.humanPicks} of ${savedDraft.rosterSize} picks) will be discarded.`}
                yes="Start new draft"
                no={savedDraft.season ? 'Continue that season' : 'Continue that draft'}
                onYes={() => startNewDraft(confirmNewDraft === 'best')}
                onNo={continueDraft}
              />
            ) : undefined
          }
        />
      )}

      {view === 'game' && earlyDraft && !resumeDraft && !earlyLotteryDone && (
        <NightLottery
          teams={earlyDraft.teams}
          rounds={ROSTER_SIZE}
          title="All-Time Draft"
          sub={`16 teams, ${DISPLAY_ROSTER_SIZE} rounds, a season after`}
          codeOf={(t) => teamCodes(earlyDraft.teams).get(t.id) ?? ''}
          capLimit={DISPLAY_CAP_LIMIT}
          scouts={earlyDraft.league !== undefined && earlyDraft.league !== BEST_AI}
          howItWorks={[
            ...(earlyDraft.league ? [['League', leagueAt(earlyDraft.league).name] as [string, string]] : []),
            ['Each round', '1 player'],
            ['Order', 'Snake'],
            ['Roster', DISPLAY_BENCH_SLOT_COUNT === 5 ? '2 per position' : `5 + ${DISPLAY_BENCH_SLOT_COUNT} bench`],
            ['PRIME', "each player's prime, in today's game"],
            ['Rivals', '15 CPU GMs'],
            ['Then', 'Season + playoffs'],
          ]}
          onDone={() => {
            setStudyBoard(false);
            setEarlyLotteryDone(true);
          }}
          onStudy={() => {
            setStudyBoard(true);
            setEarlyLotteryDone(true);
          }}
          onRevealed={prepareDraft}
          links={{ onMenu: () => setView('intro') }}
          intro={
            // 2026-12-23: the pre-game (ModeIntro.tsx) while the player data downloads; its card comes in when it's here.
            introSkipped('alltime')
              ? undefined
              : (start) => (
                  <ModeIntro
                    mode="alltime"
                    cap={DISPLAY_CAP_LIMIT}
                    rounds={ROSTER_SIZE}
                    teams={earlyDraft.teams}
                    stand={earlyDraft.league && !earlyDraft.unranked ? myStand() : undefined}
                    cards={
                      <Suspense fallback={<div className="d5i-card wait" aria-hidden />}>
                        <ModeIntroCard mode="alltime" cap={DISPLAY_CAP_LIMIT} />
                      </Suspense>
                    }
                    place={placed ? earlyDraft.teams.find((t) => t.isHuman)?.draftSlot : undefined}
                    onStart={placed ? () => (setStudyBoard(false), setEarlyLotteryDone(true)) : start}
                  />
                )
          }
        />
      )}
      {view === 'game' && (resumeDraft || !earlyDraft || earlyLotteryDone) && (
        <Suspense fallback={<LoadingPanel />}>
          <GameShell
            key={allTimeDaily ? `daily-${allTimeDaily.mode}-${allTimeDaily.day}${allTimeDaily.testing ? '-test' : ''}` : 'draft'}
            mode="player"
            commissionerMode={false}
            humanTeamName={teamName}
            resume={resumeDraft}
            preset={resumeDraft || allTimeDaily ? undefined : earlyDraft ?? undefined}
            daily={allTimeDaily ?? undefined}
            studyFirst={studyBoard && !resumeDraft && !allTimeDaily}
            onExit={() => setView('intro')}
          />
        </Suspense>
      )}

      {view === 'bestfive' && (
        <Suspense fallback={<LoadingPanel />}>
          <BestFive
            mode="player"
            onBack={() => setView('intro')}
            onNextStep={toDraft}
            first={first}
            challenge={modeChallenge?.mode === 'roulette' ? modeChallenge : undefined}
          />
        </Suspense>
      )}

      {view === 'daily' && (
        <Suspense fallback={<LoadingPanel />}>
          {/* 2026-09-28, the user ("nadal mam zablokowane, zrób nowy daily"): while testing, any day's
              board can be played — "Another day" steps to the next date's board. */}
          <BestFive
            key={dailyOffset}
            mode="player"
            daily={localDayKey(new Date(Date.now() + dailyOffset * 864e5))}
            testDay={dailyOffset !== 0}
            onAnotherDay={DAILY_REPLAY_FOR_TESTING ? () => setDailyOffset((n) => n + 1) : undefined}
            onNextStep={toDraft}
            onBack={() => {
              setDailyOffset(0);
              setView('intro');
            }}
          />
        </Suspense>
      )}

      {view === 'livetest' && (
        <Suspense fallback={<LoadingPanel />}>
          <LiveTestBench onBack={() => setView('intro')} />
        </Suspense>
      )}

      {view === 'run' && (
        <Suspense fallback={<LoadingPanel />}>
          <TheRun onBack={() => setView('intro')} />
        </Suspense>
      )}

      {view === 'alltimeOnline' && (
        <Suspense fallback={<LoadingPanel />}>
          <MultiMini
            allTime
            onExit={() => {
              setRoomCode(null);
              setView('intro');
            }}
          />
        </Suspense>
      )}

      {view === 'duel' && (
        <Suspense fallback={<LoadingPanel />}>
          <MultiMini
            duel
            onExit={() => {
              setRoomCode(null);
              setView('intro');
            }}
          />
        </Suspense>
      )}

      {view === 'multi' && (
        <Suspense fallback={<LoadingPanel />}>
          <MultiMini
            initialCode={roomCode ?? undefined}
            onExit={() => {
              // Used once: leaving the room forgets it, so the next "Play with friends" starts fresh.
              setRoomCode(null);
              setView('intro');
            }}
          />
        </Suspense>
      )}

      {view === 'quickfive' && (
        <Suspense fallback={<LoadingPanel />}>
          <QuickFive
            key={miniDaily ? `daily-${miniDaily.day}` : 'mini'}
            daily={miniDaily ?? undefined}
            humanTeamName={teamName}
            onExit={() => setView('intro')}
            onNextStep={() => (readDraftSaveSummary() ? setView('intro') : startNewDraft())}
            challenge={modeChallenge?.mode === 'mini' ? modeChallenge : undefined}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
