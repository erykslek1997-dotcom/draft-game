import { positionAdjustedTsBaseline } from './era';
import { envVar } from './env';
import type { Position, PlayerSpan } from '../data/schema';
import { ratingSpan } from './ratingPosition';
import { precomputedEffectiveTalent, precomputedLetter, precomputedSThreshold, precomputedTierContext } from './precomputedTiers';
import { normalizePlayerName } from '../data/schema';
import { draftPool } from '../data/draftPool';
import TEAM_CONTEXT from '../data/teamContext.json';
import { estimatedMinutesPerGame } from './minutesPerGame';
import { realSpan } from './realAdvancedLookup';
import { registerNamedShift } from './namedShift';
import { calibratedDisplayTalent, ENGINE_BLOCKS_OFF, hasUserWindowOrder, labelTierTop, onLabelScale, tabledPlayersByTier, tierBand as calibrationBand, userTalCeiling, userTalTarget, tierCalibrationFor, UNCALIBRATED_DISPLAY_MAX, UNCALIBRATED_TIER_MAX, windowMeasure } from './tierCalibration';
import {
  computeTalent,
  computeOffensiveTalentBase,
  computeUncappedOffensiveTalentBase,
  computeDefensiveTalentBase,
  computeTalentWithoutEliteDefenseBonus,
  computeTalentWithoutBridge,
  rawUncappedTalent,
  applyGradeCeiling,
  cp3TwoWayExemptionShare,
  hackLiabilityPenalty,
} from './talent';
import { computeOffensivePortability, computeDefensivePortability } from './portability';
import { computeSpacing, computeRawSpacing } from './spacing';
import { computeFinishing, namedFinishingS } from './finishing';
import { computeDurability } from './durability';
import { spanEndYears } from './era';
import { allStarSelectionsIn } from './allStarLookup';
import { shortSeasonsIn } from './boxRatesLookup';
import { TAYLOR_VALIDATED_NAMES } from './taylorValidatedNames';
import { playoffTalentTerm } from './playoffImpact';
import { realValueTierFloor } from './realValueFloor';
import { bestAllNbaTeam, madeAllNbaInSpan } from './allNbaLookup';
import { playoffBpm2ForSpan } from './playoffBpm2Lookup';
import calibrationAnchors from '../data/calibrationAnchors.json';
import { RIM_BONUS_TIER_HOLDS } from '../data/rimBonusTierHolds';

/**
 * Letter-grade display for O-TAL/D-TAL, purely a UI presentation layer over the existing
 * 0-100 numbers — doesn't change what's computed, just how it's shown. S is reserved for the
 * top tier (the "3 best in category" cutoff), everything else is a standard A-F band with
 * +/- thirds.
 */
export type Grade = 'S' | 'A+' | 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C' | 'C-' | 'D+' | 'D' | 'D-' | 'F';

function letterForValue(value: number): Exclude<Grade, 'S'> {
  if (value >= 95) return 'A+';
  if (value >= 90) return 'A';
  if (value >= 85) return 'A-';
  if (value >= 80) return 'B+';
  if (value >= 75) return 'B';
  if (value >= 70) return 'B-';
  if (value >= 65) return 'C+';
  if (value >= 60) return 'C';
  if (value >= 55) return 'C-';
  if (value >= 50) return 'D+';
  if (value >= 45) return 'D';
  if (value >= 40) return 'D-';
  return 'F';
}

/**
 * D-TAL's own letter-grade cutoffs, distinct from `letterForValue` (which is calibrated for the
 * TAL/O-TAL distribution). 2026-08-31, user-reported ("DDPM -1 is league average, an average
 * defender shouldn't read D/F"): `computeDefensiveTalent` is a per-position percentile LADDER whose
 * output distribution is nothing like TAL's — the median perimeter defender lands at D-TAL ~34-39
 * and p75 at ~54. Run through `letterForValue` (C = 60-64) that made the MEDIAN defender at every
 * guard/wing position grade "F", and a genuinely top-third span (young KD, D-TAL 47 ≈ 67th
 * percentile among SFs) grade "D". These cutoffs are shifted down so the middle of the real D-TAL
 * distribution reads around C-/C and only the actual bottom reads D/F, while the top (Ben Wallace
 * ~99, Gobert ~85, Bruce Bowen ~87) still reads A-tier. S is still decided separately by
 * `defensiveSThreshold`.
 */
function letterForDefensiveTalent(value: number): Exclude<Grade, 'S'> {
  if (value >= 94) return 'A+';
  if (value >= 88) return 'A';
  if (value >= 83) return 'A-';
  if (value >= 77) return 'B+';
  if (value >= 70) return 'B';
  if (value >= 62) return 'B-';
  if (value >= 54) return 'C+';
  if (value >= 46) return 'C';
  if (value >= 39) return 'C-';
  if (value >= 32) return 'D+';
  if (value >= 24) return 'D';
  if (value >= 16) return 'D-';
  return 'F';
}

/** The value a span needs to clear for S — the 3rd-highest *distinct* value in the reference
 * population, so ties at the cutoff all earn S together rather than an arbitrary cut mid-tie. */
function computeSThreshold(values: number[]): number {
  const sorted = [...new Set(values)].sort((a, b) => b - a);
  return sorted[2] ?? sorted[sorted.length - 1] ?? 100;
}

/**
 * Per-PLAYER-peak S threshold — the 3rd-best player's ceiling, not the 3rd-highest span value.
 *
 * 2026-08-31, user-reported ("no player has S O-TAL"): `computeUncappedOffensiveTalent` is an
 * uncapped scale, and Nikola Jokić's recent offense sits 7+ points clear of anyone else (uncapped
 * 119-123 vs LeBron 112 / Durant 108 / Harden 106). With the span-wise threshold, Jokić's own top
 * three spans ARE the top three distinct values, so the cutoff (119) landed on his own 3rd span and
 * S collapsed to "Jokić, three spans" — every other elite offensive engine read A+. Deduping to
 * each player's single best span first restores "S = the 3 best offensive players in the pool"
 * (Jokić / LeBron / Durant — 9 spans between them at the 108 cutoff), which is what S is documented
 * to mean. The grade CHECK still runs per span (a specific span can clear or miss it); only the
 * threshold's reference set changes. Offense-only — the D-TAL ladder caps at 100 so its top is a
 * real multi-player cluster, not a one-player outlier, and its span-wise threshold is unaffected.
 */
function computeSThresholdByPlayerPeak(valueOf: (span: PlayerSpan) => number): number {
  const peakByPlayer = new Map<string, number>();
  for (const span of draftPool) {
    const key = normalizePlayerName(span.playerName);
    peakByPlayer.set(key, Math.max(peakByPlayer.get(key) ?? -Infinity, valueOf(span)));
  }
  return computeSThreshold([...peakByPlayer.values()]);
}

function gradeForValue(value: number, sThreshold: number): Grade {
  return value >= sThreshold ? 'S' : letterForValue(value);
}

// Computed once from the actual in-game pool (not the full ~14,000-span archive), so "3 best
// in category" means the 3 best options a drafter can actually take right now — and stays
// correct automatically if the pool itself changes (e.g. the D1/D2/D3 restriction in
// buildDraftPool.ts). Every span, not one per player, since a grade describes a specific span.
//
// 2026-08-06, made lazy (was eager top-level `const`s): `portability.ts` now imports
// `computeDefensiveTalent` from `talent.ts`, which imports `portabilityBonus` from
// `portabilityCorrection.ts`, which imports back from `portability.ts` — a real cycle. Eagerly
// calling into that cycle from THIS module's top level (this file is a common import target for
// UI components) broke real page loads with a `ReferenceError` inside `defensiveAccolades.ts`
// depending on which module reached the cycle first. Deferring to first-call sidesteps the
// ordering problem entirely — see `portability.ts`'s own lazy `defenseTalentSortedByPosition`
// for the fuller explanation, same fix, same root cause.
let offensiveSThreshold: number | null = null;
let defensiveSThreshold: number | null = null;

/**
 * 2026-08-08, Harden S-grade narrowing follow-up (see `computeUncappedOffensiveTalent`'s own
 * docstring in talent.ts for the root cause). The pool-wide threshold now reads the real,
 * unflattened spread instead of the clamped-at-100 one, so it lands well above the old value —
 * `uncappedValue` lets every call site's S-check compare against that same real number. Below the
 * threshold this makes no difference (the clamp only ever changes values that were already >100
 * before clamping, and every A+ band starts at 95 — comfortably below where the clamp kicks in —
 * so an uncapped 105 and a clamped 100 land in the same letter bucket either way), which is why
 * `uncappedValue` defaults to `value`: any caller that only has the already-clamped display number
 * (validation scripts, synthetic contexts) keeps its exact old behavior, it just can't distinguish
 * two different top-of-scale spans from each other for the S cutoff specifically.
 */
export function offensiveGrade(value: number, uncappedValue: number = value): Grade {
  if (offensiveSThreshold === null) {
    offensiveSThreshold =
      precomputedSThreshold('offense') ?? computeSThresholdByPlayerPeak((p) => computeUncappedOffensiveTalentBase(p));
  }
  return uncappedValue >= offensiveSThreshold ? 'S' : letterForValue(value);
}

/** Both pool-wide S cutoffs, computed live — for `scripts/buildPrecomputedTiers.ts` only (the
 * grade functions themselves read the precomputed values first in production builds). */
export function liveSThresholds(): { offense: number; defense: number } {
  return {
    offense: computeSThresholdByPlayerPeak((p) => computeUncappedOffensiveTalentBase(p)),
    defense: computeSThreshold(draftPool.map((p) => computeDefensiveTalentBase(p))),
  };
}

export function defensiveGrade(value: number): Grade {
  if (defensiveSThreshold === null) {
    defensiveSThreshold =
      precomputedSThreshold('defense') ?? computeSThreshold(draftPool.map((p) => computeDefensiveTalentBase(p)));
  }
  return value >= defensiveSThreshold ? 'S' : letterForDefensiveTalent(value);
}

/**
 * 2026-08-06, user's own ask: the same S-F letter-grade treatment O-TAL/D-TAL already get,
 * applied to portability — but split into offense/defense from the start rather than one
 * combined POR grade. A single blended number couldn't simultaneously satisfy "Chris Mullin/
 * Kyle Korver/Glen Rice shouldn't rate as high as Anunoby/Kawhi" (needs defense to swing a lot)
 * and "elite one-way shooters like Ray Allen/Reggie Miller should still reach S" (needs defense
 * to NOT swing much) — those are two different claims about one number. The combined
 * `computePortability`/`portabilityGrade` this replaced is gone entirely (removed the same
 * session, per explicit user request) — `portabilityCorrection.ts`'s small TAL bonus now
 * regresses against the average of these two split scores instead. Same "3 best in current pool"
 * dynamic S-cutoff as O-TAL/D-TAL, each computed independently from its own value distribution.
 */
let offensivePortabilitySThreshold: number | null = null;
let defensivePortabilitySThreshold: number | null = null;

/**
 * 2026-08-13, user-reported: O-POR's letter grades pile up hard at the bottom — 44.4% of the
 * whole pool reads F, vs. O-TAL's naturally well-spread 12.3% F on the exact same fixed
 * `letterForValue` bands. Root cause confirmed, not assumed: O-POR's own raw value distribution
 * is real but heavily right-skewed (median 43, p75 only 59), while O-TAL's is roughly even across
 * the same 0-100 range — the fixed bands (built assuming an O-TAL-shaped distribution) just
 * compress most of O-POR's real spread into D/F.
 *
 * Simplest fix tried first (explicit user ask, before reaching for a bigger rework): convert the
 * raw value to its percentile RANK in the real O-POR population before handing it to the
 * existing, completely unchanged `gradeForValue`/`letterForValue` machinery — same shared grading
 * function every other stat uses, just fed a differently-scaled input. Purely a display
 * transform: `computeOffensivePortability`'s own return value, and every real consumer of it
 * (`portabilityCorrection.ts`'s TAL-blend regression chief among them), is completely untouched —
 * only what letter this ONE badge shows changes. Scoped to O-POR alone; D-POR's own distribution
 * skews the opposite way (median rank 67, not flagged by the user) and O-TAL/D-TAL are already
 * healthy, so none of the three share this fix.
 */
let offensivePortabilitySortedValues: number[] | null = null; // sorted ascending, cached once

function percentileRank(value: number, sortedAscending: number[]): number {
  let lo = 0;
  let hi = sortedAscending.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedAscending[mid] <= value) lo = mid + 1;
    else hi = mid;
  }
  return (100 * lo) / sortedAscending.length;
}

function offensivePortabilityGrade(value: number): Grade {
  if (offensivePortabilitySortedValues === null) {
    offensivePortabilitySortedValues = draftPool.map((p) => computeOffensivePortability(p)).sort((a, b) => a - b);
  }
  if (offensivePortabilitySThreshold === null) {
    // Same "3rd-highest distinct raw value" cutoff as before, just re-expressed as a rank so it
    // still compares correctly against the rank-space value below.
    const rawSThreshold = computeSThreshold(offensivePortabilitySortedValues);
    offensivePortabilitySThreshold = percentileRank(rawSThreshold, offensivePortabilitySortedValues);
  }
  const rank = percentileRank(value, offensivePortabilitySortedValues);
  return gradeForValue(rank, offensivePortabilitySThreshold);
}

let defensivePortabilitySortedValues: number[] | null = null; // sorted ascending, cached once

/**
 * 2026-10-07, the scouting window (the user: "o-travels / d-travels, może połączyć w jedno
 * określenie?"): one "Portability" grade for players — the mean of the stretch's percentile in
 * the pool on offensive and on defensive portability, read on the usual letter scale. S only when
 * both halves are S. The engine still uses the two values separately.
 */
export function portabilityGrade(span: PlayerSpan): Grade {
  const made = precomputedLetter(span.id, 'portability');
  if (made) return made as Grade;
  const off = computeOffensivePortability(span);
  const def = computeDefensivePortability(span);
  if (offensivePortabilityGrade(off) === 'S' && defensivePortabilityGrade(def) === 'S') return 'S';
  if (offensivePortabilitySortedValues === null) {
    offensivePortabilitySortedValues = draftPool.map((p) => computeOffensivePortability(p)).sort((a, b) => a - b);
  }
  if (defensivePortabilitySortedValues === null) {
    defensivePortabilitySortedValues = draftPool.map((p) => computeDefensivePortability(p)).sort((a, b) => a - b);
  }
  const rank = (percentileRank(off, offensivePortabilitySortedValues) + percentileRank(def, defensivePortabilitySortedValues)) / 2;
  return letterForValue(rank);
}

function defensivePortabilityGrade(value: number): Grade {
  if (defensivePortabilitySThreshold === null) {
    defensivePortabilitySThreshold = computeSThreshold(draftPool.map((p) => computeDefensivePortability(p)));
  }
  return gradeForValue(value, defensivePortabilitySThreshold);
}

/**
 * 2026-09-14, user-reported live: the Team roster table's SPC/DUR columns used to show
 * `SpacingTierBadge`/`DurabilityTierBadge` — named-text pills ("Great shooter", "Unbreakable")
 * on their own bespoke palettes, distinct from the plain S-F `AtGrade` letters every other column
 * (Off/Def/O-POR/D-POR) already uses. Asked to fold onto the same S-F scale so the row reads as
 * one consistent language end to end, freeing the wide text-badge columns for a face-card portrait
 * instead. `SpacingTierBadge`/`DurabilityTierBadge` themselves are UNTOUCHED (still used by the
 * Draft tab's own player cards/peek modal, where the named tier is the more scannable read at a
 * glance) — these are new, separate functions for the one table that's switching formats.
 */
let spacingGradeSortedValues: number[] | null = null; // sorted ascending, cached once
let spacingGradeSThreshold: number | null = null;

/**
 * SPACING's raw 0-100 value is heavily right-skewed — measured (`scripts/_gradeCalibDiag.ts`, run
 * once and discarded): 61.7% of the real draft pool reads flat F under the plain `letterForValue`
 * bands, because those bands assume a TAL-shaped even spread and SPACING's own calibration
 * deliberately puts only the top ~3% of spans in its best named tiers (see spacing.ts's own
 * docstring). Same fix as `offensivePortabilityGrade` above, for the exact same reason: convert to
 * a percentile RANK in the real SPACING population first, then hand that to the same
 * `gradeForValue`/`letterForValue` machinery every other stat already shares.
 */
/**
 * The era-scaling cap's baseline reading of a span's REAL (non-era-scaled) shooting. Deliberately
 * the plain `letterForValue` bands, NOT the percentile-rank treatment `spacingGrade` itself uses
 * — percentile-ranking the raw value against the real pool was tried first and back-fired: most
 * of this archive predates the 3-point line or plays a non-shooting role, so raw scores are
 * skewed even harder toward zero than the era-scaled ones, and a real, modest shooter (Magic
 * Johnson's 1989-91, rawSPC 40) ranked ~B purely for clearing that zero-heavy floor — defeating
 * the whole point of a cap meant to bite. A flat read of the same 0-100 number every other TAL-
 * shaped stat already uses doesn't have that skew, and it's only ever a reference ceiling here,
 * never a displayed grade of its own.
 */
function rawSpacingGrade(span: PlayerSpan): Grade {
  return letterForValue(computeRawSpacing(span));
}

/**
 * 2026-09-23, user ("zbyt mocny shooting Magica - era scaling jest zbyt mocny... cap który
 * pozwoli tylko na +1 w ratingu"): era-scaled volume can carry a low-real-volume shooter (Magic
 * Johnson's 1988-90, 3.0 real 3PA/g at 35.6%) all the way to A+ off a ~5.5x scaling multiplier,
 * while his OWN real shooting judged fairly against other real shooters (`rawSpacingGrade`) reads
 * D+/D-. Same root complaint as `REAL_VOLUME_FLOOR_FOR_WALKING_GRAVITY` (spacing.ts) already
 * fixed for the single top tier — this generalizes it to the whole letter scale: era-scaling may
 * lift a span at most one letter tier above what its real volume alone earns, never further,
 * regardless of which tier that is. `span` is optional so any caller without one (there are none
 * today) still gets the plain era-scaled grade.
 */
