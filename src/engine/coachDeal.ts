import { draftPool } from '../data/draftPool';
import { GMS } from '../data/gms';
import { surnameOf } from '../data/nicknames';
import type { PlayerSpan, Position } from '../data/schema';
import type { Lineup } from './bestFive';
import { menOf, type Club, type Night } from './coaches';
import { headToHeadMargin } from './liveGame';
import { STARTER_SLOTS } from './positions';
import { primeOf } from './prime';
import { hashSeed, mulberry32 } from './rng';

/** Two teams of eight that are worth the same (within a point and a half), so that the coaching decides. For the preview of the match you coach. */
const EVEN = 1.5;
/** PRIME from and to: one star, two behind him, two who fit in. */
const STARTERS: [number, number][] = [[89, 95], [84, 89], [83, 88], [79, 84], [78, 83]];
const BENCH: { at: Position[]; from: number; to: number }[] = [{ at: ['PG', 'SG'], from: 76, to: 80 }, { at: ['SF', 'PF'], from: 76, to: 80 }, { at: ['PF', 'C'], from: 76, to: 80 }];
export const HABIT = { easy: 0.6, hard: 0.35 };

export function dealNight(seed: string, habit: number): Night {
  const rng = mulberry32(hashSeed(`${seed}:deal`)), pick = <T,>(l: readonly T[]): T => l[Math.floor(rng() * l.length)];
  const mixed = <T,>(l: readonly T[]): T[] => {
    const a = [...l];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const codes = mixed(Object.keys(GMS));
  for (let tries = 0; ; tries++) {
    const gone = new Set<string>();
    // nobody shares a name with another one: the coaches call them by it
    // a player first, then his years: a long career is no likelier than a short one
    const one = (at: Position[], from: number, to: number): PlayerSpan => {
      const l = draftPool.filter((p) => at.includes(p.primaryPosition) && !gone.has(surnameOf(p.playerName)) && primeOf(p) >= from && primeOf(p) <= to), name = pick([...new Set(l.map((p) => p.playerName))]);
      gone.add(surnameOf(name));
      return pick(l.filter((p) => p.playerName === name));
    };
    const club = (code: string): Club => {
      const tier = mixed(STARTERS), five = Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, one([s], ...tier[i])])) as Lineup;
      return { code, five, men: [...menOf(five), ...BENCH.map((b) => one(b.at, b.from, b.to))] };
    };
    const clubs: [Club, Club] = [club('YOU'), club(codes[0])];
    if (Math.abs(headToHeadMargin(clubs[0].five, clubs[1].five)) <= EVEN || tries > 60) return { seed, clubs, habit };
  }
}
