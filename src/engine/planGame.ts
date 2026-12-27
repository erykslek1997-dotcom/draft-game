import type { PlayerSpan, Position } from '../data/schema';
import type { Lineup } from './bestFive';
import { rimShareOf } from './contextStats';
import { guardQuality } from './liveDefense';
import { floorEdge, gameThree, NO_FOCUS, onWhom, playCoached, tripsOf, usualGame, type AttackFocus, type BoxLineStats, type CoachStretch, type DefenseFocus, type Focus, type LiveGameResult, type Orders, type Until } from './liveGame';
import { estimatedMinutesPerGame } from './minutesPerGame';
import { positionFitMultiplier, STARTER_SLOTS } from './positions';
import { primeOf } from './prime';
import { offenseRating } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';

/**
 * The match with a plan (2026-12-26, the user: "przed meczem mamy scouting report rywala, decydujemy na czym się skupiamy i w meczu
 * możemy robić delikatne poprawki"). One thing to take away and one way to play, chosen before the tip. Then the game runs by itself:
 * the plan shows in what the men do, and only a time-out stops it. Both coaches have seven, and in any of them both may change
 * something. Everything follows from the seed and from what you did so far.
 */
export type Side = 0 | 1;
export const DEFENSES: DefenseFocus[] = ['paint', 'threes', 'star', 'breaks'];
export const ATTACKS: AttackFocus[] = ['inside', 'threes', 'star', 'hunt', 'glass', 'fast'];
export interface Plan {
  defense: DefenseFocus;
  attack: AttackFocus;
  /** Their man to stop, and the man of your own the ball goes through. */
  stop: string;
  star: string;
  /** Their defender to go at. */
  hunt: string;
  /** Who guards whom, by their man: yours, if you said so. Without it, or while one of the two sits, your assistant decides. */
  guard?: Record<string, string>;
}
/** What a team is built for: no two rivals play alike. */
export type Kind = 'shooters' | 'bigs' | 'runners' | 'star';
export interface Team {
  code: string;
  men: PlayerSpan[];
  five: Lineup;
  kind: Kind;
  /** Men without minutes in their coach's rotation: they come in when nobody else is left, or when you send them. */
  deep?: string[];
}
export interface Match {
  seed: string;
  teams: [Team, Team];
  /** How often the other coach finds the best answer (0 to 1). */
  skill: number;
  /** Points a game your whole team is better than these two fives say, or worse. */
  edge?: number;
  /** How you ended the last game of the series: they have seen it, and prepare for it. */
  seen?: Plan;
}
export interface Clock {
  quarter: number;
  left: number;
}
type Of<T> = Record<string, T>;
/** A part of the game that was played under the same two plans, with the same ten men. */
export interface Part {
  plans: [Plan, Plan];
  fives: [Lineup, Lineup];
  energy: [Of<number>, Of<number>];
  from: number;
  to: number;
  began: Clock;
  ended: Clock;
  /** One trip drawn up in a time-out: who had the ball, who took the shot, and whom the other side went after. */
  last?: { ball: Side; pick?: string; guess?: string };
}
/** A time-out that was taken: by whom, when, and before which moment. */
export interface Stop {
  side: Side;
  at: Clock;
  moment: number;
}
export interface State {
  /** `on`: the game goes on by itself; `stop`: somebody took a time-out, both may change something. */
  phase: 'tip' | 'on' | 'stop' | 'over';
  clock: Clock;
  trip: number;
  /** Who has the ball next. */
  ball: Side;
  live: LiveGameResult | null;
  score: [number, number];
  parts: Part[];
  plans: [Plan, Plan] | null;
  /** The five you sent out yourself; the assistant leaves them there while they can stand. */
  wanted: string[];
  stops: Stop[];
  energy: [Of<number>, Of<number>];
  lines: [Of<BoxLineStats>, Of<BoxLineStats>];
  stretches: CoachStretch[];
  /** Before the last part: a time-out in the middle of it goes back there. */
  before: State | null;
}
export type Move = { kind: 'plan'; plan: Plan; five?: Lineup; last?: string } | { kind: 'on' } | { kind: 'timeout'; trip: number };

