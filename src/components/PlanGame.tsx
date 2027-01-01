import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { reducedMotion } from '../settings';
import { wakeAudio } from '../audio/context';
import type { Lineup } from '../engine/bestFive';
import { dealMatch } from '../engine/planDeal';
import { drawsUp, elapsed, fiveNow, linesOf, menOf, nextAlone, NIGHTS, outsLeft, samePlan, secondsOf, seenOf, stateOf, tripsIn, usualOf, type Clock, type Match, type Move, type Plan, type Side, type State, type Usual } from '../engine/planGame';
import { benchFacts, timeoutVoice, type SeriesLine, type SeriesSide } from '../engine/deskSeries';
import '../night/plan.css';
import { useBack } from '../night/back';
import { buzz, cx, H3 } from '../night/ui';
import { attackSeen, attacksHow, capital, changes, defendsHow, defenseSeen, everybody, hurtsLine, inTrouble, legsOf, marksOf, nameOf, planLog, tempoSeen, theirFive, theirMen, timeOf, whenOf, type Men, type Spell } from './planWords';
import { spentOf } from './planAhead';
import { keyOf, whyAt, type Asked, type Why } from './keyMoments';
import { askStop, askWhy, didOf, firstPlan } from './planAsk';
import PlanAsk, { Links, StopAsk, WhatItDid } from './PlanAsk';
import PlanBoard, { Pairs } from './PlanBoard';
import { betsOf } from './planBet';
import { HowItGoes } from './BetCard';
import { flare, GOLD, useGround } from '../night/groundMood';
import { Bug, Face, Men5, rivalOf, seamOf, Tabs, usIn, type Draft, type Rival } from './PlanPieces';
import Play, { loadView, saveView, type View } from './PlanPlay';
import PlanReport from './PlanReport';
import type { Scout } from './planScout';
import { shotsOf } from './planShots';
import PlanStats, { BoxTable, Lead } from './PlanStats';
import { Voice } from './SeriesDesk';
import { showAllPlans } from './firstGame';
import { useWide } from './useWide';

/**
 * The match with a plan (2026-12-26, the user: a scouting report, one focus on each end, and a game that runs by itself until somebody
 * takes a time-out). Two choices before the tip; after that every tap is a time-out you wanted.
 */
const fresh = () => dealMatch(`plan-${Date.now().toString(36)}`);
/** What usually happens between these two teams, worked out a night at a time so that nothing on the screen waits for it. */
function useUsual(match: Match): Usual | null {
  const [u, setU] = useState<{ match: Match; v: Usual } | null>(null);
  useEffect(() => {
    let alive = true;
    const nights: Usual[] = [], next = () => {
      if (!alive) return;
      nights.push(usualOf(match, 1, nights.length));
      if (nights.length < NIGHTS) window.setTimeout(next, 16);
      else setU({ match, v: meanOf(nights) });
    };
    window.setTimeout(next, 60);
    return () => {
      alive = false;
    };
  }, [match]);
  // never the numbers of the teams before
  return u?.match === match ? u.v : null;
}
/** The same thing averaged, whatever is in it. */
const meanOf = <T,>(l: T[]): T => {
  const x = l[0];
  if (typeof x === 'number') return (l as number[]).reduce((v, y) => v + y, 0) / l.length as T;
  if (Array.isArray(x)) return x.map((_, i) => meanOf(l.map((y) => (y as unknown[])[i]))) as T;
  return Object.fromEntries(Object.keys(x as object).map((k) => [k, meanOf(l.map((y) => (y as Record<string, unknown>)[k]))])) as T;
};

