import type { PlayerSpan, Position } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { franchiseByName } from '../data/franchises';
import { GMS, type Lean } from '../data/gms';
import FIT from '../data/leagueAiFit.json';
import FIVE from '../data/leagueFiveFit.json';
import { scoreLineup, type Lineup } from './bestFive';
import { aiRotation } from './finalizeAiRoster';
import { computeDefensiveTalent } from './defensiveTalent';
import { computeFinishing } from './finishing';
import { knownCard } from './fame';
import { effectiveTalent } from './grades';
import { BEST_AI, leagueAt } from './leagues';
import { projectedNetRating } from './netRatingProjection';
import { mixSeed, mulberry32 } from './rng';
import { pairStarterMinutes } from './rotation';
import { functionalSize } from './fit';
import { positionAdjustedTsBaseline } from './era';
import { helioLoad, offBallValue } from './heliocentric';
import { ballNeed, easedBall, orgDupCost, scoreTeam, sharedBall, usualCosts } from './scoring';
import { isCreator, isPlaymaker, selfCreatorLevel, skill } from './skills';
import { computeSpacing } from './spacing';
import { computeOffensiveTalent } from './talent';
import type { Team } from './types';

/**
 * 2026-12-25: the rivals of the leagues (leagues.ts). On his turn a GM looks for the best whole ten he can still end up
 * with: his roster plus a plan for every open spot, under the same cap and two-a-position rule as everyone, leaning to his
 * own taste (data/gms.ts), and allowing for the players who will be gone before his later turns. Then he takes the man of
 * that plan who would go first. He sees what you see: the board, the rosters, the order. Nothing about you is read.
 *
 * A full team score takes ~3 ms, too slow to try thousands of tens on a phone. `quickRating` stands in for it (a linear
 * fit on ~64,000 scored tens, scripts/fitLeagueAi.ts; R² 0.93 on the tens of the first and the last league); only the best few plans it finds
 * get the full score. Refit after any change to the rating model (scripts/testLeagueAi.ts fails when it has drifted).
 */
const POSITIONS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
/** Plans that get the full score at the end of a search, by its length. */
const fullPlans = (steps: number) => Math.round(8 + steps / 250);
/** The share of the picks before a turn expected to follow the market. */
const GONE = 0.8;
/** In a five one careless pick is a fifth of the team, and the names go in the first rounds: the low leagues look further down. */
const FIVE_WIDER = 6;
/** Team points a whole roster of a GM's ideal players is worth to him. */
const TASTE = 22;
/**
 * 2026-12-31 (the user: the lower leagues "bardziej pod common knowledge i 'ładnie' wizualnie"), times the league's `fame`. `pick`: PRIME points a
 * name everybody knows is worth to a GM who picks by the name, and when he makes his list for a plan. `team`: rating points a ten of such
 * names is worth in a plan, two thirds of it for the five on the court. `keep`: caps he keeps back for every open spot, on top of the usual 3,
 * so that the last ones are still somebody.
 */
const FAME = { pick: 45, team: 24, keep: 4.5 };
const fameOfTen = (roster: PlayerSpan[]): number => {
  const l = roster.map(knownCard).sort((a, b) => b - a), n = Math.min(5, l.length);
  let v = 0;
  l.forEach((k, i) => { v += i < n ? (roster.length > 5 ? 0.67 : 1) * (k / n) : 0.33 * (k / (l.length - n)); });
  return v;
};

