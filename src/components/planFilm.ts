import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { handlerOf } from '../engine/liveGame';
import { menOf, type Side } from '../engine/planGame';
import { planOn } from '../engine/planTargets';
import { offenseRating } from '../engine/ratingScale';
import type { Call, Man, Spent, nightUnder } from './planAhead';
import type { Came } from './planBet';
import { canShoot, deep, hitFrom, one, passes, rimGuard, rimOf, steals, top } from './planFacts';
import { nameOf } from './planNames';
import { say } from './planSays';

/**
 * One trip with your plan in three steps (2027-01-01, the user: "Brakuje mi żeby to co ustawiamy pokazywało trochę dokładniej jak się
 * zmienia gra", and then "bardziej analitycznie"): who leaves whom, where the ball goes, who shoots, each with the number it rests on, and
 * where it turns: how many of those shots have to fall before the plan costs more than it gives. Which side of it tonight ends up on
 * nobody knows, and it doesn't say what the engine thinks.
 */
export type Spot = [x: number, y: number];
/** `o0` to `o4` have the ball, `d0` to `d4` defend; feet to the right of the basket and out from it. */
export type Who = `${'o' | 'd'}${number}`;
export interface Line {
  kind: 'pass' | 'run' | 'shot';
  from: Who;
  to?: Who;
  bend?: number;
}
export interface Step {
  say: string;
  fact: string;
  at: Record<Who, Spot>;
  ball: Who | 'rim';
  lines: Line[];
  /** Whose names are there, and who stands all alone. */
  names: Who[];
  alone?: Who;
}
export interface Film {
  key: string;
  name: string;
  off: Side;
  men: Record<Who, PlayerSpan>;
  start: Record<Who, Spot>;
  steps: Step[];
  /** Where the plan stops paying, and what that means. */
  turns: [at: string, means: string];
  came: (s: Spent) => Came;
}
type Nights = ReturnType<typeof nightUnder>;
/** A man of the five is on the floor for so much of a game. */
const PLAYS = 0.8;
const r = Math.round, pct = (v: number) => r(100 * v);
const sum = (l: Man[], when: 'was' | 'now', f: keyof Man['was']) => l.reduce((v, x) => v + (x[when][f] as number), 0);
const gains = (l: Man[]) => sum(l, 'now', 'pts') - sum(l, 'was', 'pts');
const best = <T,>(l: T[], f: (x: T) => number) => top(l, f)[0];
const spots = (o: Spot[], d: Spot[]) => Object.fromEntries([...o.map((p, i) => [`o${i}`, p]), ...d.map((p, i) => [`d${i}`, p])]) as Record<Who, Spot>;
/** Between his man and the basket, close enough to touch him. */
const near = ([x, y]: Spot, by = 4.8): Spot => ((d) => [x - (x / d) * by, y - (y / d) * by])(Math.max(0.1, Math.hypot(x, y)));
const cast = (o: PlayerSpan[], d: PlayerSpan[]) => Object.fromEntries([...o.map((p, i) => [`o${i}`, p]), ...d.map((p, i) => [`d${i}`, p])]) as Record<Who, PlayerSpan>;

const makes = (l: Man[], when: 'was' | 'now', three: boolean) => (three ? sum(l, when, 'inThree') : sum(l, when, 'inRim') + sum(l, when, 'inMid')), tries = (l: Man[], when: 'was' | 'now', three: boolean) => (three ? sum(l, when, 'tpa') : sum(l, when, 'fga') - sum(l, when, 'tpa'));
const usual = (l: Man[], three: boolean) => pct(makes(l, 'was', three) / Math.max(1, tries(l, 'was', three)));
/** So many of those shots have to fall until the plan is worth nothing, and how it went: both can be read off the box score. */
function turnsAt(kind: 'three' | 'two', l: Man[], others: Man[], off: Side): Pick<Film, 'turns' | 'came'> {
  const three = kind === 'three', all = tries(l, 'now', three), even = Math.max(1, makes(l, 'now', three) - (gains(l) - gains(others)) / (three ? 3 : 2));
  return {
    turns: [say(`f.turn.${kind}`, { k: r(even), n: r(all) }), say(off ? 'f.turn.theirs' : 'f.turn.yours')],
    came: (s) => {
      const of = three ? s.team(off, 'tpa') : s.team(off, 'fga') - s.team(off, 'tpa'), made = three ? s.team(off, 'tpm') : s.team(off, 'fgm') - s.team(off, 'tpm'), line = r((even * of) / all);
      return { facts: say(off ? `f.came.${kind}` : 'f.came.own.two', { made, all: of, k: line }), night: '', tone: made === line ? undefined : made > line === (off === 0) ? 'up' : 'dn' };
    },
  };
}

