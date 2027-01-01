import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onSoundMuted, setSoundMuted, soundMuted } from '../audio/context';
import { callOf } from '../broadcast/calls';
import { castOf, silhouette } from '../broadcast/cast';
import { floors, type Floor } from '../broadcast/floor';
import { happened, planHighlights, rate, type Highlight } from '../broadcast/highlights';
import { createPlayer } from '../broadcast/player';
import { createLab, type Lab } from '../broadcast/stage';
import { headshotUrl } from '../data/headshots';
import { getBodyWeightLbs, getHeightInches } from '../data/heightLookup';
import { drawsUp, fiveNow, menOf, outsLeft, stateOf, type Clock, type Match, type Move, type State, type Stop, type Usual } from '../engine/planGame';
import { useBack } from '../night/back';
import { buzz, cx } from '../night/ui';
import { reducedMotion } from '../settings';
import LiveFloor, { type Board } from './LiveFloor';
import { Film, Replay, Tape, Top, type Note } from './PlanFeed';
import { flare, useGround } from '../night/groundMood';
import { Bug, seamOf, usIn, Watch, type Rival } from './PlanPieces';
import { shotsOf } from './planShots';
import PlanStats, { LiveStats } from './PlanStats';
import { useWide } from './useWide';
import type { Told } from './watched';
import { attacksHow, capital, changes, defendsHow, factOf, foulsNow, looseIn, marksOf, nameOf, planLog, playLine, quarterLine, quarterName, reportOf, signalsOf, tell, timeOf, whenOf, type Line, type Men } from './planWords';

/** The match with a plan while it runs: every play in words, one after another, until somebody takes a time-out. */

