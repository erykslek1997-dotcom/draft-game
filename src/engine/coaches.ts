import type { PlayerSpan, Position } from '../data/schema';
import { GMS, type Lean } from '../data/gms';
import type { Lineup } from './bestFive';
import { defenderProfile, guardQuality } from './liveDefense';
import { floorEdge, gameThree, LAST, playCoached, SHOOTER_RATE, tripsOf, usualGuard, type BoxLineStats, type CoachStretch, type LiveGameResult, type Orders, type Scheme, type Style, type Tactics, type Until } from './liveGame';
import { estimatedMinutesPerGame } from './minutesPerGame';
import { positionFitMultiplier, STARTER_SLOTS } from './positions';
import { primeOf } from './prime';
import { offenseRating } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';

/**
 * A game between two coaches (2026-12-26, the user: "to ma być rozgrywka dwóch trenerów"). Two benches with the same tools: twice a
 * quarter each one calls an attack and a defense. He attacks, you answer; you attack, he answers. Three time-outs each to stop the
 * game in between, and the last two minutes of a close one go trip by trip: whoever has the ball picks the man, the other guesses.
 * Everything follows from the seed and from what you did so far.
 */
export type Side = 0 | 1;
export interface Club {
  code: string;
  men: PlayerSpan[];
  five: Lineup;
}
export interface Night {
  seed: string;
  clubs: [Club, Club];
  /** How often the other coach follows his habits instead of what is best (0 to 1). */
  habit: number;
}
export type AttackKind = 'usual' | 'go' | 'inside' | 'threes' | 'pass' | 'run';
export type DefenseKind = 'man' | 'double' | 'lock' | 'zone' | 'arc' | 'press' | 'back';
export interface Attack {
  kind: AttackKind;
  /** `go`: the man who gets the ball. */
  id?: string;
}
export interface Defense {
  kind: DefenseKind;
  /** `double` and `lock`: the man it is about, and who takes him. */
  id?: string;
  man?: string;
}
export interface Plan {
  five: Lineup;
  attack: Attack;
  defense: Defense;
}
export interface Clock {
  quarter: number;
  left: number;
}
type Of<T> = Record<string, T>;
/** A part of the game that was played: with what plans, how it ended, and which moments of the game it is. */
export interface Played {
  kind: 'plan' | 'last' | 'out';
  plans: [Plan, Plan];
  tactics: [Tactics, Tactics];
  energy: [Of<number>, Of<number>];
  score: [number, number];
  from: number;
  to: number;
  began: Clock;
  ended: Clock;
  /** `last`: who had the ball, whom he picked and whom the other coach guessed. */
  ball?: Side;
  pick?: string;
  guess?: string;
}
export interface Table {
  /** Two plans to make, one trip to win, or the end. */
  phase: 'plan' | 'last' | 'over';
  /** Why the game stands. */
  why: 'tip' | 'clock' | 'you' | 'him' | 'overtime' | 'last';
  clock: Clock;
  trip: number;
  ball: Side;
  /** Time-outs left. */
  outs: [number, number];
  /** The last two minutes: you took a time-out and know what he is up to. */
  read: boolean;
  live: LiveGameResult | null;
  score: [number, number];
  played: Played[];
  energy: [Of<number>, Of<number>];
  lines: [Of<BoxLineStats>, Of<BoxLineStats>];
  stretches: CoachStretch[];
  /** The table before the last part, for a time-out in the middle of it. */
  before: Table | null;
}
export type Move = { kind: 'plan'; five: Lineup; attack: Attack; defense: Defense } | { kind: 'timeout'; trip: number } | { kind: 'read' } | { kind: 'last'; id: string };

export const OUTS = 3;
/** Twice a quarter. */
const PARTS = 8;
/** What a minute costs, and what sitting down gives back. */
const ENERGY = { run: 2, go: 0.5, chase: 0.4, press: 0.8, pace: 0.6, zone: -0.4, rest: 4.5, quarter: 3, half: 12, timeout: 4 };
/** A man's night, good or bad: nobody is told, you see it in what he scores. */
const FORM = { sd: 0.065, top: 0.13 };
export const FOUL_OUT = 6;
/** This many fouls and he has to be careful: by quarter. */
export const TROUBLE = [2, 3, 4, 5];
/** He takes a time-out when you win a part by this much and there are this many trips left in it. */
const BLEEDS = { by: 8, trips: 8 };
export const menOf = (five: Lineup): PlayerSpan[] => STARTER_SLOTS.map((s) => five[s]!);
const other = (side: Side) => (1 - side) as Side;
export const elapsed = (c: Clock) => (c.quarter < 4 ? 2880 - c.left : 2880 + 300 * (c.quarter - 3) - c.left);
const dice = (n: Night, t: Table, what: string) => mulberry32(hashSeed(`${n.seed}:${what}:${t.trip}:${t.outs.join()}`));

