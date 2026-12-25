import type { PlayerSpan, Position } from '../data/schema';
import { FRANCHISES, franchiseName } from '../data/franchises';
import { GMS } from '../data/gms';
import { DEAL_SIZE, dailyPool, dealFor, lineupShots, type Lineup } from './bestFive';
import { fullFiveRating, leanOf, nameValue, tasteOf, type Taste } from './leagueAi';
import { leagueAt } from './leagues';
import { LEGEND_FIVES } from './dailyMeta';
import { legendLineup } from './liveGame';
import { machinePick } from './machineFive';
import { positionFitMultiplier, STARTER_SLOTS } from './positions';
import { defenseRating, defenseRatingGrade, offenseRating, offenseRatingGrade, playmakingRating, ratingGrade, reboundingRating, shootingGrade } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';

/**
 * The Run (2026-12-25, the user on Draw Five: "tryb z dużym potencjałem, ale teraz może szybko się nudzić"; a mode of its own
 * since "ja bym nie zastępował tym Draw Five"): eight men, three rounds, a boss at the end of each, one loss and it's over.
 * This file: the rivals and the game plans. `runMap.ts` the road, `runStaff.ts` the coaches, `runState.ts` the run itself.
 *
 * Every rival got his five the way Draw Five deals one: the same dealer and one reward for each stop he has behind him. How
 * well he chooses grows with his league, and the first ones have fewer caps to spend. Pure and seeded: a run can be saved and replayed.
 */
export const RUN_STOPS = 10;
const RIVAL_CAPS = 3;
/** What a rival starts short of the cap your run began with; the last ones start over it. */
const SHORT = [16, 15, 12, 8, 5, 1, -7, -14, -19, -25];
export const rivalCap = (stop: number, start: number): number => start - (SHORT[stop - 1] ?? 0);
export const MACHINE = 'The Machine';

/** What makes the hard road hard. */
export type Twist = 'road' | 'cover' | 'hidden' | 'loaded' | 'legends';
export interface RunRival {
  /** 1-10: also the league he drafts at. */
  stop: number;
  team: string;
  five: Lineup;
  cap: number;
  /** The hard road: beat him and the reward comes from the top shelf. */
  twist?: Twist;
  /** A boss and the rule of his house (`runMap.ts`). */
  rule?: Rule;
}
/** What a boss changes for the night. */
export type Rule = 'nothree' | 'read' | 'double' | 'legs' | 'salary';
/** Points the crowd is worth to him on the road, points you must win by, and caps he has over you. */
export const ROAD = 4;
export const COVER = 6;
export const LOADED = 10;

const without = (five: Lineup, slot: Position): Lineup => {
  const rest = { ...five };
  delete rest[slot];
  return rest;
};
export const namesOf = (five: Lineup): string[] => list(five).map((p) => p.playerName);
export const list = (five: Lineup) => STARTER_SLOTS.map((s) => five[s]).filter((p): p is PlayerSpan => Boolean(p));

/** The GMs of a run in the order they turn up, no two neighbours with the same first love. */
export function runTeams(seed: string): string[] {
  const rng = mulberry32(hashSeed(`${seed}:teams`));
  const left = [...FRANCHISES].map((f) => ({ f, k: rng() })).sort((a, b) => a.k - b.k).map((x) => x.f), out: string[] = [];
  let love = '';
  while (left.length) {
    const f = left.splice(Math.max(0, left.findIndex((x) => GMS[x.code].leans[0][0] !== love)), 1)[0];
    love = GMS[f.code].leans[0][0];
    out.push(franchiseName(f));
  }
  return out;
}