/**
 * 2026-10-09, the user ("Stojakovic na tylko B?"): the cap above read the player's real volume as
 * well as his aim, so a real shooter of a low-volume era sat letters below where the engine itself
 * values him (Peja 2002-04: 100th percentile, B+; Reggie Miller 1993-95: C+; Nash: B-; across the
 * pool 3,797 spans at D-). Era scaling may credit volume, never accuracy: past the three-point line
 * the cap is the player's real 3P% (with real volume only for the top two letters).
 */
/** 2026-11-04, the user (Bowen 72 on 2.7 threes a game, "liczba prób"): a shooter who takes few
 * threes is not one a defense has to stay home on, so the volume caps the letter too. */
const LOW_VOLUME_SPACING = [
  [2, 'C+'],
  [3, 'B-'],
] as const;
function accuracySpacingCap(threePct: number, threePA: number): Grade {
  const volumeCap = LOW_VOLUME_SPACING.find(([attempts]) => threePA < attempts)?.[1];
  const accuracyCap = accuracyOnlySpacingCap(threePct, threePA);
  return volumeCap && gradeRank(volumeCap) < gradeRank(accuracyCap) ? volumeCap : accuracyCap;
}
function accuracyOnlySpacingCap(threePct: number, threePA: number): Grade {
  if (threePct >= 0.4 && threePA >= 5) return 'S';
  if (threePct >= 0.4 && threePA >= 3.5) return 'A+';
  if (threePct >= 0.38) return 'A-';
  if (threePct >= 0.36) return 'B+';
  if (threePct >= 0.34) return 'B-';
  if (threePct >= 0.32) return 'C+';
  return 'C-';
}

/** The card's spacing letter reads at least B: the bar a low-offense starter clears (rotation.ts). */
export const spacesTheFloor = (span: PlayerSpan): boolean => gradeRank(spacingGrade(computeSpacing(span), span)) >= gradeRank('B');

export function spacingGrade(value: number, span?: PlayerSpan): Grade {
  if (spacingGradeSortedValues === null) {
    spacingGradeSortedValues = draftPool.map((p) => computeSpacing(p)).sort((a, b) => a - b);
  }
  if (spacingGradeSThreshold === null) {
    const rawSThreshold = computeSThreshold(spacingGradeSortedValues);
    spacingGradeSThreshold = percentileRank(rawSThreshold, spacingGradeSortedValues);
  }
  const rank = percentileRank(value, spacingGradeSortedValues);
  const eraScaledGrade = gradeForValue(rank, spacingGradeSThreshold);
  if (!span) return eraScaledGrade;
  // 2026-11-11 (the user: "zdjąć limit dla graczy bez danych"): a window wholly before the line has
  // no three-point data at all, only the estimate the engine plays (hand list or statistical twins);
  // the card shows that number's letter instead of capping every pre-1980 shooter at D-.
  if (Math.max(...spanEndYears(span.spanLabel)) <= 1979) return eraScaledGrade;
  // With no threes at all after the line there is no aim to read: the old cap stays.
  const cap =
    Number(span.spanLabel.slice(0, 4)) >= 1979 && span.box.threePA > 0
      ? gradeRank(accuracySpacingCap(span.box.threePct ?? 0, span.box.threePA))
      : gradeRank(rawSpacingGrade(span)) + 1;
  return GRADE_ORDER[Math.min(gradeRank(eraScaledGrade), cap)];
}

let finishingGradeSortedValues: number[] | null = null; // sorted ascending, cached once
let finishingGradeSThreshold: number | null = null;

/**
 * FINISHING (finishing.ts) is graded like SPACING: percentile rank in the real pool first, then
 * the shared letter bands, so a letter means the same share of the pool on both.
 */
export function finishingGrade(value: number, span?: PlayerSpan): Grade {
  if (span && namedFinishingS(span, value)) return 'S';
  if (finishingGradeSortedValues === null) {
    finishingGradeSortedValues = draftPool.map((p) => computeFinishing(p)).sort((a, b) => a - b);
  }
  if (finishingGradeSThreshold === null) {
    finishingGradeSThreshold = percentileRank(computeSThreshold(finishingGradeSortedValues), finishingGradeSortedValues);
  }
  return gradeForValue(percentileRank(value, finishingGradeSortedValues), finishingGradeSThreshold);
}

/** The Finishing letter on the player's own card. */
export const finishingLetter = (span: PlayerSpan): Grade => (precomputedLetter(span.id, 'finishing') as Grade | undefined) ?? finishingGrade(computeFinishing(span), span);
/** The Durability letter on the player's own card. */
export const durabilityLetter = (span: PlayerSpan): Grade => (precomputedLetter(span.id, 'durability') as Grade | undefined) ?? durabilityGrade(computeDurability(span));

let durabilityGradeSThreshold: number | null = null;

/**
 * DURABILITY's raw value is the OPPOSITE skew from SPACING (measured the same way: p10 across the
 * real pool is already B- or better, median A-, and the bottom half of the S-F scale — C-/D+/D/D-
 * — sits essentially empty) — but unlike SPACING, this is not a calibration accident to correct.
 * `durability.ts`'s own docstring already litigated this exact tradeoff: DUR is a deliberate RAW
 * percentage, kept per explicit user direction specifically so it carries the real (era-biased)
 * signal instead of a flattened one. Percentile-ranking it here would quietly re-introduce the
 * flattening the raw-percentage redesign was choosing to avoid — so this reads straight off the
 * same `letterForValue` bands O-TAL/D-TAL use, no rank transform, same as those two.
 */
export function durabilityGrade(value: number): Grade {
  if (durabilityGradeSThreshold === null) {
    durabilityGradeSThreshold = computeSThreshold(draftPool.map((p) => computeDurability(p)));
  }
  return gradeForValue(value, durabilityGradeSThreshold);
}

/**
 * Named-tier display for the overall TAL rating, on the same "purely presentational" footing as
 * the letter grades above — the user's own bands (2026-07-30), asked to render as coloured pills
 * like SPACING's shooter tags rather than plain letters, since TAL is the headline number.
 *
 * The 94-point overlap in the user's own spec ("Legend 94+" and "MVP 94-88" both claim
 * 94) is resolved by checking floors ascending and letting the highest one win ties — same
 * pattern as `spacing.ts`/`durability.ts`'s tier floors, so 94 lands in Legend and MVP is
 * effectively 88-93.
 */
export type OverallTier =
  | 'GOAT'
  | 'Legend'
  | 'MVP'
  | 'All-NBA'
  | 'All-star'
  | 'Starter'
  | 'Sixth Man'
  | 'Role Player'
  | 'Bench Warmer'
  | 'Cigarette Butt';

const OVERALL_TIER_FLOORS: ReadonlyArray<readonly [number, OverallTier]> = [
  [0, 'Cigarette Butt'],
  // 2026-11-04, the user (30-minute starters of playoff teams read "Bench Warmer": "to przesada"):
  // 40 -> 35 and 50 -> 45 — a rotation player at about the league average reads Role Player.
  [35, 'Bench Warmer'],
  [45, 'Role Player'],
  [60, 'Starter'],
  [70, 'All-star'],
  [80, 'All-NBA'],
  [88, 'MVP'],
  // 2026-09-26, the user ("za dużo graczy w greatest peak"): 94 -> 96; MVP is now 88-95.
  [96, 'Legend'],
];

function overallTier(value: number): OverallTier {
  let tier: OverallTier = 'Cigarette Butt';
  for (const [floor, named] of OVERALL_TIER_FLOORS) {
    if (value >= floor) tier = named;
  }
  return tier;
}

/**
 * 2026-08-05, user's own hand-graded calibration batch: a big raw TAL number without a matching
 * real O/D letter grade (or, at guard, enough shot volume to have actually carried an offensive
 * role) shouldn't get to claim the top tier NAMES even when the underlying number technically
 * clears that tier's floor — John Stockton (PG, O-TAL grade below A-) reading as "MVP" alongside
 * genuine two-way engines was the motivating case. Same "purely presentational" footing as the
 * rest of this file: this caps the DISPLAYED tier only, never the TAL number itself, so draft
 * value/sorting/scoring are completely untouched — a capped player still drafts and scores
 * exactly as their real TAL says, they just don't get to wear a tier badge their O/D profile
 * doesn't back up. Position-specific because the user's own rules are: a PG's case for MVP+ rests
 * on real half-court shot creation (grade + volume), an SG's case for the top tier specifically
 * rests on true two-way value (offense-only volume scorers cap below "Legend"), etc.
 * Every rule caps *downward only* — never raises a tier above what raw TAL already earned.
 *
 * 2026-08-07: a same-day batch of position-specific refinements to these rules (PG/SG/SF/C, plus
 * a matching TAL/O-TAL formula batch) was tried and then explicitly reverted by the user the same
 * session — the refinements kept cascading into new problems in other positions faster than they
 * fixed the one being reported (an O-TAL usage-scale fix aimed at PG ended up re-inflating SF/PF/C
 * players past tier gates calibrated earlier the same day). Rolled back to this original,
 * 2026-08-05/06 version rather than keep patching forward. If PG tier crowding gets revisited,
 * start from a full population audit (which spans cluster where and why) before touching any
 * single rule again — the reverted session's own transcript is the record of what was tried.
 */
const GRADE_ORDER: Grade[] = ['F', 'D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S'];
export function gradeRank(g: Grade): number {
  return GRADE_ORDER.indexOf(g);
}
function gradeAtLeast(g: Grade, min: Grade): boolean {
  return gradeRank(g) >= gradeRank(min);
}

const TIER_ORDER: OverallTier[] = [
  'Cigarette Butt',
  'Bench Warmer',
  'Role Player',
  'Sixth Man',
  'Starter',
  'All-star',
  'All-NBA',
  'MVP',
  'Legend',
  'GOAT',
];
/**
 * Exported (2026-08-08, user's v0.2 rating batch) so UI sort comparators can break ties on the
 * TIER, not just the raw number — `displayTalentForSpan`'s own number is capped at each tier's
 * ceiling (`tierCeiling`), and GOAT specifically has no ceiling of its own (`tierCeiling('GOAT')`
 * is `Infinity`), so a GOAT-tier span and a merely-Greatest-Peak span can land on the EXACT SAME
 * displayed number (both 98, say) with nothing in the number itself distinguishing them. Found via
 * LeBron (GOAT, 98) sorting BELOW Larry Bird (Legend, 98) in the draft pool list — the sort
 * only compared the tied number, so array order (not rank) decided who showed first. See
 * `DraftBoard.tsx`'s own sort comparator for the fix.
 */
export function tierRank(t: OverallTier): number {
  return TIER_ORDER.indexOf(t);
}
function stricterTier(a: OverallTier, b: OverallTier): OverallTier {
  return tierRank(a) <= tierRank(b) ? a : b;
}

/** Low-volume floor for the guard-specific FGA gates below — under this, "the offense even
 * came through them" is itself in question, independent of how efficient the shots they did
 * take were. */
const TIER_GATE_LOW_FGA = 10;

/** User's explicit follow-up narrowing the PG archetype rule's own entry point (below) further
 * than the original "below All-NBA" scope — see that rule's own call-site docstring for the
 * full history ("zróbmy że powyżej 75 TAL nie robimy sixth mana, zmniejszmy też próg wejścia"). */
const PG_ARCHETYPE_ENTRY_TAL_CEILING = 75;
/** Real, already-established thresholds for the user's PG shooter/playmaker/defense archetype
 * ask — see `overallTierForSpan`'s own call-site docstring for the full derivation. */
const PG_ARCHETYPE_SHOOTER_SPACING_FLOOR = 65;
const PG_ARCHETYPE_PLAYMAKER_APG_FLOOR = 6.0;
const PG_ARCHETYPE_DEFENSE_DTAL_FLOOR = 55;
/** A PG grading below this on offense (`letterForValue`) is treated as genuinely offense-limited
 * for the defense-only All-NBA cap in `overallTierForSpan` — 'B-' = O-TAL < 70. */
const PG_DEFENSE_ONLY_OTAL_FLOOR: Grade = 'B-';
/** 2026-08-31, user-reported (Mike James 2004-06, and the same batch's spacing-cliff fix): the
 * "shooter, not-quite-a-playmaker, weak defense" branch labels a span "Bench Warmer" ("shit
 * player") — right for a genuine empty spot-up guard, wrong for a real 20-ppg lead scorer whose
 * assists just miss 6.0 (Damian Lillard 2013-15 O-TAL 69 / apg 5.9, Mike James's own fluke year
 * O-TAL 67). A span with a real offensive engine isn't a "shit player" regardless of the other two
 * factors — at this O-TAL it drops one tier less far (Sixth Man, not Bench Warmer). */
const PG_ARCHETYPE_REAL_SCORER_OTAL = 64;
/** How many tiers the PG archetype rule may lower a span below its otherwise-capped tier. */
const PG_ARCHETYPE_MAX_TIER_DROP = 1;

/** Position-specific downward tier caps, applied ascending so a player can trip more than one
 * (the most restrictive wins — see `stricterTier` fold below). Every threshold reuses the exact
 * letter-grade bands `offensiveGrade`/`defensiveGrade` already display, so the rule reads the
 * same way the user specified it ("PG below A- can't be MVP") rather than a re-derived number. */
/**
 * 2026-08-08, user's explicit, direct ask: Harden's 2018-20 span (his real 35.3 ppg MVP season,
 * O-TAL A+/106 uncapped after the SG position fix earlier this session) reaches "Legend"
 * — a single, named span exception, matching this project's existing `GOAT_NAMES` precedent
 * (below) for "the user explicitly wants this exact display outcome, not a formula fix."
 * Deliberately does NOT touch the O-TAL grade itself (stays honest A+, not faked to S) — this
 * bypasses only the ONE literal-S/two-way tier-cap gate below, the same shape as `GOAT_NAMES`
 * bypassing the tier ceiling rather than inventing a fake underlying number. His real defense
 * (DTAL 62) doesn't clear the two-way bar, and his O-TAL doesn't clear the pool's own S bar
 * (119, effectively Jokić alone) — asked for directly, not derived from any formula reasoning,
 * so scoped to this exact (player, span) pair only, not a pattern to extend without being asked
 * again (same warning `GOAT_NAMES` carries).
 */
// 2026-09-25, user: Harden's 2015-onward spans are now primary PG (players.ts POSITION_OVERRIDES)
// and his 2018-20 span was explicitly moved back to MVP 92 like the rest of his peak — the entry
// was removed. The mechanism stays for a future explicit ask.






/**
 * 2026-09-02, user batch feedback ("Tatum 84, powinien być 87"): the span the browse-list header
 * shows for Tatum is 2020-22 at eff 84, but his real peak — 2021-23 (the 2022 Finals run,
 * All-NBA 1st) — has raw `computeTalent` 96 that `tierCaps`' SF "needs an A-tier grade on at
 * least one side for MVP+" rule (his own grades are B+ offense / B- defense) folds to All-NBA,
 * and `applyGradeCeiling` then compresses 96 hard against All-NBA's 87 ceiling down to 83. Every
 * other tool over/under-shoots: a `NAMED_TIER_RAISES` -> MVP lands him at 90 (`applyGradeCeiling`
 * to the MVP ceiling), a `talent.ts` `NAMED_TAL_PENALTY`-style raw bump does nothing (the tier
 * cap re-compresses it), and relaxing the SF cap itself moves a validated wing population.
 *
 * `NAMED_DISPLAY_TAL` sets the final displayed/effective number directly for a named span,
 * post-everything — the last resort when the span's raw is fine, its badge is fine, but the
 * cap + `applyGradeCeiling` interaction produces a number the user disagrees with. Tatum 2021-23
 * -> 87 (top of the All-NBA band, so badge and number stay consistent). Does not touch
 * `computeTalent` (raw stays 96) or `overallTierForSpan` (badge stays All-NBA); flows to
 * `effectiveTalent` and thus gameplay. Not in TAYLOR_TOP10 / GOAT-40 — anchors unaffected.
 */
const NAMED_DISPLAY_TAL: ReadonlyMap<string, number> = new Map(
  // 2026-09-27, engine audit: Jayson Tatum's two entries removed — both spans read 87 without them.
  [
    { name: 'Karl Malone', spanLabel: '1993-95', tal: 93 },
    { name: 'Karl Malone', spanLabel: '1989-91', tal: 93 },
    { name: 'Karl Malone', spanLabel: '1988-90', tal: 93 },
    { name: 'Joel Embiid', spanLabel: '2020-22', tal: 93 },
    { name: 'Clyde Drexler', spanLabel: '1991-93', tal: 87 },
    { name: 'Clyde Drexler', spanLabel: '1986-88', tal: 87 },
    { name: 'Clyde Drexler', spanLabel: '1988-90', tal: 87 },
    { name: 'Clyde Drexler', spanLabel: '1987-89', tal: 87 },
    { name: 'Clyde Drexler', spanLabel: '1989-91', tal: 87 },
    { name: 'Clyde Drexler', spanLabel: '1990-92', tal: 87 },
    // 2026-09-25, user ("Draymond, Towns, Ingles za wysoko" — all three drafted far above their
    // standing: Draymond ~30th, Ingles ~45th on average). Matching `NAMED_TIER_DOWNCAPS` entries.
    { name: 'Draymond Green', spanLabel: '2015-17', tal: 82 },
    { name: 'Draymond Green', spanLabel: '2014-16', tal: 81 },
    { name: 'Draymond Green', spanLabel: '2016-18', tal: 80 },
    { name: 'Draymond Green', spanLabel: '2017-19', tal: 78 },
    { name: 'Jerry West', spanLabel: '1971-73', tal: 90 },
    // Ray Allen 2000-02 (the user, 2026-09-16: "Drexler i Ray Allen -> All-NBA"); also steadies 2001-03 through smoothing.
    { name: 'Ray Allen', spanLabel: '2000-02', tal: 87 },
  ].map((e) => [`${normalizePlayerName(e.name)}|${e.spanLabel}`, e.tal] as const),
);