/** A player in numbers, once per player. */
interface Read { ball: number; idle: number; apg: number; eff: number; size: number; tal: number; off: number; def: number; spc: number; fin: number; fga: number; self: number; maker: number; handle: number; year: number; pos: number; market: number; name: string; big: boolean }
const reads = new Map<string, Read>();
function read(p: PlayerSpan): Read {
  let r = reads.get(p.id);
  if (!r) {
    const tal = effectiveTalent(p);
    r = {
      ball: ballNeed(p), idle: p.primaryPosition === 'PF' || p.primaryPosition === 'C' ? 0 : helioLoad(p) * (1 - offBallValue(p)), apg: p.box.apg,
      eff: 100 * (p.box.tsPct - positionAdjustedTsBaseline(p.primaryPosition, p.fga, p.spanLabel)),
      size: functionalSize(p, p.primaryPosition), tal, off: computeOffensiveTalent(p), def: computeDefensiveTalent(p), spc: computeSpacing(p), fin: computeFinishing(p), fga: p.fga,
      self: selfCreatorLevel(p) ?? (isCreator(p) ? 0.8 : 0), maker: isPlaymaker(p) ? 1 : 0, handle: skill(p, 'handling') ?? 50,
      year: Number(p.spanLabel.slice(0, 4)), pos: POSITIONS.indexOf(p.primaryPosition), market: tal - 0.35 * p.fga, name: normalizePlayerName(p.playerName),
      big: p.primaryPosition === 'PF' || p.primaryPosition === 'C',
    };
    reads.set(p.id, r);
  }
  return r;
}

/** What the stand-in reads off a full ten (two at every position, in any order). */
export function leagueFeatures(roster: PlayerSpan[]): number[] {
  const five: PlayerSpan[] = [], starters: Read[] = [], bench: Read[] = [], share: number[] = [];
  for (const pos of POSITIONS) {
    const two = roster.filter((p) => p.primaryPosition === pos);
    const [a, b] = effectiveTalent(two[0]) >= effectiveTalent(two[1]) ? two : [two[1], two[0]];
    five.push(a); starters.push(read(a)); bench.push(read(b)); share.push(pairStarterMinutes(a, b) / 48);
  }
  const asc = (l: number[]) => l.sort((x, y) => x - y);
  const avg = (l: number[]) => l.reduce((x, y) => x + y, 0) / l.length;
  const sum = (l: number[]) => l.reduce((x, y) => x + y, 0);
  const of = (k: keyof Read) => starters.map((r) => r[k] as number);
  const weighed = (k: keyof Read) => starters.reduce((s, r, i) => s + (r[k] as number) * share[i] + (bench[i][k] as number) * (1 - share[i]), 0) / 5;
  const under = (x: number, t: number) => Math.max(0, t - x);
  const T = asc(of('tal')), O = asc(of('off')), D = asc(of('def')), S = asc(of('spc')), B = asc(bench.map((r) => r.tal)), self = asc(of('self')), years = of('year');
  // The ball: stars with nothing to do without it (past the one who has it), two passers who can't shoot, a passer who misses.
  const idle = of('idle'), passer = starters.reduce((x, y) => (y.apg > x.apg ? y : x));
  const shots = sum(of('fga')), makers = sum(of('maker'));
  return [
    ...T, Math.max(0, T[3] - 92), Math.max(0, T[4] - 92), avg(T) ** 2 / 100, B[0], avg(B), under(B[0], 70), weighed('tal'),
    O[4], O[3], avg(O), D[0], D[1], D[4], avg(D), weighed('def'), under(D[0], 50),
    S[0], S[1], avg(S), avg(S) ** 2 / 100, under(S[0], 15), under(avg(S), 40), weighed('spc'), avg(of('fin')), weighed('fin'),
    shots, Math.max(0, shots - 80), sum(bench.map((r) => r.fga)),
    starters[4].def, starters[3].def, starters[0].def, starters[4].spc, starters[3].spc,
    self[2], self[3], self[4], sum(self) ** 2, makers, makers > 0 ? 1 : 0, Math.max(...of('handle')), starters[0].handle, starters[1].handle, bench[0].handle,
    weighed('year') / 10, (Math.max(...years) - Math.min(...years)) / 10, avg(O) * avg(D) / 100, avg(D) * avg(S) / 100,
    sharedBall(of('ball')), avg(of('size')), under(avg(of('size')), 66), under(weighed('spc'), 37),
    sum(idle) - Math.max(...idle), easedBall(orgDupCost(five)), under(passer.eff, 5),
  ];
}
export function quickRating(roster: PlayerSpan[]): number {
  const f = leagueFeatures(roster);
  let v = FIT.base;
  for (let i = 0; i < f.length; i++) v += FIT.w[i] * f[i];
  return v;
}
/** The full judgement the season runs on: the Overall, what it pays next to a usual league, and the projected margin. */
export function fullRating(roster: PlayerSpan[]): number {
  const team: Team = { id: `gm${roster.map((p) => p.id).join('|')}`, name: '', draftSlot: 1, isHuman: false, roster, rotation: aiRotation(roster) } as Team;
  const scored = scoreTeam(team);
  return 1.105 * (scored.overallExact - usualCosts(team, scored)) + 0.15 * projectedNetRating(team).net;
}

