import type { PlayerSpan, Position } from '../data/schema';
import type { Lineup } from './bestFive';
import { rimShareOf } from './contextStats';
import { staysWith } from './liveDefense';
import { assistantGuard, chasedBy, gameThree, NO_FOCUS, playCoached, tripsOf, usualGame, type AttackFocus, type BoxLineStats, type CoachStretch, type DefenseFocus, type Focus, type GamePlans, type LiveGameResult, type Orders, type Tempo, type Until } from './liveGame';
import { estimatedMinutesPerGame } from './minutesPerGame';
import { coachOf, freshOf, hisDraw, hisFirst, hisNext, scorerOf, suitsOf, type Coach } from './planCoach';
import { PRACTICE, type Practice } from './practice';
import type { Style } from './seasonStyle';
import { aimOf, attackKey, canDefend, defenseKey, edgeWith, focusOf, preyIn, type Plan, type Stint } from './planTargets';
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
export { assistantPlan, ATTACKS, BASICS, coachOf, houseStyle, longestOf, rumorOf, suitsOf, leftAlone, DEFENSES, endsOf, freshOf, pointsOf, scorerOf, type Coach, type Ends } from './planCoach';
export { attackKey, defenseKey, type Plan, type Stint } from './planTargets';
export type Side = 0 | 1;
/** What a team is built for: no two rivals play alike. */
export type Kind = 'shooters' | 'bigs' | 'runners' | 'star';
export interface Team {
  code: string;
  men: PlayerSpan[];
  five: Lineup;
  kind: Kind;
  /** Men without minutes in their coach's rotation: they come in when nobody else is left, or when you send them. */
  deep?: string[];
  /** What the five on the floor may cost together. */
  cap?: number;
  /** The energy they come with, and how much faster than usual they lose it and get it back on the bench. */
  legs?: Of<number>;
  tires?: number;
  rests?: number;
}
/** What is different tonight (The Run, `runNight.ts`). */
export interface House {
  /** Nobody shoots threes; yours count four. */
  noThrees?: true;
  fours?: true;
  /** What your team can play, and what it has drilled. */
  book: Lesson[];
  drilled?: Lesson[];
  /** Their coach's ways, when the night says so; `holds`: he drills one defense, plays it whatever happens, and you never get used to it. */
  coach?: Partial<Coach>;
  holds?: true;
  /** They never get used to what you do. */
  fresh?: true;
  /** You know what they open with, or you know nothing at all. */
  spy?: true;
  blind?: true;
  /** What you played the last time. */
  style?: Style;
}
/** By how much these men of yours are over the cap of the night. */
export const overCap = (m: Match, men: PlayerSpan[]): number => Math.max(0, Math.round((men.reduce((v, p) => v + p.fga, 0) - (m.teams[0].cap ?? Infinity)) * 10) / 10);
/** A defense or an attack as something a team has learned. */
export type Lesson = `d-${DefenseFocus}` | `a-${AttackFocus}`;
export interface Match {
  seed: string;
  teams: [Team, Team];
  /** How often the other coach finds the best answer (0 to 1). */
  skill: number;
  /** Points a game your whole team is better than these two fives say, or worse. */
  edge?: number;
  /** The games of the series before this one, as both benches have seen them. */
  before?: Before[];
  /**
   * How your team plays in the season (`style`, if you have said), what it knows by now and after how many games. `known`: it is the
   * playoffs, and their coach has watched it. `ready`: in the season, the defense he has prepared for your attack.
   */
  home?: { style?: Style; practice?: Practice; games?: number; known?: boolean; ready?: DefenseFocus };
  house?: House;
}
export interface Before {
  /** What each side played, yours first, in order. */
  plans: [Stint[], Stint[]];
  /** Points you won it by. */
  margin: number;
  /** Who scored most for each side (span ids). */
  top: [string, string];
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
  /** Nobody called it: the quarter went on too long without one. */
  auto?: true;
}
export interface State {
  /** `on`: the game goes on by itself; `stop`: somebody took a time-out, both may change something. */
  phase: 'tip' | 'on' | 'stop' | 'over';
  clock: Clock;
  trip: number;
  /** The same in trips of a usual game: a slow one has fewer of them. */
  spot: number;
  /** Who has the ball next. */
  ball: Side;
  live: LiveGameResult | null;
  score: [number, number];
  parts: Part[];
  plans: [Plan, Plan] | null;
  /** The five you sent out yourself; the assistant leaves them there while they can stand. */
  wanted: string[];
  /** The five for the end of a close game, if you named one, and their men who sit because you foul them on purpose. */
  closing: string[];
  away: string[];
  /** Both plans stay as they were at the tip. */
  alone?: true;
  stops: Stop[];
  energy: [Of<number>, Of<number>];
  lines: [Of<BoxLineStats>, Of<BoxLineStats>];
  stretches: CoachStretch[];
  /** Before the last part: a time-out in the middle of it goes back there. */
  before: State | null;
}
/** `alone`, before the tip: nobody sits on either bench, both plans stay all game (`nextAlone` gives the moves that follow). */
export type Move = { kind: 'plan'; plan: Plan; five?: Lineup; last?: string; close?: string[]; alone?: true } | { kind: 'on' } | { kind: 'timeout'; trip: number };

