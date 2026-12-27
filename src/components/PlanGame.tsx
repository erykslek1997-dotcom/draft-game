import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { wakeAudio } from '../audio/context';
import type { PlayerSpan, Position } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { dealMatch } from '../engine/planDeal';
import { drawsUp, fiveNow, foulsOf, isOut, linesOf, menOf, NIGHTS, outsLeft, samePlan, scorerOf, seenOf, starOf, stateOf, usualOf, weakOf, type Clock, type Match, type Move, type Plan, type Side, type State, type Usual } from '../engine/planGame';
import { timeoutVoice } from '../engine/deskSeries';
import { onWhom } from '../engine/liveGame';
import { positionFitMultiplier, STARTER_SLOTS } from '../engine/positions';
import { defenseRatingGrade, offenseRatingGrade } from '../engine/ratingScale';
import '../night/plan.css';
import { buzz, cx, H3 } from '../night/ui';
import { attackSeen, changes, defenseSeen, everybody, hurtsLine, inTrouble, legsOf, marksOf, nameOf, planLog, playsHow, reportOf, stopsWhat, theirFive, theirMen, timeOf, whenOf, type Men } from './planWords';
import { Bug, Choices, Face, Men5, rivalOf, rows, Watch, type Draft, type Rival } from './PlanPieces';
import Play, { loadView, saveView, useWide, type View } from './PlanPlay';
import PlanReport from './PlanReport';
import type { Scout } from './planScout';
import { shotsOf } from './planShots';
import PlanStats, { BoxTable, Lead } from './PlanStats';
import { Voice } from './SeriesDesk';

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
  scout: Scout;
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
}
type Phase = 'before' | 'play' | 'stop' | 'end';
export default function PlanGame({ game }: { game?: Counted }) {
  const [match, setMatch] = useState<Match>(() => game?.match ?? fresh()), [moves, setMoves] = useState<Move[]>(game?.moves ?? []), [phase, setPhase] = useState<Phase>(() => (!moves.length ? 'before' : moves[moves.length - 1].kind === 'timeout' ? 'stop' : 'play'));
  const [view, setView0] = useState(loadView), setView = (v: View) => (saveView(v), setView0(v)), rival = useMemo(() => game?.rival ?? rivalOf(match.teams[1].code), [match, game?.rival]), men = useMemo(() => everybody(match), [match]), usual = useUsual(match), [held, setHeld] = useState<Clock>();
  const go = (p: Phase) => (setPhase(p), window.scrollTo(0, 0));
  const start = (m: Match) => {
    setMatch(m);
    setMoves([]);
    setHeld(undefined);
    go('before');
  };
  const call = (l: Move[], p: Phase) => {
    setMoves(l);
    if (p === 'end') game?.onOver(l, stateOf(match, l));
    else game?.onMoves(l);
    go(p);
  };
  const drawn = { again: () => start({ ...match, seed: `${match.seed.split('~')[0]}~${Date.now().toString(36)}` }), other: () => start(fresh()) };
  return (
    <div className="nt pg" style={{ '--c': rival.bg, '--k': rival.fg } as CSSProperties}>
      {phase === 'before' ? (
        <PlanReport key={match.seed} match={match} rival={rival} usual={usual} scout={game?.scout} onStart={(plan) => (wakeAudio(), call([{ kind: 'plan', plan }], 'play'))} other={game ? { label: 'Back', go: game.onBack } : { label: 'Other teams', go: drawn.other }} />
      ) : phase === 'play' ? (
        <Play key={moves.length} match={match} start={moves} rival={rival} men={men} usual={usual} view={view} from={held} onView={setView} onMoves={game?.onMoves} onLeave={game?.onBack} onStop={(l, at) => (setHeld(at), call(l, 'stop'))} onDone={(l) => call(l, 'end')} />
      ) : phase === 'stop' ? (
        <Stopped key={moves.length} match={match} clock={held} numbers={view.numbers} moves={moves} rival={rival} men={men} usual={usual} onCall={(m) => call([...moves, m], 'play')} />
      ) : (
        <End match={match} t={stateOf(match, moves)} rival={rival} men={men} usual={usual} game={game} drawn={drawn} />
      )}
    </div>
  );
}

