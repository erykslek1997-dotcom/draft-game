import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { defenderProfile } from '../engine/liveDefense';
import { breakShare, focusFits, gameThree, goEdge, onWhom, paceOf, SHOOTER_RATE, type AttackFocus, type DefenseFocus } from '../engine/liveGame';
import { offenseRating } from '../engine/ratingScale';
import { menOf, preyOf, whereFrom, type Plan } from '../engine/planGame';
import { nameOf } from './planWords';

/**
 * What your own men have for each plan (2026-12-26, the user: "zamiast fair strong weak może być to bardziej opisowe"): one sentence with
 * their names, from what the engine knows of these ten. What comes out of a plan is in `planAhead.ts`.
 */
type Level = 'good' | 'fair' | 'bad';
const level = (v: number, good = 0.6, bad = -0.6): Level => (v >= good ? 'good' : v <= bad ? 'bad' : 'fair');
const top = (l: PlayerSpan[], f: (p: PlayerSpan) => number, n: number) => [...l].sort((a, b) => f(b) - f(a)).slice(0, n);
const names = (l: PlayerSpan[]) => l.map(nameOf).join(' and ');

const rimGuard = (p: PlayerSpan) => defenderProfile(p).rim;
/** Who runs after shooters: a guard or a wing. A big man may be as good a defender, but nobody sends him out there. */
export const chaser = (p: PlayerSpan) => defenderProfile(p).perimeter - (p.primaryPosition === 'C' ? 1.5 : p.primaryPosition === 'PF' ? 0.5 : 0);
const boards = (p: PlayerSpan) => defenderProfile(p).oreb36;
/** Who scores inside: Ben Wallace took nearly all his shots there, and hardly any. */
const inside = (p: PlayerSpan) => whereFrom(p).rim * Math.max(0, offenseRating(p) - 45);
const shoots = (p: PlayerSpan) => gameThree(p).pct * Math.min(1, gameThree(p).rate / SHOOTER_RATE);
/** Who runs: he finishes breaks, and his teams did run. A pace alone says nothing of a man: James and Wade played on slow teams. */
export const runs = (p: PlayerSpan) => (breakShare(p) - 1) * 2.5 + paceOf(p) / 4 - (p.primaryPosition === 'C' ? 1.5 : p.primaryPosition === 'PF' ? 0.6 : 0);

/** Who wins this one: the same good defender has more trouble with a star than with anybody else. */
export const duel = (p: PlayerSpan, felt: number) => felt - Math.max(0, offenseRating(p) - 88) / 14;
/** Your defense against these five. `stop`: the one of theirs you would send two men at; `guard`: who has whom, if you said so. */
export function talkDefense(five: Lineup, foes: Lineup, d: DefenseFocus, { stop, guard }: Pick<Plan, 'stop' | 'guard'>): string {
  const own = menOf(five), his = menOf(foes), f = focusFits(own), at = his.findIndex((p) => p.id === stop);
  if (d === 'paint') {
    const [a, b] = top(own, rimGuard, 2);
    return { good: rimGuard(b) >= 0.9 ? `${names([a, b])} close the lane together.` : `${nameOf(a)} closes the lane. Few score over him.`, fair: `${nameOf(a)} holds the rim well enough.`, bad: `${nameOf(a)} is all you have at the rim, and they will score over him.` }[level(f.paint)];
  }
  if (d === 'threes') {
    const [a, b] = top(own, chaser, 2), [slow] = top(own, (p) => -chaser(p), 1);
    return { good: `${names([a, b])} can chase shooters all night.`, fair: `${nameOf(a)} keeps up with shooters. ${nameOf(slow)} gets there late.`, bad: `Only ${nameOf(a)} keeps up with shooters. The rest get there late.` }[level(f.arc)];
  }
  if (d === 'star') {
    if (at < 0) return 'He sits right now. It starts when he comes in.';
    const s = nameOf(his[at]), { by, felt } = onWhom(his, own, { defense: 'star', stop, guard })[at];
    return { good: `${nameOf(by)} takes ${s}, and makes every shot hard.`, fair: `${nameOf(by)} takes ${s}, and stays with him.`, bad: `${nameOf(by)} takes ${s}, and needs the help.` }[level(duel(his[at], felt), 0.5, -0.5)];
  }
  const [a, b] = top(own, (p) => runs(p) + 0.5 * chaser(p), 2);
  return { good: `${names([a, b])} are back before the ball is.`, fair: `${names([a, b])} get back in time.`, bad: `Only ${nameOf(a)} gets back in time.` }[level(f.back)];
}

/** Your attack against these five. `star`: whom you would play through; `hunt`: at whose man you would go. */
export function talkAttack(five: Lineup, foes: Lineup, a: AttackFocus, { star, hunt }: Pick<Plan, 'star' | 'hunt'>): string {
  const own = menOf(five), his = menOf(foes), f = focusFits(own), on = onWhom(own, his, {});
  if (a === 'inside') {
    const [x, y] = top(own, inside, 2);
    return { good: `${names([x, y])} score inside on anybody.`, fair: `${names([x, y])} can score inside.`, bad: `Only ${nameOf(x)} feels at home inside.` }[level(f.inside)];
  }
  if (a === 'threes') {
    const [x, y] = top(own, shoots, 2), [cold] = top(own, (p) => -shoots(p), 1);
    return { good: `Leave ${nameOf(x)} or ${nameOf(y)} alone and it goes in.`, fair: `${names([x, y])} can shoot. ${shoots(cold) > 0.2 ? 'The others pick their spots' : `${nameOf(cold)} can't`}.`, bad: `${nameOf(x)} can shoot. Most of the others can't.` }[level(f.threes)];
  }
  if (a === 'star') {
    const i = Math.max(0, own.findIndex((p) => p.id === star)), s = nameOf(own[i]), by = nameOf(on[i].by);
    return { good: `${s} can score on ${by} all night.`, fair: `${s} can beat ${by}, but not every time.`, bad: `${by} makes it hard for ${s}.` }[level(goEdge(own[i], on[i].tough), 1.8, 1)];
  }
  if (a === 'hunt') {
    // the game goes at the weakest one there while the one you named sits, and so does this line
    const prey = his.find((p) => p.id === hunt) ?? preyOf(five, foes), i = Math.max(0, on.findIndex((x) => x.by.id === prey.id)), m = nameOf(own[i]), p = nameOf(prey);
    return { good: `${p} can't stay in front of ${m}.`, fair: `${p} guards ${m}, and struggles with him.`, bad: on[i].tough <= -0.6 && offenseRating(own[i]) < 78 ? `${p} is weak, but they hide him on ${m}.` : `${p} guards ${m}, and knows how.` }[level(-duel(own[i], on[i].felt), 2.1, 0.8)];
  }
  if (a === 'glass') {
    const [x, y] = top(own, boards, 2), big = nameOf(top(his, (p) => defenderProfile(p).dreb36, 1)[0]);
    return { good: `${names([x, y])} own the boards. ${big} has to fight for each one.`, fair: `${names([x, y])} will get their share.`, bad: `Only ${nameOf(x)} goes after misses. ${big} gets most of them.` }[level(f.glass)];
  }
  const [x, y] = top(own, runs, 2);
  return { good: `Your men are used to running. ${names([x, y])} finish it.`, fair: `${names([x, y])} can run. The others will follow.`, bad: `Your men are used to a slower game. Only ${nameOf(x)} runs.` }[level(f.fast)];
}
