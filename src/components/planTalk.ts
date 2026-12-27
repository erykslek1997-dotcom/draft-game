import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { defenderProfile } from '../engine/liveDefense';
import { breakShare, focusFits, gameThree, goEdge, onWhom, paceOf, SHOOTER_RATE, shooterOf, type AttackFocus, type DefenseFocus } from '../engine/liveGame';
import { offenseRating } from '../engine/ratingScale';
import { menOf, weakOf, whereFrom } from '../engine/planGame';
import { nameOf } from './planWords';

/**
 * What the assistant says about each plan (2026-12-26, the user: "zamiast fair strong weak może być to bardziej opisowe"): one sentence
 * about your own men, then what you gain and what you give up, with the names of theirs. It says what the engine does and no more: how
 * much was measured over 165 pairs of teams, for a five made for the plan, a usual one and a bad one. A share holds for the whole team.
 */
export interface Talk {
  /** Your men and this plan. */
  own: string;
  up: string;
  down: string;
}
type Level = 'good' | 'fair' | 'bad';
const level = (v: number, good = 0.6, bad = -0.6): Level => (v >= good ? 'good' : v <= bad ? 'bad' : 'fair');
const top = (l: PlayerSpan[], f: (p: PlayerSpan) => number, n: number, least = -Infinity) => [...l].filter((p) => f(p) >= least).sort((a, b) => f(b) - f(a)).slice(0, n);
const names = (l: PlayerSpan[]) => l.map(nameOf).join(', ').replace(/, ([^,]*)$/, ' and $1');
/** "Jordan gets", "Jordan and O'Neal get". */
const verb = (l: PlayerSpan[], one: string, more: string) => `${names(l)} ${l.length > 1 ? more : one}`;

const rimShots = (p: PlayerSpan) => whereFrom(p).rim * p.fga;
const deepShots = (p: PlayerSpan) => gameThree(p).rate * p.fga * shooterOf(p);
const rimGuard = (p: PlayerSpan) => defenderProfile(p).rim;
const chaser = (p: PlayerSpan) => defenderProfile(p).perimeter;
const boards = (p: PlayerSpan) => defenderProfile(p).oreb36;
const inside = (p: PlayerSpan) => whereFrom(p).rim * offenseRating(p);
const shoots = (p: PlayerSpan) => gameThree(p).pct * Math.min(1, gameThree(p).rate / SHOOTER_RATE);
/** Who runs: he finishes breaks, and his teams did run. A pace alone says nothing of a man: James and Wade played on slow teams. */
const runs = (p: PlayerSpan) => (breakShare(p) - 1) * 2.5 + paceOf(p) / 4 - (p.primaryPosition === 'C' ? 1.5 : p.primaryPosition === 'PF' ? 0.6 : 0);
/** Theirs who live inside, and theirs you can't leave alone behind the arc. */
const insiders = (his: PlayerSpan[]) => top(his, rimShots, 2, 4.5), snipers = (his: PlayerSpan[], n = 3) => top(his, deepShots, n, 1.5);