export function forms(n: Night): [Of<number>, Of<number>] {
  return n.clubs.map((c, side) => {
    const rng = mulberry32(hashSeed(`${n.seed}:form:${side}`)), normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    return Object.fromEntries(c.men.map((p) => [p.id, Math.max(-FORM.top, Math.min(FORM.top, normal() * FORM.sd))]));
  }) as [Of<number>, Of<number>];
}
export const linesOf = (live: LiveGameResult | null, upTo?: number): Table['lines'] => {
  const m = live && (upTo === undefined ? live.moments[live.moments.length - 1] : live.moments[upTo - 1]);
  return [0, 1].map((side) => Object.fromEntries((live?.players[side] ?? []).flatMap((p, k) => (m ? [[p.id, m.lines[side][k]]] : [])))) as Table['lines'];
};
export const fouls = (t: Pick<Table, 'lines'>, side: Side, id: string) => t.lines[side][id]?.pf ?? 0;
export const isOut = (t: Pick<Table, 'lines'>, side: Side, id: string) => fouls(t, side, id) >= FOUL_OUT;
export const points = (t: Pick<Table, 'lines'>, side: Side, id: string) => t.lines[side][id]?.pts ?? 0;

/* ------------------------------ what a plan means on the floor ------------------------------ */
/** `p` takes `foe`, and whoever had `foe` takes `p`'s man. */
function swapped(guard: Of<string>, foe: string, p: string): Of<string> {
  const his = Object.keys(guard).find((k) => guard[k] === p);
  return { ...guard, [foe]: p, ...(his ? { [his]: guard[foe] } : {}) };
}
export function guardOf(d: Defense, own: Lineup, foes: Lineup): Of<string> {
  const usual = usualGuard(menOf(foes), menOf(own));
  return d.kind === 'lock' && usual[d.id!] && menOf(own).some((p) => p.id === d.man) ? swapped(usual, d.id!, d.man!) : usual;
}
export function tacticsOf(p: Pick<Plan, 'attack' | 'defense'>, own: Lineup, foes: Lineup): Tactics {
  const { attack: a, defense: d } = p;
  return {
    style: (a.kind === 'usual' || a.kind === 'go' ? 'normal' : a.kind) as Style,
    scheme: (['zone', 'arc', 'press', 'back'].includes(d.kind) ? d.kind : 'man') as Scheme,
    ...(a.kind === 'go' ? { go: a.id } : {}),
    ...(d.kind === 'double' ? { double: d.id } : {}),
    ...(d.kind === 'lock' ? { guard: guardOf(d, own, foes), lock: d.id } : {}),
  };
}

/* ------------------------------ what a coach can see ------------------------------ */
/** How well he shoots tonight against how well he always does, and how much you should believe it: a few shots say little. */
export function heat(p: PlayerSpan, l: BoxLineStats | undefined): number {
  if (!l) return 0;
  const shots = l.fga + 0.44 * l.fta;
  return shots ? Math.max(-0.15, Math.min(0.15, (l.pts / (2 * shots * Math.max(0.45, p.box.tsPct)) - 1) * 0.4 * (shots / (shots + 10)))) : 0;
}
const seen = (n: Night, t: Table, side: Side, tactics: Tactics): Orders => ({ tactics, energy: t.energy[side], form: Object.fromEntries(n.clubs[side].men.map((p) => [p.id, heat(p, t.lines[side][p.id])])) });
const USUAL: Attack = { kind: 'usual' }, MAN: Defense = { kind: 'man' };
/** One end of the floor as it looks from the bench: what an attack is worth against a defense, in points a hundred trips over nobody calling anything. */
export function worth(n: Night, t: Table, side: Side, fives: [Lineup, Lineup], attack: Attack, defense: Defense): number {
  const plan = (s: Side, a: Attack, d: Defense) => tacticsOf(s === side ? { attack: a, defense: MAN } : { attack: USUAL, defense: d }, fives[s], fives[other(s)]);
  const edge = (a: Attack, d: Defense) => floorEdge(fives[0], fives[1], [seen(n, t, 0, plan(0, a, d)), seen(n, t, 1, plan(1, a, d))]);
  return (side ? -1 : 1) * (edge(attack, defense) - edge(USUAL, MAN));
}

