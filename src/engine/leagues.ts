/**
 * 2026-12-25 (the user: more leagues, "można dodać High School, NCAA"; "z czasem coraz bardziej wymagająca"): the ladder an
 * All-Time player climbs. The rivals keep your cap, your rules and your board in every league; what grows is how well they
 * draft. Pure and light: the menu reads it without the engine.
 *
 * 2026-12-28 (the user: "wyższy poziom trudności na początku"; whoever knows basketball won the old first four leagues every time): the
 * first league drafts as the fifth did, and the rest go up from there.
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
  { name: 'High School', short: 'HS', byName: 0.7, wide: 5, steps: 700, line: 'They draft the names on their bedroom walls.' },
  { name: 'NCAA', short: 'NCAA', byName: 0.66, wide: 5, steps: 800, line: 'Somebody has read about the cap.' },
  { name: 'Overseas', short: 'OVS', byName: 0.62, wide: 5, steps: 950, line: 'Fewer stars, better plans.' },
  { name: 'Summer League', short: 'SUM', byName: 0.57, wide: 5, steps: 1100, line: 'Everyone here wants your job.' },
  { name: 'Rookie', short: 'ROOK', byName: 0.52, wide: 5, steps: 1300, line: 'The bargains stop falling to you.' },
  { name: 'Starter', short: 'STAR', byName: 0.46, wide: 5, steps: 1600, line: 'They fit their fives, not just fill them.' },
  { name: 'All-Star', short: 'ALST', byName: 0.39, wide: 4, steps: 2000, line: 'Reach once and somebody makes you pay.' },
  { name: 'All-League', short: 'ALL', byName: 0.3, wide: 4, steps: 2600, line: 'Every rival has a second plan.' },
  { name: 'MVP', short: 'MVP', byName: 0.16, wide: 4, steps: 3400, line: 'One loose pick is one too many.' },
  { name: 'Hall of Fame', short: 'HOF', byName: 0, wide: 1, steps: 4500, line: 'Fifteen perfect plans against yours.' },
];

export const leagueAt = (n: number): League => LEAGUES[Math.max(1, Math.min(LEAGUES.length, n)) - 1];