/* ------------------------------ two men on one ------------------------------ */
function trap(n: Nights, fives: [Lineup, Lineup], c: Call): Film | undefined {
  const l = n.men[1], plan = planOn({ defense: 'trap', attack: 'inside', ...c }, ...fives), at = l.find((x) => x.p.id === plan.stop) ?? l.find((x) => x.p === handlerOf(l.map((y) => y.p)))!, rest = l.filter((x) => x !== at), free = best(rest, (x) => x.now.fga - x.was.fga), t = at.i, f = free.i;
  const o: Spot[] = [], big = rest.filter((x) => x !== free).sort((a, b) => b.i - a.i);
  o[t] = [-9, 22.3];
  o[f] = canShoot(free.p) && free.now.tpa > 4 ? [14.5, 19.5] : [9, 14.5];
  big.forEach((x, k) => (o[x.i] = ([[-8, 3.5], [21.5, 2], [-21.5, 4]] as Spot[])[k]));
  const d = o.map((p) => near(p)), start = spots(o, d), jump = { ...start, [`d${t}`]: [-5.9, 18.4], [`d${f}`]: [-3.9, 23.6] } as typeof start, back = { ...jump, [`d${f}`]: [2, 20.5] } as typeof start, T: Who = `o${t}`, F: Who = `o${f}`, A: Who = `d${t}`, B: Who = `d${f}`;
  const him = nameOf(at.p), b = nameOf(free.by), n1 = nameOf(free.p), k = passes(at.p), lost = r(PLAYS * (at.was.pts - at.now.pts)), need = Math.max(1, r(PLAYS * (at.was.pts - at.now.pts) + gains(n.men[0])));
  return {
    key: `trap${at.p.id}${free.p.id}`, name: `Two men on ${him}`, off: 1, men: cast(l.map((x) => x.p), l.map((x) => x.by)), start,
    steps: [
      { say: say('f.trap.1', { a: nameOf(at.by), b, him }), fact: say('f.trap.shots', { him, a: r(PLAYS * at.was.fga), b: r(PLAYS * at.now.fga) }), at: jump, ball: T, lines: [{ kind: 'run', from: B }], names: [T, A, B, F] },
      { say: say('f.trap.2', { b, n: n1, him }), fact: say(k >= 5 ? 'f.pass.good' : k >= 3 ? 'f.pass.fair' : 'f.pass.poor', { him, k: one(k) }), at: jump, ball: F, lines: [{ kind: 'pass', from: T, to: F, bend: 4 }], names: [T, F], alone: F },
      { say: say('f.trap.3', { n: n1, b }), fact: canShoot(free.p) ? say('f.hit', { hit: hitFrom(free.p) }) : say('f.scored', { k: one(free.p.box.ppg) }), at: back, ball: 'rim', lines: [{ kind: 'shot', from: F, bend: 4 }], names: [F], alone: F },
    ],
    turns: [say('f.turn.trap', { need }), say(need === lost ? 'f.turn.trap.same' : 'f.turn.trap.more', { him, lost })],
    came: (s) => {
      const line = s.line(1, at.p.id), his = line?.pts ?? 0, more = r(s.points(1) - his - (s.usual(1, 'pts') - s.usual(1, 'pts', at.p.id))), asks = Math.max(1, r((need * s.minutes) / 48));
      return { facts: say('f.came.trap', { him, pts: his, more: `${Math.abs(more)} ${more < 0 ? 'fewer' : 'more'}`, need: asks }), night: '', tone: more === asks ? undefined : more > asks ? 'dn' : 'up' };
    },
  };
}