/* ------------------------------ the man on the other bench ------------------------------ */
/** What he likes, from how he drafts (`data/gms.ts`): what you can learn about him, and use. */
export type AttackHabit = 'star' | 'hot' | 'weak' | 'inside' | 'threes' | 'pass' | 'run';
export type DefenseHabit = 'double' | 'lock' | 'zone' | 'arc' | 'press';
const ATTACKS: Record<Lean, AttackHabit | null> = { stars: 'star', scoring: 'hot', shooting: 'threes', paint: 'inside', passing: 'pass', depth: 'run', modern: 'threes', old: 'inside', twoWay: 'weak', thrift: 'weak', defense: null };
const DEFENSES: Record<Lean, DefenseHabit> = { stars: 'double', scoring: 'press', shooting: 'arc', paint: 'zone', passing: 'double', depth: 'press', twoWay: 'lock', old: 'zone', modern: 'arc', thrift: 'double', defense: 'lock' };
export function habitsOf(code: string): { attack: AttackHabit; defense: DefenseHabit } {
  const l = GMS[code].leans.map((x) => x[0]), first = l.find((x) => ATTACKS[x]) ?? 'stars', rest = l.find((x) => x !== first) ?? first;
  return { attack: ATTACKS[first]!, defense: DEFENSES[rest] };
}
const top = (l: PlayerSpan[], f: (p: PlayerSpan) => number) => [...l].sort((a, b) => f(b) - f(a))[0];
/** The scorer everybody looks at: by what he has tonight, and by name before that. */
export const scorer = (t: Table, side: Side, five: PlayerSpan[]) => top(five, (p) => points(t, side, p.id) * 100 + offenseRating(p));
export const star = (five: PlayerSpan[]) => top(five, (p) => offenseRating(p));
/** The man your weakest defender has. */
export function soft(attackers: Lineup, defenders: Lineup): PlayerSpan {
  const g = usualGuard(menOf(attackers), menOf(defenders)), d = menOf(defenders);
  return top(menOf(attackers), (p) => -defenderProfile(d.find((x) => x.id === g[p.id])!).dtal * 100 + offenseRating(p));
}
/** The man on this five who would guard `foe` clearly better than the one who has him, at his place and with his size. */
const stopper = (t: Table, side: Side, five: Lineup, foes: Lineup, foe: string): string | null => {
  const at = STARTER_SLOTS.find((s) => foes[s]!.id === foe);
  if (!at) return null;
  const usual = usualGuard(menOf(foes), menOf(five))[foe], able = menOf(five).filter((p) => p.id !== usual && fouls(t, side, p.id) < 5), best = able.length ? top(able, (p) => guardQuality(p, at)) : null;
  return best && guardQuality(best, at) >= guardQuality(menOf(five).find((p) => p.id === usual)!, at) + 5 ? best.id : null;
};
const same = (a: { kind: string; id?: string; man?: string }, b: { kind: string; id?: string; man?: string }) => a.kind === b.kind && a.id === b.id && a.man === b.man;

