import type { PlayerSpan } from '../data/schema';
import type { Lineup } from './bestFive';
import { STARTER_SLOTS } from './positions';
import { primeOf } from './prime';
import { defenseRating, playmakingRating, ratingGrade, reboundingRating, shootingGrade } from './ratingScale';
import { teamsForSpan } from './spanTeams';
import type { RunRival } from './run';

/** The Run's coaches: three chairs, each worth points to a certain kind of five. What you hire decides who you look for. */
export const CHAIRS = 3;
export interface StaffSees {
  five: Lineup;
  bench: PlayerSpan[];
  /** Your cap, for the ones who care whose is bigger. */
  cap: number;
  rival?: RunRival;
}
export interface Coach {
  id: string;
  name: string;
  /** What he does, in one line. */
  line: string;
  /** What he takes off your cap at the market. */
  cost: number;
  /** Points a game; without it he changes a rule (`runState.ts` and `runNight.ts` ask for him by id). */
  points?: (s: StaffSees) => number;
}
/** The decade a span belongs to: the one its middle season is in. */
export const decadeOf = (p: PlayerSpan): number => Math.floor((Number(p.spanLabel.slice(0, 4)) + 1) / 10) * 10;
export const LETTERS = ['F', 'D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S'];
/** At this letter or better. */
export const atLeast = (value: number, letter: string): boolean => LETTERS.indexOf(ratingGrade(value)) >= LETTERS.indexOf(letter);
export const shoots = (p: PlayerSpan) => LETTERS.indexOf(shootingGrade(p));
const men = (five: Lineup) => STARTER_SLOTS.map((s) => five[s]).filter((p): p is PlayerSpan => Boolean(p));
const each = (ok: (p: PlayerSpan) => boolean, worth: number) => ({ five }: StaffSees) => men(five).filter(ok).length * worth;
const when = (ok: (s: StaffSees) => boolean, worth: number) => (s: StaffSees) => (ok(s) ? worth : 0);
const decade = (d: number, name: string): Coach => ({ id: `d${d}`, name, line: `+1 for every starter from the ${d === 2000 ? '2000s' : `${d}s`}.`, cost: 3, points: each((p) => decadeOf(p) === d, 1) });

export const COACHES: Coach[] = [
  decade(1970, 'The Seventies Man'),
  decade(1980, 'Mister Eighties'),
  decade(1990, 'The Nineties Kid'),
  decade(2000, 'The Millennial'),
  decade(2010, 'The Pace Setter'),
  { id: 'shot', name: 'The Shot Doctor', line: '+4 when three starters shoot B+ or better.', cost: 4, points: when(({ five }) => men(five).filter((p) => shoots(p) >= LETTERS.indexOf('B+')).length >= 3, 4) },
  { id: 'brick', name: 'The Bricklayer', line: '+1 for every starter who defends at A- or better.', cost: 4, points: each((p) => atLeast(defenseRating(p), 'A-'), 1) },
  { id: 'board', name: 'The Board Man', line: '+3 when your PF and C both rebound at B+ or better.', cost: 3, points: when(({ five }) => Boolean(five.PF && five.C && atLeast(reboundingRating(five.PF), 'B+') && atLeast(reboundingRating(five.C), 'B+')), 3) },
  { id: 'passer', name: 'The Conductor', line: '+1 for every starter who passes at B or better.', cost: 4, points: each((p) => atLeast(playmakingRating(p), 'B'), 1) },
  { id: 'thrift', name: 'The Accountant', line: '+1 for every starter under 10 caps.', cost: 4, points: each((p) => p.fga < 10, 1) },
  { id: 'star', name: 'The Star Handler', line: '+3 with a starter at PRIME 93 or better.', cost: 4, points: when(({ five }) => men(five).some((p) => primeOf(p) >= 93), 3) },
  { id: 'club', name: 'The Clubman', line: '+3 when two starters played for the same club.', cost: 3, points: when(({ five }) => new Set(men(five).map((p) => teamsForSpan(p)[0]?.code)).size < men(five).length, 3) },
  { id: 'brute', name: 'The Contrarian', line: '+1 for every starter who shoots D+ or worse.', cost: 3, points: each((p) => shoots(p) <= LETTERS.indexOf('D+'), 1) },
  { id: 'sixth', name: 'The Sixth Man', line: '+3 while someone at PRIME 85 or better sits on your bench.', cost: 3, points: when(({ bench }) => bench.some((p) => primeOf(p) >= 85), 3) },
  // From here on they don't add points, they change how you play.
  { id: 'four', name: 'The Mad Scientist', line: 'Your threes count four. Great with shooters, a disaster without.', cost: 4, points: ({ five }) => Math.max(-4, Math.min(6, Math.round(men(five).reduce((v, p) => v + shoots(p) - 6, 0) / 2.5))) },
  { id: 'union', name: 'The Union Man', line: `Your cap is 10 higher while no starter is over PRIME 88.`, cost: 4 },
  { id: 'iron', name: 'The Iron Man', line: 'Nobody ever gets tired. Nobody comes off the bench either.', cost: 3 },
  { id: 'twice', name: 'The Stubborn One', line: 'Every play works twice a game.', cost: 4 },
  { id: 'late', name: 'The Closer', line: 'Your plays are worth half in the first quarter and double in the fourth.', cost: 3 },
  { id: 'wave', name: 'The Line Changer', line: '+1 in the quarter for every man you send in.', cost: 3 },
  { id: 'match', name: 'The Matchmaker', line: 'Old teammates are worth double.', cost: 3 },
  { id: 'trainer', name: 'The Trainer', line: 'Your men lose a third less energy.', cost: 4 },
  { id: 'analyst', name: 'The Analyst', line: 'A play that beats his call is worth 1 more.', cost: 4 },
  { id: 'scout', name: 'The Scout', line: 'He sees through them: a look is right nine times in ten.', cost: 3 },
  { id: 'agent', name: 'The Agent', line: '1 more cap for every win.', cost: 3 },
  { id: 'recruit', name: 'The Recruiter', line: 'Four rewards to choose from, not three.', cost: 3 },
];
export const coach = (id: string): Coach => COACHES.find((c) => c.id === id)!;
/** The ones who change how you play. */
export const CHANGERS = ['four', 'union', 'iron', 'twice', 'late', 'wave', 'match'];