/** As in the league: seven a game, four of them at most in the last quarter and two in its last three minutes, two in an overtime. */
export const OUTS = { game: 7, fourth: 4, late: 2, lateFrom: 180, overtime: 2 };
/** The assistant looks at his men this many times a game. */
const PARTS = 8;
/** The end of a close game: a time-out this late draws up the next trip. */
export const DRAW = { left: 40, by: 3 };
/** What a minute costs, and what sitting down gives back. */
const ENERGY = { run: 2, star: 0.5, chase: 0.4, fast: 0.6, rest: 4.5, quarter: 3, half: 12, timeout: 4 };
/**
 * A man's night, good or bad: a twenty-sided die before the tip. Nobody is told, you see it in what he scores. Who guards him moves his
 * chances, the die decides: a great defender does not rule out the night of a man's life, it only takes a 20.
 */
const FORM = { side: 0.075, great: 0.27, awful: 0.2 };
/** For scripts/simGuard.ts. */
export const NIGHT = FORM;
export const nightOf = (roll: number) => (roll === 20 ? FORM.great : roll === 1 ? -FORM.awful : ((roll - 10.5) / 8.5) * FORM.side);
export const FOUL_OUT = 6;
/** This many fouls and he has to be careful: by quarter. */
export const TROUBLE = [2, 3, 4, 5];
/** When the other coach stops the game: a run, a bad stretch, and not twice in a row. */
const HIS = { run: 8, runTrips: 8, slide: 11, slideTrips: 14 };
/** How often he changes something in a time-out of yours. */
const IN_YOURS = 0.35;
/** Points a trip: with more he leaves his attack alone, with fewer against him his defense. */
const WORKS = { attack: 1.24, defense: 1.14 };

export const menOf = (five: Lineup): PlayerSpan[] => STARTER_SLOTS.map((s) => five[s]!);
export const other = (side: Side) => (1 - side) as Side;
export const elapsed = (c: Clock) => (c.quarter < 4 ? 2880 - c.left : 2880 + 300 * (c.quarter - 3) - c.left);
/** Who defends worst among them, each at his place. */
/** Whom to go at: the one whose own man makes the most of him. A weak defender on a man who does not score is hidden well. */
export function preyOf(own: Lineup, foes: Lineup): PlayerSpan {
  return onWhom(menOf(own), menOf(foes), {}).reduce((x, y) => (y.felt < x.felt ? y : x)).by;
}
export const weakOf = (five: Lineup) => menOf(five).reduce((x, p, i, l) => (guardQuality(p, STARTER_SLOTS[i]) < guardQuality(x, STARTER_SLOTS[l.indexOf(x)]) ? p : x));
export const starOf = (men: PlayerSpan[]) => men.reduce((x, p) => (offenseRating(p) > offenseRating(x) ? p : x));
const dice = (m: Match, t: State, what: string) => mulberry32(hashSeed(`${m.seed}:${what}:${t.trip}:${t.stops.length}`));

/* ------------------------------ the scouting report ------------------------------ */
/** Where his shots come from: at the rim, from mid-range, behind the arc. They add up to 1. */
export function whereFrom(p: PlayerSpan): { rim: number; mid: number; three: number } {
  const three = Math.min(0.9, gameThree(p).rate), rim = (1 - three) * rimShareOf(p);
  return { rim, mid: 1 - three - rim, three };
}
/** What a night of these two fives looks like when nobody is told anything: the average of a few of them. */
export interface Usual {
  lines: [Of<BoxLineStats>, Of<BoxLineStats>];
  /** Points on the break, a game. */
  breaks: [number, number];
  /** Misses they got back, and the shots over each man, by who guards. */
  seconds: [number, number];
  over: [Of<{ fgm: number; fga: number }>, Of<{ fgm: number; fga: number }>];
}
export const breakPoints = (g: LiveGameResult, side: Side, from = 0, to = g.moments.length): number => {
  let v = 0;
  for (let i = from; i < to; i++) if (g.moments[i].play?.side === side && g.moments[i].play!.text.includes('on the break')) v += g.moments[i].score[side] - (i ? g.moments[i - 1].score[side] : 0);
  return v;
};
export const NIGHTS = 12;
export function usualOf(m: Match, nights = NIGHTS, first = 0): Usual {
  const fives = m.teams.map((t) => t.five) as [Lineup, Lineup], out: Usual = { lines: [{}, {}], breaks: [0, 0], seconds: [0, 0], over: [{}, {}] };
  for (let i = first; i < first + nights; i++) {
    const g = usualGame(fives, tripsIn(m), `${m.seed}:usual:${i}`, m.edge), end = g.moments[g.moments.length - 1].lines;
    for (const s of [0, 1] as const) {
      out.breaks[s] += breakPoints(g, s) / nights;
      out.seconds[s] += secondsOf(g, s) / nights;
      g.players[s].forEach((p, k) => {
        const l = (out.lines[s][p.id] ??= Object.fromEntries(Object.keys(end[s][k]).map((x) => [x, 0])) as unknown as BoxLineStats);
        for (const x of Object.keys(l) as (keyof BoxLineStats)[]) l[x] += end[s][k][x] / nights;
        const v = shotsOver(g, s, p.id), o = (out.over[s][p.id] ??= { fgm: 0, fga: 0 });
        o.fgm += v.fgm / nights;
        o.fga += v.fga / nights;
      });
    }
  }
  return out;
}

