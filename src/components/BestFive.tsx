import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { newDraftId, recordDraft } from '../online/career';
import { collect } from './collectionCards';
import { CollectionNews } from '../night/collectionParts';
import { deckSfx } from './deckSounds';
import { clearDailyResult, DAILY_REPLAY_FOR_TESTING, currentStreak, dailySeed, recordDailyGame, recordDailyResult, savedDailyLineup, tomorrowKey, STREAK_TIERS, type Streak } from './dailyProgress';
import { dailyMeta, DAILY_HAND_SIZE, JOKERS_MAX, JOKERS_MIN, type LegendFive } from '../engine/dailyMeta';
import { expectedMargin, legendLineup, type LiveGameResult } from '../engine/liveGame';
import { copyLink } from './shareSave';
import { challengeVerdict, modeChallengeLink, type ModeChallenge } from '../modeChallenge';
import type { PlayerSpan, Position } from '../data/schema';
import { STARTER_SLOTS } from '../engine/positions';
import { allPlans, firstDraft, firstGameOver } from './firstGame';
import { markStepDone } from './pathProgress';
import { readDraftSaveSummary } from '../draftSaveSummary';
import { maskName } from './bombMask';
import { reducedMotion } from '../settings';
import { PrimeCard, PrimeJoker, PrimeMini, Slot } from '../night/PrimeCard';
import { DeckHand, TaleOfTheTape, TEMPO } from './drawTable';
import { headshotUrl } from '../data/headshots';
import { RIVAL, rivalPick, type RivalLevel } from '../engine/drawFiveRival';
import { firstSeed } from './firstBoards';
import { flyTo, landAll } from '../night/flight';
import { DrawFiveIntro } from '../night/DrawFiveIntro';
import {
  dailyBoard,
  lineupShots,
  scoreLineup,
  gradeVsPar,
  explainResult,
  isChalkBoard,
  GRADE_LABEL,
  GRADE_BLURB,
  dealFor,
  boardTargets,
  dealHint,
  dailyGame,
  DEAL_SIZE,
  slotFloor,
  spanById,
  fanVoteFive,
  type DailyJoker,
  type Lineup,
  type LineupScore,
  type DailyPool,
  type DailyTargets,
  type GolfGrade,
  type ResultExplanation,
  type DealNeed,
} from '../engine/bestFive';
import {
  CardBack,
  Actions,
  Btn,
  CapBar,
  ClockBar,
  Count,
  EmptyNote,
  H3,
  Kv,
  Mast,
  NightGame,
  SLOT_NAME,
  SubNote,
  Tally,
  buzz,
  dayLabel,
  fmtCaps,
  useStepScroll,
  PhoneDock,
  scrollToSection,
} from '../night/ui';
import { usualOf, type Match, type State } from '../engine/planGame';
import { asked, firstPlan } from './planAsk';
import { finished, fivesMatch, forgetOne } from './oneGame';
import { OneMatch, WatchGame, readyMatch } from './matchScreens';
import { postDailies } from '../online/crews';
import { rivalNamed } from './PlanPieces';
import { NightHowTo, NightSettings } from '../night/Dialogs';
import { LevelLine } from '../night/LevelLine';
import { Tomorrow } from '../night/Tomorrow';
import { ShareNight, type PosterData } from '../night/Share';
import { asPairs, drawFiveRules } from '../howTo';

interface Props {
  mode: 'developer' | 'player';
  /** Return to the host app's intro. Omitted in the standalone web export. */
  onBack?: () => void;
  /** On to the All-Time Draft, from the result screen. */
  onNextStep?: () => void;
  /** Somebody's first game: no entry page, the cards are dealt, and one line says how to read them. */
  first?: boolean;
  /** A friend's "Challenge a friend" link: their deal and their score. */
  challenge?: ModeChallenge;
  /** The daily Draw Five: today's local date. One board for everyone, one attempt, a streak. */
  daily?: string;
  /** Testing: a day other than today — played, never recorded. */
  testDay?: boolean;
  /** Testing: step to the next date's daily board. */
  onAnotherDay?: () => void;
}

/** The deal hint, by what the five so far is missing (`dealHint`). Never names the card. */
const DEAL_HINT: Record<DealNeed, (have: number) => string> = {
  shooting: (have) => (have === 0 ? 'No shooters yet. One of these cards can shoot (look at SHT).' : 'One shooter so far, and this deal has another (look at SHT).'),
  defense: (have) => (have === 0 ? 'Nobody who can guard yet. One of these cards can (look at DEF).' : 'One good defender so far, and this deal has another (look at DEF).'),
  creation: () => 'Nobody makes his own shot yet. One of these cards can (look at OFF and PLY).',
};

const AXES: { key: keyof Pick<LineupScore, 'talent' | 'offense' | 'defense' | 'spacing' | 'fit'>; label: string }[] = [
  { key: 'talent', label: 'Starpower' },
  { key: 'offense', label: 'Offense' },
  { key: 'defense', label: 'Defense' },
  { key: 'spacing', label: 'Spacing' },
  { key: 'fit', label: 'Fit' },
];

const WORD = ['no', 'one', 'two', 'three', 'four', 'five'];
/** Lost by this much or less: the same cards once more (2026-12-30, the user). */
const CLOSE = 5;
const PLAYED_KEY = 'primeball.d5played';
/** "Got it, skip this next time" on the entry screen. */
const INTRO_KEY = 'primeball.d5intro';
function introSkipped(): boolean {
  try {
    return localStorage.getItem(INTRO_KEY) === 'skip';
  } catch {
    return false;
  }
}
const NTH = ['next', '3rd', '4th', '5th'];
/**
 * Draw Five (night edition, mockups `docs/mockups/draw-five-night/index.html`): one player per
 * position from a deal of four, under a cap, against the AI drafting from the same deck — or, in
 * the daily, a five of the day with a face-down Joker against a legendary team. See
 * `engine/bestFive.ts` for the pool, the deals, the 5-man scoring and the par bands.
 */