function namedDisplayTal(playerName?: string, spanLabel?: string): number | undefined {
  if (!playerName || !spanLabel) return undefined;
  return NAMED_DISPLAY_TAL.get(`${normalizePlayerName(playerName)}|${spanLabel}`);
}

/**
 * 2026-08-19, user's explicit ask ("make klay all-nba"), direct follow-up on the off-ball-
 * archetype usage-penalty fix (talent.ts) shipped the same day. That fix genuinely raised Klay
 * Thompson's raw TAL (his best span, 2015-17, went from a penalized number up to a real 78) — but
 * 78 still sits 2 points under the All-NBA floor (80), so no amount of cap-bypassing reaches it:
 * unlike `NAMED_TIER_DOWNCAPS` above, this isn't a cap being wrongly strict, it's the BASE tier
 * ladder itself (`overallTier`) reading the real number honestly. Caps only ever lower a tier from
 * that base (this function's own established rule, same one `GOAT_NAMES` below is the sole
 * documented exception to) — raising one requires a genuine override, not a cap adjustment.
 *
 * Same shape as `GOAT_NAMES`: a named, single-span exception because the user explicitly wants
 * this exact display outcome, not a formula fix — a general "off-ball shooters get an extra tier
 * boost" rule wasn't asked for and would need the same kind of full blast-radius check the
 * rejected general PG downcap rule (see `NAMED_TIER_DOWNCAPS`'s own McCollum entry above) already
 * demonstrated is necessary before touching anything pool-wide. Unlike `GOAT_NAMES`, this doesn't
 * require already having earned a real tier first — it's a direct override, so `displayTalentForSpan`
 * is also taught about it (see its own docstring) so the badge and the number stay in agreement.
 */
const NAMED_TIER_RAISES: ReadonlyMap<string, OverallTier> = new Map(
  // 2026-09-27, engine audit: Klay Thompson, Kobe Bryant, Tracy McGrady, Christian Laettner and
  // Shawn Kemp removed — the engine now lands each of them on the same tier without a raise.
  // Second pass the same day: Larry Nance 1983-85 and Jerry West 1971-73 (West's MVP now comes
  // from the user's tier table, `userTierCalibration.ts`).
  [
    // 2026-08-31, user's SG-cap review: the SG `!gradeAtLeast(dtalGrade, 'C') && !A+ offense ->
    // All-star` rule (built to cap modern empty-volume scorers like Zach LaVine 2020-22) also
    // dumps two genuine peak-scoring seasons — Kobe 2004-06 (35.4 ppg, O A/92, real 1st-team
    // All-NBA 2006) and T-Mac 2002-04 (32 ppg, O A/94, real 1st-team All-NBA 2002/03) — all the
    // way to All-star on their weak defense. Loosening the rule's A+ bar to A re-frees LaVine
    // (also O A/94), so a named raise to the tier they actually earned instead. Not MVP — that
    // still wants real two-way value they don't have; All-NBA matches the real award.
    // 2026-09-01, PF audit follow-up to the reference-data trim fix: `realValueFloor.ts`'s
    // sustained-real-value floor requires `rv.isModernEra` (real DARKO coverage, ~1997+), which
    // exists because pre-DARKO plus-minus data was assumed too thin to trust. But these three
    // spans use `bpm2-fallback`/pre-DARKO `measured-blend` sourced real data (the same trim that
    // fixed Jim Jackson/Jamison/Griffith) showing a genuine sustained signal well past the floor's
    // own 3.5 Starter bar (Laettner 3.67, Nance 3.66, Kemp 3.58 - Kemp's span also has a real
    // in-window All-NBA selection) that the era gate blocks outright. Tried lifting the gate
    // itself first and rejected it on blast radius: 47 spans move, reaching back to Cousy/Schayes/
    // Bill Russell/Oscar Robertson - clearly not scoped to the PF gap being fixed here, touches
    // Taylor/GOAT-validated eras. Three narrow named raises instead, same shape as Klay/Kobe/
    // T-Mac above - each one individually verified past the floor's real threshold, not a rule.
    // 2026-09-01, PF audit: Elvin Hayes 1972-74 (both seasons real All-NBA 2nd team) reads Bench
    // Warmer / TAL 43 purely because the NBA didn't record blocks until 1973-74. His own adjacent,
    // 2/3-overlapping 1973-75 span (also All-NBA both years, same player, same skills) lands
    // All-star / TAL 82 — the entire ~22-point `computeDefensiveImpact` gap between them is the
    // `(steals+blocks)*4.5` term appearing. `maximumDefenseBonus`'s pre-stocks widening exists for
    // exactly this but is gated on `computeDefensiveImpact > 15`, which Hayes barely clears (15.4,
    // rebounding-only) because his defensive value was blocks, not rebounds — a real gap in that
    // mechanism, but widening the gate is a pool-wide blast. Named raise to the tier his
    // mechanically-luckier neighbouring span already earned; not All-NBA (our gate wants the
    // offense his real .473 TS genuinely lacked, even as the league voted him All-NBA on volume).
    { name: 'Elvin Hayes', spanLabel: '1972-74', tier: 'All-star' as OverallTier },
    // 2026-09-01, SG audit: George Gervin's 1979-84 scoring peak reads Role Player across four
    // straight spans despite being 4x scoring champion / 5x consecutive All-NBA 1st team, with a
    // still-positive blendedRealValue (2.2-2.3 in 1979-82). The cause is real — both his box stocks
    // (1.7/1.2 -> 1.1/0.6 spg/bpg) and BPM2 (-0.25 -> -1.7) agree his defense genuinely declined
    // with age and rising offensive load — but the 0.4 defense weight in the TAL blend then drops
    // a historically elite one-way scorer below the All-star floor entirely. Mirror image of the
    // Monta Ellis / Jason Terry overrate downcaps above (empty volume READING All-star); this is
    // real volume with real positive value reading Role Player. Raised to All-star, not All-NBA
    // (his own 1977-79 span, with the defense still intact, is the All-NBA one) — the decline was
    // real, just not a Role-Player one for a 33-ppg 5x-1st-team peak.
    { name: 'George Gervin', spanLabel: '1979-81', tier: 'All-star' as OverallTier },
    { name: 'George Gervin', spanLabel: '1980-82', tier: 'All-star' as OverallTier },
    { name: 'George Gervin', spanLabel: '1981-83', tier: 'All-star' as OverallTier },
    { name: 'George Gervin', spanLabel: '1982-84', tier: 'All-star' as OverallTier },
    // 2026-09-24, user ("Reggie Miller jest niedoceniony", dislikes the cascade to Sixth Man): the
    // star-gate ridge cap (`EXEMPT_RIDGE_*`, talent.ts) lowered these spans' no-bridge TAL below
    // `SIXTH_MAN_TAL_CEILING` (80), which flipped the box-gate Sixth Man relabel on for three
    // starting shooting guards that read All-star before the cap. Restores the pre-cap tier only;
    // the numbers stay where the cap put them.
    { name: 'Reggie Miller', spanLabel: '1999-01', tier: 'All-star' as OverallTier },
    { name: 'Reggie Miller', spanLabel: '2000-02', tier: 'All-star' as OverallTier },
  ].map((e) => [`${normalizePlayerName(e.name)}|${e.spanLabel}`, e.tier]),
);

function namedTierRaise(playerName?: string, spanLabel?: string): OverallTier | undefined {
  if (!playerName || !spanLabel) return undefined;
  return NAMED_TIER_RAISES.get(`${normalizePlayerName(playerName)}|${spanLabel}`);
}

function tierCaps(
  position: Position,
  otalGrade: Grade,
  dtalGrade: Grade,
  fga: number,
  namedTierException: boolean = false,
  otal: number = 0,
  cp3TwoWayExempt: boolean = false,
): OverallTier[] {
  const caps: OverallTier[] = [];
  switch (position) {
    case 'PG': {
      // Real half-court shot creation (grade + volume) is the PG case for MVP+; missing either
      // caps at All-NBA. A weak offensive grade on top of that caps much lower, at Starter.
      //
      // 2026-08-08, user-reported: Mike Conley's headline span (2011-13, TAL73, DTAL88/A-) reads
      // as merely "Starter" — root-caused to this exact Starter cap having NO two-way exemption
      // at all, unlike SG's/C's equivalent cap one tier up (`sgTwoWayElite`/`cTwoWayElite` below).
      // A truly elite defender (A- or better) covers for a below-average offense the same way
      // this project already lets elite defense cover for offense everywhere else — added the
      // same shape of bypass. Checked blast radius first (`scripts/_checkPgTwoWayExemptionBlast.ts`,
      // deleted after use): 36 of 1121 PG spans clear the DTAL>=A- floor while failing the OTAL
      // floor — a real, coherent population of legitimately elite defensive point guards (Payton,
      // Kidd, Blaylock, Rondo, Holiday, Marcus Smart, Conley, Ben Simmons...), not a broad
      // giveaway; most sit at low-to-mid raw TAL, so the base tier from raw TAL alone (not this
      // cap) is still what actually decides most of their final result — this only stops the cap
      // from artificially dragging down the handful whose TAL is otherwise high enough to clear
      // Starter on its own.
      const pgDefenseCarriesStarterCap = gradeAtLeast(dtalGrade, 'A-');
      // 2026-08-19, user-reported ("dlaczego pokazuje 83 jeśli jego TAL jest 96"): `talent.ts`'s
      // own CP3 two-way exemption already uncaps `computeTalent` itself for these seasons (real
      // TAL 95-96, not compressed) — this cap independently re-capped the DISPLAYED badge at
      // All-NBA with no matching exemption, so the badge and the real number disagreed. Passing
      // the same `isCP3TwoWayExempt` check through from the caller closes that gap instead of
      // adding a second, drifting copy of the same rule.
      if ((!gradeAtLeast(otalGrade, 'A-') || fga < TIER_GATE_LOW_FGA) && !cp3TwoWayExempt) caps.push('All-NBA');
      if (!gradeAtLeast(otalGrade, 'C+') && !pgDefenseCarriesStarterCap) caps.push('Starter');
      // 2026-08-05 follow-up: a genuinely bad defender (below C-) with only an ordinary (not
      // truly elite) offensive peak doesn't have the profile for MVP either — a real top-of-scale
      // offense is its own exemption, same shape as SG's below. Gated on A+ rather than strictly
      // 'S' — S is a *relative* cutoff (3rd-best in the current pool) that can drift as other
      // formula changes move the pool around, so pinning an exemption to it exactly is fragile;
      // A+ (a fixed 95+ floor) reads the same "truly elite" intent without that fragility.
      if (!gradeAtLeast(dtalGrade, 'C-') && !gradeAtLeast(otalGrade, 'A+')) caps.push('All-NBA');
      // 2026-08-19, user's explicit PG shooter/playmaker/defense archetype ask: handled in
      // `overallTierForSpan` (after this function's own caps are folded), not here — it needs to
      // gate on the tier AFTER these caps apply, which isn't known yet at this point in the call.
      // See that function's own docstring for the full rule and why it's gated post-fold.
      break;
    }
    case 'SG': {
      // 2026-08-05: threshold for the two-way bypass below — user's own follow-up named both
      // Harden (A+) and McGrady (A-) as cases that should clear it, so A- (not A+) is the real
      // bar: a genuinely elite offensive grade on its own, regardless of exactly how far into
      // the A-tier it reaches.
      const otalIsElite = gradeAtLeast(otalGrade, 'A-');
      // "Legend" specifically requires real two-way volume, not just one elite side —
      // unchanged even for an S-grade offense, which only guarantees MVP (see below), not the
      // top tier.
      if (!gradeAtLeast(otalGrade, 'B+')) caps.push('MVP');
      // 2026-08-13, user-reported: Zach LaVine's 2020-22 peak (OTAL A/94, DTAL F/25) displayed as
      // "MVP" — raw TAL (89) never even reached the "Legend" floor (94) on its own, so the
      // old version of this rule (below, capping only at MVP) was a dead cap for him: it can only
      // ever stop a player from reaching "Legend", and he was never going to get there
      // regardless. The real ask was a genuinely lower ceiling — All-star, not MVP — for an SG
      // with unconfirmed/bad defense (DTAL<C), same shape as the twoWay All-star cap below but
      // independent of it (that one exempts on OTAL>=A-; this one demands a literal A+, checked
      // directly against Ray Allen's whole career: only his two true A+-offense spans (2000-02,
      // 1999-01) keep their real tier — his other four All-NBA-raw A/A- spans drop to All-star
      // too, confirmed as the intended shape, not a side effect). Full-pool blast radius checked
      // before shipping: this is the literal replacement of the old `caps.push('MVP')` line, not
      // an addition — the old rule never fired without this one also firing on the same
      // condition, so there's no case where keeping both would matter.
      const otalIsTrulyElite = gradeAtLeast(otalGrade, 'A+');
      if (!gradeAtLeast(dtalGrade, 'C') && !otalIsTrulyElite) caps.push('All-star');
      // All-NBA requires genuine two-way value: strong on one end AND at least good on the
      // other, either direction — an offense-only or defense-only case caps at All-star.
      // 2026-08-05 follow-up: this was catching real offensive engines too hard (Harden, A+
      // O-TAL, still fell to All-star on a weak D-TAL) — a truly elite (A+) offense alone now
      // guarantees at least MVP, bypassing just this one cap (the MVP-blocking rules above still
      // apply normally, so a merely-good defense still keeps him out of "Legend").
      const twoWay =
        (gradeAtLeast(otalGrade, 'B+') && gradeAtLeast(dtalGrade, 'B-')) ||
        (gradeAtLeast(otalGrade, 'B-') && gradeAtLeast(dtalGrade, 'B+'));
      if (!twoWay && !otalIsElite) caps.push('All-star');
      if (fga < TIER_GATE_LOW_FGA) caps.push('Starter');
      // 2026-08-06: "Legend" for an SG specifically requires a true top-of-scale (S)
      // offensive grade — even a two-way A- guard doesn't have the case for the very top tier,
      // just MVP. Literal `=== 'S'` (not `gradeAtLeast(..., 'A+')` like the PG exemptions above)
      // is intentional here: this is the defining bar for the rule, not a fragile secondary
      // exemption riding on top of another cap, so it should track the same dynamic "3 best in
      // the pool" S actually means everywhere else it's displayed.
      //
      // 2026-08-08, user's v0.2 rating batch: Kobe and Wade were missing from Greatest Peak
      // entirely — both are genuine two-way greats (Kobe 2002-04: A offense/B defense; Wade
      // 2008-10: A offense/A- defense) whose real offensive peak (A/A-, 88-93) never quite
      // reaches the literal-S bar this rule demands, unlike a pure offensive engine (Harden).
      // Added a second path: real two-way excellence (OTAL >= A- AND DTAL >= B) also clears the
      // gate, on the same reasoning the All-NBA rule above already uses one tier down. Checked
      // the full pool blast radius first (`scripts/_v02_sg_exemption_audit.ts`, deleted after
      // use): only Kobe/Wade/Magic Johnson (SG-tagged spans) actually clear the underlying TAL>=94
      // floor this exemption would matter for — Manu Ginóbili and Kobe/Wade's lesser spans also
      // technically clear the grade bars but sit well below 94 raw, so the cap removal has no
      // practical effect on them (caps only ever lower a tier, never raise one past the real
      // numeric floor). Harden correctly stays excluded either way — his DTAL never clears B on
      // any span.
      const sgTwoWayElite = gradeAtLeast(otalGrade, 'A-') && gradeAtLeast(dtalGrade, 'B');
      if (otalGrade !== 'S' && !sgTwoWayElite && !namedTierException) caps.push('MVP');
      break;
    }
    case 'SF':
      // 2026-08-05, replaces the earlier OTAL-only version: needs a real A-tier grade (A- or
      // better) on AT LEAST ONE side, offense or defense, to clear All-NBA — a merely-good
      // all-around profile with no standout side doesn't have the case for MVP+.
      if (!gradeAtLeast(otalGrade, 'A-') && !gradeAtLeast(dtalGrade, 'A-')) caps.push('All-NBA');
      // 2026-08-31, user-reported (real examples: Kirilenko 2002-04/2004-06/2005-07, Metta World
      // Peace 2005-09, Shawn Marion 2001-03/2002-04/2006-08, Gerald Wallace 2008-10 — all reading
      // All-NBA at TAL 81-91). The rule above only stops elite-D-alone from reaching MVP+; nothing
      // stopped it from clearing All-NBA outright with a genuinely weak offense (grades as low as
      // D+/F), unlike every other position's equivalent — PG needs real A- offense for All-NBA+
      // with no defense escape at all; PF already caps below C+ offense straight to All-star. A
      // real elite-two-way wing (B- offense or better, alongside A- defense) is untouched; a
      // wing carried ENTIRELY by defense with no functional offensive floor is not an All-NBA
      // case. Measured before shipping: 43 of 1279 SF spans (3.4%) affected, all below B- offense
      // with A-+ defense — display-only, does not touch TAL/sorting/scoring.
      if (gradeAtLeast(dtalGrade, 'A-') && !gradeAtLeast(otalGrade, 'B-')) caps.push('All-star');
      break;
    case 'PF': {
      if (!gradeAtLeast(otalGrade, 'C+')) caps.push('All-star');
      // 2026-09-25, user ("Draymond zdecydowanie za wysoko"): PF had no gate above All-star, so an
      // offense grade crossing C+ (Draymond Green 2015-17, O-TAL 64 -> 68 after the every-position
      // playmaking bonus) jumped the badge from All-NBA straight to Legend. MVP and above
      // now need at least a B- offense, whatever the defense: Kevin Garnett 2006-08 and Anthony
      // Davis 2019-21 (both B-) keep MVP; Draymond's defense-first peak tops out at All-NBA.
      if (!gradeAtLeast(otalGrade, 'B-')) caps.push('All-NBA');
      break;
    }
    case 'C': {
      // 2026-08-05: "Legend" needs real A- offense — Robinson/Olajuwon-type exception for
      // a true S-grade defense (an elite-enough anchor overrides the offensive requirement
      // entirely — not those two players by name, anyone whose defense actually reaches S clears
      // it the same way). The exception has to waive BOTH offense-gated caps below, not just the
      // Greatest-peak one — otherwise the weaker "MVP needs B-" cap still fires on its own and
      // quietly drags an S-defense anchor down to All-NBA instead of the intended Legend.
      //
      // 2026-08-08, user's v0.2 rating batch, two follow-ups:
      // - Dwight Howard was stuck at All-NBA (real DTAL 95, a true A+ anchor, but short of the
      //   dynamic S threshold which currently sits at 98) and the ask was specifically MVP tier,
      //   not Legend — relaxed literal-S to a fixed A+ (>=95) for the All-NBA->MVP gate
      //   ONLY (same "S is a fragile relative cutoff, A+ reads the same elite intent" reasoning as
      //   the PG defense-cap exemption earlier this batch), deliberately NOT for the MVP->Greatest
      //   peak gate — Howard's real offense (C+, 67) is meaningfully weaker than every other real
      //   member of that literal-S club (Hakeem/Robinson/Kareem all B or better), so letting him
      //   ride pure defense all the way to Legend would overshoot what was actually asked
      //   and dilute what that top tier is supposed to mean. Checked directly: with the Greatest-
      //   peak gate left at literal S, Howard lands exactly at MVP as requested.
      // - Wembanyama (OTAL B/78, DTAL A/93) still doesn't clear A+ defense OR A- offense on his
      //   own, but IS a genuine two-way anchor — added a second, narrower bypass (OTAL>=B AND
      //   DTAL>=A) for the MVP->Greatest-peak gate specifically, mirroring the SG two-way path
      //   above. Checked the blast radius first (`scripts/_v02_c_exemption_audit.ts`, deleted
      //   after use): only Hakeem/Robinson/Kareem/Wemby clear it — all genuine two-way anchors,
      //   and the first three already reach Legend via other spans regardless, so Wemby is
      //   the real beneficiary, not a new blanket relaxation.
      const dtalIsS = dtalGrade === 'S';
      const cTwoWayElite = gradeAtLeast(otalGrade, 'B') && gradeAtLeast(dtalGrade, 'A');
      if (!gradeAtLeast(otalGrade, 'A-') && !dtalIsS && !cTwoWayElite) caps.push('MVP');
      // 2026-08-14, user-reported (post the `aiDrafter.ts` tier-cap wiring, `displayTalentForSpan`
      // now feeding the AI's own valuation, not just a UI badge): this All-NBA gate's own defense
      // bypass used to be pinned to literal A+ (>=95, the same Howard-era 2026-08-08 threshold the
      // MVP->Greatest-peak gate above still uses on `dtalIsS`/`cTwoWayElite`), while Tim Duncan's
      // real defensive ceiling across his whole career tops out at 94 (A) — one point short — so
      // his declining-offense/elite-defense spans (2003-05 raw MVP-tier TAL 93, 2005-07 raw 89) got
      // capped to All-NBA even though he's as clear a "genuinely elite anchor" case as this bypass
      // is meant to catch. Relaxed to A (>=90) for THIS gate specifically — deliberately NOT
      // touching the MVP->Greatest-peak gate above, which keeps its own literal-A+/S bar.
      const dtalEliteForAllNbaGate = gradeAtLeast(dtalGrade, 'A');
      if (!gradeAtLeast(otalGrade, 'B-') && !dtalEliteForAllNbaGate) caps.push('All-NBA');
      // 2026-08-05 follow-up: a center with neither side reaching a real B+ doesn't have a
      // standout case for MVP+ either, even if their OTAL alone still clears the B- floor above —
      // caught DeMarcus Cousins (2016-18: OTAL B/77, DTAL C/60 — decent both ways, elite at
      // neither) sitting at MVP with no individually strong trait backing it up.
      if (!gradeAtLeast(otalGrade, 'B+') && !gradeAtLeast(dtalGrade, 'B+')) caps.push('All-NBA');
      // 2026-08-13, user-reported: Domantas Sabonis's 2022-24 peak (OTAL A+/95, DTAL F/18)
      // displayed All-NBA untouched by any rule above — every one of them is offense-gated (only
      // fires when OTAL fails some floor), and his OTAL clears all three outright. Unlike PG
      // above, C never had an independent defense floor at all. Mirrors PG's own
      // `!gradeAtLeast(dtalGrade,'C-') && !gradeAtLeast(otalGrade,'A+') -> cap All-NBA` shape, but
      // PG's A+ bypass would be a no-op here — Sabonis's OTAL grade IS A+, so an A+-gated
      // exemption leaves him exactly as untouched as before.
      //
      // First shipped gated on literal S (dynamic "3 best in the pool" cutoff) instead of A+ —
      // caught in blast-radius review before shipping: Nikola Jokić's OTAL is clamped at the
      // scale's hard ceiling (100, `computeOffensiveTalent`'s own `Math.min(100, ...)`) on 5 real
      // spans, but only SOME of those get graded literal S vs A+ depending on which other spans
      // happen to occupy the pool's dynamic top-3 that round — the exact "S is a fragile relative
      // cutoff" problem this file's own PG/Howard comments already warn about, here catching two
      // of Jokić's spans (2019-21, 2020-22) into an unintended "Legend" -> "All-NBA" drop
      // for no real reason tied to his actual offense. Fixed by testing the raw, hard-clamped
      // OTAL number instead of its letter grade — `otal >= 100` is an absolute scale-ceiling
      // fact, not a relative rank, so it can't flicker between spans of identical real quality.
      // Checked directly across the whole C pool before shipping: OTAL>=100 belongs to Jokić (5
      // spans) alone among anyone this cap could otherwise reach; Sabonis peaks at 95, Embiid at
      // 99 — both still correctly capped.
      if (!gradeAtLeast(dtalGrade, 'C-') && otal < 100) caps.push('All-NBA');
      break;
    }
  }
  return caps;
}