/* ------------------------------ what a coach can see ------------------------------ */
export const linesOf = (live: LiveGameResult | null, upTo?: number): State['lines'] => {
  const m = live && (upTo === undefined ? live.moments[live.moments.length - 1] : live.moments[upTo - 1]);
  return [0, 1].map((side) => Object.fromEntries((live?.players[side] ?? []).flatMap((p, k) => (m ? [[p.id, m.lines[side][k]]] : [])))) as State['lines'];
};
export const foulsOf = (t: Pick<State, 'lines'>, side: Side, id: string) => t.lines[side][id]?.pf ?? 0;
export const isOut = (t: Pick<State, 'lines'>, side: Side, id: string) => foulsOf(t, side, id) >= FOUL_OUT;
export const pointsOf = (t: Pick<State, 'lines'>, side: Side, id: string) => t.lines[side][id]?.pts ?? 0;
/** The scorer everybody looks at: by what he has tonight, and by name before that. */
export const scorerOf = (t: Pick<State, 'lines'>, side: Side, men: PlayerSpan[]) => [...men].sort((a, b) => pointsOf(t, side, b.id) * 100 + offenseRating(b) - pointsOf(t, side, a.id) * 100 - offenseRating(a))[0];
/** Time-outs a side can still take at this point of the game. */
export function outsLeft(stops: Stop[], side: Side, at: Clock): number {
  const own = stops.filter((s) => s.side === side);
  if (at.quarter >= 4) return OUTS.overtime - own.filter((s) => s.at.quarter === at.quarter).length;
  const all = OUTS.game - own.length;
  if (at.quarter < 3) return all;
  const fourth = Math.min(all, OUTS.fourth - own.filter((s) => s.at.quarter === 3).length);
  return at.left > OUTS.lateFrom ? fourth : Math.min(fourth, OUTS.late - own.filter((s) => s.at.quarter === 3 && s.at.left <= OUTS.lateFrom).length);
}
/** Is the next trip one to draw up? */
export const drawsUp = (t: Pick<State, 'phase' | 'clock' | 'score'>) => t.phase === 'stop' && t.clock.quarter >= 3 && t.clock.left <= DRAW.left && Math.abs(t.score[0] - t.score[1]) <= DRAW.by;

/* ------------------------------ what a plan means on the floor ------------------------------ */
/** The plan with these ten men: when the star sits, the ball goes through the best man who is there, and when their weak man sits, you go at the next one. */
const focusOf = (p: Plan, own: Lineup, foes: Lineup): Focus => {
  const there = (l: Lineup, id: string) => menOf(l).some((x) => x.id === id);
  return { ...(p.guard ? { guard: p.guard } : {}), defense: p.defense, attack: p.attack, stop: p.stop, star: there(own, p.star) ? p.star : starOf(menOf(own)).id, hunt: there(foes, p.hunt) ? p.hunt : preyOf(own, foes).id };
};
/** What two plans are worth against each other from the bench, in points a hundred trips for your side. */
export function edgeOf(t: State, fives: [Lineup, Lineup], plans: [Plan, Plan]): number {
  return floorEdge(fives[0], fives[1], plans.map((p, s): Orders => ({ ...NO_FOCUS, energy: t.energy[s], focus: focusOf(p, fives[s], fives[1 - s]) })) as [Orders, Orders]);
}

