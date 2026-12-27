import { draftPool } from '../data/draftPool';
import { GMS, type Lean } from '../data/gms';
import { surnameOf } from '../data/nicknames';
import type { PlayerSpan, Position } from '../data/schema';
import type { Lineup } from './bestFive';
import { gameThree, headToHeadMargin, paceOf, SHOOTER_RATE } from './liveGame';
import { menOf, whereFrom, type Kind, type Match, type Team } from './planGame';
import { STARTER_SLOTS } from './positions';
import { primeOf } from './prime';
import { hashSeed, mulberry32 } from './rng';

/**
 * Two teams of eight that are worth the same (within a point and a half), so that the plan decides. Each one is built for something:
 * shooters all over, two big men, legs, or one star. For the preview of the match with a plan.
 */
const EVEN = 1.5;
type Tier = [number, number];
/** PRIME from and to of the five. The bigs' best two are the big men; the star is far above the rest. */
const TIERS: Record<Kind, { tiers: Tier[]; at?: Position[] }> = {
  shooters: { tiers: [[89, 95], [84, 89], [83, 88], [80, 84], [79, 83]] },
  runners: { tiers: [[89, 95], [84, 89], [83, 88], [80, 84], [79, 83]] },
  bigs: { tiers: [[88, 95], [85, 91], [82, 87], [80, 84], [79, 83]], at: ['C', 'PF'] },
  star: { tiers: [[95, 100], [82, 86], [81, 85], [79, 83], [78, 82]] },
};
const BENCH: { at: Position[]; tier: Tier }[] = [{ at: ['PG', 'SG'], tier: [76, 80] }, { at: ['SF', 'PF'], tier: [76, 80] }, { at: ['PF', 'C'], tier: [76, 80] }];
/** How well he fits what the team is built for. */
const FITS: Record<Kind, (p: PlayerSpan) => number> = {
  shooters: (p) => gameThree(p).pct * Math.min(1, gameThree(p).rate / SHOOTER_RATE),
  runners: paceOf,
  bigs: (p) => (p.primaryPosition === 'C' || p.primaryPosition === 'PF' ? whereFrom(p).rim : 0),
  star: () => 0,
};
const KINDS: Kind[] = ['shooters', 'bigs', 'runners', 'star'];
/** Who coaches such a team, by what he drafts for. */
const COACHES: Record<Kind, Lean[]> = { shooters: ['shooting', 'modern', 'passing'], bigs: ['paint', 'old'], runners: ['depth', 'scoring', 'twoWay'], star: ['stars', 'scoring'] };
export const SKILL = 0.6;

export function dealMatch(seed: string, skill = SKILL): Match {
  const rng = mulberry32(hashSeed(`${seed}:plan`)), pick = <T,>(l: readonly T[]): T => l[Math.floor(rng() * l.length)];
  const mixed = <T,>(l: readonly T[]): T[] => l.map((x) => [rng(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const kinds: [Kind, Kind] = [pick(KINDS), pick(KINDS)], code = pick(Object.keys(GMS).filter((c) => COACHES[kinds[1]].includes(GMS[c].leans[0][0])));
  for (let tries = 0; ; tries++) {
    const gone = new Set<string>();
    // nobody shares a name with another one; a player first, then his years: a long career is no likelier than a short one
    const one = (at: Position[], [from, to]: Tier, kind?: Kind): PlayerSpan => {
      const able = (more: number) => draftPool.filter((p) => at.includes(p.primaryPosition) && !gone.has(surnameOf(p.playerName)) && primeOf(p) >= from - more && primeOf(p) <= to + more);
      let l = able(0);
      for (let more = 1; new Set(l.map((p) => p.playerName)).size < 3; more++) l = able(more);
      if (kind) {
        const v = l.map(FITS[kind]).sort((a, b) => b - a), bar = v[Math.floor(v.length * 0.35)];
        l = l.filter((p) => FITS[kind](p) >= bar);
      }
      const name = pick([...new Set(l.map((p) => p.playerName))]);
      gone.add(surnameOf(name));
      return pick(l.filter((p) => p.playerName === name));
    };
    const team = (code: string, kind: Kind): Team => {
      const { tiers, at } = TIERS[kind], order = at ? [...at, ...mixed(STARTER_SLOTS.filter((s) => !at.includes(s)))] : mixed(STARTER_SLOTS);
      const five = Object.fromEntries(order.map((s, i) => [s, one([s], tiers[i], kind)])) as Lineup;
      return { code, kind, five, men: [...menOf(five), ...BENCH.map((b) => one(b.at, b.tier))] };
    };
    const teams: [Team, Team] = [team('YOU', kinds[0]), team(code, kinds[1])];
    if (Math.abs(headToHeadMargin(teams[0].five, teams[1].five)) <= EVEN || tries > 80) return { seed, teams, skill };
  }
}
