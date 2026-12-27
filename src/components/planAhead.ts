import type { PlayerSpan } from '../data/schema';
import { getHeightInches } from '../data/heightLookup';
import type { Lineup } from '../engine/bestFive';
import { defenderProfile } from '../engine/liveDefense';
import { focusFits, goEdge, NO_FOCUS, nightsOf, onWhom, shooterOf, type BoxLineStats, type Focus, type Night, type Orders } from '../engine/liveGame';
import { breakPoints, elapsed, linesOf, menOf, secondsOf, starOf, tripsIn, type Match, type Plan, type Side, type State, type Usual } from '../engine/planGame';
import { knownFor } from '../engine/playerFile';
import type { TraitKey } from '../engine/playerTalk';
import { STARTER_SLOTS } from '../engine/positions';
import { offenseRating } from '../engine/ratingScale';
import { duel, runs } from './planTalk';
import { looseShooter, nameOf } from './planWords';

/**
 * What to expect of a plan before anybody plays it (2026-12-27, the user: "to powinno bardziej pokazywać predykcje niż to kto ile rzuci"):
 * two things about their attack and two about yours, said as an assistant would, without a number and without a chance of winning. They
 * come from the engine's own expectation (`nightsOf`) and they can be wrong: a night has its dice, and nobody knows what the other coach
 * does. Over 500 whole games seven of ten "likely" ones came true, and every other one of the rest. After the game each says so itself.
 */
export type Sure = 'likely' | 'risk' | 'chance';
export const SURE: Record<Sure, string> = { likely: 'Likely', risk: 'Risk', chance: 'Your chance' };
export interface Ahead {
  key: string;
  sure: Sure;
  text: string;
  why: string;
  /** Whether it came true between two moments, and what happened. */
  check: (x: Spent) => Came;
}
export interface Came {
  yes: boolean;
  facts: string;
}
/** What happened in a part of the game, and what is usual there. */
export interface Spent {
  minutes: number;
  line: (side: Side, id: string) => BoxLineStats | undefined;
  team: (side: Side, k: keyof BoxLineStats) => number;
  points: (side: Side) => number;
  breaks: (side: Side) => [now: number, usually: number];
  seconds: (side: Side) => [now: number, usually: number];
}
export function spentOf(t: Pick<State, 'live'>, u: Usual, from: number, upTo: number): Spent {
  const live = t.live!, had = from ? linesOf(live, from) : null, till = linesOf(live, upTo), last = live.moments[upTo - 1], first = from ? live.moments[from - 1] : null;
  const minutes = Math.max(0.1, (elapsed({ quarter: last.quarter, left: last.left }) - (first ? elapsed({ quarter: first.quarter, left: first.left }) : 0)) / 60), share = minutes / 48;
  const line = (side: Side, id: string) => {
    const l = till[side][id], was = had?.[side][id];
    return l && was ? (Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v - (was as unknown as Record<string, number>)[k]])) as unknown as BoxLineStats) : l;
  };
  return {
    minutes,
    line,
    team: (side, k) => Object.keys(till[side]).reduce((v, id) => v + line(side, id)![k], 0),
    points: (side) => last.score[side] - (first?.score[side] ?? 0),
    breaks: (side) => [breakPoints(live, side, from, upTo), u.breaks[side] * share],
    seconds: (side) => [secondsOf(live, side, from, upTo), u.seconds[side] * share],
  };
}

