import type { PlayerSpan, Position } from '../data/schema';
import { DEAL_SIZE, lineupShots, scoreLineup, type DailyPool, type Lineup } from './bestFive';
import { STARTER_SLOTS } from './positions';

/**
 * Who sits across the table in Draw Five. The Pro takes the card that makes its five best, out of all that did not come to you. The
 * Rookie plays somebody's first game (2026-12-30, the user: "pierwsza gra powinna być zaprojektowana tak żeby ktoś się nie zraził na
 * początku"): it is called that on the screen, it takes a card from the middle of its hand, and it coaches like a beginner. Over 72
 * first games (`firstBoards.ts`) somebody who picks at random won 71% and lost 4 by 15 or more; against the Pro it was 47% and one in six.
 */
export type RivalLevel = 'rookie' | 'pro';
export const RIVAL: Record<RivalLevel, { name: string; /** Which of its cards it takes: 0 is the best one, 1 the worst. */ rank: number; /** How good the coach is, 0 to 1. */ skill: number }> = {
  rookie: { name: 'Rookie', rank: 0.45, skill: 0.25 },
  pro: { name: 'Pro', rank: 0, skill: 0.6 },
};
/**
 * Its card at `slot`, leaving room for the rest: it counts on the fifth cheapest of the eight for each later position and never goes over
 * the cap. `likes`: cards it would rather have, for the first game's photos.
 */
export function rivalPick({ pool, cap, slot, yours, five, level, likes }: { pool: DailyPool; cap: number; slot: Position; /** The ids that came to you. */ yours: ReadonlySet<string>; five: Lineup; level: RivalLevel; likes?: (p: PlayerSpan) => boolean }): { card: PlayerSpan; hand: PlayerSpan[] } | null {
  const hand = pool.bySlot[slot].filter((c) => !yours.has(c.id));
  if (five[slot] || !hand.length) return null;
  const used = lineupShots(five), reserve = STARTER_SLOTS.filter((s) => s !== slot && !five[s]).reduce((sum, s) => {
    const costs = pool.bySlot[s].map((c) => c.fga).sort((a, b) => a - b);
    return sum + (costs[Math.min(DEAL_SIZE, costs.length - 1)] ?? 0);
  }, 0);
  const fits = hand.filter((c) => used + c.fga + reserve <= cap), liked = likes ? fits.filter(likes) : [], from = liked.length > 1 ? liked : fits;
  const card = from.length ? from.map((c) => ({ c, v: scoreLineup({ ...five, [slot]: c }).composite })).sort((a, b) => b.v - a.v)[Math.round((from.length - 1) * RIVAL[level].rank)].c : [...hand].sort((a, b) => a.fga - b.fga)[0];
  return { card, hand };
}
