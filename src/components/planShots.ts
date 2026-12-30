import { whereFrom, type Side, type State } from '../engine/planGame';
import { hashSeed, mulberry32 } from '../engine/rng';

/**
 * Where every shot of the game was taken from (2026-12-27, the user: a small floor beside the plays, with a dot for each of them). The
 * game says who shot, whether it was a three and whether it fell, and in most plays from where; the exact spot within that is drawn by
 * lot, always the same one for the same shot. Added up they are the box score.
 */
export type Zone = 'rim' | 'mid' | 'three';
export interface Shot {
  i: number;
  side: Side;
  /** His place in the roster. */
  k: number;
  zone: Zone;
  made: boolean;
  /** In feet from under the basket: to the right of it, and out from it. */
  x: number;
  y: number;
}
type Live = NonNullable<State['live']>;
type Kind = 'rim' | 'short' | 'mid' | 'corner' | 'three';
const ZONE: Record<Kind, Zone> = { rim: 'rim', short: 'mid', mid: 'mid', corner: 'three', three: 'three' };
/** What the words of a play say about the last shot of it. */
function said(text: string): Kind | null {
  if (/three/.test(text)) return /corner/.test(text) ? 'corner' : 'three';
  if (/hook|floater|short jumper|bank shot/.test(text)) return 'short';
  if (/jumper|fadeaway|long two|turnaround/.test(text)) return 'mid';
  return /dunk|layup|rim|roll|putback|scoop|up-and-under/.test(text) ? 'rim' : null;
}
function spot(kind: Kind, rng: () => number): [number, number] {
  const turn = (from: number, to: number, r: number): [number, number] => {
    const a = ((from + (to - from) * rng()) * Math.PI) / 180;
    return [r * Math.cos(a), r * Math.sin(a)];
  };
  if (kind === 'corner') return [(rng() < 0.5 ? -1 : 1) * (22.6 + rng() * 1.3), -3.5 + rng() * 10.5];
  if (kind === 'three') return turn(24, 156, 24.6 + rng() * 2.6);
  if (kind === 'mid') return turn(12, 168, 12.5 + rng() * 9);
  if (kind === 'short') return turn(20, 160, 8 + rng() * 4);
  // most of them right under it, but with room enough to see each
  return turn(-14, 194, 0.8 + 6 * Math.sqrt(rng()));
}
export function shotsOf(live: Live, seed: string): Shot[] {
  const out: Shot[] = [];
  live.moments.forEach((m, i) => {
    const was = live.moments[i - 1]?.lines;
    for (const side of [0, 1] as const)
      m.lines[side].forEach((l, k) => {
        const b = was?.[side][k], more = (key: 'fga' | 'fgm' | 'tpa' | 'tpm') => l[key] - (b?.[key] ?? 0), n = more('fga');
        if (n < 1) return;
        const rng = mulberry32(hashSeed(`${seed}:spot:${i}:${side}:${k}`)), threes = more('tpa'), three = more('tpm'), two = more('fgm') - three;
        // the words are about his last shot when the play is his, or when it says who blocked him
        const words = m.play && (m.play.side === side ? m.play.text.startsWith(`${live.labels[side][k]} `) : m.play.text.endsWith(` blocks ${live.labels[side][k]}`)) ? said(m.play.text) : null, w = whereFrom(live.players[side][k]);
        for (let j = 0; j < n; j++) {
          const deep = j < threes, made = deep ? j < three : j - threes < two, told = words && ZONE[words] === 'three' === deep && (n === 1 || made) ? words : null;
          const kind: Kind = told ?? (deep ? (rng() < 0.24 ? 'corner' : 'three') : rng() * (w.rim + w.mid) < w.rim ? 'rim' : rng() < 0.3 ? 'short' : 'mid'), [x, y] = spot(kind, rng);
          out.push({ i, side, k, zone: ZONE[kind], made, x, y });
        }
      });
  });
  return out;
}