/** As in the league: seven a game, four of them at most in the last quarter and two in its last three minutes, two in an overtime. */
export const OUTS = { game: 7, fourth: 4, late: 2, lateFrom: 180, overtime: 2 };
/**
 * As in the league, no quarter goes by without a time-out (2026-12-27, the user: "przydałyby się automatyczne przerwy jeśli nie
 * korzystamy"): when nobody has called one with so many seconds left in it, the next whistle is one, and it is one of yours while you
 * have any.
 */
export const AUTO = { left: 420 };
/** The assistant looks at his men this many times a game. */
const PARTS = 16;
/** How much of a game a man is meant for: a starter as much as he really played, inside these. Past that he is `cost` points worse for every minute, and more and more; the five you sent out yourself get some more. */
const LOAD = { least: 33, most: 41, usual: 36, slack: 1.5, cost: 5, wanted: 5 };
/** The minutes a starter is meant for. */
export const meantFor = (p: PlayerSpan) => Math.max(LOAD.least, Math.min(LOAD.most, estimatedMinutesPerGame(p) ?? LOAD.usual));
/** The end of a close game: a time-out this late draws up the next trip. */
export const DRAW = { left: 40, by: 3 };
/** What a minute costs, and what sitting down gives back. Five men without a bench go easier on themselves: `five` of all that. */
const ENERGY = { run: 2, iso: 0.7, pick: 0.35, chase: 0.5, rest: 4.5, quarter: 3, half: 12, timeout: 4, five: 0.6 };
/** What a plan costs all five of them on top of that. */
export const COSTS: Partial<Record<DefenseFocus | AttackFocus, number>> = { trap: 0.35, scramble: 1, box: 0.1, triangle: 0.15, hack: -0.3, zone23: -0.25, zone32: -0.2, zone131: 0.3, switch: -0.1, move: 0.15 };
/** The same for the tempo: what your own costs you, and what theirs costs you, who have to run back with them. */
export const LEGS: Record<Tempo, { own: number; theirs: number }> = { push: { own: 0.6, theirs: 0.25 }, slow: { own: -0.3, theirs: -0.12 } };
/** The end of a close game: from here on your closing five plays, while it is this close. */
export const CLOSING = { from: 372, by: 12 };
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
export const menOf = (five: Lineup): PlayerSpan[] => STARTER_SLOTS.map((s) => five[s]!);
export const other = (side: Side) => (1 - side) as Side;
export const elapsed = (c: Clock) => (c.quarter < 4 ? 2880 - c.left : 2880 + 300 * (c.quarter - 3) - c.left);
/** Whom to go at among these five. */
export const preyOf = (own: Lineup, foes: Lineup): PlayerSpan => preyIn(menOf(own), menOf(foes));
/** Who defends worst among them, each at his place. */
export const weakOf = (five: Lineup) => menOf(five).reduce((x, p, i, l) => (staysWith(p, STARTER_SLOTS[i]) < staysWith(x, STARTER_SLOTS[l.indexOf(x)]) ? p : x));
export const starOf = (men: PlayerSpan[]) => men.reduce((x, p) => (offenseRating(p) > offenseRating(x) ? p : x));

