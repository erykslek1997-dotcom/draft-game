import { envVar } from './env';
import { normalizePlayerName } from '../data/schema';
import { USER_TAL_CEILING, USER_TAL_NUDGE, USER_TAL_TARGET, USER_TIER_CALIBRATION, USER_TIER_REVIEW_2, USER_WINDOW_ORDER, USER_WINDOW_TIERS } from '../data/userTierCalibration';
import type { OverallTier } from './grades';

/**
 * 2026-09-27, the user's tier table (`userTierCalibration.ts`) turned into displayed TAL.
 *
 * Every tier owns a TAL band. A player's reviewed window lands inside his tier's band by where
 * his raw (uncapped) TAL sits among the other reviewed players of that tier, so the order inside
 * a tier still comes from the engine while the tier itself comes from the table. GOAT runs past
 * 100 (the user: "GOAT 100+"). His other windows are measured from the reviewed one on one shared
 * `windowMeasure`, and never read above his reviewed tier.
 */
/** 2026-11-12 (the user's TAL Board review: Malone, Barkley, Dirk, Westbrook "do MVP", Pierce,
 * Ewing, Klay, Ray Allen "all-nba", Dumars "all-star" — every one of them already tiered so in this
 * table): the bands sit on the card's label scale (Starter 65, All-star 78, All-NBA 84, MVP 90 —
 * `grades.ts` DISPLAY_TIER_FLOORS, set 2026-11-05 for the labels only). On the old bands (MVP 88-95,
 * All-NBA 80-87, All-star 70-79, Starter 60-69) 109 of the 201 reviewed windows read a tier under
 * the user's own call and none above. Measured with the engine blocks off (below): real SRS 0.8463 →
 * 0.8478, game 0.8070 → 0.8149 (bands alone 0.8492 / 0.8042). `TIER_BANDS_LABEL=0` restores the old
 * bands. Measured without the table at all: 0.8473 / 0.8181 (the table is the user's call, kept). */
const BANDS_ON_LABELS = true;
const TIER_BANDS: Partial<Record<OverallTier, readonly [number, number]>> = BANDS_ON_LABELS ? {
  GOAT: [104, 105],
  // `LEGEND_BAND=lo,hi` (2026-12-17 measurement; the user: legends sit 2-3 points apart in a 96-99 band).
  'Legend': (envVar('LEGEND_BAND')?.split(',').map(Number) as [number, number] | undefined) ?? [96, 99],
  MVP: [90, 95],
  'All-NBA': [84, 89],
  'All-star': [78, 83],
  Starter: [65, 77],
  'Sixth Man': [58, 66],
} : {
  GOAT: [104, 105],
  'Legend': [96, 99],
  MVP: [88, 95],
  'All-NBA': [80, 87],
  'All-star': [70, 79],
  Starter: [60, 69],
  'Sixth Man': [58, 66],
};

/**
 * How far one window sits from another, in TAL. The measure is the old displayed TAL (smoothed
 * across neighbouring windows, so a raw dip from an injury year does not sink a window), plus a
 * share of the raw talent above 100 that the old display's soft cap folded into 97-99. Without
 * that share every LeBron window from 2007 to 2024 would read as the same 99.
 */
const RAW_EXCESS_SHARE = 0.14;
export function windowMeasure(legacyDisplay: number, rawTal: number): number {
  return legacyDisplay + RAW_EXCESS_SHARE * Math.max(0, rawTal - 100);
}

interface CalibrationEntry {
  spanLabel: string;
  rawAtReview: number;
  tier: OverallTier;
}

const entries = new Map<string, CalibrationEntry>(
  [...USER_TIER_CALIBRATION, ...USER_TIER_REVIEW_2].map(([name, spanLabel, rawAtReview, tier]) => [normalizePlayerName(name), { spanLabel, rawAtReview, tier }]),
);

const ceilings = new Map<string, number>(Object.entries(USER_TAL_CEILING).map(([name, top]) => [normalizePlayerName(name), top]));
const nudges = new Map<string, number>(Object.entries(USER_TAL_NUDGE).map(([name, nudge]) => [normalizePlayerName(name), nudge]));

/** The bands the nudges were given on (2026-09-27); a nudge keeps its share of the band's width
 * (2026-11-12, the user: "cyferki są takie że to jest blisko legend albo mvp" — Eddie Jones's +3 put
 * him at 88 in a 84-89 band that is 6 points wide, not 8). */
const NUDGE_BANDS: Partial<Record<OverallTier, readonly [number, number]>> = {
  'Legend': [96, 99], MVP: [88, 95], 'All-NBA': [80, 87], 'All-star': [70, 79], Starter: [60, 69], 'Sixth Man': [58, 66],
};
export function nudgeFor(playerName: string, tier: OverallTier): number {
  const nudge = nudges.get(normalizePlayerName(playerName)) ?? 0;
  const [lo, hi] = TIER_BANDS[tier] ?? [0, 0];
  const [olo, ohi] = NUDGE_BANDS[tier] ?? [lo, hi];
  return ohi > olo ? (nudge * (hi - lo)) / (ohi - olo) : nudge;
}

