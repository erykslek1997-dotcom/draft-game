import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { assistantGuard, NO_FOCUS, nightsOf, type AttackFocus, type BoxLineStats, type DefenseFocus, type Focus, type Night, type Orders } from '../engine/liveGame';
import { DEFENSES, menOf, starOf, tripsIn, type Match, type Side } from '../engine/planGame';

/**
 * What one man means for this match (2026-12-27, the user: "in this match można zrobić bardziej interaktywnie"): you say who guards whom and
 * what the plan is, and it tells what comes out: his points, shots and passes, and what it does to the others. The numbers are the engine's
 * own expectation (`nightsOf`). Against 756 whole games with a plan they were off by 1.8 points for a man, after the minutes he sits.
 */
/** A starter sits a few minutes, the star the fewest; he who carries the attack gets tired; and they take the defender you go at out for a while. */
const PLAYS = { star: 0.96, other: 0.9, carries: 0.8, hunted: 0.62 };
export type Call = DefenseFocus | AttackFocus;
const told = (s: Side, focus: Focus): [Orders, Orders] => [s ? NO_FOCUS : { ...NO_FOCUS, focus }, s ? { ...NO_FOCUS, focus } : NO_FOCUS];
/** Everybody as usual, but `d` takes `p`, and whoever had him takes `d`'s man. */
function swapped(off: PlayerSpan[], def: PlayerSpan[], p: PlayerSpan, d: PlayerSpan): Record<string, string> {
  const g = assistantGuard(off, def), was = g[p.id], his = Object.keys(g).find((k) => g[k] === d.id)!;
  return { ...g, [his]: was, [p.id]: d.id };
}
const fivesOf = (m: Match) => m.teams.map((t) => t.five) as [Lineup, Lineup];
/** Everybody's night under these orders, both fives from PG to C, in a game of this match's length. */
function playedOf(m: Match, fives: [Lineup, Lineup], orders?: [Orders, Orders]): [Night[], Night[]] {
  const scale = tripsIn(m) / 200, stars = fives.map((f) => menOf(f).indexOf(starOf(menOf(f))));
  return nightsOf(fives, orders).map((l, s) => l.map((x, i) => {
    const k = scale * (i === stars[s] ? PLAYS.star : PLAYS.other);
    return { ...(Object.fromEntries(Object.entries(x).map(([n, v]) => [n, typeof v === 'number' ? v * k : v])) as unknown as Night), to: x.to.map((v) => v * k) };
  })) as [Night[], Night[]];
}
const pointsOf = (m: Match, fives: [Lineup, Lineup], orders?: [Orders, Orders]) => playedOf(m, fives, orders).map((l) => l.map((x) => x.pts)) as [number[], number[]];

