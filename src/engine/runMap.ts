import { hashSeed, mulberry32 } from './rng';
import { rivalAt, runTeams, type RunRival, type Rule, type Twist } from './run';

/**
 * The Run's road: three rounds of five steps, the last one a boss. You see the whole round and walk it one step at a time;
 * from a place you reach only the places next to it, so where you go now decides what you can reach later.
 */
export const ROUNDS = 3;
export const STEPS = 5;
export type PlaceKind = 'game' | 'hard' | 'market' | 'camp' | 'event' | 'boss';
export interface Place {
  round: number;
  step: number;
  lane: number;
  kind: PlaceKind;
  /** Who waits there (a game, a hard game, a boss). */
  team?: string;
  twist?: Twist;
  rule?: Rule;
  /** 1-10, how good he is: also the league he drafts at. */
  stop: number;
}
export const isGame = (p: Place): boolean => p.kind === 'game' || p.kind === 'hard' || p.kind === 'boss';
/** How strong the rivals of a step are, round by round. */
const STOPS = [[1, 2, 2, 3, 4], [4, 5, 6, 6, 7], [7, 8, 8, 9, 10]];

export function mapAt(seed: string, round: number): Place[] {
  const rng = mulberry32(hashSeed(`${seed}:map:${round}`)), teams = runTeams(seed);
  const any = <T,>(l: readonly T[]): T => l[Math.floor(rng() * l.length)];
  const mix = <T,>(l: T[]) => l.map((x) => ({ x, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.x);
  let t = (round - 1) * 9;
  const out: Place[] = [];
  const put = (step: number, lane: number, kind: PlaceKind, more: Partial<Place> = {}) => out.push({ round, step, lane, kind, stop: STOPS[round - 1][step], ...more });
  const twists = mix<Twist>(['road', 'cover', 'hidden', 'loaded', ...(round > 1 ? ['legends' as const] : [])]);
  const game = (step: number, lane: number, kind: PlaceKind) => put(step, lane, kind, { team: teams[t++], twist: kind === 'hard' ? twists[lane % twists.length] : undefined });
  // A first game to win, a stop, a game, a stop, the boss. The first round opens straight: nobody loses a run to a coin flip.
  if (round === 1) game(0, 1, 'game');
  else mix<PlaceKind>(['game', 'hard']).forEach((k, i) => game(0, i * 2, k));
  mix<PlaceKind>(['market', 'event', any<PlaceKind>(['event', 'camp', 'game'])]).forEach((k, l) => (k === 'game' ? game(1, l, k) : put(1, l, k)));
  mix<PlaceKind>(['game', 'hard', any<PlaceKind>(['game', 'hard'])]).forEach((k, l) => game(2, l, k));
  mix<PlaceKind>(['camp', 'market', any<PlaceKind>(['event', 'camp'])]).forEach((k, l) => put(3, l, k));
  const rules: Rule[] = round === 1 ? ['nothree', 'read', 'salary'] : round === 2 ? ['double', 'legs', 'nothree', 'salary'] : ['double', 'legs', 'read'];
  // The rule of an earlier boss does not come back.
  const seen = round > 1 ? mapAt(seed, round - 1).concat(round > 2 ? mapAt(seed, 1) : []).flatMap((p) => p.rule ?? []) : [];
  put(4, 1, 'boss', { team: round === ROUNDS ? 'The Machine' : teams[t++], rule: any(rules.filter((r) => !seen.includes(r))), twist: round === 2 ? 'legends' : round === ROUNDS ? 'road' : undefined });
  return out;
}
/** Where you can go from `lane` of `step` (step -1: the round's start). */
export const reachable = (map: Place[], step: number, lane: number): Place[] =>
  map.filter((p) => p.step === step + 1 && (step < 0 || p.kind === 'boss' || Math.abs(p.lane - lane) <= 1));
/** Every road from one place to the next, for the drawing. */
export const roadsOf = (map: Place[]): [Place, Place][] => map.flatMap((p) => reachable(map, p.step, p.lane).map((q): [Place, Place] => [p, q]));

export const rivalOf = (seed: string, p: Place, start: number, gone: string[]): Generator<void, RunRival> =>
  rivalAt(`${seed}:${p.round}:${p.step}:${p.lane}`, p.stop, start, gone, p.team!, p.twist, p.rule);