/** Everything one could call at this end, one idea each. */
function attacks(t: Table, side: Side, five: Lineup, foes: Lineup): Attack[] {
  const men = menOf(five), go = new Set([scorer(t, side, men).id, star(men).id, soft(five, foes).id]);
  return [...[...go].map((id) => ({ kind: 'go' as const, id })), { kind: 'inside' }, { kind: 'threes' }, { kind: 'pass' }, { kind: 'run' }];
}
/** The defenses that say something against this attack. */
function defenses(t: Table, side: Side, five: Lineup, foes: Lineup, a: Attack): Defense[] {
  const man = a.id ?? scorer(t, other(side), menOf(foes)).id, m = stopper(t, side, five, foes, man), double: Defense = { kind: 'double', id: man }, lock: Defense[] = m ? [{ kind: 'lock', id: man, man: m }] : [];
  if (a.kind === 'inside') return [{ kind: 'zone' }, double, { kind: 'press' }, MAN];
  if (a.kind === 'threes') return [{ kind: 'arc' }, MAN, ...lock, { kind: 'press' }, { kind: 'zone' }];
  if (a.kind === 'pass') return [{ kind: 'press' }, MAN, { kind: 'arc' }, { kind: 'zone' }, double];
  if (a.kind === 'run') return [{ kind: 'back' }, MAN, { kind: 'zone' }, { kind: 'press' }];
  return [double, ...lock, { kind: 'zone' }, { kind: 'press' }, { kind: 'arc' }, MAN];
}
/** The five he sends out: rested, and nobody a foul away from the bench. */
export const fiveNow = (n: Night, t: Table, side: Side): Lineup => restedFive(n.clubs[side], t, side, t.played.length ? t.played[t.played.length - 1].plans[side].five : n.clubs[side].five);
const lastPlan = (t: Table) => [...t.played].reverse().find((p) => p.kind === 'plan') ?? null;
const attackCache = new WeakMap<Table, { five: Lineup; attack: Attack }>();
/** What he attacks with next. You see it before you answer: he keeps what works, changes what does not, and has his habits. */
export function hisAttack(n: Night, t: Table, mine: Lineup): { five: Lineup; attack: Attack } {
  const had = attackCache.get(t);
  if (had) return had;
  const rng = dice(n, t, 'attack'), five = fiveNow(n, t, 1), men = menOf(five), h = habitsOf(n.clubs[1].code).attack, last = lastPlan(t);
  const liked: Attack = h === 'star' ? { kind: 'go', id: star(men).id } : h === 'hot' ? { kind: 'go', id: scorer(t, 1, men).id } : h === 'weak' ? { kind: 'go', id: soft(five, mine).id } : { kind: h };
  const was = last?.plans[1].attack, trips = last ? Math.max(1, (last.to - last.from) / 2) : 1, worked = !!last && last.score[1] / trips >= 1.25, there = !!was && (!was.id || men.some((p) => p.id === was.id));
  const roll = rng(), faced = last?.plans[0].defense ?? MAN, d = faced.id && !men.some((p) => p.id === faced.id) ? MAN : faced;
  let attack = liked;
  // the first calls are the ones he always makes: the scouting report is worth reading
  if (!last) attack = liked;
  else if (was && there && worked && roll < 0.7) attack = was;
  else if (rng() >= n.habit || (was && same(was, liked) && !worked)) {
    const l = attacks(t, 1, five, mine).filter((a) => !was || worked || !same(a, was)).map((a) => ({ a, v: worth(n, t, 1, [mine, five], a, d) }));
    attack = l.sort((x, y) => y.v - x.v)[rng() < 0.7 ? 0 : 1].a;
  }
  const out = { five, attack };
  attackCache.set(t, out);
  return out;
}
/** What he always does against this attack. */
export function usualDefense(n: Night, t: Table, mine: Lineup, attack: Attack): Defense | null {
  const { five } = hisAttack(n, t, mine), h = habitsOf(n.clubs[1].code).defense, man = attack.id ?? scorer(t, 0, menOf(mine)).id, m = h === 'lock' ? stopper(t, 1, five, mine, man) : null;
  return h === 'lock' ? (m ? { kind: h, id: man, man: m } : null) : h === 'double' ? { kind: h, id: man } : { kind: h };
}
/** How he answers your attack: he hears the call, and does what he always does, or what is best. */
export function hisDefense(n: Night, t: Table, mine: Lineup, attack: Attack): Defense {
  const rng = dice(n, t, 'defense'), { five } = hisAttack(n, t, mine), usual = usualDefense(n, t, mine, attack);
  if (usual && (!t.played.length || rng() < n.habit)) return usual;
  const l = defenses(t, 1, five, mine, attack).map((d) => ({ d, v: worth(n, t, 0, [mine, five], attack, d) })).sort((x, y) => x.v - y.v);
  return l[rng() < 0.7 ? 0 : Math.min(1, l.length - 1)].d;
}

