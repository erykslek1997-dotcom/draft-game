import { getHeightInches } from '../data/heightLookup';
import type { PlayerSpan } from '../data/schema';
import { allDefenseSelections } from '../engine/defensiveAccolades';
import { chaser } from '../engine/defenderFile';
import { predatesThreePointLine } from '../engine/era';
import { defenderProfile } from '../engine/liveDefense';
import { breakShare, gameThree, paceOf } from '../engine/liveGame';
import { whereFrom } from '../engine/planGame';
import { STARTER_SLOTS } from '../engine/positions';
import { defenseRatingGrade } from '../engine/ratingScale';
import { nameOf } from './planNames';

/**
 * Short true things about a man, for the plan and the time-out (2026-12-27, the user: "czuć że teksty są generowane"): a name and a number,
 * and no moral after it. Past tense is his real season on the card, present tense is this game.
 */
export const one = (v: number) => v.toFixed(1);
const whole = (v: number) => `${Math.round(v * 100)}%`;
export const names = (l: PlayerSpan[]) => l.map(nameOf).join(' and ');
export const top = <T,>(l: readonly T[], f: (x: T) => number, n = 1) => [...l].sort((a, b) => f(b) - f(a)).slice(0, n);
/** Blocks and steals are counted since 1973-74. */
const counted = (p: PlayerSpan) => Number(p.spanLabel.slice(0, 4)) >= 1973;

/* ------------------------------ who does what ------------------------------ */
export const rimGuard = (p: PlayerSpan) => defenderProfile(p).rim;
export const steals = (p: PlayerSpan) => defenderProfile(p).stl + 0.4 * chaser(p);
export const passes = (p: PlayerSpan) => p.box.apg ?? 0;
/** Who runs: he finishes breaks, and his teams did run. A pace alone says nothing of a man: James and Wade played on slow teams. */
export const runs = (p: PlayerSpan) => (breakShare(p) - 1) * 2.5 + paceOf(p) / 4 - (p.primaryPosition === 'C' ? 1.5 : p.primaryPosition === 'PF' ? 0.6 : 0);
export const getsBack = (p: PlayerSpan) => runs(p) + 0.5 * chaser(p);

/* ------------------------------ said with a number ------------------------------ */
/** Who is at the rim: he blocks shots, he stands there (blocks are counted since 1973-74), or nobody is. */
export function rimOf(men: PlayerSpan[]): { p: PlayerSpan; how: 'blocks' | 'stands' | 'none' } {
  const [a, b] = top(men, rimGuard, 2), all = men.filter(counted), [big] = top(all, (p) => p.box.bpg);
  if (!counted(a) && rimGuard(a) >= 0.6) return { p: a, how: 'stands' };
  if (big && big.box.bpg >= 1) return { p: big, how: 'blocks' };
  return { p: a, how: all.length < men.length && rimGuard(b) >= 0 ? 'stands' : 'none' };
}
/** The same for the report's table: "Mutombo blocked 3.8 a game, Garnett 1.6". */
export function blocks(men: PlayerSpan[]): string {
  const { p, how } = rimOf(men), next = top(men.filter((x) => counted(x) && x !== p), (x) => x.box.bpg)[0];
  if (how === 'none') return 'Nobody of the five blocked a shot a game';
  return how === 'stands' ? `${nameOf(p)} is the one at the rim` : `${nameOf(p)} blocked ${one(p.box.bpg)} a game${next && next.box.bpg >= 0.9 ? `, ${nameOf(next)} ${one(next.box.bpg)}` : ''}`;
}
/** What he shot from three in his real season, or what he makes in this game if he hardly had the line. */
export function deep(p: PlayerSpan): { v: number; real: boolean } {
  const real = !predatesThreePointLine(p.spanLabel) && p.box.threePA >= 1;
  return { v: real ? p.box.threePct : gameThree(p).pct, real };
}
/** "shot 45% from three", or "makes 38% from three here". */
export const hitFrom = (p: PlayerSpan) => (deep(p).real ? `shot ${whole(deep(p).v)} from three` : `makes ${whole(deep(p).v)} from three here`);
/** Somebody you have to guard out there. */
export const canShoot = (p: PlayerSpan) => gameThree(p).pct >= 0.35 && gameThree(p).rate >= 0.12;
/** "8 of 10 shots": where he takes them. */
export const inTen = (p: PlayerSpan, where: 'rim' | 'three') => Math.max(1, Math.min(9, Math.round(whereFrom(p)[where] * 10)));

/* ------------------------------ one man on another ------------------------------ */
const SLOT = Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, i])) as Record<string, number>;
export const JOB = { PG: 'point guard', SG: 'shooting guard', SF: 'small forward', PF: 'power forward', C: 'center' } as Record<string, string>;
export const tallOf = (p: PlayerSpan) => getHeightInches(p.playerName);
export const feet = (v: number) => `${Math.floor(v / 12)}′${v % 12}″`;
/** How good a defender he is, as short as it goes: "All-Defense" in the years of the card, or his grade here. */
export const guardWord = (p: PlayerSpan) => (allDefenseSelections(p) > 0 ? 'All-Defense' : `defense ${defenseRatingGrade(p)}`);
export const wordCap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const tooSmall = (by: PlayerSpan, p: PlayerSpan) => (tallOf(by) ?? 78) - (tallOf(p) ?? 78) <= -4 || SLOT[by.primaryPosition] - SLOT[p.primaryPosition] <= -2;
export const tooSlow = (by: PlayerSpan, p: PlayerSpan) => (tallOf(by) ?? 78) - (tallOf(p) ?? 78) >= 4 || SLOT[by.primaryPosition] - SLOT[p.primaryPosition] >= 2;
