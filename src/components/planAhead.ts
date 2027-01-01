import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { chaser } from '../engine/defenderFile';
import { defenderProfile } from '../engine/liveDefense';
import { chasedBy, focusFits, goEdge, handlerOf, isZone, leftAt, NO_FOCUS, onWhom, OPEN, openMan, pickEdge, reaches, RIM, shooterOf, takes, wholeNight, type BoxLineStats, type Focus, type Night, type Orders, type TeamNight } from '../engine/liveGame';
import { breakPoints, elapsed, linesOf, menOf, paceIn, secondsOf, starOf, tripsIn, type Match, type Plan, type Side, type State, type Usual } from '../engine/planGame';
import { planOn } from '../engine/planTargets';
import { knownFor } from '../engine/playerFile';
import type { TraitKey } from '../engine/playerTalk';
import { defenseRating, offenseRating } from '../engine/ratingScale';
import { canShoot, deep, getsBack, hitFrom, inTen, names, one, passes, rimOf, runs, steals, tooSlow, tooSmall } from './planFacts';
import { guardSays, say, trouble } from './planSays';
import { looseShooter, MOST, nameOf } from './planWords';

/**
 * What to expect of a plan before anybody plays it (2026-12-27, the user: "to powinno bardziej pokazywać predykcje niż to kto ile rzuci"):
 * two things about their attack and two about yours, each with the fact it rests on, and without a chance of winning. They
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
  /** Minutes of a usual game with as many trips, and so is what a man's `line` says of his. */
  minutes: number;
  trips: [now: number, usually: number];
  line: (side: Side, id: string) => BoxLineStats | undefined;
  team: (side: Side, k: keyof BoxLineStats) => number;
  points: (side: Side) => number;
  breaks: (side: Side) => [now: number, usually: number];
  seconds: (side: Side) => [now: number, usually: number];
  /** What a team, or one man in as many minutes, usually has. */
  usual: (side: Side, k: keyof BoxLineStats, id?: string) => number;
}
export function spentOf(t: Pick<State, 'live'>, u: Usual, from: number, upTo: number): Spent {
  const live = t.live!, had = from ? linesOf(live, from) : null, till = linesOf(live, upTo), last = live.moments[upTo - 1], first = from ? live.moments[from - 1] : null;
  const minutes = Math.max(0.1, (elapsed({ quarter: last.quarter, left: last.left }) - (first ? elapsed({ quarter: first.quarter, left: first.left }) : 0)) / 60) * paceIn(live, u, from, upTo), share = minutes / 48, pace = paceIn(live, u, from, upTo);
  const line = (side: Side, id: string) => {
    const l = till[side][id], was = had?.[side][id];
    const now = l && was ? (Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v - (was as unknown as Record<string, number>)[k]])) as unknown as BoxLineStats) : l;
    return now && { ...now, min: now.min * pace };
  };
  return {
    minutes,
    trips: [share * u.trips, (share * u.trips) / pace],
    line,
    team: (side, k) => Object.keys(till[side]).reduce((v, id) => v + line(side, id)![k], 0),
    points: (side) => last.score[side] - (first?.score[side] ?? 0),
    breaks: (side) => [breakPoints(live, side, from, upTo), u.breaks[side] * share],
    seconds: (side) => [secondsOf(live, side, from, upTo), u.seconds[side] * share],
    usual: (side, k, id) => (id ? ((u.lines[side][id]?.[k] ?? 0) * (line(side, id)?.min ?? 0)) / Math.max(1, u.lines[side][id]?.min ?? 1) : Object.values(u.lines[side]).reduce((v, l) => v + l[k], 0) * share),
  };
}