export interface TierGateContext {
  position: Position;
  tal: number;
  otal: number;
  dtal: number;
  fga: number;
  /** Optional — only needed for the GOAT-tier check below. Every real UI call site
   * (`tierContextFor` in DraftBoard.tsx) supplies it; left optional so any caller building a
   * synthetic/hypothetical context (validation scripts, dry-runs) doesn't need to invent a name. */
  playerName?: string;
  /** Optional, same reasoning as `playerName` above — feeds `offensiveGrade`'s S-check (see its
   * own docstring). Real UI call sites (`tierContextFor`) supply the span's real
   * `computeUncappedOffensiveTalent`; synthetic/hypothetical contexts default to `otal`, same as
   * calling `offensiveGrade` with no second argument. */
  otalUncapped?: number;
  /** Optional, same reasoning as `playerName` — feeds `NAMED_TIER_EXCEPTIONS` (a (player, span)
   * pair, not player alone, same scoping reason `GREATEST_PEAK_TIER_BONUS` in aiDrafter.ts uses
   * for its own named-span bonuses). */
  spanLabel?: string;
  /** Raw (uncapped) TAL — places a player the user tiered inside his tier's band (tierCalibration.ts). */
  rawTal?: number;
  /** Real (or playoff-estimated) minutes a game and the minute-weighted SRS of his teams — the role
   * context at the bottom of the scale (`roleContextShift`). */
  minutes?: number;
  teamSrs?: number;
  /** Optional — the span's playoff impact in TAL points (`playoffImpact.ts`'s `playoffTalentTerm`:
   * playoff offense + defense + Finals MVP; negative = worse than expected). Already inside `tal`;
   * carried here for display (the riser/dropper badge). Synthetic contexts default to 0. */
  playoffCollapse?: number;
  /** 2026-08-14, user's own "Sixth Man" tag idea (`sixthMan.ts`'s own docstring has the full
   * derivation/thresholds) — a real instant-offense-off-the-bench profile, deliberately computed
   * OUTSIDE this file (`sixthMan.ts` imports `offensiveGrade`/`defensiveGrade` FROM here, so this
   * file importing back from `sixthMan.ts` would be the exact import cycle `portability.ts`'s own
   * docstring already warns about) — every real UI call site sets it by calling
   * `isSixthManProfile(span)` itself; left optional/undefined-safe so synthetic/validation
   * contexts and `aiDrafter.ts`'s own `tierContextFor` calls (which don't need the display label)
   * are unaffected. When true, overrides the computed tier to 'Sixth Man' — a role description,
   * not a power ranking, so it does NOT go through the normal `stricterTier` cap-folding above. */
  isSixthMan?: boolean;
  /** 2026-08-19, user's explicit PG archetype ask (shooter/playmaker/defense, scoped to
   * below-All-NBA only — see `tierCaps`'s PG case for the full rule). Optional/undefined-safe
   * like every other context field above: a synthetic/validation context that omits these simply
   * never trips the new gate, same "no signal, no restriction" default the others already use. */
  spacing?: number;
  apg?: number;
  /** 2026-08-31, user-reported (batch feedback: `talent.ts`'s new elite-one-way-defense bonus —
   * see that bonus's own docstring — pushed Rudy Gobert's five affected spans, plus one span
   * each for Dwight Howard/Mourning/Walton/prime Hakeem/Duncan, from All-NBA into MVP). Optional/
   * undefined-safe like every other context field: when omitted, `tal` is used in its place, so
   * the gate below simply never fires for a synthetic/validation context — the same "no signal,
   * no restriction" default this file already uses everywhere else. */
  talWithoutEliteDefenseBonus?: number;
  /** 2026-08-31 (dedicated bridge pass): the number `computeTalent` would produce without the
   * D-TAL->TAL bridge (`talent.ts`'s `dtalBridgeCorrection`). The bridge is a small mean-zero
   * defensive rank nudge (cap +5 / -6); near a hard tier threshold that move still flips the whole
   * badge. Same optional/undefined-safe shape as `talWithoutEliteDefenseBonus` — omitted contexts
   * fall back to `tal`, so the two bridge gates below simply never fire for synthetic/validation
   * contexts. */
  talWithoutBridge?: number;
  /** 2026-09-01, user-reported (Bosh/Gasol/Aldridge): a sustained real plus-minus record (DARKO +
   * historical APM, `realValueFloor.ts`) that the box-score base badly understates for high-volume
   * mid-range scoring bigs. When set ('Starter' or 'All-star'), the displayed tier can't read
   * below it — a raise only, yields to `NAMED_TIER_DOWNCAPS`, never manufactures All-NBA+.
   * Optional/undefined-safe like every other context field. */
  realValueFloor?: OverallTier;
  /** Raise a real All-NBA span with strong, reliable playoff BPM to an All-NBA floor. */
  playoffValidatedAllNba?: boolean;
}

/**
 * 2026-08-07, user explicit ask: "LeBron, Jordan and Curry [have] not so much separation" from
 * the rest of "Legend" (a real, honest consequence of the soft-cap — see talent.ts's own
 * docstring on `SOFT_CAP_K`, which deliberately compresses the whole top band toward 100 so nothing
 * can hard-clip into an indistinguishable tie). This is the FOURTH named-player special case in
 * the whole project (after Curry's shooting-gravity cap, Magic's SF position-correction override,
 * and Durant's SF-defense-cap exclusion) — still exceptional, not a pattern to extend to a fourth
 * name without being asked. Purely a DISPLAY tier, one rung above "Legend": doesn't touch
 * `computeTalent`, draft value, sorting, or sim behavior anywhere — a real draft-priority slide is
 * a separate question (checked directly via `checkEliteSlideDiagnostic.ts` the same session: 25
 * simulated 16-team drafts put Jordan at pick 1-8 every single time, avg 2.7 — the existing
 * `GREATEST_PEAK_DRAFT_TIERS` tier-1 bonus in aiDrafter.ts is already doing that job for real; a
 * single live-game slide to pick 32 reads as rare lottery variance, not a systemic regression).
 * Survived the 2026-08-07 partial revert (see `GRADE_ORDER`'s own docstring above) — the user
 * explicitly asked to keep GOAT while rolling back the tier-cap/O-TAL formula experiments.
 */
const GOAT_NAMES: ReadonlySet<string> = new Set(['Michael Jordan', 'LeBron James', 'Stephen Curry'].map(normalizePlayerName));

// 2026-09-26: the playoff-collapse tier caps (-2 -> max MVP, -4 -> max All-NBA) are gone — the
// playoff rebuild (`playoffImpact.ts`) moves the number itself, both ways, instead of switching
// the badge at a threshold.

/**
 * 2026-08-13, user proposal for the McAdoo/Lanier "accepted pre-DARKO gap" bucket (see
 * `talent.ts`'s own docstring on `extremeUsageRatioPenalty` and this project's memory for the
 * fuller history — real BPM2-corroborated defense credit pushes both of them to MVP-tier with no
 * clean numeric lever to pull without also dragging down genuinely elite modern two-way bigs who
 * share the same `darkoDefenseBonus` mechanism). Rather than fight the number, cap the BADGE:
 * a span that entirely predates 1976 (before the 1976 ABA-NBA merger, roughly the point this
 * project's external validation sources start having real opinions about a player) and whose
 * player never appears in either of Ben Taylor's published all-time lists (`taylorValidatedNames.ts`
 * — the same lists `validateAgainstTaylorTop10.ts`/`validateAgainstBackpicksGoat.ts` already treat
 * as this project's external ground truth) can't claim MVP+ on an unverifiable, single-source
 * (BPM2-only) defensive read alone. Position-agnostic, same shape as the playoff-collapse cap
 * above. A genuine, externally-corroborated legend from that era (Kareem, Wilt, Russell, Oscar,
 * West, Havlicek, Pettit, Frazier, Baylor, Barry, Gilmore — all already on one of the two lists)
 * is completely untouched; this only reaches players this project has no outside opinion on.
 */
const UNVALIDATED_ERA_CAP_YEAR = 1976;

function isUnvalidatedPre1976Span(spanLabel: string, playerName?: string): boolean {
  if (playerName && TAYLOR_VALIDATED_NAMES.has(normalizePlayerName(playerName))) return false;
  const years = spanEndYears(spanLabel);
  return years.length > 0 && years.every((year) => year < UNVALIDATED_ERA_CAP_YEAR);
}

/** The tier-badge function every UI call site should use instead of the raw `overallTier` —
 * same output for anyone who clears every gate for their position, strictly lower (never
 * higher) for anyone who doesn't. `overallTier` itself stays exported and untouched, since
 * scoring.ts and any non-per-player context has no single (position, O-TAL, D-TAL, FGA) tuple
 * to gate on. */
