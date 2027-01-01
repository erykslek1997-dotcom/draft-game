/**
 * The cards and the game of the film for somebody's first visit (`night/FirstFilm.tsx`), written down so that it starts before the player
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
  /** The three of the first page: his PRIME from his first seasons to his best ones. */
  climb?: [string, number][];
}
export const FILM_FIVE: FilmCard[] = [
  { id: 'curryst01-cw-2015-2016', name: 'Stephen Curry', short: 'Curry', years: '2014-16', team: 'GSW', colour: '#1D428A', pos: 'PG', prime: 98, letters: ['A+', 'C+', 'S', 'C-', 'A-'], caps: 18.5, pts: 38, climb: [['2009-11', 81], ['2010-12', 79], ['2011-13', 83], ['2012-14', 88], ['2013-15', 93], ['2014-16', 98]] },
  { id: 'jordami01-cw-1991-1992', name: 'Michael Jordan', short: 'Jordan', years: '1990-92', team: 'CHI', colour: '#CE1141', pos: 'SG', prime: 102, letters: ['A+', 'A+', 'B', 'C', 'B-'], caps: 22.6, pts: 29, climb: [['1986-88', 98], ['1987-89', 99], ['1988-90', 97], ['1989-91', 100], ['1990-92', 102]] },
  { id: 'pippen-94-96', name: 'Scottie Pippen', short: 'Pippen', years: '1994-96', team: 'CHI', colour: '#CE1141', pos: 'SF', prime: 93, letters: ['A-', 'A+', 'B', 'C+', 'B-'], caps: 16.3, pts: 11 },
  { id: 'jamesle01-cw-2013-2014', name: 'LeBron James', short: 'LeBron', years: '2012-14', team: 'MIA', colour: '#98002E', pos: 'PF', prime: 101, letters: ['S', 'B+', 'A', 'C+', 'B+'], caps: 17.7, pts: 28, climb: [['2003-05', 86], ['2004-06', 89], ['2005-07', 91], ['2006-08', 94], ['2007-09', 95], ['2008-10', 96], ['2009-11', 94], ['2010-12', 94], ['2011-13', 100], ['2012-14', 101]] },
  { id: 'wallace-b', name: 'Ben Wallace', short: 'Wallace', years: '2002-04', team: 'DET', colour: '#1D42BA', pos: 'C', prime: 86, letters: ['C-', 'A+', 'F', 'A', 'F'], caps: 7.7, pts: 10 },
];
/**
 * Their game against Nash, Bryant, Leonard, Nowitzki and Russell, played by the game's own engine (`scripts/recordFirstFilm.ts`): the score
 * after each quarter, and before the last shot, which is in `night/filmPlay.json`.
 */
export const FILM_GAME: [number, number][] = [[0, 0], [25, 33], [60, 60], [88, 83], [116, 115]];
export const FILM_BEFORE: [number, number] = [113, 115];
/**
 * A page of The Collection at the end: who is in which pocket, his PRIME and his colours. A phone has room for the first twenty. `FILM_OWN` is
 * who comes in when: the five of the game, then the men of the other three modes.
 */
export const FILM_WALL: [string, number, string][] = [
  ['Stephen Curry', 98, '#1D428A'],
  ['Nikola Jokic', 97, '#0E2240'],
  ['Larry Bird', 98, '#007A33'],
  ['Dwight Howard', 92, '#0077C0'],
  ['Scottie Pippen', 93, '#CE1141'],
  ['Allen Iverson', 91, '#006BB6'],
  ['Giannis Antetokounmpo', 98, '#00471B'],
  ['Michael Jordan', 102, '#CE1141'],
  ['Tim Duncan', 96, '#000000'],
  ['Chris Paul', 92, '#C8102E'],
  ["Shaquille O'Neal", 99, '#552583'],
  ['Reggie Miller', 86, '#002D62'],
  ['Kobe Bryant', 95, '#552583'],
  ['LeBron James', 101, '#98002E'],
  ['Hakeem Olajuwon', 97, '#CE1141'],
  ['Kevin Garnett', 94, '#0C2340'],
  ['Magic Johnson', 95, '#552583'],
  ['Luka Doncic', 92, '#00538C'],
  ['Ben Wallace', 86, '#1D42BA'],
  ['Dwyane Wade', 93, '#98002E'],
  ['Karl Malone', 94, '#002B5C'],
  ['Kevin Durant', 95, '#007AC1'],
  ['Gary Payton', 91, '#00653A'],
  ['Julius Erving', 95, '#006BB6'],
  ['Dominique Wilkins', 89, '#C8102E'],
  ['John Stockton', 93, '#5B2B82'],
  ['Charles Barkley', 93, '#1D1160'],
  ['Ray Allen', 85, '#007A33'],
  ['Patrick Ewing', 91, '#006BB6'],
  ['Kareem Abdul-Jabbar', 96, '#552583'],
];
export const FILM_OWN = [[0, 7, 4, 13, 18], [2, 10, 22], [6, 14, 9, 21, 25], [1, 16, 19, 23, 28]];
/** And the one nobody drafts: his night has a card of its own. `need`: what he has to score for you. */
export const FILM_STAR = { at: 12, prime: 124, big: '81 points', sub: 'January 22, 2006', need: 50 };