/* ------------------------------ who has whom ------------------------------ */
/** Who wins this one: the same good defender has more trouble with a star than with anybody else. */
const duel = (p: PlayerSpan, felt: number) => felt - Math.max(0, offenseRating(p) - 88) / 14;
/** How a man copes with the one he guards, in two or three words. `tough`: tens of D-TAL over a usual defender there. */
export function copes(by: PlayerSpan, p: PlayerSpan, on: { tough: number; felt: number }): { text: string; tone?: 'up' | 'dn' } {
  const tough = duel(p, on.felt);
  // he never beats anybody off the dribble, but he does not need to: nobody comes out to him
  if (tough > -1.4 && on.tough <= -1.2 && shooterOf(p) >= 0.6 && offenseRating(p) < 74) return { text: 'leaves him open', tone: 'dn' };
  if (tough >= 1.4) return { text: 'locks him up', tone: 'up' };
  if (tough >= 0.5) return { text: 'makes it hard', tone: 'up' };
  if (tough > -0.6) return { text: 'stays with him' };
  return { text: tough > -1.4 ? 'struggles with him' : tooSmall(by, p) ? 'too small for him' : tooSlow(by, p) ? 'too slow for him' : "can't guard him", tone: 'dn' };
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
/** `theirs`: how they defend, if you know it. */
export type Call = Pick<Plan, 'stop' | 'star' | 'hunt'> & Partial<Pick<Plan, 'defense' | 'attack' | 'guard' | 'also' | 'roll' | 'tempo'>> & { theirs?: Plan };
const top = <T,>(l: T[], f: (x: T) => number) => l.reduce((b, x) => (f(x) > f(b) ? x : b));
const n = (v: number, one: string) => `${Math.round(v)} ${one}${Math.round(v) === 1 ? '' : 's'}`;
/** A man of one side: what he does with nobody told anything, and what he does now, in a whole game. */
export interface Man {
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
export const menUnder = (trips: number, fives: [Lineup, Lineup], call: Call): [Man[], Man[]] => nightUnder(trips, fives, call).men;
/** The same with what each team does besides shooting. */
export function nightUnder(trips: number, fives: [Lineup, Lineup], call: Call): { men: [Man[], Man[]]; team: { was: TeamNight; now: TeamNight }[] } {
  const { theirs: known, ...c } = call, k = trips / 200, mine: Focus = planOn(c as Plan, ...fives), open = c.attack === 'hunt' && c.hunt === OPEN && known, him: Focus = open ? { ...planOn(known, fives[1], fives[0]), attack: undefined } : {};
  const say = (focus: Focus): [Orders, Orders] => [{ ...NO_FOCUS, focus }, { ...NO_FOCUS, focus: him }], plain = wholeNight(fives), ours = wholeNight(fives, say(mine)), was = plain.men, now = ours.men, l = fives.map(menOf) as [PlayerSpan[], PlayerSpan[]];
  const scaled = (x: Night) => ({ ...(Object.fromEntries(Object.entries(x).map(([key, v]) => [key, typeof v === 'number' ? v * k : v])) as unknown as Night), to: x.to.map((v) => v * k) });
  const all = (x: TeamNight): TeamNight => ({ lost: x.lost * k, again: x.again * k, breaks: x.breaks * k }), men = ([0, 1] as const).map((s) => {
    const on = onWhom(l[s], l[1 - s], s ? mine : {});
    return l[s].map((p, i) => {
      const a = scaled(was[s][i]), b = scaled(now[s][i]), x = !s && c.attack === 'hunt' && on[i].by.id === c.hunt ? toward(a, b, HUNTED) : b;
      return { p, i, by: on[i].by, tough: on[i].tough, felt: on[i].felt, was: a, now: x, more: x.pts - a.pts };
    });
  }) as [Man[], Man[]];
  return { men, team: [0, 1].map((s) => ({ was: all(plain.team[s]), now: all(ours.team[s]) })) };
}
/** How far from a usual night it has to be to say it happened: a good part of what the plan should change, for one night is never exact. */
const part = (now: number, was: number, k = 0.3) => 1 + k * (now / Math.max(0.1, was) - 1);
/** How he did against his usual night. */
const pointsOf = (x: Man, side: Side, way: 1 | -1, bar = part(x.now.pts, x.was.pts)) => (s: Spent): Came => {
  const l = s.line(side, x.p.id), usually = (x.was.pts * (l?.min ?? 0)) / 48;
  return { yes: !!l && way * (l.pts - usually * bar) >= 0, facts: l ? `${n(l.pts, 'point')}, ${l.fgm} of ${l.fga}. Usually ${Math.round(usually)}.` : 'He did not play.' };
};
const shotsOf = (x: Man, side: Side, way: 1 | -1, bar = part(x.now.fga, x.was.fga)) => (s: Spent): Came => {
  const l = s.line(side, x.p.id), usually = (x.was.fga * (l?.min ?? 0)) / 48;
  return { yes: !!l && way * (l.fga - usually * bar) >= 0, facts: l ? `${n(l.fga, 'shot')}, usually ${Math.round(usually)}. ${n(l.pts, 'point')}.` : 'He did not play.' };
};
const deepOf = (x: Man, side: Side, bar = part(x.now.tpa, x.was.tpa)) => (s: Spent): Came => {
  const l = s.line(side, x.p.id), usually = (x.was.tpa * (l?.min ?? 0)) / 48;
  return { yes: !!l && l.tpa >= usually * bar, facts: l ? `${l.tpm} of ${l.tpa} from three. Usually takes ${Math.round(usually)}.` : 'He did not play.' };
};
const sum = (l: Man[], when: 'was' | 'now', k: 'tpa' | 'rim' | 'pts') => l.reduce((v, x) => v + x[when][k], 0);
const threesOf = (l: Man[], side: Side, way: 1 | -1) => (s: Spent): Came => {
  const made = s.team(side, 'tpm'), all = s.team(side, 'tpa'), usually = (sum(l, 'was', 'tpa') * s.minutes) / 48, bar = part(sum(l, 'now', 'tpa'), sum(l, 'was', 'tpa'));
  return { yes: way * (all - usually * bar) >= 0, facts: `${made} of ${all} from three. Usually take ${Math.round(usually)}.` };
};
/** More or fewer than usual of something the whole team does. `bar`: how much of the usual it takes. */
const teamOf = (side: Side, k: 'ast' | 'tov' | 'pf', way: 1 | -1, bar: number, what: string) => (s: Spent): Came => {
  const now = s.team(side, k), usually = s.usual(side, k);
  return { yes: way * (now - usually * bar) >= 0, facts: `${n(now, what)}. Usually ${Math.round(usually)}.` };
};
const passesOf = (x: Man, side: Side) => (s: Spent): Came => {
  const l = s.line(side, x.p.id), usually = s.usual(side, 'ast', x.p.id);
  return { yes: !!l && l.ast >= usually * 1.1, facts: l ? `${n(l.ast, 'assist')}. Usually ${Math.round(usually)}.` : 'He did not play.' };
};
const breaksOf = (side: Side, bar: number, way: 1 | -1) => (s: Spent): Came => {
  const [now, was] = s.breaks(side);
  return { yes: way * (now - was * bar) >= 0, facts: `${n(now, 'point')} on the break. Usually ${Math.round(was)}.` };
};

/** Who stands there in the passing lanes, with what he stole if anybody counted it. */
const stealer = (own: PlayerSpan[]) => {
  const p = top(own, steals);
  return say(Number(p.spanLabel.slice(0, 4)) >= 1973 && p.box.spg >= 1 ? 'w.thief' : 'w.thief.old', { thief: nameOf(p), n: one(p.box.spg) });
};
const two = (l: PlayerSpan[], f: (p: PlayerSpan) => number) => { const [a, b] = [...l].sort((x, y) => f(y) - f(x)); return { a: nameOf(a), b: nameOf(b) }; };
const alone = (x: Man) => say('w.alone', { by: nameOf(x.by), G: guardSays(x.by) });
/** Their attack against your pairs and what you take away: what you get, and what you pay for it. */
function theirs(l: Man[], fives: [Lineup, Lineup], c: Call): Ahead[] {
  const own = menOf(fives[0]), mine = planOn(c as Plan, ...fives), out: Ahead[] = [], star = top(l, (x) => offenseRating(x.p)), quiet = top(l, (x) => -x.more), up = top(l, (x) => x.more), more = top(l, (x) => x.now.inThree - x.was.inThree), at = l.find((x) => x.p.id === c.stop);
  const low = (x: Man, why: string): Ahead => ({ key: `quiet:${x.p.id}`, sure: 'likely', text: say(x.now.pts <= 0.8 * x.was.pts ? 't.quiet' : 't.less', { n: nameOf(x.p) }), why, check: x.now.pts <= 0.8 * x.was.pts ? pointsOf(x, 1, -1, part(x.now.pts, x.was.pts, 0.45)) : pointsOf(x, 1, -1) });
  const wall = nameOf(top(own, (p) => defenderProfile(p).rim)), gun = top(l, (x) => (canShoot(x.p) ? x.was.tpa * deep(x.p).v : 0)), inner = top(l, (x) => x.was.rim).p, shoots = { gun: nameOf(gun.p), hit: hitFrom(gun.p) }, can = canShoot(gun.p);
  const open = (x: Man, why: string): Ahead => ({ key: `open:${x.p.id}`, sure: 'risk', text: say('t.open', { n: nameOf(x.p) }), why, check: deepOf(x, 1) }), loose = shooterOf(more.p) >= 0.5 && more.now.tpa - more.was.tpa >= 0.8;
  const fewThrees = (why: string): Ahead => { const n = Math.round(sum(l, 'was', 'tpa')); return n < 16 ? { key: 'few:threes', sure: 'likely', text: say('t.little'), why: say('w.few', { n, m: MOST.threes }), check: threesOf(l, 1, -1) } : { key: 'fewer:threes', sure: 'likely', text: say('t.nothrees'), why, check: threesOf(l, 1, -1) }; };
  const easy = (why: string): Ahead => ({ key: `rim:${up.p.id}`, sure: 'risk', text: say('t.easy', { n: nameOf(up.p) }), why, check: pointsOf(up, 1, 1) });
  const fromDeep = (text: string, why: string): Ahead => ({ key: 'more:threes', sure: 'risk', text, why, check: threesOf(l, 1, 1) });
  if (c.defense === 'switch') {
    const soft = top(own, (p) => -defenseRating(p));
    out.push({ key: 'screens', sure: 'likely', text: say('t.screens'), why: say('w.screens', two(own, chaser)), check: teamOf(1, 'ast', -1, 1, 'assist') });
    out.push({ key: `mismatch:${star.p.id}`, sure: 'risk', text: say('t.mismatch', { star: nameOf(star.p), soft: nameOf(soft) }), why: trouble(soft, star.p), check: pointsOf(star, 1, 1, 1) });
  } else if (c.defense === 'drop') {
    const in1 = top(l, (x) => x.was.rim * (x.was.pts - x.now.pts > 0 ? 1 : 0.2)), shot = top(l.slice(0, 3), (x) => x.now.fga - x.was.fga + 0.02 * x.was.fga), blocker = top(own, (p) => defenderProfile(p).rim);
    out.push({ key: `rim:${in1.p.id}`, sure: 'likely', text: say('t.norim', { n: nameOf(in1.p) }), why: say((blocker.box.bpg ?? 0) >= 1 ? 'w.drop.blocks' : 'w.drop.stands', { wall, n: one(blocker.box.bpg ?? 0) }), check: pointsOf(in1, 1, -1, 1) });
    out.push({ key: `pull:${shot.p.id}`, sure: 'risk', text: say('t.pull', { n: nameOf(shot.p) }), why: say('w.pull', { wall }), check: shotsOf(shot, 1, 1) });
  } else if (c.defense === 'zone23') {
    out.push(quiet.more <= -2.5 && quiet.was.pts >= 15 ? low(quiet, say('w.crowd', { n: quiet.p.id })) : { key: 'less:inside', sure: 'likely', text: say('t.inside'), why: say('w.crowd.team', { wall }), check: innerOf(l, 1, -1) });
    out.push(loose ? open(more, say('w.corner', { hit: hitFrom(more.p) })) : fromDeep(say('t.threes', shoots), can ? say('w.corners', shoots) : say('w.corners.none')));
  } else if (c.defense === 'zone32') {
    out.push(fewThrees(say('w.arc', shoots)));
    out.push(easy(say('w.behind')));
  } else if (c.defense === 'zone131') {
    const see = top(l, (x) => passes(x.p)).p, glass = top(l, (x) => x.p.box.rpg).p;
    out.push(reaches(own, l.map((x) => x.p)) >= 0.75 ? { key: 'lost:them', sure: 'likely', text: say('t.lose'), why: stealer(own), check: teamOf(1, 'tov', 1, 1.08, 'turnover') } : { key: 'few:lost', sure: 'risk', text: say('t.through'), why: say('w.sees', { x: nameOf(see), n: one(passes(see)) }), check: teamOf(1, 'ast', 1, 1, 'assist') });
    out.push(can ? fromDeep(say('t.corners'), say('w.onecorner', shoots)) : { key: 'boards', sure: 'risk', text: say('t.seconds'), why: say('w.oneback', { x: nameOf(glass) }), check: (s) => { const [now, was] = s.seconds(1); return { yes: now >= was * 1.05, facts: `${n(now, 'second shot')}. Usually ${Math.round(was)}.` }; } });
  } else if (c.defense === 'paint') {
    // a man who hardly scores anyway says nothing about the plan
    out.push(quiet.more <= -2.5 && quiet.was.pts >= 15 ? low(quiet, say('w.paint', { wall })) : quiet.more <= -1.5 ? { key: 'less:inside', sure: 'likely', text: say('t.inside'), why: say('w.paint.team', { n: nameOf(inner), wall }), check: innerOf(l, 1, -1) } : { key: 'few:paint', sure: 'likely', text: say('t.little'), why: say('w.paint.few', { n: nameOf(inner), k: inTen(inner, 'rim') }), check: pointsOf(quiet, 1, 1, 0.9) });
    out.push(loose ? open(more, say('w.helps', { by: nameOf(more.by), n: nameOf(more.p), hit: hitFrom(more.p) })) : fromDeep(say('t.threes', shoots), can ? say('w.full', shoots) : say('w.full.none')));
  } else if (c.defense === 'threes') {
    out.push(fewThrees(say('w.glued', { by: nameOf(gun.by), gun: nameOf(gun.p) })));
    out.push(easy(say('w.in.alone', { by: nameOf(up.by) })));
  } else if ((c.defense === 'box' || c.defense === 'triangle') && at) {
    const chased = l.filter((x) => chasedBy(c).includes(x.p.id)), rest = l.filter((x) => !chased.includes(x)), next = top(rest, (x) => x.now.fga - x.was.fga);
    out.push(low(at, say('w.gum', { by: nameOf(at.by), G: guardSays(at.by) })));
    out.push(shooterOf(next.p) >= 0.5 ? open(next, say('w.rest', { k: c.defense === 'box' ? 'four' : 'three', hit: hitFrom(next.p) })) : { key: `next:${next.p.id}`, sure: 'risk', text: say('t.next', { n: nameOf(next.p) }), why: say('w.watch', { stars: names(chased.map((x) => x.p)) }), check: shotsOf(next, 1, 1) });
  } else if (c.defense === 'trap') {
    const ball = l.find((x) => x.p.id === mine.stop) ?? star, next = top(l.filter((x) => x !== ball), (x) => x.now.fga - x.was.fga), brings = ball.p === handlerOf(l.map((x) => x.p)), hard = brings ? takes(own, l.map((x) => x.p)) >= 0.9 : passes(ball.p) < 4.5;
    out.push({ key: `trap:${ball.p.id}`, sure: 'likely', text: say('t.giveup', { n: nameOf(ball.p) }), why: say(brings ? 'w.jump.up' : 'w.jump', two(own, steals)), check: shotsOf(ball, 1, -1) });
    out.push(hard ? { key: `next:${next.p.id}`, sure: 'risk', text: say('t.next', { n: nameOf(next.p) }), why: say('w.two', { ball: nameOf(ball.p) }), check: shotsOf(next, 1, 1) } : { key: `out:${ball.p.id}`, sure: 'risk', text: say('t.out', { n: nameOf(ball.p) }), why: say('w.sees.trap', { n: one(passes(ball.p)) }), check: passesOf(ball, 1) });
  } else if (c.defense === 'scramble') {
    out.push({ key: 'lost:them', sure: 'likely', text: say('t.lose'), why: stealer(own), check: teamOf(1, 'tov', 1, 1.12, 'turnover') });
    out.push(fromDeep(say('t.threes', shoots), can ? say('w.somebody', shoots) : say('w.somebody.none')));
  } else if (c.defense === 'leave' && at) {
    const where = leftAt(at.p), less = top(l.filter((x) => x !== at), (x) => -x.more), pays = where === 'shooter', him = { n: nameOf(at.p) }, by = nameOf(at.by);
    out.push({ key: `left:${at.p.id}`, sure: 'likely', text: say('t.left', him), why: less.more <= -1 ? say('w.left.for', { by, m: nameOf(less.p) }) : say('w.left', { by }), check: shotsOf(at, 1, 1) });
    out.push(where === 'high' ? { key: `reads:${at.p.id}`, sure: 'risk', text: say('t.reads', him), why: passes(at.p) < 4 ? say('w.time.big') : say('w.time', { n: one(passes(at.p)) }), check: passesOf(at, 1) } : { key: `pays:${at.p.id}`, sure: 'risk', text: say(where === 'rim' ? 't.lobs' : pays ? 't.pays3' : 't.pays', him), why: where === 'rim' ? say('w.step', { by }) : pays ? say('w.noone', { hit: hitFrom(at.p) }) : say('w.noone.pts', { n: one(at.p.box.ppg) }), check: pointsOf(at, 1, 1, where === 'rim' ? 1.1 : 1.15) });
  } else if (c.defense === 'hack' && at) {
    const pct = Math.round(at.p.box.ftPct * 100);
    out.push({ key: `line:${at.p.id}`, sure: 'likely', text: say('t.line', { n: nameOf(at.p) }), why: say(pct >= 70 ? 'w.line.good' : 'w.line', { n: pct }), check: (s) => {
      const x = s.line(1, at.p.id), usually = s.usual(1, 'fta', at.p.id);
      return { yes: !!x && x.fta >= Math.max(usually * 1.4, usually + 2), facts: x ? `${x.ftm} of ${x.fta} at the line. Usually takes ${Math.round(usually)}.` : 'He did not play.' };
    } });
    out.push({ key: 'fouls', sure: 'risk', text: say('t.fouls'), why: say('w.six'), check: (s) => {
      const l = own.map((p) => [p, s.line(0, p.id)?.pf ?? 0] as const), most = l.reduce((x, y) => (y[1] > x[1] ? y : x));
      return { yes: most[1] >= Math.max(3, (5.2 * s.minutes) / 48), facts: `${nameOf(most[0])} has ${n(most[1], 'foul')}, all of them ${s.team(0, 'pf')}.` };
    } });
  } else if (c.defense === 'man') {
    out.push({ key: 'alone', sure: 'likely', text: say('t.alone'), why: say('w.nohelp', { star: nameOf(star.p) }), check: teamOf(1, 'ast', -1, 1, 'assist') });
  } else if (c.defense === 'breaks') {
    const run = focusFits(l.map((x) => x.p)).fast;
    out.push(run <= -0.6 ? { key: 'few:breaks', sure: 'likely', text: say('t.little'), why: say('w.slowteam'), check: breaksOf(1, 1, -1) } : { key: 'breaks', sure: 'likely', text: say('t.nobreaks'), why: say('w.home', { ...two(own, getsBack), r: nameOf(top(l, (x) => runs(x.p)).p) }), check: breaksOf(1, 0.85, -1) });
    out.push({ key: `free:${star.p.id}`, sure: 'risk', text: say('t.free', { n: nameOf(star.p) }), why: alone(star), check: pointsOf(star, 1, 1, 0.92) });
  }
  // the pair that worries you most, unless the plan looks after him; in a zone nobody is alone with anybody
  const zone = isZone(c.defense) || c.defense === 'hack' || c.defense === 'switch', worry = top(l, (x) => (c.defense === 'trap' && x.p.id === mine.stop ? -99 : -x.felt * (x.now.pts - 8))), risk = zone ? 0 : -worry.felt * (worry.now.pts - 8);
  const over: Ahead = { key: `over:${worry.p.id}`, sure: 'risk', text: say(worry.now.pts >= 22 ? 't.over' : 't.big', { n: nameOf(worry.p) }), why: trouble(worry.by, worry.p), check: pointsOf(worry, 1, 1, 1.1) };
  // a shooter whom his man loses gets threes he would not have had
  const lost = zone ? null : looseShooter(fives[1], fives[0], c), free = lost && l.find((x) => x.p === lost.p)!;
  if (worry.felt <= -1 && risk >= 14 && (out.length < 2 || (c.defense === 'breaks' && risk >= 24 && !out[0].key.endsWith(worry.p.id)))) out[Math.min(1, out.length)] = over;
  else if (free && c.defense !== 'leave' && c.defense !== 'threes' && c.defense !== 'trap' && !out.some((x) => x.key.endsWith(free.p.id))) out[Math.min(1, out.length)] = { ...open(free, say('w.chase', { hit: hitFrom(free.p), by: nameOf(free.by) })), check: deepOf(free, 1, 1) };
  if (out.length < 2) {
    const held = top(l, (x) => x.felt * (x.now.pts - 8));
    out.push(held.felt >= 0.5 && !c.defense ? { key: `held:${held.p.id}`, sure: 'likely', text: say('t.work', { n: nameOf(held.p) }), why: trouble(held.by, held.p), check: pointsOf(held, 1, -1, 1) } : { key: `free:${star.p.id}`, sure: 'risk', text: say('t.wants', { n: nameOf(star.p) }), why: alone(star), check: pointsOf(star, 1, 1, 1) });
  }
  return out;
}
/** He lives out there, and the ball goes in. */
const outside = (x: Man) => (inTen(x.p, 'three') >= 3 ? say('w.outside', { k: inTen(x.p, 'three') }) : inTen(x.p, 'rim') <= 2 ? say('w.outside.not') : say('w.watchers'));
const fewer = (l: Man[]) => top(l, (x) => x.was.fga - x.now.fga);
/** Your attack against their pairs: what your men make of it, and what can go wrong. */
function yours(l: Man[], them: Man[], c: Call, fives: [Lineup, Lineup]): Ahead[] {
  const foes = them.map((x) => x.p), own = l.map((x) => x.p), wall = top(foes, (p) => defenderProfile(p).rim), met = focusFits(foes), fit = focusFits(own), less = fewer(l), star = l.find((x) => x.p.id === c.star) ?? top(l, (x) => offenseRating(x.p)), prey = l.find((x) => x.by.id === c.hunt), rim = rimOf(foes);
  const cold = (x: Man, why: string): Ahead => ({ key: `less:${x.p.id}`, sure: 'risk', text: say(x.now.fga <= 0.8 * x.was.fga ? 't.hardly' : 't.fewer', { n: nameOf(x.p) }), why, check: shotsOf(x, 0, -1) });
  const inThere = (text: string): Ahead => ({ key: 'in', sure: 'likely', text, why: say(`w.rim.${rim.how}`, { wall: nameOf(rim.p), n: one(rim.p.box.bpg) }), check: innerOf(l, 0, 1) });
  const blocked = (): Ahead => ({ key: `wall:${wall.id}`, sure: 'risk', text: say('t.wall', { n: nameOf(wall) }), why: Number(wall.spanLabel.slice(0, 4)) >= 1973 && wall.box.bpg >= 1 ? say('w.wall.blocks', { n: one(wall.box.bpg) }) : say('w.wall.stands'), check: twosOf(l) });
  const forced = (x: Man): Ahead => ({ key: `hard:${x.p.id}`, sure: 'risk', text: say('t.forces', { n: nameOf(x.p) }), why: trouble(x.by, x.p), check: missesOf(x) });
  if (c.attack === 'iso') {
    const edge = goEdge(star.p, star.tough), him = { n: nameOf(star.p) };
    return [edge >= 0.6 ? { key: `star:${star.p.id}`, sure: 'chance', text: say(edge >= 1.4 ? 't.takes' : 't.more', him), why: trouble(star.by, star.p), check: pointsOf(star, 0, 1) } : forced(star), others(l, star)];
  }
  if (c.attack === 'pick') {
    const p = planOn(c as Plan, ...fives), [a, b] = [p.star, p.roll].map((id) => l.find((x) => x.p.id === id)!), edge = pickEdge(a.p, b.p, foes), ball = nameOf(a.p);
    return [
      { key: `roll:${b.p.id}`, sure: edge >= 0.2 ? 'likely' : 'chance', text: say('t.more', { n: nameOf(b.p) }), why: say('w.offscreen', { ball }), check: pointsOf(b, 0, 1) },
      edge < 0.2 ? { key: 'switch', sure: 'risk', text: say('t.hard'), why: focusFits(foes).arc >= 0.6 ? say('w.switchers', two(foes, chaser)) : say('w.noroll', { roll: nameOf(b.p), n: one(b.p.box.ppg), ball }), check: twosOf(l) } : { key: `feeds:${a.p.id}`, sure: 'chance', text: say('t.finds', { n: ball }), why: say('w.both'), check: passesOf(a, 0) },
    ];
  }
  if (c.attack === 'move') {
    const best = top(own, passes);
    return [
      { key: 'ball', sure: 'likely', text: say('t.ball'), why: passes(best) >= 6 ? say('w.passer', { a: nameOf(best), n: one(passes(best)) }) : say('w.passers', two(own, passes)), check: teamOf(0, 'ast', 1, 1.03, 'assist') },
      { ...cold(star, say('w.shares', { n: Math.round(star.p.fga) })), key: `shares:${star.p.id}` },
    ];
  }
  if (c.attack === 'hunt' && c.hunt === RIM) return [inThere(say('t.torim')), met.paint >= 0.6 ? blocked() : cold(less, outside(less))];
  if (c.attack === 'hunt' && c.hunt === OPEN) {
    const free = c.theirs && openMan(own, planOn(c.theirs, fives[1], fives[0])), him = free && l.find((x) => x.p === free);
    return him
      ? [{ key: `free:${him.p.id}`, sure: 'chance', text: say('t.lot', { n: nameOf(him.p) }), why: say('w.free', { n: one(him.p.box.ppg) }), check: shotsOf(him, 0, 1) }, others(l, him)]
      : [{ key: 'nobody', sure: 'risk', text: say('t.nobody'), why: say('w.allfive'), check: twosOf(l) }];
  }
  if (c.attack === 'hunt' && prey) {
    const weak = -prey.felt;
    return [weak >= 0 ? { key: `hunt:${prey.p.id}`, sure: 'chance', text: say(weak >= 1 ? 't.night' : 't.lot', { n: nameOf(prey.p) }), why: trouble(prey.by, prey.p), check: pointsOf(prey, 0, 1) } : { ...forced(prey), key: `hunt:${prey.p.id}` }, others(l, prey)];
  }
  if (c.attack === 'inside') {
    const [a, b] = [...l].sort((x, y) => y.now.rim - x.now.rim);
    return [inThere(say('t.low', { a: nameOf(a.p), b: nameOf(b.p) })), met.paint >= 0.6 ? blocked() : cold(less, outside(less))];
  }
  if (c.attack === 'threes') {
    const gun = top(l, (x) => x.now.inThree - x.was.inThree), bad = fit.threes <= -0.6 || met.arc >= 0.9, can = own.filter(canShoot).length;
    return [
      { key: `three:${gun.p.id}`, sure: 'chance', text: say('t.fly', { n: nameOf(gun.p) }), why: say('w.chase', { hit: hitFrom(gun.p), by: nameOf(gun.by) }), check: deepOf(gun, 0) },
      bad ? { key: 'cold', sure: 'risk', text: say('t.cold'), why: met.arc >= 0.9 ? say('w.getout', two(foes, chaser)) : can ? say('w.bricks', { k: ['', 'one', 'two', 'three', 'four', 'five'][can] }) : say('w.bricks.none'), check: makesOf(l) } : cold(less, say(inTen(less.p, 'rim') >= 5 ? 'w.rimman' : 'w.rimman.not')),
    ];
  }
  if (c.attack === 'glass') {
    const best = top(own, (p) => p.box.rpg);
    return [
      { key: 'seconds', sure: 'likely', text: say('t.own2'), why: say('w.glass', { a: nameOf(best), n: one(best.box.rpg) }), check: (s) => { const [now, was] = s.seconds(0); return { yes: now >= was * 1.15, facts: `${n(now, 'second shot')}. Usually ${Math.round(was)}.` }; } },
      { key: 'theyrun', sure: 'risk', text: say('t.runon'), why: say('w.gone', { r: nameOf(top(foes, runs)) }), check: breaksOf(1, 1.15, 1) },
    ];
  }
  // nothing chosen yet: where they are weak
  const gift = top(l, (x) => -x.felt * offenseRating(x.p)), soft = foes.reduce((x, p) => (defenseRating(p) < defenseRating(x) ? p : x));
  return [gift.felt <= -0.6 ? { key: `gift:${gift.p.id}`, sure: 'chance', text: say('t.match', { n: nameOf(gift.p) }), why: trouble(gift.by, gift.p), check: pointsOf(gift, 0, 1, 1) } : { key: 'none', sure: 'risk', text: say('t.none'), why: say('w.softest', { soft: nameOf(soft), G: guardSays(soft) }), check: twosOf(l) }];
}
/** With one man in the middle of everything the other four shoot less. */
const others = (l: Man[], but: Man): Ahead => {
  const rest = l.filter((x) => x !== but), [a, b] = [...rest].sort((x, y) => y.was.pts - x.was.pts), why = say('w.watch4', { a: nameOf(a.p), b: nameOf(b.p) }), all = (when: 'was' | 'now') => rest.reduce((v, x) => v + x[when].fga, 0);
  return { key: 'others', sure: 'risk', text: say('t.others'), why, check: (s) => {
    const now = s.team(0, 'fga') - (s.line(0, but.p.id)?.fga ?? 0), usually = (l.reduce((v, x) => v + x.was.fga, 0) * s.minutes - but.was.fga * (s.line(0, but.p.id)?.min ?? 0)) / 48;
    return { yes: now <= usually * part(all('now'), all('was')), facts: `${n(now, 'shot')} without ${nameOf(but.p)}. Usually ${Math.round(usually)}.` };
  } };
};
const innerOf = (l: Man[], side: Side, way: 1 | -1) => (s: Spent): Came => {
  const now = s.team(side, 'fga') - s.team(side, 'tpa'), usually = ((l.reduce((v, x) => v + x.was.fga, 0) - sum(l, 'was', 'tpa')) * s.minutes) / 48, bar = part(l.reduce((v, x) => v + x.now.fga, 0) - sum(l, 'now', 'tpa'), l.reduce((v, x) => v + x.was.fga, 0) - sum(l, 'was', 'tpa'));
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
/** Your tempo: whom it suits, and what it costs. */
function pace(l: Man[], them: Man[], c: Call): Ahead[] {
  const own = l.map((x) => x.p), foes = them.map((x) => x.p), legs = focusFits(own).fast, theirs = focusFits(foes).fast;
  if (c.tempo === 'push')
    return [
      legs <= -0.6 ? { key: 'walk', sure: 'risk', text: say('t.walk'), why: say('w.walk', two(own, (p) => -runs(p))), check: breaksOf(0, 1.25, -1) } : { key: 'run', sure: 'likely', text: say('t.run'), why: say('w.run', two(own, runs)), check: breaksOf(0, 1.1, 1) },
      theirs >= 0.6 ? { key: 'runtoo', sure: 'risk', text: say('t.runtoo'), why: say('w.runtoo', two(foes, runs)), check: breaksOf(1, 1.05, 1) } : { key: 'lost', sure: 'risk', text: say('t.tire'), why: say('w.breathe'), check: teamOf(0, 'tov', 1, 1, 'turnover') },
    ];
  return [
    theirs >= 0.3 && c.defense !== 'breaks' ? { key: 'fewbreaks', sure: 'likely', text: say('t.nobreaks'), why: say('w.back', two(foes, runs)), check: breaksOf(1, 0.85, -1) } : { key: 'short', sure: 'likely', text: say('t.short'), why: say('w.short'), check: (s) => ({ yes: s.trips[0] < s.trips[1] * 0.96, facts: `${Math.round(s.trips[0] / 2)} times down the floor. Usually ${Math.round(s.trips[1] / 2)}.` }) },
    legs >= 0.6 ? { key: 'norun', sure: 'risk', text: say('t.norun'), why: say('w.would', two(own, runs)), check: breaksOf(0, 0.8, -1) } : { key: 'late', sure: 'risk', text: say('t.late'), why: say('w.clock', { n: nameOf(top(l, (x) => goEdge(x.p, x.tough)).p) }), check: twosOf(l) },
  ];
}
/** Two things about their attack and two about yours; with nothing chosen yet, what the pairs alone say. */
export function aheadOf(m: Match, fives: [Lineup, Lineup], c: Call): [Ahead[], Ahead[]] {
  const [mine, his] = menUnder(tripsIn(m), fives, c);
  // where nobody shoots threes there is nothing to expect of them
  const tonight = (l: Ahead[]) => (m.house?.noThrees ? l.filter((x) => !/threes|from three|corner|shooter|at the arc/.test(`${x.text} ${x.why}`)) : l);
  return [tonight(theirs(his, fives, c)), tonight([...yours(mine, his, c, fives), ...(c.tempo ? pace(mine, his, c) : [])])];
}
