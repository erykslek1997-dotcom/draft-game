import type { PlayerSpan, Position } from '../data/schema';
import type { Lineup } from './bestFive';
import { COACH_STRETCHES, floorEdge, playCoached, usualGuard, type BoxLineStats, type CoachStretch, type LiveGameResult, type Orders, type Scheme, type Style, type Tactics } from './liveGame';
import { estimatedMinutesPerGame } from './minutesPerGame';
import { positionFitMultiplier, STARTER_SLOTS } from './positions';
import { primeOf } from './prime';
import { hashSeed, mulberry32 } from './rng';

/**
 * A game you coach (2026-12-26, the user: "można co 4 minuty ustawiać taktykę pod to co dzieje się na boisku, robić zmiany"): the
 * game's own possessions (`playCoached`), eight men a side, a stop every four minutes. Everything follows from the seed and from what
 * you called so far, and the man on the other bench plays by the same rules.
 */
export const STOPS = COACH_STRETCHES;
export const SQUAD = 8;
export type Side = 0 | 1;
export interface Club {
  code: string;
  men: PlayerSpan[];
  five: Lineup;
}
/** How many ideas the other coach goes through at a stop before he keeps the best one. */
export type Mind = number;
export interface Night {
  seed: string;
  clubs: [Club, Club];
  mind: Mind;
}
export interface Call {
  five: Lineup;
  tactics: Tactics;
}
/** Four minutes that were played: who stood there and with what orders, the score of them, and which moments of the game they are. */
export interface Played {
  calls: [Call, Call];
  /** What was left in everybody's legs when it began. */
  energy: Table['energy'];
  score: [number, number];
  from: number;
  to: number;
}
type Of<T> = Record<string, T>;
export interface Table {
  /** The stretch to call next; `STOPS` once it is over. */
  at: number;
  live: LiveGameResult | null;
  score: [number, number];
  played: Played[];
  energy: [Of<number>, Of<number>];
  lines: [Of<BoxLineStats>, Of<BoxLineStats>];
}

export const ENERGY = { run: 8, go: 2, chase: 1.5, press: 3, pace: 2, zone: -1.5, rest: 18, quarter: 3, half: 12 };
/** A man's night, good or bad: nobody is told, you see it in what he scores. */
const FORM = { sd: 0.075, top: 0.15 };
export const PLAIN: Tactics = { style: 'normal', scheme: 'man' };
export const STYLES: Style[] = ['normal', 'inside', 'threes', 'pass', 'run'];
export const SCHEMES: Scheme[] = ['man', 'zone', 'press'];
export const FOUL_OUT = 6;
/** This many fouls and he has to be careful: by quarter. */
export const TROUBLE = [2, 3, 4, 5];
export const menOf = (five: Lineup): PlayerSpan[] => STARTER_SLOTS.map((s) => five[s]!);
const quarterOf = (at: number) => Math.floor(at / 3);

export function forms(n: Night): [Of<number>, Of<number>] {
  return n.clubs.map((c, side) => {
    const rng = mulberry32(hashSeed(`${n.seed}:form:${side}`)), normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    return Object.fromEntries(c.men.map((p) => [p.id, Math.max(-FORM.top, Math.min(FORM.top, normal() * FORM.sd))]));
  }) as [Of<number>, Of<number>];
}
/** What a real 40-minute man loses in four minutes, against one who sat for half of his games. */
const wind = (p: PlayerSpan) => Math.max(0.85, Math.min(1.2, 34 / (estimatedMinutesPerGame(p) ?? 32)));
/** The man who carries their attack: the one they go to, else their best scorer out there. */
const lead = (c: Call) => c.tactics.go ?? [...menOf(c.five)].sort((a, b) => b.box.ppg - a.box.ppg)[0].id;
export function energyAfter(energy: Of<number>, men: PlayerSpan[], own: Call, other: Call, at: number): Of<number> {
  const on = new Set(menOf(own.five).map((p) => p.id)), t = own.tactics, chased = usualGuard(menOf(other.five), menOf(own.five), t.guard)[lead(other)];
  return Object.fromEntries(
    men.map((p) => {
      let e = energy[p.id];
      if (on.has(p.id)) {
        const work = ENERGY.run + (t.go === p.id ? ENERGY.go : 0) + (t.scheme !== 'zone' && chased === p.id ? ENERGY.chase : 0) + (t.scheme === 'press' ? ENERGY.press : t.scheme === 'zone' ? ENERGY.zone : 0) + (t.style === 'run' ? ENERGY.pace : 0);
        e -= work * wind(p);
      } else e += ENERGY.rest;
      if (at % 3 === 2) e += at === 5 ? ENERGY.half : ENERGY.quarter;
      return [p.id, Math.round(Math.max(0, Math.min(100, e)))];
    }),
  );
}
export const linesOf = (live: LiveGameResult | null, upTo?: number): [Of<BoxLineStats>, Of<BoxLineStats>] => {
  const m = live && (upTo === undefined ? live.moments[live.moments.length - 1] : live.moments[upTo - 1]);
  return [0, 1].map((side) => Object.fromEntries((live?.players[side] ?? []).flatMap((p, k) => (m ? [[p.id, m.lines[side][k]]] : [])))) as [Of<BoxLineStats>, Of<BoxLineStats>];
};
export const fouls = (t: Pick<Table, 'lines'>, side: Side, id: string) => t.lines[side][id]?.pf ?? 0;
export const isOut = (t: Pick<Table, 'lines'>, side: Side, id: string) => fouls(t, side, id) >= FOUL_OUT;