/* ------------------------------ the scouting report ------------------------------ */
/** Where his shots come from: at the rim, from mid-range, behind the arc. They add up to 1. */
export function whereFrom(p: PlayerSpan): { rim: number; mid: number; three: number } {
  const three = Math.min(0.9, gameThree(p).rate), rim = (1 - three) * rimShareOf(p);
  return { rim, mid: 1 - three - rim, three };
}
/** What a night of these two fives looks like when nobody is told anything: the average of a few of them. */
export interface Usual {
  /** How many trips such a night has, both sides together. */
  trips: number;
  lines: [Of<BoxLineStats>, Of<BoxLineStats>];
  /** Points on the break, a game. */
  breaks: [number, number];
  /** Misses they got back, and the shots over each man, by who guards. */
  seconds: [number, number];
  over: [Of<{ fgm: number; fga: number }>, Of<{ fgm: number; fga: number }>];
}
/** The rules of the night as the engine knows them. */
const rulesOf = ({ house: h }: Match): GamePlans | undefined => (h?.noThrees || h?.fours ? [{ kind: 'none', points: 0, noThrees: h.noThrees, ...(h.fours ? { threeWorth: 4 } : {}) }, { kind: 'none', points: 0, noThrees: h.noThrees }] : undefined);
export const breakPoints = (g: LiveGameResult, side: Side, from = 0, to = g.moments.length): number => {
  let v = 0;
  for (let i = from; i < to; i++) if (g.moments[i].play?.side === side && g.moments[i].play!.text.includes('on the break')) v += g.moments[i].score[side] - (i ? g.moments[i - 1].score[side] : 0);
  return v;
};
export const NIGHTS = 12;
/** How fast a part of the game went, 1 for a usual one: who takes his time gets fewer shots, and that says nothing about a defense. */
export function paceIn(live: LiveGameResult, u: Pick<Usual, 'trips'>, from: number, upTo: number): number {
  const a = from ? live.moments[from - 1] : null, b = live.moments[upTo - 1], trips = (b.trip ?? 0) - (a?.trip ?? -1), minutes = (elapsed(b) - (a ? elapsed(a) : 0)) / 60;
  return minutes < 2 ? 1 : (trips * 48) / (u.trips * minutes);
}
export function usualOf(m: Match, nights = NIGHTS, first = 0): Usual {
  const fives = m.teams.map((t) => t.five) as [Lineup, Lineup], out: Usual = { trips: tripsIn(m), lines: [{}, {}], breaks: [0, 0], seconds: [0, 0], over: [{}, {}] };
  for (let i = first; i < first + nights; i++) {
    const g = usualGame(fives, tripsIn(m), `${m.seed}:usual:${i}`, m.edge, rulesOf(m)), end = g.moments[g.moments.length - 1].lines;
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

/** What two plans are worth against each other from the bench, in points a hundred trips for your side. */
/** What of this plan your team knows from the games before, and what the time of the year gives it (`suitsOf`), for the floor. */
export function drillOf(m: Match, side: Side, p: Partial<Plan>): Pick<Focus, 'drill'> {
  const [attack, defense] = suitsOf(m, side, p).map((x) => x * PRACTICE.point);
  return attack || defense ? { drill: { attack, defense } } : {};
}
export const edgeOf = (t: State, fives: [Lineup, Lineup], plans: [Plan, Plan], m?: Match): number => edgeWith(t.energy, fives, plans, m && [freshOf(m, t.parts, 0, plans[0].defense), freshOf(m, t.parts, 1, plans[1].defense)]);

/** What you can know of his plan: both halves of it once they have been on the floor for a while, and from which moment. */
export const SEEN = 5;
export interface Seen {
  defense?: number;
  attack?: number;
}
export function seenOf(t: Pick<State, 'live' | 'parts'>, upTo: number): Seen {
  const out: Seen = {}, k = t.parts.findIndex((p) => upTo <= p.to), now = t.parts[k < 0 ? t.parts.length - 1 : k];
  if (!now) return out;
  for (const [end, key] of [['defense', defenseKey], ['attack', attackKey]] as const) {
    let from = t.parts.indexOf(now);
    while (from > 0 && key(t.parts[from - 1].plans[1]) === key(now.plans[1])) from--;
    const trips = new Set<number>(), l = t.live!.moments, side = end === 'defense' ? 0 : 1;
    for (let i = t.parts[from].from; i < upTo && out[end] === undefined; i++) if (l[i].play && l[i].trip! % 2 === side && trips.add(l[i].trip!).size === SEEN) out[end] = i;
  }
  return out;
}
const sameGuard = (a?: Record<string, string>, b?: Record<string, string>) => a === b || Object.keys({ ...a, ...b }).every((k) => a?.[k] === b?.[k]);
export const samePlan = (a: Plan, b: Plan) => a.tempo === b.tempo && sameGuard(a.guard, b.guard) && defenseKey(a) === defenseKey(b) && attackKey(a) === attackKey(b);

/** What a game that is over leaves behind for the next one. */
export function beforeOf(t: State): Before {
  const plans = ([0, 1] as const).map((s) => {
    const out: Stint[] = [];
    for (const p of t.parts) {
      const minutes = (elapsed(p.ended) - elapsed(p.began)) / 60, last = out[out.length - 1];
      if (p.last || minutes <= 0) continue;
      if (last && samePlan(last.plan, p.plans[s])) last.minutes += minutes;
      else out.push({ plan: p.plans[s], minutes });
    }
    return out.map((x) => ({ ...x, minutes: Math.round(x.minutes * 10) / 10 }));
  }) as [Stint[], Stint[]];
  const top = t.lines.map((l) => Object.entries(l).reduce((x, y) => (y[1].pts > x[1].pts ? y : x))[0]) as [string, string];
  return { plans, margin: t.score[0] - t.score[1], top };
}

/* ------------------------------ how it goes ------------------------------ */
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
const BENCH = { from: 85, legs: 0.45, stay: 1, wanted: 14, trouble: 9, late: 25, deep: 60, spare: 0.6 };
/** The five a careful assistant sends out: the best men at their places, unless they are tired or a foul away from trouble. With fewer than five left, those with six fouls play on, as everywhere in the game. */
export function restedFive(team: Team, t: Pick<State, 'clock' | 'energy' | 'lines'>, side: Side, on: Lineup, wanted: string[] = []): Lineup {
  const gone = elapsed(t.clock) / 60, late = gone >= 40, from = gone >= 36 ? BENCH.from - BENCH.late : BENCH.from, now = new Set(menOf(on).map((p) => p.id));
  const able = team.men.filter((p) => !isOut(t, side, p.id)), men = able.length >= 5 ? able : team.men;
  const over = (p: PlayerSpan) => Math.max(0, (t.lines[side][p.id]?.min ?? 0) - (meantFor(p) * gone) / 48 - LOAD.slack - (wanted.includes(p.id) ? LOAD.wanted : 0));
  const value = men.map((p) => {
    const e = t.energy[side][p.id], f = foulsOf(t, side, p.id);
    const base = -BENCH.legs * Math.max(0, from - e) + (now.has(p.id) ? BENCH.stay : 0) + (wanted.includes(p.id) ? BENCH.wanted : 0) - (f >= FOUL_OUT ? 200 : 0) - (team.deep?.includes(p.id) && !wanted.includes(p.id) ? BENCH.deep : 0) - (!late && f >= TROUBLE[Math.min(3, t.clock.quarter)] ? BENCH.trouble : 0) - (late ? 0 : over(p) * (LOAD.cost + over(p)));
    return STARTER_SLOTS.map((_, i) => primeOf(p) * asWell(p, i) + base);
  });
  let best: number[] = [], most = -Infinity;
  const go = (i: number, pick: number[], v: number, room: number) => {
    if (room < -1e-9) return;
    if (i === 5) {
      if (v > most) [most, best] = [v, [...pick]];
      return;
    }
    for (let k = 0; k < men.length; k++) if (!pick.includes(k)) go(i + 1, [...pick, k], v + value[k][i], room - men[k].fga);
  };
  go(0, [], 0, team.cap ?? Infinity);
  // too many fouled out for five who fit: then the cap waits
  if (!best.length) go(0, [], 0, Infinity);
  return Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, men[best[i]]])) as Record<Position, PlayerSpan>;
}
/** What he is worth at a place, of what he is at his own. With one guard on the roster somebody still has to bring the ball up while he sits: a man from the next place can. */
const asWell = (p: PlayerSpan, i: number) => Math.max(positionFitMultiplier(p, STARTER_SLOTS[i]), Math.abs(i - STARTER_SLOTS.indexOf(p.primaryPosition)) === 1 ? BENCH.spare : 0);
/** These five, each where he is worth most: a man who comes in for a guard is not a guard because of that. Where nothing is gained they stay as they are. */
export function seated(five: Lineup): Lineup {
  // without a center the biggest of them is one, and never a guard
  const men = menOf(five), worth = (p: PlayerSpan, i: number) => primeOf(p) * asWell(p, i) - 10 * Math.max(0, Math.abs(i - STARTER_SLOTS.indexOf(p.primaryPosition)) - 1) ** 2;
  let best = men, most = men.reduce((v, p, i) => v + worth(p, i), 0) + 1e-6;
  const go = (l: PlayerSpan[], v: number) => {
    if (l.length === 5) return void (v > most && ([most, best] = [v, l]));
    for (const p of men) if (!l.includes(p)) go([...l, p], v + worth(p, l.length));
  };
  go([], 0);
  return Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, best[i]])) as Lineup;
}
/** Is it the end of a close game? */
export const closes = (t: Pick<State, 'clock' | 'score'>) => (t.clock.quarter >= 4 || (t.clock.quarter === 3 && t.clock.left <= CLOSING.from)) && Math.abs(t.score[0] - t.score[1]) <= CLOSING.by;
/** Who your assistant would send out now: at the end of a close game the five you named for it, while none of them has fouled out. */
export function fiveNow(m: Match, t: State, side: Side): Lineup {
  const team = m.teams[side], on = t.parts.length ? t.parts[t.parts.length - 1].fives[side] : team.five;
  if (side) return restedFive(t.away.length ? { ...team, deep: [...(team.deep ?? []), ...t.away] } : team, t, side, on);
  const last = closes(t) && t.closing.length === 5 && !t.closing.some((id) => isOut(t, side, id));
  return restedFive(last ? { ...team, men: team.men.filter((p) => t.closing.includes(p.id)) } : team, t, side, on, t.wanted);
}
/** What a real 40-minute man loses in a minute, against one who sat for half of his games. */
const wind = (p: PlayerSpan) => Math.max(0.85, Math.min(1.2, 34 / (estimatedMinutesPerGame(p) ?? 32)));
function energyAfter(energy: Of<number>, { men, tires = 1, rests = 1 }: Team, five: Lineup, their: Lineup, plan: Plan, theirs: Plan, a: Clock, b: Clock): Of<number> {
  const on = menOf(five), star = on.some((p) => p.id === plan.star) ? plan.star : starOf(on).id, minutes = (elapsed(b) - elapsed(a)) / 60, all = (COSTS[plan.defense] ?? 0) + (COSTS[plan.attack] ?? 0) + (plan.tempo ? LEGS[plan.tempo].own : 0) + (theirs.tempo ? LEGS[theirs.tempo].theirs : 0);
  // whoever chases a star around all night
  const chasers = Object.entries(assistantGuard(menOf(their), on, focusOf(plan, five, their))).filter(([id]) => chasedBy(focusOf(plan, five, their)).includes(id)).map(([, by]) => by);
  const breaks = a.quarter === b.quarter ? 0 : b.quarter === 2 ? ENERGY.half : ENERGY.quarter;
  return Object.fromEntries(
    men.map((p) => {
      const work = ENERGY.run + all + (p.id === star ? (plan.attack === 'iso' ? ENERGY.iso : plan.attack === 'pick' ? ENERGY.pick : 0) : 0) + (chasers.includes(p.id) ? ENERGY.chase : 0);
      return [p.id, Math.max(0, Math.min(100, energy[p.id] + minutes * (on.includes(p) ? -work * tires * wind(p) * (men.length > 5 ? 1 : ENERGY.five) : ENERGY.rest * rests) + breaks))];
    }),
  );
}

