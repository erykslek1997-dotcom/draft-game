import type { PlayerSpan } from '../data/schema';
import type { Lineup } from './bestFive';
import { computeOffensiveTalent } from './talent';
import { chasedBy, floorEdge, handlerOf, leftAt, NO_FOCUS, onWhom, OPEN, pickEdge, RIM, shooterOf, type AttackFocus, type DefenseFocus, type Focus, type Orders } from './liveGame';
import { STARTER_SLOTS } from './positions';
import { offenseRating } from './ratingScale';

/** Whom a plan of the match is about: a coach may name them, and somebody has to be there when the one he named sits. */
export interface Plan {
  defense: DefenseFocus;
  attack: AttackFocus;
  /** Their man the defense is about: chased, trapped, left open or sent to the line. `also`: the second one of a triangle and two. */
  stop: string;
  also?: string;
  /** The man of your own the ball goes through, and who screens for him in the pick and roll. */
  star: string;
  roll?: string;
  /** Their defender to go at, or `RIM`, or `OPEN`: the man they leave. */
  hunt: string;
  /** Who guards whom, by their man: yours, if you said so. Without it, or while one of the two sits, your assistant decides. */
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
  if (p.defense === 'trap') out.stop = handlerOf(theirs).id;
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
  if (p.guard && !Object.entries(p.guard).every(([a, b]) => here(theirs, a) && here(mine, b))) delete out.guard;
  return out;
}
export const focusOf = (p: Plan, own: Lineup, foes: Lineup): Focus => planOn(p, own, foes);
/** What of a plan makes a difference: the same defense on the same man is the same defense, whomever the other options would have named. */
export const defenseKey = (p: Plan) => [p.defense, ...(p.defense === 'box' || p.defense === 'leave' || p.defense === 'hack' ? [p.stop] : p.defense === 'triangle' ? [...chasedBy(p)].sort() : [])].join();
export const attackKey = (p: Plan) => [p.attack, ...(p.attack === 'iso' ? [p.star] : p.attack === 'pick' ? [p.star, p.roll] : p.attack === 'hunt' ? [p.hunt] : [])].join();
/** What two plans are worth against each other from the bench, in points a hundred trips for your side. `energy`: what is left in everybody's legs. */
export function edgeWith(energy: [Record<string, number>, Record<string, number>], fives: [Lineup, Lineup], plans: [Plan, Plan]): number {
  return floorEdge(fives[0], fives[1], plans.map((p, s): Orders => ({ ...NO_FOCUS, energy: energy[s], focus: focusOf(p, fives[s], fives[1 - s]) })) as [Orders, Orders]);
}