/* ------------------------------ a time-out ------------------------------ */
function Stopped({ match, moves, clock, numbers, rival, men, usual, onCall }: { match: Match; moves: Move[]; clock?: Clock; rival: Rival; men: Men; usual: Usual | null; numbers: boolean; onCall: (m: Move) => void }) {
  const t = stateOf(match, moves), was = t.plans![0], on = t.parts[t.parts.length - 1].fives, foes = theirFive(match, t), theirs = useMemo(() => fiveNow(match, t, 1), [match, t]), here = foes.filter((p) => menOf(theirs).includes(p)), wide = useWide(), auto = useMemo(() => fiveNow(match, t, 0), [match, t]), [mine, setMine] = useState<Lineup>(auto), [subs, setSubs] = useState(false);
  const [plan, setPlan] = useState<Draft>({ ...was, stop: was.defense === 'star' ? was.stop : scorerOf(t, 1, here.length ? here : foes).id, hunt: was.attack === 'hunt' && menOf(theirs).some((p) => p.id === was.hunt) ? was.hunt : weakOf(theirs).id }), [last, setLast] = useState<string>(), draw = drawsUp(t), seen = seenOf(t, t.live!.moments.length), his = t.plans![1];
  const hurts = usual && hurtsLine(match, t, usual), known = [seen.defense !== undefined && defenseSeen(his, men), seen.attack !== undefined && attackSeen(his, men)].filter(Boolean).join('. ').concat(seen.defense === undefined && seen.attack === undefined ? 'Too early to see their plan.' : '.');
  const [stats, setStats] = useState(false), own = t.stops[t.stops.length - 1].side === 0, lead = t.score[0] - t.score[1], trouble = inTrouble(t, menOf(mine)), sub = changes(on[0], mine), moved = !samePlan(plan as Plan, was) || !!last || menOf(mine).some((p, i) => p !== menOf(auto)[i]);
  const all = t.live!.moments.length, spell = useMemo(() => planLog(t, 0).pop()!, [t]), report = useMemo(() => (wide && usual && all > spell.from ? reportOf(match, t, spell.plan, usual, spell.from, all) : null), [match, t, usual, all, spell, wide]), marks = useMemo(() => (usual && stats ? marksOf(match, t, spell, usual, all) : undefined), [match, t, spell, usual, all, stats]);
  // one of the experts, who is not always right
  const said = usual && timeoutVoice(match.seed, t.stops.length, hurts?.who ?? null, lead, [starOf(menOf(mine)), starOf(menOf(theirs))]);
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
  return (
    <main className="pg-stop">
      <Bug score={t.score} when={timeOf(clock ?? t.clock)} rival={rival} />
      <header>
        <h1>{own ? 'Time-out' : 'Their time-out'}</h1>
        <span>{outsLeft(t.stops, 0, t.clock)} left</span>
      </header>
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
      {wide && <Watch plan={was} report={report} men={men} since={spell.from ? whenOf(spell.at) : undefined} />}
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
                <td>{usually && usually.fga >= 1 ? `${Math.round(usually.fgm)}/${Math.round(usually.fga)}` : '·'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {draw ? <div className="pg-choices">{drawn}</div> : <Choices mine={mine} his={theirs} foes={foes} plan={plan} set={(x) => setPlan((p) => ({ ...p, ...x }))} />}
      {wide ? (
        <Pairs match={match} t={t} five={mine} his={theirs} plan={plan} set={setMine} />
      ) : (
        <button type="button" className="pg-subs" onClick={() => setSubs(true)}>
          <span className="faces">{menOf(mine).map((p) => <Face key={p.id} p={p} size="sm" />)}</span>
          <span>
            <b>{trouble ? `${nameOf(trouble)}: 5 fouls` : (sub ?? 'Your five')}</b>
            <small>Energy {legsOf(t, 0, menOf(mine))}</small>
          </span>
          <u>Subs</u>
        </button>
      )}
      <div className="pg-go">
        <button type="button" className="btn go" onClick={() => (buzz(12), onCall({ kind: 'plan', plan: plan as Plan, ...(menOf(mine).some((p, i) => p !== menOf(auto)[i]) ? { five: mine } : {}), ...(draw && last ? { last } : {}) }))}>
          {moved ? 'Play it this way' : 'Play on'}
        </button>
        <button type="button" className="btn line" onClick={() => setStats(true)}>
          Stats
        </button>
      </div>
      {stats && <PlanStats match={match} live={t.live!} upTo={all} rival={rival} marks={marks} shots={shotsOf(t.live!, match.seed)} plan={was} onClose={() => setStats(false)} />}
      {subs && (
        <Subs
          match={match}
          t={t}
          five={mine}
          onClose={(f) => {
            setSubs(false);
            setMine(f);
          }}
        />
      )}
    </main>
  );
}

/* ------------------------------ who plays ------------------------------ */
/** Two taps change two men: one of the five and one of the bench, or two of the five who change places. */
function useSubs(match: Match, five: Lineup, set: (f: Lineup) => void) {
  const [held, setHeld] = useState<string | null>(null), slotOf = (id: string) => STARTER_SLOTS.find((s) => five[s]!.id === id), man = (id: string) => match.teams[0].men.find((p) => p.id === id)!, bench = match.teams[0].men.filter((p) => !slotOf(p.id));
  const tap = (p: PlayerSpan) => {
    buzz(8);
    if (!held || held === p.id) return setHeld(held === p.id ? null : p.id);
    const a = slotOf(held), b = slotOf(p.id);
    if (!a && !b) return setHeld(p.id);
    const now: Lineup = { ...five };
    if (a) now[a] = p;
    if (b) now[b] = man(held);
    set(now);
    setHeld(null);
  };
  const hint = held ? (slotOf(held) ? `Tap who comes in for ${nameOf(man(held))}.` : `Tap who sits down for ${nameOf(man(held))}.`) : null;
  return { held, tap, slotOf, man, bench, hint, can: (p: PlayerSpan) => !!held && held !== p.id && !!(slotOf(p.id) || slotOf(held)) };
}
const foulsWord = (f: number) => (f === 1 ? '1 foul' : `${f} fouls`);
/** Beside the plan on a wide screen: your five and the man each of them guards, under the plan you are choosing, and who can come in. */
function Pairs({ match, t, five, his, plan, set }: { match: Match; t: State; five: Lineup; his: Lineup; plan: Draft; set: (f: Lineup) => void }) {
  const { held, tap, bench, hint, can } = useSubs(match, five, set), foes = menOf(his), on = onWhom(foes, menOf(five), { defense: plan.defense, stop: plan.stop });
  const legs = (side: Side, p: PlayerSpan) => {
    const e = Math.round(t.energy[side][p.id]);
    return (
      <i className={cx('legs', e < 45 ? 'dn' : e < 65 && 'mid')} role="img" aria-label={`Energy ${e}`} title={`Energy ${e}`}>
        <em style={{ width: `${e}%` }} />
      </i>
    );
  };
  const half = (side: Side, p: PlayerSpan, off = false) => {
    const f = foulsOf(t, side, p.id);
    return (
      <>
        <Face p={p} size="sm" />
        <span>
          <b>{nameOf(p)}</b>
          <small>
            {off ? <em className="dn">out of place</em> : `${t.lines[side][p.id]?.pts ?? 0} pts`}
            {f > 0 && <em className={cx(f >= 4 && 'dn')}>, {foulsWord(f)}</em>}
          </small>
          {legs(side, p)}
        </span>
      </>
    );
  };
  return (
    <section className="pg-whom">
      <h2>
        Who guards whom <span>{hint ?? 'To change it, tap two men.'}</span>
      </h2>
      {STARTER_SLOTS.map((s) => {
        const p = five[s]!, foe = foes[on.findIndex((x) => x.by === p)];
        return (
          <div key={s}>
            <button type="button" className={cx(held === p.id && 'on', can(p) && 'can')} aria-pressed={held === p.id} onClick={() => tap(p)}>
              {half(0, p, positionFitMultiplier(p, s) < 0.9)}
            </button>
            <u aria-hidden />
            <div>{foe && half(1, foe)}</div>
          </div>
        );
      })}
      <div className="bench" role="group" aria-label="Your bench">
        {bench.map((p) => {
          const out = isOut(t, 0, p.id);
          return (
            <button key={p.id} type="button" className={cx(held === p.id && 'on', can(p) && 'can')} disabled={out} aria-pressed={held === p.id} onClick={() => tap(p)}>
              <Face p={p} size="sm" />
              <span>
                <b>{nameOf(p)}</b>
                {out ? <small>fouled out</small> : legs(0, p)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
function Subs({ match, t, five: was, onClose }: { match: Match; t: State; five: Lineup; onClose: (f: Lineup) => void }) {
  const [five, setFive] = useState(was), { held, tap, slotOf, man, bench, hint } = useSubs(match, five, setFive), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose(was);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const row = (p: PlayerSpan, slot?: Position) => {
    const out = isOut(t, 0, p.id), l = t.lines[0][p.id], f = foulsOf(t, 0, p.id), e = Math.round(t.energy[0][p.id]), target = held && held !== p.id ? (slot ?? slotOf(held)) : slot, mover = held && held !== p.id && slot && !slotOf(held) ? man(held) : p, off = target && positionFitMultiplier(mover, target) < 0.9;
    return (
      <button key={p.id} type="button" className={cx('pg-row', held === p.id && 'on', held && held !== p.id && (slot || slotOf(held)) && 'can')} disabled={out} aria-pressed={held === p.id} onClick={() => tap(p)}>
        <span className={cx('pos', off && 'dn')}>{slot ?? p.primaryPosition}</span>
        <Face p={p} />
        <span className="mid">
          <b>{nameOf(p)}</b>
          <span>
            OFF <b>{offenseRatingGrade(p)}</b> DEF <b>{defenseRatingGrade(p)}</b>
            {off && <em>out of place</em>}
          </span>
        </span>
        <span className="num">
          <span>{l?.pts ?? 0} pts</span>
          {out ? <em className="dn">fouled out</em> : f > 0 && <em className={cx(f >= 4 && 'dn')}>{foulsWord(f)}</em>}
        </span>
        <span className={cx('legs', e < 45 ? 'dn' : e < 65 && 'mid')}>
          {e}
          <i>
            <em style={{ width: `${e}%` }} />
          </i>
        </span>
      </button>
    );
  };
  return (
    <div className="pg-sheet" role="dialog" aria-modal="true" aria-label="Subs" onClick={(e) => e.target === e.currentTarget && onClose(five)}>
      <div ref={box} tabIndex={-1}>
        <header>
          <h2>Subs</h2>
          <span>Energy</span>
        </header>
        <p>{hint ?? 'Your assistant rests tired men by himself. To change it, tap two men.'}</p>
        <div>{STARTER_SLOTS.map((s) => row(five[s]!, s))}</div>
        <H3>Bench</H3>
        <div>{bench.map((p) => row(p))}</div>
        <button type="button" className="btn go" onClick={() => onClose(five)}>
          Done
        </button>
      </div>
    </div>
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
function End({ match, t, rival, men, usual, game, drawn }: { match: Match; t: State; rival: Rival; men: Men; usual: Usual | null; game?: Counted; drawn: { again: () => void; other: () => void } }) {
  const [a, b] = t.score, won = a > b, lines = linesOf(t.live), quarters = t.live!.quarters, spells = planLog(t, 0).filter((s) => s.to - s.from > 12), settled = useSettled();
  return (
    <main className="pg-end">
      <header className={cx(won && 'won')}>
        <h1>{won ? 'You win' : 'You lose'}</h1>
        <Bug score={t.score} when={quarters[0].length > 4 ? 'Final OT' : 'Final'} rival={rival} />
        {game && <p>{game.after}</p>}
      </header>
      <Lead live={t.live!} upTo={t.live!.moments.length} rival={rival} />
      <div className="pg-boxes">
        <section>
          <H3>What your plan did</H3>
          <table className="pg-watch">
            {spells.map((x) => {
              const r = usual && reportOf(match, t, x.plan, usual, x.from, x.to);
              return (
                <Fragment key={x.from}>
                  <thead>
                    <tr>
                      <th scope="col">{whenOf(x.at)}</th>
                      <th scope="col">You</th>
                      <th scope="col">Usually</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="plan">
                      <th scope="row" colSpan={3}>
                        Stop {stopsWhat(x.plan, men)}
                      </th>
                    </tr>
                    {rows(r?.defense)}
                    <tr className="plan">
                      <th scope="row" colSpan={3}>
                        Play {playsHow(x.plan, men)}
                      </th>
                    </tr>
                    {rows(r?.attack)}
                  </tbody>
                </Fragment>
              );
            })}
          </table>
        </section>
        <section>
          <H3>What {rival.team} did</H3>
          <ol className="pg-log">
            {planLog(t, 1).map(({ plan, at }) => (
              <li key={`${at.quarter}${at.left}`}>
                <span>{whenOf(at)}</span>
                <b>Stop {stopsWhat(plan, men)}</b>
                <b>Play {playsHow(plan, men)}</b>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <div className="pg-boxes">
        {([0, 1] as const).map((side: Side) => (
          <section key={side}>
            <H3>{side ? rival.team : 'Your team'}</H3>
            <BoxTable match={match} lines={lines} side={side} />
          </section>
        ))}
      </div>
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