/** A game that counts: where it is played, what is known of them, and who wants to hear about it. Without it the teams are drawn. */
export interface Counted {
  match: Match;
  rival: Rival;
  /** "Semifinals, game 3. Tied 1–1." */
  head: string;
  /** What the season says of them, once they have played enough of it. */
  scout?: Scout;
  /** What was already played of it: the page was closed in the middle. */
  moves?: Move[];
  onMoves: (l: Move[]) => void;
  onOver: (l: Move[], t: State) => void;
  onBack: () => void;
  /** "Back to the series". */
  back: string;
  /** After the game: how the series stands now, and whether the way back is open. */
  after: string;
  ready: boolean;
  /** By how much you have to win it. */
  needs?: number;
  /** So many questions in place of the report and the settings, and one in every time-out (`PlanAsk.tsx`). */
  asks?: number;
  /** It can be watched in its key moments (`keyMoments.ts`), and is until somebody wants the whole game: two questions before the tip, then it stops by itself. */
  moments?: boolean;
}
/** Shut after, and gone after. The styles know the same two (`pg-tip`). */
const TIP = { shut: 330, all: 1300 };
type Phase = 'before' | 'play' | 'stop' | 'sim' | 'end';
export default function PlanGame({ game }: { game?: Counted }) {
  const [match, setMatch] = useState<Match>(() => game?.match ?? fresh()), [moves, setMoves] = useState<Move[]>(game?.moves ?? []), [phase, setPhase] = useState<Phase>(() => (!moves.length ? 'before' : moves[moves.length - 1].kind === 'timeout' ? 'stop' : 'play'));
  const [view, setView0] = useState(loadView), setView = (v: View) => (saveView(v), setView0(v)), rival = useMemo(() => game?.rival ?? rivalOf(match.teams[1].code), [match, game?.rival]), men = useMemo(() => everybody(match), [match]), usual = useUsual(match), [held, setHeld] = useState<Clock>();
  const short = !!game?.moments && view.moments, asks = game?.asks ?? (short ? 2 : undefined);
  /** What was asked so far. After a reload only that you were asked: the time-outs you took. */
  const [asked, setAsked] = useState<Asked[]>(() => (moves.length ? stateOf(match, moves).stops.filter((s) => s.side === 0 && !s.auto).map((s) => ({ at: s.moment, key: 'own' })) : [])), [why, setWhy] = useState<Why>();
  const go = (p: Phase) => (setPhase(p), window.scrollTo(0, 0));
  const start = (m: Match) => {
    setMatch(m);
    setMoves([]);
    setAsked([]);
    setHeld(undefined);
    go('before');
  };
  const call = (l: Move[], p: Phase) => {
    setMoves(l);
    if (p === 'end') game?.onOver(l, stateOf(match, l));
    else game?.onMoves(l);
    go(p);
  };
  /** The two teams' colours close over the plan, and open on the floor. */
  const [tip, setTip] = useState<Move[] | null>(null);
  useEffect(() => {
    if (!tip) return;
    const l = [window.setTimeout(() => call(tip, 'play'), TIP.shut), window.setTimeout(() => setTip(null), TIP.all)];
    return () => l.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tip]);
  /** The report or the settings, from the question; its answers so far lie on the board. */
  const [full, setFull] = useState<{ step: 0 | 1; plan: Plan } | null>(null);
  // a running game first asks (`Play`), and one that just ended has to be counted; from the report back to the question
  useBack(game && (() => (phase === 'end' && !game.ready ? undefined : phase === 'before' && full ? setFull(null) : game.onBack())));
  const begin = (plan: Plan, close?: string[], sim?: boolean) => {
    wakeAudio();
    const l: Move[] = [{ kind: 'plan', plan, ...(close ? { close } : {}), ...(sim ? { alone: true } : {}) }];
    if (sim || reducedMotion()) call(l, sim ? 'sim' : 'play');
    else setTip(l);
  };
  const drawn = { again: () => start({ ...match, seed: `${match.seed.split('~')[0]}~${Date.now().toString(36)}` }), other: () => start(fresh()) };
  return (
    <div className="nt pg" style={{ '--c': rival.bg, '--k': rival.fg } as CSSProperties}>
      {phase === 'before' && game && asks && !full ? (
        <PlanAsk key={match.seed} match={match} n={asks} head={game.head} onStart={begin} onFull={(step, plan) => (setFull({ step, plan }), window.scrollTo(0, 0))} onBack={game.onBack} />
      ) : phase === 'before' ? (
        <PlanReport key={match.seed} match={match} rival={rival} usual={usual} head={game?.head} scout={game?.scout} first={full ?? undefined} onStart={begin} other={full ? { label: 'Back', go: () => (setFull(null), window.scrollTo(0, 0)) } : game ? { label: 'Back', go: game.onBack } : { label: 'Other teams', go: drawn.other }} />
      ) : phase === 'play' ? (
        <Play key={moves.length} wait={!!tip} match={match} start={moves} rival={rival} men={men} usual={usual} view={view} from={held} onView={setView} onMoves={game?.onMoves} onLeave={game?.onBack} asked={game?.moments ? asked : undefined} onStop={(l, at, w) => (setHeld(at), setWhy(w), setAsked([...asked, { at: stateOf(match, l).live!.moments.length, key: w ? keyOf(w) : 'own' }]), call(l, 'stop'))} onDone={(l) => call(l, 'end')} />
      ) : phase === 'sim' ? (
        <Simmed match={match} start={moves} rival={rival} men={men} onDone={(l) => call(l, 'end')} />
      ) : phase === 'stop' ? (
        <Stopped key={moves.length} match={match} clock={held} numbers={view.numbers} moves={moves} rival={rival} men={men} usual={usual} asks={asks} short={short} why={why} asked={asked} onCall={(m) => call([...moves, m], 'play')} />
      ) : (
        <End match={match} t={stateOf(match, moves)} rival={rival} men={men} usual={usual} game={game} asks={asks} drawn={drawn} />
      )}
      {tip && (
        <div className="pg-tip" aria-hidden onClick={() => phase === 'play' && setTip(null)}>
          <b>{usIn(rival).code}</b>
          <b className="him">{rival.code}</b>
          <i>Tip-off</i>
        </div>
      )}
    </div>
  );
}

