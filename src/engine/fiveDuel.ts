import { mulberry32 } from './rng';

/**
 * Five men, five rounds. He sends a man out, you answer with one of yours, and the higher number takes the round: on his ball your
 * man's defense against his offense, on your ball the other way round. Everybody plays once, the first to three wins, a tie is yours.
 *
 * Nothing else counts, on purpose. Between even teams a good head wins about three times as often as any card at all, and always
 * playing the biggest number loses to somebody who saves it (scripts/simDuel.ts).
 */
export interface FiveMan {
  id: string;
  name: string;
  full: string;
  season: string;
  off: number;
  def: number;
}
/** How he picks the man he sends out: anybody, his best first, the one you have least against, or with the whole game in his head. */
export type DuelMind = 'any' | 'best' | 'pest' | 'plan';
export interface DuelSetup {
  /** It decides who has the ball first, and what he does when he does not think. */
  seed: string;
  you: FiveMan[];
  him: FiveMan[];
  mind: DuelMind;
}
export interface DuelRound {
  hisBall: boolean;
  him: number;
  you: number;
  numbers: [you: number, him: number];
  won: boolean;
}
export interface Duel {
  setup: DuelSetup;
  /** Who has the ball in each of the five rounds. */
  balls: boolean[];
  rounds: DuelRound[];
  /** The man he has sent out and who waits for your answer; null when it is over. */
  out: number | null;
}
type Teams = Pick<DuelSetup, 'you' | 'him'> & { balls: boolean[] };
export const ROUNDS = 5;
export const TO_WIN = 3;
/** Even he does something else once in a while. */
const SURE = 0.85;

export const yourNumber = (m: FiveMan, hisBall: boolean) => (hisBall ? m.def : m.off);
export const hisNumber = (m: FiveMan, hisBall: boolean) => (hisBall ? m.off : m.def);
const beats = (t: Teams, you: number, him: number, round: number) => yourNumber(t.you[you], t.balls[round]) >= hisNumber(t.him[him], t.balls[round]);

const without = (l: number[], x: number) => l.filter((y) => y !== x);
const left = (d: Duel, who: 'you' | 'him') => d.setup[who].map((_, i) => i).filter((i) => !d.rounds.some((r) => r[who] === i));
export const yoursLeft = (d: Duel) => left(d, 'you');
export const hisLeft = (d: Duel) => left(d, 'him');
export const score = (d: Duel): [number, number] => [d.rounds.filter((r) => r.won).length, d.rounds.filter((r) => !r.won).length];
export const winner = (d: Duel): 0 | 1 | null => (score(d)[0] >= TO_WIN ? 0 : score(d)[1] >= TO_WIN ? 1 : null);

/** How often you win from here if you answer as well as anybody could and he sends his men out in any order. */
type Memo = Map<string, number>;
function chanceOf(t: Teams, yours: number[], his: number[], won: number, memo: Memo): number {
  const round = ROUNDS - yours.length;
  if (won >= TO_WIN) return 1;
  if (round - won >= TO_WIN) return 0;
  const key = `${yours}|${his}|${won}`, seen = memo.get(key);
  if (seen !== undefined) return seen;
  const chance = his.reduce((s, h) => s + bestAnswer(t, h, yours, his, won, memo), 0) / his.length;
  memo.set(key, chance);
  return chance;
}
const after = (t: Teams, y: number, h: number, yours: number[], his: number[], won: number, memo: Memo) =>
  chanceOf(t, without(yours, y), without(his, h), won + (beats(t, y, h, ROUNDS - yours.length) ? 1 : 0), memo);
const bestAnswer = (t: Teams, h: number, yours: number[], his: number[], won: number, memo: Memo): number =>
  Math.max(...yours.map((y) => after(t, y, h, yours, his, won, memo)));
const teams = (d: Duel): Teams => ({ you: d.setup.you, him: d.setup.him, balls: d.balls });
/** What every answer to the man in front of you leaves you with, best first. */
export function answers(d: Duel): { you: number; wins: boolean; chance: number }[] {
  const { out } = d, memo: Memo = new Map(), t = teams(d), yours = yoursLeft(d), his = hisLeft(d);
  if (out === null) return [];
  return yours.map((you) => ({ you, wins: beats(t, you, out, d.rounds.length), chance: after(t, you, out, yours, his, score(d)[0], memo) })).sort((a, b) => b.chance - a.chance);
}

const luckOf = (key: string) => mulberry32([...key].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261));
function sendOut(d: Duel): number | null {
  if (winner(d) !== null) return null;
  const t = teams(d), his = hisLeft(d), yours = yoursLeft(d), round = d.rounds.length, { mind, seed } = d.setup;
  const luck = luckOf(`${seed}/${round}/${d.rounds.map((r) => r.you)}`), number = (h: number) => hisNumber(t.him[h], t.balls[round]), memo: Memo = new Map();
  if (mind === 'any' || luck() >= SURE) return his[Math.floor(luck() * his.length)];
  // the lower, the harder for you; between equals the bigger number
  const hard = (h: number) =>
    (mind === 'best' ? 0 : mind === 'pest' ? yours.filter((y) => beats(t, y, h, round)).length : bestAnswer(t, h, yours, his, score(d)[0], memo)) - number(h) / 1e5;
  return his.reduce((a, b) => (hard(b) < hard(a) ? b : a));
}
export function newDuel(setup: DuelSetup): Duel {
  const first = luckOf(`${setup.seed}/tip`)() < 0.5;
  const d: Duel = { setup, balls: Array.from({ length: ROUNDS }, (_, i) => (i % 2 === 0) === first), rounds: [], out: null };
  return { ...d, out: sendOut(d) };
}
/** Your answer: the duel after it, with his next man already out. */
export function answer(d: Duel, you: number): Duel {
  if (d.out === null || !yoursLeft(d).includes(you)) return d;
  const hisBall = d.balls[d.rounds.length], numbers: [number, number] = [yourNumber(d.setup.you[you], hisBall), hisNumber(d.setup.him[d.out], hisBall)];
  const next: Duel = { ...d, rounds: [...d.rounds, { hisBall, him: d.out, you, numbers, won: numbers[0] >= numbers[1] }], out: null };
  return { ...next, out: sendOut(next) };
}
export const replayDuel = (setup: DuelSetup, picks: number[]) => picks.reduce(answer, newDuel(setup));
