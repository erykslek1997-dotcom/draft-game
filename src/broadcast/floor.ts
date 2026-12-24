import type { GameMoment, LiveGameResult } from '../engine/liveGame';

/** The five on the floor for each side, as places in the roster, PG to C. */
export type Floor = [number[], number[]];

const known = new WeakMap<GameMoment[], (Floor | null)[]>();

/** Who was on the floor at every moment of the game: the men whose minutes grew on that trip. Free
 * throws and a heave at the buzzer take no time, so the five from the trip before is still out there.
 * `null` when the game doesn't show exactly five. The roster is listed slot by slot, so its own order
 * already runs from the point guard to the center. */
export function floors(game: Pick<LiveGameResult, 'moments'>): (Floor | null)[] {
  const kept = known.get(game.moments);
  if (kept) return kept;
  let last: Floor | null = null;
  const all = game.moments.map((m, i) => {
    const before = i > 0 ? game.moments[i - 1].lines : null;
    const on = ([0, 1] as const).map((side) => m.lines[side].flatMap((l, k) => (l.min > (before ? before[side][k].min : 0) + 1e-9 ? [k] : []))) as Floor;
    if (on[0].length || on[1].length) last = on[0].length === 5 && on[1].length === 5 ? on : null;
    return last;
  });
  known.set(game.moments, all);
  return all;
}

export const sameFloor = (a: Floor | null, b: Floor | null) => Boolean(a && b && a.every((five, side) => five.every((k, j) => k === b[side][j])));