function ruleTierForSpan(ctx: TierGateContext): OverallTier {
  const base = overallTier(ctx.tal);
  const otalGrade = offensiveGrade(ctx.otal, ctx.otalUncapped ?? ctx.otal);
  const dtalGrade = defensiveGrade(ctx.dtal);
  const caps = tierCaps(
    ctx.position,
    otalGrade,
    dtalGrade,
    ctx.fga,
    false,
    ctx.otal,
    cp3TwoWayExemptionShare(ctx.playerName ?? '', ctx.otal, ctx.dtal) > 0,
  );
  if (ctx.spanLabel && isUnvalidatedPre1976Span(ctx.spanLabel, ctx.playerName)) caps.push('All-NBA');
  // 2026-09-01, user's long-open "PG overvalues defensive profiles" follow-up. A defensive PG with
  // a weak offensive grade can stack `twoWaySynergyBonus` + `darkoDefenseBonus` + the
  // `synergyGateDefense` corroboration bump into an All-NBA number — Mookie Blaylock x4 (1
  // All-Star, never All-NBA), Terrell Brandon, Maurice Cheeks. Capping the bonus SUM in `talent.ts`
  // was tested and cost GOAT-40 0.016 while missing the base-defense cases. This tier cap is the
  // surgical version: a PG whose offense grades below `PG_DEFENSE_ONLY_OTAL_FLOOR` can't display
  // above All-star UNLESS the league actually voted them All-NBA in this span's own window
  // (`madeAllNbaInSpan` — Kidd / Payton / Frazier / Fat Lever all have real in-window picks and
  // are untouched). Display-only, no TAL change, Taylor/GOAT-safe.
  if (
    ctx.position === 'PG' &&
    ctx.playerName &&
    ctx.spanLabel &&
    !gradeAtLeast(otalGrade, PG_DEFENSE_ONLY_OTAL_FLOOR) &&
    !madeAllNbaInSpan(ctx.playerName, ctx.spanLabel)
  ) {
    caps.push('All-star');
  }
  let capped = caps.reduce((tier, cap) => stricterTier(tier, cap), base);
  // 2026-08-31, user-reported (batch feedback): `talent.ts`'s new elite-one-way-defense bonus
  // (see that bonus's own docstring — Ben Wallace/Mark Eaton/Mutombo/Bill Russell/Tony Allen, all
  // real 4x-DPOY-or-comparable specialists topping out well below where their defense alone
  // should carry them) is meant to lift a genuine one-way anchor to a respectable level, not let
  // that ONE bonus alone be the reason a span crosses into MVP+ — that tier is still meant to
  // require the span to have gotten there on its OTHER merits too. Measured directly before
  // shipping (`scripts` batch, full C-position before/after tier sweep): only 11 spans actually
  // cross this way — Rudy Gobert (5 of his 6 spans), plus one span each for Dwight Howard,
  // Alonzo Mourning, Bill Walton, prime Hakeem (1986-88) and Tim Duncan (2004-06). Every other
  // MVP+ center in the pool (the vast majority — Hakeem's other 8 spans, every Duncan/Robinson/
  // Kareem/Wembanyama span) already cleared MVP on their pre-bonus number and is completely
  // unaffected, since this only fires when the bonus itself was the deciding factor.
  const withoutBonusTal = ctx.talWithoutEliteDefenseBonus ?? ctx.tal;
  if (tierRank(capped) >= tierRank('MVP') && tierRank(overallTier(withoutBonusTal)) < tierRank('MVP')) {
    capped = stricterTier(capped, 'All-NBA');
  }
  // 2026-08-31 (dedicated bridge pass): same shape as the elite-defense-bonus gate directly above,
  // extended to every top-tier boundary. The D-TAL->TAL bridge (`talent.ts`) is a small mean-zero
  // defensive rank correction (cap +5 / -6); near a top-tier floor that nudge flips the whole badge
  // (Anthony Edwards 2024-26 into MVP, Durant 2009-11 MVP->Legend, Dirk 1999-01, Kobe
  // 2008-10 all measured crossing this way). The bridge can lift the displayed NUMBER within a
  // band, but it can't lift the displayed TIER above what the non-bridge number earns once that
  // tier is MVP or higher — never below All-NBA, so a legit All-NBA span the bridge nudged isn't
  // over-punished (matching the elite-defense gate's own floor). The Sixth-Man/PG-archetype floor
  // is gated the same way further down.
  const withoutBridgeTal = ctx.talWithoutBridge ?? ctx.tal;
  const bridgeFreeTier = overallTier(withoutBridgeTal);
  if (tierRank(capped) >= tierRank('MVP') && tierRank(capped) > tierRank(bridgeFreeTier)) {
    capped = stricterTier(capped, tierRank(bridgeFreeTier) >= tierRank('MVP') ? bridgeFreeTier : 'All-NBA');
  }
  // 2026-08-19, user's explicit PG shooter/playmaker/defense archetype ask. Originally scoped to
  // "only below All-NBA" (tier rank), but the user's own direct follow-up narrowed the entry
  // threshold further after seeing real Sixth-Man-capped cases still read close to Starter/
  // All-star numbers (Lillard, Kyrie, Haliburton...): "zróbmy że powyżej 75 TAL nie robimy sixth
  // mana, zmniejszmy też próg wejścia" (above 75 TAL, no Sixth Man; lower the entry threshold
  // too). Now gated on the actual NUMBER after every existing cap above (`numberSoFar`), not tier
  // rank — a span whose raw TAL nominally reaches All-NBA but is already pulled down by an
  // existing cap is a real below-threshold span for this purpose too (the same reasoning that
  // caught LaMelo Ball's 2021-23 span originally), while a span whose post-cap number is already
  // above `PG_ARCHETYPE_ENTRY_TAL_CEILING` is left alone entirely — this is what directly
  // guarantees "no Sixth Man above 75," since nothing in this rule can fire past that point at
  // all, not just the Sixth Man branches specifically. Real, already-established thresholds for
  // the three archetype factors, not invented fresh: `PLUS_SHOOTER_SPACING` (65, the existing
  // "genuine floor-spacer" bar `isPlusShooter`/`talent.ts`'s spacing correction both already use)
  // for shooting; PG's own real APG distribution (p50=5.6, p75=7.3 in the pool) for playmaking,
  // landing on 6.0 as a real "clearly above average, short of the existing 7.0
  // ELITE_PLAYMAKING_APG_THRESHOLD" bar; PG's own real D-TAL p75 (55) for defense.
  if (ctx.position === 'PG') {
    // Entry gated on the NON-bridge number (2026-08-31): the archetype rule is about a PG's own
    // shooting/playmaking/defense profile and whether it's star-level enough to be exempt — a
    // separate mean-zero defensive rank nudge shouldn't be what pushes a span across the 75 entry
    // line in either direction (Steve Nash / Isaiah Thomas / Trae Young sit just above it and a
    // downward bridge correction would newly demote them here; Curry 2010-12 / Kemba 2017-19 sit
    // just below and an upward one would newly exempt them).
    const numberSoFar = applyGradeCeiling(withoutBridgeTal, tierCeiling(capped));
    if (numberSoFar <= PG_ARCHETYPE_ENTRY_TAL_CEILING) {
      const isGoodShooter = (ctx.spacing ?? 0) >= PG_ARCHETYPE_SHOOTER_SPACING_FLOOR;
      const isGoodPlaymaker = (ctx.apg ?? 0) >= PG_ARCHETYPE_PLAYMAKER_APG_FLOOR;
      const isGoodDefense = ctx.dtal >= PG_ARCHETYPE_DEFENSE_DTAL_FLOOR;
      const isRealScorer = ctx.otal >= PG_ARCHETYPE_REAL_SCORER_OTAL;
      let archetypeCap: OverallTier | null = null;
      if (isGoodShooter && !isGoodPlaymaker && !isGoodDefense) archetypeCap = isRealScorer ? 'Sixth Man' : 'Bench Warmer'; // "shit player" unless a real scorer
      else if (isGoodShooter && !isGoodPlaymaker && isGoodDefense) archetypeCap = 'Sixth Man'; // "good rotation player"
      else if (isGoodShooter && isGoodPlaymaker && !isGoodDefense) archetypeCap = 'Sixth Man'; // "good sixthman"
      else if (!isGoodShooter && isGoodPlaymaker && isGoodDefense) archetypeCap = 'Starter'; // "starter in SOME TEAMS"
      // good/good/good ("good enough for starter") and the 3 combinations the user didn't name
      // are deliberately left untouched — whatever `capped` already reads stands.
      // 2026-09-01, PG audit: a real in-window All-NBA selection is the league voting the player
      // top-15 that season — categorically not the "limited shooter/playmaker, bench player"
      // profile the Sixth Man / Bench Warmer branches claim. For those spans the archetype cap
      // can still pull an inflated number DOWN, but not below All-star — Kemba Walker 2017-19
      // (All-NBA 3rd 2019), Tyrese Maxey 2024-26, De'Aaron Fox 2023-25, Cade Cunningham 2023-25,
      // Tim Hardaway 1997-99 (All-NBA 1st), Damian Lillard 2014-16, Mark Price 1987-89 were all
      // being dumped to Sixth Man. Deliberately a FLOOR on the cap, not an exemption: removing the
      // cap entirely let a dozen spans (Rondo, Ja Morant, John Wall, Stockton...) float from their
      // real tier all the way to All-NBA on the bridge/spacing inflation the cap exists to hold.
      if (
        archetypeCap &&
        ctx.playerName &&
        ctx.spanLabel &&
        madeAllNbaInSpan(ctx.playerName, ctx.spanLabel) &&
        tierRank(archetypeCap) < tierRank('All-star')
      ) {
        archetypeCap = 'All-star';
      }
      // 2026-09-25, user-reported (Mike Conley 2013-15 / 2014-16 / 2015-17 read 68 / 49 / 78 on
      // near-identical offense; 0.3 apg or 5 D-TAL points flipped whole tiers): the archetype read
      // may pull a span down at most one tier from where every other rule put it — a profile
      // limit, not a 3-tier drop from a hard threshold.
      if (archetypeCap && tierRank(capped) - tierRank(archetypeCap) > PG_ARCHETYPE_MAX_TIER_DROP) {
        archetypeCap = TIER_ORDER[tierRank(capped) - PG_ARCHETYPE_MAX_TIER_DROP];
      }
      if (archetypeCap) capped = stricterTier(capped, archetypeCap);
    }
  }
  // GOAT is a RAISE, deliberately the only exception to this function's own "caps only ever
  // lower a tier" rule (see every other case above) — gated on already having earned "Greatest
  // peak" on the real merits first, so it can never manufacture a top tier out of nothing.
  if (capped === 'Legend' && ctx.playerName && GOAT_NAMES.has(normalizePlayerName(ctx.playerName))) {
    return 'GOAT';
  }
  // 'Sixth Man' is a role RELABEL, not a rank — same "independent of the cap-folding above"
  // shape as the GOAT raise, just never able to conflict with it in practice (`isSixthManProfile`
  // requires TAL<80, GOAT requires 'Legend' i.e. TAL>=94 first).
  let result: OverallTier = ctx.isSixthMan ? 'Sixth Man' : capped;
  // 2026-09-01 (Bosh/Gasol/Aldridge): a sustained real plus-minus record (`realValueFloor.ts`) the
  // box-score base badly understates for high-volume mid-range scoring bigs. Raise only, capped at
  // 'All-star' by construction, and beats the
  // instant-offense-off-the-bench relabel (a genuine +4 real-value player is not a bench
  // specialist — the same case the `isSixthManProfile` real-value guard in `sixthMan.ts` handles).
  if (ctx.realValueFloor && tierRank(ctx.realValueFloor) > tierRank(result)) {
    result = ctx.realValueFloor;
  }
  if (ctx.playoffValidatedAllNba && tierRank(result) < tierRank('All-NBA')) {
    result = 'All-NBA';
  }
  // See NAMED_TIER_RAISES's own docstring — a direct override, not gated on any real tier the
  // span already earned (unlike GOAT above). Only ever takes effect if it's actually HIGHER than
  // what capped/caps already computed, so it can't accidentally undo a real downcap for the same
  // span if one ever existed.
  const raise = namedTierRaise(ctx.playerName, ctx.spanLabel);
  if (raise && tierRank(raise) > tierRank(result)) return raise;
  return result;
}

/** The top of each tier's own band — one below the next tier's floor, so a capped player's
 * displayed number can never read as high as a real, uncapped member of the tier above. The
 * top two tiers ('Legend', 'GOAT') have no ceiling of their own (nothing to cap
 * against) — GOAT isn't in `OVERALL_TIER_FLOORS` at all (TAL itself never earns it, see above),
 * so it needs its own explicit case rather than falling through the floor lookup. */
function tierCeiling(tier: OverallTier): number {
  if (tier === 'GOAT') return Infinity;
  // Not in `OVERALL_TIER_FLOORS` (same reason GOAT isn't — it's a relabel, not a rank on that
  // ladder).
  // 2026-08-19, user's explicit ask ("niższy pułap" — lower ceiling), found while shipping the PG
  // shooter/playmaker/defense archetype rule (`overallTierForSpan`'s own docstring): the old 79
  // was documented as "a safety ceiling, not an active clamp in practice" for the original
  // `isSixthManProfile` relabel, but checked directly against the real pool — that claim was only
  // ever true by luck. All 6 real isSixthMan-flagged spans currently AT this tier have raw TAL
  // above 65, so the old 79 ceiling was doing real (if small) work even there. The archetype
  // rule's own new "good/good/bad" and "good/bad/good" PG cases made the gap much more visible —
  // 95 spans land at Sixth Man through it, 78 of them with raw TAL above 65 (Lillard, Kyrie,
  // Haliburton, Garland...), showing a number that read exactly like Starter/All-star with a
  // demoted label, not a genuinely lower one. Lowered to 65 — clearly below Starter's own ceiling
  // (69), so "Sixth Man" now reads as an actually distinct, lower tier for both use cases, not
  // just a relabel that happens to leave the number alone.
  if (tier === 'Sixth Man') return 65;
  const idx = OVERALL_TIER_FLOORS.findIndex(([, name]) => name === tier);
  const next = OVERALL_TIER_FLOORS[idx + 1];
  return next ? next[0] - 1 : Infinity;
}

/**
 * 2026-08-05, user's direct follow-up after seeing the tier cap ship: capping only the BADGE
 * left the number right next to it unchanged (Stockton's badge read "All-NBA" next to a "93" —
 * 93 is what MVP tier itself looks like, so the pair visibly contradicted each other and read as
 * broken, not as "capped"). This is the display-number counterpart to `overallTierForSpan`:
 * clamps the shown TAL down to the top of whatever tier it actually got capped to, so the number
 * and the badge always agree. Deliberately DISPLAY-ONLY, same as the tier itself — draft
 * value/sorting/`computeTalent` everywhere else keep using the real, uncapped number; the AI's
 * own "drafts Stockton too fast" complaint was already fixed separately and for real via
 * `eliteLowUsageDraftMalus` in aiDrafter.ts (an actual value change, not a display one). Turning
 * this into a real TAL change too would mean gating `computeTalent` itself on position/grade/FGA
 * — a much bigger, position-and-role-dependent formula this project has deliberately kept as a
 * pure per-span function (see talent.ts's own docstring on why a roster-context-aware version
 * was rejected); not done without being asked for specifically.
 *
 * 2026-08-08, user's own follow-up ("too many PG players at the top with a similar rating"):
 * the flat `Math.min(ctx.tal, tierCeiling(...))` below was a hard clip, same failure mode
 * `talent.ts`'s own `applyGradeCeiling` was just built to fix one layer down — auditing the
 * actual browse-pool view (not just raw TAL) found EIGHT real PG spans (Stockton, Westbrook,
 * Luka, Archibald, Arenas, Kyrie, Lillard, Terry Porter — real TAL 87-92) all displaying as the
 * identical "87" because `tierCaps` capped all of them to All-NBA and this clamp flattened every
 * one onto that tier's exact ceiling. Switched to the same soft-compression `applyGradeCeiling`
 * already uses: still strictly below the next tier's floor (so the badge and number can never
 * contradict each other — the original 2026-08-05 reason this clamp exists at all), just no
 * longer collapsing genuinely different players onto one number.
 */
/** The floor each tier's own band starts at, per `OVERALL_TIER_FLOORS` — the counterpart to
 * `tierCeiling` above, needed so `displayTalentForSpan` can floor a `NAMED_TIER_RAISES` span's
 * NUMBER to match its raised badge (see that map's own docstring: a raise that only changed the
 * badge, leaving the number below the tier's real floor, would read exactly as broken as the
 * badge/number mismatch `displayTalentForSpan`'s own history already had to fix once). Not
 * meaningful for 'GOAT' (a relabel, not a real floor on the ladder) — returns 0 there, but no
 * caller currently needs that case since `NAMED_TIER_RAISES` never targets GOAT. */
function tierFloor(tier: OverallTier): number {
  const entry = OVERALL_TIER_FLOORS.find(([, name]) => name === tier);
  return entry ? entry[0] : 0;
}

const PLAYOFF_VALIDATED_ALL_NBA_TAL_FLOOR = 82;
/** A hack-liability penalty at or above this (talent.ts) voids the playoff-validated All-NBA floor. */
const HACK_DISQUALIFIES_ALL_NBA_FLOOR_AT = 2;

function unsmoothedDisplayTalent(ctx: TierGateContext): number {
  const override = namedDisplayTal(ctx.playerName, ctx.spanLabel);
  if (override !== undefined) return override;
  const cappedTier = ruleTierForSpan(ctx);
  const raw = ENGINE_BLOCKS_OFF ? Math.round(ctx.tal) : Math.round(applyGradeCeiling(ctx.tal, tierCeiling(cappedTier)));
  // Only when a deliberate raise (a `NAMED_TIER_RAISES` entry, or the sustained real-value floor)
  // is actually what produced this span's displayed tier — every other span (the vast majority)
  // is unaffected. Both would otherwise leave the NUMBER below the badge's own floor, the exact
  // badge/number mismatch this function's history already had to fix once.
  const raisedByFloor =
    (ctx.realValueFloor === cappedTier && tierRank(overallTier(ctx.tal)) < tierRank(cappedTier)) ||
    (ctx.playoffValidatedAllNba === true &&
      cappedTier === 'All-NBA' &&
      tierRank(overallTier(ctx.tal)) < tierRank('All-NBA'));
  if (namedTierRaise(ctx.playerName, ctx.spanLabel) === cappedTier || raisedByFloor) {
    const floor = ctx.playoffValidatedAllNba && cappedTier === 'All-NBA'
      ? PLAYOFF_VALIDATED_ALL_NBA_TAL_FLOOR
      : tierFloor(cappedTier);
    return Math.max(raw, floor);
  }
  return raw;
}

/**
 * 2026-09-26, the user ("płynnie robimy" — gradient, no big jumps; "sąsiednie sezony reagują na
 * siebie"): the rule tiers above are switches — the PG archetype cap (max Starter = 69), the
 * playoff-validated All-NBA floor (82), the position caps — so a 1-2 point move in the raw number
 * flipped a whole tier and 10-14 displayed points (Stockton 82 / 70 / 82 / 70, Kemp 63 / 82 / 60,
 * Billups 2002-04 / 2003-05 81 / 69). Adjacent windows share two of their three seasons, so the
 * displayed number now reads 50% its own span and 25% each overlapping neighbour (same player,
 * start year +-1, renormalised at a career's ends). Measured on the pool: adjacent jumps of 12+
 * on near-identical O-TAL/D-TAL 163 -> 14, all adjacent jumps of 10+ 1,645 -> 333. The badge
 * follows the smoothed number (see `overallTierForSpan`).
 */
const SMOOTH_OWN_WEIGHT = 0.5;
const SMOOTH_NEIGHBOUR_WEIGHT = 0.25;
let poolByPlayerStart: Map<string, Map<number, PlayerSpan>> | null = null;
function neighbourSpans(playerName: string, spanLabel: string): PlayerSpan[] {
  if (!poolByPlayerStart) {
    poolByPlayerStart = new Map();
    for (const span of draftPool) {
      const key = normalizePlayerName(span.playerName);
      const byStart = poolByPlayerStart.get(key) ?? new Map<number, PlayerSpan>();
      byStart.set(Number.parseInt(span.spanLabel.slice(0, 4), 10), span);
      poolByPlayerStart.set(key, byStart);
    }
  }
  const start = Number.parseInt(spanLabel.slice(0, 4), 10);
  const byStart = poolByPlayerStart.get(normalizePlayerName(playerName));
  if (!byStart) return [];
  return [byStart.get(start - 1), byStart.get(start + 1)].filter((s): s is PlayerSpan => s !== undefined);
}

/** `sixthMan.ts` registers its context builder here (it imports this file, so this file can't
 * import it back) — a neighbour is read with the same Sixth-Man flavour as the span asking. */
let sixthManContextProvider: ((span: PlayerSpan) => TierGateContext) | null = null;
export function registerSixthManContextProvider(provider: (span: PlayerSpan) => TierGateContext): void {
  sixthManContextProvider = provider;
}

const smoothedDisplayCache = new Map<string, number>();
/**
 * 2026-09-26 → 2026-11-26: the named display ceilings and peak targets (Whiteside 70, OG 77, Pau 84 …)
 * are gone — the user's rule "no exceptions for names"; the defense-credit gate and the bigs' rebound
 * read took over the role players' ceilings, the stars' ones no longer bound anyone
 * (docs/tal-gates-2026-11-25.md). Judges unchanged without them.
 */
const LIFT_FOLLOWS_OD = true;