/* ------------------------------ who has whom ------------------------------ */
const SLOT = Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, i])) as Record<string, number>;
/** How a man copes with the one he guards, in two or three words. `tough`: tens of D-TAL over a usual defender there. */
export function copes(by: PlayerSpan, p: PlayerSpan, on: { tough: number; felt: number }): { text: string; tone?: 'up' | 'dn' } {
  const tough = duel(p, on.felt);
  // he never beats anybody off the dribble, but he does not need to: nobody comes out to him
  if (tough > -1.4 && on.tough <= -1.2 && shooterOf(p) >= 0.6 && offenseRating(p) < 74) return { text: 'leaves him open', tone: 'dn' };
  if (tough >= 1.4) return { text: 'locks him up', tone: 'up' };
  if (tough >= 0.5) return { text: 'makes it hard', tone: 'up' };
  if (tough > -0.6) return { text: 'stays with him' };
  return { text: tough > -1.4 ? 'struggles with him' : whyNot(by, p).replace(/^is /, ''), tone: 'dn' };
}
/** Why he can't guard him: too small, too slow, or just no defender. "Carter is too small for him." */
function whyNot(by: PlayerSpan, p: PlayerSpan): string {
  const tall = (getHeightInches(by.playerName) ?? 78) - (getHeightInches(p.playerName) ?? 78), away = SLOT[by.primaryPosition] - SLOT[p.primaryPosition];
  return tall <= -4 || away <= -2 ? 'is too small for him' : tall >= 4 || away >= 2 ? 'is too slow for him' : "can't guard him";
}
/** What he does to you if you let him. */
export function threat(p: PlayerSpan, his: PlayerSpan[]): string {
  if (p === starOf(his)) return 'their star';
  const [key] = knownFor(p, 'attack'), what = key && KNOWN[key];
  return offenseRating(p) < 62 && what !== 'shooter' ? 'no scorer' : (what ?? 'role player');
}
/** What the report says of him, in a word or two. */
const KNOWN: Partial<Record<TraitKey, string>> = {
  deep: 'shooter', catch: 'shooter', move: 'off the ball', create: 'one on one', mid: 'mid-range', post: 'post scorer', rim: 'drives', finish: 'finisher', line: 'draws fouls',
  pass: 'playmaker', bigpass: 'passing big', board: 'second shots', score: 'scorer', stretch: 'shooting big',
};

/* ------------------------------ what to expect ------------------------------ */
export type Call = Pick<Plan, 'stop' | 'star' | 'hunt'> & Partial<Pick<Plan, 'defense' | 'attack' | 'guard'>>;
const names = (l: PlayerSpan[]) => l.map(nameOf).join(' and ');
const top = <T,>(l: T[], f: (x: T) => number) => l.reduce((b, x) => (f(x) > f(b) ? x : b));
const n = (v: number, one: string) => `${Math.round(v)} ${one}${Math.round(v) === 1 ? '' : 's'}`;
/** A man of one side: what he does with nobody told anything, and what he does now, in a whole game. */
interface Man {
  p: PlayerSpan;
  i: number;
  by: PlayerSpan;
  /** How good the man on him is, and how much of it he feels. */
  tough: number;
  felt: number;
  was: Night;
  now: Night;
  more: number;
}
/** They take the defender you go at out for a while: over 400 games this much of it was left. */
const HUNTED = 0.6;
const toward = (a: Night, b: Night, k: number) => ({ ...(Object.fromEntries(Object.entries(a).map(([key, v]) => [key, typeof v === 'number' ? v + ((b as unknown as Record<string, number>)[key] - v) * k : v])) as unknown as Night), to: b.to });
export function menUnder(trips: number, fives: [Lineup, Lineup], c: Call): [Man[], Man[]] {
  const k = trips / 200, mine: Focus = { ...c }, say = (focus: Focus): [Orders, Orders] => [{ ...NO_FOCUS, focus }, NO_FOCUS], was = nightsOf(fives), now = nightsOf(fives, say(mine)), l = fives.map(menOf) as [PlayerSpan[], PlayerSpan[]];
  const scaled = (x: Night) => ({ ...(Object.fromEntries(Object.entries(x).map(([key, v]) => [key, typeof v === 'number' ? v * k : v])) as unknown as Night), to: x.to.map((v) => v * k) });
  return ([0, 1] as const).map((s) => {
    const on = onWhom(l[s], l[1 - s], s ? mine : {});
    return l[s].map((p, i) => {
      const a = scaled(was[s][i]), b = scaled(now[s][i]), x = !s && c.attack === 'hunt' && on[i].by.id === c.hunt ? toward(a, b, HUNTED) : b;
      return { p, i, by: on[i].by, tough: on[i].tough, felt: on[i].felt, was: a, now: x, more: x.pts - a.pts };
    });
  }) as [Man[], Man[]];
}
/** How he did against his usual night: more or less than half of what the plan should change. */
const pointsOf = (x: Man, side: Side, way: 1 | -1, bar = (x.now.pts / x.was.pts + 1) / 2) => (s: Spent): Came => {
  const l = s.line(side, x.p.id), usually = (x.was.pts * (l?.min ?? 0)) / 48;
  return { yes: !!l && way * (l.pts - usually * bar) >= 0, facts: l ? `${n(l.pts, 'point')}, ${l.fgm} of ${l.fga}. Usually ${Math.round(usually)}.` : 'He did not play.' };
};
const shotsOf = (x: Man, side: Side, way: 1 | -1, bar = (x.now.fga / x.was.fga + 1) / 2) => (s: Spent): Came => {
  const l = s.line(side, x.p.id), usually = (x.was.fga * (l?.min ?? 0)) / 48;
  return { yes: !!l && way * (l.fga - usually * bar) >= 0, facts: l ? `${n(l.fga, 'shot')}, usually ${Math.round(usually)}. ${n(l.pts, 'point')}.` : 'He did not play.' };
};
const deepOf = (x: Man, side: Side, bar = (x.now.tpa / Math.max(0.1, x.was.tpa) + 1) / 2) => (s: Spent): Came => {
  const l = s.line(side, x.p.id), usually = (x.was.tpa * (l?.min ?? 0)) / 48;
  return { yes: !!l && l.tpa >= usually * bar, facts: l ? `${l.tpm} of ${l.tpa} from three. Usually takes ${Math.round(usually)}.` : 'He did not play.' };
};
const sum = (l: Man[], when: 'was' | 'now', k: 'tpa' | 'rim' | 'pts') => l.reduce((v, x) => v + x[when][k], 0);
const threesOf = (l: Man[], side: Side, way: 1 | -1) => (s: Spent): Came => {
  const made = s.team(side, 'tpm'), all = s.team(side, 'tpa'), usually = (sum(l, 'was', 'tpa') * s.minutes) / 48, bar = (sum(l, 'now', 'tpa') / sum(l, 'was', 'tpa') + 1) / 2;
  return { yes: way * (all - usually * bar) >= 0, facts: `${made} of ${all} from three. Usually take ${Math.round(usually)}.` };
};
const breaksOf = (side: Side, bar: number, way: 1 | -1) => (s: Spent): Came => {
  const [now, was] = s.breaks(side);
  return { yes: way * (now - was * bar) >= 0, facts: `${n(now, 'point')} on the break. Usually ${Math.round(was)}.` };
};

