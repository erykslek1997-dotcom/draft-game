import type { PlayerSpan } from '../data/schema';
import type { Lineup } from './bestFive';
import { computeOffensiveTalent } from './talent';
import { chasedBy, floorEdge, handlerOf, leftAt, NO_FOCUS, onWhom, OPEN, pickEdge, RIM, shooterOf, type AttackFocus, type DefenseFocus, type Focus, type Orders, type Tempo } from './liveGame';
import { STARTER_SLOTS } from './positions';
import { offenseRating } from './ratingScale';

/** Whom a plan of the match is about: a coach may name them, and somebody has to be there when the one he named sits. */
export interface Plan {
  defense: DefenseFocus;
  attack: AttackFocus;
  /** Slow it down, or push it; the usual way when it is not there. */
  tempo?: Tempo;
  /** Their man the defense is about: chased, doubled, left open or sent to the line. `also`: the second one of a triangle and two. */
  stop: string;
  also?: string;
  /** The man of your own the ball goes through, and who screens for him in the pick and roll. */
  star: string;
  roll?: string;
  /** Their defender to go at, or `RIM`, or `OPEN`: the man they leave. */
  hunt: string;
  /** Who guards whom, by their man: yours, if you said so. For the others, and while one of the two sits, your assistant decides. */
  guard?: Record<string, string>;
}
const men = (five: Lineup): PlayerSpan[] => STARTER_SLOTS.map((s) => five[s]!);
/** A man who misses this many free throws is worth a foul on purpose. */
export const BAD_LINE = 0.6;
/** Their best scorers first. */
export const scorers = (l: PlayerSpan[]) => [...l].sort((a, b) => offenseRating(b) - offenseRating(a));
/** The one you can leave alone: he neither shoots nor scores much, and does not wait at the rim for a lob (weights measured over 400 fives). */
export const leaveOf = (l: PlayerSpan[]) => l.reduce((x, p) => (safeToLeave(p) > safeToLeave(x) ? p : x));
const safeToLeave = (p: PlayerSpan) => 90 - computeOffensiveTalent(p) - 23 * shooterOf(p) - (leftAt(p) === 'rim' ? 29 : 0) + (p.primaryPosition === 'C' || p.primaryPosition === 'PF' ? 6 : 0);
/** The one to foul on purpose, if there is one. */
export function hackOf(l: PlayerSpan[]): PlayerSpan | undefined {
  const p = l.reduce((x, q) => (q.box.ftPct < x.box.ftPct ? q : x));
  return p.box.ftPct < BAD_LINE ? p : undefined;
}
/** The two who run a pick and roll best against these five; with `one`, his best partner. */
export function pairOf(own: PlayerSpan[], foes: PlayerSpan[], one?: PlayerSpan): [PlayerSpan, PlayerSpan] {
  let best: [PlayerSpan, PlayerSpan] = [own[0], own[4]], most = -Infinity;
  for (const a of one ? [one] : own) for (const b of own) {
    const v = a === b ? -Infinity : pickEdge(a, b, foes) + (a === handlerOf(own) ? 0.3 : 0);
    if (v > most) [best, most] = [[a, b], v];
  }
  return best;
}
/** Whom to go at: the one whose own man makes the most of him. A weak defender on a man who does not score is hidden well. */
export const preyIn = (own: PlayerSpan[], foes: PlayerSpan[], theirs: Focus = {}) => onWhom(own, foes, theirs).reduce((x, y) => (y.felt < x.felt ? y : x)).by;
/** Can they be defended like this at all? */
export const canDefend = (d: DefenseFocus, foes: PlayerSpan[]) => d !== 'hack' || !!hackOf(foes);
/** Whom this defense is about, when nobody was named. */
export function aimOf(d: DefenseFocus, foes: PlayerSpan[]): Pick<Plan, 'stop' | 'also'> {
  const [a, b] = scorers(foes);
  if (d === 'triangle') return { stop: a.id, also: b.id };
  return { stop: (d === 'trap' ? handlerOf(foes) : d === 'leave' ? leaveOf(foes) : d === 'hack' ? (hackOf(foes) ?? a) : a).id };
}
/** The plan with these ten men: somebody else takes the place of whoever sits. */
export function planOn(p: Plan, own: Lineup, foes: Lineup): Plan {
  const mine = men(own), theirs = men(foes), here = (l: PlayerSpan[], id?: string) => l.find((x) => x.id === id), out: Plan = { ...p };
  if (p.defense === 'trap' && !here(theirs, p.stop)) out.stop = handlerOf(theirs).id;
  else if ((p.defense === 'box' || p.defense === 'triangle' || p.defense === 'leave') && !here(theirs, p.stop)) out.stop = p.defense === 'leave' ? leaveOf(theirs).id : scorers(theirs).find((x) => x.id !== p.also)!.id;
  if (p.defense === 'triangle' && (!here(theirs, p.also) || p.also === out.stop)) out.also = scorers(theirs).find((x) => x.id !== out.stop)!.id;
  if (p.defense !== 'triangle') delete out.also;
  if (p.attack === 'pick') {
    const one = here(mine, p.star), two = here(mine, p.roll);
    const [a, b] = one && two && one !== two ? [one, two] : pairOf(mine, theirs, one);
    Object.assign(out, { star: a.id, roll: b.id });
  } else {
    delete out.roll;
    if (!here(mine, p.star)) out.star = scorers(mine)[0].id;
  }
  if (p.hunt !== RIM && p.hunt !== OPEN && !here(theirs, p.hunt)) out.hunt = preyIn(mine, theirs).id;
  if (p.guard) {
    // while one of the two sits, the other pairs stay as you set them
    const l = Object.entries(p.guard).filter(([a, b]) => here(theirs, a) && here(mine, b));
    if (l.length === 0) delete out.guard;
    else if (l.length < 5) out.guard = Object.fromEntries(l);
  }
  return out;
}
export const focusOf = (p: Plan, own: Lineup, foes: Lineup): Focus => planOn(p, own, foes);
/** What of a plan makes a difference: the same defense on the same man is the same defense, whomever the other options would have named. */
export const defenseKey = (p: Plan) => [p.defense, ...(p.defense === 'box' || p.defense === 'trap' || p.defense === 'leave' || p.defense === 'hack' ? [p.stop] : p.defense === 'triangle' ? [...chasedBy(p)].sort() : [])].join();
export const attackKey = (p: Plan) => [p.attack, ...(p.attack === 'iso' ? [p.star] : p.attack === 'pick' ? [p.star, p.roll] : p.attack === 'hunt' ? [p.hunt] : [])].join();
/** How much of a surprise a defense is when they see it for the first time tonight; man to man is what everybody plays anyway. */
const SURPRISE: Partial<Record<DefenseFocus, number>> = { zone23: 1, zone32: 1, zone131: 1, trap: 1, scramble: 1, box: 1, triangle: 1, leave: 0.5, switch: 0.5, drop: 0.3 };
/** After so many minutes of it they know it, and then they wait for it (`least`). A minute without it, and they forget this much. `seen`: what they remember of a game in which you played
 * it for `long` minutes, up to `most` of a series, and with every game since then `fades` of it. */