/** Your defense against these five. `stop`: the one of theirs you would send two men at. */
export function talkDefense(five: Lineup, foes: Lineup, d: DefenseFocus, stop: string): Talk {
  const own = menOf(five), his = menOf(foes), f = focusFits(own), at = his.findIndex((p) => p.id === stop), in2 = insiders(his), out = snipers(his);
  if (d === 'paint') {
    const [a, b] = top(own, rimGuard, 2), l = level(f.paint);
    return {
      own: { good: rimGuard(b) >= 0.9 ? `${names([a, b])} close the lane together.` : `${nameOf(a)} closes the lane. Few score over him.`, fair: `${nameOf(a)} holds the rim well enough.`, bad: `${nameOf(a)} is all you have at the rim, and they will score over him.` }[l],
      up: in2.length ? `${verb(in2, 'gets', 'get')} fewer shots at the rim, and ${l === 'good' ? 'much ' : ''}harder ones. More balls get lost in there, too.` : `They don't live at the rim, so there is not much to take away.`,
      down: `About a third more threes for them${l === 'good' ? '' : ', and better ones'}. ${out.length ? `${verb(out.slice(0, 2), 'is', 'are')} open.` : 'But nobody there is a real shooter.'}`,
    };
  }
  if (d === 'threes') {
    const [a, b] = top(own, chaser, 2), [slow] = top(own, (p) => -chaser(p), 1), l = level(f.arc);
    return {
      own: { good: `${names([a, b])} can chase shooters all night.`, fair: `${nameOf(a)} keeps up with shooters. ${nameOf(slow)} gets there late.`, bad: `Only ${nameOf(a)} keeps up with shooters. The rest get there late.` }[l],
      up: out.length ? `About ${{ good: '40% fewer', fair: 'a third fewer', bad: 'a quarter fewer' }[l]} threes for them, and harder ones. ${verb(out.slice(0, 2), 'feels', 'feel')} it most.` : `They have no real shooters, so there is not much to take away.`,
      down: `They go inside more, and nobody is there to help${in2.length ? ` on ${names(in2)}` : ''}.`,
    };
  }
  if (d === 'star') {
    if (at < 0) return { own: 'He sits right now. It starts when he comes in.', up: 'He gets fewer shots, and harder ones.', down: 'The other four take the shots he used to take.' };
    const s = his[at], { by, tough } = onWhom(his, own, { defense: 'star', stop })[at], l = level(tough, 0.5, -0.5), [next] = top(his.filter((p) => p !== s), offenseRating, 1);
    return {
      own: { good: `${nameOf(by)} takes ${nameOf(s)}, and makes every shot hard.`, fair: `${nameOf(by)} takes ${nameOf(s)}, and stays with him.`, bad: `${nameOf(by)} is your best man for ${nameOf(s)}, and needs the help.` }[l],
      up: `${nameOf(s)} gets about ${l === 'bad' ? 'a quarter' : 'a third'} fewer shots, and harder ones. He loses more balls, too.`,
      down: `He passes out of it, and the other four are more open. ${nameOf(next)} first.`,
    };
  }
  const [a, b] = top(own, (p) => runs(p) + 0.5 * chaser(p), 2), l = level(f.back), run = level(focusFits(his).fast), [quick] = top(his, runs, 1), [star] = top(his, offenseRating, 1);
  return {
    own: { good: `${names([a, b])} are back before the ball is.`, fair: `${names([a, b])} get back in time.`, bad: `Only ${nameOf(a)} gets back in time.` }[l],
    up: run === 'bad' ? `They hardly run, so there is not much to take away.` : `${run === 'good' ? `They love to run, ${nameOf(quick)} first. ` : ''}${{ good: 'Most', fair: 'About two thirds', bad: 'About half' }[l]} of their fast breaks are gone.`,
    down: `Once they set up, nothing changes: ${nameOf(star)} gets all his shots. And fewer second chances for you.`,
  };
}