/** The Mini Draft and the Duel: what the stand-in reads off a five, one at every position. */
export function fiveFeatures(roster: PlayerSpan[]): number[] {
  const five = POSITIONS.map((pos) => read(roster.find((p) => p.primaryPosition === pos)!));
  const of = (k: keyof Read) => five.map((r) => r[k] as number);
  const asc = (k: keyof Read) => of(k).sort((x, y) => x - y);
  const avg = (l: number[]) => l.reduce((x, y) => x + y, 0) / l.length;
  const under = (x: number, t: number) => Math.max(0, t - x);
  const T = asc('tal'), O = asc('off'), D = asc('def'), S = asc('spc'), F = asc('fin'), self = asc('self'), hand = of('handle');
  const makers = of('maker').reduce((x, y) => x + y, 0), shots = of('fga').reduce((x, y) => x + y, 0);
  return [
    ...T, avg(T) ** 2 / 100, Math.max(0, T[4] - 92), Math.max(0, T[3] - 90), ...O, avg(O) ** 2 / 100, ...D, avg(D) ** 2 / 100, under(D[0], 40), under(D[1], 55),
    ...S, avg(S) ** 2 / 100, under(S[0], 15), under(avg(S), 40), F[4], avg(F), shots, Math.max(0, shots - 62),
    five[4].def, five[3].def, five[0].def, five[4].spc, five[3].spc, five[4].fin,
    self[2], self[3], self[4], makers, makers > 0 ? 1 : 0, Math.max(...hand), hand[0], hand[1], avg(O) * avg(D) / 100, avg(D) * avg(S) / 100, avg(O) * avg(S) / 100,
  ];
}
export function quickFiveRating(roster: PlayerSpan[]): number {
  const f = fiveFeatures(roster);
  let v = FIVE.base;
  for (let i = 0; i < f.length; i++) v += FIVE.w[i] * f[i];
  return v;
}
/** The grade the Mini Draft ranks by. */
export const fullFiveRating = (roster: PlayerSpan[]): number => scoreLineup(Object.fromEntries(roster.map((p) => [p.primaryPosition, p])) as Lineup).exact;

