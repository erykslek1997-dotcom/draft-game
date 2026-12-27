import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { defenderProfile } from '../engine/liveDefense';
import { breakShare, focusFits, gameThree, goEdge, handlerOf, leftAt, onWhom, OPEN, openMan, paceOf, pickEdge, RIM, SHOOTER_RATE, takes, type AttackFocus, type DefenseFocus } from '../engine/liveGame';
import { offenseRating } from '../engine/ratingScale';
import { menOf, preyOf, whereFrom, type Plan } from '../engine/planGame';
import { planOn } from '../engine/planTargets';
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
/** Who gets his hands on the ball. */
const steals = (p: PlayerSpan) => defenderProfile(p).stl + 0.4 * chaser(p);
const passes = (p: PlayerSpan) => (p.box.apg ?? 0);
type Aim = Pick<Plan, 'stop' | 'also' | 'guard'>;
/** Your defense against these five. `stop`: the one of theirs it is about; `guard`: who has whom, if you said so. */
export function talkDefense(five: Lineup, foes: Lineup, d: DefenseFocus, aim: Aim): string {
  const own = menOf(five), his = menOf(foes), f = focusFits(own), at = his.findIndex((p) => p.id === aim.stop), him = his[at], on = onWhom(his, own, { defense: d, ...aim }), felt = on.map((x, i) => duel(his[i], x.felt));
  const worst = felt.indexOf(Math.min(...felt)), next = felt.indexOf(Math.min(...felt.filter((_, i) => i !== worst)));
  if (d === 'man') {
    const [a, b] = [worst, next].map((i) => `${nameOf(on[i].by)}`);
    return felt[next] <= -1 ? `${a} and ${b} need help with their men, and get none.` : felt[worst] <= -0.6 ? `${a} has ${nameOf(his[worst])} all by himself. The others are fine.` : 'Every one of your men can guard his own.';
  }
  if (d === 'trap') {
    const [a, b] = top(own, steals, 2), h = nameOf(handlerOf(his)), t = takes(own, his);
    return t >= 1.12 ? `${names([a, b])} take the ball away from ${h}.` : t <= 0.85 ? `${h} passes out of it, and somebody is free.` : `${h} has to give the ball up. Then it is four against three.`;
  }
  if (d === 'scramble') {
    const [a, b] = top(own, steals, 2), [slow] = top(own, (p) => -chaser(p), 1), t = takes(own, his);
    return t >= 1.12 ? `${names([a, b])} get their hands on everything. It costs legs.` : t <= 0.85 ? `${nameOf(slow)} is too slow for it. They find the free man.` : 'You win balls, they get open threes, and it costs legs.';
  }
  if (d === 'triangle') {
    const two = [aim.stop, aim.also].map((id) => his.findIndex((p) => p.id === id)).filter((i) => i >= 0), l = two.map((i) => felt[i]), says = two.map((i) => `${nameOf(on[i].by)} takes ${nameOf(his[i])}`).join(', ');
    return two.length < 2 ? 'One of the two sits right now.' : `${says}. ${Math.min(...l) >= 0.5 ? 'Both make it hard.' : Math.max(...l) <= -0.5 ? 'Both have trouble.' : 'The other three have room.'}`;
  }
  if (d === 'leave') {
    if (!him) return 'He sits right now. It starts when he comes in.';
    const l = nameOf(him), by = nameOf(on[at].by);
    return { shooter: `${l} makes open threes. This is a gift for him.`, rim: `${l} never leaves the rim. Help off him and he dunks.`, high: `${l} can't shoot from out there, but he has time to pass.`, drop: `${l} can't shoot. ${by} waits under the rim instead.` }[leftAt(him)];
  }
  if (d === 'hack') {
    if (!him) return 'He sits right now. It starts when he comes in.';
    const pct = Math.round(him.box.ftPct * 100);
    return `${nameOf(him)} makes ${pct}% at the line. ${pct < 54 ? 'That is worse than any shot of theirs.' : 'Not bad enough to hurt them much.'}`;
  }
  if (d === 'paint') {
    const [a, b] = top(own, rimGuard, 2);
    return { good: rimGuard(b) >= 0.9 ? `${names([a, b])} close the lane together.` : `${nameOf(a)} closes the lane. Few score over him.`, fair: `${nameOf(a)} holds the rim well enough.`, bad: `${nameOf(a)} is all you have at the rim, and they will score over him.` }[level(f.paint)];
  }
  if (d === 'threes') {
    const [a, b] = top(own, chaser, 2), [slow] = top(own, (p) => -chaser(p), 1);
    return { good: `${names([a, b])} can chase shooters all night.`, fair: `${nameOf(a)} keeps up with shooters. ${nameOf(slow)} gets there late.`, bad: `Only ${nameOf(a)} keeps up with shooters. The rest get there late.` }[level(f.arc)];
  }
  if (d === 'box') {
    if (!him) return 'He sits right now. It starts when he comes in.';
    const h = nameOf(him), by = nameOf(on[at].by);
    return { good: `${by} chases ${h}, and makes every shot hard.`, fair: `${by} chases ${h}, and stays with him.`, bad: `${by} chases ${h}, and has trouble with him.` }[level(felt[at], 0.5, -0.5)];
  }
  const [a, b] = top(own, (p) => runs(p) + 0.5 * chaser(p), 2);
  return { good: `${names([a, b])} are back before the ball is.`, fair: `${names([a, b])} get back in time.`, bad: `Only ${nameOf(a)} gets back in time.` }[level(f.back)];
}

