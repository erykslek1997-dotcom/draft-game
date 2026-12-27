import { draftPool } from '../data/draftPool';
import { getHeightInches } from '../data/heightLookup';
import type { PlayerSpan } from '../data/schema';
import { predatesThreePointLine } from './era';
import { gameThree, madeAlone, shotNames } from './liveGame';
import { whereFrom } from './planGame';
import { primeOf } from './prime';
import { defenseRating } from './ratingScale';
import { realSpan } from './realAdvancedLookup';

/**
 * What the numbers know about a man that you don't see in his box score (2026-12-27, the user: "dalej brzmi sztywno i pisze oczywiste
 * rzeczy"): his own shot, who else did what he did, who plays like him, how much he makes alone and for the others. All of it is counted
 * from real seasons, so nothing here is said of a man it isn't true of.
 */
const counted = (p: PlayerSpan) => Number(p.spanLabel.slice(0, 4)) >= 1973;
const made3 = (p: PlayerSpan) => (predatesThreePointLine(p.spanLabel) ? 0 : p.box.threePA * p.box.threePct);
const group = (p: PlayerSpan) => ({ PG: 0, SG: 1, SF: 1, PF: 2, C: 3 })[p.primaryPosition as 'PG'] ?? 1;
const GROUP = ['point guards', 'wings', 'power forwards', 'centers'];

/* ------------------------------ who else did it ------------------------------ */
type Stat = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'three';
const VALUE: Record<Stat, (p: PlayerSpan) => number> = { pts: (p) => p.box.ppg, reb: (p) => p.box.rpg, ast: (p) => p.box.apg, stl: (p) => (counted(p) ? p.box.spg : 0), blk: (p) => (counted(p) ? p.box.bpg : 0), three: made3 };
/** From where on it is something, and the steps people count in. */
const LEAST: Record<Stat, [from: number, step: number]> = { pts: [15, 1], reb: [7, 1], ast: [5, 1], stl: [1, 0.5], blk: [1, 0.5], three: [2, 0.5] };
const SAID: Record<Stat, (v: number) => string> = { pts: (v) => `${v} points`, reb: (v) => `${v} rebounds`, ast: (v) => `${v} assists`, stl: (v) => (v === 1 ? 'a steal' : `${v} steals`), blk: (v) => (v === 1 ? 'a block' : `${v} blocks`), three: (v) => `${v} threes` };
const PAIRS: Stat[][] = [['pts'], ['ast'], ['reb'], ['blk'], ['stl'], ['three'], ['pts', 'ast'], ['pts', 'reb'], ['pts', 'three'], ['reb', 'ast'], ['reb', 'blk'], ['ast', 'stl'], ['ast', 'three'], ['pts', 'reb', 'ast'], ['three', 'stl', 'blk'], ['pts', 'stl', 'blk'], ['reb', 'stl', 'blk'], ['pts', 'blk', 'three'], ['pts', 'stl', 'three']];
export interface Club {
  what: string;
  others: string[];
}
const clubs = new Map<string, Club | null>();
let table: Record<Stat, Float64Array> | null = null;
/** The best company he is in: numbers that at most four others here had, over the two seasons on a card. */
export function clubOf(p: PlayerSpan): Club | null {
  const known = clubs.get(p.id);
  if (known !== undefined) return known;
  const all = (table ??= Object.fromEntries((Object.keys(VALUE) as Stat[]).map((s) => [s, Float64Array.from(draftPool, VALUE[s])])) as Record<Stat, Float64Array>);
  let best: { club: Club; score: number } | null = null;
  for (const stats of PAIRS) {
    const at = stats.map((s) => Math.floor(VALUE[s](p) / LEAST[s][1] + 1e-6) * LEAST[s][1]);
    if (stats.some((s, i) => at[i] < LEAST[s][0])) continue;
    const others = new Set<string>(), l = stats.map((s) => all[s]);
    for (let k = 0; k < draftPool.length && others.size <= 4; k++) {
      let same = true;
      for (let i = 0; i < l.length && same; i++) same = l[i][k] >= at[i];
      if (same && draftPool[k].playerName !== p.playerName) others.add(draftPool[k].playerName);
    }
    if (others.size > 4) continue;
    const score = others.size + stats.length * 1.5 - (others.size === 0 ? 1 : 0);
    if (!best || score < best.score) best = { club: { what: stats.map((s, i) => SAID[s](at[i])).join(', ').replace(/, ([^,]*)$/, ' and $1'), others: [...others] }, score };
  }
  clubs.set(p.id, best?.club ?? null);
  return best?.club ?? null;
}