/** A usual night of `usualOf`, where nobody is ever taken out, with the minutes a starter really gets. */
export const rested = (l: BoxLineStats) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v * 0.92])) as unknown as BoxLineStats;
/** The ten on the floor when he is one of them: from the bench he comes in for the man at his position. */
export interface Table {
  match: Match;
  side: Side;
  p: PlayerSpan;
  instead: PlayerSpan | null;
  fives: [Lineup, Lineup];
  /** Both fives from PG to C. */
  men: [PlayerSpan[], PlayerSpan[]];
}
export function tableOf(match: Match, p: PlayerSpan): Table | null {
  const side: Side = match.teams[0].men.includes(p) ? 0 : 1, fives = fivesOf(match);
  if (!match.teams[side].men.includes(p)) return null;
  const instead = menOf(fives[side]).includes(p) ? null : fives[side][p.primaryPosition]!;
  if (instead) fives[side] = { ...fives[side], [p.primaryPosition]: p };
  return { match, side, p, instead, fives, men: fives.map(menOf) as [PlayerSpan[], PlayerSpan[]] };
}
/** The man he guards if nobody says anything. */
export function manOf(t: Table, def: PlayerSpan): PlayerSpan {
  const s: Side = t.men[0].includes(def) ? 1 : 0, g = assistantGuard(t.men[s], t.men[1 - s]);
  return t.men[s].find((o) => g[o.id] === def.id)!;
}
/** One man with the ball, for a guard and a call: yours for him, or yours against him. */
export interface Shown {
  /** Who has him: the one you put there, or the one the assistant sends. */
  by: PlayerSpan;
  /** His night; `was` is the one where nobody says anything. */
  now: Night;
  was: Night;
  /** His four, whoever gets the most from him first: how many baskets that is, and what they score more or less than usual. */
  mates: { p: PlayerSpan; from: number; more: number }[];
  /** The defender he usually has now takes this man, and what that one scores then. */
  left: { by: PlayerSpan; p: PlayerSpan; pts: number; more: number } | null;
}
const mixed = (a: Night, b: Night, k: number): Night => (k === 1 ? b : { ...(Object.fromEntries(Object.entries(a).map(([n, v]) => [n, typeof v === 'number' ? v + ((b as unknown as Record<string, number>)[n] - v) * k : v])) as unknown as Night), to: a.to.map((v, i) => v + (b.to[i] - v) * k) });
export function shownOf(t: Table, off: PlayerSpan, put: PlayerSpan | null, call: Call | null): Shown {
  const s: Side = t.men[0].includes(off) ? 0 : 1, own = t.men[s], foes = t.men[1 - s], i = own.indexOf(off), usual = assistantGuard(own, foes), stops = s === 1 && (DEFENSES as string[]).includes(call ?? '');
  const mine: Focus = !call ? {} : stops ? { defense: call as DefenseFocus, stop: off.id } : { attack: call as AttackFocus, star: off.id };
  const guard = put ? (usual[off.id] === put.id ? usual : swapped(own, foes, off, put)) : assistantGuard(own, foes, stops ? mine : undefined), by = foes.find((d) => d.id === guard[off.id])!;
  // his guard is the other side's order, and so is a defense; an attack is his own side's
  const say = (his: Focus, theirs: Focus) => playedOf(t.match, t.fives, (s ? [theirs, his] : [his, theirs]).map((focus) => ({ ...NO_FOCUS, focus })) as [Orders, Orders])[s];
  const was = playedOf(t.match, t.fives)[s], plain = by.id === usual[off.id] ? was : say({}, { guard }), k = call === 'star' && !stops ? PLAYS.carries : call === 'hunt' ? PLAYS.hunted : 1;
  const end = !call ? plain : (stops ? say({}, { ...mine, guard }) : say({ ...mine, hunt: by.id }, { guard })).map((x, j) => mixed(plain[j], x, k));
  const mates = own.flatMap((p, j) => (j === i ? [] : [{ p, from: end[i].to[j], more: end[j].pts - was[j].pts }])).sort((a, b) => b.from - a.from);
  const his = by.id === usual[off.id] ? -1 : own.findIndex((o) => guard[o.id] === usual[off.id]);
  return { by, now: end[i], was: was[i], mates, left: his < 0 ? null : { by: foes.find((d) => d.id === usual[off.id])!, p: own[his], pts: end[his].pts, more: end[his].pts - was[his].pts } };
}
/** From this many points on, a plan is worth a word. */
const TELLS = 2;
/** For the report, everybody at once: who has him and what he should score, and the plan of yours that takes the most off him. */
export function threatsOf(m: Match): { by: PlayerSpan; pts: number; plan: 'paint' | 'threes' | null; less: number }[] {
  const fives = fivesOf(m), [own, foes] = fives.map(menOf), g = assistantGuard(foes, own), usual = pointsOf(m, fives)[1], [paint, threes] = (['paint', 'threes'] as const).map((d) => pointsOf(m, fives, told(0, { defense: d }))[1]);
  return foes.map((p, i) => {
    const a = usual[i] - paint[i], b = usual[i] - threes[i], less = Math.max(a, b);
    return { by: own.find((x) => x.id === g[p.id])!, pts: usual[i], plan: less < TELLS ? null : a > b ? 'paint' : 'threes', less };
  });
}
/** And at the other end: the man of yours each of them guards, what he should score, and what he scores when you go at that defender. */
export function targetsOf(m: Match): { p: PlayerSpan; pts: number; hunted: number }[] {
  const fives = fivesOf(m), [own, foes] = fives.map(menOf), g = assistantGuard(own, foes), usual = pointsOf(m, fives)[0];
  return foes.map((d) => {
    const i = own.findIndex((x) => g[x.id] === d.id);
    return { p: own[i], pts: usual[i], hunted: usual[i] + (pointsOf(m, fives, told(0, { attack: 'hunt', hunt: d.id }))[0][i] - usual[i]) * PLAYS.hunted };
  });
}
