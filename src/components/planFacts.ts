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
/** "Payton stole 2.9 a game, Pippen 2.1." The second one only if his number is worth it. */
function two(l: PlayerSpan[], v: (p: PlayerSpan) => number, verb: string, unit: string, least: number): string {
  const [a, b] = l;
  return `${nameOf(a)} ${verb} ${one(v(a))}${unit}${b && v(b) >= least ? `, ${nameOf(b)} ${one(v(b))}` : ''}.`;
}
/** Who is at the rim: "Mutombo blocked 3.8 a game, Garnett 1.6." */
export function blocks(men: PlayerSpan[]): string {
  const [a, b] = top(men, rimGuard, 2), all = men.filter(counted), [big, next] = top(all, (p) => p.box.bpg, 2);
  if (!counted(a) && rimGuard(a) >= 0.6) return `${nameOf(a)} had ${one(a.box.rpg)} rebounds a game and stays at the rim.`;
  if (!big || big.box.bpg < 1) return all.length < men.length && rimGuard(b) >= 0 ? `${nameOf(a)} is the one at the rim.` : 'Nobody of the five blocked a shot a game.';
  return two([big, next], (p) => p.box.bpg, 'blocked', ' a game', 0.9);
}
/** One man at the rim: "Mutombo blocked 3.8 a game." */
export const wallOf = (p: PlayerSpan) => (counted(p) ? `${nameOf(p)} blocked ${one(p.box.bpg)} a game.` : `${nameOf(p)} had ${one(p.box.rpg)} rebounds a game.`);
export function thefts(men: PlayerSpan[]): string {
  const [a, b] = top(men, steals, 2), l = top([a, b].filter(counted), (p) => p.box.spg, 2);
  return l.length ? two(l, (p) => p.box.spg, 'stole', ' a game', 0.8) : `${names([a, b])} have the quickest hands.`;
}
/** What he shot from three in his real season, or what he makes in this game if he hardly had the line. */
export function deep(p: PlayerSpan): { v: number; real: boolean } {
  const real = !predatesThreePointLine(p.spanLabel) && p.box.threePA >= 1;
  return { v: real ? p.box.threePct : gameThree(p).pct, real };
}
export const fromThree = (p: PlayerSpan, who = nameOf(p)) => (deep(p).real ? `${who} shot ${whole(deep(p).v)} from three` : `${who} makes ${whole(deep(p).v)} from three here`);
/** Two shooters: "Curry shot 45% from three, Thompson 44%." */
export function shooters([a, b]: PlayerSpan[]): string {
  return `${fromThree(a)}${b && deep(b).v >= 0.35 && deep(b).real === deep(a).real ? `, ${nameOf(b)} ${whole(deep(b).v)}` : ''}.`;
}
/** Somebody you have to guard out there. */
export const canShoot = (p: PlayerSpan) => gameThree(p).pct >= 0.35 && gameThree(p).rate >= 0.12;
export const assists = (l: PlayerSpan[]) => two(l, passes, 'had', ' assists a game', 4);
export const boards = (l: PlayerSpan[]) => two(l, (p) => p.box.rpg, 'had', ' rebounds a game', 6);
export const scored = (p: PlayerSpan, who = nameOf(p)) => `${who} scored ${one(p.box.ppg)} a game`;
export const fromField = (p: PlayerSpan, who = nameOf(p)) => `${who} shot ${whole(p.box.fgPct)}`;
/** "8 of 10 shots": where he takes them. */
export const inTen = (p: PlayerSpan, where: 'rim' | 'three') => Math.max(1, Math.min(9, Math.round(whereFrom(p)[where] * 10)));

/* ------------------------------ one man on another ------------------------------ */
const SLOT = Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, i])) as Record<string, number>;
const NAME = { PG: 'point guard', SG: 'shooting guard', SF: 'small forward', PF: 'power forward', C: 'center' } as Record<string, string>;
const tallOf = (p: PlayerSpan) => getHeightInches(p.playerName);
const feet = (v: number) => `${Math.floor(v / 12)}′${v % 12}″`;
/** How good a defender he is, as short as it goes: "All-Defense" in the years of the card, or his grade here. */
export const guardWord = (p: PlayerSpan) => (allDefenseSelections(p) > 0 ? 'All-Defense' : `defense ${defenseRatingGrade(p)}`);
export const wordCap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const tooSmall = (by: PlayerSpan, p: PlayerSpan) => (tallOf(by) ?? 78) - (tallOf(p) ?? 78) <= -4 || SLOT[by.primaryPosition] - SLOT[p.primaryPosition] <= -2;
export const tooSlow = (by: PlayerSpan, p: PlayerSpan) => (tallOf(by) ?? 78) - (tallOf(p) ?? 78) >= 4 || SLOT[by.primaryPosition] - SLOT[p.primaryPosition] >= 2;
/** Why this is hard for him: "Carter is 6′1″, Shaq 7′1″." or "Shaq has to chase a point guard." or what he is worth back there. */
export function trouble(by: PlayerSpan, p: PlayerSpan): string {
  const a = tallOf(by), b = tallOf(p);
  if (a && b && b - a >= 4) return `${nameOf(by)} is ${feet(a)}, ${nameOf(p)} ${feet(b)}.`;
  if (tooSlow(by, p) && by.primaryPosition !== p.primaryPosition) return `${nameOf(by)}, a ${NAME[by.primaryPosition]}, has to chase a ${NAME[p.primaryPosition]}.`;
  return `${nameOf(by)} guards him, ${guardWord(by)}.`;
}
