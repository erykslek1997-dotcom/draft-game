import type { PlayerSpan, Position } from '../data/schema';
import { FRANCHISES, franchiseName } from '../data/franchises';
import { GMS } from '../data/gms';
import { draftPool } from '../data/draftPool';
import { bestSpanByPlayer, DEAL_SIZE, dailyPool, dealFor, lineupShots, type Lineup } from './bestFive';
import { fullFiveRating, leanOf, nameValue, tasteOf, type Taste } from './leagueAi';
import { leagueAt } from './leagues';
import { LEGEND_FIVES } from './dailyMeta';
import { headToHeadMargin, legendLineup } from './liveGame';
import { machinePick } from './machineFive';
import { STARTER_SLOTS } from './positions';
import { primeOf } from './prime';
import { defenseRating, defenseRatingGrade, offenseRating, offenseRatingGrade, playmakingRating, ratingGrade, reboundingRating, shootingGrade } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';
import { teamsForSpan } from './spanTeams';

/**
 * The Run (2026-12-25, the user on Draw Five: "tryb z dużym potencjałem, ale teraz może szybko się nudzić"): draft a five,
 * beat a rival, change one thing, meet a better one. Ten rivals from High School to the Hall of Fame, one loss and it's over.
 *
 * Every rival got his five the way you got yours: the same dealer and one reward for each stop he has behind him. How well he
 * chooses grows with his league, and the first ones have fewer caps to spend than you (the screen says how many). Pure and seeded: a run can be saved and replayed.
 */
export const RUN_STOPS = 10;
export const RUN_CAPS = 3;
/** What a rival starts short of the cap your run began with; the last ones start over it. */
const SHORT = [16, 15, 12, 8, 4, 0, -4, -8, -11, -14];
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
}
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
const list = (five: Lineup) => STARTER_SLOTS.map((s) => five[s]).filter((p): p is PlayerSpan => Boolean(p));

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
      cap += RUN_CAPS;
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

/**
 * Who waits after `game` games: two rivals of the same league. The first plays you straight; the second has something going
 * for him, and beating him opens the top shelf. The Machine comes alone.
 */