/* ------------------------------ the man on the other bench ------------------------------ */
/** Points a hundred trips that make him leave his habit. */
const CHANCE = 1;
const HABITS: Record<Kind, AttackFocus> = { shooters: 'threes', bigs: 'inside', runners: 'fast', star: 'star' };
const starts = (m: Match): [Lineup, Lineup] => [m.teams[0].five, m.teams[1].five];
/** Before the tip he plays what his team is built for, and stops what yours is built for, if he reads it. */
function hisFirst(m: Match, t: State): Plan {
  const rng = dice(m, t, 'first'), fives = starts(m), attack = HABITS[m.teams[1].kind], stop = starOf(menOf(fives[0])).id, star = starOf(menOf(fives[1])).id, hunt = preyOf(fives[1], fives[0]).id;
  const mine: Plan = m.seen ?? { defense: 'paint', attack: HABITS[m.teams[0].kind], stop: star, star: stop, hunt: preyOf(fives[0], fives[1]).id };
  const l = DEFENSES.map((defense) => ({ defense, v: edgeOf(t, fives, [mine, { defense, attack, stop, star, hunt }]) })).sort((x, y) => x.v - y.v), defense = l[rng() < m.skill ? 0 : 1 + Math.floor(rng() * 3)].defense;
  // what he always does, unless your weak man or his own big men are too good a chance
  const worth = (a: AttackFocus) => edgeOf(t, fives, [mine, { defense, attack: a, stop, star, hunt }]), other = (['hunt', 'glass'] as const).map((a) => ({ a, v: worth(a) })).sort((x, y) => x.v - y.v)[0];
  return { defense, attack: rng() < m.skill && other.v < worth(attack) - CHANCE ? other.a : attack, stop, star, hunt };
}
/** In a time-out he keeps what works and changes what does not; in one of yours he mostly listens. He knows what you did until now, not what you change. */
function hisNext(m: Match, t: State): Plan {
  const [mine, his] = t.plans!, rng = dice(m, t, 'next');
  if (!t.stops[t.stops.length - 1].side && rng() > IN_YOURS) return his;
  const fives = t.parts[t.parts.length - 1].fives;
  let from = t.parts.length;
  while (from > 0 && samePlan(t.parts[from - 1].plans[1], his)) from--;
  const e = endsOf(t.live!, t.parts[Math.min(from, t.parts.length - 1)].from, t.live!.moments.length), out: Plan = { ...his, stop: scorerOf(t, 0, menOf(fives[0])).id, star: starOf(menOf(fives[1])).id, hunt: preyOf(fives[1], fives[0]).id };
  if (his.defense === 'star' && t.lines[0][his.stop]) out.stop = his.stop;
  if (e.trips[1] >= 8 && e.points[1] / e.trips[1] < WORKS.attack) {
    const l = ATTACKS.filter((a) => a !== his.attack).map((attack) => ({ attack, v: edgeOf(t, fives, [mine, { ...out, attack }]) })).sort((x, y) => x.v - y.v);
    if (rng() < 0.8) out.attack = l[rng() < m.skill ? 0 : 1].attack;
  }
  if (e.trips[0] >= 8 && e.points[0] / e.trips[0] > WORKS.defense) {
    const stop = scorerOf(t, 0, menOf(fives[0])).id, l = DEFENSES.filter((d) => d !== his.defense || (d === 'star' && his.stop !== stop)).map((defense) => ({ defense, v: edgeOf(t, fives, [mine, { ...out, defense, stop }]) })).sort((x, y) => x.v - y.v);
    if (rng() < 0.8) Object.assign(out, { defense: l[rng() < m.skill ? 0 : 1].defense, stop });
  }
  return out;
}
/** What you can know of his plan: both halves of it once they have been on the floor for a while, and from which moment. */
export const SEEN = 5;
export interface Seen {
  defense?: number;
  attack?: number;
}
export function seenOf(t: Pick<State, 'live' | 'parts'>, upTo: number): Seen {
  const out: Seen = {}, k = t.parts.findIndex((p) => upTo <= p.to), now = t.parts[k < 0 ? t.parts.length - 1 : k];
  if (!now) return out;
  for (const end of ['defense', 'attack'] as const) {
    let from = t.parts.indexOf(now);
    while (from > 0 && samePlan(t.parts[from - 1].plans[1], { ...now.plans[1], ...(end === 'defense' ? { attack: t.parts[from - 1].plans[1].attack, star: t.parts[from - 1].plans[1].star, hunt: t.parts[from - 1].plans[1].hunt } : { defense: t.parts[from - 1].plans[1].defense, stop: t.parts[from - 1].plans[1].stop }) })) from--;
    const trips = new Set<number>(), l = t.live!.moments, side = end === 'defense' ? 0 : 1;
    for (let i = t.parts[from].from; i < upTo && out[end] === undefined; i++) if (l[i].play && l[i].trip! % 2 === side && trips.add(l[i].trip!).size === SEEN) out[end] = i;
  }
  return out;
}
const sameGuard = (a?: Record<string, string>, b?: Record<string, string>) => a === b || Object.keys({ ...a, ...b }).every((k) => a?.[k] === b?.[k]);
export const samePlan = (a: Plan, b: Plan) => sameGuard(a.guard, b.guard) && a.defense === b.defense && a.attack === b.attack && (a.defense !== 'star' || a.stop === b.stop) && (a.attack !== 'star' || a.star === b.star) && (a.attack !== 'hunt' || a.hunt === b.hunt);
/** His half of a trip that was drawn up: who shoots, or whom two men go after. */
function hisDraw(m: Match, t: State, fives: [Lineup, Lineup]): string {
  const rng = dice(m, t, 'draw'), men = menOf(fives[t.ball]), l = [scorerOf(t, t.ball, men), starOf(men), ...[...men].sort((a, b) => offenseRating(b) - offenseRating(a))].filter((p, i, a) => a.indexOf(p) === i);
  return l[rng() < 0.6 ? 0 : 1 + Math.floor(rng() * 2)].id;
}

