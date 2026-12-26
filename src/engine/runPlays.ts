import type { PlayerSpan, Position } from '../data/schema';
import { draftPool } from '../data/draftPool';
import type { Lineup } from './bestFive';
import type { GamePlan } from './liveGame';
import { positionFitMultiplier, STARTER_SLOTS } from './positions';
import { primeOf } from './prime';
import { defenseRating, offenseRating, playmakingRating, ratingGrade, reboundingRating, shootingGrade } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';
import { teamsForSpan } from './spanTeams';

/**
 * The Run's playbook (2026-12-25, the user: "te gameplay właśnie głównie bym poprawił"): a game is four calls and, when it is
 * close, one more for the last two minutes. You call before he shows his: you know what is left in his book and what he seems to be
 * up to, and every play is a bet on it ("za łatwo po prostu klikać to co daje plus, nie ma żadnego ryzyka"). Each of your plays works
 * once a game. A play stands on two letters, yours against his, and on what he called: it beats some calls and walks into others.
 * Everything is in points of that quarter.
 */
export type CallId = 'star' | 'rain' | 'paint' | 'press' | 'zone' | 'double' | 'glass' | 'run';
export type PlayId = 'attack' | 'lock' | 'threes' | 'pass' | 'glass' | 'pack' | 'inside' | 'press' | 'run' | 'hot' | 'mob' | 'again' | 'time' | 'dice';
export const CALLS: CallId[] = ['star', 'rain', 'paint', 'press', 'zone', 'double', 'glass', 'run'];
/** What each play answers, and what answers it. */
export const PLAYS: Record<PlayId, { strong: CallId[]; weak: CallId[] }> = {
  attack: { strong: ['glass', 'run', 'rain'], weak: ['double', 'zone', 'press'] },
  lock: { strong: ['star', 'paint', 'press'], weak: ['rain', 'run', 'zone'] },
  threes: { strong: ['zone', 'double', 'paint'], weak: ['press', 'glass', 'run'] },
  pass: { strong: ['press', 'double', 'run'], weak: ['zone', 'paint', 'star'] },
  glass: { strong: ['rain', 'zone', 'paint'], weak: ['run', 'star', 'press'] },
  pack: { strong: ['paint', 'star', 'run'], weak: ['rain', 'double', 'glass'] },
  inside: { strong: ['press', 'run', 'rain'], weak: ['zone', 'double', 'glass'] },
  press: { strong: ['star', 'zone', 'glass'], weak: ['run', 'paint', 'double'] },
  run: { strong: ['glass', 'rain', 'star'], weak: ['press', 'zone', 'paint'] },
  hot: { strong: [], weak: ['double', 'zone', 'press'] },
  mob: { strong: ['press', 'run'], weak: ['star', 'paint'] },
  again: { strong: [], weak: [] },
  time: { strong: [], weak: [] },
  dice: { strong: [], weak: [] },
};
/** The plays you start with; the others you learn on the road. */
export const FIRST_BOOK: PlayId[] = ['attack', 'lock', 'threes', 'pass', 'glass'];
export const LEARNED = (Object.keys(PLAYS) as PlayId[]).filter((p) => !FIRST_BOOK.includes(p));
/** A play that beats his call gains this much; one that walks into it loses a little more. */
export const COUNTER = 4;
export const BURN = 5;
export const DICE = { win: 6, lose: 4 };

const LETTER_POINTS: Record<string, number> = { S: 99, 'A+': 97, A: 93, 'A-': 89, 'B+': 85, B: 80, 'B-': 75, 'C+': 69, C: 62, 'C-': 54, 'D+': 47, D: 41, 'D-': 35, F: 22 };
const shotOf = (p: PlayerSpan) => LETTER_POINTS[shootingGrade(p)] ?? 50;
export const half = (v: number): number => Math.round(v * 2) / 2;
const worth = (gap: number) => Math.max(-1, Math.min(2.5, gap / 16));
const at = (five: Lineup, slots: readonly Position[]) => slots.map((s) => five[s]!);
const mean = (l: PlayerSpan[], f: (p: PlayerSpan) => number) => l.reduce((v, p) => v + f(p), 0) / Math.max(1, l.length);
const bestAt = (five: Lineup, f: (p: PlayerSpan) => number) => STARTER_SLOTS.reduce((a, b) => (f(five[b]!) > f(five[a]!) ? b : a));
const BIG = ['PF', 'C'] as const, SMALL = ['PG', 'SG', 'SF'] as const;
type Rate = (p: PlayerSpan) => number;

