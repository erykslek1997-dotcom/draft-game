import { mulberry32 } from './rng';

/**
 * Two coaches, one game (2026-12-26, the user: "widzimy jakąś słabość, atakujemy to, przeciwnik robi adjustments, przez 48 minut").
 * Ten pairs are on the table: who guards each of your men, and who guards each of his. Five times a game you get one move: go at a
 * man, or change who guards somebody. The game plays on from there, then he gets one move of his own, by the same rules.
 *
 * Whatever is set stays set: your team keeps going at the same man, everybody keeps his defender, until somebody changes it.
 */
export interface CoachMan {
  id: string;
  name: string;
  full: string;
  season: string;
  off: number;
  def: number;
  /** Inches. */
  height: number;
}
/** One end of the floor: five men with the ball, five in front of them. */
export interface End {
  /** Who guards each of the five. */
  on: number[];
  /** The man the ball goes to; null: everybody shares it. */
  go: number | null;
  /** Two on one: `from` left his own man to help on `man`. */
  double: { man: number; from: number } | null;
}
export interface Board {
  /** Your five with the ball. */
  yours: End;
  /** His five with the ball. */
  his: End;
}
export type Move =
  | { kind: 'go'; man: number }
  /** `by` takes `man`, and whoever had him takes the man `by` leaves. */
  | { kind: 'guard'; man: number; by: number }
  | { kind: 'double'; man: number; from: number }
  | { kind: 'stay' };
/** How he coaches: too late, two on the ball every time, the best man for every man of yours, or an answer to what you will do next. */
export type CoachMind = 'late' | 'trap' | 'answer' | 'ahead';
export interface CoachSetup {
  seed: string;
  you: CoachMan[];
  him: CoachMan[];
  mind: CoachMind;
}
/** A twenty-sided die for every stretch; two of them when the man with the ball is open (the better counts) or has two on him (the worse). */
export interface Roll {
  dice: number[];
  kept: number;
}
export interface Stretch {
  /** The table it was played on. */
  board: Board;
  move: Move;
  minutes: number;
  /** What the dice said, yours and his. */
  rolls: [Roll, Roll];
  /** Points of every man. */
  you: number[];
  him: number[];
  score: [number, number];
}
export interface CoachGame {
  setup: CoachSetup;
  board: Board;
  played: Stretch[];
  /** What he did after each stretch. */
  his: Move[];
  over: boolean;
}
/** The four quarters, the last one cut before the last five minutes: that is where the league itself starts to count "clutch". */
export const MINUTES = [12, 12, 12, 7, 5];
export const OVERTIME = 5;
export const minutesOf = (i: number) => MINUTES[i] ?? OVERTIME;

/* ---- one pair ---- */
/** A defender this much shorter than his man is too small, this much taller too slow; every inch after it costs two. */
const SMALL = 4, SLOW = 6, INCH = 2;
/** What is left of a defense that is not there. The dice do the rest: two of them at an open man, and two into two men. */
export const OPEN = 45;
export interface Pair {
  off: number;
  def: number;
  /** What size took off the defender's number. */
  by: number;
  size: 'small' | 'slow' | null;
  state: 'double' | 'open' | null;
}
export function guardNumber(scorer: CoachMan, by: CoachMan): { def: number; by: number; size: 'small' | 'slow' | null } {
  const gap = scorer.height - by.height, cost = INCH * Math.max(0, gap - SMALL, -gap - SLOW);
  return { def: by.def - cost, by: -cost, size: cost ? (gap > 0 ? 'small' : 'slow') : null };
}
export function pairOf(end: End, scorers: CoachMan[], guards: CoachMan[], man: number): Pair {
  const s = scorers[man], own = guardNumber(s, guards[end.on[man]]), d = end.double;
  if (d?.man === man) return { off: s.off, ...own, def: Math.max(own.def, guardNumber(s, guards[d.from]).def), state: 'double' };
  if (d && end.on[man] === d.from) return { off: s.off, def: OPEN, by: 0, size: null, state: 'open' };
  return { off: s.off, ...own, state: null };
}