const in01 = (v: number) => Math.max(0, Math.min(1, v));
/** How much a player is a GM's kind of player, 0-1. `stars`, `depth` and `thrift` read the whole ten instead (`leanOf`). */
const FITS: Record<Exclude<Lean, 'stars' | 'depth' | 'thrift'>, (r: Read) => number> = {
  defense: (r) => in01((r.def - 50) / 45),
  shooting: (r) => in01((r.spc - 25) / 60),
  paint: (r) => (r.big ? 0.4 : 0) + 0.6 * in01((r.fin - 50) / 45),
  old: (r) => in01((2004 - r.year) / 14),
  modern: (r) => in01((r.year - 2002) / 14),
  passing: (r) => in01((r.handle - 45) / 50),
  scoring: (r) => in01((r.off - 60) / 35),
  twoWay: (r) => in01((Math.min(r.off, r.def) - 50) / 35),
};
export type Taste = [Lean, number][];
const BALANCED: Taste = [];
export const tasteOf = (team: Pick<Team, 'name'>): Taste => GMS[franchiseByName(team.name)?.code ?? '']?.leans ?? BALANCED;
/** What a roster of a GM's own kind is worth to him, in rating points. */
export function leanOf(taste: Taste, roster: PlayerSpan[]): number {
  let v = 0;
  for (const [lean, w] of taste) {
    if (lean === 'stars') {
      const top = roster.map((p) => read(p).tal).sort((a, b) => b - a);
      v += w * in01(((top[0] + top[1]) / 2 - 86) / 13);
    } else if (lean === 'depth') {
      // a five has no bench: his two lesser starters
      const l = roster.map((p) => read(p).tal).sort((a, b) => b - a).slice(roster.length > 5 ? 5 : 3);
      v += w * in01((l.reduce((a, b) => a + b, 0) / l.length - 62) / 18);
    } else if (lean === 'thrift') {
      v += w * in01((23 - Math.max(...roster.map((p) => p.fga))) / 7);
    } else {
      let s = 0;
      for (const p of roster) s += FITS[lean](read(p));
      v += (w * s) / roster.length;
    }
  }
  return TASTE * v;
}
/** One player's pull on a GM who picks by the name. */
export const nameValue = (taste: Taste, p: PlayerSpan): number => {
  const r = read(p);
  let v = r.tal;
  for (const [lean, w] of taste) v += lean === 'stars' || lean === 'depth' ? 0 : 10 * w * (lean === 'thrift' ? in01((23 - r.fga) / 7) : FITS[lean](r));
  return v;
};

export interface LeagueTurn {
  league: number;
  team: Team;
  /** The players nobody has, one or more windows each. */
  board: PlayerSpan[];
  cap: number;
  /** Picks until each of this team's turns, this one first (0). */
  turns: number[];
  /** A seeded stream for this pick. */
  seed: number;
  legal: (p: PlayerSpan) => boolean;
  /** Mini Draft and Duel: five players, one at every position. */
  five?: boolean;
  /** A great name that has slid far enough (`slidTooFar`): this GM takes him. */
  must?: PlayerSpan;
}

/**
 * 2026-12-30 (the user: "nie może być tak że Jordan spada poniżej 10 picku"): Jordan has the best PRIME of all and the highest price of the
 * great ones, so the planned teams did better without him and he went 7th to 16th in the Hall of Fame. No GM lets the `names` best
 * players slide: each is gone at the latest `least` to `least + spread` picks after his place among them, another number every draft.
 */
const SLIDE = { names: 10, least: 1, spread: 5 };
const greats = new WeakMap<PlayerSpan[], string[]>();
export function slidTooFar(pool: PlayerSpan[], board: PlayerSpan[], pick: number, draftSeed: number): PlayerSpan | undefined {
  let top = greats.get(pool);
  if (!top) {
    top = [...new Set([...pool].sort((a, b) => read(b).tal - read(a).tal).slice(0, SLIDE.names * 6).map((p) => read(p).name))].slice(0, SLIDE.names);
    greats.set(pool, top);
  }
  const due = top.find((name, i) => pick >= i + 1 + SLIDE.least + Math.floor(mulberry32(mixSeed(draftSeed, 0x51de + i))() * SLIDE.spread) && board.some((p) => read(p).name === name));
  return due === undefined ? undefined : board.filter((p) => read(p).name === due).reduce((a, b) => (read(b).tal > read(a).tal ? b : a));
}

/** Each team's plan from its last turn: where its next search starts. */
const plans = new Map<string, PlayerSpan[]>();
export function forgetLeaguePlans(): void {
  plans.clear();
}

const costOf = (r: PlayerSpan[]) => r.reduce((s, p) => s + p.fga, 0);