/**
 * How a named adjustment on this window's displayed TAL splits into O-TAL and D-TAL: by where
 * the player's value sits — each side's margin over an average 50 — so a scorer's cut or lift
 * lands mostly on offense and a defender's mostly on defense (Bosh +10 -> ~O +9 / D +4).
 */
function namedShiftForSpan(span: PlayerSpan): { offense: number; defense: number } {
  const name = span.playerName;
  if (!LIFT_FOLLOWS_OD) return { offense: 0, defense: 0 };
  const ctx = tierContextFor(span);
  // 2026-11-13 (the user: "dziwnie wygląda jak ktoś ma np 80 a po obu stronach 55/56"): every lift of
  // the card's number over the engine's own (the user's table, the All-Star floor, a hold) moves
  // O-TAL / D-TAL with it; a tabled player's engine number is read on the label scale first, so the
  // scale change itself is no lift. Cuts by the table leave O / D alone (the user wants Kevin
  // Johnson's offense higher, not lower); named ceilings and peak targets keep both directions.
  // A lifted card moves O / D only as far as their blend (60 / 40, as TAL weighs them) still falls
  // short of the card's number — Vin Baker's O 69 already read above his lifted 61 — and both by the
  // same points.
  const shown = displayTalentForSpan(ctx);
  const engine = tierCalibrationFor(name) ? onLabelScale(smoothedDisplayTalent(ctx)) : smoothedDisplayTalent(ctx);
  if (shown <= engine) return { offense: 0, defense: 0 };
  const short = shown - (0.6 * (ctx.otalUncapped ?? ctx.otal) + 0.4 * ctx.dtal);
  if (short <= 0) return { offense: 0, defense: 0 };
  // Both sides by the same points (on a side split a player with D 17 would need O 107 to read 71),
  // and never more than the lift itself: a star's O / D blend sits under his TAL by nature (Curry,
  // Ray Allen), so the full shortfall moved every tabled star's defense (game judge 0.8112 → 0.7952).
  const move = Math.min(short, shown - engine);
  // 2026-11-22 (LIFT_SPLIT=1, the user: Bowen's offense D+ vs OG's C- "too small a gap"): the lift goes to the
  // side that earned it, by the O / D share above, keeping the 60 / 40 blend's total.
  return { offense: move, defense: move };
}
registerNamedShift(namedShiftForSpan);

/** 2026-09-28: best windows held at the tier they had before the finishing-based rim bonus
 * (`src/data/rimBonusTierHolds.ts`). */
const rimBonusHolds = new Map<string, OverallTier>(
  RIM_BONUS_TIER_HOLDS.map(([name, spanLabel, tier]) => [`${normalizePlayerName(name)}|${spanLabel}`, tier]),
);
/** 2026-10-30, the user's tier review ("Bo Outlaw realnie role player", "Nate McMillan realnie role
 * player", then the review page): players held to a tier in every window, whatever the engine reads. */
const NAMED_PLAYER_TIER_HOLDS: ReadonlyMap<string, OverallTier> = new Map([
  [normalizePlayerName('Bo Outlaw'), 'Role Player'],
  [normalizePlayerName('Nate McMillan'), 'Role Player'],
  // The same review page: All-star by the engine, a starter by the user.
  ...[
    'Dennis Johnson', 'Amen Thompson', 'Cliff Hagan', 'Raja Bell', 'Shane Battier', 'Andrew Toney', 'Arvydas Sabonis',
    'Hassan Whiteside', 'Bob Cousy', 'Vlade Divac', 'Lamar Odom', 'Eric Bledsoe', 'Andrew Bogut', 'Nenê', 'Michael Porter Jr.',
    'Dolph Schayes', 'Byron Scott', 'Andre Miller', 'DeAndre Jordan', 'Neil Johnston', 'Dan Roundfield', 'Nic Claxton',
    'Jack Twyman', 'Michael Adams', 'Tyson Chandler', 'Dennis Rodman', 'Ed Macauley', 'Clint Capela', 'Mark Eaton',
    'Gus Williams', 'Danny Ainge', 'Dale Ellis', 'Jason Richardson', 'Rod Strickland',
  ].map((name) => [normalizePlayerName(name), 'Starter' as OverallTier] as const),
]);
function rimBonusHold(ctx: TierGateContext): OverallTier | undefined {
  if (!ctx.playerName) return undefined;
  const player = NAMED_PLAYER_TIER_HOLDS.get(normalizePlayerName(ctx.playerName));
  const window = ctx.spanLabel ? rimBonusHolds.get(`${normalizePlayerName(ctx.playerName)}|${ctx.spanLabel}`) : undefined;
  if (player && window) return tierRank(player) < tierRank(window) ? player : window;
  return player ?? window;
}

/** 2026-09-30, the user ("GOAT - TAL 99+"): the TAL scale tops out at 99 on screen — a GOAT-tier
 * window reads "99+" wherever a TAL number is shown; the value itself stays uncapped. */
export function formatTal(value: number): string {
  return value > 99 ? '99+' : String(Math.round(value));
}

export function displayTalentForSpan(ctx: TierGateContext): number {
  const value = displayTalentCompressed(ctx);
  // The user's own placement stays the player's top after the star-window compression (2026-11-13).
  const place = ctx.playerName && tierCalibrationFor(ctx.playerName) ? bandPlace(ctx.playerName) : undefined;
  let placed = place === undefined ? value : Math.min(place, value);
  if (WIN_GAP && ctx.playerName) placed = Math.min(placed, windowGapCap(ctx, placed));
  // The user's own window order (LeBron) stays as he set it.
  // 2026-11-27 (the user: too many estimated windows in the AI's rosters): a window rated on less real data reads closer
  // to an ordinary starter — `CERT_K74` of its TAL above 70 for windows ending 1974-96 (no play-by-play: RAPM, skills,
  // shooting partly estimated), `CERT_KPRE` before 1974 (no steals, blocks, BPM). 0 = off.
  // 2026-12-09 (`CERT_TARGET`, measurement; the user: Magic and Bird read under the 97 he set): a player with the user's
  // own number (`userTalTarget`) is not shrunk for estimated data — the number is already the user's judgement.
  const certExempt = CERT_TARGET && !!ctx.playerName && userTalTarget(ctx.playerName) !== undefined;
  if ((CERT_K74 || CERT_KPRE) && ctx.spanLabel && placed > 70 && !certExempt) { const end = Math.max(...spanEndYears(ctx.spanLabel)); const calT = ctx.playerName ? tierCalibrationFor(ctx.playerName)?.tier : undefined;
    // 2026-12-09 (`CERT_LOW`, measurement; the user: Moses Malone, Drexler, Erving, Barry, West, Havlicek too high —
    // "bazujących głównie na estymacjach"): below the MVP tier an estimated window shrinks by `CERT_LOW` more.
    const extra = calT === 'GOAT' || calT === 'Legend' || calT === 'MVP' ? 0 : CERT_LOW;
    const k = end <= 1973 ? CERT_KPRE + extra : end <= 1996 ? CERT_K74 + extra : 0; placed = placed - k * (placed - 70); }
  if (PO_TAL && ctx.playerName && ctx.spanLabel && !hasUserWindowOrder(ctx.playerName)) {
    const before = placed;
    placed = Math.round(placed + playoffTalShift(ctx.playerName, ctx.spanLabel));
    // 2026-12-05 (the user: Shaq 1999-01, calibrated Legend, read MVP — 97 -> 95 by his playoff BPM gap against an
    // MVP season): the playoff shift moves a reviewed window inside its calibrated tier, never under its floor.
    const cal = PO_TAL_KEEP_TIER ? tierCalibrationFor(ctx.playerName) : undefined;
    if (cal && cal.spanLabel === ctx.spanLabel && before >= tierFloor(cal.tier)) placed = Math.max(placed, tierFloor(cal.tier));
    // 2026-12-09 (`PO_TAL_CAP`, measurement; the user: Kobe 2008-10 at 102, Wade over Shaq, Bird, Magic): for a calibrated
    // player the playoff shift lifts a window no higher than his tier's top (or his own number, where the user set one).
    const calUp = PO_TAL_CAP ? tierCalibrationFor(ctx.playerName) : undefined;
    if (calUp && placed > before) {
      const target = userTalTarget(ctx.playerName);
      const i = DISPLAY_TIER_FLOORS.findIndex(([, n]) => n === calUp.tier);
      const top = target ?? (i >= 0 && i + 1 < DISPLAY_TIER_FLOORS.length ? DISPLAY_TIER_FLOORS[i + 1][0] - 1 : Infinity);
      placed = Math.min(placed, Math.max(before, top));
    }
  }
  const gated = allNbaTeamGate(ctx.playerName, shortSeasonCap(ctx.playerName, ctx.spanLabel, placed));
  // 2026-12-05 (`CAL_CLAMP`, measurement; the user: Shaq 1999-01, calibrated Legend, read MVP — 46 reviewed windows sat
  // off their tier after later engine changes): the reviewed window stays inside its calibrated tier's band.
  const cal = CAL_CLAMP && ctx.playerName && ctx.spanLabel ? tierCalibrationFor(ctx.playerName) : undefined;
  if (cal && cal.spanLabel === ctx.spanLabel) {
    const i = DISPLAY_TIER_FLOORS.findIndex(([, n]) => n === cal.tier);
    if (i >= 0) {
      const lo = DISPLAY_TIER_FLOORS[i][0];
      const hi = i + 1 < DISPLAY_TIER_FLOORS.length ? DISPLAY_TIER_FLOORS[i + 1][0] - 1 : Infinity;
      return Math.max(lo, Math.min(hi, gated));
    }
  }
  return gated;
}
const CAL_CLAMP = (envVar('CAL_CLAMP') ?? '0') === '1';

/**
 * 2026-11-27, the user (Paul George 2011-13 at 83 against 86 at his peak, "11-13 nie powinno być tak
 * mocne"; McAdoo 1972-74, his rookie year, at 85 against 86): a cap on a player's top (his tier
 * placement, the star compression) pulls the peak window down to the cap but leaves the weaker
 * windows where they were, so the gap the engine measured between them shrinks to a point or two.
 * With `WIN_GAP` a window reads at most the player's best displayed window minus the engine's own
 * gap (computeTalent, near-peak gaps halved as in `STAR_WINDOWS`).
 */
const WIN_GAP = true;
/**
 * 2026-11-27 (the user: "oceniamy pod playoffs" — Embiid 2021-23 at 94 with a playoff BPM of −0.2 against
 * 9.2 in the season): a window's TAL moves by `PO_TAL` of what its playoff BPM gap says, against the
 * stars' typical gap (−0.32, TAL 84+ windows), at 1.69 TAL per BPM point (TAL on BPM, 1974+), weighted by
 * the sample's reliability (minutes / (minutes + 500) × source quality), at most ±`PO_TAL_MAX`. 0 = off.
 */
const PO_TAL = Number(envVar('PO_TAL') ?? '1');
const CERT_K74 = Number(envVar('CERT_K74') ?? '0.1');
const CERT_KPRE = Number(envVar('CERT_KPRE') ?? '0.15');
const CERT_LOW = Number(envVar('CERT_LOW') ?? '0.2'); // on 2026-12-09: judges unchanged (0.5855 / 0.886 / 0.698, pairs 53); Moses Malone 88 -> 84, Drexler 86 -> 83, Erving 84 -> 81, Barry 85 -> 82, Havlicek 86 -> 80
const PO_TAL_MAX = Number(envVar('PO_TAL_MAX') ?? '6');
const PO_TAL_CAP = (envVar('PO_TAL_CAP') ?? '1') === '1'; // on 2026-12-09 with CERT_TARGET: Kobe 102 -> 97, Wade 97 -> 95, Magic 95 -> 97, Bird 96 -> 97; off-tier windows 32 -> 24; series 0.5858 -> 0.5855; pairs 54 -> 53 (Kawhi 2015-17 > George, Kawhi 99 -> 95 as calibrated MVP)
const CERT_TARGET = (envVar('CERT_TARGET') ?? '1') === '1';
const PO_TAL_KEEP_TIER = (envVar('PO_TAL_KEEP_TIER') ?? '1') === '1'; // 2026-12-09 on: Shaq 1999-01, KG 2002-04, Jokic 2023-25, Durant 2012-14 back to Legend; series 0.5859 -> 0.5860; pairs 56 -> 54 (both via KG 2002-04 in the star test five)
const PO_TAL_REF = -0.32;
function playoffTalShift(playerName: string, spanLabel: string): number {
  const po = playoffBpm2ForSpan({ playerName, spanLabel } as PlayerSpan);
  if (!po) return 0;
  return Math.max(-PO_TAL_MAX, Math.min(PO_TAL_MAX, PO_TAL * po.reliability * (po.bpmDeltaVsRs - PO_TAL_REF) * 1.69));
}

const WIN_GAP_MIX = 0.5;
// Only windows already in the star band, and only players whose peak the cap really pulled down.
const WIN_GAP_FROM = 80;
const WIN_GAP_CAPPED = 5;
const enginePeakCache = new Map<string, { tal: number; shown: number; smooth: Map<string, number> }>();
// A lone dip between two better windows (George 2016-18 at engine 79 between 89 and 94) is read no
// lower than the neighbours' mean minus `WIN_GAP_DIP` — the gap follows the career, not one window.
const WIN_GAP_DIP = 3;
let inWindowGap = false;
function windowGapCap(ctx: TierGateContext, value: number): number {
  if (inWindowGap) return value;
  const key = normalizePlayerName(ctx.playerName!);
  let peak = enginePeakCache.get(key);
  if (!peak) {
    inWindowGap = true;
    try {
      const spans = draftPool.filter((s) => normalizePlayerName(s.playerName) === key).sort((a, b) => a.spanLabel.localeCompare(b.spanLabel)).map((s) => tierContextFor(s));
      const tal = Math.max(...spans.map((c) => c.tal));
      const shown = Math.max(...spans.map((c) => displayTalentForSpan(c)));
      const smooth = new Map<string, number>();
      spans.forEach((c, i) => {
        const prev = spans[i - 1]?.tal, next = spans[i + 1]?.tal;
        const floor = prev !== undefined && next !== undefined && prev > c.tal && next > c.tal ? (prev + next) / 2 - WIN_GAP_DIP : -Infinity;
        smooth.set(c.spanLabel ?? '', Math.max(c.tal, floor));
      });
      peak = { tal, shown, smooth };
    } finally { inWindowGap = false; }
    enginePeakCache.set(key, peak);
  }
  const gap = peak.tal - (peak.smooth.get(ctx.spanLabel ?? '') ?? ctx.tal);
  if (gap <= 0 || value < WIN_GAP_FROM || peak.tal - peak.shown < WIN_GAP_CAPPED) return value;
  const kept = gap >= STAR_WINDOWS.within ? gap : gap * (STAR_WINDOWS.keep + ((1 - STAR_WINDOWS.keep) * gap) / STAR_WINDOWS.within);
  return Math.round(value - WIN_GAP_MIX * Math.max(0, value - (peak.shown - kept)));
}

/**
 * 2026-11-13, the user (Oladipo 2017-19, "zdrowe półtora sezonu"; "mniej niż np 50 spotkań w jednym
 * z dwóch sezonów" → "jeden tier niżej"): a window holding a season the player mostly missed
 * (`shortSeasonsIn`) reads at most the top of the label tier below its own — All-star and up only.
 * Best windows moved: Wembanyama 2024-26 93 → 89, Oladipo 2017-19 85 → 83, Kirilenko 2003-05 84 → 83.
 */
const SHORT_SEASON_FROM = 78;
const SHORT_PEN = 3;
function shortSeasonCap(playerName: string | undefined, spanLabel: string | undefined, value: number): number {
  if (!playerName || !spanLabel || value < SHORT_SEASON_FROM || shortSeasonsIn(playerName, spanLabel).length === 0) return value;
  // 2026-11-26 (the user: Wembanyama 2023-25 89 -> 83 when his engine TAL moved 88 -> 86 across the MVP
  // line): `SHORT_PEN` > 0 takes that many points off instead of the top of the tier below — no cliff.
  if (SHORT_PEN > 0) return value - SHORT_PEN;
  const floor = value >= 100 ? 100 : Math.max(...DISPLAY_TIER_FLOORS.filter(([f]) => f <= value).map(([f]) => f));
  return Math.min(value, floor - 1);
}

/**
 * 2026-11-13, the user ("Butler nigdy nie zrobił All NBA 1st a dostał taki tag, Paul George zrobił i go
 * nie dostał"; awards are "potwierdzenie, a nie boost"): inside the All-NBA band the sub-tier must be
 * confirmed by the career — First Team (88-89) needs a real First Team, Second Team (86-87) a First or
 * Second Team, anyone else reads at most Third Team (85). It only ever lowers the number, by at most
 * two points, and never touches MVP and above or anyone below the band: an award lifts nobody.
 */
export const ALL_NBA_SUBTIER_TOP = { first: 89, second: 87, third: 85 } as const;
const ALL_NBA_BAND = { from: 84, to: 90 };
function allNbaTeamGate(playerName: string | undefined, value: number): number {
  if (!playerName || value < ALL_NBA_BAND.from || value >= ALL_NBA_BAND.to) return value;
  const best = bestAllNbaTeam(playerName);
  const top = best === 1 ? ALL_NBA_SUBTIER_TOP.first : best === 2 ? ALL_NBA_SUBTIER_TOP.second : ALL_NBA_SUBTIER_TOP.third;
  return Math.min(value, top);
}
function displayTalentCompressed(ctx: TierGateContext): number {
  const value = displayTalentUncompressed(ctx);
  if (!ctx.playerName || value < STAR_WINDOWS.peakFrom - STAR_WINDOWS.within) return value;
  // The user's own window order (LeBron 2012-14 > 2011-13 > 2016-18 ...) is not compressed into ties.
  if (hasUserWindowOrder(ctx.playerName)) return value;
  const peak = starPeak(ctx.playerName);
  const gap = peak - value;
  if (peak < STAR_WINDOWS.peakFrom || gap <= 0 || gap >= STAR_WINDOWS.within) return value;
  return Math.round(peak - gap * (STAR_WINDOWS.keep + ((1 - STAR_WINDOWS.keep) * gap) / STAR_WINDOWS.within));
}