/* ------------------------------ what you can answer ------------------------------ */
function three<T extends { kind: string; id?: string; man?: string }>(all: { x: T; v: number }[], now: T | null, rng: () => number): T[] {
  const best = [...all].sort((a, b) => b.v - a.v)[0].x, out = [best], kept = now && all.find((a) => same(a.x, now))?.x;
  if (kept && !same(kept, best)) out.push(kept);
  const rest = all.map((a) => a.x).filter((x) => !out.includes(x));
  while (out.length < 3 && rest.length) out.push(rest.splice(Math.floor(rng() * rest.length), 1)[0]);
  return out.map((x) => [rng(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}
/** Three answers to his attack. One of them is right, and one is what you do now, if it still says something. */
export function yourDefenses(n: Night, t: Table, mine: Lineup): Defense[] {
  const his = hisAttack(n, t, mine), all = defenses(t, 0, mine, his.five, his.attack).map((x) => ({ x, v: -worth(n, t, 1, [mine, his.five], his.attack, x) }));
  return three(all, lastPlan(t)?.plans[0].defense ?? null, dice(n, t, 'yours'));
}
/** Three ways to attack him. */
export function yourAttacks(n: Night, t: Table, mine: Lineup): Attack[] {
  const his = hisAttack(n, t, mine), d = lastPlan(t)?.plans[1].defense ?? MAN, faced = d.id && !menOf(mine).some((p) => p.id === d.id) ? MAN : d;
  const all = attacks(t, 0, mine, his.five).map((x) => ({ x, v: worth(n, t, 0, [mine, his.five], x, faced) }));
  return three(all, lastPlan(t)?.plans[0].attack ?? null, dice(n, t, 'ours'));
}

/* ------------------------------ the last two minutes ------------------------------ */
/** Who he goes to when it counts, and whom he takes away from you: a habit you can read. */
export type LastPick = 'star' | 'top' | 'soft' | 'shooter' | 'big';
export type LastGuess = 'star' | 'top';
export const lastHabits = (code: string): { pick: LastPick; guess: LastGuess } => {
  const h = habitsOf(code);
  return { pick: ({ star: 'star', hot: 'top', weak: 'soft', inside: 'big', threes: 'shooter', pass: 'soft', run: 'top' } as const)[h.attack], guess: h.defense === 'lock' || h.defense === 'zone' ? 'star' : 'top' };
};
export const lastMan = (t: Table, side: Side, five: Lineup, foes: Lineup, how: LastPick): PlayerSpan => {
  const men = menOf(five);
  if (how === 'star') return star(men);
  if (how === 'top') return scorer(t, side, men);
  if (how === 'soft') return soft(five, foes);
  if (how === 'shooter') return top(men, (p) => gameThree(p).pct * Math.min(1, gameThree(p).rate / SHOOTER_RATE));
  return top([five.PF!, five.C!], (p) => offenseRating(p));
};
/** The three men the trip can go to. */
export function lastThree(n: Night, t: Table): PlayerSpan[] {
  const fives = finishers(n, t), side = t.ball, five = fives[side], foes = fives[other(side)], h = lastHabits(n.clubs[1].code), men = menOf(five);
  const out = [lastMan(t, side, five, foes, side ? h.pick : h.guess)];
  for (const p of [scorer(t, side, men), star(men), soft(five, foes), ...[...men].sort((a, b) => offenseRating(b) - offenseRating(a))]) if (out.length < 3 && !out.includes(p)) out.push(p);
  return STARTER_SLOTS.map((s) => five[s]!).filter((p) => out.includes(p));
}
/** His half of the trip: the man he goes to, or the man he takes away from you. */
export function hisLast(n: Night, t: Table): string {
  const rng = dice(n, t, 'last'), fives = finishers(n, t), h = lastHabits(n.clubs[1].code), l = lastThree(n, t), usual = lastMan(t, t.ball, fives[t.ball], fives[other(t.ball)], t.ball ? h.pick : h.guess), rest = l.filter((p) => p !== usual);
  return rng() < 0.55 ? usual.id : rest[Math.floor(rng() * rest.length)].id;
}
/** Who finishes the game: the five that is out there, unless somebody fouled out. */
export function finishers(n: Night, t: Table): [Lineup, Lineup] {
  const on = t.played[t.played.length - 1].plans;
  return [0, 1].map((s) => (menOf(on[s].five).some((p) => isOut(t, s as Side, p.id)) ? restedFive(n.clubs[s], t, s as Side, on[s].five) : on[s].five)) as [Lineup, Lineup];
}

/* ------------------------------ who plays ------------------------------ */
/** What a PRIME point is worth against a point of energy. */
const BENCH = { from: 85, legs: 0.45, stay: 1, trouble: 9, late: 25 };
/** The five a careful coach sends out: the best men at their places, unless they are tired or a foul away from trouble. With fewer than five left, those with six fouls play on, as everywhere in the game. */
export function restedFive(club: Club, t: Pick<Table, 'clock' | 'energy' | 'lines'>, side: Side, on: Lineup): Lineup {
  const gone = elapsed(t.clock) / 60, late = gone >= 40, from = gone >= 36 ? BENCH.from - BENCH.late : BENCH.from, now = new Set(menOf(on).map((p) => p.id));
  const able = club.men.filter((p) => !isOut(t, side, p.id)), men = able.length >= 5 ? able : club.men;
  const value = men.map((p) => {
    const e = t.energy[side][p.id], f = fouls(t, side, p.id);
    const base = -BENCH.legs * Math.max(0, from - e) + (now.has(p.id) ? BENCH.stay : 0) - (f >= FOUL_OUT ? 200 : 0) - (!late && f >= TROUBLE[Math.min(3, t.clock.quarter)] ? BENCH.trouble : 0);
    return STARTER_SLOTS.map((s) => primeOf(p) * positionFitMultiplier(p, s) + base);
  });
  let best: number[] = [], most = -Infinity;
  const go = (i: number, pick: number[], v: number) => {
    if (i === 5) {
      if (v > most) [most, best] = [v, [...pick]];
      return;
    }
    for (let k = 0; k < men.length; k++) if (!pick.includes(k)) go(i + 1, [...pick, k], v + value[k][i]);
  };
  go(0, [], 0);
  return Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, men[best[i]]])) as Record<Position, PlayerSpan>;
}
/** What a real 40-minute man loses in a minute, against one who sat for half of his games. */
const wind = (p: PlayerSpan) => Math.max(0.85, Math.min(1.2, 34 / (estimatedMinutesPerGame(p) ?? 32)));
function energyAfter(energy: Of<number>, men: PlayerSpan[], own: Plan, foe: Plan, a: Clock, b: Clock): Of<number> {
  const on = new Set(menOf(own.five).map((p) => p.id)), minutes = (elapsed(b) - elapsed(a)) / 60, chased = guardOf(own.defense, own.five, foe.five)[foe.attack.id ?? star(menOf(foe.five)).id], d = own.defense.kind;
  const breaks = a.quarter === b.quarter && b.left > 0 ? 0 : b.quarter === 2 ? ENERGY.half : ENERGY.quarter;
  return Object.fromEntries(
    men.map((p) => {
      const work = ENERGY.run + (own.attack.id === p.id ? ENERGY.go : 0) + (d !== 'zone' && chased === p.id ? ENERGY.chase : 0) + (d === 'press' ? ENERGY.press : d === 'zone' ? ENERGY.zone : 0) + (own.attack.kind === 'run' ? ENERGY.pace : 0);
      return [p.id, Math.max(0, Math.min(100, energy[p.id] + minutes * (on.has(p.id) ? -work * wind(p) : ENERGY.rest) + breaks))];
    }),
  );
}

