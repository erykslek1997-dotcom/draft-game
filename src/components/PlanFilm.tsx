import { useEffect, useRef, useState } from 'react';
import { headshotUrl } from '../data/headshots';
import { buzz } from '../night/frame';
import { cx } from '../night/ui';
import { reducedMotion } from '../settings';
import type { Film, Line, Spot, Who } from './planFilm';
import { nameOf } from './planNames';

/** A step is read in so many ms, and the men run for part of it. */
const READS = 5200, R = 2.45, RIM: Spot = [0, 0];
const WHOS = [0, 1, 2, 3, 4].flatMap((i): Who[] => [`o${i}`, `d${i}`]);
/** From face to face, or to the rim, bent like a coach draws it. */
function wayOf(l: Line, was: Record<Who, Spot>, at: Record<Who, Spot>): string {
  const a = l.kind === 'run' ? was[l.from] : at[l.from], b = l.kind === 'run' ? at[l.from] : l.to ? at[l.to] : RIM, d = Math.max(0.1, Math.hypot(b[0] - a[0], b[1] - a[1])), u: Spot = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], bend = l.bend ?? 0, mid: Spot = [(a[0] + b[0]) / 2 + u[1] * bend, (a[1] + b[1]) / 2 - u[0] * bend];
  const off = (p: Spot, by: number): Spot => ((e) => [p[0] + ((mid[0] - p[0]) / e) * by, p[1] + ((mid[1] - p[1]) / e) * by])(Math.max(0.1, Math.hypot(mid[0] - p[0], mid[1] - p[1]))), p = off(a, R + 0.5), q = off(b, l.kind === 'shot' ? 1.7 : R + 0.9);
  return `M${p.map((v) => v.toFixed(2)).join(' ')}Q${mid.map((v) => v.toFixed(2)).join(' ')} ${q.map((v) => v.toFixed(2)).join(' ')}`;
}
/** Each name where it covers no face and no other name: under him, over him, or beside him. */
function labels(names: Who[], pos: Record<Who, Spot>, film: Film) {
  const taken: [number, number, number, number][] = WHOS.map((w) => [pos[w][0] - R, pos[w][1] - R, pos[w][0] + R, pos[w][1] + R]);
  return names.map((w) => {
    const [x, y] = pos[w], long = nameOf(film.men[w]).length * 1.02, mid = Math.max(-24.5 + long / 2, Math.min(24.5 - long / 2, x));
    const ways = [
      { x: mid, y: y + R + 2.05, side: 'middle' as const, left: mid - long / 2 },
      { x: mid, y: y - R - 0.75, side: 'middle' as const, left: mid - long / 2 },
      { x: x - R - 0.7, y: y + 0.8, side: 'end' as const, left: x - R - 0.7 - long },
      { x: x + R + 0.7, y: y + 0.8, side: 'start' as const, left: x + R + 0.7 },
    ].map((v, i) => {
      const box: [number, number, number, number] = [v.left, v.y - 1.8, v.left + long, v.y + 0.4], out = Math.max(0, -24.6 - box[0]) + Math.max(0, box[2] - 24.6) + Math.max(0, -3.6 - box[1]) + Math.max(0, box[3] - 26.8);
      return { ...v, box, cost: i * 0.3 + 30 * out + taken.reduce((c, t) => c + Math.max(0, Math.min(t[2], box[2]) - Math.max(t[0], box[0])) * Math.max(0, Math.min(t[3], box[3]) - Math.max(t[1], box[1])), 0) };
    });
    const v = ways.reduce((a, b) => (b.cost < a.cost ? b : a));
    taken.push(v.box);
    return { w, ...v };
  });
}
/**
 * The trip step by step, slowly enough to follow (the user: "Animations" that "przeskakują" are the worst of it): it goes on by itself, and
 * a tap on the floor is the next step, or the first one again.
 */