/** What a call or a play stands on before anybody answers it: the men, the two letters and the points. */
export interface Stands {
  you?: PlayerSpan;
  him?: PlayerSpan;
  grades?: [string, string];
  points: number;
}
/** Two sides of the floor against each other; a team's mean says less than a man's letter, so it counts for more. */
const group = (mine: Lineup, his: Lineup, a: readonly Position[], f: Rate, b: readonly Position[], g: Rate): Stands => {
  const x = mean(at(mine, a), f), y = mean(at(his, b), g);
  return { grades: [ratingGrade(x), ratingGrade(y)], points: worth((x - y) * 1.5) };
};
const ALL = STARTER_SLOTS;
/** Your best scorer against the man who guards him. */
const star = (mine: Lineup, his: Lineup): Stands => {
  const s = bestAt(mine, offenseRating), a = mine[s]!, b = his[s]!;
  return { you: a, him: b, grades: [ratingGrade(offenseRating(a)), ratingGrade(defenseRating(b))], points: worth(offenseRating(a) - defenseRating(b)) };
};
/** A great scorer is never graded down to nothing by a great defender: what stopping him is worth on top of the letters. */
const LOCK_EDGE = 12;
const lock = (mine: Lineup, his: Lineup, on?: PlayerSpan): Stands => {
  const target = on && ALL.find((s) => his[s]!.id === on.id);
  const near = (s: Position, t: Position) => positionFitMultiplier(mine[s]!, t) >= 0.7;
  // Your best defender takes the best scorer he can stay with; when he calls a man, the best defender who can stay with that one.
  const stopper = target ? ALL.filter((s) => near(s, target) || s === target).reduce((a, b) => (defenseRating(mine[b]!) > defenseRating(mine[a]!) ? b : a)) : bestAt(mine, defenseRating);
  const danger = target ?? ALL.filter((s) => near(stopper, s)).reduce((a, b) => (offenseRating(his[b]!) > offenseRating(his[a]!) ? b : a), stopper);
  const a = mine[stopper]!, b = his[danger]!;
  return { you: a, him: b, grades: [ratingGrade(defenseRating(a)), ratingGrade(offenseRating(b))], points: worth(defenseRating(a) - offenseRating(b) + LOCK_EDGE) };
};

