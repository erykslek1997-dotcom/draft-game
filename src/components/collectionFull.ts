import type { PlayerSpan } from '../data/schema';
import type { BestNight, Mine } from './collection';
import { cardsOf, collectionPool, NIGHT_FROM } from './collectionCards';

/**
 * The preview only (2027-01-01, the user: "uzupełnij mi całą kolekcję do podglądu"): The Collection as it looks when every card is
 * yours, to go through them all. Nothing is written down, so what you draft in the preview still counts from nothing underneath;
 * the nights and the counts of men you never had are made up from their seasons.
 */
const SINCE = '2027-01-01';
function night(p: PlayerSpan): BestNight {
  const b = p.box, reb = Math.round(b.rpg * 1.4), ast = Math.round(b.apg * 1.4), stl = Math.round((b.spg ?? 0) + 1), blk = Math.round((b.bpg ?? 0) + 1);
  const worth = (pts: number) => Math.round((0.82 * pts + 0.4 * reb + 0.7 * ast + stl + 0.7 * blk - 3) * 10) / 10;
  let pts = Math.round(b.ppg * 1.25 + 8);
  while (worth(pts) < NIGHT_FROM) pts++;
  return [pts, reb, ast, stl, blk, worth(pts), SINCE];
}
export function everything(men: Record<string, Mine>): Record<string, Mine> {
  return Object.fromEntries(
    collectionPool.map((p) => {
      const real = men[p.playerName], b = real?.b && real.b[5] >= NIGHT_FROM ? real.b : night(p);
      const x = Object.fromEntries(cardsOf(p).flatMap((c) => (c.kind === 'regular' ? [] : [[c.key, SINCE]])));
      return [p.playerName, { ...(real ?? { d: SINCE, n: 10, w: 6, t: 1 }), b, x: { ...x, ...real?.x } }];
    }),
  );
}