export default function BestFive({ onBack, onNextStep, first, challenge, daily, testDay, onAnotherDay }: Props) {
  const [board, setBoard] = useState<{ seed: string; n: number; again?: number }>(() => ({ seed: daily ? dailySeed(daily) : challenge?.seed ?? (first ? firstSeed() : randomSeed(1)), n: 1 }));
  const meta = useMemo(() => (daily ? dailyMeta(board.seed) : null), [daily, board.seed]);
  const dealt = useMemo(
    () => (meta ? dailyGame(board.seed, meta) : { ...dailyBoard(board.seed), order: STARTER_SLOTS, jokers: [] as DailyJoker[] }),
    [meta, board.seed],
  );
  /** His very first five. */
  const fresh1 = !!first && board.n === 1;
  /** Who sits across the table: somebody's first game is against the Rookie, and it says so. */
  const level: RivalLevel = fresh1 && !daily ? 'rookie' : 'pro', rank = RIVAL[level].name;
  const pool: DailyPool = dealt.pool;
  const shotsCap = dealt.cap;
  const order = dealt.order;
  const jokers = dealt.jokers;
  const jokerAt = (slot: Position) => jokers.find((j) => j.slot === slot);
  const legends = useMemo(() => (meta ? legendLineup(meta.opponent) : null), [meta]);
  /** The game after it, on the match with a plan: the daily plays the opponent of the day, a regular board the Machine's five. */
  const duelFor = (l: Lineup, ai: Lineup): Match | null => {
    const them = meta ? legends : ai;
    if (!them || !STARTER_SLOTS.every((x) => l[x] && them[x])) return null;
    const code = meta ? (meta.opponent.short.split(' ').slice(-1)[0] ?? 'OPP').slice(0, 3).toUpperCase() : 'MCH';
    // the best five on the board is always a clear favourite
    const best = !!meta && scoreLineup(l).composite >= boardTargets(pool, shotsCap).optimal;
    // the same cards again are a new game, whoever you keep this time
    return fivesMatch(`${board.seed}${board.again ? `:again${board.again}` : ''}:${STARTER_SLOTS.map((x) => l[x]?.id).join(',')}`, l, them, code, RIVAL[level].skill, meta ? Math.max(expectedMargin(l, fanVoteFive(pool, shotsCap), them), best ? 8 : -25) : undefined);
  };

  function resultFor(l: Lineup, p: DailyPool, cap: number) {
    const score = scoreLineup(l);
    const target = boardTargets(p, cap);
    // 2026-09-30, the user: a five can beat the engine's search (a Joker, a topped-up card); then
    // that five is the best on the board.
    const targets = score.composite > target.optimal ? { ...target, optimal: score.composite, optimalFive: l as Record<Position, PlayerSpan> } : target;
    return { score, targets, grade: gradeVsPar(score.composite, targets.par, targets.optimal) };
  }
  /** Both for the fives that lie there now, each worked out once. */
  const had = useRef<{ key: string; result?: ReturnType<typeof resultFor>; game?: Match | null }>({ key: '' });
  function worked() {
    const key = [board.seed, board.again, ...[lineup, aiLineup].flatMap((l) => STARTER_SLOTS.map((s) => l[s]?.id))].join();
    if (had.current.key !== key) had.current = { key };
    const h = had.current;
    return { result: () => (h.result ??= resultFor(lineup, pool, shotsCap)), game: () => (h.game === undefined ? (h.game = duelFor(lineup, aiLineup)) : h.game) };
  }
  // The daily board already played today opens straight on its result.
  const savedDaily = useMemo(() => (daily && !testDay ? savedDailyLineup(daily, pool, spanById) : null), [daily, pool]);
  const [lineup, setLineup] = useState<Lineup>(() => savedDaily ?? {});
  const [activeSlot, setActiveSlot] = useState<Position | null>(savedDaily ? null : order[0]);
  const [streak, setStreak] = useState<Streak | null>(() => (daily ? currentStreak(daily) : null));
  const [duel, setDuel] = useState<Match | null>(() => (savedDaily ? duelFor(savedDaily, {}) : null));
  /** One question before somebody's first match, two before the next ones. */
  const questions = useMemo(() => (allPlans() ? 2 : 1), [duel]); // eslint-disable-line react-hooks/exhaustive-deps
  /** That game, once you have played it. */
  const [match, setMatch] = useState<LiveGameResult | null>(() => (duel && finished(duel)?.live) ?? null);
  const draftId = useRef(''), dayId = `drawfive:${daily}`;
  // The AI drafts its own five from the same deck: each round the four cards that didn't come to you.
  const [aiLineup, setAiLineup] = useState<Lineup>({});
  // The AI's turn on the table: the hand it drew and the card it took.
  const [aiTurn, setAiTurn] = useState<{ slot: Position; hand: PlayerSpan[]; took: string; phase: 'deal' | 'think' | 'take' } | null>(null);
  // Your card held up for a beat once picked, before the AI's turn or your next deal.
  const [taking, setTaking] = useState<{ slot: Position; id: string } | null>(null);
  // The daily Joker of the round just played, turned over once a card was picked.
  const [jokerReveal, setJokerReveal] = useState<{ joker: DailyJoker; took: boolean } | null>(null);
  // Every pick, in order (yours and the AI's), for the aside's log.
  const [log, setLog] = useState<{ n: number; who: 'You' | 'AI'; span: PlayerSpan }[]>([]);
  // Your newest card lands with a gold ring.
  const [landed, setLanded] = useState<string | null>(null);
  // After Submit: the game (pre-game, live, final), then the result.
  // Playtest 2026-12-23 ("imo powinno być menu wejścia do gry przed rozgrywką"): an entry screen
  // that says what caps are and how to read a card, before the first deal.
  const [stage, setStage] = useState<'intro' | 'draft' | 'game' | 'result'>(savedDaily ? 'result' : first || introSkipped() ? 'draft' : 'intro');
  // A slot's cards stay face down until "Draw" (once per slot).
  const [freshSlot, setFreshSlot] = useState<Position | null>(savedDaily ? null : order[0]);
  /** The position whose pack is open. */
  const [opened, setOpened] = useState<Position | null>(null);
  const [result, setResult] = useState<{ score: LineupScore; targets: DailyTargets; grade: GolfGrade } | null>(() =>
    savedDaily ? resultFor(savedDaily, pool, shotsCap) : null,
  );
  const [dialog, setDialog] = useState<'howto' | 'settings' | null>(null), [replay, setReplay] = useState(false);
  // Playtest 2026-12-23 ("z bomby wybieram SGA bez zastanowienia"): a tap picks a card out, the
  // preview says what is left after him, and a second tap (or the Draft button) takes him.
  const [chosen, setChosen] = useState<string | null>(null);
  // "How it works" stays open until the first finished game.
  const [veteran] = useState(() => {
    try {
      return localStorage.getItem(PLAYED_KEY) === '1';
    } catch {
      return false;
    }
  });

  const aiPhase = aiTurn?.phase ?? null;
  const picking = stage === 'draft' && (!STARTER_SLOTS.every((s) => lineup[s]) || !!aiTurn);
  useOnePlace(picking ? `${activeSlot}|${aiTurn?.slot}|${aiPhase}|${freshSlot}` : null, !!daily);
  useEffect(readyMatch, []);
  // What Submit needs is worked out while you compare the two fives, a piece at a time once the cards lie there: the button used to stand
  // still for a third of a second, and for a whole one on a phone.
  useEffect(() => {
    if (stage !== 'draft' || picking) return;
    const { result: r, game } = worked(), n = allPlans() ? 2 : 1;
    const jobs = [r, game, () => game() && asked(game()!, n, firstPlan(game()!), []), () => game() && usualOf(game()!, 1)];
    let id = 0;
    const next = () => {
      jobs.shift()?.();
      if (jobs.length) id = window.setTimeout(next, 80);
    };
    id = window.setTimeout(next, 1200);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, picking]);
  // the five to lock in comes to the top of a phone
  useStepScroll(stage === 'draft' && !picking ? 'set' : null, '#d5-hand');
  useEffect(() => {
    // whatever goes wrong with its pack or its cards, the game goes on without them
    if (aiPhase === 'deal') {
      const t = window.setTimeout(() => setAiTurn((a) => (a?.phase === 'deal' ? { ...a, phase: 'take' } : a)), TEMPO.stuck);
      return () => window.clearTimeout(t);
    }
    if (aiPhase === 'think') {
      const t = window.setTimeout(() => setAiTurn((a) => a && { ...a, phase: 'take' }), TEMPO.think);
      return () => window.clearTimeout(t);
    }
    if (aiPhase === 'take') {
      const t = window.setTimeout(itsMove, reducedMotion() ? 1200 : TEMPO.take);
      return () => window.clearTimeout(t);
    }
  }, [aiPhase]);
  /** A tap on the AI's table moves it on a step. */
  const nextAiPhase = () => (aiPhase === 'take' ? itsMove() : setAiTurn((a) => a && { ...a, phase: 'take' }));
  /** Its card goes to its row the way yours goes to your five, and the table is yours again. */
  function itsMove() {
    // (the last one goes straight into the tale of the tape)
    if (aiTurn && !complete) flyTo(document.querySelector('.d5 .hand .card.ai-took'), document.querySelectorAll('.d5 .opp > li')[STARTER_SLOTS.indexOf(aiTurn.slot)]);
    setAiTurn(null);
  }

  /** The picks made before `slot` in the day's order. */
  const picksBefore = (slot: Position): Lineup => {
    const before: Lineup = {};
    for (const s of order.slice(0, order.indexOf(slot))) if (lineup[s]) before[s] = lineup[s];
    return before;
  };
  /** A position's deal: fixed by the picks before it. The daily deals five, one of them a
   * face-down Joker in his rounds. */
  const dealOf = (slot: Position): PlayerSpan[] => {
    if (!daily) return dealFor(pool, slot, picksBefore(slot), shotsCap);
    const j = jokerAt(slot);
    const hand = dealFor(pool, slot, picksBefore(slot), shotsCap, j ? DAILY_HAND_SIZE - 1 : DAILY_HAND_SIZE);
    if (!j) return hand;
    const withJoker = [...hand];
    withJoker.splice(Math.min(j.place, withJoker.length), 0, j.card);
    return withJoker;
  };

  const filledCount = STARTER_SLOTS.filter((s) => lineup[s]).length;
  const complete = filledCount === 5;
  const shotsUsed = lineupShots(lineup);
  const overCap = shotsUsed > shotsCap;

  // A pick is final; a player who would leave the open positions unfillable under the cap (at their
  // cheapest player in the whole game — later deals top up to fit) can't be taken.
  const cheapestLeft = (except: Position) => STARTER_SLOTS.filter((s) => s !== except && !lineup[s]).reduce((sum, s) => sum + slotFloor(s), 0);
  const overBy = (slot: Position, span: PlayerSpan) => shotsUsed + span.fga + cheapestLeft(slot) - shotsCap;

  function pick(slot: Position, span: PlayerSpan) {
    if (taking || lineup[slot] || overBy(slot, span) > 1e-9) return;
    setChosen(null);
    deckSfx.pick();
    buzz();
    if (reducedMotion()) {
      commitPick(slot, span);
      return;
    }
    setTaking({ slot, id: span.id });
    window.setTimeout(() => {
      // he leaves for your five, and the table goes on underneath
      flyTo(document.querySelector('.d5 .hand .card.you-took'), document.querySelectorAll('#d5-five .slots > *')[STARTER_SLOTS.indexOf(slot)]);
      setTaking(null);
      commitPick(slot, span);
    }, TEMPO.pick);
  }

  /** The first tap on a card: pick him out, with the preview of what's left after him. */
  function choose(id: string) {
    if (taking) return;
    deckSfx.flip();
    buzz(8);
    setChosen(id);
  }

  function commitPick(slot: Position, span: PlayerSpan) {
    setLineup((prev) => ({ ...prev, [slot]: span }));
    setLanded(span.id);
    const n = order.indexOf(slot) + 1;
    setLog((prev) => [...prev, { n, who: 'You', span }]);
    if (!daily) aiTakes(slot, n);
    const j = jokerAt(slot);
    setJokerReveal(j ? { joker: j, took: span.id === j.card.id } : null);
    const nextEmpty = order.find((s) => s !== slot && !lineup[s]);
    setFreshSlot(nextEmpty ?? null);
    setActiveSlot(nextEmpty ?? null);
  }

  /** What the Machine takes at `slot`, out of the cards that didn't come to you (`engine/drawFiveRival.ts`). */
  function aiTakes(slot: Position, n: number) {
    const ai = aiLineup, pick = rivalPick({ pool, cap: shotsCap, slot, yours: new Set(dealOf(slot).map((c) => c.id)), five: ai, level, likes: fresh1 ? (p) => !!headshotUrl(p.playerName) : undefined });
    if (!pick) return;
    const { card: choice, hand } = pick;
    setAiLineup({ ...ai, [slot]: choice });
    setAiTurn({ slot, hand: hand.slice(0, DEAL_SIZE).some((c) => c.id === choice.id) ? hand.slice(0, DEAL_SIZE) : [choice, ...hand.filter((c) => c.id !== choice.id).slice(0, DEAL_SIZE - 1)], took: choice.id, phase: reducedMotion() ? 'take' : 'deal' });
    setLog((prev) => [...prev, { n, who: 'AI', span: choice }]);
  }

  function submit() {
    if (!complete || overCap) return;
    try {
      localStorage.setItem(PLAYED_KEY, '1');
    } catch {
      /* private window: the help just stays open */
    }
    // the Machine's last pick is made already, whoever doesn't want to watch it goes on
    setAiTurn(null);
    landAll();
    const next = worked().result(), game = worked().game();
    setResult(next);
    setDuel(game);
    setMatch(null);
    setStage(game ? 'game' : 'result');
    if (testDay || board.again) return;
    draftId.current = daily ? dayId : newDraftId('drawfive');
    record(next.score.composite, false, !game);
    if (daily) setStreak(recordDailyResult(daily, lineup, next.grade, next.score.composite, { best: next.targets.optimal, jokers: jokers.map((j) => ({ name: j.span.playerName, legend: j.legend, slot: j.slot })) }));
    if (daily) postDailies();
  }
  /** The draft for your career: with the game still to play it counts as one you did not win. */
  const record = (overall: number, won: boolean, alone = false, t?: State) => {
    const five = Object.values(lineup).filter((x): x is PlayerSpan => !!x), id = draftId.current || dayId;
    collect(id, five, { won }, t && [{ lines: t.lines[0], by: t.score[0] - t.score[1] }]);
    recordDraft({ id, mode: 'drawfive', daily: !!daily, place: won || alone ? 1 : 2, field: 2, overall, won }, five.map((x) => x.id));
  };
  function played(t: State) {
    setMatch(t.live);
    if (testDay || board.again || !result) return;
    record(result.score.composite, t.score[0] > t.score[1], false, t);
    if (daily && meta) (recordDailyGame(daily, { you: t.score[0], them: t.score[1], opponent: meta.opponent.short }), postDailies());
  }

  function resetPicks() {
    setLineup({});
    setAiLineup({});
    setAiTurn(null);
    setJokerReveal(null);
    setLog([]);
    setLanded(null);
    setOpened(null);
    setChosen(null);
    setMatch(null);
    setDuel(null);
    setStage('draft');
    setActiveSlot(order[0]);
    setFreshSlot(order[0]);
    setResult(null);
  }

  /** Testing only (`DAILY_REPLAY_FOR_TESTING`): play today's daily board again from the start. */
  function replayDaily() {
    if (!daily) return;
    setStreak(clearDailyResult(daily));
    if (duel) forgetOne(duel.seed);
    resetPicks();
  }

  /** The cards you have just lost with, by a basket or two: it is for you, so it counts for nothing. */
  function sameCards() {
    setBoard((b) => ({ ...b, again: (b.again ?? 0) + 1 }));
    resetPicks();
  }

  function newBoard() {
    setBoard((b) => ({ seed: randomSeed(b.n + 1), n: b.n + 1 }));
    resetPicks();
  }

  const links = { onMenu: onBack, onHowTo: () => setDialog('howto'), onSettings: () => setDialog('settings') };
  // Inside `.nt`, where the dialog's styles live; outside it the window lay unseen under the page.
  const dialogs = dialog && (
    <div className="nt dlg-host">
      {dialog === 'howto' && <NightHowTo lead={daily ? 'Daily Draw Five, one board for everyone, one try.' : 'Draw Five, five cards a position, one cap, against the Machine.'} rules={howToRules(Boolean(daily))} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <NightSettings onClose={() => setDialog(null)} />}
    </div>
  );

  const title = daily ? 'Daily Draw Five' : 'Draw Five';
  const oppShort = meta?.opponent.short ?? 'Machine';

  /* ------------------------------ the game ------------------------------ */
  if (stage === 'game' && duel && result) {
    const opp = meta?.opponent, team = opp ? opp.short : 'Machine', toResult = () => setStage('result');
    return match && replay ? (
      <WatchGame game={match} seed={duel.seed} sides={{ names: ['You', team], codes: ['YOU', duel.teams[1].code], you: 0 }} onBack={toResult} done={<Btn onClick={toResult}>Back to the result</Btn>} />
    ) : (
      <OneMatch asks={questions} match={duel} rival={rivalNamed(team, duel.teams[1].code)} head={opp ? `Game of the day, ${opp.name}` : 'Your five against his'} back="See the result" onBack={toResult} onOver={played} />
    );
  }

  /* ------------------------------ the result ------------------------------ */
  if (stage === 'result' && result) {
    return (
      <>
        <BestFiveResult
          title={title}
          lineup={lineup}
          pool={pool}
          result={result}
          shotsCap={shotsCap}
          onNewBoard={newBoard}
          onSameCards={daily ? undefined : sameCards}
          careerId={testDay || board.again ? undefined : draftId.current || dayId}
          onReplayDaily={daily && DAILY_REPLAY_FOR_TESTING ? replayDaily : undefined}
          onWatch={duel ? () => (setReplay(!!match), setStage('game')) : undefined}
          daily={daily}
          streak={streak}
          onNextStep={onNextStep}
          seed={board.seed}
          challenge={challenge && challenge.seed === board.seed && !board.again ? challenge : undefined}
          jokers={jokers}
          opponent={meta?.opponent}
          aiFive={!daily && STARTER_SLOTS.every((s) => aiLineup[s]) ? aiLineup : undefined}
          match={match}
          links={links}
          first={fresh1}
          again={!!board.again}
        />
        {dialogs}
      </>
    );
  }

  /* ------------------------------ the entry ------------------------------ */
  if (stage === 'intro') {
    const start = (skip: boolean) => {
      if (skip)
        try {
          localStorage.setItem(INTRO_KEY, 'skip');
        } catch {
          /* private window */
        }
      setStage('draft');
    };
    return (
      <>
        <NightGame
          className="d5"
          aside={
            <>
              <Mast title={title} daily={Boolean(daily)} sub={daily ? `${dayLabel(daily)}, one board for everyone` : `Against the Machine (${rank})`} />
              <Actions links={links} />
            </>
          }
        >
          <DrawFiveIntro
            cap={shotsCap}
            cards={daily ? DAILY_HAND_SIZE : DEAL_SIZE}
            first={order[0]}
            jokers={jokers.length > 0}
            opponent={meta ? { short: meta.opponent.short, lineup: legends } : undefined}
            board={STARTER_SLOTS.flatMap((s) => pool.bySlot[s])}
            onStart={start}
          />
        </NightGame>
        {dialogs}
      </>
    );
  }

  /* ------------------------------ the draft ------------------------------ */
  const pickNo = Math.min(5, filledCount + 1);
  const left = shotsCap - shotsUsed;
  const spotsLeft = 5 - filledCount;
  /** What a player can cost on average and still leave the rest of the five room. */
  const avg = spotsLeft > 0 ? left / spotsLeft : 0;
  const openSlots = order.filter((s) => !lineup[s]);
  const hand = activeSlot ? dealOf(activeSlot) : [];
  const handBlocked = activeSlot ? hand.filter((c) => !(jokerAt(activeSlot)?.card.id === c.id) && overBy(activeSlot, c) > 1e-9) : [];
  const hint = activeSlot && !aiTurn ? dealHint(pool, activeSlot, picksBefore(activeSlot), shotsCap) : null;
  const jokerHere = activeSlot ? jokerAt(activeSlot) : undefined;
  const nextLabels = new Map<Position, string>();
  openSlots.filter((s) => s !== activeSlot).forEach((s, i) => nextLabels.set(s, NTH[i] ?? ''));
  const submitLabel = complete ? 'Submit lineup' : `Submit lineup, ${spotsLeft} to go`;
  const submitBtn = (cls?: string) => (
    <Btn className={cls} disabled={!complete || overCap} onClick={submit}>
      {submitLabel}
    </Btn>
  );
  // The AI's card stays its secret until it turns its pick over (no spoiler in the row or the log).
  const aiHidden = aiTurn && aiTurn.phase !== 'take' ? aiTurn.took : null;
  const aiShown: Lineup = { ...aiLineup };
  if (aiHidden && aiTurn) delete aiShown[aiTurn.slot];
  const logShown = aiHidden ? log.filter((l) => !(l.who === 'AI' && l.span.id === aiHidden)) : log;
  const aiUsed = lineupShots(aiShown);
  // its card is on the table until it goes to the row
  const aiRow: Lineup = { ...aiLineup };
  if (aiTurn) delete aiRow[aiTurn.slot];

  const aside = (
    <>
      <Mast title={title} daily={Boolean(daily)} sub={daily ? `${dayLabel(daily)}, ${filledCount === 0 ? 'one board for everyone' : complete ? 'five set' : `pick ${pickNo} of 5`}` : `${complete ? 'Five set' : `Pick ${pickNo} of 5`}, against the Machine (${rank})`} />
      {daily ? (
        <Tally you={fmtCaps(shotsUsed)} mid={fmtCaps(shotsCap)} ai={<OppName short={oppShort} />} aiK="Tonight" name />
      ) : (
        <Tally you={shotsUsed.toFixed(1)} mid={fmtCaps(shotsCap)} ai={aiUsed.toFixed(1)} aiK="Machine" />
      )}
      <CapBar used={shotsUsed} cap={shotsCap} />
      <Actions links={links} />
      <SubNote>
        {filledCount === 0 ? (
          <>
            <b className="g">{fmtCaps(shotsCap)} caps</b> for five spots, <b>{fmtCaps(avg)}</b> a player
          </>
        ) : complete ? (
          <>
            <b>{fmtCaps(left)} caps</b> under the cap
          </>
        ) : (
          <>
            <b>{fmtCaps(left)} caps</b> left for {spotsLeft === 1 ? openSlots[0] : spotsLeft <= 2 ? openSlots.join(' and ') : `${WORD[spotsLeft]} spots`}
            {spotsLeft > 1 && (
              <>
                , <b>{fmtCaps(avg)}</b> a player
              </>
            )}
          </>
        )}
      </SubNote>
      {daily && meta ? (
        <section>
          <H3>Today</H3>
          <Kv k="Tonight" v={oppShort} />
          {streak && <Kv k="Streak" v={`${streak.current} ${streak.current === 1 ? 'day' : 'days'}`} gold />}
          <Kv k="Order">
            <span className="order">
              {order.map((s, i) => (
                <span key={s}>
                  {i > 0 && ' → '}
                  {s === activeSlot ? <u>{s}</u> : s}
                </span>
              ))}
            </span>
          </Kv>
          {filledCount === 0 ? (
            <>
              <Kv k="Cards a spot" v={DAILY_HAND_SIZE} />
              <Kv k="Jokers" v={`${JOKERS_MIN}–${JOKERS_MAX} face down`} />
              <Kv k="Tries" v="One" />
            </>
          ) : (
            <Kv k="Jokers left" v={`${jokers.filter((j) => !lineup[j.slot]).length} of ${jokers.length}`} />
          )}
          {onAnotherDay && (
            <Kv k={testDay ? 'Testing, not recorded' : 'Testing'}>
              <button type="button" className="lk-inline" onClick={onAnotherDay}>
                Another day
              </button>
            </Kv>
          )}
        </section>
      ) : logShown.length === 0 ? (
        <>
          <section>
            <H3>The draft so far</H3>
            <EmptyNote>No picks yet. You open your pack first, then the Machine picks from the cards you didn’t get.</EmptyNote>
          </section>
          {!veteran && <section>
            <H3>How it works</H3>
            <Kv k="Positions" v="PG C" />
            <Kv k="Cards a spot" v={DEAL_SIZE} />
            <Kv k="Picks" v="Final" />
            <Kv k="Then" v="Live game" />
          </section>}
        </>
      ) : null}
      {logShown.length > 0 && <DraftLog rows={logShown.slice(-6)} />}
    </>
  );

  // The card you picked out, and the preview of the five after him.
  const chosenCard = activeSlot && !aiTurn && !taking && chosen ? hand.find((c) => c.id === chosen) : undefined;
  const chosenJoker = Boolean(chosenCard && jokerHere?.card.id === chosenCard.id);
  const chosenCost = chosenCard ? (chosenJoker ? jokerHere!.price : chosenCard.fga) : 0;
  const chosenName = chosenCard ? (chosenJoker ? 'the Joker' : maskName(chosenCard.playerName)) : '';
  const afterLeft = left - chosenCost;
  const confirm =
    chosenCard && activeSlot ? (
      <>
        <p>
          After {chosenJoker ? 'the Joker' : chosenName.split(' ').slice(-1)[0]}:{' '}
          {spotsLeft > 1 ? (
            <>
              <b>{fmtCaps(afterLeft)}</b> for {WORD[spotsLeft - 1]}, <b>{fmtCaps(afterLeft / (spotsLeft - 1))}</b> each
            </>
          ) : (
            <>
              <b>{fmtCaps(afterLeft)}</b> caps to spare
            </>
          )}
        </p>
        <Btn onClick={() => pick(activeSlot, chosenCard)}>Draft {chosenName}</Btn>
      </>
    ) : null;
  // The AI's last pick stays named over your next deal, so it can't slip by.
  const lastAi = !daily && !aiTurn && !complete ? [...log].reverse().find((l) => l.who === 'AI') : undefined;
  // The stage under the prompt: the AI's turn, the face-down deal, or your hand.
  let promptEl: ReactNode;
  let table: ReactNode = null, go: ReactNode = null;
  if (aiTurn) {
    const took = aiTurn.hand.find((c) => c.id === aiTurn.took);
    const drew = WORD[aiTurn.hand.length] ?? String(aiTurn.hand.length);
    const aiLeft = shotsCap - aiUsed;
    promptEl = (
      <ClockBar ai stick foot="once" full={aiUsed / shotsCap} eb={`The Machine, pick ${order.indexOf(aiTurn.slot) + 1}`} title={SLOT_NAME[aiTurn.slot]} capsK="Caps left" caps={<Count key="ai" v={aiLeft} of={fmtCaps} />}>
        {aiTurn.phase === 'deal' ? (
          <>The Machine opens its pack.</>
        ) : aiTurn.phase === 'think' ? (
          <>
            {drew[0].toUpperCase() + drew.slice(1)} cards. <span className="ai-think">Thinking</span>
          </>
        ) : (
          <>
            It takes <b className="w">{took ? maskName(took.playerName) : ''}</b>.
          </>
        )}
      </ClockBar>
    );
    table = (
      <DeckHand
        key={`ai-${pool.key}-${aiTurn.slot}`}
        slot={aiTurn.slot}
        cards={aiTurn.hand}
        fresh={aiTurn.phase === 'deal'}
        auto={aiTurn.phase}
        onSkip={nextAiPhase}
        tip={
          aiTurn.phase === 'deal' ? (
            'The Machine’s pack'
          ) : aiTurn.phase === 'think' ? (
            <span className="ai-think">Thinking</span>
          ) : (
            <>
              It takes <b>{took ? maskName(took.playerName) : ''}</b>
            </>
          )
        }
        pack={{ name: SLOT_NAME[aiTurn.slot], lines: [`${aiTurn.hand.length} cards`], look: 'machine', pos: aiTurn.slot }}
        joker={false}
        daily={false}
        onDone={() => setAiTurn((a) => a && { ...a, phase: 'think' })}
        renderCard={(c) => <PrimeCard span={c} cls={aiTurn.phase === 'take' ? (c.id === aiTurn.took ? 'sel ai-took' : 'dim') : undefined} took={aiTurn.phase === 'take' && c.id === aiTurn.took ? 'Machine takes' : undefined} />}
      />
    );
  } else if (activeSlot) {
    const n = order.indexOf(activeSlot) + 1;
    // the caps sit in the bar; the line under it says only what the numbers can't
    const cards = WORD[hand.length][0].toUpperCase() + WORD[hand.length].slice(1);
    const blockedLine = handBlocked.length > 0 && freshSlot !== activeSlot ? `${handBlocked.map((c) => maskName(c.playerName).split(' ').slice(-1)[0]).join(' and ')} won’t fit.` : null;
    const hintLine = hint && freshSlot !== activeSlot ? DEAL_HINT[hint.need](hint.have) : null;
    const lines = [
      filledCount > 0 ? null : fresh1 ? (
        <>
          <b>PRIME</b> is how good he was at his best. His price is at the bottom, and you have {Number(fmtCaps(shotsCap))} caps for all five.
        </>
      ) : daily ? (
        `Today starts at ${activeSlot}. One try.`
      ) : freshSlot === activeSlot ? (
        `${cards} of them in the pack, one for you.`
      ) : null,
      jokerHere && filledCount > 0 ? (
        <>
          {cards} cards. One of them is a <b>Joker</b>.
        </>
      ) : null,
      // what the Machine has just taken, on your next pack and beside its cards, so it can't slip by; a line of its own over the clock moved
      // the whole table down and up again every round
      lastAi ? (
        <>
          The Machine took <b className="w">{maskName(lastAi.span.playerName)}</b>, {fmtCaps(lastAi.span.fga)} caps.
        </>
      ) : null,
      blockedLine,
      hintLine,
    ].filter((l) => l != null);
    const words = lines.length > 0 ? lines.map((l, i) => (
      <span key={i}>
        {i > 0 && ' '}
        {l}
      </span>
    )) : null;
    const him = taking ? hand.find((c) => c.id === taking.id) : undefined, cost = him ? (jokerHere?.card.id === him.id ? jokerHere.price : him.fga) : 0, still = left - cost, more = spotsLeft - (him ? 1 : 0);
    // once the pack is open the line beside the cards says it, where there is one
    const said = freshSlot !== activeSlot || opened === activeSlot;
    promptEl = (
      <ClockBar
        stick
        foot={said ? 'once' : undefined}
        full={(shotsUsed + cost) / shotsCap}
        eb={`On the clock, pick ${n}`}
        title={SLOT_NAME[activeSlot]}
        capsK="Caps left"
        caps={
          <>
            <Count key="you" v={still} of={fmtCaps} />
            {more > 1 && <i>{fmtCaps(still / more)} each</i>}
          </>
        }
      >
        {words}
      </ClockBar>
    );
    table = (
      <DeckHand
        key={`${pool.key}-${activeSlot}`}
        slot={activeSlot}
        cards={hand}
        fresh={freshSlot === activeSlot}
        pack={{
          name: SLOT_NAME[activeSlot],
          lines: jokerHere ? [`${hand.length - 1} cards and a Joker`, '50% legend, 50% scrub'] : [`${hand.length} cards`],
          look: daily ? 'gold' : undefined,
          pos: activeSlot,
        }}
        onOpen={() => setOpened(activeSlot)}
        tip={words ?? (filledCount > 0 ? null : undefined)}
        ask={confirm}
        joker={Boolean(jokerHere)}
        jokerId={jokerHere?.card.id}
        daily={Boolean(daily)}
        onDone={() => setFreshSlot(null)}
        renderCard={(span) => {
          const over = overBy(activeSlot, span);
          const blocked = over > 1e-9;
          const j = jokerAt(activeSlot);
          const tap = () => (chosen === span.id ? pick(activeSlot, span) : choose(span.id));
          if (j?.card.id === span.id) return <PrimeJoker price={j.price} pos={activeSlot} blocked={blocked} chosen={chosen === span.id} onPick={tap} />;
          return (
            <PrimeCard
              span={span}
              cls={taking ? (taking.id === span.id ? 'you-took' : 'dim') : blocked ? 'dim over' : chosen === span.id ? 'chosen' : undefined}
              over={blocked ? `Over the cap by ${over.toFixed(1)}` : undefined}
              onClick={blocked ? undefined : tap}
              title={blocked ? `${maskName(span.playerName)} would leave no room under the cap` : `Draft ${maskName(span.playerName)}`}
            />
          );
        }}
      />
    );
  } else {
    promptEl = (
      <ClockBar stick full={shotsUsed / shotsCap} title="Your five is ready" capsK="Caps left" caps={fmtCaps(left)} />
    );
    const them = meta ? legends : aiLineup;
    table = them ? <TaleOfTheTape yours={lineup} theirs={them} theirLabel={meta ? meta.opponent.short : 'Machine'} /> : null;
    // where you have finished comparing, not back up in the corner of the bar (2026-12-30, the user: "nie wiem czy submit jest w dobrym miejscu")
    go = (
      <div className="vs-go">
        <p>Next, your five plays {meta ? `the ${meta.opponent.short}` : 'the Machine'} live.</p>
        {submitBtn()}
      </div>
    );
  }

  const newAi = aiTurn?.took ?? [...log].reverse().find((l) => l.who === 'AI')?.span.id;
  const jokerModal = jokerReveal?.took ? (
    <JokerModal
      joker={jokerReveal.joker}
      next={activeSlot}
      onNext={() => setJokerReveal(null)}
    />
  ) : null;

  return (
    <>
      <NightGame className="d5 sidemenu" aside={aside} overlay={jokerModal}>
        {/* a full five moves down into the tale of the tape, next to theirs */}
        {!complete || aiTurn ? (
          <>
            {daily && meta ? (
              <OppRow title={`Game of the day, ${meta.opponent.name}`} note={filledCount === 0 ? 'they play your five after the last pick' : 'after the last pick'} lineup={legends ?? {}} />
            ) : (
              <OppRow title={`The Machine, ${rank}`} note={`${fmtCaps(aiUsed)} of ${fmtCaps(shotsCap)} caps`} lineup={aiRow} nextPos={aiTurn ? aiTurn.slot : activeSlot} newId={aiTurn ? undefined : newAi} />
            )}
            <section id="d5-five">
              <H3 note={`${filledCount} of 5`}>Your five</H3>
              <div className="slots">
                {STARTER_SLOTS.map((s) => (
                  <Slot
                    key={s}
                    pos={s}
                    span={lineup[s]}
                    land={!!lineup[s] && lineup[s]!.id === landed}
                    state={s === activeSlot && !aiTurn ? 'active' : 'empty'}
                    small={s === activeSlot && !aiTurn ? 'your pick' : nextLabels.get(s)}
                  />
                ))}
              </div>
            </section>
          </>
        ) : null}
        {jokerReveal && !jokerReveal.took && !aiTurn && (
          <p className="reveal">
            The {jokerReveal.joker.slot} Joker was <b>{maskName(jokerReveal.joker.span.playerName)}</b> {jokerReveal.joker.span.spanLabel}, {jokerReveal.joker.legend ? 'a legend. He got away.' : 'a scrub. Good dodge.'}
          </p>
        )}
        <div id="d5-hand">{promptEl}</div>
        {table}
        {go}
        {confirm && <div className="d5-confirm" role="status">{confirm}</div>}
        {/* The phone's bottom bar (UI audit 2026-11-13): the hand, your five, and Submit under the thumb. */}
        <PhoneDock
          tabs={[
            { label: 'Cards', on: !complete, onClick: () => scrollToSection('d5-hand') },
            { label: `Your five ${filledCount}/5`, onClick: () => scrollToSection('d5-five') },
            chosenCard && activeSlot
              ? { label: `Draft ${chosenJoker ? 'Joker' : chosenName.split(' ').slice(-1)[0]}`, go: true, onClick: () => pick(activeSlot, chosenCard) }
              : { label: complete ? 'Submit' : `Submit, ${spotsLeft} to go`, go: complete && !overCap, onClick: submit },
          ]}
        />
      </NightGame>
      {dialogs}
    </>
  );
}