/** Nobody has to watch: the game goes by, and nobody changes his plan. Your assistant looks after the legs. */
function Simmed({ match, start, rival, men, onDone }: { match: Match; start: Move[]; rival: Rival; men: Men; onDone: (l: Move[]) => void }) {
  const [moves, setMoves] = useState(start), t = stateOf(match, moves), [plan, his] = t.plans!;
  useGround({ seam: seamOf(rival, t.score) });
  useEffect(() => {
    const id = window.setTimeout(() => (t.phase === 'over' ? onDone(moves) : setMoves([...moves, nextAlone(match, t)])), t.phase === 'over' ? 700 : 90);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moves]);
  return (
    <main className="pg-sim" aria-live="off">
      <Bug score={t.score} when={t.phase === 'over' ? 'Final' : timeOf(t.clock)} rival={rival} />
      <p>
        You {defendsHow(plan, men)} and {attacksHow(plan, men)}.
      </p>
      <p>
        They {defendsHow(his, men)} and {attacksHow(his, men)}.
      </p>
    </main>
  );
}

/** After fewer minutes nobody can say whether a plan works. */
const TELLS = 4;
/** What was to be expected of a plan when it began. */
const expected = (m: Match, t: State, x: Spell) => betsOf(m, t.parts.find((p) => p.from >= x.from)!.fives, x.plan);