/* ------------------------------ the way you like to watch ------------------------------ */
/** So many times faster than a real game. At 1 the clock runs as it does in a hall. */
const SPEEDS = [1, 3, 6, 12, 24, 48];
export interface View {
  speed: number;
  /** On a phone, the plan in numbers over the plays instead of the floor: only for who wants it. */
  numbers: boolean;
  /** On a phone, the men on the floor over the plays. */
  floor: boolean;
  /** On a wide screen, the shots and the whole game in numbers beside the plays. */
  panel: boolean;
  /** The play is drawn on the floor while it runs. */
  arrows: boolean;
}
const VIEW: View = { speed: 12, numbers: false, floor: true, panel: true, arrows: true }, KEY = 'pb-match-view';
export function loadView(): View {
  try {
    const v = { ...VIEW, ...(JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<View>) };
    return SPEEDS.includes(v.speed) ? v : { ...v, speed: VIEW.speed };
  } catch {
    return VIEW;
  }
}
export function saveView(v: View) {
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
function ViewSheet({ view, plain, wide, set, onClose, onLeave }: { view: View; /** Nobody has a plan in this one. */ plain: boolean; wide: boolean; set: (v: View) => void; onClose: () => void; onLeave?: () => void }) {
  const box = useRef<HTMLDivElement>(null), [muted, setMuted] = useState(soundMuted), yes: [number, string][] = [[1, 'On'], [0, 'Off']];
  useBack(onClose);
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
          {wide ? (
            <Pick label="The floor and stats beside the plays" value={view.panel ? 1 : 0} of={yes} onPick={(v) => set({ ...view, panel: !!v })} />
          ) : (
            <Pick label="Over the plays" value={view.numbers && !plain ? 'numbers' : view.floor || view.numbers ? 'floor' : 'none'} of={plain ? [['floor', 'The floor'], ['none', 'Nothing']] : [['floor', 'The floor'], ['numbers', 'Your plan'], ['none', 'Nothing']]} onPick={(v) => set({ ...view, floor: v === 'floor', numbers: v === 'numbers' })} />
          )}
          {(wide ? view.panel : view.floor && !(view.numbers && !plain)) && <Pick label="Arrows on the floor" value={view.arrows ? 1 : 0} of={yes} onPick={(v) => set({ ...view, arrows: !!v })} />}
          <Pick label="Sound" value={muted ? 0 : 1} of={yes} onPick={(v) => setSoundMuted(!v)} />
        </div>
        <button type="button" className="btn go" onClick={onClose}>
          Back to the game
        </button>
        {onLeave && (
          <button type="button" className="btn line" onClick={onLeave}>
            {plain ? 'Leave the game' : 'Leave, finish it later'}
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ how it runs ------------------------------ */
/** Stop, go at one of the speeds, or straight to the end of the quarter. */
function Controls({ paused, speed, quarter, skips, onPause, onSpeed, onSkip }: { paused: boolean; speed: number; quarter: number; skips: boolean; onPause: () => void; onSpeed: (v: number) => void; onSkip?: () => void }) {
  return (
    <div className="pg-ctrl" role="group" aria-label="How the game runs">
      <button type="button" className={cx(paused && 'on')} aria-pressed={paused} aria-label={paused ? 'Go on' : 'Pause'} title={paused ? 'Go on (space)' : 'Pause (space)'} onClick={onPause}>
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M7 5h3.600v14H7zM13.400 5H17v14h-3.600z" />
        </svg>
      </button>
      {SPEEDS.map((v) => {
        const says = v === 1 ? 'Real time' : `${v} times faster, about ${48 / v} minute${v === 48 ? '' : 's'} a game`;
        return (
          <button key={v} type="button" className={cx(!paused && !skips && v === speed && 'on')} aria-pressed={v === speed} aria-label={says} title={says} onClick={() => onSpeed(v)}>
            {v}×
          </button>
        );
      })}
      <button type="button" className={cx('skip', skips && 'on')} disabled={!onSkip} onClick={onSkip}>
        <span>End of {quarterName(quarter)}</span>
        <svg viewBox="0 0 18 24" aria-hidden>
          <path d="M2 6l9 6-9 6zM12 6h3.200v12H12z" />
        </svg>
      </button>
    </div>
  );
}
/** Who on the floor has fouls to think about: right over the time-out, so that nobody has to count them. */
function FoulLine({ live, fives, at, rival }: { live: NonNullable<State['live']>; fives: State['parts'][number]['fives']; at: number; rival: Rival }) {
  const all = ([0, 1] as const).map((s) => foulsNow(live, s, floors(live)[at]?.[s] ?? menOf(fives[s]).map((p) => live.players[s].findIndex((q) => q.id === p.id)), at).slice(0, 3));
  if (!all[0].length && !all[1].length) return null;
  return (
    <div className="pg-fouls" role="group" aria-label="Fouls">
      {all.map((l, s) => l.length > 0 && (
        <p key={s} className={cx(s === 1 && 'him')}>
          <span>{s ? `${rival.code} fouls` : rival.us ? `${rival.us.code} fouls` : 'Your fouls'}</span>
          {l.map((x) => (
            <b key={`${x.p.id}${x.n}`} className={cx(x.hot && 'hot')}>
              {nameOf(x.p)} {x.n}
            </b>
          ))}
        </p>
      ))}
    </div>
  );
}
const floorOf = (q: number) => (q < 4 ? (3 - q) * 720 : 0), topOf = (q: number) => (q < 4 ? (4 - q) * 720 : 300);
function Ticker({ board }: { board: Board }) {
  const [text, setText] = useState(() => timeOf(board.c));
  useEffect(() => {
    board.say = setText;
    setText(timeOf(board.c));
    return () => (board.say = undefined);
  }, [board]);
  return <>{text}</>;
}
/** The clock says when the next play comes. A play with more to read holds it back a little: at least so many ms, up to 12 times; the rest is how long he waits for you in his time-out, and in one that nobody called. */
const HOLD = { play: 600, big: 1500, word: 2000, quarter: 2600, offer: 10000, auto: 7000 }, READ = 12;
/** From here on a play is a big one, and the hall is up. */
const BIG = 3.9;
/** A reason your plan gives is said once in so many plays. */
const WHY = 5;
/** The last shot of a close quarter four, or of an overtime, shows itself. */
const LAST = { left: 24, margin: 3 };
/** The end of a close game runs slower. */
const TENSE = { left: 120, margin: 6, slower: 1.5 };
const CREAM = '#ECE6D7';

/** The drawings of the plays that were already looked for: a play is the same one after a time-out. */
const films = new Map<string, Highlight | null>(), drawings = new Map<string, number>();
interface Now {
  /** The moment on the board, and which part of the game is on. */
  at: number;
  t: State;
  k: number;
}
/** What stands on top: a play, or something said between two of them. */
interface Head extends Line {
  i: number | null;
}
interface Shown {
  x: Highlight;
  /** The game it is from: the board may still show the part before. */
  live: NonNullable<State['live']>;
  /** Settled when the last shot was seen. */
  done?: () => void;
  before?: string;
}
export default function Play({ match, wait, decided, start, from, rival, men, usual, view, onView, onMoves, onLeave, onStop, onDone }: { match: Match; /** The tip-off is still on. */ wait?: boolean; /** Nobody coaches this one: it only runs. */ decided?: Told; start: Move[]; /** What the clock said when the game was stopped. */ from?: Clock; rival: Rival; men: Men; usual: Usual | null; view: View; onView: (v: View) => void; onMoves?: (l: Move[]) => void; onLeave?: () => void; onStop: (l: Move[], at: Clock) => void; onDone: (l: Move[]) => void }) {
  const stateAt = (l: Move[]) => (decided ? decided.stateOf(l) : stateOf(match, l)), us = usIn(rival).code;
  const calm = reducedMotion(), alive = useRef(true), moves = useRef(start), answer = useRef<((v: boolean) => void) | null>(null), [sheet, setSheet] = useState<'view' | 'stats' | null>(null), wide = useWide(), panel = wide && view.panel, [paused, setPaused] = useState(false), [skips, setSkips] = useState(false), [shown, setShown] = useState<Shown | null>(null);
  // Back stops the game and asks; the way out lies there too
  useBack(onLeave && (decided ? onLeave : () => setSheet('view')));
  // what the running game looks at, whatever is drawn
  const run = useRef({ view, usual, waits: false, called: false, skip: null as number | null, moved: 0 }), hall = useRef<ReturnType<typeof createPlayer> | null>(null);
  run.current.view = view;
  run.current.usual = usual;
  run.current.waits = !!sheet || paused || !!shown || !!wait;
  const [now, setNow] = useState<Now>(() => {
    const t = stateAt(start), k = t.parts.length - 1;
    return { at: t.parts[k].from - 1, t, k };
  });
  const [board] = useState<Board>(() => ({ c: from ?? now.t.parts[now.k].began }));
  const [head, setHead] = useState<Head>(() => ({ i: null, text: decided ? 'Tip-off' : `${capital(defendsHow(now.t.parts[now.k].plans[0], men))}. ${capital(attacksHow(now.t.parts[now.k].plans[0], men))}.` })), [called, setCalled] = useState(false), [offer, setOffer] = useState(false);
  /** The men as they are drawn, and the plays that can be: looked for once, when somebody could want to see them. */
  const [cast] = useState(() => castOf(now.t.live!, { height: getHeightInches, weight: getBodyWeightLbs, photo: (n) => headshotUrl(n) ?? silhouette() })), lab = useRef<Lab | null>(null);
  const filmOf = useCallback((live: NonNullable<State['live']>, i: number): Highlight | null => {
    const m = live.moments[i], key = `${match.seed}|${i}|${m.left}|${m.play?.text}|${m.score}`, had = films.get(key);
    if (had !== undefined || !happened(live, i)) return had ?? null;
    if (films.size > 600) films.clear();
    lab.current ??= createLab(cast.men([[0, 1, 2, 3, 4], [0, 1, 2, 3, 4]] as Floor), { plain: silhouette() }, { a: CREAM, b: rival.bg });
    const [x] = planHighlights(live, lab.current, { heights: cast.heights, words: (j) => callOf(live, j, [us, rival.code], cast.names), men: cast.men, part: { from: i, to: i + 1, n: 1, used: drawings, like: () => 20 } });
    films.set(key, x ?? null);
    return x ?? null;
  }, [match, cast, rival]);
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
  // a drawn play has a hall of its own
  useEffect(() => hall.current?.run(!shown), [shown]);
  useEffect(() => {
    alive.current = true;
    const me = run.current, first = stateAt(moves.current);
    let at = first.parts[first.parts.length - 1].from - 1, why = -WHY, need = HOLD.word * 0.7;
    const h = createPlayer({} as Lab, 'a', 0), sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
    hall.current = h;
    h.run(true);
    /** Something is said and the clock stands: not while the game is paused or something is open over it, and no longer when you called a time-out or want the end of the quarter. */
    const nap = async (ms: number, until?: () => boolean) => {
      for (let left = ms; (left > 0 || me.waits) && alive.current && !until?.(); ) {
        if (!me.waits && (me.called || me.skip !== null)) return;
        await sleep(40);
        if (!me.waits) left -= 40 * Math.min(2.5, Math.max(1, me.view.speed / READ));
      }
    };
    const tick = (c: Clock) => {
      board.c = c;
      board.say?.(timeOf(c));
    };
    let fresh = true;
    /** The next trip, for the floor. */
    const goes = (t: State, i: number) => {
      const m = t.live!.moments[i], had = board.trip;
      if (had?.i === i && had.live.moments[i].play!.text === m.play!.text) return;
      board.trip = { i, live: t.live!, parts: t.parts, from: board.c.quarter === m.quarter ? board.c.left : topOf(m.quarter), to: Math.max(m.left, floorOf(m.quarter)), fresh: fresh || board.c.quarter !== m.quarter };
      fresh = false;
    };
    /** The clock runs to there, and what stands on top is there long enough to be read. */
    const flow = async (to: Clock, slower = 1) => {
      const end = Math.max(to.left, floorOf(to.quarter));
      if (board.c.quarter !== to.quarter) tick({ quarter: to.quarter, left: topOf(to.quarter) });
      let was = performance.now();
      while (alive.current && (board.c.left > end || need > 0 || me.waits)) {
        if (!me.waits && ((me.called && at >= stateAt(moves.current).parts.slice(-1)[0].from) || me.skip !== null)) return;
        await new Promise((r) => requestAnimationFrame(r));
        const t = performance.now(), ms = Math.min(100, t - was), v = me.view.speed, left = board.c.left - end, wait = need * Math.min(1, READ / v);
        was = t;
        if (me.waits) continue;
        // the men have to get there too
        if (board.takes) ((need = Math.max(need, board.takes * Math.max(1, v / READ))), (board.takes = 0));
        // per second of yours, so many of theirs
        const rate = Math.min(Math.max(1, v / slower), wait > 0 ? (left * 1000) / wait : Infinity);
        need = Math.max(0, need - ms * Math.max(1, v / READ));
        tick({ quarter: to.quarter, left: Math.max(end, board.c.left - (rate * ms) / 1000) });
      }
    };
    /** You called it: the game stops at the next whistle. */
    const stops = (t: State): boolean => {
      if (!me.called || !alive.current) return !alive.current;
      const p = t.parts[t.parts.length - 1], l: Move[] = [...moves.current, { kind: 'timeout', trip: (t.live!.moments[at]?.trip ?? 0) + 1 }];
      if (at < p.from) return false;
      if (stateAt(l).phase !== 'stop') {
        me.called = false;
        setCalled(false);
        return false;
      }
      alive.current = false;
      onStop(l, board.c);
      return true;
    };
    /** Is this the last play of its quarter? */
    const ends = (t: State, i: number) => (t.live!.moments[i + 1] ? t.live!.moments[i + 1].quarter > t.live!.moments[i].quarter : t.phase !== 'over' && t.clock.quarter > t.live!.moments[i].quarter);
    const ended = async (t: State) => {
      const q = t.live!.moments[at].quarter, spell = planLog({ parts: t.parts }, 0).pop()!;
      me.skip = null;
      need = 0;
      setSkips(false);
      tick({ quarter: q, left: floorOf(q) });
      h.horn(false, false);
      setHead({ i: null, ...quarterLine(t.live!, q, me.usual && at > spell.from ? reportOf(match, t, spell.plan, me.usual, spell.from, at + 1) : null, rival.us && [us, rival.code]) });
      await nap(HOLD.quarter);
    };
    /** What is left of the quarter you don't want to watch, or of this part of it: the board runs. */
    const jump = async (t: State, k: number) => {
      const q = me.skip!, p = t.parts[k], l = t.live!.moments;
      let end = at;
      while (end + 1 < p.to && l[end + 1].quarter <= q) end++;
      for (let i = 1, from = at; !calm && i < 12 && alive.current; i++) {
        const to = from + Math.round(((end - from) * i) / 12);
        if (to > at) {
          at = to;
          tick(l[at]);
          setNow({ at, t, k });
          setHead({ i: at, ...tell(l[at].play!.text), more: undefined });
        }
        await sleep(45);
      }
      if (!alive.current) return;
      at = end;
      need = 0;
      if (at >= 0) tick(l[at]);
      setNow({ at, t, k });
      if (ends(t, at)) await ended(t);
      else if (t.phase === 'over') me.skip = null;
    };
    const watch = async (t: State) => {
      const k = t.parts.length - 1, p = t.parts[k], live = t.live!, l = live.moments, loose = looseIn(p), news = decided ? [] : signalsOf(match, t, k, rival.code), half = p.from + Math.floor((p.to - p.from) * 0.4);
      const close = (i: number) => Math.abs((l[i - 1] ?? l[i]).score[0] - (l[i - 1] ?? l[i]).score[1]);
      const slower = (i: number) => (l[i].quarter >= 3 && l[i].left <= TENSE.left && close(i) <= TENSE.margin ? TENSE.slower : 1);
      let last = -1;
      for (let i = p.from; i < p.to; i++) if (l[i].quarter >= 3 && l[i].left <= LAST.left && close(i) <= LAST.margin && !/^(ft|steal)$/.test(happened(live, i)?.kind ?? 'ft')) last = i;
      // only when nothing of that quarter comes after this part
      if (last >= 0 && !p.last && t.phase !== 'over' && l[p.to - 1].quarter === l[last].quarter && t.clock.quarter === l[last].quarter) last = -1;
      setNow({ at, t, k });
      if (p.last) {
        setHead({ i: null, text: lastLine(p.last, men, rival) });
        await nap(HOLD.word);
      }
      while (at < p.to - 1) {
        if (stops(t)) return;
        if (me.skip !== null && !p.last) {
          await jump(t, k);
          continue;
        }
        const i = Math.max(at + 1, p.from), m = l[i], w = happened(live, i), mine = m.play!.side === 0, film = i === last && !calm ? filmOf(live, i) : null;
        goes(t, i);
        // the last shot is still in his hands when you see it
        await flow(film ? { quarter: m.quarter, left: m.left + 4 } : m, slower(i));
        if (!alive.current) return;
        if (me.skip !== null && !p.last) continue;
        if (me.called && at >= p.from) {
          if (stops(t)) return;
          continue;
        }
        if (film) {
          await new Promise<void>((done) => setShown({ x: film, live, done, before: p.last ? lastLine(p.last, men, rival) : 'The last shot' }));
          if (!alive.current) return;
          setShown(null);
          me.waits = false;
        }
        at = i;
        tick({ quarter: m.quarter, left: Math.max(m.left, floorOf(m.quarter)) });
        me.moved = performance.now();
        setNow({ at, t, k });
        const r = w ? rate(live, w) : 0, got = m.score[0] + m.score[1] > (l[i - 1] ? l[i - 1].score[0] + l[i - 1].score[1] : 0), note = news.filter((x) => x.i === i).pop(), told = !decided && w && (w.pts > 0 || w.stop !== null) && i - why >= WHY && !note ? playLine(live, w, p.plans, men, loose) : null;
        if (told && !told.plain) why = i;
        const tone = got ? (m.score[0] > (l[i - 1]?.score[0] ?? 0) ? 'up' : 'dn') : w && w.stop !== null ? (mine ? 'up' : 'dn') : undefined;
        setHead({ i, text: (w && callOf(live, i, [us, rival.code], cast.names)) || tell(m.play!.text).text, more: note?.text ?? (told && !told.plain ? told.text : factOf(live, i)), tone });
        if (note || r >= BIG) flare();
        else if (got && m.score[0] + m.score[1] - (l[i - 1] ? l[i - 1].score[0] + l[i - 1].score[1] : 0) >= 3) flare(0.6);
        if (r >= BIG && !film) h.react(tone === 'up' ? 'a' : 'b', Math.min(0.9, r / 9));
        // the next minutes are worked out while a play stands
        if (t.phase === 'on' && i === half) window.setTimeout(() => alive.current && stateAt([...moves.current, { kind: 'on' }]), 60);
        need = note || r >= BIG || (told && !told.plain) ? HOLD.big : HOLD.play;
        // on to the first play of the next minutes, or to the horn
        const then = i === p.to - 1 && t.phase === 'on' ? stateAt([...moves.current, { kind: 'on' }]) : null, next = then?.live!.moments[p.to];
        if (ends(t, i)) await flow(m);
        else if (next) {
          goes(then!, p.to);
          await flow(next, slower(i));
        }
        if (me.skip === null && !me.called && alive.current && ends(t, i)) await ended(t);
      }
      stops(t);
    };
    (async () => {
      while (alive.current) {
        const t = stateAt(moves.current);
        await watch(t);
        if (!alive.current) return;
        if (t.phase === 'over') {
          h.horn(true, t.score[0] > t.score[1]);
          me.skip = null;
          await nap(1800);
          if (alive.current) onDone(moves.current);
          return;
        }
        if (t.phase === 'stop') {
          // his time-out, or one nobody called: you may use it too, and if you don't the game goes on. On the way to the end of the quarter only the last shot stops you.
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
          await nap(drawsUp(t) ? 2 * HOLD.offer : t.stops[t.stops.length - 1].auto ? HOLD.auto : HOLD.offer, () => yes !== null);
          answer.current = null;
          if (!alive.current) return;
          setOffer(false);
          if (yes) {
            alive.current = false;
            onStop(moves.current, board.c);
            return;
          }
          moves.current = [...moves.current, { kind: 'plan', plan: t.plans![0] }];
          fresh = true;
        } else moves.current = [...moves.current, { kind: 'on' }];
        onMoves?.(moves.current);
      }
    })();
    return () => {
      alive.current = false;
      hall.current = null;
      h.destroy();
    };
    // one stretch between two time-outs, one mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { at, t, k } = now, live = t.live!, part = t.parts[k], plan = decided ? undefined : part.plans[0], x = at >= 0 ? live.moments[at] : null, score: [number, number] = x ? [x.score[0], x.score[1]] : [0, 0], clock: Clock = x ? { quarter: x.quarter, left: x.left } : part.began, upTo = at + 1;
  // the ground behind it: the team in front, and the folds hurry when it is close late
  useGround({ seam: seamOf(rival, score), pace: clock.quarter >= 3 && clock.left <= TENSE.left && Math.abs(score[0] - score[1]) <= TENSE.margin && !(t.phase === 'over' && at >= part.to - 1) ? 2.6 : 1 });
  const spell = useMemo(() => planLog({ parts: t.parts.slice(0, k + 1) }, 0).pop()!, [t, k]), shots = useMemo(() => shotsOf(live, match.seed), [live, match]);
  /** What is worth a line of its own between the plays: what one sees from the bench, and the time-outs. */
  const notes = useMemo(() => {
    const out: Note[] = t.stops.map((s) => ({ i: s.moment - 1, text: s.auto ? 'Automatic time-out' : `Time-out, ${s.side ? rival.code : 'you'}` }));
    // who came in, at the first play they are there for
    t.parts.forEach((p, j) => ([0, 1] as const).forEach((s) => {
      const who = j ? changes(t.parts[j - 1].fives[s], p.fives[s]) : null;
      if (who) out.push({ i: p.from - 1, text: s ? `${rival.code}: ${who}` : rival.us ? `${us}: ${who}` : who, sub: true });
    }));
    if (!decided) t.parts.forEach((_, j) => signalsOf(match, t, j, rival.code).forEach((n) => out.some((o) => o.text === n.text && n.i - o.i < 40) || out.push(n)));
    return out;
  }, [match, decided, t, rival, us]);
  const numbers = view.numbers && !wide && !decided, marks = useMemo(() => (usual && (panel || sheet === 'stats') ? marksOf(match, t, spell, usual, upTo) : undefined), [match, t, spell, usual, upTo, panel, sheet]);
  const report = useMemo(() => (numbers && usual && at >= spell.from ? reportOf(match, t, part.plans[0], usual, spell.from, upTo) : null), [match, t, part, usual, at, upTo, spell, numbers]);
  const taken: Stop[] = t.stops.filter((s) => s.moment <= part.from), outs = outsLeft(taken, 0, clock), over = t.phase === 'over' && at >= part.to - 1, can = !decided && !offer && !called && !skips && !shown && !part.last && outs > 0 && !over;
  /** Whom your assistant sends in after this time-out. */
  const fresh = offer && t.phase === 'stop' ? changes(part.fives[0], fiveNow(match, t, 0)) : null;
  const quarter = live.moments[at + 1]?.quarter ?? t.clock.quarter, pause = () => (buzz(8), setPaused((v) => !v)), skip = () => (buzz(8), (run.current.skip = quarter), setSkips(true), setPaused(false));
  /** The list moves while a hand is on its way: a click right after that means the play that stood there. */
  const look = useCallback((i: number) => {
    const late = performance.now() - run.current.moved < 350 && !run.current.waits ? filmOf(live, i - 1) : null, film = late ?? filmOf(live, i);
    if (film) (buzz(8), setShown({ x: film, live }));
  }, [live, filmOf]);
  const isFilm = useCallback((i: number) => !!filmOf(live, i), [live, filmOf]), above = head.i !== null, top = above && !skips ? filmOf(live, head.i!) : null;
  const controls = <Controls paused={paused} speed={view.speed} quarter={quarter} skips={skips} onPause={pause} onSpeed={(speed) => (buzz(8), setPaused(false), onView({ ...view, speed }))} onSkip={!offer && !called && !skips && !part.last && !over ? skip : undefined} />;
  const floor = (bare: boolean) => <LiveFloor board={board} live={live} shots={shots} upTo={upTo} rival={rival} plan={plan} seed={match.seed} speed={view.speed} still={calm || skips} arrows={view.arrows} bare={bare} />;
  const m = shown && shown.live.moments[shown.x.i];
  return (
    <main className={cx('pg-play', panel && 'side')}>
      <Bug score={score} when={over ? 'Final' : <Ticker board={board} />} rival={rival} />
      {wide && controls}
      <Top live={live} i={head.i} line={head} rival={rival} paused={paused}>
        {top && (
          <button type="button" className="see" onClick={() => look(head.i!)}>
            <Film /> Watch
          </button>
        )}
      </Top>
      {!wide && (view.floor || (decided && view.numbers)) && !numbers && floor(true)}
      {numbers && <Watch plan={part.plans[0]} report={report} men={men} since={spell.from ? whenOf(spell.at) : undefined} />}
      <Tape live={live} upTo={above ? at : upTo} rival={rival} notes={notes} films={isFilm} calm={calm || skips} onWatch={look} />
      {panel && <LiveStats match={match} live={live} upTo={upTo} rival={rival} marks={marks} shots={shots} plan={plan} floor={floor(false)} />}
      {x && !skips && <FoulLine live={live} fives={part.fives} at={at} rival={rival} />}
      {!wide && controls}
      {offer ? (
        <div className="pg-go pg-offer" role="alert">
          <p>
            <b>{t.stops[t.stops.length - 1].auto ? 'Automatic time-out.' : `Time-out, ${rival.team}.`}</b> {drawsUp(t) ? 'They draw up the last shot.' : fresh ? `${fresh}.` : t.stops[t.stops.length - 1].auto ? 'Your five stay in.' : 'You may change something too.'}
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
          {decided ? (
            <button type="button" className="btn go" onClick={() => (buzz(12), onDone(decided.whole))}>
              Final score
            </button>
          ) : (
            <button type="button" className="btn go" disabled={!can} onClick={() => (buzz(12), (run.current.called = true), setCalled(true), setPaused(false))}>
              {called ? 'At the whistle' : 'Time-out'} {!called && <small>{outs} left</small>}
            </button>
          )}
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
      {sheet === 'view' && <ViewSheet view={view} plain={!!decided} wide={wide} set={onView} onClose={() => setSheet(null)} onLeave={onLeave} />}
      {sheet === 'stats' && <PlanStats match={match} live={live} upTo={upTo} rival={rival} marks={marks} shots={shots} plan={plan} onClose={() => setSheet(null)} />}
      {shown && m && <Replay x={shown.x} when={timeOf(m)} score={[(shown.live.moments[shown.x.i - 1]?.score ?? [0, 0]).join(':'), m.score.join(':')]} colours={{ a: CREAM, b: rival.bg }} before={shown.before} auto={!!shown.done} line={{ text: callOf(shown.live, shown.x.i, [us, rival.code], cast.names), tone: (shown.x.what.pts ? shown.x.what.side === 0 : shown.x.what.side === 1) ? 'up' : 'dn' }} onClose={shown.done ?? (() => setShown(null))} />}
    </main>
  );
}
function lastLine(l: NonNullable<State['parts'][number]['last']>, men: Men, rival: Rival): string {
  const who = nameOf(men.get(l.pick!)!), two = l.guess && l.guess === l.pick;
  return l.ball ? `${rival.code} ball: ${who}${two ? ', and you have two men there' : ''}` : `Your ball: ${who}${two ? ', and they have two men there' : ''}`;
}
