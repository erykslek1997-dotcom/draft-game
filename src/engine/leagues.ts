/**
 * 2026-12-25 (the user: more leagues, "można dodać High School, NCAA"; "z czasem coraz bardziej wymagająca"): the ladder an
 * All-Time player climbs. The rivals keep your cap, your rules and your board in every league; what grows is how well they
 * draft. Pure and light: the menu reads it without the engine.
 *
 * 2026-12-28 (the user: "wyższy poziom trudności na początku"; whoever knows basketball won the old first four leagues every time): the
 * first league drafts as the fifth did, and the rest go up from there. Then High School alone went back down a step: a first draft of the
 * best numbers that fit finished 12th of 16 on average, now 11th (6th with an eye on the caps); a player who knows the game, 2nd.
 *
 * 2026-12-31 (the user: the lower leagues "bardziej pod common knowledge i 'ładnie' wizualnie"): `fame` came in and the first three leagues' GMs
 * of a ten go by the name more often. Twelve drafts each: a first draft finishes 10th, 13th, 14th, 13th on average in the first four
 * leagues, a player who knows the game 2nd, 1st, 3rd, 5th or 6th. The same evening's ratings (men with few minutes came down, so a
 * layman's cheap bench did too) sent him to 12th or 13th in High School; with every pick of a ten there made by the name he is 10th again
 * (48 drafts, `ten` 0.9 → 1).
 *
 * `byName`: the chance a pick goes to one of the `wide` best names still out there, no plan behind it; otherwise the GM
 * searches for the best whole team he can still get (leagueAi.ts). `steps`: how long that search is.
 */
export interface League {
  name: string;
  short: string;
  /** How much the rivals draft like a fan: the names everybody knows, in the years they are known for (fame.ts). 0: by strength alone. */
  fame: number;
  byName: number;
  wide: number;
  /** `byName` and `wide` for a ten (the All-Time Draft) where they differ from the fives' (Mini Draft, Duel, Draw Five, The Run). */
  ten?: [byName: number, wide: number];
  steps: number;
  /** One line on the rivals. */
  line: string;
}

export const LEAGUES: readonly League[] = [
  { name: 'High School', short: 'HS', fame: 1, byName: 0.78, wide: 5, ten: [1, 8], steps: 600, line: 'They draft the names from their bedroom posters.' },
  { name: 'NCAA', short: 'NCAA', fame: 0.9, byName: 0.66, wide: 5, ten: [0.8, 7], steps: 800, line: 'Still the posters, with a clever pick now and then.' },
  { name: 'Overseas', short: 'OVS', fame: 0.8, byName: 0.62, wide: 5, ten: [0.68, 6], steps: 950, line: 'Two picks out of three go to a big name. The third one hurts.' },
  { name: 'Summer League', short: 'SUM', fame: 0.7, byName: 0.57, wide: 5, steps: 1100, line: 'Nearly half the picks have a plan behind them.' },
  { name: 'Rookie', short: 'ROOK', fame: 0.55, byName: 0.52, wide: 5, steps: 1300, line: 'Half the picks are planned. Your favorite bargains don’t last.' },
  { name: 'Starter', short: 'STAR', fame: 0.42, byName: 0.46, wide: 5, steps: 1600, line: 'They’ve done their homework. Most of it.' },
  { name: 'All-Star', short: 'ALST', fame: 0.3, byName: 0.39, wide: 4, steps: 2000, line: 'Six picks out of 10 are planned, and some of them were yours.' },
  { name: 'All-League', short: 'ALL', fame: 0.18, byName: 0.3, wide: 4, steps: 2600, line: 'Seven picks out of 10 come straight from the war room.' },
  { name: 'MVP', short: 'MVP', fame: 0.08, byName: 0.16, wide: 4, steps: 3400, line: 'One pick in six still comes from the heart. The rest is ice cold.' },
  { name: 'Hall of Fame', short: 'HOF', fame: 0, byName: 0, wide: 1, steps: 4500, line: 'Every rival plans every pick. Nobody here makes you a gift.' },
];

/**
 * 2026-12-30 (the user: "tryb testowy dla siebie gdzie AI jest najlepsze jak może być"; "ogranicza to, że jestem w lidze High School"):
 * off the ladder, for the testing tools only. Nobody drafts to his own taste (leagueAi.ts), the search is over four times as long as in
 * the Hall of Fame (+2 Overall a team on the same boards), every team gets ready for your style (seasonStyle.ts) and no coach
 * misses his best answer (playedGames.ts). Nothing of it counts.
 */
export const BEST_AI = 99;
const BEST: League = { name: 'Best AI (testing)', short: 'TEST', fame: 0, byName: 0, wide: 1, steps: 20000, line: 'Every rival drafts and coaches as well as he can.' };

export const leagueAt = (n: number): League => (n === BEST_AI ? BEST : LEAGUES[Math.max(1, Math.min(LEAGUES.length, n)) - 1]);
