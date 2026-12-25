import type { PlayerSpan, Position } from '../data/schema';
import { FRANCHISES, franchiseName } from '../data/franchises';
import { GMS } from '../data/gms';
import { DEAL_SIZE, dailyPool, dealFor, lineupShots, type Lineup } from './bestFive';
import { fullFiveRating, leanOf, nameValue, tasteOf, type Taste } from './leagueAi';
import { leagueAt } from './leagues';
import { machinePick } from './machineFive';
import { STARTER_SLOTS } from './positions';
import { hashSeed, mulberry32 } from './rng';

/**
 * The Run (2026-12-25, the user on Draw Five: "tryb z dużym potencjałem, ale teraz może szybko się nudzić"): draft a five,
 * beat a rival, change one thing, meet a better one. Ten rivals from High School to the Hall of Fame, one loss and it's over.
 *
 * Every rival got his five the way you got yours: the same dealer and one reward for each stop he has behind him. How well he
 * chooses grows with his league, and the first ones have fewer caps to spend than you (the screen says how many). Pure and seeded: a run can be saved and replayed.
 */
export const RUN_STOPS = 10;
export const RUN_CAPS = 3;
/** What the first rivals start short of your cap. */
const SHORT = [14, 14, 12, 9, 6, 3];
export const rivalCap = (stop: number, start: number): number => start - (SHORT[stop - 1] ?? 0);
export const MACHINE = 'The Machine';

export interface RunRival {
  /** 1-10: also the league he drafts at. */
  stop: number;
  team: string;
  five: Lineup;
  cap: number;
}
/** After a win: take one of the five you beat, draw four new cards at a position, or a perk for later. */
export interface RunOffer {
  draw: Position;
  perk: 'caps' | 'redraw';
}

const without = (five: Lineup, slot: Position): Lineup => {
  const rest = { ...five };
  delete rest[slot];
  return rest;
};
export const namesOf = (five: Lineup): string[] => list(five).map((p) => p.playerName);
const list = (five: Lineup) => STARTER_SLOTS.map((s) => five[s]).filter((p): p is PlayerSpan => Boolean(p));

/** Whom you meet: nine GMs, no two with the same first love, then the Machine. */
export function runTeams(seed: string): string[] {
  const rng = mulberry32(hashSeed(`${seed}:teams`));
  const order = [...FRANCHISES].map((f) => ({ f, k: rng() })).sort((a, b) => a.k - b.k).map((x) => x.f);
  const loves = new Set<string>(), out: string[] = [];
  for (const f of order) {
    const love = GMS[f.code].leans[0][0];
    if (loves.has(love) || out.length === RUN_STOPS - 1) continue;
    loves.add(love);
    out.push(franchiseName(f));
  }
  return [...out, MACHINE];
}

/** Four cards at `slot` for a five that already stands: at least two of them fit under the cap whenever the deck has them. */
export function runHand(key: string, slot: Position, five: Lineup, cap: number, gone: string[] = []): PlayerSpan[] {
  const names = new Set([...gone, ...list(five).map((p) => p.playerName)]);
  const room = roomAt(five, slot, cap) + 1e-9;
  const fits: PlayerSpan[] = [], rest: PlayerSpan[] = [];
  for (let k = 0; k < 6 && (fits.length < 2 || fits.length + rest.length < DEAL_SIZE); k++) {
    const rng = mulberry32(hashSeed(`${key}:${k}`));
    for (const p of dailyPool(`${key}~${k}`).bySlot[slot].map((p) => ({ p, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.p)) {
      if (names.has(p.playerName)) continue;
      names.add(p.playerName);
      (p.fga <= room ? fits : rest).push(p);
    }
  }
  const sure = fits.slice(0, 2), rng = mulberry32(hashSeed(`${key}:rest`));
  const others = [...fits.slice(2), ...rest].map((p) => ({ p, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.p);
  return [...sure, ...others].slice(0, DEAL_SIZE).sort((a, b) => a.playerName.localeCompare(b.playerName));
}

/** `start`: the cap your own run began with; `gone`: names he can't have (yours, and the five you just beat). */
export function rivalAt(seed: string, stop: number, start: number, gone: string[]): RunRival {
  let cap = rivalCap(stop, start);
  const team = runTeams(seed)[stop - 1], taste: Taste = tasteOf({ name: team });
  const mine = gone;
  const rng = mulberry32(hashSeed(`${seed}:rival:${stop}`));
  const pool = dailyPool(`${seed}:rival:${stop}`);
  let five: Lineup = {};
  STARTER_SLOTS.forEach((slot, i) => {
    const dealt = dealFor(pool, slot, five, cap), hand = dealt.filter((p) => !mine.includes(p.playerName));
    five[slot] = machinePick({ pool, cap, slot, hand: hand.length ? hand : dealt, five, open: STARTER_SLOTS.slice(i + 1), league: stop, taste });
  });
  // His rewards on the way here, chosen the way you choose yours: a man of a five he beat, four new cards, or caps.
  for (let k = 1; k < stop; k++) {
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

/** What you may choose from after beating stop `stop`. */
export function offerAt(seed: string, stop: number): RunOffer {
  const rng = mulberry32(hashSeed(`${seed}:offer:${stop}`));
  return { draw: STARTER_SLOTS[Math.floor(rng() * 5)], perk: rng() < 0.6 ? 'caps' : 'redraw' };
}

/** The caps a swap at `slot` may cost. */
export const roomAt = (five: Lineup, slot: Position, cap: number): number => cap - lineupShots(without(five, slot));