/* ------------------------------ nobody has a man of his own ------------------------------ */
const ZONE: Record<'zone23' | 'zone32' | 'zone131', Spot[]> = {
  zone23: [[-7, 17], [7, 17], [-12, 5.5], [12, 5.5], [0, 5]],
  zone32: [[0, 18.8], [-14.5, 16], [14.5, 16], [-5.5, 4], [5.5, 4]],
  zone131: [[0, 18.9], [-13, 13.5], [13, 13.5], [0, 12.5], [0, 3.5]],
};
function zone(kind: keyof typeof ZONE, name: string, n: Nights, fives: [Lineup, Lineup]): Film {
  const l = n.men[1], own = menOf(fives[0]), them = l.map((x) => x.p), d = ZONE[kind], inside = kind === 'zone32';
  const gun = inside ? best(l, (x) => x.now.rim - x.was.rim + 0.15 * (x.now.pts - x.was.pts)) : best(l, (x) => (canShoot(x.p) ? 10 : 0) + x.now.tpa * deep(x.p).v), rest = l.filter((x) => x !== gun), ball = best(rest, (x) => passes(x.p) - x.i), wing = best(rest.filter((x) => x !== ball), (x) => deep(x.p).v - (x.i > 3 ? 1 : 0)), [low, other] = rest.filter((x) => x !== ball && x !== wing).sort((a, b) => b.i - a.i);
  const o: Spot[] = [];
  o[ball.i] = [2, 24.2];
  o[wing.i] = [20, 17.5];
  o[other.i] = [-20, 17.5];
  o[low.i] = inside ? [-21.5, 2] : [-7.5, 10.5];
  o[gun.i] = inside ? [1, 10.5] : [21.5, 1.5];
  if (kind === 'zone131') o[low.i] = [-7.5, 2.5];
  const start = spots(o, d), G: Who = `o${gun.i}`, P: Who = `o${ball.i}`, W: Who = `o${wing.i}`, g = nameOf(gun.p), p = nameOf(ball.p), [was3, now3, wasR, nowR] = [sum(l, 'was', 'tpa'), sum(l, 'now', 'tpa'), sum(l, 'was', 'rim'), sum(l, 'now', 'rim')].map(r), team = usual(l, true);
  const shooter = say(canShoot(gun.p) ? 'f.team' : 'f.team.none', { hit: hitFrom(gun.p), w: team }), base = { key: kind + gun.p.id, name, off: 1 as const, men: cast(them, own), start };
  if (kind === 'zone23') {
    const a = { ...start, [P]: [1, 15.5], d0: [-5.5, 18], d1: [7.5, 17.5], d2: [-7.5, 5.5], d3: [6, 6.5], d4: [-0.5, 8.5] } as typeof start, b = { ...start, [P]: [-1, 23.6], d0: [0, 17.5], d1: [14.5, 16], d2: [-6, 5.5], d3: [9.5, 6], d4: [1, 5] } as typeof start, e = { ...b, d3: [13.8, 5.6] } as typeof start;
    return { ...base, ...turnsAt('three', l, n.men[0], 1), steps: [
      { say: say('f.z23.1', { p }), fact: say('f.rim.fewer', { a: wasR, b: nowR }), at: a, ball: P, lines: [{ kind: 'run', from: P }], names: [P, 'd4'] },
      { say: say('f.z23.2', { w: nameOf(wing.p) }), fact: say('f.three.more', { a: was3, b: now3 }), at: b, ball: W, lines: [{ kind: 'pass', from: P, to: W, bend: 2 }], names: [W] },
      { say: say('f.corner', { n: g, d: nameOf(own[3]) }), fact: shooter, at: e, ball: 'rim', lines: [{ kind: 'pass', from: W, to: G, bend: -2 }, { kind: 'shot', from: G, bend: 5 }], names: [G, 'd3'], alone: G },
    ] };
  }
  if (inside) {
    const a = { ...start, d0: [1, 19.4], d2: [16, 15] } as typeof start, b = { ...a, d0: [2, 18] } as typeof start, e = { ...b, [G]: [0, 6.5], d3: [-5, 3], d4: [5, 3] } as typeof start;
    return { ...base, ...turnsAt('two', l, n.men[0], 1), steps: [
      { say: say('f.z32.1'), fact: say('f.three.fewer', { a: was3, b: now3 }), at: a, ball: W, lines: [{ kind: 'pass', from: P, to: W, bend: 2 }], names: [P, W] },
      { say: say('f.z32.2', { n: g }), fact: say('f.rim.more', { a: wasR, b: nowR }), at: b, ball: G, lines: [{ kind: 'pass', from: W, to: G, bend: 3 }], names: [G], alone: G },
      { say: say('f.z32.3', { n: g, a: nameOf(own[3]), b: nameOf(own[4]) }), fact: say('f.rim.usual', { w: usual(l, false) }), at: e, ball: 'rim', lines: [{ kind: 'run', from: G }], names: [G, 'd3', 'd4'] },
    ] };
  }
  const was = r(n.team[1].was.lost), now = r(n.team[1].now.lost), thief = best(own, steals), a = { ...start, d2: [15.5, 15.5], d0: [3, 19.1] } as typeof start, e = { ...a, d4: [12.6, 4.2] } as typeof start;
  return { ...base, ...turnsAt('three', l, n.men[0], 1), steps: [
    { say: say('f.z131.1', { thief: nameOf(thief) }), fact: now > was ? say('f.lost.more', { a: was, b: now }) : say('f.lost.same', { a: was }), at: a, ball: W, lines: [{ kind: 'pass', from: P, to: W, bend: 2 }], names: [P, W, `d${own.indexOf(thief)}`] },
    { say: say('f.z131.2', { d: nameOf(own[4]) }), fact: say('f.three.more', { a: was3, b: now3 }), at: a, ball: G, lines: [{ kind: 'pass', from: W, to: G, bend: -2 }], names: [G, 'd4'], alone: G },
    { say: say('f.corner', { n: g, d: nameOf(own[4]) }), fact: shooter, at: e, ball: 'rim', lines: [{ kind: 'shot', from: G, bend: 5 }], names: [G, 'd4'], alone: G },
  ] };
}

