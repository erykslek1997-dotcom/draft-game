import { mulberry32 } from './rng';

/**
 * Two coaches, one game (2026-12-26, the user: "widzimy jakąś słabość, atakujemy to, przeciwnik robi adjustments, przez 48 minut").
 * Ten pairs are on the table: who guards each of your men, and who guards each of his. Five times a game you get one move: go at a
 * man, or change who guards somebody. The game plays on from there, then he gets one move of his own, by the same rules.
 *
 * Whatever is set stays set: your team keeps going at the same man, everybody keeps his defender, until somebody changes it.
 *
 * The same day, second part ("możliwość wybierania matchups, więcej elementów typu help defense"): before the tip and at half time you
 * set all five matchups for nothing, and only then he picks his target. You can send help too, what a helper leaves behind depends on
 * who he is and whom he leaves, whoever works gets tired, and once a game you may roll your die again.
 */
/** What a man can do that his two numbers do not say. A shooter must not be left, a passer finds the open man, a big man helps and gets back. */
export type Skill = 'shooter' | 'passer' | 'rim';
export interface CoachMan {
  id: string;
  name: string;
  full: string;
  season: string;
  off: number;
  def: number;
  /** Inches. */
  height: number;
  can: Skill[];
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
  /** The one who helps goes back to his own man. */
  | { kind: 'home' }
  /** All five at once, at half time. */
  | { kind: 'set'; on: number[] }
  | { kind: 'stay' };
/** Everything you decide before a stretch: the matchups when they are free, the move, and whether you roll again. */
export interface Step {
  on?: number[];
  move: Move;
  again?: boolean;
}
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
  /** The table before your move, and the one it was played on. */
  before: Board;
  board: Board;
  move: Move;
  minutes: number;
  /** How tired everybody was, yours and his. */
  legs: Legs;
  /** The die you threw away for a new one. */
  first?: number;
  /** What the dice said, yours and his. */
  rolls: [Roll, Roll];
  /** Points of every man. */
  you: number[];
  him: number[];
  score: [number, number];
}
/** What work has taken off both numbers of every man. */
export type Legs = [number[], number[]];
export interface CoachGame {
  setup: CoachSetup;
  board: Board;
  legs: Legs;
  /** Your matchups cost nothing now, and he waits for them before he picks his man. */
  free: boolean;
  /** You still have your one second roll. */
  again: boolean;
  played: Stretch[];
  /** What he did after each stretch. */
  his: Move[];
  over: boolean;
}
/** The four quarters, the last one cut before the last five minutes: that is where the league itself starts to count "clutch". */
export const MINUTES = [12, 12, 12, 7, 5];
export const OVERTIME = 5;
/** After two stretches everybody is fresh again, and all the matchups are open. */
export const HALF = 2;
export const minutesOf = (i: number) => MINUTES[i] ?? OVERTIME;

/* ---- one pair ---- */
/** A defender this much shorter than his man is too small, this much taller too slow; every inch after it costs two. */
const SMALL = 4, SLOW = 6, INCH = 2;
/** Nobody is worse than this, however small and tired he is. */
const WORST = 10;
/** What is left of a defense that is not there. The dice do the rest: two of them at an open man, and two into two men. */
export const OPEN = 45, LEFT = 15, BACK = 15;
/** The number in front of a man whose defender went to help: a shooter makes it worse, a big man gets back to him. */
export const openNumber = (man: CoachMan, helper: CoachMan) => OPEN - (man.can.includes('shooter') ? LEFT : 0) + (helper.can.includes('rim') ? BACK : 0);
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
  return { def: Math.max(WORST, by.def - cost), by: -cost, size: cost ? (gap > 0 ? 'small' : 'slow') : null };
}
export function pairOf(end: End, scorers: CoachMan[], guards: CoachMan[], man: number): Pair {
  const s = scorers[man], own = guardNumber(s, guards[end.on[man]]), d = end.double;
  if (d?.man === man) return { off: s.off, ...own, def: Math.max(own.def, guardNumber(s, guards[d.from]).def), state: 'double' };
  if (d && end.on[man] === d.from) return { off: s.off, def: openNumber(s, guards[d.from]), by: 0, size: null, state: 'open' };
  return { off: s.off, ...own, state: null };
}