/* ---- the points ---- */
/** Balls a minute, how many of them go through the man you go at, how many of those he takes himself, and what a point of difference is worth. */
const PACE = 2.05, SHARE = 0.5, CRUNCH = 0.7, HIMSELF = 0.62, EVEN = 1.03, WORTH = 0.0125;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** What every man should score in so many minutes. */
export function expected(end: End, scorers: CoachMan[], guards: CoachMan[], minutes: number): number[] {
  const share = minutes <= 5 ? CRUNCH : SHARE, weight = scorers.map((m, i) => (i === end.go ? 0 : (m.off - 40) ** 1.2)), all = weight.reduce((a, b) => a + b, 0);
  const each = scorers.map((_, i) => {
    const p = pairOf(end, scorers, guards, i), balls = PACE * minutes * (end.go === null ? weight[i] / all : i === end.go ? share : ((1 - share) * weight[i]) / all);
    return balls * clamp(EVEN + WORTH * (p.off - p.def), 0.55, 1.75);
  });
  if (end.go === null) return each;
  // the defense comes to him, and somebody else gets the open shot he made
  const passed = each[end.go] * (1 - HIMSELF);
  return each.map((v, i) => (i === end.go ? v - passed : v + (passed * weight[i]) / all));
}
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
type Teams = Pick<CoachSetup, 'you' | 'him'>;

/* ---- the dice ---- */
/** What a pip is worth, and what a 20 gives on top of it and a 1 takes away: a few points a quarter, eight at the very ends. */
const PIP = 0.02, CRIT = 0.1, TWENTY = Array.from({ length: 20 }, (_, i) => i + 1);
const nightOf = (n: number) => 1 + (n - 10.5) * PIP + (n === 20 ? CRIT : n === 1 ? -CRIT : 0);
const keep = (state: Pair['state'], a: number, b: number) => (state === 'open' ? Math.max(a, b) : state === 'double' ? Math.min(a, b) : a);
const average = (state: Pair['state']) => sum(TWENTY.flatMap((a) => TWENTY.map((b) => nightOf(keep(state, a, b))))) / 400;
const USUAL = { open: average('open'), double: average('double'), none: 1 };
const stateOf = (end: End, scorers: CoachMan[], guards: CoachMan[]) => (end.go === null ? null : pairOf(end, scorers, guards, end.go).state);
function roll(state: Pair['state'], luck: () => number): Roll {
  // both are thrown every time, so that what you do never changes what comes after it
  const [a, b] = [0, 0].map(() => 1 + Math.floor(luck() * 20));
  return { dice: state ? [a, b] : [a], kept: keep(state, a, b) };
}
const usual = (end: End, scorers: CoachMan[], guards: CoachMan[], minutes: number) => sum(expected(end, scorers, guards, minutes)) * USUAL[stateOf(end, scorers, guards) ?? 'none'];
/** By how much you should win a stretch on this table, with the dice of any other night. */
export const edge = (t: Teams, b: Board, minutes: number) => usual(b.yours, t.you, t.him, minutes) - usual(b.his, t.him, t.you, minutes);

