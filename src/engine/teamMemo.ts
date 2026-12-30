import type { PlayerSpan } from '../data/schema';
import type { Team } from './types';

/**
 * A team's scores, worked out once (2026-12-29: the result of a draft held a slow phone for three seconds, most of it the same sixteen teams
 * scored six times over). Asked by content: the same men in the same rotation. Only on the site; tests and scripts change the constants on the way.
 */
const MAX_TEAMS = 80;
const numbers = new WeakMap<PlayerSpan, number>();
let men = 0;
const numberOf = (p: PlayerSpan): number => {
  let n = numbers.get(p);
  if (n === undefined) numbers.set(p, (n = ++men));
  return n;
};

export function perTeam<T>(): (team: Team, work: (team: Team) => T) => T {
  const kept = new Map<string, T>();
  return (team, work) => {
    if (!import.meta.env?.PROD) return work(team);
    const key = `${team.id}|${team.roster.map(numberOf).join()}|${JSON.stringify(team.rotation)}`;
    let value = kept.get(key);
    if (value === undefined) {
      value = work(team);
      if (kept.size >= MAX_TEAMS) kept.delete(kept.keys().next().value!);
      kept.set(key, value);
    }
    return value;
  };
}
