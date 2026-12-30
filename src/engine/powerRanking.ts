import type { Team } from './types';
import { buildMatchupCache } from './seasonSimulation';
import { projectMatchup } from './matchup';

/**
 * 2026-12-22 (the user: the rating splits into a pre-season power ranking and the result after the season): the
 * pre-season Power Ranking orders the league by game strength — each team's average expected margin against every
 * other team, the same number the season is played on (`projectMatchup`). Ties keep the input order.
 * 2026-12-24: `strength` is the season's margin, softened when lopsided (`leagueMargin`); the order comes from the raw one,
 * so the places (and the daily scores checked against them) are what they were before that change.
 */
export function powerRanking(teams: Team[]): { team: Team; strength: number; place: number }[] {
  const cache = buildMatchupCache(teams);
  const rows = teams.map((t) => {
    const games = teams.filter((o) => o.id !== t.id).map((o) => projectMatchup(t, o, cache.get(t.id), cache.get(o.id), 'season'));
    const mean = (of: (g: (typeof games)[number]) => number) => games.reduce((a, g) => a + of(g), 0) / Math.max(1, games.length);
    return { team: t, strength: mean((g) => g.marginA), raw: mean((g) => g.rawMarginA) };
  });
  return rows
    .map((r, i) => ({ ...r, i }))
    .sort((a, b) => b.raw - a.raw || a.i - b.i)
    .map((r, k) => ({ team: r.team, strength: r.strength, place: k + 1 }));
}