/* ------------------------------ what a coach can see ------------------------------ */
/** How well he shoots tonight against how well he always does, and how much you should believe it: a few shots say little. */
export function heat(p: PlayerSpan, l: BoxLineStats | undefined): number {
  if (!l) return 0;
  const shots = l.fga + 0.44 * l.fta;
  return shots ? Math.max(-0.15, Math.min(0.15, (l.pts / (2 * shots * Math.max(0.45, p.box.tsPct)) - 1) * 0.4 * (shots / (shots + 10)))) : 0;
}
const seen = (n: Night, t: Table, side: Side, tactics: Tactics): Orders => ({ tactics, energy: t.energy[side], form: Object.fromEntries(n.clubs[side].men.map((p) => [p.id, heat(p, t.lines[side][p.id])])) });
/** What these orders look like from the bench, in points a hundred trips: nobody's form is known, only his box line. */
export function reckon(n: Night, t: Table, side: Side, mine: Call, his: Call): number {
  const both = [seen(n, t, side, mine.tactics), seen(n, t, (1 - side) as Side, his.tactics)] as [Orders, Orders];
  return floorEdge(mine.five, his.five, both);
}
/** Every single thing a coach could change now, each on its own. */
export function ideas(now: Call, foes: PlayerSpan[]): Tactics[] {
  const t = now.tactics, men = menOf(now.five), out: Tactics[] = [];
  for (const style of STYLES) if (style !== t.style) out.push({ ...t, style });
  for (const scheme of SCHEMES) if (scheme !== t.scheme) out.push({ ...t, scheme });
  for (const go of [undefined, ...men.map((p) => p.id)]) if (go !== t.go) out.push({ ...t, go });
  for (const double of [undefined, ...foes.map((p) => p.id)]) if (double !== t.double) out.push({ ...t, double });
  const usual = usualGuard(foes, men, t.guard);
  for (const f of [...foes].sort((a, b) => b.box.ppg - a.box.ppg).slice(0, 3)) for (const p of men) if (usual[f.id] !== p.id) out.push({ ...t, guard: swapped(usual, f.id, p.id) });
  return out;
}
/** `p` takes `foe`, and whoever had `foe` takes `p`'s man. */
export function swapped(guard: Record<string, string>, foe: string, p: string): Record<string, string> {
  const his = Object.keys(guard).find((k) => guard[k] === p);
  return { ...guard, [foe]: p, ...(his ? { [his]: guard[foe] } : {}) };
}
/** Orders that name men who sat down don't hold any more. */
export function tidy(t: Tactics, own: Lineup, foes: Lineup): Tactics {
  const mine = new Set(menOf(own).map((p) => p.id)), his = new Set(menOf(foes).map((p) => p.id));
  const guard = Object.fromEntries(Object.entries(t.guard ?? {}).filter(([a, b]) => his.has(a) && mine.has(b)));
  return { style: t.style, scheme: t.scheme, ...(t.go && mine.has(t.go) ? { go: t.go } : {}), ...(t.double && his.has(t.double) ? { double: t.double } : {}), ...(Object.keys(guard).length ? { guard } : {}) };
}