/* ------------------------------ the game ------------------------------ */
const kept = new Map<string, State>();
const grid = (trips: number) => Array.from({ length: PARTS - 1 }, (_, i) => Math.ceil(((i + 1) * trips) / PARTS));
const tripsCache = new WeakMap<Match, number>();
export function tripsIn(m: Match): number {
  let v = tripsCache.get(m);
  if (!v) tripsCache.set(m, (v = tripsOf([m.teams[0].five, m.teams[1].five])));
  return v;
}
export function forms(m: Match): [Of<number>, Of<number>] {
  return m.teams.map((c, side) => {
    const rng = mulberry32(hashSeed(`${m.seed}:form:${side}`)), roll = () => 1 + Math.floor(rng() * 20);
    return Object.fromEntries(c.men.map((p) => [p.id, nightOf(roll())]));
  }) as [Of<number>, Of<number>];
}
function start(m: Match): State {
  const energy = m.teams.map((c) => Object.fromEntries(c.men.map((p) => [p.id, c.legs?.[p.id] ?? 100]))) as State['energy'];
  return { phase: 'tip', clock: { quarter: 0, left: 2880 }, trip: 0, spot: 0, ball: 0, live: null, score: [0, 0], parts: [], plans: null, wanted: [], closing: [], away: [], stops: [], energy, lines: [{}, {}], stretches: [], before: null };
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
  const form = forms(m), focus = ([0, 1] as const).map((s): Focus => (x.last ? (s === x.last.ball ? { last: true, star: x.last.pick } : x.last.guess ? { last: true, stop: x.last.guess } : {}) : { ...focusOf(x.plans[s], x.fives[s], x.fives[1 - s]), fresh: freshOf(m, t.parts, s, x.plans[s].defense), ...drillOf(m, s, x.plans[s]) }));
  const orders = focus.map((f, s): Orders => ({ ...NO_FOCUS, energy: t.energy[s], form: form[s], focus: f })) as [Orders, Orders];
  const stretches: CoachStretch[] = [...t.stretches, { fives: x.fives, orders, until: x.until, ...(x.cut === undefined ? {} : { cut: x.cut }) }];
  const game = playCoached([m.teams[0].men, m.teams[1].men], stretches, tripsIn(m), m.seed, m.edge, rulesOf(m)), live = { ...game, moments: clocked(game.moments, m.seed, x.seen ?? t.live?.moments) }, last = live.moments[live.moments.length - 1], w = live.waiting && (last?.quarter === live.waiting.quarter ? { ...live.waiting, left: last.left } : live.waiting);
  const extra = !!w && w.quarter >= 4 && w.left >= 300, ended: Clock = w && !extra ? { quarter: w.quarter, left: w.left } : { quarter: last.quarter, left: last.quarter < 3 ? last.left : 0 };
  const part: Part = { plans: x.plans, fives: x.fives, energy: t.energy, from: t.live?.moments.length ?? 0, to: live.moments.length, began: t.clock, ended, ...(x.last ? { last: x.last } : {}) };
  return {
    phase: w ? 'on' : 'over',
    clock: w ? { quarter: w.quarter, left: w.left } : ended,
    trip: w?.trip ?? t.trip,
    spot: live.waiting && live.waiting.quarter < 4 ? tripsIn(m) * (1 - live.waiting.left / 2880) : t.spot,
    ball: w?.side ?? 0,
    live,
    score: live.final,
    parts: [...t.parts, part],
    plans: x.plans,
    ...(t.alone ? { alone: true as const } : {}),
    wanted: t.wanted,
    closing: t.closing,
    away: t.away,
    stops: t.stops,
    energy: ([0, 1] as const).map((s) => energyAfter(t.energy[s], m.teams[s], x.fives[s], x.fives[1 - s], x.plans[s], x.plans[1 - s], t.clock, ended)) as State['energy'],
    lines: linesOf(live),
    stretches,
    before: t,
  };
}
/** The next few minutes: until the assistant looks at his men again, or the end. */
const untilNext = (m: Match, t: State): Until => {
  const stop = t.clock.quarter >= 4 ? undefined : grid(tripsIn(m)).find((k) => k - t.spot >= 5 - 1e-6);
  return stop === undefined ? 'end' : { trip: stop };
};
/** Somebody takes a time-out: everybody gets his breath back. */
const breather = (t: State, side: Side, auto = false): State => {
  const on = t.parts[t.parts.length - 1].fives, up = (s: Side) => Object.fromEntries(Object.entries(t.energy[s]).map(([id, v]) => [id, Math.min(100, v + (menOf(on[s]).some((p) => p.id === id) ? ENERGY.timeout : 0))]));
  return { ...t, phase: 'stop', stops: [...t.stops, { side, at: t.clock, moment: t.live!.moments.length, ...(auto ? { auto } : {}) }], energy: [up(0), up(1)] };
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
/** The first whistle late enough in a quarter nobody has stopped yet: before which trip, and whose time-out it is. */
function autoStop(t: State, whole: State): { trip: number; side: Side } | null {
  const l = whole.live!.moments, part = whole.parts[whole.parts.length - 1];
  for (let i = part.from; i < part.to - 1; i++) {
    const at: Clock = { quarter: l[i].quarter, left: l[i].left };
    if (at.quarter > 3 || at.left - (3 - at.quarter) * 720 > AUTO.left || l[i + 1].trip === l[i].trip || l[i + 1].quarter !== at.quarter || t.stops.some((s) => s.at.quarter === at.quarter)) continue;
    const side = ([0, 1] as const).find((s) => outsLeft(t.stops, s, at) > 0);
    return side === undefined ? null : { trip: l[i].trip! + 1, side };
  }
  return null;
}
/** He sees it coming and stops the game himself, if it hurts enough; and if nobody does, it stops by itself once a quarter. */
function played(m: Match, t: State, x: Next): State {
  const whole = play(m, t, x), his = x.last ? null : hisStop(m, t, x, whole), auto = x.last ? null : autoStop(t, whole);
  if (auto && (his === null || auto.trip < his)) return breather(play(m, t, { ...x, cut: auto.trip }), auto.side, true);
  return his === null ? whole : breather(play(m, t, { ...x, cut: his }), 1);
}
/** Without threes nobody plays for them, or runs after them. */
const tonight = (m: Match, p: Plan): Plan => (!m.house?.noThrees ? p : { ...p, ...(p.attack === 'threes' ? { attack: 'inside' } : {}), ...(p.defense === 'threes' || p.defense === 'zone32' ? { defense: 'paint' } : {}) });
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
  const his = tonight(m, t.phase === 'tip' ? hisFirst(m, t) : t.alone ? t.plans![1] : hisNext(m, t)), was = t.parts[t.parts.length - 1]?.plans[0], ids = move.five && menOf(move.five).map((p) => p.id);
  // whom you send out at the end of a close game is your closing five from then on; a man you foul on purpose sits down
  const now: State = { ...t, ...(ids ? { wanted: ids } : {}), ...(move.alone ? { alone: true } : {}), closing: ids && closes(t) && t.phase !== 'tip' ? ids : (move.close ?? t.closing), away: was?.defense === 'hack' ? [was.stop] : [] };
  const fives: [Lineup, Lineup] = t.phase === 'tip' ? [move.five ?? m.teams[0].five, m.teams[1].five] : [move.five ?? fiveNow(m, now, 0), fiveNow(m, now, 1)];
  // you sat down the man they wanted to foul: they foul another one, or go back to what they do first
  const mine = menOf(fives[0]), gone = his.defense === 'hack' && !mine.some((p) => p.id === his.stop), then: DefenseFocus = canDefend('hack', mine) ? 'hack' : coachOf(m).opens;
  const plans: [Plan, Plan] = [move.plan, gone ? { ...his, defense: then, ...aimOf(then, mine) } : his];
  if (!drawsUp(t)) return played(m, now, { plans, fives, until: untilNext(m, t) });
  const him = hisDraw(m, t, fives), last = t.ball ? { ball: t.ball, pick: him, guess: move.last } : { ball: t.ball, pick: move.last, guess: him };
  return last.pick ? played(m, now, { plans, fives, until: 'next', last }) : played(m, now, { plans, fives, until: untilNext(m, t) });
}
/** What comes next when nobody sits on your bench: the plan stays, and your assistant looks after the legs. */
export const nextAlone = (m: Match, t: State): Move => (t.phase === 'on' ? { kind: 'on' } : { kind: 'plan', plan: t.plans![0], ...(drawsUp(t) ? { last: scorerOf(t, t.ball, menOf(fiveNow(m, t, t.ball))).id } : {}) });
const keyOf = (move: Move) => (move.kind === 'plan' ? JSON.stringify([move.plan, move.five && menOf(move.five).map((p) => p.id), move.last, move.close, move.alone]) : JSON.stringify(move));
/** The game after `moves`: everything that was played, and what both benches know now. */
export function stateOf(m: Match, moves: Move[]): State {
  let key = `${m.seed}|${m.skill}|${m.edge ?? 0}|${m.before ? JSON.stringify(m.before) : ''}${m.home ? JSON.stringify(m.home) : ''}${m.house ? JSON.stringify([m.house, ...m.teams.map((c) => [menOf(c.five).map((p) => p.id), c.cap, c.legs, c.tires, c.rests])]) : ''}|${m.teams.map((c) => c.men.map((p) => p.id).join()).join('|')}`, t = kept.get(key) ?? start(m);
  if (kept.size > 120) kept.clear();
  kept.set(key, t);
  for (const move of moves) {
    key += keyOf(move);
    const had = kept.get(key);
    kept.set(key, (t = had ?? step(m, t, move)));
  }
  return t;
}
