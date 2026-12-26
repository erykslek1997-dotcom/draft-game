import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { onSoundMuted, setSoundMuted, soundMuted, wakeAudio } from '../audio/context';
import { callOf } from '../broadcast/calls';
import { castOf, silhouette } from '../broadcast/cast';
import type { Floor } from '../broadcast/floor';
import { planHighlights, type Happened, type Highlight } from '../broadcast/highlights';
import { createPlayer } from '../broadcast/player';
import { createStage, type Stage } from '../broadcast/stage';
import { FRANCHISES, franchiseName } from '../data/franchises';
import { GMS } from '../data/gms';
import { headshotUrl } from '../data/headshots';
import { getBodyWeightLbs, getHeightInches } from '../data/heightLookup';
import type { PlayerSpan, Position } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import type { AttackFocus, DefenseFocus } from '../engine/liveGame';
import { dealMatch } from '../engine/planDeal';
import { ATTACKS, DEFENSES, drawsUp, fiveNow, foulsOf, isOut, linesOf, menOf, NIGHTS, outsLeft, samePlan, scorerOf, seenOf, starOf, stateOf, usualOf, whereFrom, type Clock, type Match, type Move, type Plan, type Side, type State, type Stop, type Usual } from '../engine/planGame';
import { positionFitMultiplier, STARTER_SLOTS } from '../engine/positions';
import { defenseRatingGrade, offenseRatingGrade } from '../engine/ratingScale';
import { bandInk } from '../night/color';
import '../night/plan.css';
import { bandStyle, buzz, cx, H3 } from '../night/ui';
import { reducedMotion } from '../settings';
import { ATTACK_NAME, ATTACK_PRICE, attackFit, attackSeen, changes, clockOf, DEFENSE_NAME, DEFENSE_PRICE, defenseFit, defenseSeen, everybody, hurtsLine, looseFact, looseIn, looseShooter, inTrouble, legsOf, MOST, nameOf, planLog, playLine, playsHow, quarterName, reportOf, signalsOf, stopsWhat, stretchLine, teamNumbers, theirFive, theirMen, whenOf, wherePhrase, type Fit, type Line, type Men, type Report, type Row } from './planWords';
import { TeamLogo } from './TeamLogo';

/**
 * The match with a plan (2026-12-26, the user: a scouting report, one focus on each end, and a game that runs by itself until somebody
 * takes a time-out). Two choices before the tip; after that every tap is a time-out you wanted.
 */
const CREAM = '#ECE6D7';
const years = (s: string) => s.replace(/^\d\d(\d\d)[-–](\d\d)$/, '$1–$2');
const fresh = () => dealMatch(`plan-${Date.now().toString(36)}`);
interface Rival {
  code: string;
  team: string;
  alias: string;
  bg: string;
  fg: string;
}
const rivalOf = (code: string): Rival => {
  const f = FRANCHISES.find((x) => x.code === code)!;
  return { code, team: franchiseName(f), alias: GMS[code].alias, bg: f.logo.field, fg: bandInk(f.logo.field, f.logo.accent) };
};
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
const meanOf = (l: Usual[]): Usual => ({
  lines: [0, 1].map((s) => Object.fromEntries(Object.keys(l[0].lines[s]).map((id) => [id, Object.fromEntries(Object.keys(l[0].lines[s][id]).map((k) => [k, l.reduce((v, x) => v + (x.lines[s][id] as unknown as Record<string, number>)[k], 0) / l.length]))]))) as unknown as Usual['lines'],
  breaks: [0, 1].map((s) => l.reduce((v, x) => v + x.breaks[s], 0) / l.length) as [number, number],
});

export default function PlanGame() {
  const [match, setMatch] = useState<Match>(fresh), [moves, setMoves] = useState<Move[]>([]), [phase, setPhase] = useState<'before' | 'play' | 'stop' | 'end'>('before');
  const [view, setView0] = useState(loadView), setView = (v: View) => (saveView(v), setView0(v)), rival = useMemo(() => rivalOf(match.teams[1].code), [match]), men = useMemo(() => everybody(match), [match]), usual = useUsual(match);
  const go = (p: typeof phase) => (setPhase(p), window.scrollTo(0, 0));
  const start = (m: Match) => {
    setMatch(m);
    setMoves([]);
    go('before');
  };
  const call = (l: Move[], p: typeof phase) => {
    setMoves(l);
    go(p);
  };
  return (
    <div className="nt pg" style={{ '--c': rival.bg, '--k': rival.fg } as CSSProperties}>
      {phase === 'before' ? (
        <Before key={match.seed} match={match} rival={rival} usual={usual} onStart={(plan) => (wakeAudio(), call([{ kind: 'plan', plan }], 'play'))} onOther={() => start(fresh())} />
      ) : phase === 'play' ? (
        <Play key={moves.length} match={match} start={moves} rival={rival} men={men} usual={usual} view={view} onView={setView} onStop={(l) => call(l, 'stop')} onDone={(l) => call(l, 'end')} />
      ) : phase === 'stop' ? (
        <Stopped key={moves.length} match={match} numbers={view.numbers} moves={moves} rival={rival} men={men} usual={usual} onCall={(m) => call([...moves, m], 'play')} />
      ) : (
        <End match={match} t={stateOf(match, moves)} rival={rival} men={men} usual={usual} onAgain={() => start({ ...match, seed: `${match.seed.split('~')[0]}~${Date.now().toString(36)}` })} onNew={() => start(fresh())} />
      )}
    </div>
  );
}