/** The reviewed window's TAL: its place in the tier's band plus the user's nudge, kept in the band. */
function reviewedTalent(playerName: string, tier: OverallTier, raw: number, keepInBand = true): number {
  const [lo, hi] = TIER_BANDS[tier]!;
  const value = placeInBand(tier, raw, keepInBand) + nudgeFor(playerName, tier);
  return keepInBand ? Math.max(lo, Math.min(hi, value)) : value;
}

const windowTiers = new Map<string, OverallTier>(
  USER_WINDOW_TIERS.map(([name, spanLabel, tier]) => [`${normalizePlayerName(name)}|${spanLabel}`, tier]),
);

const rawRangeByTier = new Map<OverallTier, [number, number]>();
// Each band's raw range comes from the first table only, so a later tier change moves that player
// without moving everyone else in the band.
for (const [, , rawAtReview, tier] of USER_TIER_CALIBRATION) {
  const range = rawRangeByTier.get(tier);
  if (!range) rawRangeByTier.set(tier, [rawAtReview, rawAtReview]);
  else rawRangeByTier.set(tier, [Math.min(range[0], rawAtReview), Math.max(range[1], rawAtReview)]);
}

function placeInBand(tier: OverallTier, raw: number, keepInBand = true): number {
  const [lo, hi] = TIER_BANDS[tier]!;
  const [rmin, rmax] = rawRangeByTier.get(tier)!;
  if (rmax <= rmin) return hi;
  const unclamped = (raw - rmin) / (rmax - rmin);
  const share = keepInBand ? Math.max(0, Math.min(1, unclamped)) : unclamped;
  return Math.round(lo + share * (hi - lo));
}

/** Half rate up; a quarter down (the user on the first cut: Kirilenko 2002-04 74 "bardziej 80-81",
 * Danny Green a bench warmer, Penny and Conley underrated). */
const windowRawShare = (gap: number) => (gap > 0 ? 0.5 : 0.25);
const RAW_SCALE_TOP = 100;

const windowOrders = new Map<string, readonly string[]>(Object.entries(USER_WINDOW_ORDER).map(([name, order]) => [normalizePlayerName(name), order]));

/** The user ordered this player's windows by hand (`USER_WINDOW_ORDER`). */
export function hasUserWindowOrder(playerName: string): boolean {
  return windowOrders.has(normalizePlayerName(playerName));
}

/** The table entry for a player, if the user tiered him. */
// 2026-12-11 (`CAL_OFF`, measurement; the user: "wszystkie ręczne przeniesienia trzeba by zmierzyć"): 'all' or a comma list of
// names whose tier calibration is left out, so the engine's own number shows.
const CAL_OFF_RAW = envVar('CAL_OFF') ?? '';
const CAL_OFF_ALL = CAL_OFF_RAW === 'all';
const CAL_OFF_SET = new Set(CAL_OFF_RAW.split(',').filter(Boolean).map((n: string) => normalizePlayerName(n.replace(/_/g, ' '))));
export function tierCalibrationFor(playerName: string): CalibrationEntry | undefined {
  const k = normalizePlayerName(playerName);
  if (CAL_OFF_ALL || CAL_OFF_SET.has(k)) return undefined;
  return entries.get(k);
}

/**
 * Displayed TAL for a window of a tiered player; `undefined` for everyone else. `measure` is this
 * window's `windowMeasure`; `reviewedWindow` gives the reviewed window's measure and raw TAL.
 */
export function calibratedDisplayTalent(
  playerName: string,
  spanLabel: string | undefined,
  rawTal: number,
  measure: number,
  reviewedWindow: () => { measure: number; rawTal: number } | undefined,
): number | undefined {
  const entry = tierCalibrationFor(playerName);
  if (!entry) return undefined;
  const value = Math.min(ceilings.get(normalizePlayerName(playerName)) ?? Infinity, calibratedUnordered(entry, playerName, spanLabel, rawTal, measure, reviewedWindow));
  const order = windowOrders.get(normalizePlayerName(playerName));
  if (!order) return value;
  const top = TIER_BANDS[entry.tier]![1];
  const place = spanLabel === undefined ? -1 : order.indexOf(spanLabel);
  return place >= 0 ? top - place : Math.min(value, top - order.length);
}