/** Your attack against these five. `star`: whom you would play through; `hunt`: at whose man you would go. */
export function talkAttack(five: Lineup, foes: Lineup, a: AttackFocus, star: string, hunt: string): Talk {
  const own = menOf(five), his = menOf(foes), f = focusFits(own), theirs = focusFits(his), on = onWhom(own, his, {});
  if (a === 'inside') {
    const [x, y] = top(own, inside, 2), [wall] = top(his, rimGuard, 1), l = level(f.inside);
    return {
      own: { good: `${names([x, y])} score inside on anybody.`, fair: `${names([x, y])} can score inside.`, bad: `Only ${nameOf(x)} feels at home inside.` }[l],
      up: `More shots at the rim, and more free throws.${theirs.paint <= -0.6 ? ' Nobody there protects it well.' : ''}`,
      down: `Fewer threes, and a few more lost balls.${theirs.paint >= 0.6 ? ` And ${nameOf(wall)} waits at the rim.` : ''}`,
    };
  }
  if (a === 'threes') {
    const [x, y] = top(own, shoots, 2), [cold] = top(own, (p) => -shoots(p), 1), can = shoots(cold) > 0.2, out = top(his, chaser, 2), l = level(f.threes);
    return {
      own: { good: `Leave ${nameOf(x)} or ${nameOf(y)} alone and it goes in.`, fair: `${names([x, y])} can shoot. ${can ? 'The others pick their spots' : `${nameOf(cold)} can't`}.`, bad: `${nameOf(x)} can shoot. Most of the others can't.` }[l],
      up: `About a third more threes${{ good: ', and good ones', fair: '', bad: ', but not better ones' }[l]}.`,
      down: `Fewer shots inside and fewer second chances.${theirs.arc >= 0.6 ? ` And ${names(out)} run at every shooter.` : ''}`,
    };
  }
  if (a === 'star') {
    const i = Math.max(0, own.findIndex((p) => p.id === star)), s = own[i], by = on[i].by, l = level(goEdge(s, on[i].tough), 1.8, 1), [next] = top(own.filter((p) => p !== s), offenseRating, 1);
    return {
      own: { good: `${nameOf(s)} can score on ${nameOf(by)} all night.`, fair: `${nameOf(s)} can beat ${nameOf(by)}, but not every time.`, bad: `${nameOf(by)} makes it hard for ${nameOf(s)}.` }[l],
      up: `${nameOf(s)} takes about a quarter more shots${{ good: ', and good ones', fair: '', bad: ', but hard ones' }[l]}.`,
      down: `He gets tired and loses more balls. ${nameOf(next)} and the others shoot less.`,
    };
  }
  if (a === 'hunt') {
    // the game goes at the weakest one there while the one you named sits, and so does this line
    const prey = his.find((p) => p.id === hunt) ?? weakOf(foes), i = Math.max(0, on.findIndex((x) => x.by.id === prey.id)), m = own[i], l = level(-on[i].tough, 2.1, 1);
    return {
      own: { good: `${nameOf(prey)} can't stay in front of ${nameOf(m)}.`, fair: `${nameOf(prey)} guards ${nameOf(m)}, and struggles with him.`, bad: `${nameOf(prey)} guards ${nameOf(m)}, and knows how.` }[l],
      up: `${nameOf(m)} gets about a third more shots${l === 'bad' ? '' : ', easier ones'}, and more free throws.`,
      down: `The others stand and watch. Their shots get a little harder, and a few more balls get lost.`,
    };
  }
  if (a === 'glass') {
    const [x, y] = top(own, boards, 2), [big] = top(his, (p) => defenderProfile(p).dreb36, 1), [quick] = top(his, runs, 1), l = level(f.glass);
    return {
      own: { good: `${names([x, y])} own the boards. ${nameOf(big)} has to fight for each one.`, fair: `${names([x, y])} will get their share.`, bad: `Only ${nameOf(x)} goes after misses. ${nameOf(big)} gets most of them.` }[l],
      up: `About ${{ good: 'two thirds', fair: '50%', bad: 'a third' }[l]} more second chances after your misses.`,
      down: `Nobody is back, so they run.${theirs.fast >= 0.6 ? ` ${nameOf(quick)} loves that.` : ''}`,
    };
  }
  const [x, y] = top(own, runs, 2), l = level(f.fast);
  return {
    own: { good: `Your men are used to running. ${names([x, y])} finish it.`, fair: `${names([x, y])} can run. The others will follow.`, bad: `Your men are used to a slower game. Only ${nameOf(x)} runs.` }[l],
    up: `About 50% more fast breaks, so more easy baskets.`,
    down: `Everybody gets tired sooner, and a few more balls get lost.`,
  };
}