/* ------------------------------ the game ------------------------------ */
const kept = new Map<string, Table>();
const grid = (trips: number) => Array.from({ length: PARTS - 1 }, (_, i) => Math.ceil(((i + 1) * trips) / PARTS));
const tripsCache = new WeakMap<Night, number>();
const tripsIn = (n: Night) => {
  let v = tripsCache.get(n);
  if (!v) tripsCache.set(n, (v = tripsOf([n.clubs[0].five, n.clubs[1].five])));
  return v;
};
const close = (score: [number, number]) => Math.abs(score[0] - score[1]) <= LAST.close;

function start(n: Night): Table {
  const energy = n.clubs.map((c) => Object.fromEntries(c.men.map((p) => [p.id, 100]))) as Table['energy'];
  return { phase: 'plan', why: 'tip', clock: { quarter: 0, left: 2880 }, trip: 0, ball: 0, outs: [OUTS, OUTS], read: false, live: null, score: [0, 0], played: [], energy, lines: [{}, {}], stretches: [], before: null };
}
interface Part {
  kind: Played['kind'];
  plans: [Plan, Plan];
  tactics: [Tactics, Tactics];
  until: Until;
  cut?: number;
  pick?: string;
  guess?: string;
}
function play(n: Night, t: Table, x: Part, why: Table['why'], form: [Of<number>, Of<number>]): Table {
  const orders = [0, 1].map((s) => ({ tactics: x.tactics[s], energy: t.energy[s], form: form[s] })) as [Orders, Orders];
  const stretches: CoachStretch[] = [...t.stretches, { fives: [x.plans[0].five, x.plans[1].five], orders, until: x.until, ...(x.cut === undefined ? {} : { cut: x.cut }) }];
  const live = playCoached([n.clubs[0].men, n.clubs[1].men], stretches, tripsIn(n), n.seed), w = live.waiting, from = t.live?.moments.length ?? 0, score = live.final;
  const last = live.moments[live.moments.length - 1], ended: Clock = w ? { quarter: w.quarter, left: w.left } : { quarter: last.quarter, left: 0 };
  // the clock that counts for the legs stops where the part stopped, not where the next period begins
  const until: Clock = w && w.quarter >= 4 && w.left >= 300 ? { quarter: last.quarter, left: 0 } : ended, overtime = !!w && w.quarter >= 4 && w.left >= 300;
  const mine = energyAfter(t.energy[0], n.clubs[0].men, x.plans[0], x.plans[1], t.clock, until), his = energyAfter(t.energy[1], n.clubs[1].men, x.plans[1], x.plans[0], t.clock, until);
  const phase: Table['phase'] = !w ? 'over' : !overtime && w.quarter >= 3 && w.left <= LAST.seconds && close(score) ? 'last' : 'plan';
  return {
    phase,
    why: phase === 'last' ? 'last' : overtime ? 'overtime' : why,
    clock: ended,
    trip: w?.trip ?? t.trip,
    ball: w?.side ?? 0,
    outs: t.outs,
    read: false,
    live,
    score,
    played: [...t.played, { kind: x.kind, plans: x.plans, tactics: x.tactics, energy: t.energy, score: [score[0] - t.score[0], score[1] - t.score[1]], from, to: live.moments.length, began: t.clock, ended: until, ...(x.kind === 'last' ? { ball: t.ball, pick: x.pick, guess: x.guess } : {}) }],
    energy: [mine, his],
    lines: linesOf(live),
    stretches,
    before: t,
  };
}
const breather = (t: Table, side: Side): Table => {
  const up = (e: Of<number>, five: Lineup) => Object.fromEntries(Object.entries(e).map(([id, v]) => [id, Math.min(100, v + (menOf(five).some((p) => p.id === id) ? ENERGY.timeout : 0))])), on = t.played[t.played.length - 1].plans;
  return { ...t, outs: t.outs.map((v, s) => v - (s === side ? 1 : 0)) as Table['outs'], energy: [up(t.energy[0], on[0].five), up(t.energy[1], on[1].five)] };
};
/** Nobody can come back any more, or it is not close: the rest is played out. */
function finish(n: Night, t: Table, form: [Of<number>, Of<number>]): Table {
  const lead = Math.abs(t.score[0] - t.score[1]);
  if (t.phase === 'over' || t.why === 'overtime' || (t.phase === 'last' && !(t.clock.left <= 10 && lead > 3))) return t;
  if (t.phase === 'plan' && !(t.clock.quarter >= 3 && t.clock.left <= LAST.seconds)) return t;
  const fives = finishers(n, t), plans = fives.map((five) => ({ five, attack: USUAL, defense: MAN })) as [Plan, Plan];
  return play(n, t, { kind: 'out', plans, tactics: [tacticsOf(plans[0], fives[0], fives[1]), tacticsOf(plans[1], fives[1], fives[0])], until: 'end' }, 'clock', form);
}
function step(n: Night, t: Table, m: Move): Table {
  const form = forms(n);
  if (m.kind === 'read') return t.phase === 'last' && !t.read && t.outs[0] > 0 ? { ...t, read: true, outs: [t.outs[0] - 1, t.outs[1]] } : t;
  if (m.kind === 'last') {
    if (t.phase !== 'last') return t;
    const his = hisLast(n, t), [pick, guess] = t.ball ? [his, m.id] : [m.id, his], fives = finishers(n, t);
    const plans = fives.map((five, s) => ({ five, attack: s === t.ball ? { kind: 'go', id: pick } : USUAL, defense: s === t.ball ? MAN : { kind: 'double', id: guess } })) as [Plan, Plan];
    const tactics = plans.map((p, s) => ({ ...tacticsOf(p, p.five, fives[1 - s]), last: true })) as [Tactics, Tactics];
    return finish(n, play(n, t, { kind: 'last', plans, tactics, until: 'next', pick, guess }, 'last', form), form);
  }
  if (m.kind === 'timeout') {
    const p = t.played[t.played.length - 1], b = t.before;
    if (!b || p?.kind !== 'plan' || t.outs[0] < 1 || !t.live!.moments.some((x, i) => i >= p.from && x.trip! >= m.trip)) return t;
    const { until } = t.stretches[t.stretches.length - 1];
    return finish(n, breather(play(n, b, { kind: 'plan', plans: p.plans, tactics: p.tactics, until, cut: m.trip }, 'you', form), 0), form);
  }
  if (t.phase !== 'plan') return t;
  const { five, attack } = hisAttack(n, t, m.five), mine: Plan = { five: m.five, attack: m.attack, defense: m.defense }, his: Plan = { five, attack, defense: hisDefense(n, t, m.five, m.attack) };
  const stop = t.clock.quarter >= 4 ? undefined : grid(tripsIn(n)).find((k) => k - t.trip >= 6), until: Until = stop === undefined ? 'close' : { trip: stop };
  const part: Part = { kind: 'plan', plans: [mine, his], tactics: [tacticsOf(mine, m.five, five), tacticsOf(his, five, m.five)], until }, whole = play(n, t, part, 'clock', form), p = whole.played[whole.played.length - 1];
  // it hurts, and there is time left: he stops the game himself
  if (t.outs[1] > 0) {
    const l = whole.live!.moments, end = l[l.length - 1].trip!, i = l.findIndex((x, k) => k >= p.from && x.score[0] - t.score[0] - (x.score[1] - t.score[1]) >= BLEEDS.by);
    if (i >= 0 && end - l[i].trip! >= BLEEDS.trips && l[i].left > LAST.seconds) return breather(play(n, t, { ...part, cut: l[i].trip! + 1 }, 'him', form), 1);
  }
  return finish(n, whole, form);
}
/** The game after `moves`: everything that was played, and what both benches know now. */
export function tableOf(n: Night, moves: Move[]): Table {
  let key = `${n.seed}|${n.habit}|${n.clubs.map((c) => c.men.map((p) => p.id).join()).join('|')}`, t = kept.get(key) ?? start(n);
  if (kept.size > 80) kept.clear();
  kept.set(key, t);
  for (const m of moves) {
    key += m.kind === 'plan' ? JSON.stringify([menOf(m.five).map((p) => p.id), m.attack, m.defense]) : JSON.stringify(m);
    const had = kept.get(key);
    kept.set(key, (t = had ?? step(n, t, m)));
  }
  return t;
}