/** Their attack against your pairs and what you take away: what you get, and what you pay for it. */
function theirs(l: Man[], fives: [Lineup, Lineup], c: Call): Ahead[] {
  const own = menOf(fives[0]), out: Ahead[] = [], star = top(l, (x) => offenseRating(x.p)), quiet = top(l, (x) => -x.more), up = top(l, (x) => x.more), deep = top(l, (x) => x.now.inThree - x.was.inThree), at = l.find((x) => x.p.id === c.stop);
  const low = (x: Man, why: string): Ahead => ({ key: `quiet:${x.p.id}`, sure: 'likely', text: x.now.pts <= 0.8 * x.was.pts ? `${nameOf(x.p)} has a quiet night.` : `${nameOf(x.p)} scores less than usual.`, why, check: pointsOf(x, 1, -1) });
  const wall = top(own, (p) => defenderProfile(p).rim);
  if (c.defense === 'paint') {
    // a man who hardly scores anyway says nothing about the plan
    out.push(quiet.more <= -2.5 && quiet.was.pts >= 15 ? low(quiet, `The lane is full every time he goes inside. ${nameOf(wall)} waits there.`) : quiet.more <= -1.5 ? { key: 'less:inside', sure: 'likely', text: 'They get fewer shots inside.', why: `The lane is full every time they go in. ${nameOf(wall)} waits there.`, check: innerOf(l, 1, -1) } : { key: 'few:paint', sure: 'likely', text: 'This takes little from them.', why: 'Nobody there lives at the rim.', check: pointsOf(quiet, 1, 1, 0.9) });
    out.push(shooterOf(deep.p) >= 0.5 && deep.now.tpa - deep.was.tpa >= 0.8 ? { key: `open:${deep.p.id}`, sure: 'risk', text: `${nameOf(deep.p)} gets open threes.`, why: `${nameOf(deep.by)} helps in the lane and leaves him alone.`, check: deepOf(deep, 1) } : { key: 'more:threes', sure: 'risk', text: 'They take more threes.', why: 'There is no way inside, so they shoot from out there.', check: threesOf(l, 1, 1) });
  } else if (c.defense === 'threes') {
    out.push(quiet.more <= -5 ? low(quiet, 'Somebody runs at him before he can shoot.') : sum(l, 'was', 'tpa') < 16 ? { key: 'few:threes', sure: 'likely', text: 'This takes little from them.', why: 'They hardly shoot threes anyway.', check: threesOf(l, 1, -1) } : { key: 'fewer:threes', sure: 'likely', text: 'They get few open threes.', why: 'Your men stay with the shooters and do not help.', check: threesOf(l, 1, -1) });
    out.push({ key: `rim:${up.p.id}`, sure: 'risk', text: `${nameOf(up.p)} gets easy baskets.`, why: `Everybody is out on the shooters. ${nameOf(up.by)} is alone with him.`, check: pointsOf(up, 1, 1) });
  } else if (c.defense === 'star' && at) {
    const next = top(l.filter((x) => x !== at), (x) => x.now.fga - x.was.fga);
    out.push(low(at, duel(at.p, at.felt) >= 0.5 ? `${nameOf(at.by)} is all over him, and a second man helps.` : `${nameOf(at.by)} can't do it alone, but two men can.`));
    out.push({ key: `next:${next.p.id}`, sure: 'risk', text: `${nameOf(next.p)} gets more shots.`, why: `Two men stand around ${nameOf(at.p)}, so somebody is open.`, check: shotsOf(next, 1, 1) });
  } else if (c.defense === 'breaks') {
    const run = focusFits(l.map((x) => x.p)).fast;
    out.push(run <= -0.6 ? { key: 'few:breaks', sure: 'likely', text: 'This takes little from them.', why: 'They hardly run anyway.', check: breaksOf(1, 1, -1) } : { key: 'breaks', sure: 'likely', text: 'They get few easy baskets on the break.', why: 'Your men are back before the ball is.', check: breaksOf(1, 0.85, -1) });
    out.push({ key: `free:${star.p.id}`, sure: 'risk', text: `${nameOf(star.p)} gets all his shots.`, why: `Once they set up, ${nameOf(star.by)} has no help with him.`, check: pointsOf(star, 1, 1, 0.92) });
  }
  // the pair that worries you most, unless the plan looks after him
  const worry = top(l, (x) => (x.p.id === c.stop && c.defense === 'star' ? 0 : -x.felt * (x.now.pts - 8))), risk = -worry.felt * (worry.now.pts - 8);
  const over: Ahead = { key: `over:${worry.p.id}`, sure: 'risk', text: worry.now.pts >= 22 ? `${nameOf(worry.p)} could take over the game.` : `${nameOf(worry.p)} could have a big night.`, why: `${nameOf(worry.by)} ${whyNot(worry.by, worry.p)}.`, check: pointsOf(worry, 1, 1, 1.15) };
  // a shooter whom his man loses gets threes he would not have had
  const lost = looseShooter(fives[1], fives[0], c), free = lost && l.find((x) => x.p === lost.p)!;
  if (worry.felt <= -1 && risk >= 14 && (out.length < 2 || (risk >= 24 && !out[0].key.endsWith(worry.p.id)))) out[Math.min(1, out.length)] = over;
  else if (free && !out.some((x) => x.key.endsWith(free.p.id))) out[Math.min(1, out.length)] = { key: `open:${free.p.id}`, sure: 'risk', text: `${nameOf(free.p)} gets open threes.`, why: `${nameOf(free.by)} loses him again and again.`, check: deepOf(free, 1, 1) };
  if (!out.length) {
    const held = top(l, (x) => x.felt * (x.now.pts - 8));
    out.push(held.felt >= 0.5 ? { key: `held:${held.p.id}`, sure: 'likely', text: `${nameOf(held.p)} has to work for his points.`, why: `${nameOf(held.by)} makes every shot hard.`, check: pointsOf(held, 1, -1, 1) } : { key: `free:${star.p.id}`, sure: 'risk', text: `${nameOf(star.p)} gets what he wants.`, why: 'Nobody helps on him yet.', check: pointsOf(star, 1, 1, 1) });
  }
  return out;
}
const fewer = (l: Man[]) => top(l, (x) => x.was.fga - x.now.fga);
/** Your attack against their pairs: what your men make of it, and what can go wrong. */
function yours(l: Man[], them: Man[], c: Call): Ahead[] {
  const foes = them.map((x) => x.p), own = l.map((x) => x.p), wall = top(foes, (p) => defenderProfile(p).rim), met = focusFits(foes), fit = focusFits(own), less = fewer(l), star = l.find((x) => x.p.id === c.star) ?? top(l, (x) => offenseRating(x.p)), prey = l.find((x) => x.by.id === c.hunt);
  const cold = (x: Man, why: string): Ahead => ({ key: `less:${x.p.id}`, sure: 'risk', text: x.now.fga <= 0.8 * x.was.fga ? `${nameOf(x.p)} hardly gets the ball.` : `${nameOf(x.p)} gets fewer shots.`, why, check: shotsOf(x, 0, -1) });
  if (c.attack === 'star') {
    const edge = goEdge(star.p, star.tough);
    return [
      edge >= 1.4 ? { key: `star:${star.p.id}`, sure: 'chance', text: `${nameOf(star.p)} takes over the game.`, why: `${nameOf(star.by)} ${whyNot(star.by, star.p)}.`, check: pointsOf(star, 0, 1) }
        : edge >= 0.6 ? { key: `star:${star.p.id}`, sure: 'likely', text: `${nameOf(star.p)} scores more than usual.`, why: `He gets the ball every time, and ${nameOf(star.by)} can't stop all of it.`, check: pointsOf(star, 0, 1) }
          : { key: `hard:${star.p.id}`, sure: 'risk', text: `${nameOf(star.p)} forces bad shots.`, why: `He gets the ball every time, and ${nameOf(star.by)} is all over him.`, check: missesOf(star) },
      others(l, star, `Everything goes through ${nameOf(star.p)}.`),
    ];
  }
  if (c.attack === 'hunt' && prey) {
    const weak = -prey.felt;
    return [
      weak >= 1 ? { key: `hunt:${prey.p.id}`, sure: 'chance', text: `${nameOf(prey.p)} scores at will.`, why: `${nameOf(prey.by)} has to guard him alone, and can't.`, check: pointsOf(prey, 0, 1) } : { key: `hunt:${prey.p.id}`, sure: weak >= 0 ? 'likely' : 'risk', text: weak >= 0 ? `${nameOf(prey.p)} gets a lot of shots.` : `${nameOf(prey.p)} forces bad shots.`, why: weak >= 0 ? `You bring him to ${nameOf(prey.by)} every time.` : `${nameOf(prey.by)} is no weak defender.`, check: weak >= 0 ? pointsOf(prey, 0, 1) : missesOf(prey) },
      others(l, prey, `They stand and watch ${nameOf(prey.p)}.`),
    ];
  }
  if (c.attack === 'inside')
    return [
      { key: 'in', sure: 'likely', text: `${names([...l].sort((a, b) => b.now.rim - a.now.rim).slice(0, 2).map((x) => x.p))} get the ball under the rim.`, why: met.paint <= -0.6 ? 'Nobody there protects it.' : fit.inside >= 0.6 ? 'They score there on anybody.' : 'You go there every time.', check: innerOf(l, 0, 1) },
      met.paint >= 0.6 ? { key: `wall:${wall.id}`, sure: 'risk', text: `${nameOf(wall)} blocks the way.`, why: 'He waits at the rim for everybody.', check: twosOf(l) } : cold(less, 'The ball goes inside, not out to him.'),
    ];
  if (c.attack === 'threes') {
    const gun = top(l, (x) => x.now.inThree - x.was.inThree), bad = fit.threes <= -0.6 || met.arc >= 0.9;
    return [
      { key: `three:${gun.p.id}`, sure: bad ? 'likely' : 'chance', text: `${nameOf(gun.p)} lets it fly.`, why: bad ? 'You look for him behind the line every time.' : `${nameOf(gun.by)} can't leave him alone for a second.`, check: deepOf(gun, 0) },
      bad ? { key: 'cold', sure: 'risk', text: 'Your threes do not fall.', why: met.arc >= 0.9 ? 'They run at every shooter.' : 'Most of your men are no shooters.', check: makesOf(l) } : cold(less, 'He lives inside, and the ball stays out.'),
    ];
  }
  if (c.attack === 'glass')
    return [
      { key: 'seconds', sure: 'likely', text: 'You get second shots after your misses.', why: fit.glass >= 0.6 ? `${names([...own].sort((a, b) => defenderProfile(b).oreb36 - defenderProfile(a).oreb36).slice(0, 2))} own the boards.` : 'Everybody goes after the ball.', check: (s) => { const [now, was] = s.seconds(0); return { yes: now >= was * 1.15, facts: `${n(now, 'second shot')}. Usually ${Math.round(was)}.` }; } },
      { key: 'theyrun', sure: 'risk', text: 'They run on you.', why: 'Nobody is back when you miss.', check: breaksOf(1, 1.15, 1) },
    ];
  if (c.attack === 'fast')
    return [
      fit.fast >= 0.6 ? { key: 'few:run', sure: 'likely', text: 'This adds only a little.', why: 'Your men run all the time anyway.', check: breaksOf(0, 1.25, -1) } : { key: 'run', sure: 'likely', text: 'You get easy baskets on the break.', why: `${nameOf(top(own, runs))} is the first one down the floor.`, check: breaksOf(0, 1.1, 1) },
      { key: 'lost', sure: 'risk', text: 'Your men lose more balls.', why: 'They run all night, and tired men make mistakes.', check: (s) => ({ yes: s.team(0, 'tov') >= (12.5 * s.minutes) / 48, facts: `${n(s.team(0, 'tov'), 'ball')} lost. Usually ${Math.round((12.8 * s.minutes) / 48)}.` }) },
    ];
  // nothing chosen yet: where they are weak
  const gift = top(l, (x) => -x.felt * offenseRating(x.p));
  return [gift.felt <= -0.6 ? { key: `gift:${gift.p.id}`, sure: 'chance', text: `${nameOf(gift.by)} has to guard ${nameOf(gift.p)}.`, why: gift.felt <= -1.4 ? `He ${whyNot(gift.by, gift.p)}.`.replace("He can't guard him", "And he can't") : 'And that is hard for him.', check: pointsOf(gift, 0, 1, 1) } : { key: 'none', sure: 'risk', text: 'Nobody there is easy to beat.', why: 'All of them can guard their man.', check: twosOf(l) }];
}
/** With one man in the middle of everything the other four shoot less. */
const others = (l: Man[], but: Man, why: string): Ahead => {
  const rest = l.filter((x) => x !== but), all = (when: 'was' | 'now') => rest.reduce((v, x) => v + x[when].fga, 0);
  return { key: 'others', sure: 'risk', text: 'The other four get fewer shots.', why, check: (s) => {
    const now = s.team(0, 'fga') - (s.line(0, but.p.id)?.fga ?? 0), usually = (l.reduce((v, x) => v + x.was.fga, 0) * s.minutes - but.was.fga * (s.line(0, but.p.id)?.min ?? 0)) / 48;
    return { yes: now <= (usually * (all('now') / all('was') + 1)) / 2, facts: `${n(now, 'shot')} without ${nameOf(but.p)}. Usually ${Math.round(usually)}.` };
  } };
};
const innerOf = (l: Man[], side: Side, way: 1 | -1) => (s: Spent): Came => {
  const now = s.team(side, 'fga') - s.team(side, 'tpa'), usually = ((l.reduce((v, x) => v + x.was.fga, 0) - sum(l, 'was', 'tpa')) * s.minutes) / 48, bar = ((l.reduce((v, x) => v + x.now.fga, 0) - sum(l, 'now', 'tpa')) / (l.reduce((v, x) => v + x.was.fga, 0) - sum(l, 'was', 'tpa')) + 1) / 2;
  return { yes: way * (now - usually * bar) >= 0, facts: `${n(now, 'shot')} inside the line. Usually ${Math.round(usually)}.` };
};
const missesOf = (x: Man) => (s: Spent): Came => {
  const l = s.line(0, x.p.id), usual = (2 * (x.was.inRim + x.was.inMid) + 3 * x.was.inThree) / Math.max(1, 2 * x.was.fga), now = l && l.fga ? (l.fgm + l.tpm / 2) / l.fga : 1;
  return { yes: now < usual, facts: l ? `${n(l.pts, 'point')}, ${l.fgm} of ${l.fga}.` : 'He did not play.' };
};
const twosOf = (l: Man[]) => (s: Spent): Came => {
  const made = s.team(0, 'fgm') - s.team(0, 'tpm'), all = s.team(0, 'fga') - s.team(0, 'tpa'), usual = l.reduce((v, x) => v + x.was.inRim + x.was.inMid, 0) / l.reduce((v, x) => v + x.was.fga - x.was.tpa, 0);
  return { yes: made < all * usual, facts: `Your twos: ${made} of ${all}.` };
};
const makesOf = (l: Man[]) => (s: Spent): Came => {
  const made = s.team(0, 'tpm'), all = s.team(0, 'tpa'), usual = l.reduce((v, x) => v + x.was.inThree, 0) / l.reduce((v, x) => v + x.was.tpa, 0);
  return { yes: made < all * usual, facts: `Your threes: ${made} of ${all}.` };
};
/** Two things about their attack and two about yours; with nothing chosen yet, what the pairs alone say. */
export function aheadOf(m: Match, fives: [Lineup, Lineup], c: Call): [Ahead[], Ahead[]] {
  const [mine, his] = menUnder(tripsIn(m), fives, c);
  return [theirs(his, fives, c), yours(mine, his, c)];
}
