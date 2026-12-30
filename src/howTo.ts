/**
 * How to play, every mode in one place (2026-12-28; it was written out four times and drifted). Plain sentences about what
 * happens and what counts. No engine import: the menu shows it too, so the numbers come in from the caller.
 */
export type Rule = { title: string; body: string };

const PRIME: Rule = { title: 'PRIME', body: 'The big number on a card. It says how good he was in those years if he played today. 90 is a star, and the best ever are close to 100.' };
const priceOf = 'A player costs as many caps as he took shots a game in those years.';

export const draftRules = ({ teams = 16, rounds = 10, cap }: { teams?: number; rounds?: number; cap: number }): Rule[] => [
  { title: 'Draft', body: `${teams} GMs take turns for ${rounds} rounds. You finish with ${rounds} players, two at every position.` },
  PRIME,
  { title: 'Caps', body: `${priceOf} All ${rounds} have to fit under ${cap}.` },
  { title: 'Minutes', body: 'Two players share the 48 minutes at a position. Equal players get 24 each. The better one gets one more for every point of PRIME between them, up to 38.' },
  { title: 'Power Ranking', body: `After the draft every team gets a rating and a place from 1 to ${teams}.` },
  { title: 'Season', body: '82 games, then the playoffs. The first six go straight in, places 7 to 10 meet in the play-in.' },
  { title: 'Leagues', body: 'There are ten, from High School to the Hall of Fame, and the rivals draft better in each. First in the Power Ranking is worth 40 points and the ring 25 more. The bottom half loses points. A Mini Draft counts half, a rematch or a friend’s board doesn’t count.' },
  { title: 'Daily points', body: 'Up to 100 a day: 40 for your place in the Power Ranking and 60 for the season. A streak adds a bonus.' },
];

export const miniRules = ({ teams = 16, rounds = 5, cap }: { teams?: number; rounds?: number; cap: number }): Rule[] => [
  { title: 'Draft', body: `${teams} GMs take turns for ${rounds} rounds. You finish with a starting five, one player at every position, and no bench.` },
  { title: 'Caps', body: `${priceOf} All five have to fit under ${cap}.` },
  { title: 'Years', body: 'Every player comes in his best years. There is nothing else to pick.' },
  { title: 'Rating', body: `After the last pick all ${teams} fives are rated and ranked, and then they play a tournament.` },
  { title: 'Leagues', body: 'First place is worth 20 points and the tournament 13 more. The bottom half loses points. A rematch or a friend’s board doesn’t count.' },
];

export const drawFiveRules = (daily?: { jokersMin: number; jokersMax: number }): Rule[] => [
  { title: 'Cards', body: 'You see a few players for one position and keep one. Tap a card to see what he leaves you, tap again to take him. A pick can’t be undone.' },
  { title: 'Caps', body: `${priceOf} All five have to fit under the cap.` },
  PRIME,
  { title: 'Rating', body: 'Your five is rated next to the best five these cards had in them.' },
  ...(daily
    ? [
        { title: 'Positions', body: 'The daily deals them in a different order every day.' },
        { title: 'Jokers', body: `In ${daily.jokersMin} to ${daily.jokersMax} rounds one of the five cards lies face down. He costs the middle price of the position, and half the time he is a legend and half the time a scrub.` },
        { title: 'The game', body: 'Your five plays the team of the day, one of the great real teams.' },
      ]
    : [{ title: 'The Machine', body: 'It builds a five from the same deck, under the same cap, out of the cards you didn’t get. Then the two fives play one game.' }]),
];

export const duelRules: Rule[] = [
  { title: 'Draft', body: 'You and a friend pick in turns from the same 90 players, five each.' },
  { title: 'Caps', body: `${priceOf} Your five has to fit under the cap, and the list marks who you can still afford.` },
  { title: 'The game', body: 'When you have both clicked Ready, the two fives play one game and you both watch it.' },
];

export const asPairs = (rules: Rule[]): [string, string][] => rules.map((r) => [r.title, r.body]);