export const KNOWN = { after: 6, least: -0.35, forget: 0.93, seen: 3, long: 20, most: 5, fades: 0.7 };
const alike = (a: DefenseFocus, b: DefenseFocus) => (a === b ? 1 : (a.startsWith('zone') && b.startsWith('zone')) || (a === 'box' && b === 'triangle') || (a === 'triangle' && b === 'box') ? 0.5 : 0);
/** A plan, and for how many minutes it was played. */
export interface Stint {
  plan: Plan;
  minutes: number;
}
/** What is left of this defense from the games before this one. */
export const carried = (d: DefenseFocus, games: { plan: Pick<Plan, 'defense'>; minutes: number }[][]) =>
  Math.min(KNOWN.most, games.reduce((v, g) => v * KNOWN.fades + KNOWN.seen * Math.min(1, g.reduce((x, s) => x + alike(d, s.plan.defense) * s.minutes, 0) / KNOWN.long), 0));
/** How many minutes of this defense the other side has in its head: `was` is what they have seen tonight, in order. */
export const seenFor = (d: DefenseFocus, was: { defense: DefenseFocus; minutes: number }[], before = 0) =>
  was.reduce((v, x) => (alike(d, x.defense) ? v + alike(d, x.defense) * x.minutes : v * KNOWN.forget ** x.minutes), before);
/** How new it still is to them: 1 the first time, 0 once they know it, under 0 when they wait for it. */
export const freshAfter = (d: DefenseFocus, seen: number) => (SURPRISE[d] ?? 0) * Math.max(KNOWN.least, 1 - seen / KNOWN.after);
export const surprises = (d: DefenseFocus) => (SURPRISE[d] ?? 0) >= 0.5;
const ORDERS: number[][] = (() => {
  const out: number[][] = [], go = (l: number[]) => (l.length === 5 ? void out.push(l) : [0, 1, 2, 3, 4].forEach((i) => !l.includes(i) && go([...l, i])));
  go([]);
  return out;
})();
/** The best ways to put five men on five others, better first: a good man where the points are, and the weak one where there are none. */
export function guardsFor(off: PlayerSpan[], def: PlayerSpan[], n = 6): Record<string, string>[] {
  const worth = off.map((p) => Math.max(0, computeOffensiveTalent(p) - 45) ** 1.5), felt = off.map((_, i) => ORDERS.slice(0, 5).map((__, j) => onWhom(off, def, { guard: Object.fromEntries(off.map((x, k) => [x.id, def[(k + j - i + 10) % 5].id])) })[i].felt));
  return ORDERS.map((o) => ({ o, v: o.reduce((v, j, i) => v + Math.min(2, felt[i][j]) * worth[i], 0) })).sort((a, b) => b.v - a.v).slice(0, n).map(({ o }) => Object.fromEntries(off.map((p, i) => [p.id, def[o[i]].id])));
}
/** What two plans are worth against each other from the bench, in points a hundred trips for your side. `energy`: what is left in everybody's legs; `fresh`: how new each defense is to the other side. */
export function edgeWith(energy: [Record<string, number>, Record<string, number>], fives: [Lineup, Lineup], plans: [Plan, Plan], fresh: [number, number] = [0, 0]): number {
  return floorEdge(fives[0], fives[1], plans.map((p, s): Orders => ({ ...NO_FOCUS, energy: energy[s], focus: { ...focusOf(p, fives[s], fives[1 - s]), fresh: fresh[s] } })) as [Orders, Orders]);
}