/* ------------------------------ next to the others of his time ------------------------------ */
const PLAIN = new Set(['layup', 'three', 'mid-range jumper', 'long two', 'short jumper', 'driving layup', 'three on the move']);
const CALLED: Record<string, string> = { 'cut and dunk': 'Dunks off a cut', 'cut to the rim for the layup': 'Layups off a cut' };
const called = (n: string) => CALLED[n] ?? `${n[0].toUpperCase()}${n.slice(1)}s`;
const named = new WeakMap<PlayerSpan, Map<string, number> | null>();
/** Every shot with a name as a share of all his shots. */
function shotsOf(p: PlayerSpan): Map<string, number> | null {
  let out = named.get(p);
  if (out !== undefined) return out;
  const l = shotNames(p);
  out = l && new Map();
  if (l && out) {
    const three = p.box.threePA / Math.max(1, p.fga), w = whereFrom(p), rim = ((1 - three) * w.rim) / Math.max(0.01, w.rim + w.mid), part = [rim, 1 - three - rim, three];
    for (let i = 0; i < l.length; i++) for (const [n, v] of l[i]) out.set(n, (out.get(n) ?? 0) + (part[i] * v) / 100);
  }
  named.set(p, out);
  return out;
}
const endOf = (p: PlayerSpan) => Number(p.spanLabel.slice(0, 4)) + 2;
/** Everybody at his position in the same years: a shot gets a name in some seasons and not in others, so only they can be compared. */
const peers = (p: PlayerSpan) => draftPool.filter((x) => x.playerName !== p.playerName && group(x) === group(p) && Math.abs(endOf(x) - endOf(p)) <= 2);
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
/** The shot with a name he takes most, if it is a good part of what he does. */
export function likes(p: PlayerSpan): string | null {
  const l = [...(shotsOf(p) ?? [])].filter(([k, v]) => !PLAIN.has(k) && v >= 0.06 && !/dunk|layup/.test(k)).sort((a, b) => b[1] - a[1]);
  return l.length ? l[0][0] : null;
}
export interface Compared {
  what: string;
  his: number;
  others: number;
}
/** The shots that are his more than theirs, as a share of all shots. */
export function ownShots(p: PlayerSpan, most = 3): Compared[] {
  const l = shotsOf(p), all = l && peers(p).flatMap((x) => shotsOf(x) ?? []);
  if (!l || !all) return [];
  return [...l].filter(([k, v]) => !PLAIN.has(k) && v >= 0.05).map(([k, his]) => ({ what: called(k), his, others: mean(all.map((x) => x.get(k) ?? 0)) })).filter((x) => x.his >= 1.5 * x.others).sort((a, b) => (b.his - b.others) * Math.min(4, b.his / Math.max(0.01, b.others)) - (a.his - a.others) * Math.min(4, a.his / Math.max(0.01, a.others))).slice(0, most);
}
/** How much he makes alone, and for the others. */
export function ownPlays(p: PlayerSpan): Compared[] {
  const l = peers(p), of = (what: string, f: (x: PlayerSpan) => number | null) => { const his = f(p); return his == null ? [] : [{ what, his, others: mean(l.map(f).filter((v): v is number => v != null)) }]; };
  return [...of('His baskets without a pass', aloneOf), ...of('Teammates’ baskets from his passes', feeds), ...of('Plays he finishes himself', ends)];
}

/* ------------------------------ who plays like him ------------------------------ */
const tall = (p: PlayerSpan) => getHeightInches(p.playerName) ?? 78;
const LOOKS: [f: (p: PlayerSpan) => number, weight: number][] = [
  [(p) => p.box.ppg, 1.2], [(p) => p.box.rpg, 1], [(p) => p.box.apg, 1.2], [(p) => p.box.bpg, 0.8], [(p) => p.box.spg, 0.6], [(p) => gameThree(p).rate, 1.1], [(p) => gameThree(p).pct, 0.7], [(p) => whereFrom(p).rim, 1], [(p) => p.box.ftPct, 0.5], [(p) => realSpan(p)?.usg ?? 20, 0.8], [tall, 0.9], [(p) => defenseRating(p), 1],
];
let peaks: { p: PlayerSpan; at: number[] }[] | null = null, scale: [number, number][] = [];
const point = (p: PlayerSpan) => LOOKS.map(([f, w], i) => ((f(p) - scale[i][0]) / scale[i][1]) * w);
/** Three others here who did the most similar things, everybody at his best. */
export function playsLike(p: PlayerSpan, n = 3): PlayerSpan[] {
  if (!peaks) {
    const best = new Map<string, { p: PlayerSpan; v: number }>();
    for (const x of draftPool) {
      const v = primeOf(x), b = best.get(x.playerName);
      if (!b || v > b.v) best.set(x.playerName, { p: x, v });
    }
    // names people know: nobody learns anything from a stranger
    const l = [...best.values()].filter((x) => x.v >= 74).map((x) => x.p);
    scale = LOOKS.map(([f]) => {
      const v = l.map(f), m = v.reduce((a, b) => a + b, 0) / v.length;
      return [m, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1];
    });
    peaks = l.map((x) => ({ p: x, at: point(x) }));
  }
  const me = point(p);
  return peaks.filter((x) => x.p.playerName !== p.playerName).map((x) => ({ p: x.p, d: x.at.reduce((v, a, i) => v + (a - me[i]) ** 2, 0) })).sort((a, b) => a.d - b.d).slice(0, n).map((x) => x.p);
}

/* ------------------------------ alone, and for the others ------------------------------ */
/** The share of his baskets he made without a pass, or null where nobody counted. */
export function aloneOf(p: PlayerSpan): number | null {
  const { two, three } = madeAlone(p), m3 = made3(p), m2 = Math.max(0, p.fga * p.box.fgPct - m3);
  return two == null ? null : (m2 * two + m3 * (three ?? 0.1)) / Math.max(0.1, m2 + m3);
}
/** The share of his team's plays that end with him: a shot, free throws or a turnover. */
const ends = (p: PlayerSpan): number | null => (counted(p) ? (realSpan(p)?.usg ?? NaN) / 100 || null : null);
/** The share of his teammates' baskets he passed for while he was on the floor. */
const feeds = (p: PlayerSpan): number | null => (counted(p) ? (realSpan(p)?.ast ?? NaN) / 100 || null : null);
export const groupOf = (p: PlayerSpan) => GROUP[group(p)];
