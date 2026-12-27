import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onSoundMuted, setSoundMuted, soundMuted } from '../audio/context';
import { callOf } from '../broadcast/calls';
import { castOf, silhouette } from '../broadcast/cast';
import type { Floor } from '../broadcast/floor';
import { happened, planHighlights, rate, type Highlight } from '../broadcast/highlights';
import { createPlayer } from '../broadcast/player';
import { createLab, type Lab } from '../broadcast/stage';
import { headshotUrl } from '../data/headshots';
import { getBodyWeightLbs, getHeightInches } from '../data/heightLookup';
import { drawsUp, outsLeft, stateOf, type Clock, type Match, type Move, type State, type Stop, type Usual } from '../engine/planGame';
import { buzz, cx } from '../night/ui';
import { reducedMotion } from '../settings';
import { Film, Replay, Tape, Top, type Note } from './PlanFeed';
import { Bug, Watch, type Rival } from './PlanPieces';
import { shotsOf } from './planShots';
import PlanStats, { LiveStats } from './PlanStats';
import { clockOf, factOf, looseIn, marksOf, nameOf, planLog, playLine, playsHow, quarterLine, quarterName, reportOf, signalsOf, stopsWhat, tell, whenOf, type Line, type Men } from './planWords';

/** The match with a plan while it runs: every play in words, one after another, until somebody takes a time-out. */

