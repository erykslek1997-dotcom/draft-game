import type { AttackFocus, DefenseFocus } from './liveGame';

/**
 * What a team has played it knows (2026-12-28, the user: "w sezonie pokazuje ile każda taktyka daje zgrania"), and some ways to play are
 * made for the season, others for the playoffs ("pewne style są bardziej pod playoffs, inne bardziej pod RS"). Both benches live by it:
 * theirs has played its own way all year.
 */
export interface Practice {
  defense: Partial<Record<DefenseFocus, number>>;
  attack: Partial<Record<AttackFocus, number>>;
}
/** `full`: games until they know it. `worth`: points a hundred trips it then gives them, at each end. `point`: the share of all shots that one of those is. `drill`: what a day at camp gives (The Run). */
export const PRACTICE = { full: 40, worth: 1.5, point: 0.0125, drill: 3 };
export const known = (games = 0) => Math.min(1, games / PRACTICE.full);
/**
 * What a game of the season and one of the playoffs give a way to play or take from it, in points a hundred trips, for both sides. On the
 * floor alone the slow and simple things are always the best; that is how it stays in the playoffs, and in the season the others get their
 * share. The games you don't play yourself have it in `STYLE.par`.
 */
export const SUITS: Record<'season' | 'playoffs', Partial<Record<DefenseFocus | AttackFocus, number>>> = {
  season: { hunt: -1.5, iso: -1.6, pick: -0.9, move: 2.6, inside: 1, threes: 1.6, man: -1, switch: -0.5, zone23: 1.5, zone32: 1, zone131: 1.2, scramble: 1 },
  playoffs: { hunt: -0.1, iso: -0.5, pick: 0.3, move: 1.6, inside: 1.2, threes: 1, glass: -1.6 },
};
/** Where each of them is at home; the others do as well here as there. */
export const HOME_IN: Partial<Record<DefenseFocus | AttackFocus, 'season' | 'playoffs'>> = { move: 'season', threes: 'season', glass: 'season', iso: 'playoffs', pick: 'playoffs', hunt: 'playoffs', man: 'playoffs', switch: 'playoffs', zone23: 'season', zone32: 'season', zone131: 'season', scramble: 'season' };