function calibratedUnordered(
  entry: CalibrationEntry,
  playerName: string,
  spanLabel: string | undefined,
  rawTal: number,
  measure: number,
  reviewedWindow: () => { measure: number; rawTal: number } | undefined,
): number {
  if (spanLabel === entry.spanLabel) return reviewedTalent(playerName, entry.tier, rawTal);
  const anchor = reviewedWindow();
  if (anchor === undefined) return Math.min(TIER_BANDS[entry.tier]![1], Math.round(measure));
  // The reviewed window's current number, so its other windows move with it when the engine changes.
  // Not held in the band here: when the engine lifts the reviewed window past the top of its band,
  // its other windows should not read as having fallen away from it.
  const reviewed = reviewedTalent(playerName, entry.tier, anchor.rawTal, false);
  const value = Math.round(reviewed - (anchor.measure - measure));
  const windowTier = windowTiers.get(`${normalizePlayerName(playerName)}|${spanLabel}`);
  const floor = windowTier ? TIER_BANDS[windowTier]![0] : 0;
  // 2026-10-30, the user's review (Jaylen Brown 2021-26 at 87 beside his reviewed 82 on the same
  // raw talent; Conley 2010-12 at 77, raw 58, beside his reviewed 74): another window reads above
  // the reviewed one only by what its own raw talent is higher, at half rate, and a window with less
  // raw talent reads lower, at a quarter rate. Raw talent past 100 is compressed (LeBron 161), so
  // differences up there do not count.
  const ceiling = Math.round(reviewedTalent(playerName, entry.tier, anchor.rawTal) + windowRawShare(rawTal - anchor.rawTal) * (Math.min(RAW_SCALE_TOP, rawTal) - Math.min(RAW_SCALE_TOP, anchor.rawTal)));
  return Math.max(floor, Math.min(TIER_BANDS[entry.tier]![1], ceiling, value));
}

/** Highest TAL a player outside the table can show: everyone the user left untiered sits below
 * the 200 who were, so none of them reads above the top of All-star. */
/** 2026-11-12 (the user: "przelicz korekty na nową skalę"): a number the user named on the old
 * bands (a named ceiling such as Arenas 84 "mid All-NBA", Edwards 87 "top of All-NBA") read on the
 * label scale — the same piecewise map the bands moved by (60 → 65, 70 → 78, 80 → 84, 88 → 90). */
const OLD_TO_LABEL: ReadonlyArray<readonly [number, number]> = [[0, 0], [45, 45], [60, 65], [70, 78], [80, 84], [88, 90], [96, 96], [200, 200]];
export function onLabelScale(value: number): number {
  if (!BANDS_ON_LABELS) return value;
  for (let i = 1; i < OLD_TO_LABEL.length; i++) {
    const [a, b] = OLD_TO_LABEL[i - 1];
    const [c, d] = OLD_TO_LABEL[i];
    if (value <= c) return Math.round(b + ((value - a) * (d - b)) / (c - a));
  }
  return value;
}
/** The top of a tier on the card's label scale (a named hold keeps its tier, not the old number). */
const LABEL_TIER_TOP: Partial<Record<OverallTier, number>> = { 'Role Player': 64, Starter: 77, 'All-star': 83, 'All-NBA': 89, MVP: 95, Legend: 99 };
export function labelTierTop(tier: OverallTier): number | undefined {
  return BANDS_ON_LABELS ? LABEL_TIER_TOP[tier] : undefined;
}

/** 2026-11-12, the user ("jakby zdjąć te blokady … i zobaczyć co wyjdzie"; then "zrób B"): the engine's
 * own blocks are off — no hold under All-star for players outside the table, no rule-tier ceiling on
 * the displayed number (`grades.ts`), no low-volume ceiling, no grade ceiling or small-role cap on
 * TAL (`talent.ts`). The user's own calls (the table, named ceilings, nudges, holds) stay.
 * `ENGINE_BLOCKS_OFF=0` puts them back. */
export const ENGINE_BLOCKS_OFF = true;
export const UNCALIBRATED_DISPLAY_MAX = ENGINE_BLOCKS_OFF ? Infinity : 79;
export const UNCALIBRATED_TIER_MAX: OverallTier = ENGINE_BLOCKS_OFF ? 'GOAT' : 'All-star';

const targets = new Map<string, number>(Object.entries(USER_TAL_TARGET).map(([name, tal]) => [normalizePlayerName(name), tal]));
/** The user's own number for a player's reviewed window (`USER_TAL_TARGET`), if any. */
export function userTalTarget(playerName: string): number | undefined {
  return targets.get(normalizePlayerName(playerName));
}
/** The user's ceiling for every window of a player (`USER_TAL_CEILING`), if any. */
export function userTalCeiling(playerName: string): number {
  return ceilings.get(normalizePlayerName(playerName)) ?? Infinity;
}
/** A tier's TAL band. */
export function tierBand(tier: OverallTier): readonly [number, number] | undefined {
  return TIER_BANDS[tier];
}
/** Every tabled player's name, by his tier (for placing a player among his tier's peers). */
export function tabledPlayersByTier(): Map<OverallTier, string[]> {
  const out = new Map<OverallTier, string[]>();
  for (const [name, entry] of entries) out.set(entry.tier, [...(out.get(entry.tier) ?? []), name]);
  return out;
}