export default function PlanFilm({ film, more, still }: { film: Film; more?: string; /** It waits for a tap. */ still?: boolean }) {
  const [at, setAt] = useState(-1), rests = useRef(still), id = `pf${film.key.replace(/\W/g, '')}`;
  // the men stand there first, and then they go
  useEffect(() => {
    if (at < 0) {
      const t = setTimeout(() => setAt(0), 60);
      return () => clearTimeout(t);
    }
    if (rests.current || reducedMotion() || at >= film.steps.length - 1) return;
    const t = setTimeout(() => setAt(at + 1), READS);
    return () => clearTimeout(t);
  }, [at, film]);
  const k = Math.max(0, at), s = film.steps[k], pos = at < 0 ? film.start : s.at, was = k ? film.steps[k - 1].at : film.start, held = at < 0 ? (film.steps[0].lines.some((l) => l.kind === 'pass') ? film.steps[0].lines[0].from : film.steps[0].ball) : s.ball, ball: Spot = held === 'rim' ? RIM : ((p) => [p[0] + (p[0] > 0 ? -2.3 : 2.3), p[1] + 1.2])(pos[held]), last = k === film.steps.length - 1;
  return (
    <section className="pg-film" aria-label={film.name}>
      <button type="button" className="floor" aria-label={last ? 'Once more' : 'Next step'} onClick={() => (buzz(8), (rests.current = false), setAt(last ? -1 : k + 1))}>
        <svg viewBox="-25 -3.9 50 30.9" preserveAspectRatio="xMidYMin meet" aria-hidden>
          <defs>
            <clipPath id={id}>
              <circle r={R - 0.2} />
            </clipPath>
            <marker id={`${id}a`} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto">
              <path d="M0 0L10 5L0 10z" />
            </marker>
          </defs>
          <path className="l" d="M-22 -5V8.95A23.75 23.75 0 0 0 22 8.95V-5M-8 -5V13.75H8V-5M-6 13.75A6 6 0 0 0 6 13.75M-3 -1.25H3" />
          <circle className="hoop" r="0.95" />
          {s.alone && at >= 0 && <circle key={`${k}r`} className="alone" cx={pos[s.alone][0]} cy={pos[s.alone][1]} r="4.9" />}
          {at >= 0 && s.lines.map((l, i) => <path key={`${k}${i}`} className={cx('way', l.kind)} d={wayOf(l, was, s.at)} markerEnd={`url(#${id}a)`} />)}
          {WHOS.map((w) => {
            const p = film.men[w], src = headshotUrl(p.playerName), yours = (w[0] === 'o') === (film.off === 0);
            return (
              <g key={w} className={cx('man', yours && 'you', !s.names.includes(w) && 'far')} style={{ transform: `translate(${pos[w][0]}px, ${pos[w][1]}px)` }}>
                <circle className="ring" r={R} />
                {src ? <image href={src} x={-R * 1.5} y={-R} width={R * 3} height={R * 2.2} clipPath={`url(#${id})`} /> : <text y="0.75">{p.playerName.split(' ').map((x) => x[0]).join('').slice(0, 2)}</text>}
              </g>
            );
          })}
          <circle className="ball" r="0.95" style={{ transform: `translate(${ball[0]}px, ${ball[1]}px)` }} />
          {at >= 0 &&
            labels(s.names, pos, film).map(({ w, x, y, side }) => (
              <text key={`${k}${w}`} className={cx('name', w === s.alone && 'on')} x={x} y={y} style={{ textAnchor: side }}>
                {nameOf(film.men[w])}
              </text>
            ))}
        </svg>
        {last && <em>Once more</em>}
      </button>
      <div className="says">
        <div className="bars" aria-hidden>
          {film.steps.map((_, i) => (
            <i key={i} className={cx(i <= k && 'on')} />
          ))}
        </div>
        <div key={k} className="tells" aria-live="polite">
          <b>{s.say}</b>
          <p>{s.fact}</p>
        </div>
        <p className="turn">
          <b>{film.turns[0]}</b> {film.turns[1]}
        </p>
        {more && <p className="new">{more}</p>}
      </div>
    </section>
  );
}
