import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerSpan } from '../data/schema';
import type { Night } from '../engine/liveGame';
import type { Match } from '../engine/planGame';
import { buzz, cx } from '../night/ui';
import { manOf, shownOf, tableOf, type Call, type Table } from './planMan';
import { Face } from './PlanPieces';
import { nameOf } from './planWords';

type Zone = 'rim' | 'mid' | 'three';
const ZONES: Zone[] = ['rim', 'mid', 'three'], SPOTS = 26;
/** A place for every shot, in feet on a 50 by 34 half: spread out, and always the same for one man. */
function spotsOf(name: string): Record<Zone, [number, number][]> {
  let n = [...name].reduce((v, c) => (v * 31 + c.charCodeAt(0)) >>> 0, 11);
  const rnd = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32), at = (r: number, a: number): [number, number] => [25 + r * Math.cos(a), 5.25 + r * Math.sin(a)];
  const one: Record<Zone, () => [number, number]> = {
    rim: () => at(2.4 + 5 * Math.sqrt(rnd()), -0.35 + rnd() * (Math.PI + 0.7)),
    mid: () => at(9.5 + 11.5 * rnd(), 0.12 + rnd() * (Math.PI - 0.24)),
    three: () => (rnd() < 0.24 ? [rnd() < 0.5 ? 1.5 : 48.5, 1.6 + 11 * rnd()] : at(25 + 2.6 * rnd(), 0.42 + rnd() * (Math.PI - 0.84))),
  };
  return Object.fromEntries(ZONES.map((z) => {
    const l: [number, number][] = [];
    while (l.length < SPOTS) {
      let best: [number, number] = [25, 12], far = -1;
      for (let k = 0; k < 14; k++) {
        const c = one[z]();
        if (c[0] < 1.5 || c[0] > 48.5 || c[1] < 1.5 || c[1] > 32.4) continue;
        const d = Math.min(99, ...l.map((x) => Math.hypot(x[0] - c[0], x[1] - c[1])));
        if (d > far) [best, far] = [c, d];
      }
      l.push(best);
    }
    return [z, l];
  })) as Record<Zone, [number, number][]>;
}
/** Whole numbers that still add up. */
function whole(l: number[], most?: number[]): number[] {
  const out = l.map(Math.floor), cap = (i: number) => (most ? out[i] < most[i] : true);
  let left = Math.round(l.reduce((a, b) => a + b, 0)) - out.reduce((a, b) => a + b, 0);
  for (const i of l.map((_, k) => k).sort((a, b) => l[b] - out[b] - (l[a] - out[a]))) if (left > 0 && cap(i)) (out[i]++, left--);
  return out;
}
const shotsIn = (x: Night) => {
  const n = whole([x.rim, Math.max(0, x.fga - x.tpa - x.rim), x.tpa]).map((v) => Math.min(SPOTS, v));
  return { n, ins: whole([x.inRim, x.inMid, x.inThree], n).map((v, i) => Math.min(v, n[i])) };
};
/** Every shot of the night as a dot. A dot keeps its place unless the choice moves it: then you see it go. */
function dotsOf(was: Night, now: Night): { z: number; i: number; made: boolean; on: boolean }[] {
  const a = shotsIn(was).n, { n: b, ins } = shotsIn(now), out: { z: number; i: number; on: boolean }[] = [], free: number[] = [];
  a.forEach((n, z) => { for (let i = 0; i < n; i++) (i >= b[z] && free.push(out.length), out.push({ z, i, on: i < b[z] })); });
  b.forEach((n, z) => { for (let i = a[z]; i < n; i++) { const k = free.shift(); if (k == null) out.push({ z, i, on: true }); else out[k] = { z, i, on: true }; } });
  return out.map((d) => ({ ...d, made: d.i < ins[d.z] }));
}
function Floor({ p, was, now }: { p: PlayerSpan; was: Night; now: Night }) {
  const spots = useMemo(() => spotsOf(p.playerName), [p]), l = dotsOf(was, now), all = [...l, ...Array.from({ length: Math.max(0, 40 - l.length) }, () => ({ z: 1, i: 0, made: false, on: false }))], { n, ins } = shotsIn(now);
  return (
    <figure className="pm-floor">
      <svg viewBox="0 0 50 34" role="img" aria-label={`His shots: ${['at the rim', 'from mid-range', 'threes'].map((w, i) => `${n[i]} ${w}, ${ins[i]} go in`).join('; ')}`}>
        <path className="l" d="M3 0v14.200a23.750 23.750 0 0 0 44 0V0M17 0v19h16V0M19 19a6 6 0 0 0 12 0M22 4h6" />
        <circle className="hoop" cx="25" cy="5.250" r="0.750" />
        {all.map((d, k) => (
          <circle key={k} className={cx('d', d.made && 'in', !d.on && 'off')} r="0.95" style={{ transform: `translate(${spots[ZONES[d.z]][d.i][0]}px, ${spots[ZONES[d.z]][d.i][1]}px)` }} />
        ))}
      </svg>
      <figcaption>
        {(['Rim', 'Mid-range', 'Threes'] as const).map((w, i) => (
          <span key={w}>
            {w} <b>{`${ins[i]}/${n[i]}`}</b>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
/** A number that runs to its new value. */
function Count({ v }: { v: number }) {
  const [at, setAt] = useState(v), from = useRef(v);
  useEffect(() => {
    const a = from.current, t0 = performance.now(), slow = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 1 : 420;
    let id = 0;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / slow);
      setAt((from.current = a + (v - a) * (1 - (1 - k) ** 3)));
      if (k < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [v]);
  return <>{Math.round(at)}</>;
}
const r = Math.round;
/** Two of the ten may share a surname: then it is the first name. */
const called = (p: PlayerSpan, all: PlayerSpan[]) => (all.some((x) => x !== p && nameOf(x) === nameOf(p)) ? p.playerName.split(' ')[0] : nameOf(p));
/** More or less of it, and whether you like that. */
function More({ by, good, word }: { by: number; good: boolean; word?: string }) {
  const v = r(by);
  return <em className={cx(v !== 0 && (v > 0 === good ? 'up' : 'down'))}>{v === 0 ? 'same' : `${word ? `${word} ` : ''}${v > 0 ? '+' : '−'}${Math.abs(v)}`}</em>;
}
/** One of the five to choose: his face, his name, and what comes out. */
function Man({ p, all, on, pts, more, good, onClick }: { p: PlayerSpan; all: PlayerSpan[]; on: boolean; pts: number; more?: number; good: boolean; onClick?: () => void }) {
  const inside = (
    <>
      <Face p={p} />
      <span>{called(p, all)}</span>
      <b>{r(pts)}</b>
      {more != null && <More by={more} good={good} />}
    </>
  );
  return onClick ? (
    <button type="button" className={cx('pm-man', on && 'on')} aria-pressed={on} onClick={() => (buzz(8), onClick())}>
      {inside}
    </button>
  ) : (
    <div className={cx('pm-man', on && 'on')}>{inside}</div>
  );
}
function Choice({ on, label, more, good, onClick }: { on: boolean; label: string; more: number | null; good: boolean; onClick: () => void }) {
  return (
    <button type="button" className={cx('pm-call', on && 'on')} aria-pressed={on} onClick={() => (buzz(8), onClick())}>
      <span>{label}</span>
      {more != null && <More by={more} good={good} />}
    </button>
  );
}
function Out({ p, all, now, was, good }: { p: PlayerSpan; all: PlayerSpan[]; now: Night; was: Night; good: boolean }) {
  const { n } = shotsIn(now), l: [string, number][] = [['Shots', n[0] + n[1] + n[2]], ['Threes', n[2]], ['Assists', now.to.reduce((a, b) => a + b, 0)]];
  return (
    <div className="pm-out" aria-live="polite">
      <p>
        <span>{called(p, all)} scores</span>
        <b>
          <Count v={now.pts} />
        </b>
        {r(now.pts - was.pts) !== 0 && <More by={now.pts - was.pts} good={good} />}
      </p>
      <dl>
        {l.map(([k, a]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              <Count v={a} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
/** The one his guard leaves for him: somebody has to take that man, too. */
function Left({ x, all }: { x: ReturnType<typeof shownOf>['left']; all: PlayerSpan[] }) {
  if (!x) return null;
  const v = r(x.more);
  return (
    <p className="pm-left">
      {`That puts ${called(x.by, all)} on ${called(x.p, all)}, who scores ${r(x.pts)}${v ? `, ${Math.abs(v)} ${v > 0 ? 'more' : 'fewer'} than usual` : ''}.`}
    </p>
  );
}

/** What you can do for your man with the ball, and against theirs. */
const CALLS: [[Call, string][], [Call, string][]] = [
  [['star', 'Play through him'], ['inside', 'Go inside'], ['threes', 'Shoot threes'], ['hunt', 'Attack his man']],
  [['paint', 'Guard the paint'], ['threes', 'Guard the threes'], ['star', 'Two men on him'], ['breaks', 'Stop the breaks']],
];
/** With the ball: who has him, what you do about him or for him, and who scores from his passes. */
function Ball({ t }: { t: Table }) {
  const { p, side } = t, all = t.men.flat(), foes = t.men[1 - side], [put, setPut] = useState<PlayerSpan | null>(null), [call, setCall] = useState<Call | null>(null);
  const x = useMemo(() => shownOf(t, p, put, call), [t, p, put, call]), on = useMemo(() => foes.map((d) => ({ d, pts: shownOf(t, p, d, call).now.pts })), [t, p, foes, call]);
  const calls = CALLS[side];
  const base = useMemo(() => shownOf(t, p, put, null).now.pts, [t, p, put]), more = useMemo(() => calls.map(([c]) => shownOf(t, p, put, c).now.pts - base), [t, p, put, calls, base]);
  const good = side === 0, usual = put === null && call === null;
  return (
    <div className="pm-body">
      <div>
        <Out p={p} all={all} now={x.now} was={x.was} good={good} />
        <Floor p={p} was={x.was} now={x.now} />
      </div>
      <div className="pm-side">
        <h3>Who guards him</h3>
        <div className="pm-men">
          {on.map(({ d, pts }) => (
            <Man key={d.id} p={d} all={all} on={d === x.by} pts={pts} good={good} onClick={() => setPut(d === put ? null : d)} />
          ))}
        </div>
        <Left x={x.left} all={all} />
        <h3>{side ? 'Your defense' : 'Your attack'}</h3>
        <div className="pm-calls">
          <Choice on={!call} label="As usual" more={null} good={good} onClick={() => setCall(null)} />
          {calls.map(([c, label], i) => (
            <Choice key={c} on={call === c} label={label} more={more[i]} good={good} onClick={() => setCall(call === c ? null : c)} />
          ))}
        </div>
        <h3>Baskets from his passes</h3>
        <ul className="pm-mates">
          {x.mates.map((k) => (
            <li key={k.p.id}>
              <Face p={k.p} />
              <span>{called(k.p, all)}</span>
              <b>{k.from.toFixed(1)}</b>
              {!usual && <More by={k.more} good={good} word="scores" />}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
/** On defense: whom he has, what that one scores on him, and what the others would allow. */
function Defense({ t }: { t: Table }) {
  const { p, side } = t, all = t.men.flat(), foes = t.men[1 - side], own = t.men[side], [who, setWho] = useState(() => manOf(t, p)), [hunt, setHunt] = useState(false), call = hunt ? 'hunt' : null, good = side === 1;
  const x = useMemo(() => shownOf(t, who, p, call), [t, who, p, call]), on = useMemo(() => foes.map((o) => ({ o, y: shownOf(t, o, p, null) })), [t, foes, p]), others = useMemo(() => own.filter((d) => d !== p).map((d) => ({ d, pts: shownOf(t, who, d, null).now.pts })).sort((a, b) => a.pts - b.pts), [t, own, p, who]);
  const more = useMemo(() => shownOf(t, who, p, 'hunt').now.pts - shownOf(t, who, p, null).now.pts, [t, who, p]);
  return (
    <div className="pm-body">
      <div>
        <Out p={who} all={all} now={x.now} was={x.was} good={good} />
        <Floor key={who.id} p={who} was={x.was} now={x.now} />
      </div>
      <div className="pm-side">
        <h3>{side ? 'If he guards' : 'Put him on'}</h3>
        <div className="pm-men">
          {on.map(({ o, y }) => (
            <Man key={o.id} p={o} all={all} on={o === who} pts={y.now.pts} more={y.now.pts - y.was.pts} good={good} onClick={() => setWho(o)} />
          ))}
        </div>
        <Left x={x.left} all={all} />
        <h3>{side ? 'Your attack' : 'Their attack'}</h3>
        <div className="pm-calls two">
          <Choice on={!hunt} label="As usual" more={null} good={good} onClick={() => setHunt(false)} />
          <Choice on={hunt} label={`${side ? 'You' : 'They'} attack ${called(p, all)}`} more={more} good={good} onClick={() => setHunt(!hunt)} />
        </div>
        <h3>{`Others on ${called(who, all)}`}</h3>
        <div className="pm-men four">
          {others.map(({ d, pts }) => (
            <Man key={d.id} p={d} all={all} on={false} pts={pts} good={good} />
          ))}
        </div>
      </div>
    </div>
  );
}
/**
 * What he means for this match, to try out (2026-12-27, the user: "“in this match” można zrobić bardziej interaktywnie, ciekawie, lepsze
 * wizualnie"): choose who guards him and what your team does, and see his points, every shot of his night, and what the others get from it.
 */
export default function PlayerMatch({ match, p }: { match: Match; p: PlayerSpan }) {
  const t = useMemo(() => tableOf(match, p), [match, p]), [tab, setTab] = useState<'ball' | 'defense'>('ball');
  if (!t) return null;
  return (
    <section className="pm">
      <header>
        <h2>In this match</h2>
        <div className="pg-tabs">
          {([['ball', 'With the ball'], ['defense', 'On defense']] as const).map(([k, label]) => (
            <button key={k} type="button" className={cx(tab === k && 'on')} aria-pressed={tab === k} onClick={() => (buzz(8), setTab(k))}>
              {label}
            </button>
          ))}
        </div>
      </header>
      {t.instead && <p className="pm-left">{`As if he started instead of ${t.instead.playerName}.`}</p>}
      {tab === 'ball' ? <Ball key={p.id} t={t} /> : <Defense key={p.id} t={t} />}
    </section>
  );
}