/** The search, handing back control now and then so a page without a worker keeps painting. Ends with the pick. */
export function* leagueSearch(turn: LeagueTurn): Generator<void, PlayerSpan | null> {
  const { team, board, cap, turns, legal } = turn;
  const league = leagueAt(turn.league);
  const rng = mulberry32(turn.seed);
  const taste = turn.league === BEST_AI ? BALANCED : tasteOf(team);
  const have = team.roster;
  const room = cap - costOf(have);
  const need: Position[] = POSITIONS.flatMap((pos) => Array<Position>(Math.max(0, (turn.five ? 1 : 2) - have.filter((p) => p.primaryPosition === pos).length)).fill(pos));
  if (need.length === 0) return null;
  if (turn.must && legal(turn.must)) return turn.must;
  const open = board.filter((p) => need.includes(p.primaryPosition));
  // A five has no second man anywhere: he keeps the caps for a cheap starter at every other spot he still needs.
  const keepFor = new Map(turn.five ? need.map((pos) => { const l = open.filter((p) => p.primaryPosition === pos).map((p) => p.fga).sort((a, b) => a - b); return [pos, l[Math.min(l.length - 1, turn.turns.length > 1 && turn.turns[1] > 2 ? 12 : 3)] ?? 0]; }) : []);
  const reserve = (p: PlayerSpan) => turn.five ? need.reduce((v, pos) => v + (pos === p.primaryPosition ? 0 : keepFor.get(pos)!), 0) : (need.length - 1) * (3 + FAME.keep * league.fame);
  // The least he has to keep when no man fits that: at every other spot somebody still there once the others have picked.
  const least = (p: PlayerSpan) => need.reduce((v, pos) => {
    if (pos === p.primaryPosition) return v;
    const l = open.filter((x) => x.primaryPosition === pos).map((x) => x.fga).sort((x, y) => x - y);
    return v + (l[Math.min(l.length - 1, Math.max(0, (turn.turns[1] ?? 1) - 1), 12)] ?? 0);
  }, 0);

  const [byName, wider] = turn.five ? [league.byName, league.wide + FIVE_WIDER] : league.ten ?? [league.byName, league.wide];
  // The last picks are cheap men: a few places down the list nobody knows them.
  const wide = !turn.five && league.fame && have.length >= 5 ? Math.min(wider, 3) : wider;
  if (rng() < byName) {
    // By the name: the best players on the list for an open spot, as long as the rest can still be filled.
    const names = open
      .filter((p) => p.fga <= room - reserve(p))
      .map((p) => ({ p, v: nameValue(taste, p) + league.fame * FAME.pick * (league.fame ? knownCard(p) : 0) }))
      .sort((a, b) => b.v - a.v);
    const pickable: PlayerSpan[] = [];
    for (const { p } of names) {
      if (league.fame && pickable.some((q) => read(q).name === read(p).name)) continue;
      if (legal(p)) pickable.push(p);
      if (pickable.length >= wide) break;
    }
    if (pickable.length) return pickable[Math.floor(rng() * pickable.length)];
  }

  const liked = (p: PlayerSpan) => (league.fame ? league.fame * FAME.pick * knownCard(p) : 0);
  // Who goes when: the board in the order the market takes it.
  const rank = new Map<string, number>();
  [...board].sort((a, b) => read(b).market + liked(b) - read(a).market - liked(a)).forEach((p) => {
    const n = read(p).name;
    if (!rank.has(n)) rank.set(n, rank.size);
  });
  const rankOf = (p: PlayerSpan) => rank.get(read(p).name)!;
  const pick = (l: PlayerSpan[], v: (r: Read) => number, n: number) => [...l].sort((a, b) => v(read(b)) + liked(b) - v(read(a)) - liked(a)).slice(0, n);
  const choices = new Map<Position, PlayerSpan[]>();
  for (const pos of new Set(need)) {
    const l = open.filter((p) => p.primaryPosition === pos);
    choices.set(pos, [...new Set([...pick(l, (r) => r.tal, 26), ...pick(l, (r) => r.tal - 1.5 * r.fga, 26), ...pick(l, (r) => r.tal - 4 * r.fga, 14)])]);
    if (choices.get(pos)!.length === 0) return null;
  }
  yield;

  /** What a plan can't have: caps over the room, players the market takes before the turn he is meant for. */
  const cantHave = (plan: PlayerSpan[]) => {
    const order = plan.map(rankOf).sort((a, b) => a - b);
    let v = Math.max(0, costOf(plan) - room);
    for (let i = 0; i < order.length; i++) v += Math.max(0, GONE * (turns[i] ?? 0) - order[i]) / 8;
    return v;
  };
  const memory = (plans.get(team.id) ?? []).filter((p) => board.includes(p));
  const used = new Set(have.map((p) => read(p).name));
  let current = need.map((pos) => {
    const kept = memory.findIndex((p) => p.primaryPosition === pos && !used.has(read(p).name));
    const p = kept >= 0 ? memory.splice(kept, 1)[0] : [...choices.get(pos)!].sort((a, b) => a.fga - b.fga).find((x) => !used.has(read(x).name)) ?? choices.get(pos)![0];
    used.add(read(p).name);
    return p;
  });
  const worth = (plan: PlayerSpan[], rate: (r: PlayerSpan[]) => number) => {
    const ten = [...have, ...plan];
    return rate(ten) + (turn.five ? 0.5 : 1) * leanOf(taste, ten) + (league.fame ? league.fame * FAME.team * fameOfTen(ten) : 0) - 5 * cantHave(plan);
  };
  // The first turns decide the most: they look the longest.
  const [quick, full] = turn.five ? [quickFiveRating, fullFiveRating] : [quickRating, fullRating];
  const steps = Math.round(league.steps * (turn.five ? 0.5 : 1) * (have.length === 0 ? 2 : have.length < 3 ? 1.4 : have.length < 7 ? 1 : 0.6));
  const FULL = fullPlans(steps);
  let value = worth(current, quick);
  const best: { plan: PlayerSpan[]; v: number; id: string }[] = [];
  const keep = (plan: PlayerSpan[], v: number) => {
    if (best.length === FULL && v <= best[best.length - 1].v) return;
    const id = plan.map((p) => p.id).sort().join();
    if (best.some((b) => b.id === id)) return;
    best.push({ plan, v, id });
    best.sort((a, b) => b.v - a.v);
    if (best.length > FULL) best.pop();
  };
  keep(current, value);
  for (let k = 0; k < steps; k++) {
    if (k % 20 === 19) yield;
    const heat = 2.2 * (1 - k / steps) + 0.05;
    const next = [...current];
    for (let m = rng() < 0.55 ? 1 : 2; m > 0; m--) {
      const i = Math.floor(rng() * next.length);
      const l = choices.get(need[i])!;
      next[i] = l[Math.floor(rng() * l.length)];
    }
    const names = new Set(next.map((p) => read(p).name));
    if (names.size < next.length || cantHave(next) > 6) continue;
    const v = worth(next, quick);
    if (v > value || rng() < Math.exp((v - value) / heat)) {
      current = next;
      value = v;
      keep(next, v);
    }
  }
  let plan = best[0].plan, top = -Infinity;
  for (const [i, b] of best.entries()) {
    if (i) yield;
    const v = worth(b.plan, full);
    if (v > top) { top = v; plan = b.plan; }
  }
  plans.set(team.id, plan);
  // First the man who would go first.
  const inOrder = [...plan].sort((a, b) => rankOf(a) - rankOf(b));
  if (turn.five) {
    for (const p of inOrder) if (p.fga <= room - reserve(p) && legal(p)) return p;
    for (const p of pick(open, (r) => r.tal, open.length)) if (p.fga <= room - reserve(p) && legal(p)) return p;
    for (const p of inOrder) if (p.fga <= room - least(p) && legal(p)) return p;
    for (const p of pick(open, (r) => r.tal, open.length)) if (p.fga <= room - least(p) && legal(p)) return p;
  }
  for (const p of inOrder) if (legal(p)) return p;
  return null;
}

export function leaguePick(turn: LeagueTurn): PlayerSpan | null {
  const search = leagueSearch(turn);
  for (;;) {
    const r = search.next();
    if (r.done) return r.value;
  }
}