/** "'92 Bulls" set on two lines in the tally. */
function OppName({ short }: { short: string }) {
  const [a, ...b] = short.split(' ');
  return b.length ? (
    <>
      {a}{' '}
      <br />
      {b.join(' ')}
    </>
  ) : (
    <>{short}</>
  );
}

const howToRules = (daily: boolean) => asPairs(drawFiveRules(daily ? { jokersMin: JOKERS_MIN, jokersMax: JOKERS_MAX } : undefined));

/** The aside's log of the draft so far. */
function DraftLog({ rows }: { rows: { n: number; who: 'You' | 'AI'; span: PlayerSpan }[] }) {
  return (
    <section>
      <H3>The draft so far</H3>
      <table className="log">
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.n}-${r.who}`} className={`${r.who === 'AI' ? 'a' : 'y'}${i === rows.length - 1 ? ' latest' : ''}`}>
              <td className="n">{r.n}</td>
              <td className="w">{r.who === 'AI' ? 'Machine' : r.who}</td>
              <td className="p">
                {maskName(r.span.playerName)}, {r.span.primaryPosition}
              </td>
              <td className="c">{fmtCaps(r.span.fga)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** The rival's five across the top, small cards: the AI's picks so far with backs where nobody is yet, or the legends of the day. */
/**
 * A phone keeps one place on the page through all the packs (2026-12-30, the user: "płynność, tempo"). Every step had its own height, so
 * the page jumped 110 to 140 px four times a round. Now your five stay on top of the screen, or the clock where the hand doesn't fit
 * under them, and the page is always long enough for that. `key` null: not drafting.
 */
function useOnePlace(key: string | null, big: boolean) {
  useLayoutEffect(() => {
    const main = document.querySelector<HTMLElement>('.nt.d5 main');
    if (!main) return;
    const at = (sel: string) => (main.querySelector(sel)?.getBoundingClientRect().top ?? 0) + window.scrollY - 8;
    if (key == null || window.innerWidth > 600) return void (main.style.minHeight = '');
    const five = main.querySelector<HTMLElement>('#d5-five')?.offsetHeight ?? 0, dock = document.querySelector<HTMLElement>('.nt.d5 .ph-dock')?.offsetHeight ?? 56;
    // four cards with the clock over them and the dock under them; the daily's five are a row more
    const top = Math.round(at(five + (big ? 860 : 648) <= window.innerHeight ? '#d5-five' : '#d5-hand'));
    main.style.minHeight = `${Math.ceil(top + window.innerHeight - dock - 18 - (main.getBoundingClientRect().top + window.scrollY))}px`;
    const t = window.setTimeout(() => Math.abs(window.scrollY - top) > 12 && void window.scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' }), 60);
    return () => window.clearTimeout(t);
  }, [key, big]);
}

function OppRow({ title, note, lineup, nextPos, newId }: { title: string; note?: string; lineup: Lineup; nextPos?: Position | null; newId?: string }) {
  const filled = STARTER_SLOTS.filter((s) => lineup[s]).length;
  return (
    <section>
      <H3 note={note ?? `${filled} of 5`}>{title}</H3>
      <ul className="opp">
        {STARTER_SLOTS.map((s) => {
          const p = lineup[s];
          return (
            <li key={s} className={p ? (p.id === newId ? 'new' : undefined) : s === nextPos ? 'e next' : 'e'}>
              {p ? <PrimeMini span={p} pos={s} openable /> : <CardBack mark={s} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The Joker you took, turned over in the middle of the table (mockups `#jokerTook` / `#jokerScrub`). */
function JokerModal({ joker, next, onNext }: { joker: DailyJoker; next: Position | null; onNext: () => void }) {
  useEffect(() => {
    if (joker.legend) deckSfx.jackpot();
    else deckSfx.scrub();
    buzz(joker.legend ? [20, 40, 20, 40, 60] : 60);
  }, [joker]);
  const name = maskName(joker.span.playerName);
  return (
    <>
      <div className="jr-dim" aria-hidden />
      <div className={`jr${joker.legend ? '' : ' scrub'}`} role="dialog" aria-modal="true" aria-label={joker.legend ? 'Jackpot' : 'Ouch'}>
        <PrimeCard span={joker.span} cost={joker.price} />
        <h2>{joker.legend ? 'Jackpot' : 'Ouch'}</h2>
        <p>
          The {joker.slot} Joker was <b>{name}</b> {joker.span.spanLabel}, {joker.legend ? 'a legend' : 'a scrub'}, for <b>{fmtCaps(joker.price)} caps</b>.{' '}
          {joker.legend ? `He would cost ${fmtCaps(joker.span.fga)} face up.` : 'The other four will have to carry him.'}
        </p>
        <Btn onClick={onNext}>{next ? `Next pick, ${next}` : 'See your five'}</Btn>
      </div>
    </>
  );
}

/* ------------------------------ the result ------------------------------ */

const LEAD_BEST = [
  'The best five in this deal.',
  'You found the best five the deal had.',
  'No better five in these cards.',
];
const LEAD_CLOSE = [
  (gap: number) => `${gap} points behind the best five in the deal.`,
  (gap: number) => `Nearly the best five. ${gap} points short, about one player.`,
  (gap: number) => `A good five. The best one was ${gap} points better.`,
];
function filmRoomLead(explain: ResultExplanation, seed: string): string {
  const pick = <T,>(list: T[]) => list[[...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length];
  return explain.standing === 'best' ? pick(LEAD_BEST) : pick(LEAD_CLOSE)(explain.gapToBest);
}

function randomSeed(n: number): string {
  return `roulette-${n}-${Math.floor(Math.random() * 1e9)}`;
}

/** Top scorer of each side: "Durant 31 · Kemp 24". */
function topScorers(match: LiveGameResult): string {
  const last = match.moments[match.moments.length - 1];
  if (!last) return '';
  return ([0, 1] as const)
    .map((side) => {
      let best = 0;
      last.lines[side].forEach((l, k) => {
        if (l.pts > last.lines[side][best].pts) best = k;
      });
      return `${maskName(match.labels[side][best])} ${last.lines[side][best].pts}`;
    })
    .join(', ');
}

/** Your two best scorers, for your poster: "Brand 27 points, Barry 12." */
function yourScorers(match: LiveGameResult): string {
  const lines = match.moments[match.moments.length - 1]?.lines[0] ?? [];
  const [a, b] = lines.map((l, k) => ({ name: maskName(match.labels[0][k]), pts: l.pts })).sort((x, y) => y.pts - x.pts);
  return a ? `${a.name} ${a.pts} points${b ? `, ${b.name} ${b.pts}` : ''}.` : '';
}

function BestFiveResult({
  title,
  lineup,
  pool,
  result,
  shotsCap,
  onNewBoard,
  onSameCards,
  careerId,
  again: second,
  onReplayDaily,
  onWatch,
  daily,
  streak,
  onNextStep,
  seed,
  challenge,
  jokers,
  opponent,
  aiFive,
  match,
  links,
  first,
}: {
  title: string;
  /** His first five ever: what worked and one thing to change, no more. */
  first?: boolean;
  lineup: Lineup;
  pool: DailyPool;
  result: { score: LineupScore; targets: DailyTargets; grade: GolfGrade };
  shotsCap: number;
  onNewBoard: () => void;
  /** The same cards, after a close loss. */
  onSameCards?: () => void;
  /** This game in your career; none: it doesn't count. */
  careerId?: string;
  /** The same cards for the second time. */
  again?: boolean;
  onReplayDaily?: () => void;
  onWatch?: () => void;
  daily?: string;
  streak?: Streak | null;
  onNextStep?: () => void;
  seed: string;
  challenge?: ModeChallenge;
  jokers: DailyJoker[];
  opponent?: LegendFive;
  /** The AI's five (against the AI only), rated on the same scale as yours. */
  aiFive?: Lineup;
  match: LiveGameResult | null;
  links: { onMenu?: () => void; onHowTo: () => void; onSettings: () => void };
}) {
  const tomorrow = `the ${dailyMeta(dailySeed(tomorrowKey())).opponent.short}`;
  useEffect(() => (markStepDone('bestfive'), firstGameOver()), []);
  // 2026-12-29 (the first-game audit): one big button, to the All-Time Draft until you have played one, and after the daily
  const next = !!onNextStep && (!!daily || firstDraft()), saved = next ? readDraftSaveSummary() : null, nextWord = saved ? `Back to your ${saved.season ? 'season' : 'draft'}` : 'All-Time Draft';
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const { score, targets, grade } = result;
  const explain = useMemo(() => explainResult(lineup, pool, targets, shotsCap), [lineup, pool, targets, shotsCap]);
  const yourShots = useMemo(() => lineupShots(lineup), [lineup]);
  const opp = opponent?.short ?? 'Machine';
  const won = match ? match.final[0] > match.final[1] : null;
  const margin = match ? Math.abs(match.final[0] - match.final[1]) : 0;
  /** So close that the same cards are the first thing to offer; after somebody's first game they always are. */
  const close = onSameCards && won === false && (first || margin <= CLOSE) ? onSameCards : undefined;
  const hits = STARTER_SLOTS.filter((s) => lineup[s]?.id === targets.optimalFive[s].id);
  const scoreLine = match ? `${match.final[0]}\u2060–\u2060${match.final[1]}` : '';
  const aiScore = useMemo(() => (aiFive ? scoreLineup(aiFive).composite : null), [aiFive]);
  /** Against the AI, the verdict is the game and the two fives' ratings (playtest 2026-12-23:
   * "Playoff Lock" under a win over the AI read as nonsense). The daily keeps its grade. */
  const vsAiLine =
    match && aiScore != null && !daily
      ? first
        ? won
          ? 'That was the Rookie. On the next board the Pro sits across from you.'
          : 'You know these packs now. Take the same cards and pick again.'
        : score.composite >= aiScore
        ? won
          ? `Your five rated higher, ${score.composite} to ${aiScore}, and played like it.`
          : `Your five rated higher, ${score.composite} to ${aiScore}. The Machine had the night.`
        : won
          ? `The Machine’s five rated higher, ${aiScore} to ${score.composite}. You won anyway.`
          : `The Machine’s five rated higher, ${aiScore} to ${score.composite}, and it showed.`
      : null;
  const headline = match ? (won ? `You beat the ${opp} ${scoreLine}` : `The ${opp} beat you ${match.final[1]}\u2060–\u2060${match.final[0]}`) : 'Your five is in';

  /** The minimal daily line: date, grade, streak and the game, nothing about the five or the Joker. */
  async function copyDailyResult() {
    if (!daily) return;
    const lines = [
      `${title}, ${dayLabel(daily)}`,
      `${GRADE_LABEL[grade]}${streak && streak.current > 0 ? `, ${streak.current} days in a row` : ''}`,
      ...(match && opponent ? [won ? `Beat the ${opponent.short} ${match.final[0]}–${match.final[1]}` : `Lost to the ${opponent.short} ${match.final[0]}–${match.final[1]}`] : []),
      `${window.location.origin}${window.location.pathname}`,
    ];
    if (await copyLink(lines.join('\n'))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }
  async function challengeFriend() {
    if (await copyLink(modeChallengeLink('roulette', seed, score.composite))) {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    }
  }

  /** The pick to make again, if the better man lay among his four. */
  const again = explain.pickCosts.find((c) => c.cost > 0 && dealFor(pool, c.slot, Object.fromEntries(STARTER_SLOTS.slice(0, STARTER_SLOTS.indexOf(c.slot)).map((x) => [x, lineup[x]])) as Lineup, shotsCap).some((x) => x.id === targets.optimalFive[c.slot].id));
  const strongest = [...AXES].filter((a) => a.key !== 'spacing').sort((a, b) => score[b.key] - score[a.key])[0];
  const poster: PosterData = {
    mode: daily ? 'Daily Draw Five' : 'Draw Five',
    date: daily ? new Date(`${daily}T12:00:00`) : new Date(),
    won: match ? Boolean(won) : undefined,
    big: match ? { over: won ? 'Win' : 'Loss', value: `${match.final[0]}–${match.final[1]}` } : { over: 'Your five', value: String(score.composite), under: `best ${targets.optimal}` },
    eb: daily ? 'Game of the day' : 'Final',
    head: match ? `${won ? 'Beat' : 'Lost to'} the ${daily ? opp : 'Machine'}` : GRADE_LABEL[grade],
    // the daily keeps your five secret till tomorrow, so its scorers too
    line: match && !daily ? yourScorers(match) : GRADE_BLURB[grade],
    five: STARTER_SLOTS.flatMap((s) => (lineup[s] ? [{ span: lineup[s]!, num: Math.round(lineup[s]!.fga * 10) / 10 }] : [])),
    unit: 'caps',
    hidden: Boolean(daily),
    prof: AXES.map(({ key, label }) => ({ label, value: Math.round(score[key]) })),
    strip: [
      ['Your five', score.composite],
      aiScore != null ? ['Machine five', aiScore] : ['Matches the best', `${hits.length} of 5`],
      ['Best', targets.optimal],
      daily ? ['Streak', `🔥 ${streak?.current ?? 1}`] : ['Caps', `${fmtCaps(yourShots)}`],
    ],
    foot: daily ? 'One board for everyone today. My five stays hidden till tomorrow.' : `Beat my ${score.composite} with the same cards.`,
  };

  const filmLines: { glyph: '+' | '−' | '!'; body: ReactNode }[] = [];
  // What worked comes first (2026-12-29, the user on the first game: "do dopracowania"; a beginner's opened with "The best five was 20 points
  // better"). How far off it was stands at the top, next to his own number.
  const said = (l: string[]) => (l.length > 1 ? <><b>{l.slice(0, -1).join(', ')}</b> and <b>{l[l.length - 1]}</b> are</> : <><b>{l[0]}</b> is</>);
  const led = match ? match.moments[match.moments.length - 1]?.lines[0].map((l, k) => ({ name: maskName(match.labels[0][k]), pts: l.pts })).sort((x, y) => y.pts - x.pts)[0] : undefined;
  const near = [...AXES].sort((a, b) => score[b.key] - explain.bestAxes[b.key] - (score[a.key] - explain.bestAxes[a.key]))[0], over = Math.round(score[near.key]) - explain.bestAxes[near.key];
  const both = !!first && !!led && hits.length === 1 && maskName(lineup[hits[0]]!.playerName).endsWith(led.name);
  if (first && led) filmLines.push({ glyph: '+', body: <><b>{led.name}</b> led your five with {led.pts} points{both && ', and he is in the best five of this deal too'}.</> });
  if (explain.standing !== 'best' && !both)
    filmLines.push({
      glyph: '+',
      body: hits.length ? (
        <>{said(hits.map((x) => maskName(lineup[x]!.playerName)))} in the best five of this deal too.</>
      ) : over >= 0 ? (
        <>Your <b>{near.label.toLowerCase()} ({Math.round(score[near.key])})</b> is {over ? `better than the best five’s (${explain.bestAxes[near.key]})` : 'as good as the best five’s'}.</>
      ) : (
        <>Your best number is <b>{strongest.label.toLowerCase()} ({Math.round(score[strongest.key])})</b>.</>
      ),
    });
  if (explain.standing === 'best' || (explain.standing === 'close' && !first)) filmLines.push({ glyph: '+', body: filmRoomLead(explain, seed) });
  if (explain.standing === 'best') {
    filmLines.push({
      glyph: '+',
      body: (
        <>
          It wins on <b>{strongest.label.toLowerCase()} ({Math.round(score[strongest.key])})</b>, and every one of the five is the right card at his spot.
        </>
      ),
    });
    filmLines.push({ glyph: '!', body: <>{explain.lowest.label} ({explain.lowest.value}) is the lowest number, but that’s the deal: no five on this board gets it higher without losing more elsewhere.</> });
  } else if (first && again) {
    filmLines.push({ glyph: '!', body: <><b>{maskName(again.best)}</b> was in your four at {SLOT_NAME[again.slot].toLowerCase()} too. With him instead of {maskName(again.yours)} the five is about {again.cost} points better.</> });
  } else {
    if (isChalkBoard(targets))
      filmLines.push({ glyph: '!', body: <>Chalk board: the fan-vote five ({targets.par}) {targets.optimal - targets.par <= 0 ? `already is the best five on the board (${targets.optimal})` : `was within ${targets.optimal - targets.par} of the best five (${targets.optimal})`}. Not much room to out-coach it.</> });
    else if (explain.tookLazyPick) filmLines.push({ glyph: '!', body: <>You started the five biggest names: that’s the fan-vote five ({targets.par}). The deal hid a better-fitting lineup among the role players.</> });
    const c = explain.pickCosts[0];
    if (c)
      filmLines.push({
        glyph: '−',
        body: (
          <>
            {explain.standing === 'close' ? 'The difference: ' : 'Costliest pick: '}
            <b>{maskName(c.yours)}</b> at {c.slot}. <b>{maskName(c.best)}</b> there is worth about <b>{c.cost} points</b>
            {c.axisDelta < 0 && <>, most of it on {c.axis}</>}.
          </>
        ),
      });
    filmLines.push({
      glyph: '!',
      body: explain.weakestIsBoardLimit ? (
        <>
          The best five is a little better in everything. Your lowest number is <b>{explain.lowest.label.toLowerCase()} ({explain.lowest.value})</b>.
        </>
      ) : (
        <>
          You lost the most on <b>{explain.weakest.label.toLowerCase()} ({explain.weakest.value})</b>: the best five has {explain.bestAxes[explain.weakest.axis]}. {explain.weakest.reason}
        </>
      ),
    });
    if (explain.standing === 'off' && score.weakLink && explain.weakest.axis !== 'defense')
      filmLines.push({ glyph: '!', body: <>On defense, <b>{maskName(score.weakLink)}</b> is the weak link.</> });
  }

  const youWin = won === null ? null : won;
  const aside = (
    <>
      <Mast title={title} daily={Boolean(daily)} sub={daily ? `${dayLabel(daily)}, final` : `Final, against the Machine (${RIVAL[first ? 'rookie' : 'pro'].name})`} />
      {match ? (
        <Tally you={match.final[0]} mid="Final" ai={match.final[1]} midK={match.quarters[0].length > 4 ? 'OT 0:00' : 'Q4 0:00'} aiK={daily ? opp : 'Machine'} plain />
      ) : (
        <Tally you={score.composite} mid={targets.par} ai={targets.optimal} youK="Your five" midK="Big names" aiK="Best" plain />
      )}
      {youWin !== null && (
        <SubNote>
          <b>{youWin ? 'You win' : 'You lose'}</b> by {margin}
        </SubNote>
      )}
      {daily && streak && (
        <section>
          <H3 note={`${streak.current} ${streak.current === 1 ? 'day' : 'days'}`}>Streak</H3>
          <StreakTrack best={streak.best} current={streak.current} />
        </section>
      )}
      {daily ? (
        <Tomorrow daily="Game of the day" brings={tomorrow} />
      ) : (
        <section>
          <H3>Your number</H3>
          <Kv k="Your five" v={score.composite} />
          {aiScore != null && <Kv k="The Machine’s five" v={aiScore} />}
          <Kv k="Caps used" v={`${fmtCaps(yourShots)} / ${fmtCaps(shotsCap)}`} />
          <Kv k="Matches the best" v={`${hits.length} of 5`} />
          {challenge?.vs != null && <Kv k={`Friend’s five, ${challengeVerdict(score.composite, challenge.vs) === 'won' ? 'you win' : challengeVerdict(score.composite, challenge.vs) === 'lost' ? 'they win' : 'tied'}`} v={challenge.vs} />}
        </section>
      )}
      <Actions links={{ ...links, menuPhoneOnly: true }}>
        {close && <Btn onClick={close}>Same cards again</Btn>}
        {next && <Btn kind={close ? 'line' : undefined} onClick={onNextStep}>{nextWord}</Btn>}
        {daily ? (
          <div className="btn2">
            <Btn kind="line" onClick={copyDailyResult}>
              {copied ? '✓ Copied' : 'Copy result'}
            </Btn>
            <Btn kind="line" onClick={() => setShareOpen(true)}>
              Share
            </Btn>
          </div>
        ) : (
          <>
            <Btn kind={next || close ? 'line' : undefined} onClick={onNewBoard}>
              New board
            </Btn>
            <div className="btn2">
              <Btn kind="line" onClick={() => setShareOpen(true)}>
                Share
              </Btn>
              <Btn kind="line" onClick={challengeFriend}>
                {linkCopied ? '✓ Copied' : 'Challenge'}
              </Btn>
            </div>
          </>
        )}
        {onWatch && (
          <Btn kind="line" onClick={onWatch}>
            {match ? 'Watch the game again' : 'Play the game'}
          </Btn>
        )}
        {onReplayDaily && (
          <Btn kind="line" onClick={onReplayDaily}>
            Play today again (testing)
          </Btn>
        )}
        {links.onMenu && (
          <Btn kind="line" onClick={links.onMenu}>
            Main menu
          </Btn>
        )}
      </Actions>
    </>
  );

  return (
    <NightGame className="d5 res" aside={aside} overlay={shareOpen ? <ShareNight d={poster} link={daily ? undefined : modeChallengeLink('roulette', seed, score.composite)} fileName={title} onClose={() => setShareOpen(false)} /> : undefined}>
      {/* 2026-10-22, playtest ("brak struktury"; mockup index.html #dailyResults2): one hero, the game
          and the verdict together; then your five against the best, the why, the profile; the Jokers last. */}
      <div className="hero2">
        <div>
          <span className="eb">{daily ? `Game of the day, ${dayLabel(daily)}` : 'Final'}</span>
          <h2>{headline}</h2>
          <p>
            {vsAiLine ? (
              <>
                <b>{won ? 'Win' : 'Loss'} by {margin}.</b> {vsAiLine}
              </>
            ) : (
              <>
                <b>{GRADE_LABEL[grade]}.</b> {GRADE_BLURB[grade]}
              </>
            )}
            {match && <> {topScorers(match)}.</>}
          </p>
        </div>
        <div className="hn">
          <div className="you">
            <span>Your five</span>
            <b><Count v={score.composite} from={0} ms={900} /></b>
          </div>
          {aiScore != null && (
            <div>
              <span>Machine five</span>
              <b><Count v={aiScore} from={0} ms={900} /></b>
            </div>
          )}
          <div>
            <span>Best</span>
            <b><Count v={targets.optimal} from={0} ms={900} /></b>
          </div>
        </div>
      </div>
      {careerId ? <LevelLine careerId={careerId} /> : second && <EmptyNote>The same cards for the second time don’t count for your level.</EmptyNote>}
      {careerId && <CollectionNews id={careerId} />}
      <section>
        <H3 note={`${hits.length} of 5 match the best`}>Starting five</H3>
        <div className="cmp">
          <span className="rl">You</span>
          {STARTER_SLOTS.map((s) => {
            const p = lineup[s];
            return p ? <PrimeMini key={s} pos={s} span={p} mark={hits.includes(s)} letters openable /> : <div key={s} />;
          })}
          <span className="rl">Best</span>
          {STARTER_SLOTS.map((s) => (
            <PrimeMini key={s} pos={s} span={targets.optimalFive[s]} mark={hits.includes(s)} letters openable />
          ))}
        </div>
      </section>
      <section className="film">
        <H3 note="+ worked, − cost you, ! worth knowing">Film room</H3>
        {filmLines.map((l, i) => (
          <p key={i}>
            <i className={l.glyph === '+' ? 'up' : l.glyph === '−' ? 'dn' : 'nt-q'}>{l.glyph}</i>
            <span>{l.body}</span>
          </p>
        ))}
      </section>
      <div className="small-prof">
      <section>
        <H3 note="green: as good as the best five, red: where you lost most">Team profile</H3>
        <table className="profile">
          <tbody>
            {AXES.map(({ key, label }) => {
              const v = Math.round(score[key]);
              const b = explain.bestAxes[key as keyof typeof explain.bestAxes];
              const weak = key === explain.weakest.axis && !explain.weakestIsBoardLimit;
              const good = !weak && v >= b;
              return (
                <tr key={key} className={weak ? 'weak' : good ? 'good' : undefined}>
                  <td className="l">{label}</td>
                  <td className="v">
                    {v}
                    {weak ? <span className="visually-hidden"> weak</span> : good ? <span className="visually-hidden"> strength</span> : null}
                  </td>
                  <td className="b">best {b}</td>
                  <td>
                    <div className="bar">
                      <i style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
                      <u style={{ left: `${Math.max(0, Math.min(100, b))}%` }} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      </div>
      {daily && jokers.length > 0 && <JokerRecap jokers={jokers} lineup={lineup} />}
      {daily && <Tomorrow phone daily="Game of the day" brings={tomorrow} />}
      <section className="phone-only">
        {/* after a loss the button under the thumb is the same cards; the way on is here */}
        {close && next && (
          <Btn kind="line" onClick={onNextStep}>
            {nextWord}
          </Btn>
        )}
        <div className="btn2">
          {daily ? (
            <Btn kind="line" onClick={copyDailyResult}>
              {copied ? '✓ Copied' : 'Copy result'}
            </Btn>
          ) : (
            (next || close || !match) && (
              <Btn kind="line" onClick={onNewBoard}>
                New board
              </Btn>
            )
          )}
          <Btn kind="line" onClick={() => setShareOpen(true)}>
            Share
          </Btn>
          {onWatch && match && (
            <Btn kind="line" onClick={onWatch}>
              Watch the game again
            </Btn>
          )}
        </div>
      </section>
      {/* a phone has one button under the thumb */}
      {onWatch && !match ? (
        <Btn className="phone-only" onClick={onWatch}>
          Play the game
        </Btn>
      ) : close ? (
        <Btn className="phone-only" onClick={close}>
          Same cards again
        </Btn>
      ) : next ? (
        <Btn className="phone-only" onClick={onNextStep}>
          {nextWord}
        </Btn>
      ) : (
        !daily && (
          <Btn className="phone-only" onClick={onNewBoard}>
            New board
          </Btn>
        )
      )}
    </NightGame>
  );
}

/** The day's Jokers turned over: only on your own result, never in the shared line. */
function JokerRecap({ jokers, lineup }: { jokers: DailyJoker[]; lineup: Lineup }) {
  return (
    <section className="recap">
      <H3 note={`${jokers.length} on the board`}>Today’s Jokers</H3>
      {jokers.map((j) => {
        const took = lineup[j.slot]?.id === j.card.id;
        const res = took ? (j.legend ? 'Jackpot' : 'Ouch') : j.legend ? 'Missed' : 'Dodged';
        return (
          <p key={j.slot}>
            <span className="jk">?</span>
            <span>
              {j.slot} Joker: <b>{maskName(j.span.playerName)}</b> {j.span.spanLabel}, {j.legend ? 'a legend' : 'a scrub'}.{' '}
              {took ? (j.legend ? 'You hit the jackpot.' : 'You drew the short straw.') : j.legend ? 'You left him on the table.' : 'You left him in the pack.'}
            </span>
            <span className={`res${res === 'Jackpot' || res === 'Dodged' ? ' g' : ''}`}>{res}</span>
          </p>
        );
      })}
    </section>
  );
}

/** Streak rewards, by the best streak (cosmetic, kept once earned). */
function StreakTrack({ best, current }: { best: number; current: number }) {
  const next = STREAK_TIERS.find((t) => best < t.days);
  const short: Record<number, string> = { 3: 'Flame', 7: 'Gold draw', 14: 'Gold frames', 30: 'Retro backs', 100: 'Hall of Fame' };
  return (
    <>
      <div className="streak">
        {STREAK_TIERS.map((t) => (
          <div key={t.days} className={best >= t.days ? 'got' : next === t ? 'next' : undefined} title={t.reward}>
            <b>{t.days}</b>
            <span>{short[t.days] ?? t.reward}</span>
          </div>
        ))}
      </div>
      {next && (
        <EmptyNote style={{ marginTop: 8 }}>
          {next.days - current === 1 ? 'One more day' : `${next.days - current} more days`}: the {next.reward.toLowerCase()}.
        </EmptyNote>
      )}
    </>
  );
}