/* ------------------------------ the pieces ------------------------------ */
function Face({ p, size }: { p: PlayerSpan; size?: 'sm' | 'lg' }) {
  const src = headshotUrl(p.playerName);
  return (
    <span className={cx('pg-face', size)} style={bandStyle(p)}>
      {src ? <img src={src} alt="" decoding="async" /> : <i>{p.playerName.split(' ').map((w) => w[0]).join('').slice(0, 2)}</i>}
    </span>
  );
}
function Bug({ score, when, rival }: { score: [number, number]; when: ReactNode; rival: Rival }) {
  return (
    <div className="pg-bug" role="group" aria-label={`You ${score[0]}, ${rival.team} ${score[1]}`}>
      <span>You</span>
      <b key={`a${score[0]}`}>{score[0]}</b>
      <i>{when}</i>
      <b key={`b${score[1]}`} className="him">
        {score[1]}
      </b>
      <span className="him">{rival.code}</span>
    </div>
  );
}
/** Half a floor: the brighter a part of it, the more of his shots come from there. */
function Heat({ p }: { p: PlayerSpan }) {
  const w = whereFrom(p), hot = (v: number) => Math.min(1, 0.05 + v * 1.35), pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <svg className="pg-heat" viewBox="0 0 64 50" role="img" aria-label={`Shots: ${pct(w.rim)} at the rim, ${pct(w.mid)} mid-range, ${pct(w.three)} threes`}>
      <path className="z" style={{ opacity: hot(w.three) }} d="M1 1h7v11a24 24 0 0 0 48 0V1h7v48H1z" />
      <path className="z" style={{ opacity: hot(w.mid) }} d="M8 1h13v13h22V1h13v11a24 24 0 0 1-48 0z" />
      <path className="z" style={{ opacity: hot(w.rim) }} d="M21 1h22v13H21z" />
      <path className="l" d="M1 1h62v48H1zM8 1v11a24 24 0 0 0 48 0V1M21 1v13h22V1" />
      <circle className="hoop" cx="32" cy="6" r="2.600" />
    </svg>
  );
}
/** A choice drawn on half a floor. */
function Sketch({ on }: { on: `d-${DefenseFocus}` | `a-${AttackFocus}` }) {
  const dots = (l: [number, number][], c?: string) => l.map(([x, y]) => <circle key={`${x}.${y}`} cx={x} cy={y} r="3.400" className={c} />);
  const art: Record<typeof on, ReactNode> = {
    'd-paint': <><path className="area" d="M19 1h22v20H19z" />{dots([[17, 16], [43, 16], [24, 25], [36, 25], [30, 13]])}</>,
    'd-threes': <><path className="line" d="M8 5v7a22 22 0 0 0 44 0V5" />{dots([[8, 12], [13, 27], [30, 36], [47, 27], [52, 12]])}</>,
    'd-star': <><circle cx="30" cy="26" r="5" className="foe" />{dots([[21, 20], [39, 20]])}<path className="line" d="M24 21.500l3 2M36 21.500l-3 2" /></>,
    'd-breaks': <>{dots([[17, 20], [30, 16], [43, 20]])}<path className="line" d="M17 45V29m-4 4.500 4-4.500 4 4.500M30 45V25m-4 4.500 4-4.500 4 4.500M43 45V29m-4 4.500 4-4.500 4 4.500" /></>,
    'a-inside': <>{dots([[15, 41], [45, 41]])}<path className="line" d="M17 36 27 15m-5 3 5-3 1.500 5.500M43 36 33 15m-1.500 5.500L33 15l5 3" /></>,
    'a-threes': <>{dots([[7, 16], [30, 43], [53, 16]])}<path className="line dash" d="M9 12Q18-1 27 7M51 12Q42-1 33 7M30 37V13" /></>,
    'a-star': <><circle cx="30" cy="34" r="5.500" className="own" /><path className="line" d="M30 27V13m-4 5 4-5 4 5" />{dots([[8, 20], [52, 20], [12, 42], [48, 42]], 'dim')}</>,
    'a-fast': <>{dots([[14, 45], [30, 47], [46, 45]])}<path className="line" d="M14 39V17m-4 5 4-5 4 5M30 41V15m-4 5 4-5 4 5M46 39V17m-4 5 4-5 4 5" /></>,
  };
  return (
    <svg className="pg-sketch" viewBox="0 0 60 52" aria-hidden>
      <path className="floor" d="M1 1h58v50H1zM21 1v18h18V1M6 1v11a24 24 0 0 0 48 0V1" />
      <circle className="hoop" cx="30" cy="7" r="2.800" />
      {art[on]}
    </svg>
  );
}
const FIT: Record<Fit['level'], string> = { strong: 'Strong', fair: 'Fair', weak: 'Weak' };
function Option({ on, name, fit, picked, onPick }: { on: Parameters<typeof Sketch>[0]['on']; name: string; fit: Fit; picked: boolean; onPick: () => void }) {
  return (
    <button type="button" className={cx('pg-opt', picked && 'on')} aria-pressed={picked} onClick={onPick}>
      <Sketch on={on} />
      <span>
        <b>{name}</b>
        <em className={fit.level}>{FIT[fit.level]}</em>
        <small>{fit.who}</small>
      </span>
    </button>
  );
}
/** One of five men. */
function Men5({ men, id, label, onPick }: { men: PlayerSpan[]; id?: string; label: string; onPick: (id: string) => void }) {
  return (
    <div className="pg-five" role="group" aria-label={label}>
      {men.map((p) => (
        <button key={p.id} type="button" className={cx(p.id === id && 'on')} aria-pressed={p.id === id} onClick={() => (buzz(8), onPick(p.id))}>
          <Face p={p} />
          <b>{nameOf(p)}</b>
        </button>
      ))}
    </div>
  );
}
type Draft = Partial<Plan> & Pick<Plan, 'stop' | 'star'>;
/** The two choices. Which of them is right is for you to find out: here is only how your men fit, and what it costs. */
function Choices({ mine, his, foes = menOf(his), plan, set }: { mine: Lineup; his: Lineup; foes?: PlayerSpan[]; plan: Draft; set: (p: Partial<Plan>) => void }) {
  // who can't stay with whom, with the plan you have picked so far
  const own = menOf(mine), theirs = looseShooter(his, mine, { defense: plan.defense, stop: plan.stop }), ours = looseShooter(mine, his, {});
  return (
    <div className="pg-choices">
      <section>
        <h2>What do you take away?</h2>
        {theirs && <p className="pg-loose dn">{looseFact(theirs)}</p>}
        <div className="pg-opts">
          {DEFENSES.map((d) => (
            <Option key={d} on={`d-${d}`} name={DEFENSE_NAME[d]} fit={defenseFit(mine, his, d, plan.stop)} picked={plan.defense === d} onPick={() => (buzz(8), set({ defense: d }))} />
          ))}
        </div>
        {plan.defense === 'star' && <Men5 men={foes} id={plan.stop} label="Whom do you stop?" onPick={(stop) => set({ stop })} />}
        {plan.defense && (
          <p className="pg-price">
            <b>The price</b> {DEFENSE_PRICE[plan.defense]}
          </p>
        )}
      </section>
      <section>
        <h2>How do you play?</h2>
        {ours && <p className="pg-loose up">{looseFact(ours)}</p>}
        <div className="pg-opts">
          {ATTACKS.map((a) => (
            <Option key={a} on={`a-${a}`} name={ATTACK_NAME[a]} fit={attackFit(mine, a, plan.star)} picked={plan.attack === a} onPick={() => (buzz(8), set({ attack: a }))} />
          ))}
        </div>
        {plan.attack === 'star' && <Men5 men={own} id={plan.star} label="Through whom do you play?" onPick={(star) => set({ star })} />}
        {plan.attack && (
          <p className="pg-price">
            <b>The price</b> {ATTACK_PRICE[plan.attack]}
          </p>
        )}
      </section>
    </div>
  );
}