/* ------------------------------ afterwards ------------------------------ */
export interface Worth {
  side: Side;
  attack?: Attack;
  defense?: Defense;
  began: Clock;
  points: number;
}
/** What every call of both coaches was worth, everybody's form known: points for the one who made it, against the other's call as it was. */
export function worthOf(n: Night, t: Table): Worth[] {
  const form = forms(n), out: Worth[] = [];
  for (const p of t.played) {
    if (p.kind !== 'plan') continue;
    const [a, b] = p.plans, trips = (p.to - p.from) / 2, value = (x: Plan, y: Plan) => floorEdge(a.five, b.five, [{ tactics: tacticsOf(x, a.five, b.five), energy: p.energy[0], form: form[0] }, { tactics: tacticsOf(y, b.five, a.five), energy: p.energy[1], form: form[1] }]), all = value(a, b);
    const add = (side: Side, end: 'attack' | 'defense', v: number) => out.push({ side, [end]: p.plans[side][end], began: p.began, points: ((side ? -1 : 1) * (all - v) * trips) / 100 });
    if (a.defense.kind !== 'man') add(0, 'defense', value({ ...a, defense: MAN }, b));
    add(0, 'attack', value({ ...a, attack: USUAL }, b));
    if (b.defense.kind !== 'man') add(1, 'defense', value(a, { ...b, defense: MAN }));
    add(1, 'attack', value(a, { ...b, attack: USUAL }));
  }
  return out;
}
