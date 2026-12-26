import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { onSoundMuted, setSoundMuted, soundMuted, wakeAudio } from '../audio/context';
import { callOf } from '../broadcast/calls';
import { castOf, silhouette } from '../broadcast/cast';
import type { Floor } from '../broadcast/floor';
import { planHighlights, type Happened, type Highlight } from '../broadcast/highlights';
import { createPlayer } from '../broadcast/player';
import { createStage, type Stage } from '../broadcast/stage';
import { headshotUrl } from '../data/headshots';
import { getBodyWeightLbs, getHeightInches } from '../data/heightLookup';
import type { PlayerSpan, Position } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { dealMatch } from '../engine/planDeal';
import { drawsUp, fiveNow, foulsOf, isOut, linesOf, menOf, NIGHTS, outsLeft, samePlan, scorerOf, seenOf, stateOf, usualOf, weakOf, type Clock, type Match, type Move, type Plan, type Side, type State, type Stop, type Usual } from '../engine/planGame';
import { onWhom } from '../engine/liveGame';
import { positionFitMultiplier, STARTER_SLOTS } from '../engine/positions';
import { defenseRatingGrade, offenseRatingGrade } from '../engine/ratingScale';
import '../night/plan.css';
import { buzz, cx, H3 } from '../night/ui';
import { reducedMotion } from '../settings';
import { attackSeen, changes, clockOf, defenseSeen, everybody, hurtsLine, looseIn, inTrouble, legsOf, marksOf, nameOf, planLog, playLine, playsHow, quarterName, reportOf, signalsOf, stopsWhat, stretchLine, theirFive, theirMen, whenOf, type Line, type Men, type Report, type Row } from './planWords';
import { Bug, Choices, Face, Men5, rivalOf, type Draft, type Rival } from './PlanPieces';
import PlanReport from './PlanReport';
import type { Scout } from './planScout';
import PlanStats, { BoxTable, Lead, LiveStats } from './PlanStats';

/**
 * The match with a plan (2026-12-26, the user: a scouting report, one focus on each end, and a game that runs by itself until somebody
 * takes a time-out). Two choices before the tip; after that every tap is a time-out you wanted.
 */
const CREAM = '#ECE6D7';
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
  const [view, setView0] = useState(loadView), setView = (v: View) => (saveView(v), setView0(v)), rival = useMemo(() => game?.rival ?? rivalOf(match.teams[1].code), [match, game?.rival]), men = useMemo(() => everybody(match), [match]), usual = useUsual(match);
  const go = (p: Phase) => (setPhase(p), window.scrollTo(0, 0));
  const start = (m: Match) => {
    setMatch(m);
    setMoves([]);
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
        <Play key={moves.length} match={match} start={moves} rival={rival} men={men} usual={usual} view={view} onView={setView} onMoves={game?.onMoves} onLeave={game?.onBack} onStop={(l) => call(l, 'stop')} onDone={(l) => call(l, 'end')} />
      ) : phase === 'stop' ? (
        <Stopped key={moves.length} match={match} numbers={view.numbers} moves={moves} rival={rival} men={men} usual={usual} onCall={(m) => call([...moves, m], 'play')} />
      ) : (
        <End match={match} t={stateOf(match, moves)} rival={rival} men={men} usual={usual} game={game} drawn={drawn} />
      )}
    </div>
  );
}

