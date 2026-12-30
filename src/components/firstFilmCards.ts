/**
 * The six cards and the game of the film for somebody's first visit (`night/FirstFilm.tsx`), written down so that it starts before the player
 * data is here. `scripts/testFirstFilm.ts` says when one of them is no longer what the game has.
 */
export interface FilmCard {
  id: string;
  name: string;
  short: string;
  years: string;
  team: string;
  colour: string;
  pos: string;
  prime: number;
  /** OFF, DEF, SHT, REB, PLY */
  letters: [string, string, string, string, string];
  caps: number;
  /** What he scores in the game at the end. */
  pts: number;
}
export const FILM_FIVE: FilmCard[] = [
  { id: 'curryst01-cw-2015-2016', name: 'Stephen Curry', short: 'Curry', years: '2014-16', team: 'GSW', colour: '#1D428A', pos: 'PG', prime: 98, letters: ['A+', 'C+', 'S', 'B', 'B-'], caps: 18.5, pts: 43 },
  { id: 'jordami01-cw-1991-1992', name: 'Michael Jordan', short: 'Jordan', years: '1990-92', team: 'CHI', colour: '#CE1141', pos: 'SG', prime: 102, letters: ['A+', 'A+', 'B', 'B+', 'B+'], caps: 22.6, pts: 26 },
  { id: 'pippen-94-96', name: 'Scottie Pippen', short: 'Pippen', years: '1994-96', team: 'CHI', colour: '#CE1141', pos: 'SF', prime: 93, letters: ['A-', 'A+', 'B', 'B', 'B+'], caps: 16.3, pts: 17 },
  { id: 'jamesle01-cw-2013-2014', name: 'LeBron James', short: 'LeBron', years: '2012-14', team: 'MIA', colour: '#98002E', pos: 'PF', prime: 101, letters: ['S', 'B+', 'A', 'D-', 'A+'], caps: 17.7, pts: 28 },
  { id: 'wallace-b', name: 'Ben Wallace', short: 'Wallace', years: '2002-04', team: 'DET', colour: '#1D42BA', pos: 'C', prime: 86, letters: ['C-', 'A+', 'F', 'B', 'D'], caps: 7.7, pts: 5 },
];
/** The center they can't pay for. */
export const FILM_SHAQ: FilmCard = { id: 'shaq-99-01', name: "Shaquille O'Neal", short: 'Shaq', years: '1999-01', team: 'LAL', colour: '#552583', pos: 'C', prime: 99, letters: ['A+', 'A-', 'F', 'B-', 'A-'], caps: 20.2, pts: 0 };
export const FILM_CAP = 83;
/**
 * Their game against Nash, Bryant, Leonard, Nowitzki and Russell, played by the game's own engine (`scripts/recordFirstFilm.ts`): the score
 * after each quarter, and before the last shot, which is in `night/filmPlay.json`.
 */
export const FILM_GAME: [number, number][] = [[0, 0], [32, 24], [65, 64], [90, 84], [119, 118]];
export const FILM_BEFORE: [number, number] = [117, 118];
