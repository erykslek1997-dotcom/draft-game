import type { PlayerSpan } from '../data/schema';
import { draftPool } from '../data/draftPool';
import { primeOf } from './prime';
import { teamsForSpan } from './spanTeams';

/** Old teammates in The Run: two men who really played together in the years on their cards. */
const clubs = new Map<string, Set<string>>();
const clubsOf = (p: PlayerSpan): Set<string> => {
  let c = clubs.get(p.id);
  if (!c) {
    c = new Set(teamsForSpan(p).flatMap((t) => Array.from({ length: t.seasonEnd - t.seasonStart + 1 }, (_, i) => `${t.code}${t.seasonStart + i}`)));
    clubs.set(p.id, c);
  }
  return c;
};
/** They really played together: the same club in a season on both their cards. */
export const mates = (a: PlayerSpan, b: PlayerSpan): boolean => a.playerName !== b.playerName && [...clubsOf(a)].some((c) => clubsOf(b).has(c));
export const duosOf = (men: PlayerSpan[]): [PlayerSpan, PlayerSpan][] => men.flatMap((a, i) => men.slice(i + 1).filter((b) => mates(a, b)).map((b): [PlayerSpan, PlayerSpan] => [a, b]));
/** The men who played with him then, everybody in his best such years. */
export function matesOf(p: PlayerSpan, from = 74): PlayerSpan[] {
  const best = new Map<string, PlayerSpan>();
  for (const q of draftPool) if (primeOf(q) >= from && mates(p, q) && primeOf(q) > (best.has(q.playerName) ? primeOf(best.get(q.playerName)!) : 0)) best.set(q.playerName, q);
  return [...best.values()].sort((a, b) => primeOf(b) - primeOf(a));
}