/**
 * 2026-11-05, the user ("kalibracja SG i SF żeby ci którzy bronią i są mocnymi strzelcami byli
 * oceniani wyżej ... Danny Green itd"): a wing who defends and spaces the floor reads up to
 * `THREE_AND_D.points` TAL higher — the lesser of his defense past `THREE_AND_D.defenseFrom` (full at
 * +`defenseRange`) and his spacing past `spacingFrom` (full at +`spacingRange`). Only below
 * `THREE_AND_D.below`: stars are read by everything else.
 */
const THREE_AND_D = { points: 7, defenseFrom: 68, defenseRange: 15, spacingFrom: 50, spacingRange: 25, below: 78 };
/**
 * 2026-11-05, the user ("Prawdopodobnie wysocy potrzebują korekty jak specjaliści 3D"): a four or
 * five who defends reads up to `DEFENSIVE_BIG.points` TAL higher, by his defense past
 * `defenseFrom` (full at +`defenseRange`); no shooting asked of a big. Under the All-star line too.
 * Tyson Chandler 2011-13 69 -> 75, Camby 2006-08 67 -> 74, Ibaka 2012-14 64 -> 71.
 */
export const DEFENSIVE_BIG = { points: 7, defenseFrom: 70, defenseRange: 15 };
function defensiveBigPremium(ctx: TierGateContext, base: number): number {
  if ((ctx.position !== 'PF' && ctx.position !== 'C') || base >= THREE_AND_D.below) return 0;
  const d = Math.max(0, Math.min(1, (ctx.dtal - DEFENSIVE_BIG.defenseFrom) / DEFENSIVE_BIG.defenseRange));
  return Math.min(DEFENSIVE_BIG.points * d, THREE_AND_D.below - base);
}
function threeAndDPremium(ctx: TierGateContext, base: number): number {
  if (ctx.position === 'PF' || ctx.position === 'C') return defensiveBigPremium(ctx, base);
  if ((ctx.position !== 'SG' && ctx.position !== 'SF') || base >= THREE_AND_D.below || ctx.spacing === undefined) return 0;
  const d = Math.max(0, Math.min(1, (ctx.dtal - THREE_AND_D.defenseFrom) / THREE_AND_D.defenseRange));
  const s = Math.max(0, Math.min(1, (ctx.spacing - THREE_AND_D.spacingFrom) / THREE_AND_D.spacingRange));
  return Math.min(THREE_AND_D.points * Math.min(d, s), THREE_AND_D.below - base);
}

function displayTalentUncompressed(ctx: TierGateContext): number {
  const base = Math.min(displayTalentUnheld(ctx), lowVolumeCeiling(ctx));
  const value = base + roleContextShift(ctx, base);
  const hold = rimBonusHold(ctx);
  const held = hold ? Math.min(value, labelTierTop(hold) ?? tierCeiling(hold)) : value;
  // After the holds: a Starter hold kept a wing out of All-star (the user: "Tal 69 bo przebijał do
  // all star" — Battier), and the premium stays under the card's All-star line (`THREE_AND_D.below`).
  // 2026-11-11, the card audit: a named ceiling is the user's own call, so the premium cannot climb
  // over it either (Ostertag's 66 was coming back as 72 through the defensive-big premium).
  // The user's hold binds after the premium too (2026-11-12: Battier 77 + 3-and-D read 78, All-star).
  const premium = held + threeAndDPremium(ctx, held);
  return Math.min(minutesCeiling(ctx), hold ? Math.min(premium, labelTierTop(hold) ?? Infinity) : premium);
}

/**
 * 2026-11-04, the user ("KD z GSW underrated ... można zbliżyć spany top graczy i wtedy te tańsze
 * będą częściej wybierane przez AI"): a star's windows near his peak sit closer to it. A gap `g`
 * under the peak becomes `g * (keep + (1 - keep) * g / within)` — half near the peak, the full gap
 * again at `within`, so a decline window stays a decline. Only players whose peak is `peakFrom`+.
 */
const STAR_WINDOWS = { peakFrom: 88, within: 12, keep: 0.5 };
const starPeakCache = new Map<string, number>();
function starPeak(playerName: string): number {
  const key = normalizePlayerName(playerName);
  const hit = starPeakCache.get(key);
  if (hit !== undefined) return hit;
  const peak = Math.max(...draftPool.filter((s) => normalizePlayerName(s.playerName) === key).map((s) => displayTalentUncompressed(tierContextFor(s))));
  starPeakCache.set(key, peak);
  return peak;
}

/**
 * 2026-11-04, the user (Batum 2020-22 at TAL 68 on offense 52 / defense 54: "Batum baza, ale 62
 * bliżej realnej wartości"; the list of 26 windows accepted, George Hill 2010-12 68 -> 61 included):
 * a role player on few shots (under `LOW_VOLUME.fga` a game) is worth at most his better side plus
 * `LOW_VOLUME.margin` — efficiency and fit on six shots don't make a starter of a role player.
 */
const LOW_VOLUME = { fga: 9, margin: 8 };

/**
 * 2026-11-04, the user (Jabari Smith Jr. 2023-25 TAL 40 "Bench Warmer" and Rui Hachimura 39 as
 * 30-minute starters of playoff teams: "bench warmer to przesada ... i to działa w dwie strony"):
 * how a coach used a role player, and how good his team was, nudge his TAL — minutes past what his
 * TAL would earn (`ROLE_CONTEXT.perMinute` a minute, against `expectedMinutes`) plus his teams'
 * SRS (`ROLE_CONTEXT.perSrs` a point, teamContext.json), up to `ROLE_CONTEXT.cap` either way (4 -> 6, the user). Only
 * at the bottom of the scale: full below TAL `ROLE_CONTEXT.fullBelow`, gone at `ROLE_CONTEXT.noneAt`,
 * so a star's number is his own. Big minutes on a bad team (Elton Brand 1999-01) cancel out.
 */
const ROLE_CONTEXT = { perMinute: 0.3, perSrs: 0.5, cap: 6, fullBelow: 65, noneAt: 70 };
/** Minutes a game a window of this TAL usually plays (pool fit, 8,459 windows). */
const expectedMinutes = (tal: number) => 26.6 + 0.29 * (tal - 48.9);
function roleContextShift(ctx: TierGateContext, tal: number): number {
  if (ctx.minutes === undefined || ctx.teamSrs === undefined) return 0;
  const fade = Math.max(0, Math.min(1, (ROLE_CONTEXT.noneAt - tal) / (ROLE_CONTEXT.noneAt - ROLE_CONTEXT.fullBelow)));
  if (fade === 0) return 0;
  const raw = ROLE_CONTEXT.perMinute * (ctx.minutes - expectedMinutes(tal)) + ROLE_CONTEXT.perSrs * ctx.teamSrs;
  return fade * Math.max(-ROLE_CONTEXT.cap, Math.min(ROLE_CONTEXT.cap, raw));
}
/** 2026-11-13 (the user: "Robert Williams grał około 25 minut na mecz, czy tacy gracze powinni mieć
 * all star talent"): outside the user's table, a window under `MIN_ALLSTAR_MPG` minutes a game reads
 * at most the top of Starter (77). 0 = off. */
const MIN_ALLSTAR_MPG = 28;
function minutesCeiling(ctx: TierGateContext): number {
  if (MIN_ALLSTAR_MPG <= 0 || !ctx.playerName || ctx.minutes === undefined || ctx.minutes >= MIN_ALLSTAR_MPG) return Infinity;
  return tierCalibrationFor(ctx.playerName) ? Infinity : 77;
}
function lowVolumeCeiling(ctx: TierGateContext): number {
  if (ENGINE_BLOCKS_OFF) return Infinity;
  return ctx.fga < LOW_VOLUME.fga ? Math.max(ctx.otal, ctx.dtal) + LOW_VOLUME.margin : Infinity;
}

function displayTalentUnheld(ctx: TierGateContext): number {
  // 2026-09-27: the user's tier table (tierCalibration.ts) decides the number for the 200 players
  // it covers; everyone else keeps the rules below, held under the top of All-star.
  const legacy = legacyDisplayTalent(ctx);
  if (ctx.playerName && ctx.rawTal !== undefined && tierCalibrationFor(ctx.playerName)) {
    const name = ctx.playerName;
    const calibrated = calibratedDisplayTalent(name, ctx.spanLabel, ctx.rawTal, windowMeasure(legacy, ctx.rawTal), () => reviewedWindow(name));
    if (calibrated !== undefined) return withBandOffset(name, ctx.spanLabel, calibrated);
  }
  if (!ctx.playerName) return legacy;
  const held = Math.min(UNCALIBRATED_DISPLAY_MAX, legacy);
  return ALL_STAR_FLOOR.selections > 0 && ctx.spanLabel && allStarSelectionsIn(ctx.playerName, spanEndYears(ctx.spanLabel)) >= ALL_STAR_FLOOR.selections ? Math.max(held, Math.min(ALL_STAR_FLOOR.tal, held + ALL_STAR_FLOOR.maxLift * allStarLiftShare(ctx))) : held;
}
/** 2026-11-12 (the user: "Lepszy sygnał tego, kto jest All-Starem, to sam mecz gwiazd … spróbuj tych
 * one time i 2x", then "rób próg 2"): a window outside the table with at least `selections` All-Star
 * Game selections reads at least the card's All-star line (78). Real SRS 0.8514 → 0.8539, game
 * 0.8171 → 0.8226, All-star best windows 55 → 145 (one selection: 0.8554 / 0.8244, 235, but one-time
 * picks such as Gatling and Magloire). Bowen and Battier, never All-Stars, stay Starters.
 * `AS_FLOOR=0` turns it off. */
// 2026-11-13: lifts at most `maxLift` (the user: Johnny Green 33 → 78 "gruba przesada"); 20, not 10,
// keeps the pyramid (All-star best windows 64 at 10, 90 at 20 against 72 All-NBA; real 0.8572 → 0.8578,
// game 0.8089 → 0.8081).
/** 2026-12-10 (`AS_TS`, measurement; the user: Chenier 1973-75 at 76 on TS 48.6%): the All-Star lift shrinks with a
 * window's true shooting under its position / era baseline — the full lift at the baseline, none at `AS_TS` below it
 * (0 = off). An All-Star who scored inefficiently was picked for volume, not value. */
const AS_TS = Number(envVar('AS_TS') ?? '0.04');
function allStarLiftShare(ctx: TierGateContext): number {
  if (!AS_TS || !ctx.playerName || !ctx.spanLabel) return 1;
  const span = draftPool.find((p) => p.playerName === ctx.playerName && p.spanLabel === ctx.spanLabel);
  if (!span || span.box.tsPct <= 0) return 1;
  const rel = span.box.tsPct - positionAdjustedTsBaseline(span.primaryPosition, span.fga, span.spanLabel);
  return Math.max(0, Math.min(1, 1 + rel / AS_TS));
}
const ALL_STAR_FLOOR = { selections: 2, tal: 78, maxLift: 20 };

/**
 * 2026-11-13 (the user's TAL Board review: Kevin Johnson O 81 / D 40 above Billups O 82 / D 80, Jaylen
 * Brown 84 on O 74 / D 49 — "tam gdzie poszła ręczna korekta trzeba dostosować"): inside the band of
 * the user's tier a tabled player stands by his card's own O-TAL / D-TAL blend (0.6 / 0.4, as TAL
 * weighs them) among the tier's tabled players, plus his nudge — not by raw TAL. All his windows move
 * by the same points. The user's own number (`USER_TAL_TARGET`: Magic = Bird, KD = Kobe, Russell 89)
 * wins over the placement. `BAND_BY_OD=0` turns the placement off (targets stay).
 */
// Measured with the rest of 2026-11-13's package: real 0.8571 → 0.8572, game 0.8077 → 0.8089.
const BAND_BY_OD = true;
const bandPlaceCache = new Map<string, number | null>();
const tierBlendRange = new Map<OverallTier, [number, number]>();
function reviewedSpanOf(name: string): PlayerSpan | undefined {
  const entry = tierCalibrationFor(name);
  const key = normalizePlayerName(name);
  return entry && draftPool.find((p) => normalizePlayerName(p.playerName) === key && p.spanLabel === entry.spanLabel);
}
const odBlend = (ctx: TierGateContext) => 0.6 * ctx.otal + 0.4 * ctx.dtal;
/** The player's number inside his band: the user's own (`USER_TAL_TARGET`) or his O / D blend's place. */
function bandPlace(name: string): number | undefined {
  const key = normalizePlayerName(name);
  const hit = bandPlaceCache.get(key);
  if (hit !== undefined) return hit ?? undefined;
  let place: number | null = null;
  const entry = tierCalibrationFor(name);
  const target = userTalTarget(name);
  const span = reviewedSpanOf(name);
  const band = entry && calibrationBand(entry.tier);
  if (target !== undefined) place = target;
  // GOAT and Legend keep the user's own order (LeBron's windows, Curry, Jokić), and the placement
  // replaces the raw-TAL ordering the old nudges corrected, so it reads without them.
  else if (BAND_BY_OD && entry && span && band && entry.tier !== 'GOAT' && entry.tier !== 'Legend' && !hasUserWindowOrder(name)) {
    let range = tierBlendRange.get(entry.tier);
    if (!range) {
      const blends = (tabledPlayersByTier().get(entry.tier) ?? []).map((n) => reviewedSpanOf(n)).filter((p): p is PlayerSpan => !!p).map((p) => odBlend(tierContextFor(p)));
      range = [Math.min(...blends), Math.max(...blends)];
      tierBlendRange.set(entry.tier, range);
    }
    const [lo, hi] = band;
    const share = range[1] > range[0] ? (odBlend(tierContextFor(span)) - range[0]) / (range[1] - range[0]) : 1;
    place = Math.max(lo, Math.min(hi, Math.round(lo + share * (hi - lo))));
  }
  bandPlaceCache.set(key, place);
  return place ?? undefined;
}
/** The reviewed window reads the place; every other window of the player reads at most that. */
function withBandOffset(name: string, spanLabel: string | undefined, value: number): number {
  const place = bandPlace(name);
  if (place === undefined) return value;
  const placed = spanLabel === tierCalibrationFor(name)?.spanLabel ? place : Math.min(value, place);
  return Math.min(userTalCeiling(name), placed);
}

function legacyDisplayTalent(ctx: TierGateContext): number {
  const smoothed = smoothedDisplayTalent(ctx);
  return smoothed;
}

/**
 * The reviewed window's measure and raw TAL as they stood when the table was last reviewed
 * (`src/data/calibrationAnchors.json`, written by `scripts/buildCalibrationAnchors.ts`).
 * 2026-09-28: frozen because the live measure jumps when an engine change nudges the reviewed
 * window across a tier line (Conley 2015-17: engine TAL 79 -> 80 moved every other Conley window
 * down 7). With the anchor frozen, each other window moves only by its own change.
 */
const CALIBRATION_ANCHORS = calibrationAnchors as Record<string, { measure: number; rawTal: number }>;
function reviewedWindow(playerName: string): { measure: number; rawTal: number } | undefined {
  return CALIBRATION_ANCHORS[normalizePlayerName(playerName)] ?? liveReviewedWindow(playerName);
}

const reviewedWindowCache = new Map<string, { measure: number; rawTal: number } | undefined>();
/** `windowMeasure` and raw TAL of the window the user tiered, from the engine as it is now. */
export function liveReviewedWindow(playerName: string): { measure: number; rawTal: number } | undefined {
  const key = normalizePlayerName(playerName);
  if (reviewedWindowCache.has(key)) return reviewedWindowCache.get(key);
  const entry = tierCalibrationFor(playerName);
  const span = entry && draftPool.find((candidate) => normalizePlayerName(candidate.playerName) === key && candidate.spanLabel === entry.spanLabel);
  let result: { measure: number; rawTal: number } | undefined;
  if (span) {
    const ctx = tierContextFor(span);
    const rawTal = ctx.rawTal ?? ctx.tal;
    result = { measure: windowMeasure(legacyDisplayTalent(ctx), rawTal), rawTal };
  }
  reviewedWindowCache.set(key, result);
  return result;
}

function smoothedDisplayTalent(ctx: TierGateContext): number {
  const own = unsmoothedDisplayTalent(ctx);
  if (!ctx.playerName || !ctx.spanLabel) return own;
  if (namedDisplayTal(ctx.playerName, ctx.spanLabel) !== undefined) return own;
  const flavour = ctx.isSixthMan !== undefined && sixthManContextProvider ? 's' : 'p';
  const key = `${flavour}|${normalizePlayerName(ctx.playerName)}|${ctx.spanLabel}|${ctx.tal}`;
  const hit = smoothedDisplayCache.get(key);
  if (hit !== undefined) return hit;
  let sum = SMOOTH_OWN_WEIGHT * own;
  let weight = SMOOTH_OWN_WEIGHT;
  for (const neighbour of neighbourSpans(ctx.playerName, ctx.spanLabel)) {
    const neighbourCtx = flavour === 's' && sixthManContextProvider ? sixthManContextProvider(neighbour) : tierContextFor(neighbour);
    sum += SMOOTH_NEIGHBOUR_WEIGHT * unsmoothedDisplayTalent(neighbourCtx);
    weight += SMOOTH_NEIGHBOUR_WEIGHT;
  }
  const result = Math.round(sum / weight);
  smoothedDisplayCache.set(key, result);
  return result;
}

function tierBand(tier: OverallTier): [number, number] {
  if (tier === 'GOAT') return [OVERALL_TIER_FLOORS.find(([, n]) => n === 'Legend')![0], Infinity];
  if (tier === 'Sixth Man') return [tierFloor('Role Player'), tierCeiling('Sixth Man')];
  return [tierFloor(tier), tierCeiling(tier)];
}

/**
 * The badge. The rule tier above (`ruleTierForSpan`) stands whenever the smoothed number still
 * sits inside that tier's band; when smoothing moved the number out of it, the badge follows the
 * number, so badge and number never disagree. The GOAT relabel survives on a Greatest-peak number.
 */