/* ------------------------------ who plays ------------------------------ */
/** What a PRIME point is worth against a point of energy: measured with scripts/simCoached.ts. */
export const BENCH = { from: 85, legs: 0.45, stay: 1, trouble: 9, late: 25 };
/** The five a careful coach sends out: the best men at their places, unless they are tired or a foul away from trouble. */
export function restedFive(club: Club, t: Pick<Table, 'at' | 'energy' | 'lines'>, side: Side, on: Lineup): Lineup {
  const late = t.at >= STOPS - 2, from = t.at >= STOPS - 3 ? BENCH.from - BENCH.late : BENCH.from, now = new Set(menOf(on).map((p) => p.id));
  const men = club.men.filter((p) => !isOut(t, side, p.id));
  const worth = men.map((p) => {
    const e = t.energy[side][p.id], f = fouls(t, side, p.id);
    const base = -BENCH.legs * Math.max(0, from - e) + (now.has(p.id) ? BENCH.stay : 0) - (!late && f >= TROUBLE[quarterOf(t.at)] ? BENCH.trouble : 0);
    return STARTER_SLOTS.map((s) => primeOf(p) * positionFitMultiplier(p, s) + base);
  });
  let best: number[] = [], top = -Infinity;
  const go = (i: number, pick: number[], v: number) => {
    if (i === 5) {
      if (v > top) [top, best] = [v, [...pick]];
      return;
    }
    for (let k = 0; k < men.length; k++) if (!pick.includes(k)) go(i + 1, [...pick, k], v + worth[k][i]);
  };
  go(0, [], 0);
  return Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, men[best[i]]])) as Record<Position, PlayerSpan>;
}

/* ------------------------------ the other bench ------------------------------ */
/** He looks at the last four minutes, rests his men, and goes through a few ideas; the best one he keeps, when it is worth the trouble. */
export function answer(n: Night, t: Table, side: Side, k: number, pickWorst = false): Call {
  const last = t.played[t.played.length - 1]?.calls, other = (1 - side) as Side;
  if (!last) return { five: n.clubs[side].five, tactics: PLAIN };
  const five = restedFive(n.clubs[side], t, side, last[side].five), foe = last[other], now: Call = { five, tactics: tidy(last[side].tactics, five, foe.five) };
  const rng = mulberry32(hashSeed(`${n.seed}:bench:${side}:${t.at}`)), all = ideas(now, menOf(foe.five)), some: Tactics[] = [];
  while (some.length < k && all.length) some.push(all.splice(Math.floor(rng() * all.length), 1)[0]);
  const v0 = reckon(n, t, side, now, foe), sign = pickWorst ? -1 : 1;
  let best = now, top = 0.4;
  for (const tactics of some) {
    const v = sign * (reckon(n, t, side, { five, tactics }, foe) - v0);
    if (v > top) [best, top] = [{ five, tactics }, v];
  }
  return best;
}

/* ------------------------------ the game ------------------------------ */
const kept = new Map<string, Table>();
/** The game after `calls`: everything that was played, and what both benches know now. */
export function tableOf(n: Night, calls: Call[]): Table {
  const start: Table = { at: 0, live: null, score: [0, 0], played: [], energy: n.clubs.map((c) => Object.fromEntries(c.men.map((p) => [p.id, 100]))) as Table['energy'], lines: [{}, {}] };
  const form = forms(n), squads = n.clubs.map((c) => c.men) as [PlayerSpan[], PlayerSpan[]], stretches: CoachStretch[] = [];
  let t = start, key = `${n.seed}|${n.mind}|${n.clubs.map((c) => c.men.map((p) => p.id).join()).join('|')}`;
  for (const mine of calls) {
    key += JSON.stringify([menOf(mine.five).map((p) => p.id), mine.tactics]);
    const had = kept.get(key), both: [Call, Call] = had ? had.played[t.at].calls : [mine, answer(n, t, 1, n.mind)], his = both[1];
    stretches.push({ fives: [mine.five, his.five], orders: [0, 1].map((s) => ({ tactics: both[s].tactics, energy: t.energy[s], form: form[s] })) as [Orders, Orders] });
    if (had) {
      t = had;
      continue;
    }
    const live = playCoached(squads, stretches, n.seed), from = t.live?.moments.length ?? 0;
    t = {
      at: t.at + 1,
      live,
      score: live.final,
      played: [...t.played, { calls: both, energy: t.energy, score: [live.final[0] - t.score[0], live.final[1] - t.score[1]], from, to: live.moments.length }],
      energy: [energyAfter(t.energy[0], squads[0], mine, his, t.at), energyAfter(t.energy[1], squads[1], his, mine, t.at)],
      lines: linesOf(live),
    };
    if (kept.size > 40) kept.clear();
    kept.set(key, t);
  }
  return t;
}