/* ------------------------------ before the tip ------------------------------ */
function Before({ match, rival, usual, onStart, onOther }: { match: Match; rival: Rival; usual: Usual | null; onStart: (p: Plan) => void; onOther: () => void }) {
  const [a, b] = match.teams, his = menOf(b.five), [step, setStep] = useState<0 | 1>(0), [plan, setPlan] = useState<Draft>({ stop: starOf(his).id, star: starOf(menOf(a.five)).id });
  const n = usual && teamNumbers(usual, 1, his), ready = plan.defense && plan.attack, to = (s: 0 | 1) => (setStep(s), window.scrollTo(0, 0));
  return (
    <main className="pg-before" data-step={step}>
      <section className="pg-report">
        <header>
          <TeamLogo name={rival.team} size={64} />
          <div>
            <h1>Scouting report</h1>
            <p>
              <b>{rival.team}</b>, coached by {rival.alias}
            </p>
          </div>
        </header>
        <ul className="pg-men">
          {his.map((p) => (
            <li key={p.id}>
              <Face p={p} />
              <span>
                <b>{nameOf(p)}</b>
                <small>{years(p.spanLabel)}</small>
                <em>{wherePhrase(p)}</em>
              </span>
              <strong>
                {usual ? Math.round(usual.lines[1][p.id].pts) : ' '}
                <small>pts</small>
              </strong>
              <Heat p={p} />
            </li>
          ))}
        </ul>
        <dl className="pg-numbers">
          {([['At the rim', 'rim', 'shots'], ['From three', 'threes', 'shots'], ['On the break', 'breaks', 'points']] as const).map(([name, k, unit]) => (
            <div key={k}>
              <dt>{name}</dt>
              <dd>
                {n ? Math.round(n[k]) : ' '} <small>{unit}</small>
              </dd>
              <dd>most teams {MOST[k]}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="pg-plan">
        <header>
          <h1>Your plan</h1>
          <button type="button" onClick={() => to(0)}>
            Report
          </button>
        </header>
        <ul className="pg-own" aria-label="Your five">
          {menOf(a.five).map((p) => (
            <li key={p.id}>
              <Face p={p} />
              <b>{nameOf(p)}</b>
              <span>
                OFF <b>{offenseRatingGrade(p)}</b>
              </span>
              <span>
                DEF <b>{defenseRatingGrade(p)}</b>
              </span>
            </li>
          ))}
        </ul>
        <Choices mine={a.five} his={b.five} plan={plan} set={(x) => setPlan((p) => ({ ...p, ...x }))} />
      </section>
      <div className="pg-go">
        <button type="button" className="btn go first" onClick={() => (buzz(8), to(1))}>
          Make the plan
        </button>
        <button type="button" className="btn go second" disabled={!ready} onClick={() => (buzz(12), onStart(plan as Plan))}>
          Tip off
        </button>
        <button type="button" className="btn line" onClick={onOther}>
          Other teams
        </button>
      </div>
    </main>
  );
}

/* ------------------------------ the way you like to watch ------------------------------ */
type Pace = 'slow' | 'normal' | 'fast';
interface View {
  pace: Pace;
  /** Plays to watch in half a quarter. */
  plays: 1 | 2 | 4;
  /** The plan in numbers, and every play in words: only for who wants them. */
  numbers: boolean;
  feed: boolean;
}
const VIEW: View = { pace: 'normal', plays: 2, numbers: false, feed: false }, KEY = 'pb-match-view';
/** How long everything stays, and how fast they run. */
const PACE: Record<Pace, { wait: number; run: number }> = { slow: { wait: 1.45, run: 0.9 }, normal: { wait: 1, run: 1.15 }, fast: { wait: 0.5, run: 1.9 } };
function loadView(): View {
  try {
    return { ...VIEW, ...(JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<View>) };
  } catch {
    return VIEW;
  }
}
function saveView(v: View) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // a private window: it lasts until the page is closed
  }
}
function Pick<T extends string | number>({ label, value, of, onPick }: { label: string; value: T; of: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="pg-pick" role="group" aria-label={label}>
      <span>{label}</span>
      <div>
        {of.map(([v, name]) => (
          <button key={String(v)} type="button" className={cx(v === value && 'on')} aria-pressed={v === value} onClick={() => (buzz(8), onPick(v))}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
function ViewSheet({ view, set, onClose }: { view: View; set: (v: View) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), [muted, setMuted] = useState(soundMuted), yes: [number, string][] = [[1, 'On'], [0, 'Off']];
  useEffect(() => {
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose(), off = onSoundMuted(() => setMuted(soundMuted()));
    window.addEventListener('keydown', key);
    return () => (window.removeEventListener('keydown', key), off());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="pg-sheet" role="dialog" aria-modal="true" aria-label="Your view" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} tabIndex={-1}>
        <header>
          <h2>Your view</h2>
          <span>The game waits</span>
        </header>
        <div className="pg-picks">
          <Pick label="Pace" value={view.pace} of={[['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]} onPick={(pace) => set({ ...view, pace })} />
          <Pick label="Plays to watch in a quarter" value={view.plays} of={[[1, '2'], [2, '4'], [4, '8']]} onPick={(plays) => set({ ...view, plays })} />
          <Pick label="Your plan in numbers" value={view.numbers ? 1 : 0} of={yes} onPick={(v) => set({ ...view, numbers: !!v })} />
          <Pick label="Every play in words" value={view.feed ? 1 : 0} of={yes} onPick={(v) => set({ ...view, feed: !!v })} />
          <Pick label="Sound" value={muted ? 0 : 1} of={yes} onPick={(v) => setSoundMuted(!v)} />
        </div>
        <button type="button" className="btn go" onClick={onClose}>
          Back to the game
        </button>
      </div>
    </div>
  );
}

/* ------------------------------ on the floor ------------------------------ */
/** How long a play, a stretch and a trip of a close ending stay in sight, how long the clock takes to get to the next one, and how long he waits for you in his time-out. */
const HOLD = { play: 2100, stretch: 2900, trip: 1900, roll: 800, offer: 10000 };
/** Fewer trips than this since the last sentence need no other one. */
const QUIET = { few: 8, many: 12 };
const drawings = new Map<string, number>();
interface Now {
  /** The moment on the board, and which part of the game is on. */
  at: number;
  t: State;
  k: number;
  /** While the clock runs: where it is. */
  clock?: Clock;
}
function Play({ match, start, rival, men, usual, view, onView, onStop, onDone }: { match: Match; start: Move[]; rival: Rival; men: Men; usual: Usual | null; view: View; onView: (v: View) => void; onStop: (l: Move[]) => void; onDone: (l: Move[]) => void }) {
  const calm = reducedMotion(), box = useRef<HTMLDivElement>(null), alive = useRef(true), moves = useRef(start), answer = useRef<((v: boolean) => void) | null>(null), [sheet, setSheet] = useState(false);
  // what the running game looks at, whatever is drawn
  const now0 = useRef({ view, usual, waits: false, called: false }), stage = useRef<Stage | null>(null), running = useRef(false);
  now0.current.view = view;
  now0.current.usual = usual;
  now0.current.waits = sheet;
  const [now, setNow] = useState<Now>(() => {
    const t = stateOf(match, start), k = t.parts.length - 1;
    return { at: t.parts[k].from - 1, t, k };
  });
  const [line, setLine] = useState<Line & { n: number }>({ text: '', n: 0 }), [called, setCalled] = useState(false), [offer, setOffer] = useState(false);
  useEffect(() => stage.current?.speed(PACE[view.pace].run), [view.pace]);
  // the sheet over the floor stops the men too
  useEffect(() => stage.current?.run(running.current && !sheet), [sheet]);
  useEffect(() => {
    alive.current = true;
    const box0 = box.current!, me = now0.current, first = stateOf(match, moves.current), index = first.live!.players.map((l) => new Map(l.map((x, k) => [x.id, k])));
    const orderOf = (t: State, k: number) => t.parts[k].fives.map((f, side) => menOf(f).map((x) => index[side].get(x.id)!)) as Floor;
    const cast = castOf(first.live!, { height: getHeightInches, weight: getBodyWeightLbs, photo: (n) => headshotUrl(n) ?? silhouette() });
    let ready: (() => void) | null = null, at = first.parts[first.parts.length - 1].from - 1, told = at, lines = 0;
    /** Facts are not repeated, plays neither: who had the last two, and how they ended. */
    const said = new Set<string>(), recent: Happened[] = [];
    let fact = '';
    const s: Stage = createStage({ root: box0, cast: cast.men(orderOf(first, first.parts.length - 1)), faces: { plain: silhouette() }, colours: { a: CREAM, b: rival.bg }, calm, onPlay: (x) => h.onPlay(x), onStep: (a, b) => h.onStep(a, b), onHit: () => ready?.(), onDone: () => ready?.() });
    const h = createPlayer(s.lab, 'a', 0);
    stage.current = s;
    h.run(true);
    s.speed(PACE[me.view.pace].run);
    const run = (on: boolean) => ((running.current = on), s.run(on && !me.waits));
    /** Waits as long as your pace says; not while the sheet is open, and no longer when you called a time-out. */
    const nap = async (ms: number, until?: () => boolean) => {
      for (let left = ms; left > 0 && alive.current && !me.called && !until?.(); ) {
        await new Promise((r) => window.setTimeout(r, 40));
        if (!me.waits) left -= 40 / PACE[me.view.pace].wait;
      }
    };
    const say = (l: Line) => setLine({ ...l, n: ++lines });
    /** You called it: the game stops at the first whistle. */
    const stops = (t: State): boolean => {
      if (!me.called || !alive.current) return !alive.current;
      const p = t.parts[t.parts.length - 1], l: Move[] = [...moves.current, { kind: 'timeout', trip: (t.live!.moments[at]?.trip ?? 0) + 1 }];
      if (at < p.from) return false;
      if (stateOf(match, l).phase !== 'stop') {
        me.called = false;
        setCalled(false);
        return false;
      }
      alive.current = false;
      onStop(l);
      return true;
    };
    /** The clock runs to a moment, and the score changes once. */
    const roll = async (t: State, k: number, to: number) => {
      if (to <= at) return;
      const l = t.live!.moments, a = at < 0 ? { quarter: 0, left: 2880 } : l[at], b = l[to], steps = 16, whole = (c: Clock) => (c.quarter < 4 ? c.left : 0), from = whole(a), till = whole(b);
      if (!calm && b.quarter < 4 && from - till > 20)
        for (let i = 1; i < steps && alive.current; i++) {
          const left = from + ((till - from) * i) / steps;
          setNow({ at, t, k, clock: { quarter: Math.min(3, Math.floor((2880 - left) / 720)), left } });
          await nap(HOLD.roll / steps);
        }
      if (!alive.current) return;
      if (at >= 0 && l[at].quarter !== b.quarter) h.horn(false, false);
      at = to;
      setNow({ at, t, k });
    };
    const watch = async (t: State) => {
      const k = t.parts.length - 1, p = t.parts[k], game = t.live!, l = game.moments, order = orderOf(t, k), seats = (f: Floor): Floor => f.map((x, side) => (order[side].every((y) => x.includes(y)) ? order[side] : x)) as Floor;
      const loose = looseIn(p), like = (w: Happened): number => {
        const a = p.plans[w.side], d = p.plans[w.side ? 0 : 1], by = game.players[w.side][w.by]?.id, rim = /dunk|layup|hook|putback|lob/.test(w.kind), three = /three|corner|miss3/.test(w.kind);
        return (a.attack === 'star' && by === a.star ? 1.4 : 0) + (a.attack === 'inside' && rim ? 1.2 : 0) + (a.attack === 'threes' && three ? 1.2 : 0) + (a.attack === 'fast' && w.brk ? 1.6 : 0) + (d.defense === 'star' && by === d.stop ? 1.8 : 0) + (d.defense === 'paint' && (rim || three || w.kind === 'block') ? 0.8 : 0) + (d.defense === 'threes' && (three || rim) ? 0.8 : 0) + (w.kind === 'block' || w.kind === 'steal' ? 0.6 : 0) - (w.kind === 'ft' ? 1.5 : 0) + (three && loose[w.side] && loose[w.side]!.p.id === by ? 1.5 : 0) + (p.last ? 9 : 0) + recent.slice(-3).reduce((v, r) => v - (r.side === w.side ? 0.7 : 0) - (r.side === w.side && r.by === w.by ? 1 : 0) - (r.kind === w.kind ? 0.8 : 0) - (r.brk && w.brk ? 1.2 : 0), 0);
      };
      // one from every stretch of it, each unlike the ones before
      const size = p.last ? 1 : Math.max(1, Math.round((me.view.plays * (p.to - p.from)) / 32)), plan: Highlight[] = [];
      for (let n = 0, step = (p.to - p.from) / size; n < size; n++) {
        const [x] = planHighlights(game, s.lab, { heights: cast.heights, words: (i) => callOf(game, i, ['You', rival.code], cast.names), men: cast.men, part: { from: Math.round(p.from + n * step), to: Math.round(p.from + (n + 1) * step), n: 1, seats, like, used: drawings } });
        if (!x) continue;
        plan.push(x);
        recent.push(x.what);
      }
      const news = signalsOf(match, t, k, rival.code), spell = planLog({ parts: t.parts }, 0).pop()!;
      // the last trips of a close game are all worth a look
      const tight = l.flatMap((x, i) => (i >= p.from && i < p.to && x.quarter >= 3 && x.left <= 45 && x.play && !x.play.minor && Math.abs((l[i - 1] ?? x).score[0] - (l[i - 1] ?? x).score[1]) <= 3 ? [i] : [])), shown = [...new Set([...plan.map((x) => x.i), ...(p.last ? l.flatMap((x, i) => (i >= p.from && i < p.to && x.play && !x.play.minor ? [i] : [])) : tight)])].sort((x, y) => x - y);
      const set = (i: number) => {
        // everybody takes his place for the next one while the clock runs
        const next = plan.find((x) => x.i >= i);
        run(false);
        if (next) s.play(next.spec, { from: 0, to: 0 });
      };
      if (p.last) say({ text: lastLine(p.last, men, rival) });
      set(p.from);
      /** What went by since the last sentence, told at the moment you may want to do something about it. */
      const between = async (to: number) => {
        const trips = (l[to]?.trip ?? 0) - (l[told]?.trip ?? 0), fresh = news.filter((x) => x.i > told && x.i <= to), run0 = fresh.find((x) => x.tone === 'dn' && / run$/.test(x.text)), stop = run0 && run0.i >= p.from ? run0.i : to;
        if (stop < p.from - 1 || p.last || (trips < (me.view.plays > 2 ? QUIET.many : QUIET.few) && !run0)) return;
        await roll(t, k, stop);
        if (!alive.current) return;
        const x = stretchLine(game, told, stop, fresh.filter((y) => y.i <= stop), me.usual && stop > spell.from ? reportOf(match, t, spell.plan, me.usual, spell.from, stop + 1) : null, new Set([...said, fact]));
        if (news.some((y) => y.text === x.what)) said.add(x.what);
        else fact = x.what;
        told = stop;
        say(x);
        await nap(HOLD.stretch);
      };
      for (const i of shown) {
        await between(i - 1);
        if (stops(t)) return;
        const x = plan.find((y) => y.i === i);
        await roll(t, k, i - 1);
        if (stops(t)) return;
        if (x) {
          s.play(x.spec, { from: 0, to: 0 });
          if (!calm) {
            const hit = new Promise<void>((r) => (ready = r));
            run(true);
            await hit;
            ready = null;
          }
        }
        if (!alive.current) return;
        at = i;
        setNow({ at, t, k });
        if (x) {
          say(playLine(game, x.what, p.plans, men, loose));
          h.react((x.what.pts ? x.what.side === 0 : x.what.side === 1) ? 'a' : 'b', 0.6);
        } else say({ text: l[i].play!.text, tone: l[i].score[0] > (l[i - 1]?.score[0] ?? 0) ? 'up' : l[i].score[1] > (l[i - 1]?.score[1] ?? 0) ? 'dn' : undefined });
        // called during the play: you still see how it ended
        if (me.called) await new Promise((r) => window.setTimeout(r, 1000));
        await nap(x ? HOLD.play : HOLD.trip);
        if (stops(t)) return;
        set(i + 1);
        // the next minutes are worked out while nobody is on the way to the rim
        if (t.phase === 'on' && i >= p.from + (p.to - p.from) * 0.4) stateOf(match, [...moves.current, { kind: 'on' }]);
      }
      // a time-out or the end: the board has to be there; otherwise the next minutes go on from here
      if (t.phase !== 'on') {
        await between(p.to - 1);
        await roll(t, k, p.to - 1);
      }
      stops(t);
    };
    (async () => {
      for (;;) {
        const t = stateOf(match, moves.current);
        await watch(t);
        if (!alive.current) return;
        if (t.phase === 'over') {
          h.horn(true, t.score[0] > t.score[1]);
          await nap(1400);
          if (alive.current) onDone(moves.current);
          return;
        }
        if (t.phase === 'stop') {
          // his time-out: you may use it too, and if you don't the game goes on
          setOffer(true);
          let yes: boolean | null = null;
          answer.current = (v) => (yes = v);
          await nap(drawsUp(t) ? 2 * HOLD.offer : HOLD.offer, () => yes !== null);
          answer.current = null;
          if (!alive.current) return;
          setOffer(false);
          if (yes) {
            alive.current = false;
            onStop(moves.current);
            return;
          }
          moves.current = [...moves.current, { kind: 'plan', plan: t.plans![0] }];
        } else moves.current = [...moves.current, { kind: 'on' }];
      }
    })();
    return () => {
      alive.current = false;
      stage.current = null;
      ready?.();
      h.destroy();
      s.destroy();
    };
    // one stretch between two time-outs, one mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { at, t, k } = now, live = t.live!, part = t.parts[k], x = at >= 0 ? live.moments[at] : null, score: [number, number] = x ? [x.score[0], x.score[1]] : [0, 0], clock = now.clock ?? (x ? { quarter: x.quarter, left: x.left } : part.began);
  const spell = useMemo(() => planLog({ parts: t.parts.slice(0, k + 1) }, 0).pop()!, [t, k]);
  const report = useMemo(() => (view.numbers && usual && at >= spell.from ? reportOf(match, t, part.plans[0], usual, spell.from, at + 1) : null), [match, t, part, usual, at, spell, view.numbers]);
  const taken: Stop[] = t.stops.filter((s) => s.moment <= part.from), outs = outsLeft(taken, 0, clock), can = !offer && !called && !part.last && outs > 0 && !(t.phase === 'over' && at >= part.to - 1);
  const feed = [];
  if (view.feed) for (let i = at; i >= 0 && feed.length < 14; i--) if (live.moments[i].play) feed.push({ i, play: live.moments[i].play! });
  return (
    <main className={cx('pg-play', !view.numbers && !view.feed && 'bare')}>
      <Bug score={score} when={`${quarterName(clock.quarter)} ${clockOf(clock)}`} rival={rival} />
      <div className="pg-floor" ref={box} />
      <div className={cx('pg-line', line.tone)} role="status">
        <p key={line.n}>
          <b>{line.text || `Stop ${stopsWhat(part.plans[0], men)}. Play ${playsHow(part.plans[0], men)}.`}</b>
          {line.more && <span>{line.more}</span>}
        </p>
      </div>
      {view.numbers && <Watch plan={part.plans[0]} report={report} men={men} since={spell.from ? whenOf(spell.at) : undefined} />}
      {view.feed && (
        <ol className="pg-feed" aria-label="Play by play">
          {feed.map(({ i, play }) => (
            <li key={i} className={cx(play.side === 1 && 'him', play.minor && 'quiet')}>
              <span>{clockOf(live.moments[i])}</span>
              {play.text}
            </li>
          ))}
        </ol>
      )}
      {offer ? (
        <div className="pg-go pg-offer" role="alert">
          <p>
            <b>{rival.team} take a time-out.</b> {drawsUp(t) ? 'They draw up the last shot.' : 'You may change something too.'}
          </p>
          <button type="button" className="btn go" onClick={() => (buzz(12), answer.current?.(true))}>
            {drawsUp(t) ? 'Whom do you stop?' : 'Change the plan'}
          </button>
          <button type="button" className="btn line" onClick={() => answer.current?.(false)}>
            Play on
          </button>
        </div>
      ) : (
        <div className="pg-go">
          <button type="button" className="btn go" disabled={!can} onClick={() => (buzz(12), (now0.current.called = true), setCalled(true))}>
            {called ? 'At the whistle' : 'Time-out'} {!called && <small>{outs} left</small>}
          </button>
          <button type="button" className="btn line" onClick={() => setSheet(true)}>
            View
          </button>
        </div>
      )}
      {sheet && <ViewSheet view={view} set={onView} onClose={() => setSheet(false)} />}
    </main>
  );
}
function lastLine(l: NonNullable<State['parts'][number]['last']>, men: Men, rival: Rival): string {
  const who = nameOf(men.get(l.pick!)!), two = l.guess && l.guess === l.pick;
  return l.ball ? `${rival.code} ball: ${who}${two ? ', and you have two men there' : ''}` : `Your ball: ${who}${two ? ', and they have two men there' : ''}`;
}
const rows = (l: Row[] | undefined) =>
  l?.map((r) => (
    <tr key={r.what} className={r.tone}>
      <th scope="row">{r.what}</th>
      <td>{r.today}</td>
      <td>{r.usually}</td>
    </tr>
  ));
/** What the plan does: since you chose it, and what is usual here in as many minutes. */
function Watch({ plan, report, men, since }: { plan: Plan; report: Report | null; men: Men; since?: string }) {
  return (
    <table className="pg-watch">
      <thead>
        <tr>
          <th scope="col">You stop {stopsWhat(plan, men)}</th>
          <th scope="col">{since ? `Since ${since}` : 'Now'}</th>
          <th scope="col">Usually</th>
        </tr>
      </thead>
      <tbody>{rows(report?.defense)}</tbody>
      <thead>
        <tr>
          <th scope="col" colSpan={3}>
            You play {playsHow(plan, men)}
          </th>
        </tr>
      </thead>
      <tbody>{rows(report?.attack)}</tbody>
    </table>
  );
}
/* ------------------------------ a time-out ------------------------------ */
function Stopped({ match, moves, numbers, rival, men, usual, onCall }: { match: Match; moves: Move[]; rival: Rival; men: Men; usual: Usual | null; numbers: boolean; onCall: (m: Move) => void }) {
  const t = stateOf(match, moves), was = t.plans![0], on = t.parts[t.parts.length - 1].fives, foes = theirFive(match, t), theirs = useMemo(() => menOf(fiveNow(match, t, 1)), [match, t]), auto = useMemo(() => fiveNow(match, t, 0), [match, t]), [mine, setMine] = useState<Lineup>(auto), [subs, setSubs] = useState(false);
  const [plan, setPlan] = useState<Draft>({ ...was, stop: was.defense === 'star' ? was.stop : scorerOf(t, 1, foes).id }), [last, setLast] = useState<string>(), draw = drawsUp(t), seen = seenOf(t, t.live!.moments.length), his = t.plans![1];
  const hurts = usual && hurtsLine(match, t, usual), known = [seen.defense !== undefined && defenseSeen(his, men), seen.attack !== undefined && attackSeen(his, men)].filter(Boolean).join('. ').concat(seen.defense === undefined && seen.attack === undefined ? 'Too early to see their plan.' : '.');
  const own = t.stops[t.stops.length - 1].side === 0, lead = t.score[0] - t.score[1], trouble = inTrouble(t, menOf(mine)), sub = changes(on[0], mine), moved = !samePlan(plan as Plan, was) || !!last || menOf(mine).some((p, i) => p !== menOf(auto)[i]);
  const drawn = (
    <section>
      <h2>
        {t.ball ? 'Whom do two men stop?' : 'Who takes the last shot?'}
        <span>{lead ? `${lead > 0 ? 'Up' : 'Down'} ${Math.abs(lead)}` : 'Tied'}</span>
      </h2>
      <Men5 men={t.ball ? theirs : menOf(mine)} id={last} label={t.ball ? 'Whom do two men stop?' : 'Who takes the last shot?'} onPick={(id) => setLast(id === last ? undefined : id)} />
      <p className="pg-price">{t.ball ? 'Guess right and he has to shoot over two. Guess wrong and he is open.' : 'They send two men at one of yours. The one they forget is open.'}</p>
    </section>
  );
  return (
    <main className="pg-stop">
      <Bug score={t.score} when={`${quarterName(t.clock.quarter)} ${clockOf(t.clock)}`} rival={rival} />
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
      {numbers && (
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
      {draw ? <div className="pg-choices">{drawn}</div> : <Choices mine={mine} his={on[1]} foes={foes} plan={plan} set={(x) => setPlan((p) => ({ ...p, ...x }))} />}
      <button type="button" className="pg-subs" onClick={() => setSubs(true)}>
        <span className="faces">{menOf(mine).map((p) => <Face key={p.id} p={p} size="sm" />)}</span>
        <span>
          <b>{trouble ? `${nameOf(trouble)}: 5 fouls` : (sub ?? 'Your five')}</b>
          <small>Energy {legsOf(t, 0, menOf(mine))}</small>
        </span>
        <u>Subs</u>
      </button>
      <div className="pg-go">
        <button type="button" className="btn go" onClick={() => (buzz(12), onCall({ kind: 'plan', plan: plan as Plan, ...(menOf(mine).some((p, i) => p !== menOf(auto)[i]) ? { five: mine } : {}), ...(draw && last ? { last } : {}) }))}>
          {moved ? 'Play it this way' : 'Play on'}
        </button>
      </div>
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
function Subs({ match, t, five: was, onClose }: { match: Match; t: State; five: Lineup; onClose: (f: Lineup) => void }) {
  const [five, setFive] = useState(was), [held, setHeld] = useState<string | null>(null), on = new Set(menOf(five).map((p) => p.id)), bench = match.teams[0].men.filter((p) => !on.has(p.id)), box = useRef<HTMLDivElement>(null);
  const slotOf = (id: string) => STARTER_SLOTS.find((s) => five[s]!.id === id), man = (id: string) => match.teams[0].men.find((p) => p.id === id)!;
  useEffect(() => {
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose(was);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tap = (p: PlayerSpan) => {
    buzz(8);
    if (!held || held === p.id) return setHeld(held === p.id ? null : p.id);
    const a = slotOf(held), b = slotOf(p.id);
    if (!a && !b) return setHeld(p.id);
    const now: Lineup = { ...five };
    if (a) now[a] = p;
    if (b) now[b] = man(held);
    setFive(now);
    setHeld(null);
  };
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
          {out ? <em className="dn">fouled out</em> : f > 0 && <em className={cx(f >= 4 && 'dn')}>{f === 1 ? '1 foul' : `${f} fouls`}</em>}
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
        <p>{held ? (slotOf(held) ? `Tap who comes in for ${nameOf(man(held))}.` : `Tap who sits down for ${nameOf(man(held))}.`) : 'Your assistant rests tired men by himself. To change it, tap two men.'}</p>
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
function End({ match, t, rival, men, usual, onAgain, onNew }: { match: Match; t: State; rival: Rival; men: Men; usual: Usual | null; onAgain: () => void; onNew: () => void }) {
  const [a, b] = t.score, won = a > b, lines = linesOf(t.live), quarters = t.live!.quarters, spells = planLog(t, 0).filter((s) => s.to - s.from > 12), settled = useSettled();
  return (
    <main className="pg-end">
      <header className={cx(won && 'won')}>
        <h1>{won ? 'You win' : 'You lose'}</h1>
        <Bug score={t.score} when={quarters[0].length > 4 ? 'Final OT' : 'Final'} rival={rival} />
      </header>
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
            <table className="pg-box">
              <thead>
                <tr>
                  <th />
                  <th>Min</th>
                  <th>Pts</th>
                  <th>FG</th>
                  <th>3P</th>
                  <th>Reb</th>
                  <th>Ast</th>
                  <th>TO</th>
                </tr>
              </thead>
              <tbody>
                {match.teams[side].men.filter((p) => (lines[side][p.id]?.min ?? 0) > 0).sort((x, y) => (lines[side][y.id]?.min ?? 0) - (lines[side][x.id]?.min ?? 0)).map((p) => {
                  const l = lines[side][p.id]!;
                  return (
                    <tr key={p.id}>
                      <th scope="row">{nameOf(p)}</th>
                      <td>{Math.round(l.min)}</td>
                      <td>
                        <b>{l.pts}</b>
                      </td>
                      <td>{`${l.fgm}/${l.fga}`}</td>
                      <td>{`${l.tpm}/${l.tpa}`}</td>
                      <td>{l.reb}</td>
                      <td>{l.ast}</td>
                      <td>{l.tov}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}
      </div>
      <div className="pg-go">
        <button type="button" className="btn go" onClick={settled(onNew)}>
          New teams
        </button>
        <button type="button" className="btn line" onClick={settled(onAgain)}>
          Rematch
        </button>
      </div>
    </main>
  );
}