/* ---- the points ---- */
/** Balls a minute, how many of them go through the man you go at, how many of those he takes himself, and what a point of difference is worth. */
const PACE = 2.05, SHARE = 0.5, CRUNCH = 0.7, HIMSELF = 0.62, TRAPPED = 0.5, FINDS = 0.3, EVEN = 1.03, WORTH = 0.0125;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** What every man should score in so many minutes. */
export function expected(end: End, scorers: CoachMan[], guards: CoachMan[], minutes: number): number[] {
  const share = minutes <= 5 ? CRUNCH : SHARE, weight = scorers.map((m, i) => (i === end.go ? 0 : Math.max(4, m.off - 40) ** 1.2)), all = weight.reduce((a, b) => a + b, 0);
  const worth = scorers.map((_, i) => {
    const p = pairOf(end, scorers, guards, i);
    return clamp(EVEN + WORTH * (p.off - p.def), 0.55, 1.75);
  });
  const balls = scorers.map((_, i) => PACE * minutes * (end.go === null ? weight[i] / all : i === end.go ? share : ((1 - share) * weight[i]) / all)), each = balls.map((n, i) => n * worth[i]);
  if (end.go === null) return each;
  // the defense comes to him, and somebody else gets the open shot he made; with two on him it is the one they left
  const trapped = end.double?.man === end.go, own = trapped ? (scorers[end.go].can.includes('passer') ? FINDS : TRAPPED) : HIMSELF, open = trapped ? end.on.indexOf(end.double!.from) : -1;
  const passed = balls[end.go] * (1 - own);
  return each.map((v, i) => (i === end.go ? v * own : trapped ? v + (i === open ? passed * worth[i] : 0) : v + (passed * worth[end.go!] * weight[i]) / all));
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
  if (m.kind === 'home') return { ...b, [guard]: { ...b[guard], double: null } };
  if (m.kind === 'set') return { ...b, [guard]: { ...b[guard], on: m.on, double: null } };
  return b;
}
const FIVE = [0, 1, 2, 3, 4];
/** Everything you can do now: go at one of five, give one of his men another defender, or send help at the man with the ball. The opening tip is always the first of them. */
export function moves(b: Board): Move[] {
  const go = FIVE.map((man): Move => ({ kind: 'go', man }));
  if (b.yours.go === null) return go;
  const x = b.his.go!, d = b.his.double;
  const help = FIVE.filter((from) => from !== b.his.on[x] && !(d?.man === x && d.from === from)).map((from): Move => ({ kind: 'double', man: x, from }));
  return [...go, ...FIVE.flatMap((man) => FIVE.filter((by) => by > b.his.on[man]).map((by): Move => ({ kind: 'guard', man, by }))), ...help, ...(d ? [{ kind: 'home' } as Move] : [])];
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
/** All the ways five men can guard five. */
const ALL: number[][] = (function all(l: number[]): number[][] {
  return l.length ? l.flatMap((x) => all(l.filter((y) => y !== x)).map((rest) => [x, ...rest])) : [[]];
})(FIVE);
/** The matchups that leave the other side the least, whoever they go at. */
export function bestSet(scorers: CoachMan[], guards: CoachMan[], minutes: number): number[] {
  return least(ALL, (on) => Math.max(...FIVE.map((go) => usual({ on, go, double: null }, scorers, guards, minutes))));
}
/** Whom he goes at when the matchups are new. */
function hisTarget(g: CoachGame): number {
  const t = teamsNow(g), b = g.board, next = minutesOf(g.played.length);
  if (t.mind === 'late') return least(FIVE, (i) => -t.him[i].off);
  if (t.mind === 'trap') return softest(t, b);
  return least(FIVE, (go) => {
    const c = after(b, 1, { kind: 'go', man: go });
    return t.mind === 'ahead' && c.yours.go !== null ? Math.max(...moves(c).map((y) => edge(t, after(c, 0, y), next))) : edge(t, c, next);
  });
}
function hisMove(g: CoachGame): Move {
  const t = teamsNow(g), b = g.board, next = minutesOf(g.played.length), x = b.yours.go, last = g.his[g.his.length - 1];
  // half time: everybody sits down with a pencil
  if (g.free) return { kind: 'set', on: bestSet(t.you, t.him, next) };
  switch (t.mind) {
    case 'late': {
      // the same man has to hurt him twice before he does anything about it
      const twice = g.played.length > 1 && x !== null && g.played.slice(-2).every((s) => s.board.yours.go === x);
      if (!twice) return { kind: 'stay' };
      const by = least(FIVE, (d) => -guardNumber(t.you[x], t.him[d]).def);
      return by === b.yours.on[x] ? { kind: 'stay' } : { kind: 'guard', man: x, by };
    }
    case 'trap': {
      if (x !== null && b.yours.double?.man !== x)
        return least(FIVE.filter((from) => from !== b.yours.on[x]).map((from): Move => ({ kind: 'double', man: x, from })), (m) => edge(t, after(b, 1, m), next));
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

/* ---- the legs ---- */
/** What twelve minutes take off a man who has the ball every second time, and off the one in front of him; everybody else gets some back. */
const BALL = 6, GUARD = 4, REST = 3;
const weary = (men: CoachMan[], l: number[]) => men.map((m, i) => (l[i] ? { ...m, off: m.off - l[i], def: m.def - l[i] } : m));
/** The two teams as they stand on the floor now. */
export const teamsAt = (t: CoachSetup, legs: Legs): CoachSetup => ({ ...t, you: weary(t.you, legs[0]), him: weary(t.him, legs[1]) });
export const teamsNow = (g: CoachGame) => teamsAt(g.setup, g.legs);
function worked(legs: Legs, b: Board, minutes: number): Legs {
  const part = minutes / 12, work = (end: End, i: number) => (end.on[end.go!] === i || (end.double?.man === end.go && end.double.from === i) ? GUARD : 0);
  const side = (l: number[], ball: End, guard: End) => l.map((v, i) => {
    const w = (ball.go === i ? BALL : 0) + work(guard, i);
    return Math.max(0, v + Math.round(part * (w || -REST)));
  });
  return [side(legs[0], b.yours, b.his), side(legs[1], b.his, b.yours)];
}
const FRESH: Legs = [FIVE.map(() => 0), FIVE.map(() => 0)];

/* ---- the game ---- */
const luckOf = (key: string) => mulberry32([...key].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261));
export function newGame(setup: CoachSetup): CoachGame {
  const straight = (): End => ({ on: [...FIVE], go: null, double: null }), board: Board = { yours: straight(), his: straight() };
  // the better coaches have looked at your five before the tip as well
  if (setup.mind === 'answer' || setup.mind === 'ahead') board.yours.on = bestSet(setup.you, setup.him, MINUTES[0]);
  return { setup, board, legs: FRESH, free: true, again: true, played: [], his: [], over: false };
}
/** Your five matchups, before the tip or at half time. Then he picks his man. */
export function matchups(g: CoachGame, on: number[]): CoachGame {
  if (!g.free) return g;
  const his = { ...g.board.his, on, double: null }, set: CoachGame = { ...g, free: false, board: { ...g.board, his } };
  return { ...set, board: { ...set.board, his: { ...his, go: hisTarget(set) } } };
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
export function play(at: CoachGame, move: Move, again = false): CoachGame {
  if (at.over) return at;
  const g = matchups(at, at.board.his.on), { played } = g, t = teamsNow(g), minutes = minutesOf(played.length), board = after(g.board, 0, move), luck = luckOf(`${t.seed}/${played.length}`), was = scoreOf(g);
  const state = stateOf(board.yours, t.you, t.him), rolls: [Roll, Roll] = [roll(state, luck), roll(stateOf(board.his, t.him, t.you), luck)], first = again && g.again ? rolls[0].kept : undefined;
  if (first) rolls[0] = roll(state, luck);
  const you = points(expected(board.yours, t.you, t.him, minutes), nightOf(rolls[0].kept)), him = points(expected(board.his, t.him, t.you, minutes), nightOf(rolls[1].kept));
  const score: [number, number] = [was[0] + sum(you), was[1] + sum(him)], half = played.length + 1 === HALF;
  const next: CoachGame = { ...g, board, again: g.again && !first, legs: half ? FRESH : worked(g.legs, board, minutes), free: half, played: [...played, { before: g.board, board, move, minutes, legs: g.legs, first, rolls, you, him, score }] };
  if (next.played.length >= MINUTES.length && score[0] !== score[1]) return { ...next, free: false, over: true };
  const his = hisMove(next);
  return { ...next, board: after(board, 1, his), his: [...g.his, his] };
}
export const replayGame = (setup: CoachSetup, l: Step[]) => l.reduce((g, s) => play(s.on ? matchups(g, s.on) : g, s.move, s.again), newGame(setup));
