/**
 * 2026-09-25, user's ask ("mamy całą historię NBA… można dodać drobne smaczki z dawnych lat"):
 * small, accurate nods to when a player actually played. A stat that didn't exist yet shows as a
 * dash with the reason on hover, instead of a misleading 0.0.
 */
import type { PlayerSpan } from '../data/schema';
import { predatesThreePointLine, stealsBlocksFullyRecorded } from '../engine/era';

export const NOT_YET = '–';
export const THREE_POINT_LINE_NOTE = 'No 3-point line before 1979-80.';
export const STEALS_BLOCKS_NOTE = 'Steals and blocks were not counted before 1973-74.';

export function hadThreePointLine(span: Pick<PlayerSpan, 'spanLabel'>): boolean {
  return !predatesThreePointLine(span.spanLabel);
}

export function hadStealsBlocksRecorded(span: Pick<PlayerSpan, 'spanLabel'>): boolean {
  return stealsBlocksFullyRecorded(span.spanLabel);
}