/* ------------------------------ your attack ------------------------------ */
function inside(n: Nights): Film {
  const l = n.men[0], them = l.map((x) => x.by), x = best(l.slice(2), (y) => y.now.rim * Math.max(1, offenseRating(y.p) - 40) * (y.i > 2 ? 1.5 : 1)), rest = l.filter((y) => y !== x), ball = best(rest, (y) => passes(y.p) - y.i), others = rest.filter((y) => y !== ball), rim = rimOf(them), helps = x.by === rim.p ? best(others, (y) => rimGuard(y.by)) : l.find((y) => y.by === rim.p)!;
  const o: Spot[] = [], from: Spot[] = helps === ball ? [[-18, 18], [-21.5, 3], [-1, 23.9]] : [[-10, 11], [-20, 18], [-1, 23.9]];
  o[x.i] = [8.5, 3.5];
  o[ball.i] = [16.5, 18.5];
  // the one his help comes from stands closest
  [...(helps === ball ? [] : [helps]), ...others.filter((y) => y !== helps)].forEach((y, k) => (o[y.i] = from[k]));
  const d = o.map((p) => near(p)), start = spots(o, d), X: Who = `o${x.i}`, H: Who = `d${helps.i}`, P: Who = `o${ball.i}`, a = { ...start, [`d${x.i}`]: [3.7, 2.6] } as typeof start, b = { ...a, [H]: [5.5, 8] } as typeof start, e = { ...b, [X]: [6.5, 1] , [`d${x.i}`]: [1.8, 3.6], [H]: [6.2, 6.1] } as typeof start;
  const w = usual(l, false), name = nameOf(x.p);
  return {
    key: `inside${x.p.id}`, name: 'Go inside', off: 0, men: cast(l.map((y) => y.p), them), start, ...turnsAt('two', l, n.men[1], 0),
    steps: [
      { say: say('f.in.1', { x: name, p: nameOf(ball.p) }), fact: say('f.in.more', { a: r(sum(l, 'was', 'rim')), b: r(sum(l, 'now', 'rim')) }), at: a, ball: X, lines: [{ kind: 'pass', from: P, to: X, bend: -2 }], names: [P, X] },
      { say: say('f.in.2', { h: nameOf(helps.by), m: nameOf(helps.p) }), fact: rim.how === 'blocks' ? say(x.by === rim.p ? 'f.in.blocks.on' : 'f.in.blocks', { wall: nameOf(rim.p), x: name, k: one(rim.p.box.bpg) }) : rim.how === 'stands' ? say('f.in.stands', { wall: nameOf(rim.p) }) : say('f.in.none'), at: b, ball: X, lines: [{ kind: 'run', from: H }], names: [X, H, `o${helps.i}`] },
      { say: say('f.in.3', { x: name }), fact: say('f.in.usual', { w }), at: e, ball: 'rim', lines: [], names: [X, `d${x.i}`, H] },
    ],
  };
}
/** The film of this half of the plan, if there is one. */
export function filmOf(side: Side, n: Nights, fives: [Lineup, Lineup], c: Call): Film | undefined {
  if (side) return c.defense === 'trap' ? trap(n, fives, c) : c.defense === 'zone23' ? zone('zone23', '2-3 zone', n, fives) : c.defense === 'zone32' ? zone('zone32', '3-2 zone', n, fives) : c.defense === 'zone131' ? zone('zone131', '1-3-1 zone', n, fives) : undefined;
  return c.attack === 'inside' ? inside(n) : undefined;
}