/* ------------------------------ how it goes ------------------------------ */
/** Points and trips of each side between two moments. */
export interface Ends {
  points: [number, number];
  trips: [number, number];
}
export function endsOf(live: LiveGameResult, from: number, to: number): Ends {
  const l = live.moments, seen = [new Set<number>(), new Set<number>()], was = from ? l[from - 1].score : [0, 0], now = to > from ? l[to - 1].score : was;
  for (let i = from; i < to; i++) if (l[i].trip !== undefined && l[i].play) seen[l[i].trip! % 2].add(l[i].trip!);
  return { points: [now[0] - was[0], now[1] - was[1]], trips: [seen[0].size, seen[1].size] };
}
/** Second shots of a side, and the shots over one of the other side's men, between two moments. */
export function secondsOf(live: LiveGameResult, side: Side, from = 0, to = live.moments.length): number {
  let v = 0;
  for (let i = from; i < to; i++) if (live.moments[i].off === side) v += live.moments[i].second ?? 0;
  return v;
}
export function shotsOver(live: LiveGameResult, side: Side, id: string, from = 0, to = live.moments.length): { fgm: number; fga: number } {
  const at = live.players[side].findIndex((p) => p.id === id), out = { fgm: 0, fga: 0 };
  for (let i = from; i < to; i++) for (const [who, made] of live.moments[i].off === side ? [] : (live.moments[i].over ?? [])) if (who === at) (out.fga++, (out.fgm += made ? 1 : 0));
  return out;
}
/** The points a side has scored in a row up to this moment. */
export function runAt(live: LiveGameResult, i: number, from = 0): { side: Side; points: number } {
  const l = live.moments, end = l[i].score;
  let k = i, side: Side | null = null;
  for (; k >= from; k--) {
    const was = k ? l[k - 1].score : [0, 0], got = l[k].score[0] > was[0] ? 0 : l[k].score[1] > was[1] ? 1 : null;
    if (got === null) continue;
    if (side === null) side = got;
    else if (side !== got) break;
  }
  const was = k >= from ? l[k].score : from ? l[from - 1].score : [0, 0];
  return { side: side ?? 0, points: side === null ? 0 : end[side] - was[side] };
}

