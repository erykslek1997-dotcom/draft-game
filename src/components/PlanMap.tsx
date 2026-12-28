import { useMemo, useRef, useState } from 'react';
import type { Plan, Side, State } from '../engine/planGame';
import { cx } from '../night/ui';
import { usIn, type Rival } from './PlanPieces';
import type { Shot, Zone } from './planShots';
import { clockOf, nameOf, quarterName } from './planWords';

type Live = NonNullable<State['live']>;
export const ZONES: [Zone, string][] = [['rim', 'Rim'], ['mid', 'Mid-range'], ['three', 'Threes']];
/** The part of the floor a plan is about: on their half what you take away, on yours where you go. */
export const aimOf = (p: Plan | undefined, side: Side): Zone | null => (!p ? null : side ? (p.defense === 'paint' || p.defense === 'zone23' || p.defense === 'drop' ? 'rim' : p.defense === 'threes' || p.defense === 'zone32' ? 'three' : null) : p.attack === 'inside' ? 'rim' : p.attack === 'threes' ? 'three' : null);
export const SAID: Record<Zone, [string, string]> = { rim: ['scores at the rim', 'misses at the rim'], mid: ['hits a jumper', 'misses a jumper'], three: ['hits a three', 'misses a three'] };

/** Half a floor in feet, the basket on top: a full dot is a basket, an empty one a miss. */
function Half({ live, shots, side, rival, plan, last }: { live: Live; shots: Shot[]; side: Side; rival: Rival; plan?: Plan; last: number }) {
  const [on, setOn] = useState<Shot | null>(null), box = useRef<SVGSVGElement>(null), mine = shots.filter((s) => s.side === side), aim = aimOf(plan, side);
  const of = (z: Zone) => {
    const l = mine.filter((s) => s.zone === z);
    return `${l.filter((s) => s.made).length}/${l.length}`;
  };
  const find = (x: number, y: number) => {
    const r = box.current!.getBoundingClientRect(), k = 50 / r.width, px = (x - r.left) * k - 25, py = (y - r.top) * k - 5.25;
    let best: Shot | null = null, far = 3;
    for (const s of mine) {
      const d = Math.hypot(s.x - px, s.y - py);
      if (d < far) [best, far] = [s, d];
    }
    setOn(best);
  };
  const m = on && live.moments[on.i], dot = (s: Shot, c?: string) => <circle key={`${s.i}.${s.k}.${s.x}`} className={cx(s.made && 'in', c)} cx={25 + s.x} cy={5.25 + s.y} r="0.72" />;
  return (
    <figure className="pg-half">
      <figcaption>
        <b>{side ? `${rival.code} shots` : rival.us ? `${rival.us.code} shots` : 'Your shots'}</b>
        {m && <span>{`${nameOf(live.players[side][on.k])} ${SAID[on.zone][on.made ? 0 : 1]}, ${quarterName(m.quarter)} ${clockOf(m)}`}</span>}
      </figcaption>
      <svg
        ref={box}
        viewBox="0 0 50 34"
        role="img"
        aria-label={`${side ? rival.team : usIn(rival).team}: ${ZONES.map(([z, name]) => `${name} ${of(z)}`).join(', ')}`}
        onPointerDown={(e) => find(e.clientX, e.clientY)}
        onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && find(e.clientX, e.clientY)}
        onPointerLeave={() => setOn(null)}
      >
        {aim === 'rim' && <path className="aim" d="M17 0h16v19H17z" />}
        {aim === 'three' && <path className="aim" fillRule="evenodd" d="M0 0h50v34H0zM3 0v14.200a23.750 23.750 0 0 0 44 0V0z" />}
        <path className="l" d="M3 0v14.200a23.750 23.750 0 0 0 44 0V0M17 0v19h16V0M19 19a6 6 0 0 0 12 0M22 4h6" />
        <circle className="hoop" cx="25" cy="5.250" r="0.750" />
        {mine.filter((s) => !s.made).map((s) => dot(s))}
        {mine.filter((s) => s.made).map((s) => dot(s))}
        {mine.filter((s) => s.i === last).map((s) => <circle key="last" className="last" cx={25 + s.x} cy={5.25 + s.y} r="1.500" />)}
        {on && dot(on, 'on')}
      </svg>
      <dl>
        {ZONES.map(([z, name]) => (
          <div key={z} className={cx(z === aim && 'aim')}>
            <dt>{name}</dt>
            <dd>{of(z)}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}
/** Where everybody shoots from (2026-12-27, the user: beside the plays, so that a plan can be seen working). */
export default function ShotMap({ live, shots, upTo, rival, plan }: { live: Live; shots: Shot[]; upTo: number; rival: Rival; plan?: Plan }) {
  const seen = useMemo(() => shots.filter((s) => s.i < upTo), [shots, upTo]);
  return (
    <div className="pg-map">
      <Half live={live} shots={seen} side={0} rival={rival} plan={plan} last={upTo - 1} />
      <Half live={live} shots={seen} side={1} rival={rival} plan={plan} last={upTo - 1} />
    </div>
  );
}
