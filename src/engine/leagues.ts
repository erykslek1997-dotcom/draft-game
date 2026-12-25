/**
 * 2026-12-25 (the user: more leagues, "można dodać High School, NCAA"; "z czasem coraz bardziej wymagająca"): the ladder an
 * All-Time player climbs. The rivals keep your cap, your rules and your board in every league; what grows is how well they
 * draft. Pure and light: the menu reads it without the engine.
 *
 * `byName`: the chance a pick goes to one of the `wide` best names still out there, no plan behind it; otherwise the GM
 * searches for the best whole team he can still get (leagueAi.ts). `steps`: how long that search is.
 */
export interface League {
  name: string;
  short: string;
  byName: number;
  wide: number;
  steps: number;
  /** One line on the rivals. */
  line: string;
}

export const LEAGUES: readonly League[] = [
  { name: 'High School', short: 'HS', byName: 1, wide: 6, steps: 0, line: 'They draft the names on their bedroom walls.' },
  { name: 'NCAA', short: 'NCAA', byName: 0.94, wide: 6, steps: 300, line: 'Somebody has read about the cap.' },
  { name: 'Overseas', short: 'OVS', byName: 0.87, wide: 6, steps: 400, line: 'Fewer stars, better plans.' },
  { name: 'Summer League', short: 'SUM', byName: 0.79, wide: 6, steps: 500, line: 'Everyone here wants your job.' },
  { name: 'Rookie', short: 'ROOK', byName: 0.71, wide: 5, steps: 700, line: 'The bargains stop falling to you.' },
  { name: 'Starter', short: 'STAR', byName: 0.62, wide: 5, steps: 900, line: 'They fit their fives, not just fill them.' },
  { name: 'All-Star', short: 'ALST', byName: 0.52, wide: 5, steps: 1200, line: 'Reach once and somebody makes you pay.' },
  { name: 'All-League', short: 'ALL', byName: 0.4, wide: 4, steps: 1800, line: 'Every rival has a second plan.' },
  { name: 'MVP', short: 'MVP', byName: 0.24, wide: 4, steps: 2600, line: 'One loose pick is one too many.' },
  { name: 'Hall of Fame', short: 'HOF', byName: 0, wide: 1, steps: 4500, line: 'Fifteen perfect plans against yours.' },
];

export const leagueAt = (n: number): League => LEAGUES[Math.max(1, Math.min(LEAGUES.length, n)) - 1];