/* ------------------------------ his side ------------------------------ */
/** What his call is worth by itself, his letters against yours. It never costs him: he knows his men. The first rivals (`stop`) get little out of it. */
export function callStands(id: CallId, his: Lineup, yours: Lineup, stop: number, doubled?: PlayerSpan): Stands {
  const s: Stands =
    id === 'star' ? star(his, yours)
    : id === 'rain' ? group(his, yours, ALL, shotOf, SMALL, defenseRating)
    : id === 'paint' ? group(his, yours, BIG, offenseRating, BIG, defenseRating)
    : id === 'press' ? group(his, yours, SMALL, defenseRating, SMALL, playmakingRating)
    : id === 'zone' ? group(his, yours, ALL, defenseRating, ALL, shotOf)
    : id === 'glass' ? group(his, yours, ALL, reboundingRating, ALL, reboundingRating)
    : id === 'run' ? group(his, yours, SMALL, playmakingRating, BIG, defenseRating)
    : { you: his[bestAt(his, defenseRating)]!, him: doubled ?? yours[bestAt(yours, offenseRating)]!, points: 1 };
  return { ...s, points: half(Math.max(0, Math.min(stop <= 2 ? 0 : stop <= 4 ? 1 : stop <= 7 ? 2 : 3, s.points))) };
}
/** The five calls he brings to a game, in order (the last one stays in the book): what his five does best; the first rivals repeat themselves more. */
export function hisBook(five: Lineup, stop: number, key: string, no: CallId[] = []): CallId[] {
  const rng = mulberry32(hashSeed(`${key}:book`)), men = ALL.map((s) => five[s]!);
  // Against a league-average man, so it is about him and not about you.
  const good: Record<CallId, number> = {
    star: Math.max(...men.map(offenseRating)) - 88, rain: mean(men, shotOf) - 66, paint: mean(at(five, BIG), offenseRating) - 72, press: mean(at(five, SMALL), defenseRating) - 66,
    zone: mean(men, defenseRating) - 70, double: Math.max(...men.map(defenseRating)) - 88, glass: mean(men, reboundingRating) - 62, run: mean(at(five, SMALL), playmakingRating) - 72,
  };
  const order = CALLS.filter((c) => !no.includes(c)).map((c) => ({ c, v: good[c] + rng() * 14 })).sort((a, b) => b.v - a.v).map((x) => x.c);
  const brings = stop <= 2 ? [order[0], order[0], order[1], order[1], order[2]] : stop <= 6 ? [order[0], order[0], order[1], order[2], order[3]] : order.slice(0, 5);
  return brings.map((c) => ({ c, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.c);
}

/* ------------------------------ your side ------------------------------ */
export interface Tonight {
  /** Points your men have, by span id; who started; who is on his feet. */
  points: Map<string, number>;
  started: PlayerSpan[];
  /** The play of the quarter before. */
  before?: PlayId;
}
/** What a play stands on tonight, before his call counts. */
export function playStands(id: PlayId, yours: Lineup, his: Lineup, t: Tonight, called?: Stands & { id: CallId }): Stands {
  switch (id) {
    case 'attack': return star(yours, his);
    case 'lock': return lock(yours, his, called?.id === 'star' ? called.you : undefined);
    case 'threes': return group(yours, his, ALL, shotOf, SMALL, defenseRating);
    case 'pass': return group(yours, his, ALL, playmakingRating, SMALL, defenseRating);
    case 'glass': return group(yours, his, ALL, reboundingRating, ALL, reboundingRating);
    case 'pack': return group(yours, his, ALL, defenseRating, BIG, offenseRating);
    case 'inside': return group(yours, his, BIG, offenseRating, BIG, defenseRating);
    case 'press': return group(yours, his, SMALL, defenseRating, SMALL, playmakingRating);
    case 'run': return group(yours, his, SMALL, playmakingRating, BIG, defenseRating);
    case 'hot': {
      const men = at(yours, ALL), hot = men.reduce((a, b) => ((t.points.get(b.id) ?? 0) > (t.points.get(a.id) ?? 0) ? b : a));
      return { you: hot, points: Math.min(4, (t.points.get(hot.id) ?? 0) / 5) };
    }
    case 'mob': return { points: Math.min(3, at(yours, ALL).filter((p) => !t.started.some((q) => q.id === p.id)).length) * 1.5 };
    case 'again': return t.before && t.before !== 'again' ? playStands(t.before, yours, his, t, called) : { points: 0 };
    case 'time': return { points: 0.5 };
    case 'dice': return { points: (DICE.win - DICE.lose) / 2 };
  }
}
/** How the live game plays it. */
const KIND: Record<PlayId, GamePlan['kind']> = { attack: 'attack', lock: 'lock', threes: 'threes', pass: 'pass', glass: 'glass', pack: 'zone', inside: 'paint', press: 'press', run: 'run', hot: 'attack', mob: 'none', again: 'none', time: 'none', dice: 'none' };
const CALL_KIND: Record<CallId, GamePlan['kind']> = { star: 'attack', rain: 'threes', paint: 'paint', press: 'press', zone: 'zone', double: 'none', glass: 'glass', run: 'run' };
const told = (kind: GamePlan['kind'], s: Stands): GamePlan => ({ kind, you: s.you?.id, him: s.him?.id, points: Math.max(-2, Math.min(4, s.points)) });
export const playPlan = (id: PlayId, s: Stands, before?: PlayId): GamePlan => told(KIND[id === 'again' && before ? before : id], s);
export const callPlan = (id: CallId, s: Stands): GamePlan => told(CALL_KIND[id], s);

/* ------------------------------ old teammates ------------------------------ */
const clubs = new Map<string, Set<string>>();
const clubsOf = (p: PlayerSpan): Set<string> => {
  let c = clubs.get(p.id);
  if (!c) {
    c = new Set(teamsForSpan(p).flatMap((t) => Array.from({ length: t.seasonEnd - t.seasonStart + 1 }, (_, i) => `${t.code}${t.seasonStart + i}`)));
    clubs.set(p.id, c);
  }
  return c;
};
/** They really played together: the same club in a season on both their cards. */
export const mates = (a: PlayerSpan, b: PlayerSpan): boolean => a.playerName !== b.playerName && [...clubsOf(a)].some((c) => clubsOf(b).has(c));
export const duosOf = (men: PlayerSpan[]): [PlayerSpan, PlayerSpan][] => men.flatMap((a, i) => men.slice(i + 1).filter((b) => mates(a, b)).map((b): [PlayerSpan, PlayerSpan] => [a, b]));
/** The men who played with him then, everybody in his best such years. */
export function matesOf(p: PlayerSpan, from = 74): PlayerSpan[] {
  const best = new Map<string, PlayerSpan>();
  for (const q of draftPool) if (primeOf(q) >= from && mates(p, q) && primeOf(q) > (best.has(q.playerName) ? primeOf(best.get(q.playerName)!) : 0)) best.set(q.playerName, q);
  return [...best.values()].sort((a, b) => primeOf(b) - primeOf(a));
}