/** Four cards at `slot` for a five that already stands: at least two of them fit under the cap whenever the deck has them. */
export function runHand(key: string, slot: Position, five: Lineup, cap: number, gone: string[] = [], size = DEAL_SIZE): PlayerSpan[] {
  const names = new Set([...gone, ...list(five).map((p) => p.playerName)]);
  const room = roomAt(five, slot, cap) + 1e-9;
  const fits: PlayerSpan[] = [], rest: PlayerSpan[] = [];
  for (let k = 0; k < 6 && (fits.length < 2 || fits.length + rest.length < size); k++) {
    const rng = mulberry32(hashSeed(`${key}:${k}`));
    for (const p of dailyPool(`${key}~${k}`).bySlot[slot].map((p) => ({ p, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.p)) {
      if (names.has(p.playerName)) continue;
      names.add(p.playerName);
      (p.fga <= room ? fits : rest).push(p);
    }
  }
  const sure = fits.slice(0, 2), rng = mulberry32(hashSeed(`${key}:rest`));
  const others = [...fits.slice(2), ...rest].map((p) => ({ p, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.p);
  return [...sure, ...others].slice(0, size).sort((a, b) => a.playerName.localeCompare(b.playerName));
}

/** `start`: the cap your own run began with; `gone`: names he can't have (yours, and the five you just beat). */
function* rivalSteps(seed: string, stop: number, start: number, gone: string[], team: string, extra = 0): Generator<void, RunRival> {
  let cap = rivalCap(stop, start) + extra;
  const taste: Taste = tasteOf({ name: team });
  const mine = gone;
  const rng = mulberry32(hashSeed(`${seed}:rival:${stop}`));
  const pool = dailyPool(`${seed}:rival:${stop}`);
  let five: Lineup = {};
  for (const [i, slot] of STARTER_SLOTS.entries()) {
    yield;
    const dealt = dealFor(pool, slot, five, cap), hand = dealt.filter((p) => !mine.includes(p.playerName));
    five[slot] = machinePick({ pool, cap, slot, hand: hand.length ? hand : dealt, five, open: STARTER_SLOTS.slice(i + 1), league: stop, taste });
  }
  // His rewards on the way here, chosen the way you choose yours: a man of a five he beat, four new cards, or caps.
  for (let k = 1; k < stop; k++) {
    yield;
    if (k % 4 === 0) {
      cap += RIVAL_CAPS;
      continue;
    }
    const slot = STARTER_SLOTS[Math.floor(rng() * 5)], beaten = dailyPool(`${seed}:rival:${stop}:beaten:${k}`);
    const cards: [Position, PlayerSpan][] = [
      ...runHand(`${seed}:rival:${stop}:${k}`, slot, five, cap, mine).map((p): [Position, PlayerSpan] => [slot, p]),
      ...STARTER_SLOTS.map((s): [Position, PlayerSpan] => [s, beaten.bySlot[s][Math.floor(rng() * beaten.bySlot[s].length)]]),
    ];
    const names = [...mine, ...list(five).map((p) => p.playerName)];
    const swaps = cards.filter(([s, p]) => !names.includes(p.playerName) && p.fga <= roomAt(five, s, cap) + 1e-9).map(([s, p]) => ({ ...five, [s]: p }));
    const name = rng() < leagueAt(stop).byName;
    const worth = (l: Lineup) => (name ? list(l).reduce((v, p) => v + nameValue(taste, p), 0) : fullFiveRating(list(l)) + leanOf(taste, list(l)));
    five = swaps.reduce((a, b) => (worth(b) > worth(a) ? b : a), five);
  }
  return { stop, team, five, cap };
}

/** The all-time five nearest to this stop's strength, if one is near enough and shares nobody with you. */
function legendsAt(seed: string, like: Lineup, gone: string[]): RunRival['five'] & { name?: string } | null {
  const want = fullFiveRating(list(like)), rng = mulberry32(hashSeed(`${seed}:legends`));
  const near = LEGEND_FIVES.flatMap((l) => {
    const five = legendLineup(l);
    return five && !namesOf(five).some((n) => gone.includes(n)) && Math.abs(fullFiveRating(list(five)) - want) <= 5 ? [{ l, five }] : [];
  });
  if (!near.length) return null;
  const { l, five } = near[Math.floor(rng() * near.length)];
  return { ...five, name: l.id };
}

/** One rival for one place on the road. `twist: 'legends'` falls back to his own floor when no all-time five is near his strength. */
export function* rivalAt(key: string, stop: number, start: number, gone: string[], team: string, twist?: Twist, rule?: Rule): Generator<void, RunRival> {
  const r = yield* rivalSteps(key, stop, start, gone, team, twist === 'loaded' ? LOADED : 0);
  if (twist !== 'legends') return { ...r, twist, rule };
  const found = legendsAt(key, r.five, gone);
  if (!found) return { ...r, twist: rule ? undefined : 'road', rule };
  const { name, ...five } = found;
  return { stop, team: name!, five, cap: lineupShots(five), twist, rule };
}
export const drain = <T,>(g: Generator<void, T>): T => {
  for (;;) {
    const x = g.next();
    if (x.done) return x.value;
  }
};
/** The same, a slice at a time, so a phone keeps drawing while the next rivals draft. */
export function draftSoon(g: Generator<void, RunRival>): Promise<RunRival> {
  return new Promise((done, fail) => {
    const go = () => {
      try {
        const x = g.next();
        if (x.done) done(x.value);
        else setTimeout(go, 8);
      } catch (e) {
        fail(e);
      }
    };
    setTimeout(go, 8);
  });
}
export const legendOf = (r: Pick<RunRival, 'team' | 'twist'>) => (r.twist === 'legends' ? LEGEND_FIVES.find((l) => l.id === r.team) : undefined);

/* ------------------------------ the game plan ------------------------------ */
export interface Plan {
  kind: 'attack' | 'lock' | 'glass' | 'threes' | 'pass';
  /** Your man and his, for the two plans about one match-up. */
  you?: PlayerSpan;
  him?: PlayerSpan;
  /** The two letters it stands on. */
  grades: [string, string];
  /** What it is worth in the margin. */
  points: number;
}
const LETTER_POINTS: Record<string, number> = { S: 99, 'A+': 97, A: 93, 'A-': 89, 'B+': 85, B: 80, 'B-': 75, 'C+': 69, C: 62, 'C-': 54, 'D+': 47, D: 41, 'D-': 35, F: 22 };
const shotOf = (p: PlayerSpan) => LETTER_POINTS[shootingGrade(p)] ?? 50;
/** A great scorer is never graded down to nothing by a great defender: what stopping him is worth on top of the letters. */
const LOCK_EDGE = 12;
/**
 * Three plans for a game: run it through your best scorer, put your best defender on his man, or win one thing as a team.
 * Each is worth what its match-up is worth, from -2 to +4 points; the letters on the cards say which.
 */
export function plansFor(yours: Lineup, theirs: Lineup, key: string): Plan[] {
  const best = (f: (p: PlayerSpan) => number) => STARTER_SLOTS.reduce((a, b) => (f(yours[b]!) > f(yours[a]!) ? b : a));
  const worth = (d: number) => Math.round(Math.max(-2, Math.min(4, d / 11)) * 10) / 10;
  const scorer = best(offenseRating), stopper = best(defenseRating);
  // The man worth stopping: the best scorer your stopper can stay with, not whoever stands at his position.
  const danger = STARTER_SLOTS.filter((s) => positionFitMultiplier(yours[stopper]!, s) >= 0.7).reduce((a, b) => (offenseRating(theirs[b]!) > offenseRating(theirs[a]!) ? b : a), stopper);
  const mean = (five: Lineup, f: (p: PlayerSpan) => number) => list(five).reduce((v, p) => v + f(p), 0) / 5;
  const team = (kind: Plan['kind'], f: (p: PlayerSpan) => number): Plan => {
    const a = mean(yours, f), b = mean(theirs, f);
    return { kind, grades: [ratingGrade(a), ratingGrade(b)], points: worth((a - b) * 1.7) };
  };
  const third = [team('glass', reboundingRating), team('threes', shotOf), team('pass', playmakingRating)][Math.floor(mulberry32(hashSeed(`${key}:plan`))() * 3)];
  const a = yours[scorer]!, b = theirs[scorer]!, c = yours[stopper]!, d = theirs[danger]!;
  return [
    { kind: 'attack', you: a, him: b, grades: [offenseRatingGrade(a), defenseRatingGrade(b)], points: worth(offenseRating(a) - defenseRating(b)) },
    { kind: 'lock', you: c, him: d, grades: [defenseRatingGrade(c), offenseRatingGrade(d)], points: worth(defenseRating(c) - offenseRating(d) + LOCK_EDGE) },
    third,
  ];
}
/** From this stop on he comes with a plan of his own, by the same rules: the best of his three. */
export const HE_PLANS = 4;
export const hisPlan = (yours: Lineup, rival: RunRival, key: string): Plan | null =>
  rival.stop < HE_PLANS ? null : plansFor(rival.five, yours, `${key}:his`).reduce((a, b) => (b.points > a.points ? b : a));
/** Won the run's way: a rival who must be beaten by six is not beaten by five. */
export const beaten = (rival: Pick<RunRival, 'twist'>, you: number, them: number): boolean => you - them >= (rival.twist === 'cover' ? COVER : 1);

export const roomAt = (five: Lineup, slot: Position, cap: number): number => cap - lineupShots(without(five, slot));
