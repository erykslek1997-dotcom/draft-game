/**
 * 2026-12-25 (the user: more leagues, "można dodać High School, NCAA"; "z czasem coraz bardziej wymagająca"): the ladder an
 * All-Time player climbs. The rivals keep your cap, your rules and your board in every league; what grows is how well they
 * draft. Pure and light: the menu reads it without the engine.
 *
 * 2026-12-28 (the user: "wyższy poziom trudności na początku"; whoever knows basketball won the old first four leagues every time): the
 * first league drafts as the fifth did, and the rest go up from there. Then High School alone went back down a step: a first draft of the
 * best numbers that fit finished 12th of 16 on average, now 11th (6th with an eye on the caps); a player who knows the game, 2nd.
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
  { name: 'High School', short: 'HS', byName: 0.78, wide: 5, steps: 600, line: 'The rivals go for the big name in 8 picks out of 10.' },
  { name: 'NCAA', short: 'NCAA', byName: 0.66, wide: 5, steps: 800, line: 'The big name goes first in two picks out of three.' },
  { name: 'Overseas', short: 'OVS', byName: 0.62, wide: 5, steps: 950, line: 'A big name in 6 picks out of 10. The rest is planned.' },
  { name: 'Summer League', short: 'SUM', byName: 0.57, wide: 5, steps: 1100, line: 'A big name in a bit more than half the picks.' },
  { name: 'Rookie', short: 'ROOK', byName: 0.52, wide: 5, steps: 1300, line: 'Half the picks are planned, so the cheap good ones go early.' },
  { name: 'Starter', short: 'STAR', byName: 0.46, wide: 5, steps: 1600, line: 'More planned picks than big names.' },
  { name: 'All-Star', short: 'ALST', byName: 0.39, wide: 4, steps: 2000, line: 'Six picks out of 10 are planned.' },
  { name: 'All-League', short: 'ALL', byName: 0.3, wide: 4, steps: 2600, line: 'Seven picks out of 10 are planned.' },
  { name: 'MVP', short: 'MVP', byName: 0.16, wide: 4, steps: 3400, line: 'Only one pick in six is still made for the name.' },
  { name: 'Hall of Fame', short: 'HOF', byName: 0, wide: 1, steps: 4500, line: 'Every rival plans every pick.' },
];

/**
 * 2026-12-30 (the user: "tryb testowy dla siebie gdzie AI jest najlepsze jak może być"; "ogranicza to, że jestem w lidze High School"):
 * off the ladder, for the testing tools only. Nobody drafts to his own taste (leagueAi.ts), the search is over four times as long as in
 * the Hall of Fame (+2 Overall a team on the same boards), every team gets ready for your style (seasonStyle.ts) and no coach
 * misses his best answer (playedGames.ts). Nothing of it counts.
 */
export const BEST_AI = 99;
const BEST: League = { name: 'Best AI (testing)', short: 'TEST', byName: 0, wide: 1, steps: 20000, line: 'Every rival drafts and coaches as well as he can.' };

export const leagueAt = (n: number): League => (n === BEST_AI ? BEST : LEAGUES[Math.max(1, Math.min(LEAGUES.length, n)) - 1]);
