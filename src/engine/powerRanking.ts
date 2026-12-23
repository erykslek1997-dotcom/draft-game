import type { Team } from './types';
import { buildMatchupCache } from './seasonSimulation';
import { projectMatchup } from './matchup';

/**
 * 2026-12-22 (the user: the rating splits into a pre-season power ranking and the result after the season): the
 * pre-season Power Ranking orders the league by game strength — each team's average expected margin against every
 * other team, the same number the season is played on (`projectMatchup`). Ties keep the input order.
 */
export function powerRanking(teams: Team[]): { team: Team; strength: number; place: number }[] {
  const cache = buildMatchupCache(teams);
  const rows = teams.map((t) => ({
    team: t,
    strength: teams.filter((o) => o.id !== t.id).reduce((a, o) => a + projectMatchup(t, o, cache.get(t.id), cache.get(o.id), 'season').marginA, 0) / Math.max(1, teams.length - 1),
  }));
  return rows
    .map((r, i) => ({ ...r, i }))
    .sort((a, b) => b.strength - a.strength || a.i - b.i)
    .map((r, k) => ({ team: r.team, strength: r.strength, place: k + 1 }));
}