/* ------------------------------ the way you like to watch ------------------------------ */
type Pace = 'slow' | 'normal' | 'fast';
export interface View {
  pace: Pace;
  /** On a phone, the plan in numbers: only for who wants it. */
  numbers: boolean;
  /** On a wide screen, the shots and the whole game in numbers beside the plays. */
  panel: boolean;
}
const VIEW: View = { pace: 'normal', numbers: false, panel: true }, KEY = 'pb-match-view';
/** Is there room for something beside the plays? As the styles have it. */
const WIDE = '(min-width: 1100px)';
export function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const m = window.matchMedia(WIDE), on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}
/** How long everything stays. */
const PACE: Record<Pace, number> = { slow: 1.6, normal: 1, fast: 0.45 };
export function loadView(): View {
  try {
    return { ...VIEW, ...(JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<View>) };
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
          {wide ? (
            <Pick label="Shots and stats beside the plays" value={view.panel ? 1 : 0} of={yes} onPick={(v) => set({ ...view, panel: !!v })} />
          ) : (
            <Pick label="Your plan in numbers" value={view.numbers ? 1 : 0} of={yes} onPick={(v) => set({ ...view, numbers: !!v })} />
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

/* ------------------------------ how it runs ------------------------------ */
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
/** How long a play stays on top, by what it is, and how long he waits for you in his time-out. About three minutes a game. */
const HOLD = { miss: 600, ft: 850, shot: 1050, big: 1700, note: 800, tense: 1.5, word: 2000, quarter: 2600, offer: 10000 };
/** From here on a play is a big one, and the hall is up. */
const BIG = 3.9;
/** A reason your plan gives is said once in so many plays. */
const WHY = 5;
/** The last shot of a close quarter four, or of an overtime, shows itself. */
const LAST = { left: 24, margin: 3 };
const TENSE = { left: 120, margin: 6 };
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
export default function Play({ match, start, rival, men, usual, view, onView, onMoves, onLeave, onStop, onDone }: { match: Match; start: Move[]; rival: Rival; men: Men; usual: Usual | null; view: View; onView: (v: View) => void; onMoves?: (l: Move[]) => void; onLeave?: () => void; onStop: (l: Move[]) => void; onDone: (l: Move[]) => void }) {
  const calm = reducedMotion(), alive = useRef(true), moves = useRef(start), answer = useRef<((v: boolean) => void) | null>(null), [sheet, setSheet] = useState<'view' | 'stats' | null>(null), wide = useWide(), panel = wide && view.panel, [paused, setPaused] = useState(false), [skips, setSkips] = useState(false), [shown, setShown] = useState<Shown | null>(null);
  // what the running game looks at, whatever is drawn
  const run = useRef({ view, usual, waits: false, called: false, skip: null as number | null, moved: 0 }), hall = useRef<ReturnType<typeof createPlayer> | null>(null);
  run.current.view = view;
  run.current.usual = usual;
  run.current.waits = !!sheet || paused || !!shown;
  const [now, setNow] = useState<Now>(() => {
    const t = stateOf(match, start), k = t.parts.length - 1;
    return { at: t.parts[k].from - 1, t, k };
  });
  const [head, setHead] = useState<Head>(() => ({ i: null, text: `Stop ${stopsWhat(now.t.parts[now.k].plans[0], men)}. Play ${playsHow(now.t.parts[now.k].plans[0], men)}.` })), [called, setCalled] = useState(false), [offer, setOffer] = useState(false);
  /** The men as they are drawn, and the plays that can be: looked for once, when somebody could want to see them. */
  const [cast] = useState(() => castOf(now.t.live!, { height: getHeightInches, weight: getBodyWeightLbs, photo: (n) => headshotUrl(n) ?? silhouette() })), lab = useRef<Lab | null>(null);
  const filmOf = useCallback((live: NonNullable<State['live']>, i: number): Highlight | null => {
    const m = live.moments[i], key = `${match.seed}|${i}|${m.left}|${m.play?.text}|${m.score}`, had = films.get(key);
    if (had !== undefined || !happened(live, i)) return had ?? null;
    if (films.size > 600) films.clear();
    lab.current ??= createLab(cast.men([[0, 1, 2, 3, 4], [0, 1, 2, 3, 4]] as Floor), { plain: silhouette() }, { a: CREAM, b: rival.bg });
    const [x] = planHighlights(live, lab.current, { heights: cast.heights, words: (j) => callOf(live, j, ['You', rival.code], cast.names), men: cast.men, part: { from: i, to: i + 1, n: 1, used: drawings, like: () => 20 } });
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
    const me = run.current, first = stateOf(match, moves.current);
    let at = first.parts[first.parts.length - 1].from - 1, why = -WHY;
    const h = createPlayer({} as Lab, 'a', 0), sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
    hall.current = h;
    h.run(true);
    /** Waits as long as your pace says; not while the game is paused or something is open over it, and no longer when you called a time-out or want the end of the quarter. */
    const nap = async (ms: number, until?: () => boolean) => {
      for (let left = ms; (left > 0 || me.waits) && alive.current && !until?.(); ) {
        if (!me.waits && (me.called || me.skip !== null)) return;
        await sleep(40);
        if (!me.waits) left -= 40 / PACE[me.view.pace];
      }
    };
    /** You called it: the game stops at the next whistle. */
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
    /** Is this the last play of its quarter? */
    const ends = (t: State, i: number) => (t.live!.moments[i + 1] ? t.live!.moments[i + 1].quarter > t.live!.moments[i].quarter : t.phase !== 'over' && t.clock.quarter > t.live!.moments[i].quarter);
    const ended = async (t: State) => {
      const q = t.live!.moments[at].quarter, spell = planLog({ parts: t.parts }, 0).pop()!;
      me.skip = null;
      setSkips(false);
      h.horn(false, false);
      setHead({ i: null, ...quarterLine(t.live!, q, me.usual && at > spell.from ? reportOf(match, t, spell.plan, me.usual, spell.from, at + 1) : null) });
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
          setNow({ at, t, k });
          setHead({ i: at, ...tell(l[at].play!.text), more: undefined });
        }
        await sleep(45);
      }
      if (!alive.current) return;
      at = end;
      setNow({ at, t, k });
      if (ends(t, at)) await ended(t);
      else if (t.phase === 'over') me.skip = null;
    };
    const watch = async (t: State) => {
      const k = t.parts.length - 1, p = t.parts[k], live = t.live!, l = live.moments, loose = looseIn(p), news = signalsOf(match, t, k, rival.code), half = p.from + Math.floor((p.to - p.from) * 0.4);
      const close = (i: number) => Math.abs((l[i - 1] ?? l[i]).score[0] - (l[i - 1] ?? l[i]).score[1]);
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
        if (film) {
          await new Promise<void>((done) => setShown({ x: film, live, done, before: p.last ? lastLine(p.last, men, rival) : 'The last shot' }));
          if (!alive.current) return;
          setShown(null);
          me.waits = false;
        }
        at = i;
        me.moved = performance.now();
        setNow({ at, t, k });
        const r = w ? rate(live, w) : 0, got = m.score[0] + m.score[1] > (l[i - 1] ? l[i - 1].score[0] + l[i - 1].score[1] : 0), note = news.filter((x) => x.i === i).pop(), told = w && (w.pts > 0 || w.stop !== null) && i - why >= WHY && !note ? playLine(live, w, p.plans, men, loose) : null;
        if (told && !told.plain) why = i;
        const tone = got ? (m.score[0] > (l[i - 1]?.score[0] ?? 0) ? 'up' : 'dn') : w && w.stop !== null ? (mine ? 'up' : 'dn') : undefined;
        setHead({ i, text: (w && callOf(live, i, ['You', rival.code], cast.names)) || tell(m.play!.text).text, more: note?.text ?? (told && !told.plain ? told.text : factOf(live, i)), tone });
        if (r >= BIG && !film) h.react(tone === 'up' ? 'a' : 'b', Math.min(0.9, r / 9));
        // the next minutes are worked out while a play stands
        if (t.phase === 'on' && i === half) window.setTimeout(() => alive.current && stateOf(match, [...moves.current, { kind: 'on' }]), 60);
        const tense = m.quarter >= 3 && m.left <= TENSE.left && close(i) <= TENSE.margin;
        await nap((m.play!.minor ? HOLD.miss : w?.kind === 'ft' ? HOLD.ft : r >= BIG ? HOLD.big : HOLD.shot) * (tense ? HOLD.tense : 1) + (note ? HOLD.note : 0));
        if (me.skip === null && !me.called && alive.current && ends(t, i)) await ended(t);
      }
      stops(t);
    };
    (async () => {
      await nap(HOLD.word * 0.7);
      while (alive.current) {
        const t = stateOf(match, moves.current);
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
      hall.current = null;
      h.destroy();
    };
    // one stretch between two time-outs, one mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { at, t, k } = now, live = t.live!, part = t.parts[k], x = at >= 0 ? live.moments[at] : null, score: [number, number] = x ? [x.score[0], x.score[1]] : [0, 0], clock: Clock = x ? { quarter: x.quarter, left: x.left } : part.began, upTo = at + 1;
  const spell = useMemo(() => planLog({ parts: t.parts.slice(0, k + 1) }, 0).pop()!, [t, k]), shots = useMemo(() => shotsOf(live, match.seed), [live, match]);
  /** What is worth a line of its own between the plays: what one sees from the bench, and the time-outs. */
  const notes = useMemo(() => {
    const out: Note[] = t.stops.map((s) => ({ i: s.moment - 1, text: `Time-out, ${s.side ? rival.code : 'you'}` }));
    t.parts.forEach((_, j) => signalsOf(match, t, j, rival.code).forEach((n) => out.some((o) => o.text === n.text && n.i - o.i < 40) || out.push(n)));
    return out;
  }, [match, t, rival]);
  const numbers = view.numbers && !wide, marks = useMemo(() => (usual && (panel || sheet === 'stats') ? marksOf(match, t, spell, usual, upTo) : undefined), [match, t, spell, usual, upTo, panel, sheet]);
  const report = useMemo(() => (numbers && usual && at >= spell.from ? reportOf(match, t, part.plans[0], usual, spell.from, upTo) : null), [match, t, part, usual, at, upTo, spell, numbers]);
  const taken: Stop[] = t.stops.filter((s) => s.moment <= part.from), outs = outsLeft(taken, 0, clock), over = t.phase === 'over' && at >= part.to - 1, can = !offer && !called && !skips && !shown && !part.last && outs > 0 && !over;
  const quarter = live.moments[at + 1]?.quarter ?? t.clock.quarter, pause = () => (buzz(8), setPaused((v) => !v)), skip = () => (buzz(8), (run.current.skip = quarter), setSkips(true), setPaused(false));
  /** The list moves while a hand is on its way: a click right after that means the play that stood there. */
  const look = useCallback((i: number) => {
    const late = performance.now() - run.current.moved < 350 && !run.current.waits ? filmOf(live, i - 1) : null, film = late ?? filmOf(live, i);
    if (film) (buzz(8), setShown({ x: film, live }));
  }, [live, filmOf]);
  const isFilm = useCallback((i: number) => !!filmOf(live, i), [live, filmOf]), above = head.i !== null, top = above && !skips ? filmOf(live, head.i!) : null;
  const controls = <Controls paused={paused} pace={view.pace} quarter={quarter} skips={skips} onPause={pause} onPace={(pace) => (buzz(8), setPaused(false), onView({ ...view, pace }))} onSkip={!offer && !called && !skips && !part.last && !over ? skip : undefined} />;
  const m = shown && shown.live.moments[shown.x.i];
  return (
    <main className={cx('pg-play', panel && 'side')}>
      <Bug score={score} when={over ? 'Final' : `${quarterName(clock.quarter)} ${!above && x && quarter > x.quarter ? '0:00' : clockOf(clock)}`} rival={rival} />
      {wide && controls}
      <Top live={live} i={head.i} line={head} rival={rival} paused={paused}>
        {top && (
          <button type="button" className="see" onClick={() => look(head.i!)}>
            <Film /> Watch
          </button>
        )}
      </Top>
      {numbers && <Watch plan={part.plans[0]} report={report} men={men} since={spell.from ? whenOf(spell.at) : undefined} />}
      <Tape live={live} upTo={above ? at : upTo} code={rival.code} notes={notes} films={isFilm} calm={calm || skips} onWatch={look} />
      {panel && <LiveStats match={match} live={live} upTo={upTo} rival={rival} marks={marks} shots={shots} plan={part.plans[0]} />}
      {!wide && controls}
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
          <button type="button" className="btn go" disabled={!can} onClick={() => (buzz(12), (run.current.called = true), setCalled(true), setPaused(false))}>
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
      {sheet === 'stats' && <PlanStats match={match} live={live} upTo={upTo} rival={rival} marks={marks} shots={shots} plan={part.plans[0]} onClose={() => setSheet(null)} />}
      {shown && m && <Replay x={shown.x} when={`${quarterName(m.quarter)} ${clockOf(m)}`} score={[(shown.live.moments[shown.x.i - 1]?.score ?? [0, 0]).join(':'), m.score.join(':')]} colours={{ a: CREAM, b: rival.bg }} before={shown.before} auto={!!shown.done} line={{ text: callOf(shown.live, shown.x.i, ['You', rival.code], cast.names), tone: (shown.x.what.pts ? shown.x.what.side === 0 : shown.x.what.side === 1) ? 'up' : 'dn' }} onClose={shown.done ?? (() => setShown(null))} />}
    </main>
  );
}
function lastLine(l: NonNullable<State['parts'][number]['last']>, men: Men, rival: Rival): string {
  const who = nameOf(men.get(l.pick!)!), two = l.guess && l.guess === l.pick;
  return l.ball ? `${rival.code} ball: ${who}${two ? ', and you have two men there' : ''}` : `Your ball: ${who}${two ? ', and they have two men there' : ''}`;
}
