import type { ReactNode } from 'react';
import { reachable, ROUNDS, roadsOf, STEPS, type Place, type PlaceKind } from '../engine/runMap';
import { TeamLogo } from '../components/TeamLogo';
import { PLACE } from '../components/runWords';
import { cx } from './frame';

export const SIGN: Record<Exclude<PlaceKind, 'game' | 'hard'>, ReactNode> = {
  market: <path d="M5 9h14l-1.3 10.5H6.3L5 9Zm3.2 0V7a3.8 3.8 0 0 1 7.6 0v2" />,
  camp: <path d="M3 19.5 12 5l9 14.5H3Zm9-6.5-4 6.5h8L12 13Z" />,
  event: <path d="M8.2 9a3.8 3.8 0 1 1 5.6 3.3c-1.2.7-1.8 1.4-1.8 2.7m0 3.4v.4" />,
  boss: <path d="M4 18.5 3 7.5l5 4 4-7 4 7 5-4-1 11H4Z" />,
};
/** A round of The Run: five steps from left to right, the places you can reach next lit up. A tap shows a place; going there is a button of its own. */
export function RunMap({ map, step, lane, walked, picked, onPick }: { map: Place[]; step: number; lane: number; walked: string[]; picked: Place | null; onPick: (p: Place) => void }) {
  const next = reachable(map, step, lane), id = (p: Place) => `${p.step}:${p.lane}`, been = (p: Place) => walked.includes(id(p));
  const x = (p: Place) => ((p.step + 0.5) * 100) / STEPS, y = (p: Place) => ((p.lane + 0.5) * 100) / 3;
  return (
    <div className="rn-map" role="group" aria-label={`Round ${map[0].round} of ${ROUNDS}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {roadsOf(map).map(([a, b]) => (
          <line key={id(a) + id(b)} x1={x(a)} y1={y(a)} x2={x(b)} y2={y(b)} className={cx(been(a) && been(b) && 'been', a.step === step && a.lane === lane && next.includes(b) && 'now', b.step <= step && 'past')} />
        ))}
      </svg>
      {map.map((p) => (
        <button
          key={id(p)}
          type="button"
          className={cx(`k-${p.kind}`, been(p) && 'been', p.step === step && p.lane === lane && 'here', next.includes(p) && 'next', p.step <= step && !been(p) && 'past', picked === p && 'on')}
          style={{ gridColumn: p.step + 1, gridRow: p.lane + 1 }}
          aria-pressed={picked === p}
          onClick={() => onPick(p)}
        >
          <i>{p.kind === 'game' || p.kind === 'hard' ? <TeamLogo name={p.team!} size={40} /> : <svg viewBox="0 0 24 24" aria-hidden>{SIGN[p.kind]}</svg>}</i>
          <span>{p.kind === 'hard' ? 'Hard' : PLACE[p.kind].name}</span>
        </button>
      ))}
    </div>
  );
}