/* ------------------------------ who plays ------------------------------ */
/** What a PRIME point is worth against a point of energy. */
const BENCH = { from: 85, legs: 0.45, stay: 1, wanted: 14, trouble: 9, late: 25, deep: 60 };
/** The five a careful assistant sends out: the best men at their places, unless they are tired or a foul away from trouble. With fewer than five left, those with six fouls play on, as everywhere in the game. */
export function restedFive(team: Team, t: Pick<State, 'clock' | 'energy' | 'lines'>, side: Side, on: Lineup, wanted: string[] = []): Lineup {
  const gone = elapsed(t.clock) / 60, late = gone >= 40, from = gone >= 36 ? BENCH.from - BENCH.late : BENCH.from, now = new Set(menOf(on).map((p) => p.id));
  const able = team.men.filter((p) => !isOut(t, side, p.id)), men = able.length >= 5 ? able : team.men;
  const value = men.map((p) => {
    const e = t.energy[side][p.id], f = foulsOf(t, side, p.id);
    const base = -BENCH.legs * Math.max(0, from - e) + (now.has(p.id) ? BENCH.stay : 0) + (wanted.includes(p.id) ? BENCH.wanted : 0) - (f >= FOUL_OUT ? 200 : 0) - (team.deep?.includes(p.id) && !wanted.includes(p.id) ? BENCH.deep : 0) - (!late && f >= TROUBLE[Math.min(3, t.clock.quarter)] ? BENCH.trouble : 0);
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
/** Who your assistant would send out now. */
export const fiveNow = (m: Match, t: State, side: Side): Lineup => restedFive(m.teams[side], t, side, t.parts.length ? t.parts[t.parts.length - 1].fives[side] : m.teams[side].five, side ? [] : t.wanted);
/** What a real 40-minute man loses in a minute, against one who sat for half of his games. */
const wind = (p: PlayerSpan) => Math.max(0.85, Math.min(1.2, 34 / (estimatedMinutesPerGame(p) ?? 32)));
function energyAfter(energy: Of<number>, men: PlayerSpan[], five: Lineup, plan: Plan, a: Clock, b: Clock): Of<number> {
  const on = menOf(five), star = on.some((p) => p.id === plan.star) ? plan.star : starOf(on).id, stopper = plan.defense === 'star', minutes = (elapsed(b) - elapsed(a)) / 60;
  const breaks = a.quarter === b.quarter ? 0 : b.quarter === 2 ? ENERGY.half : ENERGY.quarter;
  return Object.fromEntries(
    men.map((p) => {
      const work = ENERGY.run + (plan.attack === 'star' && p.id === star ? ENERGY.star : 0) + (stopper ? ENERGY.chase / 2 : 0) + (plan.attack === 'fast' ? ENERGY.fast : 0);
      return [p.id, Math.max(0, Math.min(100, energy[p.id] + minutes * (on.includes(p) ? -work * wind(p) : ENERGY.rest) + breaks))];
    }),
  );
}

/* ------------------------------ the game ------------------------------ */
const kept = new Map<string, State>();
const grid = (trips: number) => Array.from({ length: PARTS - 1 }, (_, i) => Math.ceil(((i + 1) * trips) / PARTS));
const tripsCache = new WeakMap<Match, number>();
export function tripsIn(m: Match): number {
  let v = tripsCache.get(m);
  if (!v) tripsCache.set(m, (v = tripsOf(starts(m))));
  return v;
}
export function forms(m: Match): [Of<number>, Of<number>] {
  return m.teams.map((c, side) => {
    const rng = mulberry32(hashSeed(`${m.seed}:form:${side}`)), roll = () => 1 + Math.floor(rng() * 20);
    return Object.fromEntries(c.men.map((p) => [p.id, nightOf(roll())]));
  }) as [Of<number>, Of<number>];
}
function start(m: Match): State {
  const energy = m.teams.map((c) => Object.fromEntries(c.men.map((p) => [p.id, 100]))) as State['energy'];
  return { phase: 'tip', clock: { quarter: 0, left: 2880 }, trip: 0, ball: 0, live: null, score: [0, 0], parts: [], plans: null, wanted: [], stops: [], energy, lines: [{}, {}], stretches: [], before: null };
}
/**
 * The engine gives every trip the same fourteen seconds. On the clock a break takes half of that and a shot at the end of the shot clock
 * all of it: the moment between two trips moves, the game stays as it was. Not in the last minute, where every second counts. What you
 * have `seen` keeps its time.
 */
export function clocked<M extends { quarter: number; left: number; play?: { text: string } | null }>(l: M[], seed: string, seen: { left: number }[] = []): M[] {
  const is = (m: M | undefined, what: RegExp) => !!m?.play && what.test(m.play.text), out = l.map((m, i) => (seen[i] ? { ...m, left: seen[i].left } : m));
  for (let i = Math.min(seen.length, l.length); i + 1 < l.length; i++) {
    const m = l[i], next = l[i + 1], top = (3 - m.quarter) * 720 + 720, was = i && l[i - 1].quarter === m.quarter ? out[i - 1].left : m.quarter < 4 ? top : 300, own = (i && l[i - 1].quarter === m.quarter ? l[i - 1].left : was) - m.left, then = m.left - next.left;
    if (next.quarter !== m.quarter || own < 10 || then < 10 || (m.quarter >= 3 && next.left < 60)) continue;
    const late = /shot.clock|late-clock/, by = is(next, /on the break/) ? 7.2 : (is(m, late) ? 3.5 : 0) - (is(next, late) ? 3.5 : 0), luck = (mulberry32(hashSeed(`${seed}:clock:${i}`))() - 0.5) * 4;
    const left = Math.max(was - 24, next.left + 6, Math.min(was - 6, m.left - by - luck));
    if (left < was && left > next.left) out[i] = { ...m, left };
  }
  return out;
}
interface Next {
  plans: [Plan, Plan];
  fives: [Lineup, Lineup];
  until: Until;
  cut?: number;
  last?: Part['last'];
  /** What was already shown of this part, when a time-out ends it. */
  seen?: { left: number }[];
}
function play(m: Match, t: State, x: Next): State {
  const form = forms(m), focus = ([0, 1] as const).map((s): Focus => (x.last ? (s === x.last.ball ? { last: true, star: x.last.pick } : x.last.guess ? { last: true, stop: x.last.guess } : {}) : focusOf(x.plans[s], x.fives[s], x.fives[1 - s])));
  const orders = focus.map((f, s): Orders => ({ ...NO_FOCUS, energy: t.energy[s], form: form[s], focus: f })) as [Orders, Orders];
  const stretches: CoachStretch[] = [...t.stretches, { fives: x.fives, orders, until: x.until, ...(x.cut === undefined ? {} : { cut: x.cut }) }];
  const game = playCoached([m.teams[0].men, m.teams[1].men], stretches, tripsIn(m), m.seed, m.edge), live = { ...game, moments: clocked(game.moments, m.seed, x.seen ?? t.live?.moments) }, last = live.moments[live.moments.length - 1], w = live.waiting && (last?.quarter === live.waiting.quarter ? { ...live.waiting, left: last.left } : live.waiting);
  const extra = !!w && w.quarter >= 4 && w.left >= 300, ended: Clock = w && !extra ? { quarter: w.quarter, left: w.left } : { quarter: last.quarter, left: last.quarter < 3 ? last.left : 0 };
  const part: Part = { plans: x.plans, fives: x.fives, energy: t.energy, from: t.live?.moments.length ?? 0, to: live.moments.length, began: t.clock, ended, ...(x.last ? { last: x.last } : {}) };
  return {
    phase: w ? 'on' : 'over',
    clock: w ? { quarter: w.quarter, left: w.left } : ended,
    trip: w?.trip ?? t.trip,
    ball: w?.side ?? 0,
    live,
    score: live.final,
    parts: [...t.parts, part],
    plans: x.plans,
    wanted: t.wanted,
    stops: t.stops,
    energy: ([0, 1] as const).map((s) => energyAfter(t.energy[s], m.teams[s].men, x.fives[s], x.plans[s], t.clock, ended)) as State['energy'],
    lines: linesOf(live),
    stretches,
    before: t,
  };
}
/** The next few minutes: until the assistant looks at his men again, or the end. */
const untilNext = (m: Match, t: State): Until => {
  const stop = t.clock.quarter >= 4 ? undefined : grid(tripsIn(m)).find((k) => k - t.trip >= 5);
  return stop === undefined ? 'end' : { trip: stop };
};
/** Somebody takes a time-out: everybody gets his breath back. */
const breather = (t: State, side: Side): State => {
  const on = t.parts[t.parts.length - 1].fives, up = (s: Side) => Object.fromEntries(Object.entries(t.energy[s]).map(([id, v]) => [id, Math.min(100, v + (menOf(on[s]).some((p) => p.id === id) ? ENERGY.timeout : 0))]));
  return { ...t, phase: 'stop', stops: [...t.stops, { side, at: t.clock, moment: t.live!.moments.length }], energy: [up(0), up(1)] };
};
/** Where he stops the game: before which trip, or nowhere in this part. */
function hisStop(m: Match, t: State, x: Next, whole: State): number | null {
  const l = whole.live!.moments, base = t.stops.length ? t.stops[t.stops.length - 1].moment : 0, part = whole.parts[whole.parts.length - 1], was = base ? l[base - 1].score : [0, 0];
  for (let i = part.from; i < part.to - 1; i++) {
    const at: Clock = { quarter: l[i].quarter, left: l[i].left }, trips = l[i].trip! - (base ? l[base - 1].trip! : 0), lead = l[i].score[0] - l[i].score[1];
    if (l[i + 1].trip === l[i].trip || outsLeft(t.stops, 1, at) < 1) continue;
    const slid = lead - (was[0] - was[1]), run = runAt(whole.live!, i, base), late = at.quarter >= 3 && at.left <= DRAW.left;
    if (!late && ((trips >= HIS.runTrips && run.side === 0 && run.points >= HIS.run) || (trips >= HIS.slideTrips && slid >= HIS.slide))) return l[i].trip! + 1;
    // his ball, a shot to tie or to win: he draws it up
    if (at.quarter >= 3 && at.left <= DRAW.left - 10 && at.left >= 3 && lead >= 0 && lead <= DRAW.by && play(m, t, { ...x, cut: l[i].trip! + 1 }).ball === 1) return l[i].trip! + 1;
  }
  return null;
}
/** He sees it coming and stops the game himself, if it hurts enough. */
function played(m: Match, t: State, x: Next): State {
  const whole = play(m, t, x), cut = x.last ? null : hisStop(m, t, x, whole);
  return cut === null ? whole : breather(play(m, t, { ...x, cut }), 1);
}
function step(m: Match, t: State, move: Move): State {
  if (move.kind === 'timeout') {
    const b = t.before, p = t.parts[t.parts.length - 1], l = t.live?.moments;
    if (!b || !p || p.last || !l) return t;
    const i = l.findIndex((x, k) => k >= p.from && x.trip! >= move.trip);
    // called after the last trip or during it: there is nothing left to stop
    if (i < 0 && t.phase === 'over') return t;
    const at = i > p.from ? l[i - 1] : l[l.length - 1], stopped = t.phase === 'stop' ? t.stops.slice(0, -1) : t.stops;
    if (outsLeft(stopped, 0, { quarter: at.quarter, left: at.left }) < 1) return t;
    const s = t.stretches[t.stretches.length - 1], cut = i < 0 ? (s.cut ?? t.trip) : move.trip;
    const now = play(m, b, { plans: p.plans, fives: p.fives, until: s.until, cut, seen: l });
    return now.phase === 'over' ? t : breather(now, 0);
  }
  if (t.phase === 'over' || (move.kind === 'plan') !== (t.phase !== 'on')) return t;
  if (move.kind === 'on') return played(m, t, { plans: t.plans!, fives: [fiveNow(m, t, 0), fiveNow(m, t, 1)], until: untilNext(m, t) });
  const his = t.phase === 'tip' ? hisFirst(m, t) : hisNext(m, t), now: State = move.five ? { ...t, wanted: menOf(move.five).map((p) => p.id) } : t, plans: [Plan, Plan] = [move.plan, his];
  const fives: [Lineup, Lineup] = t.phase === 'tip' ? [move.five ?? m.teams[0].five, m.teams[1].five] : [move.five ?? fiveNow(m, t, 0), fiveNow(m, t, 1)];
  if (!drawsUp(t)) return played(m, now, { plans, fives, until: untilNext(m, t) });
  const him = hisDraw(m, t, fives), last = t.ball ? { ball: t.ball, pick: him, guess: move.last } : { ball: t.ball, pick: move.last, guess: him };
  return last.pick ? played(m, now, { plans, fives, until: 'next', last }) : played(m, now, { plans, fives, until: untilNext(m, t) });
}
const keyOf = (move: Move) => (move.kind === 'plan' ? JSON.stringify([move.plan, move.five && menOf(move.five).map((p) => p.id), move.last]) : JSON.stringify(move));
/** The game after `moves`: everything that was played, and what both benches know now. */
export function stateOf(m: Match, moves: Move[]): State {
  let key = `${m.seed}|${m.skill}|${m.edge ?? 0}|${m.seen ? JSON.stringify(m.seen) : ''}|${m.teams.map((c) => c.men.map((p) => p.id).join()).join('|')}`, t = kept.get(key) ?? start(m);
  if (kept.size > 120) kept.clear();
  kept.set(key, t);
  for (const move of moves) {
    key += keyOf(move);
    const had = kept.get(key);
    kept.set(key, (t = had ?? step(m, t, move)));
  }
  return t;
}