/** Your attack against these five, with the men you would name for it. `theirs`: how they defend, if you know it. */
export function talkAttack(five: Lineup, foes: Lineup, a: AttackFocus, { star, roll, hunt }: Pick<Plan, 'star' | 'roll' | 'hunt'>, theirs?: Plan): string {
  const own = menOf(five), his = menOf(foes), f = focusFits(own), on = onWhom(own, his, theirs ?? {});
  if (a === 'inside') {
    const [x, y] = top(own, inside, 2);
    return { good: `${names([x, y])} score inside on anybody.`, fair: `${names([x, y])} can score inside.`, bad: `Only ${nameOf(x)} feels at home inside.` }[level(f.inside)];
  }
  if (a === 'threes') {
    const [x, y] = top(own, shoots, 2), [cold] = top(own, (p) => -shoots(p), 1);
    return { good: `Leave ${nameOf(x)} or ${nameOf(y)} alone and it goes in.`, fair: `${names([x, y])} can shoot. ${shoots(cold) > 0.2 ? 'The others pick their spots' : `${nameOf(cold)} can't`}.`, bad: `${nameOf(x)} can shoot. Most of the others can't.` }[level(f.threes)];
  }
  if (a === 'iso') {
    const i = Math.max(0, own.findIndex((p) => p.id === star)), s = nameOf(own[i]), by = nameOf(on[i].by);
    return { good: `${s} can score on ${by} all night.`, fair: `${s} can beat ${by}, but not every time.`, bad: `${by} makes it hard for ${s}.` }[level(goEdge(own[i], on[i].tough), 1.8, 1)];
  }
  if (a === 'pick') {
    const p = planOn({ defense: 'man', attack: 'pick', stop: '', star, roll, hunt }, five, foes), [x, y] = [p.star, p.roll].map((id) => own.find((q) => q.id === id)!), v = pickEdge(x, y, his);
    return v >= 1.3 ? `${nameOf(x)} and ${nameOf(y)} are hard to stop together.` : v >= 0.2 ? `${nameOf(x)} runs it, and ${nameOf(y)} goes to the rim.` : focusFits(his).arc >= 0.6 ? `They switch, and ${nameOf(x)} gets nothing out of it.` : `${nameOf(y)} sets a good screen, but nobody fears him after it.`;
  }
  if (a === 'move') {
    const [x, y] = top(own, passes, 2);
    return { good: `${names([x, y])} always find the free man.`, fair: `${nameOf(x)} finds the free man. The others keep it moving.`, bad: `Only ${nameOf(x)} sees the pass. The others hold the ball.` }[level(f.pass)];
  }
  if (a === 'hunt' && hunt === RIM) {
    const wall = nameOf(top(his, rimGuard, 1)[0]), p = focusFits(his).paint;
    return p <= -0.6 ? 'Nobody there protects the rim.' : p >= 0.6 ? `${wall} waits there for everybody.` : `${wall} is there, but one man can't stop everybody.`;
  }
  if (a === 'hunt' && hunt === OPEN) {
    const free = theirs && openMan(own, planOn(theirs, foes, five));
    return free ? `They leave ${nameOf(free)} alone.` : 'Nobody is free. Each of your men has somebody on him.';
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