/* ------------------------------ a time-out ------------------------------ */
function Stopped({ match, moves, clock, numbers, rival, men, usual, asks, short, why, asked, onCall }: { asks?: number; /** The game stops by itself, and here is why. */ short: boolean; why?: Why; asked: Asked[]; match: Match; moves: Move[]; clock?: Clock; rival: Rival; men: Men; usual: Usual | null; numbers: boolean; onCall: (m: Move) => void }) {
  const t = stateOf(match, moves);
  useGround({ seam: seamOf(rival, t.score) });
  const was = t.plans![0], on = t.parts[t.parts.length - 1].fives, foes = theirFive(match, t), theirs = useMemo(() => fiveNow(match, t, 1), [match, t]), wide = useWide(), auto = useMemo(() => fiveNow(match, t, 0), [match, t]), [mine, setMine] = useState<Lineup>(auto);
  const [plan, setPlan] = useState<Draft>(was), [last, setLast] = useState<string>(), draw = drawsUp(t), seen = seenOf(t, t.live!.moments.length), his = t.plans![1];
  const hurts = usual && hurtsLine(match, t, usual), known = [seen.defense !== undefined && defenseSeen(his, men), seen.attack !== undefined && attackSeen(his, men), seen.attack !== undefined && his.tempo && tempoSeen(his)].filter(Boolean).join('. ').concat(seen.defense === undefined && seen.attack === undefined ? 'Too early to see their plan.' : '.');
  const [stats, setStats] = useState(false), own = !!t.stops[t.stops.length - 1].auto || t.stops[t.stops.length - 1].side === 0, lead = t.score[0] - t.score[1], trouble = inTrouble(t, menOf(mine)), sub = changes(on[0], mine), moved = !samePlan(plan as Plan, was) || !!last || menOf(mine).some((p, i) => p !== menOf(auto)[i]);
  const all = t.live!.moments.length, spell = useMemo(() => planLog(t, 0).pop()!, [t]), so = useMemo(() => (usual && all > spell.from ? spentOf(t, usual, spell.from, all) : null), [t, usual, all, spell]), marks = useMemo(() => (usual && stats ? marksOf(match, t, spell, usual, all) : undefined), [match, t, spell, usual, all, stats]);
  // one of the experts, who is not always right
  const said = useMemo(() => {
    const now = linesOf(t.live), men = [0, 1].map((s) => t.live!.players[s]), sides = match.teams.map((x, s) => ({ name: s ? 'they' : 'you', five: menOf(x.five), men: men[s], usual: Object.fromEntries(men[s].map((p) => [p.id, p.box.ppg])) })) as [SeriesSide, SeriesSide];
    return usual && timeoutVoice(match.seed, t.stops.length, benchFacts({ teams: sides }, men.map((l, s) => l.map((p) => ({ spanId: p.id, line: now[s][p.id] }))) as [SeriesLine[], SeriesLine[]], [secondsOf(t.live!, 0), secondsOf(t.live!, 1)], hurts?.who));
  }, [usual, match, t, hurts?.who]);
  const board = { match, mine, his: theirs, foes, plan, theirs: seen.defense === undefined ? undefined : his, set: (x: Partial<Plan>) => setPlan((p) => ({ ...p, ...x })), t, setFive: setMine };
  const drawn = (
    <section>
      <h2>
        {t.ball ? 'Whom do two men stop?' : 'Who takes the last shot?'}
        <span>{lead ? `${lead > 0 ? 'Up' : 'Down'} ${Math.abs(lead)}` : 'Tied'}</span>
      </h2>
      <Men5 men={t.ball ? menOf(theirs) : menOf(mine)} id={last} label={t.ball ? 'Whom do two men stop?' : 'Who takes the last shot?'} onPick={(id) => setLast(id === last ? undefined : id)} />
      <p className="pg-price">{t.ball ? 'Guess right and he has to shoot over two. Guess wrong and he is open.' : 'They send two men at one of yours. The one they forget is open.'}</p>
    </section>
  );
  // what they do to you, what the experts say and how your plan does
  const news = (
    <>
      <div className={cx('pg-line', hurts?.tone)}>
        <p>
          <b>{hurts?.text ?? known}</b>
          {hurts?.more && <span>{hurts.more}</span>}
          {hurts && <span>{known}</span>}
        </p>
      </div>
      {said && (
        <ul className="pg-said">
          <Voice {...said} />
        </ul>
      )}
      {so && so.minutes >= TELLS && (
        <section className="pg-so">
          <h2>
            Your plan so far <span>{spell.from ? `since ${whenOf(spell.at)}` : 'since tip-off'}</span>
          </h2>
          <HowItGoes l={expected(match, t, spell).map((x) => ({ x, came: x.came(so) }))} />
        </section>
      )}
      {numbers && !wide && (
        <table className="pg-theirs">
          <thead>
            <tr>
              <th scope="col">{rival.team}</th>
              <th scope="col">Pts</th>
              <th scope="col">Now</th>
              <th scope="col">Usually</th>
            </tr>
          </thead>
          <tbody>
            {(usual ? theirMen(match, t, usual) : []).map(({ p, line, usually }) => (
              <tr key={p.id}>
                <th scope="row">
                  <Face p={p} size="sm" /> {nameOf(p)}
                </th>
                <td>{line.pts}</td>
                <td>
                  {line.fgm}/{line.fga}
                </td>
                <td>{usually && usually.fga >= 1 ? `${Math.round(usually.fgm)}/${Math.round(usually.fga)}` : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
  const go = (
    <div className="pg-go">
      <button type="button" className="btn go" onClick={() => (buzz(12), onCall({ kind: 'plan', plan: plan as Plan, ...(menOf(mine).some((p, i) => p !== menOf(auto)[i]) ? { five: mine } : {}), ...(draw && last ? { last } : {}) }))}>
        {moved ? 'Play it this way' : 'Play on'}
      </button>
      <button type="button" className="btn line" onClick={() => setStats(true)}>
        Stats
      </button>
    </div>
  );
  const [full, setFull] = useState(!asks || (!!draw && !short)), ask = useMemo(() => {
    if (full || !usual) return null;
    // after a reload nobody remembers the reason: then it is what there is to see now
    const w = short ? (why ?? whyAt(t, all, usual, asked.slice(0, -1), true)) : undefined;
    if (w) return askWhy(match, t, [w.kind === 'fouls' ? on[0] : mine, theirs], w);
    const p = hurts && hurts.who, line = p && linesOf(t.live)[1][p.id], usually = p && theirMen(match, t, usual).find((x) => x.p === p);
    return askStop(match, t, [mine, theirs], p && line ? { p, points: line.pts, usually: Math.round(usually?.usually ? usually.pts : 0) } : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full, usual, match, t]);
  const top = (
    <>
      <Bug score={t.score} when={timeOf(clock ?? t.clock)} rival={rival} />
      <header>
        <h1>{own ? 'Time-out' : 'Their time-out'}</h1>
        <span>{outsLeft(t.stops, 0, t.clock)} left</span>
      </header>
    </>
  );
  const sheet = stats && <PlanStats match={match} live={t.live!} upTo={all} rival={rival} marks={marks} shots={shotsOf(t.live!, match.seed)} plan={was} onClose={() => setStats(false)} />;
  if (!full)
    return (
      <main className="pg-stop pg-ask">
        {top}
        {so && so.minutes >= TELLS && <WhatItDid l={didOf(on, tripsIn(match), was, so, asks === 1 ? firstPlan(match) : undefined)} />}
        {ask && <StopAsk {...ask} onTake={(r) => onCall({ kind: 'plan', plan: { ...was, ...r.plan }, ...(r.five ? { five: r.five } : {}), ...(r.last ? { last: r.last } : {}) })} />}
        <Links of={[['Full settings', () => (setFull(true), window.scrollTo(0, 0))], ['Stats', () => setStats(true)]]} />
        {sheet}
      </main>
    );
  return (
    <main className="pg-stop">
      {top}
      {wide || draw ? (
        <>
          {news}
          {draw ? <div className="pg-board">{drawn}</div> : <PlanBoard {...board} apart />}
          <Pairs {...board} />
          {go}
        </>
      ) : (
        <PlanBoard {...board} first={news} five={{ name: 'Your five', now: trouble ? `${nameOf(trouble)}: 5 fouls` : `Energy ${legsOf(t, 0, menOf(mine))}`, warn: !!trouble }} under={sub && <p className="pg-says">{sub}.</p>} go={go} />
      )}
      {sheet}
    </main>
  );
}

/* ------------------------------ after the game ------------------------------ */
/** The buttons of a new screen lie where the last ones were: a tap meant for those does nothing. */
function useSettled(ms = 600) {
  const since = useRef(Infinity);
  useEffect(() => void (since.current = performance.now()), []);
  return (f: () => void) => () => {
    if (performance.now() - since.current > ms) f();
  };
}
const minutesOf = (t: State, x: Spell) => (elapsed({ quarter: t.live!.moments[x.to - 1].quarter, left: t.live!.moments[x.to - 1].left }) - elapsed(x.at)) / 60;
function End({ match, t, rival, men, usual, game, asks, drawn }: { asks?: number; match: Match; t: State; rival: Rival; men: Men; usual: Usual | null; game?: Counted; drawn: { again: () => void; other: () => void } }) {
  const [a, b] = t.score, won = a - b >= (game?.needs ?? 1), lines = linesOf(t.live), quarters = t.live!.quarters, log = planLog(t, 0), long = log.filter((x) => minutesOf(t, x) >= TELLS), spells = long.length ? long : log.slice(-1), settled = useSettled(), wide = useWide(), [page, setPage] = useState<'game' | 'you' | 'them'>('game');
  const box = (side: Side) => <BoxTable match={match} lines={lines} side={side} />;
  useGround({ seam: won ? GOLD : seamOf(rival, t.score) });
  useEffect(() => {
    if (won) flare();
  }, [won]);
  useEffect(showAllPlans, []);
  /** In place of what you expected: what each answer did, a stretch of the game each. Who set everything by himself has given none. */
  const base = asks === 1 ? firstPlan(match) : undefined, did = asks && usual ? spells.map((x) => ({ x, l: didOf(t.parts.find((p) => p.from >= x.from)!.fives, tripsIn(match), x.plan, spentOf(t, usual, x.from, x.to), base) })).filter(({ l }) => l.length) : [];
  const answers = did.length > 0 && (
    <section className="pg-answers">
      <H3>What your answers did</H3>
      {did.map(({ x, l }) => (
        <Fragment key={x.from}>
          {did.length > 1 && <p className="pg-was"><b>From {whenOf(x.at) === 'Tip-off' ? 'the tip-off' : whenOf(x.at)}</b></p>}
          <WhatItDid l={l} />
        </Fragment>
      ))}
    </section>
  );
  return (
    <main className="pg-end">
      <header className={cx(won && 'won')}>
        <h1>{won ? 'You win' : a > b ? 'Not by enough' : 'You lose'}</h1>
        <Bug score={t.score} when={quarters[0].length > 4 ? 'Final OT' : 'Final'} rival={rival} />
        {game && <p>{game.after}</p>}
      </header>
      {!wide && <Tabs label="The game" of={[{ k: 'game', name: 'The game' }, { k: 'you', name: 'Your team' }, { k: 'them', name: rival.code }]} on={page} onPick={setPage} />}
      {!wide && page !== 'game' ? (
        box(page === 'you' ? 0 : 1)
      ) : (
        <>
          {answers}
          <Lead live={t.live!} upTo={t.live!.moments.length} rival={rival} />
          <div className="pg-boxes">
            {!answers && (!asks || usual) && (
              <section>
                <H3>What you expected</H3>
                {spells.map((x) => (
                  <Fragment key={x.from}>
                    <p className="pg-was">
                      <b>{whenOf(x.at)}</b> You {defendsHow(x.plan, men)} and {attacksHow(x.plan, men)}
                    </p>
                    {usual && <HowItGoes l={expected(match, t, x).map((y) => ({ x: y, came: y.came(spentOf(t, usual, x.from, x.to)) }))} />}
                  </Fragment>
                ))}
              </section>
            )}
            <section>
              <H3>What {rival.team} did</H3>
              <ol className="pg-log">
                {planLog(t, 1).map(({ plan, at }) => (
                  <li key={`${at.quarter}${at.left}`}>
                    <span>{whenOf(at)}</span>
                    <b>{capital(defendsHow(plan, men))}</b>
                    <b>{capital(attacksHow(plan, men))}</b>
                  </li>
                ))}
              </ol>
            </section>
          </div>
          {wide && (
            <div className="pg-boxes">
              {([0, 1] as const).map((side: Side) => (
                <section key={side}>
                  <H3>{side ? rival.team : 'Your team'}</H3>
                  {box(side)}
                </section>
              ))}
            </div>
          )}
        </>
      )}
      <div className="pg-go">
        {game ? (
          <button type="button" className="btn go" disabled={!game.ready} onClick={settled(game.onBack)}>
            {game.ready ? game.back : 'One moment'}
          </button>
        ) : (
          <>
            <button type="button" className="btn go" onClick={settled(drawn.other)}>
              New teams
            </button>
            <button type="button" className="btn line" onClick={settled(drawn.again)}>
              Rematch
            </button>
          </>
        )}
      </div>
    </main>
  );
}