/* ---- the moves ---- */
function swapped(end: End, man: number, by: number): End {
  const on = [...end.on], other = on.indexOf(by);
  [on[man], on[other]] = [by, on[man]];
  return { ...end, on, double: null };
}
/** The table after a move of yours (`side` 0) or his (1): you go at people on your ball and guard them on his. */
export function after(b: Board, side: 0 | 1, m: Move): Board {
  const ball = side ? 'his' : 'yours', guard = side ? 'yours' : 'his';
  if (m.kind === 'go') return { ...b, [ball]: { ...b[ball], go: m.man } };
  if (m.kind === 'guard') return { ...b, [guard]: swapped(b[guard], m.man, m.by) };
  if (m.kind === 'double') return { ...b, [guard]: { ...b[guard], double: { man: m.man, from: m.from } } };
  return b;
}
const FIVE = [0, 1, 2, 3, 4];
/** Everything you can do now: go at one of five, or give one of his men another defender. The opening tip is always the first of the two. */
export function moves(b: Board): Move[] {
  const go = FIVE.map((man): Move => ({ kind: 'go', man }));
  if (b.yours.go === null) return go;
  return [...go, ...FIVE.flatMap((man) => FIVE.filter((by) => by > b.his.on[man] && by !== b.his.on[man]).map((by): Move => ({ kind: 'guard', man, by })))];
}
/** What he can do. Never two new targets in a row: after he went at somebody he looks at his own defense, or lets it work. */
function hisMoves(b: Board, last?: Move): Move[] {
  const go = FIVE.filter((man) => man !== b.his.go).map((man): Move => ({ kind: 'go', man }));
  const guard = FIVE.flatMap((man) => FIVE.filter((by) => by > b.yours.on[man]).map((by): Move => ({ kind: 'guard', man, by })));
  const x = b.yours.go, two = x === null ? [] : FIVE.filter((from) => from !== b.yours.on[x]).map((from): Move => ({ kind: 'double', man: x, from }));
  return [{ kind: 'stay' }, ...(last?.kind === 'go' ? [] : go), ...guard, ...two];
}
const least = <T,>(l: T[], by: (x: T) => number): T => {
  let best = l[0], v = by(best);
  for (const x of l.slice(1)) {
    const w = by(x);
    if (w < v - 1e-9) [best, v] = [x, w];
  }
  return best;
};
/** The man of his who has it easiest, as things stand. */
const softest = (t: Teams, b: Board) => least(FIVE, (i) => {
  const p = pairOf(b.his, t.him, t.you, i);
  return p.def - p.off;
});
function hisMove(g: CoachGame): Move {
  const t = g.setup, b = g.board, next = minutesOf(g.played.length), x = b.yours.go, last = g.his[g.his.length - 1];
  switch (t.mind) {
    case 'late': {
      // the same man has to hurt him twice before he does anything about it
      const twice = g.played.length > 1 && x !== null && g.played.slice(-2).every((s) => s.board.yours.go === x);
      if (!twice) return { kind: 'stay' };
      const by = least(FIVE, (d) => -guardNumber(t.you[x], t.him[d]).def);
      return by === b.yours.on[x] ? { kind: 'stay' } : { kind: 'guard', man: x, by };
    }
    case 'trap': {
      if (x !== null && b.yours.double?.man !== x) {
        const left = least(FIVE.filter((i) => i !== x), (i) => t.you[i].off);
        return { kind: 'double', man: x, from: b.yours.on[left] };
      }
      const soft = softest(t, b);
      return soft === b.his.go || last?.kind === 'go' ? { kind: 'stay' } : { kind: 'go', man: soft };
    }
    case 'answer':
      // one good defender for every man of yours; two on the ball is for others
      return least(hisMoves(b, last).filter((m) => m.kind !== 'double'), (m) => edge(t, after(b, 1, m), next));
    case 'ahead':
      // what is it worth once you have answered it
      return least(hisMoves(b, last), (m) => {
        const c = after(b, 1, m);
        return Math.max(...moves(c).map((y) => edge(t, after(c, 0, y), next)));
      });
  }
}

/* ---- the game ---- */
const luckOf = (key: string) => mulberry32([...key].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261));
export function newGame(setup: CoachSetup): CoachGame {
  const straight = (): End => ({ on: [...FIVE], go: null, double: null }), board: Board = { yours: straight(), his: straight() };
  board.his.go = setup.mind === 'late' ? least(FIVE, (i) => -setup.him[i].off) : softest(setup, board);
  return { setup, board, played: [], his: [], over: false };
}
/** Whole points for every man, in baskets and free throws nobody has to believe one by one. */
function points(want: number[], night: number): number[] {
  let rest = 0;
  return want.map((w) => {
    const x = w * night + rest, whole = Math.max(0, Math.round(x));
    rest = x - whole;
    return whole;
  });
}
export const scoreOf = (g: CoachGame): [number, number] => g.played[g.played.length - 1]?.score ?? [0, 0];
export function play(g: CoachGame, move: Move): CoachGame {
  if (g.over) return g;
  const { setup: t, played } = g, minutes = minutesOf(played.length), board = after(g.board, 0, move), luck = luckOf(`${t.seed}/${played.length}`), was = scoreOf(g);
  const rolls: [Roll, Roll] = [roll(stateOf(board.yours, t.you, t.him), luck), roll(stateOf(board.his, t.him, t.you), luck)];
  const you = points(expected(board.yours, t.you, t.him, minutes), nightOf(rolls[0].kept)), him = points(expected(board.his, t.him, t.you, minutes), nightOf(rolls[1].kept));
  const score: [number, number] = [was[0] + sum(you), was[1] + sum(him)];
  const next: CoachGame = { ...g, board, played: [...played, { board, move, minutes, rolls, you, him, score }] };
  if (next.played.length >= MINUTES.length && score[0] !== score[1]) return { ...next, over: true };
  const his = hisMove(next);
  return { ...next, board: after(board, 1, his), his: [...g.his, his] };
}
export const replayGame = (setup: CoachSetup, l: Move[]) => l.reduce(play, newGame(setup));