export function* roadSteps(seed: string, game: number, stop: number, start: number, gone: string[]): Generator<void, RunRival[]> {
  const key = `${seed}:${game}`, teams = runTeams(seed);
  if (stop === RUN_STOPS) return [yield* rivalSteps(key, stop, start, gone, MACHINE)];
  const straight = yield* rivalSteps(`${key}:a`, stop, start, gone, teams[game * 2 - 1]);
  const rng = mulberry32(hashSeed(`${key}:twist`)), twists: Twist[] = ['road', 'cover', 'hidden', 'loaded', 'legends'];
  let twist = twists[Math.floor(rng() * twists.length)];
  if (twist === 'legends') {
    const found = legendsAt(key, straight.five, gone);
    if (found) {
      const { name, ...five } = found;
      return [straight, { stop, team: name!, five, cap: lineupShots(five), twist }];
    }
    twist = 'road';
  }
  return [straight, { ...(yield* rivalSteps(`${key}:b`, stop, start, gone, teams[game * 2], twist === 'loaded' ? LOADED : 0)), twist }];
}
const drain = <T,>(g: Generator<void, T>): T => {
  for (;;) {
    const x = g.next();
    if (x.done) return x.value;
  }
};
export const roadsAt = (...a: Parameters<typeof roadSteps>): RunRival[] => drain(roadSteps(...a));
/** The same, a slice at a time, so a phone keeps drawing while the next rivals draft. */
const waiting = new Map<string, Promise<RunRival[]>>();
export function draftRoads(...a: Parameters<typeof roadSteps>): Promise<RunRival[]> {
  const id = JSON.stringify(a);
  const had = waiting.get(id);
  if (had) return had;
  const g = roadSteps(...a);
  const work = new Promise<RunRival[]>((done, fail) => {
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
  waiting.clear();
  waiting.set(id, work);
  return work;
}
export const legendOf = (r: Pick<RunRival, 'team' | 'twist'>) => (r.twist === 'legends' ? LEGEND_FIVES.find((l) => l.id === r.team) : undefined);

/* ------------------------------ the shelf ------------------------------ */
export type Reward =
  | { kind: 'raid' | 'caps' | 'redraw' | 'year' | 'bargain' | 'raid2' | 'caps7' | 'life' | 'stars' | 'open' }
  | { kind: 'draw'; slot: Position }
  | { kind: 'decade'; decade: number }
  | { kind: 'club'; club: string };
export const BIG_CAPS = 7;
export const BARGAIN = 8;
/** Clubs with enough good players to fill a hand (team code: the city a card says). */
export const CLUBS: Record<string, string> = {
  ATL: 'Atlanta', BOS: 'Boston', CHI: 'Chicago', CLE: 'Cleveland', DAL: 'Dallas', DEN: 'Denver', DET: 'Detroit', GSW: 'Golden State', HOU: 'Houston', IND: 'Indiana',
  LAL: 'Los Angeles', MIA: 'Miami', MIL: 'Milwaukee', MIN: 'Minnesota', NYK: 'New York', ORL: 'Orlando', PHI: 'Philadelphia', PHX: 'Phoenix', POR: 'Portland', SAC: 'Sacramento',
  SAS: 'San Antonio', TOR: 'Toronto', UTA: 'Utah', WAS: 'Washington',
};
/** Three rewards to choose from. Behind a hard rival two of them come from the top shelf. */
export function shelfAt(seed: string, game: number, hard: boolean, lives: number): Reward[] {
  const rng = mulberry32(hashSeed(`${seed}:shelf:${game}`));
  const any = <T,>(l: readonly T[]): T => l[Math.floor(rng() * l.length)];
  const mix = <T,>(l: T[]) => l.map((x) => ({ x, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.x);
  const draw: Reward = { kind: 'draw', slot: any(STARTER_SLOTS) };
  const themed: Reward[] = mix([{ kind: 'decade', decade: any([1970, 1980, 1990, 2000, 2010]) }, { kind: 'club', club: any(Object.keys(CLUBS)) }, { kind: 'bargain' }, { kind: 'year' }]);
  const perk: Reward = rng() < 0.65 ? { kind: 'caps' } : { kind: 'redraw' };
  if (hard) return [...mix<Reward>([{ kind: 'raid2' }, { kind: 'caps7' }, { kind: 'stars' }, { kind: 'open' }, ...(lives ? [] : [{ kind: 'life' } as Reward])]).slice(0, 2), mix([...themed.slice(0, 1), { kind: 'raid' } as Reward])[0]];
  // One way to change a man, one hand with a theme, one more of anything.
  const first = mix<Reward>([{ kind: 'raid' }, draw]);
  return [first[0], themed[0], mix([first[1], themed[1], perk, perk])[0]];
}
export const dealt = (r: Reward): boolean => !['caps', 'caps7', 'redraw', 'life', 'raid', 'raid2'].includes(r.kind);

const talented = (() => {
  let memo: PlayerSpan[] | null = null;
  return () => (memo ??= [...bestSpanByPlayer().values()].filter((p) => primeOf(p) >= 74));
})();
/** Four cards of a kind, any position, each with a place in your five; `fit` of them within your cap when the kind has them. */
function kindHand(key: string, ok: (p: PlayerSpan) => boolean, five: Lineup, cap: number, gone: string[], fit = 2): PlayerSpan[] {
  const rng = mulberry32(hashSeed(key)), names = new Set([...gone, ...namesOf(five)]);
  const all = talented().filter((p) => !names.has(p.playerName) && ok(p)).map((p) => ({ p, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.p);
  const fits = all.filter((p) => p.fga <= roomAt(five, p.primaryPosition, cap) + 1e-9).slice(0, fit);
  const out = [...fits];
  // The rest from other positions first, so the hand asks "whom do I change", not only "for whom".
  for (const spread of [true, false]) for (const p of all) if (out.length < DEAL_SIZE && !out.includes(p) && (!spread || !out.some((q) => q.primaryPosition === p.primaryPosition))) out.push(p);
  return out.sort((a, b) => STARTER_SLOTS.indexOf(a.primaryPosition) - STARTER_SLOTS.indexOf(b.primaryPosition));
}
/** His other seasons at the place he plays for you, spread over his career. */
export function yearsOf(p: PlayerSpan, slot: Position): PlayerSpan[] {
  const all = draftPool.filter((q) => q.playerName === p.playerName && q.id !== p.id && (q.primaryPosition === slot || q.secondaryPositions.includes(slot))).sort((a, b) => a.spanLabel.localeCompare(b.spanLabel));
  if (all.length <= DEAL_SIZE) return all;
  return Array.from({ length: DEAL_SIZE }, (_, i) => all[Math.round((i * (all.length - 1)) / (DEAL_SIZE - 1))]);
}
/** The hand behind a reward, each card with the place it takes. `n`: which draw this is; `slot`: the position or the man you chose first. */
export function rewardHand(r: Reward, key: string, n: number, five: Lineup, cap: number, gone: string[], slot?: Position): [Position, PlayerSpan][] {
  const k = `${key}:${r.kind}:${n}`, own = (l: PlayerSpan[]): [Position, PlayerSpan][] => l.map((p) => [p.primaryPosition, p]);
  const at = (s: Position, size?: number): [Position, PlayerSpan][] => runHand(k, s, five, cap, gone, size).map((p) => [s, p]);
  switch (r.kind) {
    case 'draw': return at(r.slot);
    case 'open': return slot ? at(slot, 6) : [];
    case 'year': return slot ? yearsOf(five[slot]!, slot).map((p) => [slot, p]) : [];
    case 'decade': return own(kindHand(k, (p) => Math.floor((Number(p.spanLabel.slice(0, 4)) + 1) / 10) * 10 === r.decade, five, cap, gone));
    case 'club': return own(kindHand(k, (p) => teamsForSpan(p)[0]?.code === r.club, five, cap, gone));
    case 'bargain': return own(kindHand(k, (p) => p.fga <= BARGAIN && primeOf(p) >= 77, five, cap, gone, 3));
    case 'stars': return own(kindHand(k, (p) => primeOf(p) >= 90, five, cap, gone, 1));
    default: return [];
  }
}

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
/**
 * Three plans for a game: run it through your best scorer, put your best defender on his man, or win one thing as a team.
 * Each is worth what its match-up is worth, from -2 to +4 points; the letters on the cards say which.
 */
export function plansFor(yours: Lineup, theirs: Lineup, key: string): Plan[] {
  const best = (f: (p: PlayerSpan) => number) => STARTER_SLOTS.reduce((a, b) => (f(yours[b]!) > f(yours[a]!) ? b : a));
  const worth = (d: number) => Math.round(Math.max(-2, Math.min(4, d / 11)) * 10) / 10;
  const scorer = best(offenseRating), stopper = best(defenseRating);
  const mean = (five: Lineup, f: (p: PlayerSpan) => number) => list(five).reduce((v, p) => v + f(p), 0) / 5;
  const team = (kind: Plan['kind'], f: (p: PlayerSpan) => number): Plan => {
    const a = mean(yours, f), b = mean(theirs, f);
    return { kind, grades: [ratingGrade(a), ratingGrade(b)], points: worth((a - b) * 1.7) };
  };
  const third = [team('glass', reboundingRating), team('threes', shotOf), team('pass', playmakingRating)][Math.floor(mulberry32(hashSeed(`${key}:plan`))() * 3)];
  const a = yours[scorer]!, b = theirs[scorer]!, c = yours[stopper]!, d = theirs[stopper]!;
  return [
    { kind: 'attack', you: a, him: b, grades: [offenseRatingGrade(a), defenseRatingGrade(b)], points: worth(offenseRating(a) - defenseRating(b)) },
    { kind: 'lock', you: c, him: d, grades: [defenseRatingGrade(c), offenseRatingGrade(d)], points: worth(defenseRating(c) - offenseRating(d)) },
    third,
  ];
}
/** From this stop on he comes with a plan of his own, by the same rules: the best of his three. */
export const HE_PLANS = 5;
export const hisPlan = (yours: Lineup, rival: RunRival, key: string): Plan | null =>
  rival.stop < HE_PLANS ? null : plansFor(rival.five, yours, `${key}:his`).reduce((a, b) => (b.points > a.points ? b : a));
/** The margin the game is played at: the two fives, both plans, the crowd. */
export const runMargin = (yours: Lineup, rival: RunRival, plan: Plan, his: Plan | null): number =>
  headToHeadMargin(yours, rival.five) + plan.points - (his?.points ?? 0) - (rival.twist === 'road' ? ROAD : 0);
/** Won the run's way: a rival who must be beaten by six is not beaten by five. */
export const beaten = (rival: Pick<RunRival, 'twist'>, you: number, them: number): boolean => you - them >= (rival.twist === 'cover' ? COVER : 1);

export const roomAt = (five: Lineup, slot: Position, cap: number): number => cap - lineupShots(without(five, slot));