/**
 * 2026-11-05, the user's label scale ("Legend 99-96, MVP 94-90, 89-84 All NBA, 83-78 all-star, 77-65
 * starter, 64-50 role player"; Role Player kept from 45 — the 2026-11-04 call against 30-minute
 * starters reading Bench Warmer): the tier the player cards show. Labels only — the engine's own
 * tiers (`overallTierForSpan`: minute profiles, tier caps, the AI) keep `OVERALL_TIER_FLOORS`, so
 * relabelling moves no number and no minute. GOAT and Sixth Man keep their own labels.
 */
const DISPLAY_TIER_FLOORS: ReadonlyArray<readonly [number, OverallTier]> = [
  [0, 'Cigarette Butt'],
  [35, 'Bench Warmer'],
  [45, 'Role Player'],
  [65, 'Starter'],
  [78, 'All-star'],
  [84, 'All-NBA'],
  [90, 'MVP'],
  [96, 'Legend'],
];
// 2026-12-22 (PB2; the user: Magic reads MVP, not Legend): the badge reads the game's own talent (2.0 with LEGACY) on the
// same floors, with no position gates or hand calibration — one scale. 100+ is GOAT.
let pb2SpanByKey: Map<string, PlayerSpan> | null = null;
export function displayTierForSpan(ctx: TierGateContext): OverallTier {
  if (PB2 && ctx.playerName && ctx.spanLabel) {
    pb2SpanByKey ??= new Map(draftPool.map((sp) => [`${normalizePlayerName(sp.playerName)}|${sp.spanLabel}`, sp]));
    const sp = pb2SpanByKey.get(`${normalizePlayerName(ctx.playerName)}|${ctx.spanLabel}`);
    if (sp) { const t = effectiveTalent(sp); if (t >= 100) return 'GOAT'; let shown: OverallTier = 'Cigarette Butt'; for (const [floor, named] of DISPLAY_TIER_FLOORS) if (t >= floor) shown = named; return shown; }
  }
  const tier = overallTierForSpan(ctx);
  if (tier === 'GOAT' || tier === 'Sixth Man') return tier;
  const number = displayTalentForSpan(ctx);
  let shown: OverallTier = 'Cigarette Butt';
  for (const [floor, named] of DISPLAY_TIER_FLOORS) if (number >= floor) shown = named;
  return shown;
}

export function overallTierForSpan(ctx: TierGateContext): OverallTier {
  const tier = overallTierUnheld(ctx);
  const hold = rimBonusHold(ctx);
  return hold && tierRank(tier) > tierRank(hold) ? hold : tier;
}

function overallTierUnheld(ctx: TierGateContext): OverallTier {
  const calibration = ctx.playerName ? tierCalibrationFor(ctx.playerName) : undefined;
  if (calibration) {
    if (ctx.spanLabel === calibration.spanLabel) return calibration.tier;
    const number = displayTalentForSpan(ctx);
    const byNumber: OverallTier = number >= 100 ? 'GOAT' : overallTier(number);
    return tierRank(byNumber) > tierRank(calibration.tier) ? calibration.tier : byNumber;
  }
  const legacy = legacyOverallTierForSpan(ctx);
  return ctx.playerName && tierRank(legacy) > tierRank(UNCALIBRATED_TIER_MAX) ? UNCALIBRATED_TIER_MAX : legacy;
}

function legacyOverallTierForSpan(ctx: TierGateContext): OverallTier {
  const rule = ruleTierForSpan(ctx);
  const number = displayTalentForSpan(ctx);
  const [lo, hi] = tierBand(rule);
  if (number >= lo && number <= hi) return rule;
  const byNumber = overallTier(number);
  if (rule === 'GOAT' && byNumber === 'Legend') return 'GOAT';
  return byNumber;
}

/**
 * 2026-08-19, user's explicit ask ("CAP ma nie być tylko wizualny ale faktycznie funkcjonujący"
 * — the cap should not be just visual but actually functioning): full-pool scan found 242 spans
 * (117 distinct players, up to a 21-point gap — Brent Barry 86->65, Baron Davis 86->65) where
 * `computeTalent` (the number every real gameplay decision — rotation assignment, `talentScore`/
 * `benchDepthScore`/`fitScore`, most of `aiDrafter.ts`'s own bonus/malus checks) and
 * `displayTalentForSpan` (the number the badge shows, and the ONE thing `aiDrafter.ts`'s own main
 * pick-value formula already used) genuinely disagreed. Not a hypothetical inconsistency — it's
 * why Brent Barry's real AI-draft value (86) never matched what his own displayed grade (65)
 * implied he should be worth.
 *
 * `effectiveTalent` is now the one canonical "how good is this player, for every real gameplay
 * purpose" number — memoized (same shape as `computeTalent`'s own `talentCache`, since this is
 * called from the same hot rotation/draft loops) rather than recomputing `tierContextFor`'s own
 * several `computeTalent`/`computeOffensiveTalent`/`computeDefensiveTalent` lookups on every call
 * — those are already individually memoized, but the extra grade/tier-cap arithmetic on top of
 * them isn't free at draft-simulation scale. `computeTalent` itself stays exported and untouched
 * for the few callers that genuinely want the pre-tier-cap raw number (this function, `talent.ts`'s
 * own internal ceiling math, evidence/debug reporting) — this is deliberately the new default for
 * everything that makes a real, in-game decision.
 */
const effectiveTalentCache = new Map<string, number>();
// 2026-12-11 (`TAL_NUDGE`, measurement; the user: Nash's teams beat Overall by +1.2 SRS over 12 seasons): "Name_With_Underscores:points,…"
// added to every window's TAL.
const TAL_NUDGE_ENV = new Map((envVar('TAL_NUDGE') ?? '').split(',').filter(Boolean).map((e) => { const [n, v] = e.split(':'); return [normalizePlayerName(n.replace(/_/g, ' ')), Number(v)] as [string, number]; }));

// 2026-12-22 (`PB2=1`, Primeball 2.0 → silnik 1.0): talent gracza z modelu 2.0 (TAL all-time + 0.1 × LEGACY, exportPb2.mjs).
// 2026-12-23 (użytkownik: „czy Duncan powinien być 3.?”, „KG z 92 dziwnie wygląda”): przeliczenie po WARTOŚCI, nie po miejscu.
// Krzywa: wielomian 3. stopnia dopasowany (najmniejsze kwadraty) do par „wartość 2.0 ↔ ten sam kwantyl talentu 1.0” w top 300 —
// w 1.0 miejsca 5–14 mają ten sam sufit (96–97), więc kwantyle wprost spłaszczyłyby czołówkę; poniżej 300. miejsca kwantyle
// (liniowo między sąsiednimi miejscami). Prawie remis w 2.0 (Duncan 4.529, Hakeem 4.526) zostaje prawie remisem w grze.
import pb2Raw from '../data/pb2Talent.json';
import { USER_WINDOW_ORDER } from '../data/userTierCalibration';
import { pb2PeakSpan, pb2SpanMean } from './pb2Peak';
const PB2 = (envVar('PB2') ?? '1') === '1'; // 2026-12-22: domyślnie włączone (zgoda użytkownika); PB2=0 przywraca talent 1.0
let pb2Map: Map<string, { m: number; slope: number }> | null = null; const pb2Best = new Map<string, number>();
const PB2_FIT_TOP = 300; const PB2_TOP_K = 0.23; const PB2_STRETCH_RANK = 50; const PB2_TOP3_TALENT = 99.5;
function cubicFit(x: number[], y: number[]): (v: number) => number {
  const A = Array.from({ length: 4 }, () => new Array<number>(5).fill(0));
  for (let i = 0; i < x.length; i++) { const p = [1, x[i], x[i] ** 2, x[i] ** 3]; for (let r = 0; r < 4; r++) { for (let c = 0; c < 4; c++) A[r][c] += p[r] * p[c]; A[r][4] += p[r] * y[i]; } }
  for (let c = 0; c < 4; c++) { let piv = c; for (let r = c + 1; r < 4; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r; [A[c], A[piv]] = [A[piv], A[c]];
    for (let r = 0; r < 4; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 5; k++) A[r][k] -= f * A[c][k]; } }
  const k = A.map((row, i) => row[4] / row[i]); return (v) => k[0] + k[1] * v + k[2] * v * v + k[3] * v * v * v;
}
function pb2Talent(span: PlayerSpan, own: number): number | null {
  if (!pb2Map) {
    const best = new Map<string, number>();
    for (const sp of draftPool) { const k = normalizePlayerName(sp.playerName); const v = precomputedEffectiveTalent(sp.id) ?? displayTalentForSpan(tierContextFor(sp)); if (v > (best.get(k) ?? -1e9)) best.set(k, v); }
    const raw = Object.entries(pb2Raw as Record<string, number>).map(([n, v]) => [normalizePlayerName(n), v] as const).filter(([k]) => best.has(k)).sort((a, b) => b[1] - a[1]);
    const v1 = raw.map(([k]) => best.get(k)!).sort((a, b) => b - a); const xs = raw.map(([, v]) => v);
    const J = Math.min(PB2_FIT_TOP, raw.length) - 1; const f = cubicFit(xs.slice(0, J + 1), v1.slice(0, J + 1)); const fJ = f(xs[J]);
    // 2026-12-23 (użytkownik: „Jordan i LeBron są zbyt mocni w porównaniu do reszty POD GRĘ”): powyżej 3. gracza 2.0 nadwyżka
    // krzywej × PB2_TOP_K (0.45) — Jordan 107 → ~101, LeBron 105 → ~100 (dalej GOAT 100+), 3. miejsce bez zmian (96).
    const x3 = xs[Math.min(2, xs.length - 1)], f3 = f(x3);
    // 2026-12-23 (użytkownik: „Curry, Shaq nie są za nisko?” → „rozciągnij skalę czołówki”): w 1.0 miejsca 3–14 siedzą na sufitcie
    // Legend (95–97), więc czołówka była ściśnięta w 1–2 punkty. Od 50. miejsca w górę krzywa rozciągnięta liniowo tak, że 3. gracz
    // ma talent 99.5 (PRIME 99); 50. i niżej bez zmian. Powyżej 3. gracza nadwyżka × PB2_TOP_K (0.23) — Jordan, LeBron zostają 102 / 101.
    const xL = xs[Math.min(PB2_STRETCH_RANK - 1, J)], fL = f(xL), st = (PB2_TOP3_TALENT - fL) / (f3 - fL);
    const at = (x: number): number => {
      if (x > x3) return PB2_TOP3_TALENT + PB2_TOP_K * (f(x) - f3);
      if (x > xL) return fL + st * (f(x) - fL);
      if (x >= xs[J]) return f(x);
      for (let i = J + 1; i < xs.length; i++) if (x >= xs[i]) { const [x0, y0, x1, y1] = [xs[i - 1], i - 1 === J ? fJ : v1[i - 1], xs[i], v1[i]]; return Math.min(fJ, x0 === x1 ? y0 : y1 + ((x - x1) * (y0 - y1)) / (x0 - x1)); }
      return v1[v1.length - 1];
    };
    // 2026-12-23: nachylenie do kształtu kariery — średnie na ±0.15 (kwantyle poniżej top 300 są schodkowe), co najmniej 3.
    pb2Map = new Map(raw.map(([k, v]) => [k, { m: at(v), slope: Math.max(3, (at(v + 0.15) - at(v - 0.15)) / 0.3) }]));
    for (const [k, v] of best) pb2Best.set(k, v);
  }
  const k = normalizePlayerName(span.playerName); const e = pb2Map.get(k); if (e === undefined) return null;
  // Szczyt wg 2.0 dostaje wartość 2.0. 2026-12-23: inne okna — różnica ich sezonów w 2.0 względem szczytu (okno z co najmniej 2
  // sezonami w 2.0), inaczej różnica względem najlepszego okna gracza w 1.0 (Kareem przed 1974); nigdy powyżej szczytu. Wcześniej różnica w 1.0 przenosiła kalibrację pojedynczych okien
  // (Duncan 2001-03 o 10 nad sąsiednimi) i okna spoza danych 2.0 (Hayes 1973-75, Siakam, Kareem 1975-77) wyskakiwały nad szczyt.
  const peak = pb2PeakSpan(span.playerName); const w = pb2SpanMean(span), p = peak ? pb2SpanMean(peak) : null;
  // A player whose windows the user ordered by hand (USER_WINDOW_ORDER, LeBron): his 1.0 shape stays — the best window gets the 2.0 value.
  const off = USER_WINDOW_ORDER[span.playerName] ? own - (pb2Best.get(k) ?? own) : peak && peak.id === span.id ? 0 : w && p && w.n >= 2 ? e.slope * (w.mean - p.mean) : own - (pb2Best.get(k) ?? own);
  return e.m + Math.min(0, off);
}
/**
 * 2026-12-31 (the user's yes to the table: Patty Mills 80 -> 72, Isaiah Joe 76 -> 72, Vlade Divac 81 -> 78): a man who played under 27 minutes a
 * game is rated on rates a full night would have worn down, so each minute short costs `per` talent, at most half of what he has over
 * `floor` (a deep reserve stays what he is). 600 real teams: 0.903 -> 0.902, the forecast 0.730 -> 0.731.
 */
const FEW_MINUTES = { from: 27, per: 1.2, floor: 50, share: 0.5 };
function fewMinutes(span: PlayerSpan, talent: number): number {
  const mpg = realSpan(span)?.mpg;
  return mpg === undefined ? 0 : Math.max(0, Math.min(FEW_MINUTES.per * (FEW_MINUTES.from - mpg), FEW_MINUTES.share * (talent - FEW_MINUTES.floor)));
}
/**
 * 2026-12-31 (the user: "Widzisz jeszcze jakiś dziwnych graczy?", "Dla mnie np Ray Allen", "tak, rozszerz regułę"): what the team did with a man on
 * the floor put helpers of great teams over All-Stars (Danny Green 83, Ray Allen 82, Amar'e Stoudemire 78). A man's best window moves towards what his
 * numbers and his honours say (scripts/buildCareerPull.ts writes [the move, the talent it was measured at]), his other windows less the further
 * they are below it, so the order of his own years stays.
 */
import careerPullData from '../data/careerPull.json';
const CAREER_PULL = (envVar('CAREER_PULL') ?? '1') === '1'; const PULL_FADE = 15;
function careerPull(span: PlayerSpan, talent: number): number {
  const to = CAREER_PULL ? (careerPullData as unknown as Record<string, [number, number]>)[normalizePlayerName(span.playerName)] : undefined;
  return to ? to[0] * Math.max(0, Math.min(1, 1 - (to[1] - talent) / PULL_FADE)) : 0;
}
export function effectiveTalent(span: PlayerSpan): number {
  const cached = effectiveTalentCache.get(span.id);
  if (cached !== undefined) return cached;
  // Production builds ship this precomputed (precomputedTiers.ts) — same value, no start-up cost.
  // 2026-12-22: the precomputed value (production builds) is already the FINAL talent — `buildPrecomputedTiers` stores
  // `effectiveTalent` itself, Primeball 2.0 included. Re-applying PB2 on top of it inflated the peaks (Bird, Hakeem read GOAT
  // on the site only), so PB2 runs only on the live value.
  const pre = precomputedEffectiveTalent(span.id);
  let result = (pre ?? displayTalentForSpan(tierContextFor(span))) + (TAL_NUDGE_ENV.get(normalizePlayerName(span.playerName)) ?? 0);
  if (PB2 && pre === undefined) { const m = pb2Talent(span, result); if (m !== null) result = m; }
  if (pre === undefined) result -= fewMinutes(span, result);
  if (pre === undefined) result += careerPull(span, result);
  effectiveTalentCache.set(span.id, result);
  return result;
}


/**
 * Builds a span's real `TierGateContext` — moved here from `DraftBoard.tsx` (2026-08-14, the
 * `ELITE_TALENT_FGA_PENALTY_DAMPENING`/Tatum investigation) so `aiDrafter.ts` (a pure engine
 * file) can compute a real tier-capped value for a draft candidate without importing from a
 * React component, which was the wrong dependency direction (engine importing UI). `DraftBoard.tsx`
 * re-exports this for its own and `DraftPoolBrowser.tsx`'s existing call sites — no behavior
 * change there, purely a move.
 */
export function tierContextFor(rawSpan: PlayerSpan): TierGateContext {
  // Production builds ship this precomputed (precomputedTiers.ts), with the sixth-man flag this one goes without.
  const made = precomputedTierContext(rawSpan);
  if (made) {
    delete made.isSixthMan;
    return made;
  }
  const span = ratingSpan(rawSpan);
  const playoffBpm = playoffBpm2ForSpan(span);
  return {
    position: span.primaryPosition,
    tal: computeTalent(span),
    otal: computeOffensiveTalentBase(span),
    otalUncapped: computeUncappedOffensiveTalentBase(span),
    dtal: computeDefensiveTalentBase(span),
    fga: span.fga,
    playerName: span.playerName,
    spanLabel: span.spanLabel,
    rawTal: rawUncappedTalent(span),
    minutes: estimatedMinutesPerGame(span) ?? undefined,
    teamSrs: (TEAM_CONTEXT as Record<string, number>)[span.id],
    playoffCollapse: playoffTalentTerm(span),
    spacing: computeSpacing(span),
    apg: span.box.apg,
    talWithoutEliteDefenseBonus: computeTalentWithoutEliteDefenseBonus(span),
    talWithoutBridge: computeTalentWithoutBridge(span),
    realValueFloor: realValueTierFloor(span) ?? undefined,
    playoffValidatedAllNba:
      madeAllNbaInSpan(span.playerName, span.spanLabel) &&
      playoffBpm !== null &&
      playoffBpm.bpm >= 4 &&
      playoffBpm.reliability >= 0.5 &&
      // 2026-09-24: a hack-exposed lob-catcher (DeAndre Jordan 2014-16, FT% .42) does not get the
      // guaranteed All-NBA 82 on a raw 69 — see `hackLiabilityPenalty` (talent.ts).
      hackLiabilityPenalty(span) < HACK_DISQUALIFIES_ALL_NBA_FLOOR_AT,
  };
}