/* ------------------------------ the way you like to watch ------------------------------ */
type Pace = 'slow' | 'normal' | 'fast';
interface View {
  pace: Pace;
  /** Plays to watch in half a quarter. */
  plays: 1 | 2 | 4;
  /** On a phone, the plan in numbers and every play in words: only for who wants them. */
  numbers: boolean;
  feed: boolean;
  /** On a wide screen, the whole game in numbers beside the floor. */
  panel: boolean;
}
const VIEW: View = { pace: 'normal', plays: 2, numbers: false, feed: false, panel: true }, KEY = 'pb-match-view';
/** Is there room for something beside the floor? As the styles have it. */
const WIDE = '(min-width: 1100px)';
function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const m = window.matchMedia(WIDE), on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}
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
function ViewSheet({ view, wide, set, onClose, onLeave }: { view: View; wide: boolean; set: (v: View) => void; onClose: () => void; onLeave?: () => void }) {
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
          <Pick label="Plays to watch in a quarter" value={view.plays} of={[[1, '2'], [2, '4'], [4, '8']]} onPick={(plays) => set({ ...view, plays })} />
          {wide ? (
            <Pick label="Stats beside the floor" value={view.panel ? 1 : 0} of={yes} onPick={(v) => set({ ...view, panel: !!v })} />
          ) : (
            <>
              <Pick label="Your plan in numbers" value={view.numbers ? 1 : 0} of={yes} onPick={(v) => set({ ...view, numbers: !!v })} />
              <Pick label="Every play in words" value={view.feed ? 1 : 0} of={yes} onPick={(v) => set({ ...view, feed: !!v })} />
            </>
          )}
          <Pick label="Sound" value={muted ? 0 : 1} of={yes} onPick={(v) => setSoundMuted(!v)} />
        </div>
        <button type="button" className="btn go" onClick={onClose}>
          Back to the game
        </button>
        {onLeave && (
          <button type="button" className="btn line" onClick={onLeave}>
            Leave, finish it later
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ on the floor ------------------------------ */
const PACES: [Pace, string][] = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']];
/** Stop, go at one of three speeds, or straight to the end of the quarter. */
function Controls({ paused, pace, quarter, skips, onPause, onPace, onSkip }: { paused: boolean; pace: Pace; quarter: number; skips: boolean; onPause: () => void; onPace: (p: Pace) => void; onSkip?: () => void }) {
  return (
    <div className="pg-ctrl" role="group" aria-label="How the game runs">
      <button type="button" className={cx(paused && 'on')} aria-pressed={paused} aria-label={paused ? 'Go on' : 'Pause'} title={paused ? 'Go on (space)' : 'Pause (space)'} onClick={onPause}>
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M7 5h3.600v14H7zM13.400 5H17v14h-3.600z" />
        </svg>
      </button>
      {PACES.map(([p, name], n) => (
        <button key={p} type="button" className={cx(!paused && !skips && p === pace && 'on')} aria-pressed={p === pace} aria-label={`${name} pace`} title={name} onClick={() => onPace(p)}>
          <svg viewBox={`0 0 ${14 + n * 8} 24`} aria-hidden>
            {[...Array(n + 1)].map((_, i) => (
              <path key={i} d={`M${2 + i * 8} 6l10 6-10 6z`} />
            ))}
          </svg>
        </button>
      ))}
      <button type="button" className={cx('skip', skips && 'on')} disabled={!onSkip} onClick={onSkip}>
        End of {quarterName(quarter)}
        <svg viewBox="0 0 18 24" aria-hidden>
          <path d="M2 6l9 6-9 6zM12 6h3.200v12H12z" />
        </svg>
      </button>
    </div>
  );
}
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
function Play({ match, start, rival, men, usual, view, onView, onMoves, onLeave, onStop, onDone }: { match: Match; start: Move[]; rival: Rival; men: Men; usual: Usual | null; view: View; onView: (v: View) => void; onMoves?: (l: Move[]) => void; onLeave?: () => void; onStop: (l: Move[]) => void; onDone: (l: Move[]) => void }) {
  const calm = reducedMotion(), box = useRef<HTMLDivElement>(null), alive = useRef(true), moves = useRef(start), answer = useRef<((v: boolean) => void) | null>(null), [sheet, setSheet] = useState<'view' | 'stats' | null>(null), wide = useWide(), panel = wide && view.panel, [paused, setPaused] = useState(false), [skips, setSkips] = useState(false);
  // what the running game looks at, whatever is drawn
  const now0 = useRef({ view, usual, waits: false, called: false, skip: null as number | null, hurry: null as (() => void) | null }), stage = useRef<Stage | null>(null), running = useRef(false);
  now0.current.view = view;
  now0.current.usual = usual;
  now0.current.waits = !!sheet || paused;
  const [now, setNow] = useState<Now>(() => {
    const t = stateOf(match, start), k = t.parts.length - 1;
    return { at: t.parts[k].from - 1, t, k };
  });
  const [line, setLine] = useState<Line & { n: number }>({ text: '', n: 0 }), [called, setCalled] = useState(false), [offer, setOffer] = useState(false);
  useEffect(() => stage.current?.speed(PACE[view.pace].run), [view.pace]);
  // the sheet over the floor stops the men too
  useEffect(() => stage.current?.run(running.current && !sheet && !paused), [sheet, paused]);
  useEffect(() => {
    // the space bar, wherever the last click was; on a button somebody got to with the keyboard it is that button's
    const mine = (e: KeyboardEvent) => e.key === ' ' && !document.querySelector('.pg-sheet') && !(e.target as HTMLElement).matches?.('button:focus-visible');
    const down = (e: KeyboardEvent) => {
      if (!mine(e)) return;
      e.preventDefault();
      if (!e.repeat) setPaused((v) => !v);
    };
    const up = (e: KeyboardEvent) => mine(e) && e.preventDefault();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => (window.removeEventListener('keydown', down), window.removeEventListener('keyup', up));
  }, []);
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
    me.hurry = () => ready?.();
    const h = createPlayer(s.lab, 'a', 0);
    stage.current = s;
    h.run(true);
    s.speed(PACE[me.view.pace].run);
    const run = (on: boolean) => ((running.current = on), s.run(on && !me.waits));
    /** Waits as long as your pace says; not while the game is paused or a sheet is open, and no longer when you called a time-out or want the end of the quarter. */
    const nap = async (ms: number, until?: () => boolean) => {
      for (let left = ms; left > 0 && alive.current && !me.called && me.skip === null && !until?.(); ) {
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
    /** What is left of the quarter you don't want to watch, or of this part of it: the clock runs, and the board says how it went. */
    const jump = async (t: State, k: number) => {
      const q = me.skip!, p = t.parts[k], l = t.live!.moments;
      let end = at;
      while (end + 1 < p.to && l[end + 1].quarter <= q) end++;
      const whole = (c: Clock) => (c.quarter < 4 ? c.left : 0), from = at < 0 ? 2880 : whole(l[at]), till = end < 0 ? 2880 : whole(l[end]);
      if (!calm)
        for (let i = 1; i < 14 && alive.current; i++) {
          const left = from + ((till - from) * i) / 14, on = l.findIndex((x) => whole(x) < left && x.quarter < 4);
          at = Math.max(at, Math.min(end, on < 0 ? end : on - 1));
          setNow({ at, t, k, clock: from - till > 20 ? { quarter: Math.min(3, Math.floor((2880 - left) / 720)), left } : undefined });
          await new Promise((r) => window.setTimeout(r, 45));
        }
      if (!alive.current) return;
      at = end;
      setNow({ at, t, k });
      if (end === p.to - 1 && t.phase !== 'over' && t.clock.quarter <= q) return;
      const was = l.filter((x) => x.quarter < q).pop()?.score ?? [0, 0], a = l[at].score[0] - was[0], b = l[at].score[1] - was[1];
      me.skip = null;
      setSkips(false);
      h.horn(false, false);
      told = at;
      say({ text: a === b ? `${quarterName(q)}: ${a}:${b}` : a > b ? `${quarterName(q)}: ${a}:${b} for you` : `${quarterName(q)}: ${b}:${a} for them`, tone: a - b >= 4 ? 'up' : b - a >= 4 ? 'dn' : undefined });
      await nap(HOLD.stretch);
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
      /** On the way to the end of the quarter: is all of this part gone? One trip drawn up in a time-out stays, you said who takes it. */
      const gone = async () => {
        if (me.skip === null || p.last) return false;
        await jump(t, k);
        if (me.skip === null && alive.current) set(at + 1);
        return me.skip !== null;
      };
      for (const i of shown) {
        if (await gone()) break;
        if (stops(t)) return;
        if (i <= at) continue;
        await between(i - 1);
        if (stops(t)) return;
        const x = plan.find((y) => y.i === i);
        await roll(t, k, i - 1);
        if (stops(t)) return;
        if (await gone()) break;
        if (stops(t)) return;
        if (i <= at) continue;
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
      await gone();
      if (stops(t)) return;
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
          me.skip = null;
          await nap(1400);
          if (alive.current) onDone(moves.current);
          return;
        }
        if (t.phase === 'stop') {
          // his time-out: you may use it too, and if you don't the game goes on. On the way to the end of the quarter only the last shot stops you.
          if (me.skip !== null && !drawsUp(t)) {
            moves.current = [...moves.current, { kind: 'plan', plan: t.plans![0] }];
            onMoves?.(moves.current);
            continue;
          }
          me.skip = null;
          setSkips(false);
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
        onMoves?.(moves.current);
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
  const numbers = view.numbers && !wide, words = view.feed && !wide, live0 = at + 1, marks = useMemo(() => (usual && (panel || sheet === 'stats') ? marksOf(match, t, spell, usual, live0) : undefined), [match, t, spell, usual, live0, panel, sheet]);
  const report = useMemo(() => (numbers && usual && at >= spell.from ? reportOf(match, t, part.plans[0], usual, spell.from, at + 1) : null), [match, t, part, usual, at, spell, numbers]);
  const taken: Stop[] = t.stops.filter((s) => s.moment <= part.from), outs = outsLeft(taken, 0, clock), can = !offer && !called && !skips && !part.last && outs > 0 && !(t.phase === 'over' && at >= part.to - 1);
  const feed = [];
  const over = t.phase === 'over' && at >= part.to - 1, quarter = now.clock ? clock.quarter : (live.moments[at + 1]?.quarter ?? t.clock.quarter), pause = () => (buzz(8), setPaused((v) => !v)), skip = () => (buzz(8), (now0.current.skip = quarter), setSkips(true), setPaused(false), now0.current.hurry?.());
  if (words || panel) for (let i = at; i >= 0 && feed.length < 14; i--) if (live.moments[i].play) feed.push({ i, play: live.moments[i].play! });
  const controls = <Controls paused={paused} pace={view.pace} quarter={quarter} skips={skips} onPause={pause} onPace={(pace) => (buzz(8), setPaused(false), onView({ ...view, pace }))} onSkip={!offer && !called && !skips && !part.last && !over ? skip : undefined} />;
  return (
    <main className={cx('pg-play', panel ? 'side' : !numbers && !words && 'bare')}>
      <Bug score={score} when={`${quarterName(clock.quarter)} ${clockOf(clock)}`} rival={rival} />
      {wide && controls}
      <div className="pg-court">
        <div className="pg-floor" ref={box} onClick={pause} />
        {!wide && controls}
        {paused && <p role="status">Paused</p>}
      </div>
      <div className={cx('pg-line', line.tone)} role="status">
        <p key={line.n}>
          <b>{line.text || `Stop ${stopsWhat(part.plans[0], men)}. Play ${playsHow(part.plans[0], men)}.`}</b>
          {line.more && <span>{line.more}</span>}
        </p>
      </div>
      {panel && <LiveStats match={match} live={live} upTo={live0} rival={rival} marks={marks} />}
      {numbers && <Watch plan={part.plans[0]} report={report} men={men} since={spell.from ? whenOf(spell.at) : undefined} />}
      {(words || panel) && (
        <ol className="pg-feed" aria-label="The last plays">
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
          <button type="button" className="btn go" disabled={!can} onClick={() => (buzz(12), (now0.current.called = true), setCalled(true), setPaused(false))}>
            {called ? 'At the whistle' : 'Time-out'} {!called && <small>{outs} left</small>}
          </button>
          {!panel && (
            <button type="button" className="btn line" disabled={at < 0} onClick={() => setSheet('stats')}>
              Stats
            </button>
          )}
          <button type="button" className="btn line" onClick={() => setSheet('view')}>
            View
          </button>
        </div>
      )}
      {sheet === 'view' && <ViewSheet view={view} wide={wide} set={onView} onClose={() => setSheet(null)} onLeave={onLeave} />}
      {sheet === 'stats' && <PlanStats match={match} live={live} upTo={live0} rival={rival} marks={marks} onClose={() => setSheet(null)} />}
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
  const t = stateOf(match, moves), was = t.plans![0], on = t.parts[t.parts.length - 1].fives, foes = theirFive(match, t), theirs = useMemo(() => fiveNow(match, t, 1), [match, t]), here = foes.filter((p) => menOf(theirs).includes(p)), wide = useWide(), auto = useMemo(() => fiveNow(match, t, 0), [match, t]), [mine, setMine] = useState<Lineup>(auto), [subs, setSubs] = useState(false);
  const [plan, setPlan] = useState<Draft>({ ...was, stop: was.defense === 'star' ? was.stop : scorerOf(t, 1, here.length ? here : foes).id, hunt: was.attack === 'hunt' && menOf(theirs).some((p) => p.id === was.hunt) ? was.hunt : weakOf(theirs).id }), [last, setLast] = useState<string>(), draw = drawsUp(t), seen = seenOf(t, t.live!.moments.length), his = t.plans![1];
  const hurts = usual && hurtsLine(match, t, usual), known = [seen.defense !== undefined && defenseSeen(his, men), seen.attack !== undefined && attackSeen(his, men)].filter(Boolean).join('. ').concat(seen.defense === undefined && seen.attack === undefined ? 'Too early to see their plan.' : '.');
  const [stats, setStats] = useState(false), own = t.stops[t.stops.length - 1].side === 0, lead = t.score[0] - t.score[1], trouble = inTrouble(t, menOf(mine)), sub = changes(on[0], mine), moved = !samePlan(plan as Plan, was) || !!last || menOf(mine).some((p, i) => p !== menOf(auto)[i]);
  const all = t.live!.moments.length, spell = useMemo(() => planLog(t, 0).pop()!, [t]), report = useMemo(() => (wide && usual && all > spell.from ? reportOf(match, t, spell.plan, usual, spell.from, all) : null), [match, t, usual, all, spell, wide]), marks = useMemo(() => (usual && stats ? marksOf(match, t, spell, usual, all) : undefined), [match, t, spell, usual, all, stats]);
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
      {stats && <PlanStats match={match} live={t.live!} upTo={all} rival={rival} marks={marks} onClose={() => setStats(false)} />}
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
