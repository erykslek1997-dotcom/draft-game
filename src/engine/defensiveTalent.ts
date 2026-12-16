import { tierCalibrationFor } from './tierCalibration';
import type { PlayerSpan, Position } from '../data/schema';
import { isLowActivity } from './skills';
import { eraStocksEstimate } from './preStocks';
import { envVar } from './env';
import { matchupCarry, matchupWindow, pbpMatchupWindow } from './matchupDifficultyLookup';
import { allDefenseVoteShare } from './allDefenseVotesLookup';
import { eraBlocksPerGame, spanEndYears } from './era';
import { per36 } from './minutesPerGame';
import { athleticismScoreForSpan } from './athleticismLookup';
import { ratingSpan } from './ratingPosition';
import { normalizePlayerName } from '../data/schema';
import { realSpan } from './realAdvancedLookup';
import { apbrDrapmAround } from './apbrRapmLookup';
import DRAPM_ESTIMATE from '../data/drapmEstimate.json';
import preBpmDwsData from '../data/preBpmDefensiveWinShares.json';
import { draftPool } from '../data/draftPool';
import { computeDefensiveImpact } from './defense';
import { darkoDefenseBonus, darkoDefenseShortfall, realDefenseExcessDetail } from './darkoCorrection';
import { functionalPosition } from './functionalPosition';
import { allDefenseSelections, dpoyAwards, hasDefenseAwardCoverage, individualDefenseRate, individualDefenseRateWithNeighbours } from './defensiveAccolades';
import { getBodyWeightLbs, getHeightInches } from '../data/heightLookup';
import { teamDefenseContextForSpan } from './teamDefenseLookup';
import { bpm2CoverageForSpan, ddpmCoverageForSpan, matchupCoverageForSpan, raptorCoverageForSpan } from './blendedDefenseLookup';
import { playoffImpactForSpan } from './playoffImpact';
import { namedShiftFor, namedShiftRegistered } from './namedShift';
import { blendWithNeighbours, neighbourWindowsFor, neighbourWindowsRegistered, onNeighbourWindowsRegistered } from './neighbourWindows';
import { withHustleBonus } from '../data/hustleDefenders';

/**
 * D-TAL — "how good is this player defensively," 0-100, per position.
 *
 * Split out of talent.ts because it is now a **display metric with its own calibration**, no
 * longer just TAL's defense component rescaled. The old version was `DEFENSE_FLOOR + (defense -
 * DEFENSE_FLOOR) * scalePerPosition`, and it had three diagnosed problems, all of which the
 * user's own player-by-player ratings pointed at:
 *
 * 1. **No resolution in the bottom half.** It inherited TAL's `DEFENSE_FLOOR` (20) — a floor
 *    that exists so a Nash-type offensive engine isn't over-punished in the *blend* — and then
 *    scaled linearly off it. The floor sat at or above the median at PG/SG/SF, so 72% of pool
 *    spans (2,257 of 3,113) graded F, and "bad defender," "indifferent defender" and
 *    "replacement-level bench guy" were literally the same grade. Reggie Miller, Kyrie Irving,
 *    Damian Lillard, Anthony Edwards and Kevin Durant all read F.
 * 2. **Anchored to the single best-ever span at each position**, which piles the whole
 *    distribution into the bottom of the scale: Rudy Gobert graded C+ and Victor Wembanyama C
 *    because centers are measured against Ben Wallace's 2001-03.
 * 3. **Rebounding oversold, on-ball defense invisible.** See the two mechanisms below.
 *
 * Replaced with a per-position **percentile ladder** — the same shape `spacing.ts` uses, and for
 * the same reason: a linear min/max scale against an outlier anchor is unreadable, while rungs
 * at real percentiles of the span dataset spread the population across the grade bands. Nothing
 * here feeds `computeTalent`: TAL still uses its own `normalizedComponents`, and
 * `portability.ts` reads `normalizedDefenseForFit` (the pre-change formula, kept bit-identical
 * on purpose) so POR — which does feed TAL via `portabilityBonus` — is untouched.
 */

/**
 * Rebounding gets **diminishing returns above each position's 70th percentile**, rather than the
 * flat `rpg * paceFactor * 0.9` the box formula uses throughout.
 *
 * Rebounding is real defensive value (it ends possessions) but it's the most *available* number
 * in a box score, and it was crowding out everything else: it makes up ~32-38% of the median
 * big's raw defense, and the top of the range is pure volume — Bill Russell 17.3, Wilt 18.5,
 * Dennis Rodman 14.1, all larger than most players' entire defensive score. Trimming the tail
 * is what correctly separates rebound-heavy but weak on-ball bigs (Karl-Anthony Towns) from
 * event-generating rim protectors (Gobert, Wembanyama, Jaren Jackson Jr.) at the same rpg.
 *
 * Diminishing rather than capped, so a historic rebounder still gets credited for being one —
 * a hard cap read Russell and Rodman as ordinary, which is worse than the problem being fixed.
 *
 * `talent.ts`'s guards-only `reboundingVersatilityBonus` is deliberately **not** applied here.
 * It exists to stop TAL under-rating Magic Johnson and is calibrated for that; in this view it
 * simply re-credits the rebounding volume that was just trimmed, and it read Luka Dončić's 8 rpg
 * as defensive value (D-TAL 71, B-, for one of the league's weaker defenders) when tested.
 *
 * 2026-09-23: the trim itself moved to `defense.ts` (`reboundTrim`, exported) so it applies once,
 * inside `computeDefensiveImpact`, upstream of the ladder AND the DARKO-correction "expected"
 * baseline both — previously this file trimmed only its own `displayDefenseRaw` read, so the box
 * impact `darkoDefenseBonus` regresses against still saw the untrimmed excess, part of the same
 * box-formula/DARKO-correction coupling the Curry investigation found the same session. See that
 * function's own docstring for the measured Wallace/Gobert-preserving, Magic/Barkley-reducing
 * comparison against fully removing rebounding instead.
 */
/** Display-only cap on the DARKO defensive malus, well above TAL's own conservative 5 (see
 * `darkoDefenseShortfall`). The point isn't to punish harder, it's to stop the cap saturating:
 * at 5, everyone from a -1.0 DDPM defender to a -2.5 one gets the same subtraction, which is
 * how Billups (-1.0) ended up reading as a *worse* defender than Lillard (-2.0). The bonus side
 * keeps TAL's cap of 9 — raising that instead would have lifted Stephen Curry, whose bonus is
 * already saturated off Golden State's team defense, which is the opposite of the goal here. */
const MAX_DISPLAY_DARKO_MALUS = 14;

/**
 * How much of the distance to 100 a fully-recognized individual defender earns on top of the
 * ladder (see `defensiveAccolades.ts` for why accolades are used at all, and only here).
 *
 * Proportional to remaining headroom rather than a flat number of points, for two reasons: it
 * can't push anyone past 100, and it tapers automatically at the top, so All-Defense credit
 * moves an invisible-in-the-box-score stopper a long way (Bruce Bowen: box-score defensive
 * impact 15.6, below the SF median, ladder 68 -> 87) while barely nudging players the box score
 * and DARKO already rate correctly (Ben Wallace 100 either way).
 */
const INDIVIDUAL_DEFENSE_HEADROOM_SHARE = 0.6;

/**
 * Ladder rungs: the raw-defense value at each percentile of that position's spans across the
 * full ~13,000-span dataset, paired with the D-TAL points it maps to. Linearly interpolated
 * between rungs. Regenerate with `scripts/calibrateDefensiveTalent.ts` (its `report` mode prints
 * these paste-ready) after **any** change to `computeDefensiveImpact`, the DARKO correction, or
 * the two constants above — the rung positions are percentiles of the raw formula, so they go
 * stale silently if that formula moves.
 *
 * The points column is deliberately steep at the top and shallow in the middle. Fitted, not
 * guessed: `calibrateDefensiveTalent.ts` grid-searches the ladder shape, the rebounding
 * threshold/rate, the malus cap, and the accolade weights against the user's own ratings for 27
 * players plus guardrail bands for 19 more (established all-time defenders that must stay high,
 * known non-defenders that must stay low). This shape lands 38 of those 46 in band (see the
 * 2026-08-03 recalibration note on `LADDER_RAW_BY_POSITION` below for the most recent re-fit).
 */
/**
 * Ceiling for a span whose elite box-score defensive production is **corroborated by nothing**:
 * no All-Defense/DPOY selection overlapping it, and no positive DARKO residual either.
 *
 * The ladder converts "percentile of defensive box production" into a grade, and for a span
 * with a corrective signal that's fine — but pre-1997 players have no DARKO at all, so if they
 * also never made an All-Defense team the box score is the *only* input and volume alone can
 * carry them into the top decile. The old compressed scale hid this by grading nearly everyone
 * low; the ladder exposed it, and the first run graded Charles Barkley A-, Chris Mullin B+ and
 * George Gervin B+ — Barkley in particular is a player this project has already checked against
 * Ben Taylor's own writing ("never a positive on D," 9 below-average defenses in 10 seasons).
 *
 * Asymmetric and scoped, per the project's durable lesson: it only ever subtracts, only from
 * spans with zero corroborating evidence — "productive, unconfirmed" is a real and fair reading
 * of Barkley's rebounding-and-steals profile. Spans with a real DARKO bonus (Shawn Marion, Andre
 * Iguodala, Lonzo Ball) are exempt because the data does corroborate them, and pre-1969 spans
 * predate All-Defense entirely but sit far below this ceiling anyway (no steals/blocks were
 * recorded before 1973-74, so their raw is rebounding-only) — the ceiling never binds there.
 *
 * 2026-09-23, user ask ("Magic i Barkley bliżej 60, okolice C"): lowered 78 -> 58 (was originally
 * pinned at the top of the B band; now sits at the top of C+). Swept every integer 50-60 against
 * both the headline pair and the full 46-name reference suite — 58 is the first value (walking
 * down from 78) that reaches the suite's best-observed score (8/46 miss, tied with 50-57; 59+
 * regresses to 9/46 as James Harden's own ceiling breaks through his 0-58 target) while landing
 * Barkley/Magic closest to the requested ~60 (55/64 at 58, vs e.g. 48/58 at 50 — Barkley and Magic
 * pull in opposite directions as this constant moves, so no single value lands both exactly on
 * 60; minimized summed distance instead). Curry (67) and Dirk (58) both already sit clear of this
 * ceiling in that range and were unaffected by the whole sweep.
 */
const UNCORROBORATED_CEILING = 58;

/** 2026-08-03: both the ladder's point values (this array) and the raw rungs below it
 * regenerated by `calibrateDefensiveTalent.ts report` after matchup-defense data was added as a
 * third real defensive source (see darkoCorrection.ts's blendedExcess) — the calibration harness
 * itself had drifted out of sync with the shipped formula (it was still fitting a DARKO-only
 * proxy regression even after RAPTOR was added 2026-07-31), fixed alongside this recalibration.
 * Brought the reference-rating miss count from 11/46 back down to 8/46 (established baseline
 * before today was 7/46) — caught one real transcription bug in the process (this array is the
 * ladder's POINTS output at each rung, not the percentile positions used to derive the raw rungs
 * below; pasting the percentiles here instead gave the wrong shape entirely, 16/46 missed, until
 * cross-checked against `checkDefensiveGradeTargets.ts` directly and traced to this line). Re-run
 * after any future change to `computeDefensiveImpact`, the DARKO/RAPTOR/matchup-defense
 * correction, or the dataset itself. */
// 2026-09-23: rung raw values regenerated (`calibrateDefensiveTalent.ts report`, rebPctile=90/
// rebRate=0.6 — same trim shape as before, now applied inside `computeDefensiveImpact` itself
// via `defense.ts`'s `reboundTrim`, not just here) after moving the rebounding trim upstream —
// see that function's own docstring for why. Points column unchanged; only the raw rungs moved,
// since the raw formula's own distribution shifted once rebounding's excess trims out earlier.
const LADDER_PERCENTILE_POINTS = [5, 20, 32, 45, 54, 66, 75, 84, 92, 99];
const LADDER_RAW_BY_POSITION: Record<Position, number[]> = {
  PG: [-6.03, 4.04, 9.94, 13.24, 16.15, 20.27, 23.61, 26.68, 29.33, 33.71],
  SG: [-6.45, 4.26, 9.59, 12.9, 15.17, 18.92, 22.59, 27.4, 31.63, 38.91],
  SF: [-5.71, 6.07, 11.81, 16.01, 18.72, 22.8, 26.25, 30.15, 34.57, 42.18],
  PF: [-4.63, 8.69, 14.0, 19.4, 22.29, 27.07, 31.15, 35.63, 41.22, 46.84],
  C: [-4.38, 11.27, 18.16, 23.89, 27.34, 33.16, 38.95, 45.54, 51.28, 60.11],
};

const DISPLAY_EXTRA_MIN_SOURCES = 2;
const DISPLAY_EXTRA_SCALE = 9;
const DISPLAY_EXTRA_CAP = 26;

/**
 * Display-only extra credit for a corroborated low-event plus defender the additive
 * `darkoDefenseBonus` can't reach. 2026-09-05, user-reported ("the defense counts solid defenders
 * as weak"): a pool audit vs DARKO/RAPTOR/matchup found ~264 spans — almost all C/PF rebounding
 * anchors who don't block (Kevon Looney real +3.2 reading D-TAL 42; Tiago Splitter, Chuck Hayes,
 * Nick Collison, Nenê, Kendrick Perkins) — where >=2 tracking sources agree the player is a real
 * plus, but `computeDefensiveImpact` is near-zero without blocks and `darkoDefenseBonus`'s +16
 * agreement cap (times `EXCESS_TO_BONUS_SCALE` 6) leaves the box+bonus sum in the 30s-40s. The
 * audit also found ZERO over-crediting (real <= -1 while D-TAL >= 65: n=0), so a one-directional
 * release of the clipped real signal is safe.
 *
 * This is display-only on purpose: `computeDefensiveTalent` feeds `defenseScore` / huntability /
 * matchup DRTG projections (so team defense moves with it — the user's explicit ask), but NOT
 * `computeTalent`'s `rawDefense` blend, which reads the still-capped `darkoDefenseBonus` directly
 * in `talent.ts`. Gated on (a) no All-Defensive accolade — the accolade headroom credit already
 * lifts those — and (b) >=2 tracking sources each clearing +1.0 excess, the same corroboration
 * bar that governs the additive agreement cap. Never subtracts.
 */
/**
 * 2026-09-23, "walidacja" investigation (adjacent spans, near-flat box stats, big D-TAL swing):
 * `strongPositiveSourceCount < DISPLAY_EXTRA_MIN_SOURCES` used to be a hard 0/1 gate — Dirk
 * Nowitzki's box impact barely moves across 2009-11/2010-12/2011-13 (14.1/12.3/12.6) but D-TAL
 * read 34/56/29, because only 2010-12 happened to clear 2 strong-agreeing sources (its neighbors
 * each had exactly 1). Ramping the gate by `strongPositiveSourceCount / DISPLAY_EXTRA_MIN_SOURCES`
 * (0 sources -> 0%, 1 -> 50%, 2+ -> 100%, same cap/scale otherwise) turns that into 46/56/37 —
 * still tracks each span's own real signal strength (2011-13's blendedExcess IS genuinely lower
 * than 2010-12's), just without the artificial cliff from crossing an integer source-count line.
 */
function displayExtraDefenseBonus(span: PlayerSpan): number {
  if (individualDefenseRate(span) > 0) return 0;
  const detail = realDefenseExcessDetail(span);
  if (!detail || !detail.hasTrackingCoverage) return 0;
  if (detail.blendedExcess <= 0) return 0;
  const sourceRamp = Math.min(1, detail.strongPositiveSourceCount / DISPLAY_EXTRA_MIN_SOURCES);
  if (sourceRamp <= 0) return 0;
  const target = Math.min(DISPLAY_EXTRA_CAP, detail.blendedExcess * DISPLAY_EXTRA_SCALE) * sourceRamp;
  return Math.max(0, target - darkoDefenseBonus(span));
}

/** The raw defensive value D-TAL's ladder reads: the shared box-score defensive impact, with
 * rebounding's tail trimmed, corrected by real DARKO plus-minus in both directions, plus a
 * display-only release of corroborated real signal the additive cap clips (`displayExtraDefenseBonus`). */
// 2026-11-28 (the user: Russell / Wilt / Kareem / Frazier): before 1973-74 no steals or blocks were counted; D-TAL
// reads `preStocks.ts`'s estimate instead of the zeros (it replaced the named floors for Russell and Wilt), and a
// window read from it moves `DT_PRE_SHRINK` of the way back to 50 — an estimate, not a count (Kareem 1969-71 88,
// Frazier 1968-70 85). Judges held (series 0.5630 -> 0.5633).
const DT_PRE_STOCKS = 1;
const DT_PRE_SHRINK = 0.25;
function displayDefenseRaw(span0: PlayerSpan): number {
  const est = eraStocksEstimate(span0);
  const span = est ? { ...span0, box: { ...span0.box, spg: span0.box.spg + DT_PRE_STOCKS * (est.spg - span0.box.spg), bpg: span0.box.bpg + DT_PRE_STOCKS * (est.bpg - span0.box.bpg) } } : span0;
  return (
    computeDefensiveImpact(span) +
    darkoDefenseBonus(span) +
    displayExtraDefenseBonus(span) -
    Math.min(MAX_DISPLAY_DARKO_MALUS, darkoDefenseShortfall(span))
  );
}

function ladderPoints(position: Position, raw: number): number {
  const rawRungs = LADDER_RAW_BY_POSITION[position];
  if (raw <= rawRungs[0]) return LADDER_PERCENTILE_POINTS[0];
  for (let i = 1; i < rawRungs.length; i++) {
    if (raw <= rawRungs[i]) {
      const width = rawRungs[i] - rawRungs[i - 1];
      const fraction = width === 0 ? 1 : (raw - rawRungs[i - 1]) / width;
      return LADDER_PERCENTILE_POINTS[i - 1] + fraction * (LADDER_PERCENTILE_POINTS[i] - LADDER_PERCENTILE_POINTS[i - 1]);
    }
  }
  return LADDER_PERCENTILE_POINTS[LADDER_PERCENTILE_POINTS.length - 1];
}

/**
 * A real-data floor for a specific (player, span) whose box+DARKO-only D-TAL lands in bottom-
 * decile (D-/F) territory despite real evidence that rules out "genuine defensive liability."
 *
 * 2026-08-31, Klay Thompson 2015-17 (D-TAL 44, graded D-): the box score has no signal for his
 * real, curated Wing Stopper assignment (career-wide 2Y-DPOY-adjacent reputation, corroborated
 * by neither a DARKO excess nor an All-Defense selection in this specific window), so the ladder
 * alone reads him as a near-worst defender. Checked directly against Databallr's real WOWY split
 * for his 2013-2019 window (23,285 min on / 10,391 off, regular season + playoffs): team DEF
 * rating is EXACTLY flat on vs off (105.3 both), not the clearly *positive* on-off gap a real
 * bottom-decile liability should produce if his individual defense were actually dragging the
 * unit down. A flat large-sample on/off doesn't prove he's a plus defender on its own, but a
 * secondary component of the same split does lean modestly positive: opponent TS% is 0.9 points
 * lower with him on court (real shooting-defense signal, not just noise), while opponent ORB%
 * being higher with him on reads more as a non-rebounding wing's normal profile than an
 * individual-defense minus. Combined — flat team DEF, plus a real shot-quality edge — the honest
 * read is "solid, slightly better than ordinary," not merely average, and clearly not the D-/F a
 * true liability should produce. Floored to 60 (roughly the 60th percentile of his own real peer
 * group — SG Wing Stopper/Chaser spans, measured directly: median 52, p60 58, p75 72 — so this
 * lands as "moderately above that group's median," not a claim of being an elite/plus outlier).
 * on/off is still too confounded by teammates to support a stronger claim than that — see this
 * project's own Posey investigation the same night, which found genuinely contradictory single-
 * season reads for a similar case. Scoped to this one (player, span) only, same shape as
 * `NAMED_TIER_DOWNCAPS`/`NAMED_DAMPENING_EXCEPTIONS` elsewhere in this project — his other spans
 * (all C-/D+ or better already) and his post-injury spans (37/38/25, correctly low — a different
 * evidence question entirely) are untouched.
 */
// 2026-09-04, D2 calibration: Toumani Camara 2023-25/2024-26 (All-Defensive 2nd Team 2024-25).
// The pool-inclusion fix that self-corrected the rest of the modern-perimeter-stopper class
// (Herbert Jones -> 85, Lu Dort -> 82, Dyson Daniels -> 84, McDaniels -> 80) does NOT reach him:
// his real defended-FG% matchup data reads clearly negative (-2.05 / -2.16), and the blend
// leans on it. But that's a known bias of the matchup metric for a power forward who takes the
// hardest frontcourt assignments (guarding Giannis/Tatum-type scorers, whose shooting stays high
// against anyone) — and the two individual signals it doesn't confound both say plus: real
// defensive RAPM peakDef +2.3 (defRank 170 / 2894) and the All-Defense vote. Floored to 74 —
// solidly above the SF/PF Wing Stopper median, matching the RAPM read, without claiming the
// A-grade the eye test alone might. Same one-(player, span) shape as the Klay entry above.
const NAMED_DTAL_FLOOR: ReadonlyMap<string, number> = new Map(
  // 2026-09-27, engine audit: Scottie Barnes 2022-24 (floor 44) removed — his D-TAL now reads 52.
  [
    { name: 'Klay Thompson', spanLabel: '2015-17', floor: 60 },
    { name: 'Toumani Camara', spanLabel: '2023-25', floor: 74 },
    { name: 'Toumani Camara', spanLabel: '2024-26', floor: 74 },
    // 2026-09-07, user: Scottie Barnes 2022-24 read D-TAL 31 (F-adjacent) — matchup −2.35 with
    // NO RAPTOR coverage for that window and only a lukewarm BPM2 (+0.24), so `blendedExcess`
    // −1.70 and `darkoDefenseShortfall` fired hard on a single-source read. No general rule
    // catches a class here (every other post-2022 wing with a harsh matchup either has a positive
    // DARKO or a different role or already reads higher), so this is a one-span floor: a young
    // active forward with a healthy box (impact 22) taking hard wing assignments is a below-
    // average defender, not the bottom-15% liability the shortfall math produced. His 2024-26
    // span (real matchup +1.2 / BPM2 +1.6, All-Defensive) is handled by
    // `corroboratedAllDefenseFloor` below.
  ].map((e) => [
    `${normalizePlayerName(e.name)}|${e.spanLabel}`,
    e.floor,
  ]),
);


/**
 * 2026-11-28: a pre-1974 window the D-TAL reads from the steals / blocks estimate at an anchor's level (85+) —
 * its box-based role scores are structurally empty, so the role readers trust its D-TAL instead (was a
 * named list: Russell, Wilt).
 */
export function isEstimatedAnchor(span: PlayerSpan): boolean {
  return eraStocksEstimate(span) !== null && computeDefensiveTalent(span) >= 85;
}

/** Same 2026-08-16 memoization as `talent.ts`'s `computeOffensiveTalent` (see that function's own
 * docstring for the full profiling story) — this was the other uncached half of the same
 * bottleneck: `aiDrafter.ts`'s per-candidate value formula calls `computeDefensiveTalent` several
 * separate times per candidate, each re-running accolade-rate/DARKO/ladder lookups from scratch. A
 * span's own data never changes during a session, so this is a pure function of `span.id`. */
const defensiveTalentCache = new Map<string, number>();

const ON_OFF_FLOOR_MIN_DDPM = 1.5;
const ON_OFF_FLOOR_RAPTOR_VETO = -1.0;
const ON_OFF_FLOOR_AT_MIN = 48;
const ON_OFF_FLOOR_AT_CAP = 58;
const ON_OFF_FLOOR_DDPM_CAP = 3.0;

/**
 * 2026-09-06, user, on Pau Gasol / Steven Adams: "the engine undervalues players who are STRONG
 * at the rim but don't block." Confirmed structural — `computeDefensiveImpact`'s `roleWeight` term
 * is scaled by the player's own steal+block activity, so a 250+lb interior wall who holds
 * position, boxes out and forces tough shots WITHOUT swatting them gets the Anchor Big role
 * bonus cut roughly in half. The on/off audit for `onOffDefenseFloor` above showed the class:
 * ~320 heavy C/PF spans with real DARKO +2 to +2.5 (a genuine top-30 defensive on/off) whose
 * D-TAL sat at exactly the 51-55 the standard floor curve produces — Adams every span, Capela,
 * DeAndre Jordan, Nurkić, Brad Miller, Dampier, Haywood, Dale Davis, Zaza, Robin/Brook Lopez.
 * A physically large true big (weight >= `PHYSICAL_ANCHOR_WEIGHT_LBS`, position C/PF) whose real
 * on/off is strongly positive gets a steeper, higher floor: the box specifically cannot see
 * wall-defense, so strong on/off deserves more benefit of the doubt for a heavy interior body
 * than it does for a guard riding a good team defense. Guards and stretch fours never clear the
 * weight gate. Still display-only, still bounded (never a claim of elite).
 */
const PHYSICAL_ANCHOR_WEIGHT_LBS = 248;
const PHYSICAL_ANCHOR_FLOOR_AT_MIN = 52;
const PHYSICAL_ANCHOR_FLOOR_AT_CAP = 66;

/**
 * Display-only D-TAL floor from real on/off data. 2026-09-05, user: "a center affects TEAM
 * defense, not individual matchups — does D-TAL count that?" It barely does: `computeDefensiveImpact`
 * is pure individual box, and the real-data correction blends DARKO (on/off — the team-anchoring
 * signal) and RAPTOR against `matchupDefense` (individual defended FG%) at roughly EQUAL weight,
 * so a rim protector's real team value gets outvoted by the individual metric. The audit found
 * 108 spans with DARKO on/off >= +1.5 (a genuinely strong team-defense signal) reading D-TAL < 50
 * because matchup drags the blend down — Nikola Jokic 2016-25 (D-TAL 26-43, DARKO +1.5..+2.5,
 * matchup -1.8..-5.3 — the classic "bad on tape, elite on/off" case), Capela, Poeltl, Turner,
 * Jarrett Allen, Zubac, Robin Lopez, Bruce Bowen, CP3 2020-22.
 *
 * When DARKO on/off clears +1.5 and RAPTOR does not strongly disagree (>= -1.0, or no RAPTOR
 * coverage), floor D-TAL on a curve: +1.5 -> 48, +3.0 -> 58. Bounded, never a claim of elite
 * defense — "a real rotation defender the team defends well with, not an F-tier turnstile."
 * Display-only: like `displayExtraDefenseBonus`, this feeds `defenseScore` / huntability / matchup
 * DRTG but NOT `computeTalent`'s raw blend (which reads the capped `darkoDefenseBonus` directly).
 */
function onOffDefenseFloor(span: PlayerSpan): number {
  const detail = realDefenseExcessDetail(span);
  if (!detail || detail.onOffDdpm === null || detail.onOffDdpm < ON_OFF_FLOOR_MIN_DDPM) return 0;
  if (detail.raptorDefense !== null && detail.raptorDefense < ON_OFF_FLOOR_RAPTOR_VETO) return 0;
  const ddpm = Math.min(ON_OFF_FLOOR_DDPM_CAP, detail.onOffDdpm);
  const frac = (ddpm - ON_OFF_FLOOR_MIN_DDPM) / (ON_OFF_FLOOR_DDPM_CAP - ON_OFF_FLOOR_MIN_DDPM);
  const weight = getBodyWeightLbs(span.playerName);
  const isPhysicalAnchor =
    (span.primaryPosition === 'C' || span.primaryPosition === 'PF') &&
    weight !== undefined &&
    weight >= PHYSICAL_ANCHOR_WEIGHT_LBS;
  const atMin = isPhysicalAnchor ? PHYSICAL_ANCHOR_FLOOR_AT_MIN : ON_OFF_FLOOR_AT_MIN;
  const atCap = isPhysicalAnchor ? PHYSICAL_ANCHOR_FLOOR_AT_CAP : ON_OFF_FLOOR_AT_CAP;
  return atMin + frac * (atCap - atMin);
}

/**
 * 2026-09-25, user-reported (Bryon Russell 1999-01, the starting SF of a strong Jazz defense, at
 * D-TAL 45 with DARKO +0.5, RAPTOR +0.9 and DBPM +0.5 all positive): the box ladder reads a wing
 * with 1.4 steals / 0.3 blocks as below average and the real-data corrections only partly lift it.
 * Guards and wings only: when at least three real defensive sources cover the span and EVERY one
 * reads at least +0.45, the span is at least an average defender: `CONSENSUS_FLOOR_BASE` (55,
 * roughly the average D-TAL), rising to `CONSENSUS_FLOOR_TOP` as the weakest of them reaches +1.0.
 * 2026-09-26, the user's review: +0.3 let team-context positives lift Korver/Mullin-type shooters,
 * and a 59 -> 60 nudge put LeBron 2015-17 over a tier threshold (87 -> 98) — raised to +0.45 (DARKO steps by 0.5, BPM2 of 0.49 still counts), and
 * the floor now only applies to spans the other paths read below `CONSENSUS_FLOOR_BASE`.
 */
const CONSENSUS_MIN_SOURCES = 3;
const CONSENSUS_MIN_VALUE = 0.45;
const CONSENSUS_FULL_VALUE = 1.0;
const CONSENSUS_FLOOR_BASE = 55;
const CONSENSUS_FLOOR_TOP = 60;
function consensusPositiveFloor(span: PlayerSpan): number {
  // Perimeter only: for bigs, box-derived DBPM/RAPTOR ride rebounds and blocks, and a backup
  // centre with mild positives everywhere (Matt Bonner, Michael Ruffin) is not an average defender.
  if (span.primaryPosition === 'PF' || span.primaryPosition === 'C') return 0;
  const values = [ddpmCoverageForSpan(span), raptorCoverageForSpan(span), matchupCoverageForSpan(span), bpm2CoverageForSpan(span)]
    .filter((c): c is { avg: number; count: number } => c !== null)
    .map((c) => c.avg);
  if (values.length < CONSENSUS_MIN_SOURCES) return 0;
  const weakest = Math.min(...values);
  if (weakest < CONSENSUS_MIN_VALUE) return 0;
  const t = Math.min(1, (weakest - CONSENSUS_MIN_VALUE) / (CONSENSUS_FULL_VALUE - CONSENSUS_MIN_VALUE));
  return CONSENSUS_FLOOR_BASE + t * (CONSENSUS_FLOOR_TOP - CONSENSUS_FLOOR_BASE);
}

const PERIMETER_STOPPER_ROLES: readonly string[] = ['Wing Stopper', 'Chaser'];
const PERIM_STOPPER_MATCHUP_DRAG = -1.5;
const PERIM_STOPPER_CORROBORATION = 0.7;
const PERIM_STOPPER_FLOOR_AT_MIN = 52;
const PERIM_STOPPER_FLOOR_AT_FULL = 62;
const PERIM_STOPPER_FULL_CORROBORATION = 1.6;

/**
 * Display-only D-TAL floor for a perimeter defender the `matchupDefense` (defended-FG%) source
 * craters on its own. 2026-09-07, user (re Scottie Barnes, then "this may help other wings"):
 * `matchupDefense` is structurally harsh on a wing who takes the toughest scoring assignment —
 * the man he guards keeps shooting well against ANYONE. The audit found 11 SG/SF/PF perimeter-role
 * spans where matchup reads <= -1.5 while RAPTOR AND BPM2 both read clearly positive and DARKO is
 * not negative — Mikal Bridges 2018-20 (D-TAL 36 !), Delon Wright, Otto Porter, Robert Covington,
 * Kent Bazemore. The count-weighted blend lets the lone strong-negative matchup number win,
 * `darkoDefenseShortfall` fires, and D-TAL lands in the 30s-40s for real 3&D stoppers.
 *
 * Gated tight — SG/SF/PF only (PG and C excluded: for C, RAPTOR over-credits bigs and matchup is
 * often RIGHT about them — Sabonis/Drummond/Vučević; PG perimeter defense is the `Point of Attack`
 * lane, not covered here), a `Wing Stopper` or `Chaser` role (not `Helper`, which catches
 * stretch-4s like Olynyk, nor `Point of Attack`, the steal-gambler tag), matchup <= -1.5, RAPTOR
 * AND BPM2 both >= 0 with at least one >= +0.7, DARKO not < -0.3. Floor scales 52 -> 62 with the
 * weaker of the two corroborating sources (Bridges 2018-20, RAPTOR +1.4 / BPM2 +1.1, lands near
 * the top). Scottie Barnes 2021-24 does NOT qualify — his contemporaneous RAPTOR
 * (+0.7) / BPM2 (~0) genuinely read "average young defender"; his elite reputation is 2024-25 and
 * his 2024-26 span already reads 67 off a real All-Defensive selection. Display-only.
 */
function perimeterStopperFloor(span: PlayerSpan): number {
  if (span.primaryPosition === 'PG' || span.primaryPosition === 'C') return 0;
  if (!PERIMETER_STOPPER_ROLES.includes(span.defensiveRole)) return 0;
  const detail = realDefenseExcessDetail(span);
  if (!detail) return 0;
  if (detail.matchupDefense === null || detail.matchupDefense > PERIM_STOPPER_MATCHUP_DRAG) return 0;
  if (detail.onOffDdpm !== null && detail.onOffDdpm < -0.3) return 0;
  const { raptorDefense, bpm2Defense: b } = detail;
  // 2026-09-24, user ("PJ Tucker wpada w słabego obrońcę?"): RAPTOR only exists from 2014-15 on and
  // some seasons simply lack it, so the floor silently could not fire for exactly the class it was
  // built for — P.J. Tucker 2016-18 (Wing Stopper, matchup -2.68, DDPM +0.5, BPM2 +0.91, no RAPTOR)
  // read D-TAL 12 between neighbours at 51 and 26. Without RAPTOR, a non-negative on/off DDPM is the
  // second corroborating source (same thresholds); with RAPTOR nothing changes.
  const r = raptorDefense ?? (detail.onOffDdpm !== null && detail.onOffDdpm >= 0 ? detail.onOffDdpm : null);
  if (r === null || b === null || r < 0 || b < 0) return 0;
  if (r < PERIM_STOPPER_CORROBORATION && b < PERIM_STOPPER_CORROBORATION) return 0;
  const frac = Math.min(1, Math.min(r, b) / PERIM_STOPPER_FULL_CORROBORATION);
  return PERIM_STOPPER_FLOOR_AT_MIN + frac * (PERIM_STOPPER_FLOOR_AT_FULL - PERIM_STOPPER_FLOOR_AT_MIN);
}

const CORROBORATED_ALL_D_MATCHUP_MIN = 1.0;
const CORROBORATED_ALL_D_BPM2_MIN = 1.0;
const CORROBORATED_ALL_D_FLOOR = 74;
/**
 * 2026-09-17, full-engine audit follow-up: this floor was a flat boolean gate — matchup AND bpm2
 * both `>= 1.0` bought the full 74, one hair below either bought nothing, unlike its three sibling
 * floor mechanisms which all ramp continuously. Verified live: Evan Mobley's real 2021-23 span
 * (matchup 0.97, bpm2 1.06 — 0.03 short on the weaker side) reads D-TAL 68, while his own 2022-24
 * span, corroboration only marginally stronger, clears the gate and reads 74 — a 6-point jump for
 * a difference smaller than either source's own noise. Tapered over a band below each metric's own
 * gate, same pattern as `perimeterStopperFloor`'s continuous ramp just above. Pool-wide this
 * mechanism is narrow either way (only Mobley's 2021-23 span sits close enough to the gate to move
 * at any band tested 0.2-1.0); band=0.5 was chosen as a moderate middle value that lifts that one
 * real near-miss (68 -> 70.1) without phasing a barely-corroborated read almost all the way to 74.
 */
const CORROBORATED_ALL_D_TAPER_BAND = 0.5;

/**
 * Display-only D-TAL floor for a wing/forward whose defense is corroborated from every angle yet
 * still reads sub-B. 2026-09-07, user (re Scottie Barnes 2024-26, D-TAL 67): a real All-Defensive
 * selection in the window, a positive defended-FG% (`matchupDefense >= +1.0`) AND a positive
 * historical estimate (`BPM2 >= +1.0`) — but `blendedExcess` still nets ~0 or slightly negative
 * because the player's high box-event volume makes the per-source regression EXPECT even stronger
 * real results, so `darkoDefenseBonus` gives nothing and the ladder alone (plus a thin one-
 * selection accolade rate) lands him at B-. A switch-forward who doesn't rack up steals is exactly
 * this shape. Gate is the mirror of `displayExtraDefenseBonus` (which requires NO All-Defensive):
 * a corroborated All-Defensive perimeter defender simply should not read below the bottom of the
 * B band. Flat 74. SG/SF/PF only (bigs have their own anchor/on-off floors). Across the pool the
 * gate matches 43 spans and lifts exactly 3 — Barnes 2024-26 (67->74), Jaden McDaniels 2023-25
 * (69->74), Evan Mobley 2022-24 (72->74); the other 40 already read 76-99. Display-only.
 */
function corroboratedAllDTaperFrac(value: number, gate: number): number {
  const bandFloor = gate - CORROBORATED_ALL_D_TAPER_BAND;
  if (value <= bandFloor) return 0;
  return Math.min(1, (value - bandFloor) / CORROBORATED_ALL_D_TAPER_BAND);
}

/**
 * 2026-10-02, user-approved (Dirk 2008-12 "zdecydowanie silniejszy pod koszem"): a span whose
 * real defensive data agrees it was above average gets a floor tied to how far above. Needs at
 * least two sources, none clearly negative (below -0.25), at least two positive, and a blended
 * excess of +0.3 or more; the floor is 50 + 8 points per unit of blended excess (Dirk 2008-12
 * moves from about 41 to about 56, Korver from 30 to 55).
 */
const CONSISTENT_REAL_DEFENSE_MIN_SOURCES = 2;
const CONSISTENT_REAL_DEFENSE_NEGATIVE_LIMIT = -0.25;
const CONSISTENT_REAL_DEFENSE_MIN_EXCESS = 0.3;
const CONSISTENT_REAL_DEFENSE_FLOOR_BASE = 50;
const CONSISTENT_REAL_DEFENSE_FLOOR_PER_EXCESS = 8;

function consistentRealDefenseFloor(span: PlayerSpan): number {
  const detail = realDefenseExcessDetail(span);
  if (!detail) return 0;
  const sources = [detail.onOffDdpm, detail.raptorDefense, detail.bpm2Defense, detail.matchupDefense].filter(
    (value): value is number => value !== null,
  );
  if (sources.length < CONSISTENT_REAL_DEFENSE_MIN_SOURCES) return 0;
  if (sources.some((value) => value < CONSISTENT_REAL_DEFENSE_NEGATIVE_LIMIT)) return 0;
  if (sources.filter((value) => value > 0).length < CONSISTENT_REAL_DEFENSE_MIN_SOURCES) return 0;
  if (detail.blendedExcess < CONSISTENT_REAL_DEFENSE_MIN_EXCESS) return 0;
  return CONSISTENT_REAL_DEFENSE_FLOOR_BASE + CONSISTENT_REAL_DEFENSE_FLOOR_PER_EXCESS * detail.blendedExcess;
}

function corroboratedAllDefenseFloor(span: PlayerSpan): number {
  if (span.primaryPosition !== 'SG' && span.primaryPosition !== 'SF' && span.primaryPosition !== 'PF') return 0;
  if (individualDefenseRate(span) <= 0) return 0;
  const detail = realDefenseExcessDetail(span);
  if (!detail || detail.matchupDefense === null || detail.bpm2Defense === null) return 0;
  const taper = Math.min(
    corroboratedAllDTaperFrac(detail.matchupDefense, CORROBORATED_ALL_D_MATCHUP_MIN),
    corroboratedAllDTaperFrac(detail.bpm2Defense, CORROBORATED_ALL_D_BPM2_MIN),
  );
  return taper * CORROBORATED_ALL_D_FLOOR;
}

const TEAM_D_FLOOR_MIN_STRENGTH = 0.75;
const TEAM_D_FLOOR_FULL_STRENGTH = 2.0;
const TEAM_D_FLOOR_MIN_SEASON_MINUTES = 1500;
const TEAM_D_FLOOR_FULL_SEASON_MINUTES = 2400;
const TEAM_D_FLOOR_AT_MIN = 56;
const TEAM_D_FLOOR_AT_FULL = 72;
const TEAM_D_FLOOR_OWN_DDPM_VETO = -0.3;
const TEAM_D_FLOOR_OWN_RAPTOR_VETO = -0.5;
/** A "Low Activity" tag on a heavy-minutes starter of a genuinely elite defense (Tayshaun Prince
 * on the 2004 Pistons) is usually a mislabel, not a real read — allow the floor there only above
 * this strength. */
const TEAM_D_FLOOR_LOW_ACTIVITY_STRENGTH = 1.5;

/**
 * Display-only D-TAL floor for a high-minutes contributor on a genuinely elite team defense.
 * 2026-09-06, user (re Pau Gasol / 2008-10 Lakers): "the base of a defense is still the bigs — no
 * defense finishes top-5 with 5/10 bigs." The box misses wall-defense and individual on/off
 * can't isolate one anchor when the whole unit is strong (Odom read +2.5 DDPM, Gasol +0.5, on
 * near-identical minutes), so a good big on a top-5 defense gets squeezed from both sides.
 * `teamDefenseContextForSpan` gives the minutes-weighted z-strength of the real defenses the
 * player actually anchored (from game-level `team_advanced.csv`, ~1997+).
 *
 * Gated hard so it never credits a turnstile who rode a scheme: (a) team z-strength >= +0.75
 * (roughly a top-7 defense — a multi-variable D1 sweep, 2026-09-06, found the gate/ceiling/minutes
 * barely move the human-vote fit; the ONE lever is the floor VALUE, and the original +0.7/52-63
 * was too timid, so a genuine elite-D anchor now floors at "solid starter" not "average"),
 * (b) the player's OWN raw plus-minus is at least neutral (DDPM >= -0.3 AND RAPTOR >= -0.5 — the
 * RAW value not the excess, so a solid big whose real is below his box prediction still passes:
 * Gasol 2008-10, DDPM +0.5, excess -0.46), or an All-Defensive selection, (c) not a "Low
 * Activity" tag below +1.5 strength, (d) a rotation minutes load (>= 1500 season minutes). Floor
 * = 56 at the gate, ramping to 72 at z-strength +2.0 AND 2400+ season minutes; a 20-mpg role
 * player on a +0.8 defense barely moves. Kobe on the same Lakers is vetoed by (b) (real DDPM -1).
 * Display-only — feeds D-TAL / defenseScore / huntability / matchup, not `computeTalent`'s raw
 * blend. D1 human-vote defenseScore Spearman 0.364 -> 0.504, overall -> 0.596; Taylor 0.891 /
 * GOAT-40 0.700 exact.
 */
// 2026-11-19 (the user, Billups 2003-05 71 → 2004-06 49: "przeskok z okienka 71 na 49 nie ma sensu"):
// a low-activity defender's team-defense floor was all or nothing at strength 1.5. Now it ramps from
// his own read at the minimum strength to the full floor at 1.5 (`TD_LOWACT_RAMP=0` = the old cliff).
const TD_LOWACT_RAMP = true;
// 2026-11-19 (the user: "advanced w obronie liczone od pozycji"): defensive plus-minus reads guards
// low and centers high by construction (rebounds, blocks). Each position's median over the pool's
// windows is taken off before a threshold reads it (`DT_POSREL=0` = raw). Medians (scripts/_posd.ts):
// DBPM PG −0.13 SG −0.20 SF −0.06 PF −0.02 C +0.56; on/off DDPM PG/SG −0.5, C +1.0; RAPTOR PG −0.58
// SG −0.52 SF −0.13 C +1.10. Billups 2002-04: DDPM −1.0 → −0.5, RAPTOR −0.12 → +0.46.
const DT_POSREL = true;
const POS_MEDIAN = {
  dbpm: { PG: -0.13, SG: -0.2, SF: -0.06, PF: -0.02, C: 0.56 },
  ddpm: { PG: -0.5, SG: -0.5, SF: 0, PF: 0, C: 1.0 },
  raptor: { PG: -0.58, SG: -0.52, SF: -0.13, PF: 0.01, C: 1.1 },
} as const;
function posRel(span: PlayerSpan, kind: keyof typeof POS_MEDIAN, v: number): number {
  return DT_POSREL ? v - (POS_MEDIAN[kind] as Record<string, number>)[span.primaryPosition] : v;
}
// The own-data veto on the team-defense floor ramps over half a point under each veto line instead
// of cutting it off (with `TD_LOWACT_RAMP`).
const VETO_RAMP = 0.5;
function teamDefenseCorroborationFloor(span: PlayerSpan, credited = 0): number {
  const ctx = teamDefenseContextForSpan(span);
  if (!ctx || ctx.strength < TEAM_D_FLOOR_MIN_STRENGTH) return 0;
  if (ctx.meanSeasonMinutes < TEAM_D_FLOOR_MIN_SEASON_MINUTES) return 0;
  const lowActivityShare = !isLowActivity(span) ? 1
    : TD_LOWACT_RAMP ? Math.min(1, (ctx.strength - TEAM_D_FLOOR_MIN_STRENGTH) / (TEAM_D_FLOOR_LOW_ACTIVITY_STRENGTH - TEAM_D_FLOOR_MIN_STRENGTH))
    : ctx.strength < TEAM_D_FLOOR_LOW_ACTIVITY_STRENGTH ? 0 : 1;
  if (lowActivityShare <= 0) return 0;
  let vetoShare = 1;
  if (individualDefenseRate(span) === 0) {
    // Veto on the RAW real plus-minus, not the excess: a genuine turnstile reads negative DDPM/
    // RAPTOR, but a solid big can read a negative *excess* (real below what his box predicts)
    // while still being an honestly positive defender — Gasol 2008-10 (DDPM +0.5, excess -0.46).
    const detail = realDefenseExcessDetail(span);
    if (!detail) return 0;
    if (detail.onOffDdpm === null && detail.raptorDefense === null) return 0;
    const ddpm = detail.onOffDdpm === null ? null : posRel(span, 'ddpm', detail.onOffDdpm);
    const raptor = detail.raptorDefense === null ? null : posRel(span, 'raptor', detail.raptorDefense);
    const ramp = (v: number | null, veto: number) => v === null ? 1 : TD_LOWACT_RAMP ? Math.max(0, Math.min(1, (v - veto + VETO_RAMP) / VETO_RAMP)) : v < veto ? 0 : 1;
    vetoShare = Math.min(ramp(ddpm, TEAM_D_FLOOR_OWN_DDPM_VETO), ramp(raptor, TEAM_D_FLOOR_OWN_RAPTOR_VETO));
    if (vetoShare <= 0) return 0;
  }
  const strengthFrac = Math.min(
    1,
    (ctx.strength - TEAM_D_FLOOR_MIN_STRENGTH) / (TEAM_D_FLOOR_FULL_STRENGTH - TEAM_D_FLOOR_MIN_STRENGTH),
  );
  const minutesFrac = Math.min(
    1,
    (ctx.meanSeasonMinutes - TEAM_D_FLOOR_MIN_SEASON_MINUTES) /
      (TEAM_D_FLOOR_FULL_SEASON_MINUTES - TEAM_D_FLOOR_MIN_SEASON_MINUTES),
  );
  const full = TEAM_D_FLOOR_AT_MIN + strengthFrac * minutesFrac * (TEAM_D_FLOOR_AT_FULL - TEAM_D_FLOOR_AT_MIN);
  const share = Math.min(lowActivityShare, vetoShare);
  return share >= 1 ? full : credited + Math.max(0, full - credited) * share;
}

/**
 * 2026-09-16, user-reported live (Nate McMillan 1992-94 — a 6.7ppg/5.3apg/2.7spg facilitator,
 * historically a bench sixth man in this exact stretch, read D-TAL 99): `UNCORROBORATED_CEILING`
 * above was a binary gate — accoladeRate===0 AND darkoDefenseBonus===0, or the ladder runs
 * uncapped to 100. McMillan's accoladeRate is 0.225 (some real recognition, but modest — nowhere
 * near a full All-Defense case) and darkoDefenseBonus 7.5, so he skipped the ceiling ENTIRELY:
 * traced directly, `base` alone (before any accolade credit) already computed to 98.5, and
 * `credited` added barely anything on top (+0.2) — the real driver is `defense.ts`'s own
 * already-documented `activity = (stealActivity + blockActivity) * 4.5` bug (identical weight for
 * steals and blocks, confirmed wrong for steal-gambling guards by an earlier `peakRapm.json`
 * audit) feeding a ladder read that a MODEST real corroboration (0.225) was enough to fully
 * unlock, rather than a graduated one.
 *
 * Replaces the binary check with a smooth ramp: the ceiling itself scales from
 * `UNCORROBORATED_CEILING` (identical to before, at zero corroboration) up to 100 (also identical
 * to before, once corroboration is strong) as `corroborationStrength` grows — a modest signal like
 * McMillan's now unlocks a proportionally modest amount of extra ceiling, not the entire 22-point
 * gap to 100 in one step. `darkoDefenseBonus` normalized against 9 (`MAX_DARKO_BONUS` in
 * darkoCorrection.ts, that function's own standard ceiling) and weighted at half an accolade's
 * strength — this is a corroboration-STRENGTH signal, not a swap-in replacement for accoladeRate,
 * so a maxed-out DARKO bonus alone (no real accolade at all) still tops out contributing 0.5 of
 * the 0-1 scale, not the full 1.0 a genuine All-Defense selection would.
 */
const DARKO_CORROBORATION_NORMALIZER = 9;
const DARKO_CORROBORATION_WEIGHT = 0.5;

/**
 * 2026-09-23, user's own follow-up on Barkley still reading too high after the BPM2-only bonus
 * floor above: real listed height, independent of any box stat — a genuinely undersized PF/C is
 * at a structural disadvantage (rim position, contesting shots against size) box counting stats
 * don't fully capture, the same class of "the box misses this" gap `onOffDefenseFloor`'s own
 * `PHYSICAL_ANCHOR_WEIGHT_LBS` already rewards in the OTHER direction (a heavy anchor's real wall-
 * defense). Thresholds are each position's own real p25 height in this dataset (PF 80in/6'8",
 * C 82in/6'10") — Barkley (78in/6'6") sits two inches under. Applied to `credited` only, before
 * the floor `Math.max` below — a genuinely corroborated undersized big (Draymond Green, Dennis
 * Rodman: both also 78-79in) is untouched in practice because real accolades/DARKO already floor
 * them well above whatever `credited` reads; verified directly, not assumed.
 */
const UNDERSIZED_BIG_HEIGHT_THRESHOLD: Partial<Record<Position, number>> = { PF: 80, C: 82 };
const UNDERSIZED_BIG_MALUS_SCALE = 5;
const MAX_UNDERSIZED_BIG_MALUS = 15;
function undersizedBigMalus(span: PlayerSpan): number {
  const threshold = UNDERSIZED_BIG_HEIGHT_THRESHOLD[functionalPosition(span)];
  if (threshold === undefined) return 0;
  const height = getHeightInches(span.playerName);
  if (height === undefined) return 0;
  const shortfall = threshold - height;
  return shortfall > 0 ? Math.min(MAX_UNDERSIZED_BIG_MALUS, shortfall * UNDERSIZED_BIG_MALUS_SCALE) : 0;
}

/**
 * 2026-09-24, user-reported ("obrona 90-100 powinna wymagać naprawdę potężnego zabudowania"): a
 * D-TAL in the top band should not be reachable on real plus-minus data alone. Measured on the
 * draft pool: 181 spans / 64 players sit at D-TAL >= 90, none uncorroborated — but 15 players'
 * BEST span has real-data backing and ZERO All-Defense/DPOY recognition (Derrick Jones Jr. 95,
 * Kyle Anderson 95, Mbah a Moute 95, Bowen 95, Okogie 94, Ginóbili 94, Ward 93, Splitter 92,
 * Divac 92, Matthews 92, ...), and 8 more ride a single 2nd-team year (Caruso 98, Thybulle 99,
 * Amen Thompson 96, Roberson 94). The additive real-data bonus reaches +16 under the agreement
 * cap, which lifts the corroboration ceiling to ~95 without any accolade.
 *
 * A ceiling that rises smoothly with `accoladeRate` (not a cliff — see the adjacent-span audit):
 * `NO_RECOGNITION_DTAL_CEILING` with no recognition at all, climbing linearly to 100 at
 * `RECOGNITION_FULL_RATE`. Only applies where the award data actually covers the span (an
 * `individualDefenseRate` of 0 before All-Defense existed means "no data", not "no recognition").
 * Named/real-data FLOORS below are unaffected — they are separate, individually justified paths.
 */
const NO_RECOGNITION_DTAL_CEILING = 84;
const RECOGNITION_FULL_RATE = 0.45;
function recognitionCeiling(span: PlayerSpan, accoladeRate: number): number {
  if (!hasDefenseAwardCoverage(span)) return 100;
  return NO_RECOGNITION_DTAL_CEILING + (100 - NO_RECOGNITION_DTAL_CEILING) * Math.min(1, accoladeRate / RECOGNITION_FULL_RATE);
}

/**
 * D-TAL from the regular season alone. TAL's own internals (the D-TAL -> TAL bridge through
 * `runtimePercentiles.json`, `eliteDefenseTalBonus`) read this one: the playoff part reaches TAL
 * directly through `playoffTalentTerm`, so reading the playoff-inclusive D-TAL there too would
 * count it twice.
 */
export function computeDefensiveTalentRegularSeason(rawSpan: PlayerSpan): number {
  const span = ratingSpan(rawSpan);
  const cached = defensiveTalentCache.get(span.id);
  if (cached !== undefined) return cached;
  const result = regularSeasonParts(span).final;
  defensiveTalentCache.set(span.id, result);
  return result;
}

/** Every term the regular-season D-TAL is made of, for `scripts/traceDTal.ts` (2026-10-28, the D-TAL
 * audit: which mechanism lifts a perimeter defender above his ladder read). Not cached, not used by
 * the game. */
export function defensiveTalentTrace(rawSpan: PlayerSpan) {
  return regularSeasonParts(ratingSpan(rawSpan));
}

/**
 * 2026-11-12 (the user, Reggie Miller 1993-95 at D-TAL 45 on a DBPM of +0.4 — "+0,4 u guarda to
 * chyba raczej góra niż dół"; the defense judge, real DRtg against the league, 600 team-seasons:
 * Reggie's Pacers defended better than the engine said 13 seasons of 13): a window with none of the
 * real defensive sources (DARKO, RAPTOR, on/off, tracking — they start around 1997) reads its ladder
 * from the box alone, and a low-event defender with a fine DBPM sinks (Haywoode Workman +0.9, the
 * 70th percentile of point guards, read 28). Such a window's DBPM (BBRef, 1973-74 on, 2,000+
 * minutes) joins as a source: its percentile among his position's windows, read on the same box
 * ladder at that percentile, and the ladder moves `DBPM_SOURCE.share` of the way there. Position
 * first: +0.4 is above the median at SG, below it at C.
 */
const DBPM_SOURCE = { share: 0.75, minMinutes: 2000, recognizedShare: 0, cap: 15, career: 0.5, trackingShare: 0.5 };
/**
 * 2026-11-12, later (the user: "czy +0,4 = 56 to prawidłowe stosowanie"): the DBPM percentile read on
 * the box ladder put Reggie Miller 1993-95 (+0.4, the 55th percentile of shooting guards) at 50, the
 * 35th percentile of the D-TAL guards actually get — the floors lift most windows above their ladder.
 * Read instead on the finished regular-season D-TAL of his position's windows (computed without
 * this source, so it never reads itself): the 55th percentile is the 55th percentile (Reggie 53).
 * Measured (r, real SRS / game / real DRtg odd years): off 0.8382 / 0.8029 / 0.713; on the ladder
 * 0.8438 / 0.8150 / 0.735; on the finished scale 0.8470 / 0.8200 / 0.743; every window (tracking era
 * too) 0.8571 / 0.8134 — the game, the one judge blind to real team defense, wants pre-tracking
 * windows only.
 * 2026-11-12, the user's review ("Magic czy Stockton na pewno za mocny efekt… McAdoo 30 to poziom
 * kapcia… Shaq, Mourning, Kidd dziwne się wylosowało"): three quarters of the way, never more than
 * `cap` (15) points, and the window's DBPM half way to the player's career DBPM (Kidd 1994-96's 0.1
 * against 1.3-2.6 elsewhere). Magic 1980-82 64 → 77, Stockton 1986-88 73 → 85, McAdoo 1973-75
 * 65 → 50, Kidd 1994-96 58 → 57, Unseld 1976-78 29 → 44. Judges 0.8382 / 0.8029 → 0.8424 / 0.8056
 * (the full source: 0.8470 / 0.8200, with those extremes). Earlier, at full share: 2,473 of 10,962
 * windows moved (1,625 up, 848 down, mean 10.6): low-event stoppers
 * up (Chris Ford 1972-74 23 → 85, Charles Jones, Foots Walker), scorers who didn't defend down
 * (McAdoo 1973-75 65 → 30, Wilkins, Mullin, Gervin).
 */
/** 2026-11-12 (the user on Kidd 1994-96, Mourning 1992-94, Shaq 1994-96 — "dziwne się wylosowało"):
 * one early window's DBPM (Kidd 0.1 against 1.3-2.6 for the rest of his career) is noise a career
 * settles; the window's DBPM moves `DBPM_SOURCE.career` of the way to his minutes-weighted career
 * DBPM. A player poor at it throughout (McAdoo, about 0 every window) stays where he is. */
const careerDbpm = new Map<string, { dbpm: number; minutes: number } | null>();
function careerDbpmOf(span: PlayerSpan): { dbpm: number; minutes: number } | null {
  const key = normalizePlayerName(span.playerName);
  let career = careerDbpm.get(key);
  if (career === undefined) {
    let sum = 0, minutes = 0;
    for (const p of draftPool) {
      if (normalizePlayerName(p.playerName) !== key) continue;
      const r = realSpan(p);
      if (r?.dbpm == null || !r.minutes) continue;
      sum += r.dbpm * r.minutes;
      minutes += r.minutes;
    }
    career = minutes > 0 ? { dbpm: sum / minutes, minutes } : null;
    careerDbpm.set(key, career);
  }
  return career;
}
function careerShrunkDbpm(span: PlayerSpan, own: number): number {
  if (DBPM_SOURCE.career <= 0) return own;
  const career = careerDbpmOf(span);
  return career === null ? own : own + (career.dbpm - own) * DBPM_SOURCE.career;
}
/** 2026-11-12 (the user: "co możemy jakkolwiek policzyć z dostępnych danych przed 1976"; on by his
 * review): a window with no DBPM (before 1973-74) reads the player's DBPM from his 1974+ windows,
 * `share` of the way, never more than `cap` points; windows with All-Defense / DPOY keep theirs.
 * Judge `scripts/auditPartialRosters.ts` (D-TAL against real team DRtg, carded minutes only):
 * 1951-62 0.470 → 0.531, 1963-73 0.644 → 0.667, both in even and odd years; real SRS 0.8460 →
 * 0.8463, game 0.8069 → 0.8070. Cap 25 read the judges a little better (0.554, game 0.8118) but
 * put Oscar's prime at 32-42; the sources call his defense neutral, not poor (Thinking Basketball:
 * "fairly neutral", "a question mark"), so 15 (Oscar 39-52, Unseld 45-47, Bellamy −15). */
const DBPM_BRIDGE = { share: 0.75, cap: 15, minMinutes: 2000, halfLife: 3 };
/** The bridged window's DBPM: his 1974+ windows, each by its minutes and halved every `halfLife`
 * years between the two windows' middles (0: the plain career mean), so a long career's last
 * seasons do not speak for its first (Kareem 1971-73 reads his 1972-74 2.5, not the career's 1.6
 * pulled down by his age-38-42 seasons). The distance only weighs his windows against each other:
 * a player with one 1974+ window (Oscar, Bellamy) reads it whatever the gap; `minutes` stays the real
 * minutes behind it, for `minMinutes`. */
const bridgeDbpm = new Map<PlayerSpan, { dbpm: number; minutes: number } | null>();
function bridgedDbpmOf(span: PlayerSpan): { dbpm: number; minutes: number } | null {
  if (DBPM_BRIDGE.halfLife <= 0) return careerDbpmOf(span);
  let hit = bridgeDbpm.get(span);
  if (hit !== undefined) return hit;
  const mid = (label: string) => { const ys = spanEndYears(label); return (ys[0] + ys[ys.length - 1]) / 2; };
  const at = mid(span.spanLabel);
  const key = normalizePlayerName(span.playerName);
  let sum = 0, weight = 0, minutes = 0;
  for (const p of draftPool) {
    if (normalizePlayerName(p.playerName) !== key) continue;
    const r = realSpan(p);
    if (r?.dbpm == null || !r.minutes) continue;
    const w = r.minutes * 0.5 ** (Math.abs(mid(p.spanLabel) - at) / DBPM_BRIDGE.halfLife);
    sum += r.dbpm * w;
    weight += w;
    minutes += r.minutes;
  }
  hit = weight > 0 ? { dbpm: sum / weight, minutes } : null;
  bridgeDbpm.set(span, hit);
  return hit;
}
/** 2026-11-13 (the user: Edwards, Bosh, Middleton, Siakam — "nie da się przez tracking i matchups,
 * raptor, darko?"): in the tracking era the blended real defensive sources (DARKO,
 * RAPTOR, on/off, matchups — `realDefenseExcessDetail`) read as a source like DBPM: the window's
 * percentile among its position's tracked windows, on the finished regular-season D-TAL scale,
 * mixed with DBPM's reading half way (`TRACK_REAL_SHARE` 0.5). Real SRS 0.8578 → 0.8581, game
 * 0.8081 → 0.8090, real team DRtg 0.770 → 0.770 (all the way: 0.8559 / 0.8131 / 0.762). Middleton
 * 2019-21 48 → 53, Bosh 2007-09 43 → 44, Edwards 2023-25 54 → 51. */
const TRACK_REAL_SHARE = 0.5;
let realSourcePools: Map<string, { excess: number[]; dtal: number[] }> | null = null;
function realSourcesImplied(span: PlayerSpan): number | undefined {
  const own = realDefenseExcessDetail(span)?.blendedExcess;
  if (own == null) return undefined;
  if (!realSourcePools) {
    const pools = new Map<string, { excess: number[]; dtal: number[] }>();
    for (const raw of draftPool) {
      const sp = ratingSpan(raw);
      const d = realDefenseExcessDetail(sp);
      if (!d?.hasTrackingCoverage || d.blendedExcess == null) continue;
      const r = realSpan(sp);
      if (r?.dbpm == null || r.minutes < DBPM_SOURCE.minMinutes) continue;
      const pos = functionalPosition(sp);
      const pool = pools.get(pos) ?? { excess: [], dtal: [] };
      pool.excess.push(d.blendedExcess);
      pool.dtal.push(regularSeasonParts(sp, false).final);
      pools.set(pos, pool);
    }
    for (const pool of pools.values()) { pool.excess.sort((a, b) => a - b); pool.dtal.sort((a, b) => a - b); }
    realSourcePools = pools;
  }
  const pool = realSourcePools.get(functionalPosition(span));
  if (!pool || pool.excess.length < 50) return undefined;
  const below = pool.excess.filter((v) => v < own).length;
  const same = pool.excess.filter((v) => v === own).length;
  const pct = (below + same / 2) / pool.excess.length;
  return pool.dtal[Math.min(pool.dtal.length - 1, Math.max(0, Math.round(pct * (pool.dtal.length - 1))))];
}
let dbpmFinalPools: Map<string, { dbpm: number[]; dtal: number[] }> | null = null;
function withDbpmOnFinal(span: PlayerSpan, measured: number): number {
  if (DBPM_SOURCE.share <= 0) return measured;
  const real = realSpan(span);
  // A window across 1973-74 whose DBPM covers too few minutes (Unseld 1972-74: only 1973-74 has one,
  // 1,727 minutes — +1.7 unread, D-TAL 28 between 46 and 58) reads the bridge too, its own DBPM
  // weighed in at distance 0. Not a short window after 1974 (a bench player's few minutes stay unread).
  const ownShort = real?.dbpm != null && real.minutes < DBPM_SOURCE.minMinutes && spanEndYears(span.spanLabel)[0] < 1974;
  const noOwn = real?.dbpm == null || ownShort;
  const bridged = noOwn && DBPM_BRIDGE.share > 0 ? bridgedDbpmOf(span) : null;
  // The tracking era (real defensive sources, from ~1997) reads DBPM at `trackingShare` (2026-11-12,
  // the user on Siakam 2022-25 at D-TAL 22-24 on a DBPM of −0.4 to −0.6: the PF box ladder alone,
  // no real source lifting him). Measured with the tier bands on the label scale: real SRS 0.8478
  // → 0.8514, game 0.8149 → 0.8171, real DRtg 0.748 → 0.767 at 0.5 (0.25: 0.8507 / 0.8154 / 0.761).
  let tracked = false;
  if (!bridged || bridged.minutes < DBPM_BRIDGE.minMinutes) {
    if (real?.dbpm == null || real.minutes < DBPM_SOURCE.minMinutes) return measured;
    tracked = realDefenseExcessDetail(span)?.hasTrackingCoverage === true;
    if (tracked && DBPM_SOURCE.trackingShare <= 0) return measured;
  } else if (ownShort && realDefenseExcessDetail(span)?.hasTrackingCoverage) return measured;
  // All-Defense / DPOY are real defensive evidence too, and the stronger one: a recognized window
  // keeps its reading (Pippen 1992-94 stays 95, not DBPM's 88) — the source fills a gap, it does not
  // overrule (2026-11-12, testDefensiveHuntability's elite shell).
  const recognized = individualDefenseRate(span) > 0;
  if (recognized && DBPM_SOURCE.recognizedShare <= 0) return measured;
  if (!dbpmFinalPools) {
    const pools = new Map<string, { dbpm: number[]; dtal: number[] }>();
    for (const raw of draftPool) {
      const sp = ratingSpan(raw);
      const r = realSpan(sp);
      if (r?.dbpm == null || r.minutes < DBPM_SOURCE.minMinutes) continue;
      const pos = functionalPosition(sp);
      const pool = pools.get(pos) ?? { dbpm: [], dtal: [] };
      pool.dbpm.push(r.dbpm);
      pool.dtal.push(regularSeasonParts(sp, false).final);
      pools.set(pos, pool);
    }
    for (const pool of pools.values()) {
      pool.dbpm.sort((a, b) => a - b);
      pool.dtal.sort((a, b) => a - b);
    }
    dbpmFinalPools = pools;
  }
  const pool = dbpmFinalPools.get(functionalPosition(span));
  if (!pool || pool.dbpm.length < 50) return measured;
  const dbpm = bridged ? bridged.dbpm : careerShrunkDbpm(span, real!.dbpm!);
  const below = pool.dbpm.filter((v) => v < dbpm).length;
  const same = pool.dbpm.filter((v) => v === dbpm).length;
  const pct = (below + same / 2) / pool.dbpm.length;
  const dbpmImplied = pool.dtal[Math.min(pool.dtal.length - 1, Math.max(0, Math.round(pct * (pool.dtal.length - 1))))];
  const realImplied = tracked && TRACK_REAL_SHARE > 0 ? realSourcesImplied(span) : undefined;
  const implied = realImplied === undefined ? dbpmImplied : dbpmImplied + TRACK_REAL_SHARE * (realImplied - dbpmImplied);
  if (bridged) {
    const movedB = (implied - measured) * (recognized ? 0 : DBPM_BRIDGE.share);
    return measured + Math.max(-DBPM_BRIDGE.cap, Math.min(DBPM_BRIDGE.cap, movedB));
  }
  const moved = (implied - measured) * (recognized ? DBPM_SOURCE.recognizedShare : tracked ? DBPM_SOURCE.trackingShare : DBPM_SOURCE.share);
  return measured + Math.max(-DBPM_SOURCE.cap, Math.min(DBPM_SOURCE.cap, moved));
}

// 2026-12-11 (`ACC_CAP`, measurement; the user: Mourning 1998-00 at 96 over Robinson, whose box reads 88.8 to his 81.5 — two
// DPOYs credit him +11): the most the awards add over the box ladder.
const MD_K = Number(envVar('MD_K') ?? '1');
const MD_BASE = Number(envVar('MD_BASE') ?? '58');
const MD_SLOPE = Number(envVar('MD_SLOPE') ?? '13');
const MD_TOP = Number(envVar('MD_TOP') ?? '88');
const MD_PTS_BY_DIFF = (envVar('MD_PTS_BY_DIFF') ?? '1') === '1';
const MD_GATE = Number(envVar('MD_GATE') ?? '0.9');
/** The matchup pull (`MD_K`): `d` moved `MD_K` of the way up toward the defense the window's NBA.com matchups imply.
 * Only a non-centre window whose assignments rank at the `MD_GATE` percentile or higher in difficulty; the points held
 * count by how hard the assignments were (`MD_PTS_BY_DIFF` — Curry, hidden on the weakest scorers, held them under their
 * mark: that says who he guarded, not how well). */
function matchupPull(span: PlayerSpan, d: number, noPbp = false): number {
  if (MD_K <= 0 || span.primaryPosition === 'C') return d;
  // A covered window reads its own seasons; another borrows the player's nearest covered seasons (`MD_CARRY`, the bridge).
  const own = matchupWindow(span);
  const pbp = !own && !noPbp && MD_PBP > 0 && (!MD_PBP_POS.length || MD_PBP_POS.includes(span.primaryPosition)) && (!MD_PBP_ROLE.length || MD_PBP_ROLE.includes(span.defensiveRole)) && (!MD_PBP_STK || (span.box.spg ?? 0) + (span.box.bpg ?? 0) <= MD_PBP_STK) ? pbpMatchupWindow(span) : null;
  const pbpOk = pbp && (MD_PBP_HOLD >= 99 || pbp.ptsVsExpected <= MD_PBP_HOLD) ? pbp : null;
  // The play-by-play reading never takes away what the bridge from his later NBA.com seasons gives (Courtney Lee).
  if (pbpOk) return Math.max(matchupPull(span, d, true), pbpPull(span, d, pbpOk));
  const mw = own ? { ...own, share: 1 } : matchupCarry(span, MD_CARRY);
  if (!mw) return MD_BRIDGE > 0 ? bridgePull(span, d) : d;
  if (mw.difficultyPct < MD_GATE) return d;
  const ptsTerm = (-mw.ptsVsExpected / 5) * (MD_PTS_BY_DIFF ? mw.difficultyPct : 1);
  const implied = Math.min(MD_TOP, MD_BASE + MD_SLOPE * ((mw.difficultyPct - 0.5) * 2 + ptsTerm));
  const lift = implied > d ? MD_K * mw.share * (implied - d) : 0;
  return Math.round(d + lift);
}
function pbpPull(span: PlayerSpan, d: number, w: { difficultyPct: number; ptsVsExpected: number }): number {
  if (w.difficultyPct < MD_GATE) return d;
  const pts = MD_PBP_PTS ? w.ptsVsExpected : 0;
  const ptsTerm = (-pts / 5) * (MD_PTS_BY_DIFF ? w.difficultyPct : 1);
  const implied = Math.min(MD_TOP, MD_BASE + MD_SLOPE * ((w.difficultyPct - 0.5) * 2 + ptsTerm));
  const lift = implied > d ? MD_K * MD_PBP * (implied - d) : 0;
  // `MD_PBP_CAP`: an estimate lifts at most this many points; the pull runs twice (the base D-TAL that feeds TAL, then the
  // final one), so the cap counts from the first reading.
  const first = pbpFirst.get(span.id) ?? d;
  pbpFirst.set(span.id, first);
  return Math.round(Math.max(d, Math.min(d + lift, first + MD_PBP_CAP)));
}
const MD_TAL = (envVar('MD_TAL') ?? '1') === '1';
// 2026-12-16 (`MD_PBP`, measurement): a window before 2017-18 with play-by-play matchups (`pbpMatchupWindow`) is pulled by them,
// `MD_PBP` of the way (they read who he guarded at r 0.63 to NBA.com's, how well at 0.26); 0 = off. On 2026-12-16 (the user,
// after the list): 1, with `MD_PBP_HOLD` -2.5 and `MD_PBP_CAP` 12 — series 0.5890 -> 0.5900, SRS and prior as they were.
const MD_PBP = Number(envVar('MD_PBP') ?? '1');
/** `MD_PBP_PTS=0`: the play-by-play window's points term left out (who he guarded only). */
const MD_PBP_PTS = (envVar('MD_PBP_PTS') ?? '1') === '1';
/** `MD_PBP_POS=PG,SG`: only these positions read the play-by-play window (empty = all but centres). */
const MD_PBP_POS = (envVar('MD_PBP_POS') ?? '').split(',').filter(Boolean);
/** `MD_PBP_ROLE=Point of Attack,Wing Stopper`: only these defensive roles read it (the user: SG stoppers without steals/blocks). */
// 2026-12-16 (the user: "trafić w graczy którzy skutecznie bronili na piłce mimo słabego impactu box"): `MD_PBP_STK` — only a
// window whose steals + blocks a game are at most this (0 = any); `MD_PBP_HOLD` — only when his guarded scorers fell this far
// under their mark (points per 100; 99 = any).
const MD_PBP_STK = Number(envVar('MD_PBP_STK') ?? '0');
const MD_PBP_CAP = Number(envVar('MD_PBP_CAP') ?? '12');
const pbpFirst = new Map<string, number>();
const MD_PBP_HOLD = Number(envVar('MD_PBP_HOLD') ?? '-2.5');
const MD_PBP_ROLE = (envVar('MD_PBP_ROLE') ?? '').split(',').filter(Boolean).map((r) => r.replace(/_/g, ' '));
const MD_CARRY = Number(envVar('MD_CARRY') ?? '4');
// 2026-12-11 (`MD_BRIDGE`, measurement; the user: players before the data with a modern profile): a window with no matchup data
// gets a stopper score from its profile — ridge fit on 601 covered windows, r 0.59 on the other 612 (`scratchpad bridge.ts`) —
// and, at `MD_BRIDGE_GATE` or more, the same pull toward the score's implied D, `MD_BRIDGE` of the way.
const MD_BRIDGE = Number(envVar('MD_BRIDGE') ?? '0');
const MD_BRIDGE_GATE = Number(envVar('MD_BRIDGE_GATE') ?? '1.2');
function bridgePull(span: PlayerSpan, d: number): number {
  const b = span.box as { spg?: number; bpg?: number; rpg?: number; apg?: number };
  const h = (getHeightInches(span.playerName) ?? 78) - 78;
  const score = -1.062 + 0.602 * (b.spg ?? 0) - 0.308 * (b.bpg ?? 0) - 0.024 * (b.rpg ?? 0) - 0.142 * (b.apg ?? 0) + 0.027 * span.fga - 0.056 * h
    + 0.349 * (span.primaryPosition === 'SF' || span.primaryPosition === 'PF' ? 1 : 0) + 0.192 * d / 10;
  if (score < MD_BRIDGE_GATE) return d;
  const implied = Math.min(MD_TOP, MD_BASE + MD_SLOPE * score);
  return implied > d ? Math.round(d + MD_BRIDGE * (implied - d)) : d;
}
const VOTE_K = Number(envVar('VOTE_K') ?? '0');
const SUSPECT_LIFT = Number(envVar('SUSPECT_LIFT') ?? '0');
const SUSPECTS = new Set((envVar('SUSPECTS') ?? 'Joe Dumars,Bryon Russell,Raja Bell,Tayshaun Prince,Horace Grant,Derrick McKey,Rick Fox,Mario Elie').split(','));
const VOTE_BASE = Number(envVar('VOTE_BASE') ?? '72');
const VOTE_SLOPE = Number(envVar('VOTE_SLOPE') ?? '60');
const VOTE_TOP = Number(envVar('VOTE_TOP') ?? '90');
const ACC_CAP = Number(envVar('ACC_CAP') ?? '4');
function regularSeasonParts(span: PlayerSpan, withDbpm = true) {
  const accoladeRate = individualDefenseRate(span);
  const corroborationStrength = Math.min(
    1,
    accoladeRate + (darkoDefenseBonus(span) / DARKO_CORROBORATION_NORMALIZER) * DARKO_CORROBORATION_WEIGHT,
  );
  const corroborationCeiling = UNCORROBORATED_CEILING + (100 - UNCORROBORATED_CEILING) * corroborationStrength;
  const boxLadder = ladderPoints(functionalPosition(span), displayDefenseRaw(span));
  const ladder = boxLadder;
  const base = Math.min(ladder, corroborationCeiling);
  const credited = Math.min(
    recognitionCeiling(span, accoladeRate),
    base + Math.min(ACC_CAP, (100 - base) * accoladeRate * INDIVIDUAL_DEFENSE_HEADROOM_SHARE) - undersizedBigMalus(span),
  );
  const namedFloor = Math.max(
    NAMED_DTAL_FLOOR.get(`${normalizePlayerName(span.playerName)}|${span.spanLabel}`) ?? 0,
  );
  const floors = {
    named: namedFloor,
    onOff: onOffDefenseFloor(span),
    teamDefense: teamDefenseCorroborationFloor(span, credited),
    perimeterStopper: perimeterStopperFloor(span),
    corroboratedAllD: corroboratedAllDefenseFloor(span),
    consistentReal: consistentRealDefenseFloor(span),
  };
  const withoutConsensus = Math.max(credited, ...Object.values(floors));
  // The consensus floor only rescues spans the other paths read as BELOW average; an already
  // average-or-better defender is left alone, so it can't nudge a star over a tier threshold.
  const consensus = withoutConsensus < CONSENSUS_FLOOR_BASE ? consensusPositiveFloor(span) : 0;
  const measured = Math.max(0, Math.min(100, Math.max(withoutConsensus, consensus)));
  // The DBPM source never reads under the user's own named floor (2026-11-12, Klay 2015-17: the
  // tracking-era DBPM took his WOWY-backed 60 to 45).
  // 2026-12-09 (`DT_STOP_TEAM`, measurement; the user: Klay "above average on the ball" — DBPM reads steals, blocks and
  // rebounds, not a stopper who keeps his man in front): a Wing Stopper / Point of Attack keeps the team-defense floor
  // against the DBPM pull. With it on, Klay's named span bonus is off.
  const stopperKeep = DT_STOP_TEAM && (span.defensiveRole === 'Wing Stopper' || span.defensiveRole === 'Point of Attack') ? floors.teamDefense : 0;
  const final = Math.round(withDbpm ? Math.max(namedFloor, stopperKeep, withDbpmOnFinal(span, measured)) : measured);
  return { accoladeRate, boxLadder, ladder, base, credited, floors: { ...floors, consensus }, final };
}

/**
 * The displayed D-TAL: the regular-season ladder plus the defensive half of the playoff impact
 * (`playoffImpact.ts` — playoff DBPM against what a player of that regular-season level usually
 * does in the playoffs), in TAL points.
 */
const playoffDefensiveTalentCache = new Map<string, number>();
/** D-TAL before any named adjustment — what the tier pipeline (grades.ts, talent.ts's grade
 * ceilings, sixthMan.ts) reads, so the named shift below never feeds back into itself. */
/**
 * 2026-09-26, the user ("Marion ręcznie +10 D-TAL"): named, whole-career D-TAL additions for a
 * defender the inputs undersell. Shawn Marion guarded 1 through 5 for Phoenix defenses that were
 * weak around him and never made an All-Defense team in an era whose forward spots went to
 * Kirilenko, Artest, Duncan, Garnett and Ben Wallace — so the recognition-driven parts of D-TAL
 * never credit him. Added on top of the measured value, every window.
 * 2026-10-29, the user: P.J. Tucker (+22, best window TAL 59) — guarded 1 through 5 for contenders,
 * strength and versatility the box and his stocks (`scripts/auditLowStockDefense.ts`) do not see.
 */
// 2026-11-28 (`NAMED_OFF=bonus`, measurement only): leave out the named D-TAL bonuses.
const NAMED_OFF = new Set((envVar('NAMED_OFF') ?? '').split(',').filter(Boolean));
const NAMED_DTAL_BONUS: ReadonlyMap<string, number> = new Map([
  [normalizePlayerName('Shawn Marion'), 10],
  [normalizePlayerName('P.J. Tucker'), 22],
  // 2026-11-04, the user ("Lowry dlaczego tylko 58 w obronie"): charges drawn and strength the box
  // and his modest DBPM (+0.3 to +0.8) don't see.
  [normalizePlayerName('Kyle Lowry'), 7],
  // 2026-11-11, the user ("Mookie jest za wysoko oceniony, Porter tam lepiej pasuje"): 2.6 steals a
  // game read him 97, over Payton (95), Kidd and Smart; his real DBPM (+1.5 to +2.3) is a very good
  // defender, not the best of his era. Down to Smart / Holiday's level.
  [normalizePlayerName('Mookie Blaylock'), -9],
  // 2026-11-05, the user ("dlaczego Conley ma tylko 48"): a sound on-ball defender whose quiet box
  // (1.2-1.3 steals, no blocks) and a fading 2013 All-Defense read him in the 40s-50s after 2014.
  ...(false ? [] : [[normalizePlayerName('Mike Conley'), 8] as [string, number]]),
  // 2026-12-11 (`MOUR_D`, measurement; the user: "Mourning był bardzo dobrym defensorem ale nie najlepszym w historii" — 96, at
  // Ben Wallace's level, over Robinson's 91).
  [normalizePlayerName('Alonzo Mourning'), Number(envVar('MOUR_D') ?? '0')],
]);
/** 2026-11-06, the user ("Klay niedoceniony w D", Curry–Klay–Green at Fit 58): Klay's prime windows —
 * the Warriors' point-of-attack and wing stopper on the best perimeter scorer — read 55-74 off a quiet
 * box; +14 in 2013-19 only, to a B on his card ("Klaya podciągnijmy do B"); his post-injury windows are left as measured. */
const DT_STOP_TEAM = (envVar('DT_STOP_TEAM') ?? '1') === '1'; // on 2026-12-09: series 0.5865 -> 0.5866, prior 0.694 -> 0.693; replaces Klay's named +14
const spanBonus = (name: string, labels: string[], points: number) => labels.map((l) => [`${normalizePlayerName(name)}|${l}`, points] as [string, number]);
const NAMED_SPAN_DTAL_BONUS: ReadonlyMap<string, number> = new Map([
  ...(DT_STOP_TEAM ? [] : spanBonus('Klay Thompson', ['2013-15', '2014-16', '2015-17', '2016-18', '2017-18', '2017-19'], 14)),
  // 2026-11-06, the user ("KD do ręcznej kalibracji w D, takie C+ do B" → "late OKC i Warriors"):
  // Durant's length and help defense read C-/C off his box in those years; late OKC to a C+, the
  // Warriors years to a B. His early OKC and later windows are left as measured.
  ...spanBonus('Kevin Durant', ['2012-14', '2013-15', '2014-16', '2015-17', '2016-18', '2017-19', '2018-20', '2019-21'], 22),
  // 2026-11-06, the user ("White 81 coś mało też"): Derrick White's Boston years, the All-Defense
  // guard, to an A- on his card.
  ...spanBonus('Derrick White', ['2021-23', '2022-24', '2023-25', '2024-26'], 7),
]);

/**
 * 2026-09-30, engine calibration session 1 (the user, on Brook Lopez 66 / Mikal Bridges 66 /
 * Robert Williams 60 / Nic Claxton 59 / Myles Turner 59): modern defenders whose value is rim
 * deterrence or a tough assignment read as average, because the C ladder is built on rebounding
 * volume and the real-data sources' excess over the box expectation stays small when the box
 * already "expects" a good defender. Two floors, both after the regular-season value (so TAL's
 * own D-TAL bridge and the runtime percentiles are untouched — they feed Defense, huntability and
 * matchups):
 *
 * - Recognition: an All-Defense/DPOY span is at least a good defender — 60, rising to 88 at an
 *   accolade rate of 0.75 (a 1st-team every season). Lopez 2022-24 (0.38) -> 74, Bridges 2021-23
 *   (0.38) -> 74, Mobley 2024-26 (0.5) -> 79 (83 with his playoffs), Malone 1997-99 75 -> 88.
 * - Rim protection: a C/PF blocking 1.6+ a game whose two strongest real sources (on/off DDPM,
 *   RAPTOR, defended FG%, BPM2) average +1.0 or better, with no source below -1.5 other than the
 *   matchup read (harsh on bigs who switch onto scorers): 66, rising to 82 at +2.5. Turner
 *   2018-20 -> 76, Claxton 2022-24 -> 76, Robert Williams 2020-22 -> 82.
 */
const RECOGNIZED_DEFENDER_FLOOR_MIN = 60;
const RECOGNIZED_DEFENDER_FLOOR_MAX = 88;
const RECOGNIZED_DEFENDER_FULL_RATE = 0.6;
// 2026-11-05 (11c, the user: LeBron 2012-14 at 82, Kobe 2001-03 at 82 with All-Defense 1st teams):
// the recognized-defender floor reaches its top at a 0.6 rate (two 1st-team seasons of three) instead
// of 0.75 — LeBron 2012-14 82 -> 86, Kobe 2001-03 82 -> 87.
/** 2026-10-30 (being measured, the user on Malone 1991-93 at 58 beside his 1997-99 at 88): how much
 * the accolade floor counts — 1 as before, 0 off. */
const DTAL_RULES = { recognitionShare: 1, carry: true };
function recognizedDefenderFloor(span: PlayerSpan): number {
  const rate = individualDefenseRate(span);
  if (rate <= 0 || DTAL_RULES.recognitionShare <= 0) return 0;
  const top = RECOGNIZED_DEFENDER_FLOOR_MIN + (RECOGNIZED_DEFENDER_FLOOR_MAX - RECOGNIZED_DEFENDER_FLOOR_MIN) * DTAL_RULES.recognitionShare;
  const floor = RECOGNIZED_DEFENDER_FLOOR_MIN + (top - RECOGNIZED_DEFENDER_FLOOR_MIN) * Math.min(1, rate / RECOGNIZED_DEFENDER_FULL_RATE);
  return RECOGNITION_CONFIRM.on ? floor * recognitionConfirmed(span) : floor;
}
/**
 * 2026-11-18 (the user: "nagrody potwierdzają, nie boostują"; the rule was made early on): the
 * accolade floor counts only as far as the data confirms a good defender. The window's DBPM (half way
 * to his career, as the DBPM source reads it): at `lo` or below nothing, at `hi` the full floor.
 * Kobe 1996-2013 (DBPM 0.0, teams defended 33 points of D-TAL worse than his 83) loses it; Kirilenko
 * (2.5) keeps it. A window with no DBPM (before 1973-74) keeps half. On (the user, 2026-11-18): D-TAL judge 0.810 → 0.824, game 0.65 → 0.69, lineups 0.543 → 0.548, SRS ±0.001. `DT_RCONF=0` = the old floor.
 */
const RECOGNITION_CONFIRM = { on: true, lo: 0, hi: 2 };
function recognitionConfirmed(span: PlayerSpan): number {
  const r = realSpan(span);
  if (r?.dbpm == null) return 0.5;
  const dbpm = posRel(span, 'dbpm', careerShrunkDbpm(span, r.dbpm));
  return Math.max(0, Math.min(1, (dbpm - RECOGNITION_CONFIRM.lo) / (RECOGNITION_CONFIRM.hi - RECOGNITION_CONFIRM.lo)));
}

const RIM_PROTECTOR_MIN_BLOCKS = 1.6;
const RIM_PROTECTOR_SOURCE_MIN = 1.0;
const RIM_PROTECTOR_SOURCE_FULL = 2.5;
const RIM_PROTECTOR_SOURCE_VETO = -1.5;
const RIM_PROTECTOR_FLOOR_MIN = 66;
const RIM_PROTECTOR_FLOOR_MAX = 82;
function rimProtectorFloor(span: PlayerSpan): number {
  if (span.primaryPosition !== 'C' && span.primaryPosition !== 'PF') return 0;
  if (eraBlocksPerGame(span) < RIM_PROTECTOR_MIN_BLOCKS) return 0;
  const detail = realDefenseExcessDetail(span);
  if (!detail) return 0;
  const tracking = [detail.onOffDdpm, detail.raptorDefense, detail.bpm2Defense].filter((v): v is number => v !== null && v !== undefined);
  if (tracking.some((v) => v < RIM_PROTECTOR_SOURCE_VETO)) return 0;
  const all = [...tracking, ...(detail.matchupDefense !== null && detail.matchupDefense !== undefined ? [detail.matchupDefense] : [])].sort((a, b) => b - a);
  if (all.length < 2) return 0;
  // 2026-11-04, week 3 (the user: Capela and Claxton overrated; Capela 2018-20 read 82 at a real
  // DBPM of about 0): every source counts, not the best two.
  const strength = all.reduce((sum, v) => sum + v, 0) / all.length;
  if (strength < RIM_PROTECTOR_SOURCE_MIN) return 0;
  const frac = Math.min(1, (strength - RIM_PROTECTOR_SOURCE_MIN) / (RIM_PROTECTOR_SOURCE_FULL - RIM_PROTECTOR_SOURCE_MIN));
  return RIM_PROTECTOR_FLOOR_MIN + frac * (RIM_PROTECTOR_FLOOR_MAX - RIM_PROTECTOR_FLOOR_MIN);
}

/**
 * 2026-09-30, engine calibration session 2 (the user asked to check Kirilenko 2002-04 at 71 and
 * Batum's prime at 35-43):
 *
 * - Box-elite, data-confirmed: a span whose box read sits at its position's 84th-percentile rung or
 *   higher AND whose real-data sources (on/off DDPM, RAPTOR, BPM2) include two at +2.0 or better is
 *   an elite defender even without an All-Defense selection in the window — the corroboration
 *   ceiling only saw the tiny *excess* over the box expectation (the box already expects a great
 *   defender). Floor: its own ladder read, capped at `BOX_ELITE_CONFIRMED_CAP`. Kirilenko 2002-04
 *   (RAPTOR +2.8, BPM2 +2.9) 71 -> 90.
 * - Neutral data: a guard or wing whose box reads at least a median defender, covered by three
 *   sources, none below -1.0 and averaging -0.25 or better, is an average-ish defender, not the bottom-quartile read a box shortfall produced.
 *   Floor `NEUTRAL_DATA_FLOOR`. Batum 2012-14 (DDPM -1.0, RAPTOR +0.2, BPM2 +0.9) 39 -> 48.
 */
const BOX_ELITE_RUNG_INDEX = 7;
const BOX_ELITE_SOURCE_MIN = 2.0;
const BOX_ELITE_CONFIRMED_CAP = 90;
const BOX_ELITE_SOURCE_START = 1.0;
const BOX_ELITE_RAMP_POINTS = 20;
function boxEliteConfirmedFloor(span: PlayerSpan): number {
  const detail = realDefenseExcessDetail(span);
  if (!detail) return 0;
  // 2026-11-04, week 3 (the user: Gerald Wallace 2006-08 at 64 between windows at 90 and 85): the
  // floor ramps in as the second-best source climbs from `BOX_ELITE_SOURCE_START` to
  // `BOX_ELITE_SOURCE_MIN` instead of switching on.
  const sources = [detail.onOffDdpm, detail.raptorDefense, detail.bpm2Defense].filter((v): v is number => v != null).sort((a, b) => b - a);
  if (sources.length < 2) return 0;
  const ramp = Math.max(0, Math.min(1, (sources[1] - BOX_ELITE_SOURCE_START) / (BOX_ELITE_SOURCE_MIN - BOX_ELITE_SOURCE_START)));
  if (ramp <= 0) return 0;
  const position = functionalPosition(span);
  const raw = displayDefenseRaw(span);
  if (raw < LADDER_RAW_BY_POSITION[position][BOX_ELITE_RUNG_INDEX]) return 0;
  return Math.min(BOX_ELITE_CONFIRMED_CAP, ladderPoints(position, raw)) - (1 - ramp) * BOX_ELITE_RAMP_POINTS;
}

const NEUTRAL_DATA_MIN_SOURCES = 3;
const NEUTRAL_DATA_WORST = -1.0;
const NEUTRAL_DATA_MEAN = -0.25;
const NEUTRAL_DATA_FLOOR = 48;
const NEUTRAL_DATA_BOX_RUNG_INDEX = 4;
function neutralDataFloor(span: PlayerSpan): number {
  if (span.primaryPosition === 'PF' || span.primaryPosition === 'C') return 0;
  const detail = realDefenseExcessDetail(span);
  if (!detail) return 0;
  const values = [detail.onOffDdpm, detail.raptorDefense, detail.matchupDefense, detail.bpm2Defense].filter((v): v is number => v != null);
  if (values.length < NEUTRAL_DATA_MIN_SOURCES) return 0;
  // Only where the box itself reads at least a median defender — the floor undoes an overreacting
  // shortfall malus, it doesn't lift a shooter whose box never saw defense (Korver).
  if (computeDefensiveImpact(span) < LADDER_RAW_BY_POSITION[functionalPosition(span)][NEUTRAL_DATA_BOX_RUNG_INDEX]) return 0;
  if (Math.min(...values) < NEUTRAL_DATA_WORST) return 0;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return mean >= NEUTRAL_DATA_MEAN ? NEUTRAL_DATA_FLOOR : 0;
}

/**
 * 2026-12-02 (`DBPM_ANCHOR`, measurement; the user: Porter 56 vs Blaylock 80 at DBPM +1.2 vs +1.6): before 1997 (no
 * play-by-play) a window's D-TAL moves `DBPM_ANCHOR` of the way to what his real DBPM implies — a straight line fitted on
 * the 1974-96 windows' regular-season D-TAL, guards/wings and bigs apart, scaled by minutes (full at 6000).
 */
const DBPM_ANCHOR = Number(envVar('DBPM_ANCHOR') ?? '0');
let dbpmFit: Map<string, { a: number; b: number }> | null = null;
const dbpmGroup = (span: PlayerSpan) => (span.primaryPosition === 'PF' || span.primaryPosition === 'C' ? 'big' : 'perim');
const dbpmWindow = (span: PlayerSpan) => { const end = Math.max(...spanEndYears(span.spanLabel)); return end >= 1975 && end <= 1996; };
function dbpmAnchor(span: PlayerSpan): number {
  if (!DBPM_ANCHOR || !dbpmWindow(span)) return 0;
  const real = realSpan(span);
  if (real?.dbpm === undefined || !real.minutes) return 0;
  if (!dbpmFit) {
    const acc = new Map<string, { x: number[]; y: number[] }>();
    for (const s of draftPool) {
      if (!dbpmWindow(s)) continue;
      const r = realSpan(s);
      if (r?.dbpm === undefined || !r.minutes || r.minutes < 3000) continue;
      const g = acc.get(dbpmGroup(s)) ?? { x: [], y: [] };
      g.x.push(r.dbpm); g.y.push(computeDefensiveTalentRegularSeason(s)); acc.set(dbpmGroup(s), g);
    }
    dbpmFit = new Map();
    for (const [g, { x, y }] of acc) {
      const mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length;
      // Matched spreads (mean + z × sd), not a regression: a regression's slope pulls every window to the middle.
      const sd = (v: number[], m: number) => Math.sqrt(v.reduce((a, t) => a + (t - m) ** 2, 0) / v.length);
      const b = sd(y, my) / Math.max(1e-6, sd(x, mx)); dbpmFit.set(g, { a: my - b * mx, b });
    }
  }
  const f = dbpmFit.get(dbpmGroup(span));
  if (!f) return 0;
  const implied = f.a + f.b * real.dbpm;
  return DBPM_ANCHOR * Math.min(1, real.minutes / 6000) * (implied - computeDefensiveTalentRegularSeason(span));
}

export function computeDefensiveTalentBase(rawSpan: PlayerSpan): number {
  const span = ratingSpan(rawSpan);
  const cached = playoffDefensiveTalentCache.get(span.id);
  if (cached !== undefined) return cached;
  const bonus = NAMED_OFF.has('bonus') ? 0 : (NAMED_DTAL_BONUS.get(normalizePlayerName(span.playerName)) ?? 0) + (NAMED_SPAN_DTAL_BONUS.get(`${normalizePlayerName(span.playerName)}|${span.spanLabel}`) ?? 0);
  const measured = computeDefensiveTalentRegularSeason(span) + playoffImpactForSpan(span).defense + bonus + dbpmAnchor(span);
  const floored = Math.max(measured, recognizedDefenderFloor(span), rimProtectorFloor(span), boxEliteConfirmedFloor(span), neutralDataFloor(span));
  const result0 = Math.max(0, Math.min(100, Math.round(floored)));
  // 2026-12-11 (`MD_TAL`; the user: Gordon at TAL 49-65 "nie ma sensu, po to to poprawialiśmy żeby był grywalnym zawodnikiem"):
  // the matchup pull (`MD_K`) on the D the tiers and TAL read too, not only the D the team scores.
  const result = MD_TAL ? matchupPull(span, result0) : result0;
  playoffDefensiveTalentCache.set(span.id, result);
  return result;
}

/**
 * 2026-09-30, engine calibration session 5 (the user: "George tak nisko w D?" — Paul George read
 * 76 / 57 / 81 / 82 / 63 across consecutive windows, Raja Bell 30 then 74, Embiid 82 / 71 / 72 /
 * 82): a three-season window swaps one season at a time, so its defense can't honestly swing 20-44
 * points. Two changes, both only in the D-TAL the team scores and the card's D read (the tier
 * pipeline keeps `computeDefensiveTalentBase`):
 * - the recognized-defender floor also counts All-Defense / DPOY seasons just outside the window,
 *   fading with distance (`individualDefenseRateWithNeighbours`);
 * - the value is blended with the same player's neighbouring windows (one season earlier / later),
 *   `NEIGHBOUR_WINDOW_SHARE` of the result.
 * The neighbouring windows come from `neighbourWindows.ts` (registered by fit.ts).
 */
const NEIGHBOUR_WINDOW_SHARE = 0;
onNeighbourWindowsRegistered(() => shiftedDefensiveTalentCache.clear());

function neighbourAwareFloor(span: PlayerSpan): number {
  const rate = individualDefenseRateWithNeighbours(span);
  if (rate <= 0 || DTAL_RULES.recognitionShare <= 0) return 0;
  const top = RECOGNIZED_DEFENDER_FLOOR_MIN + (RECOGNIZED_DEFENDER_FLOOR_MAX - RECOGNIZED_DEFENDER_FLOOR_MIN) * DTAL_RULES.recognitionShare;
  const floor = RECOGNIZED_DEFENDER_FLOOR_MIN + (top - RECOGNIZED_DEFENDER_FLOOR_MIN) * Math.min(1, rate / RECOGNIZED_DEFENDER_FULL_RATE);
  // 2026-11-18: the same knobs as `recognizedDefenderFloor` — this second read of the accolade floor
  // ignored them, so the D-TAL the team scores kept the full floor whatever they said.
  return RECOGNITION_CONFIRM.on ? floor * recognitionConfirmed(span) : floor;
}

/**
 * 2026-10-30, the user (Karl Malone 1991-93 at 58 beside his 1997-99 at 88, the same real defense):
 * the accolade floors lift only the seasons a vote happened to land in. A window carries the floor
 * of another window of the same player when its own real defense (BBRef DBPM, and defensive Win
 * Shares a full season) is as good — less `CARRY_DISCOUNT`, since no vote confirmed it. Over 40
 * players read 15-35 lower in such windows (Marion, Rondo, Eddie Jones, Mourning, Horry, Cheeks…).
 */
const CARRY_DISCOUNT = 8;
const CARRY_DBPM_SLACK = 0.2;
const CARRY_DWS_SLACK = 0.5;
/** Klay Thompson's All-Defense 2019 came with a DBPM of −1.7, so his post-injury windows (−1.6)
 * matched it and carried the floor: only a window whose own DBPM is genuinely positive carries. */
const CARRY_MIN_DBPM = 0.5;
const CARRY_PRE_BPM_DISCOUNT = 4;
const CARRY_PRE_BPM_GAP_COST = 8;
let windowsByName: Map<string, PlayerSpan[]> | null = null;
const carryCache = new Map<string, number>();
function accoladeFloor(span: PlayerSpan): number {
  return Math.max(recognizedDefenderFloor(span), neighbourAwareFloor(span));
}
function dwsPerSeason(span: PlayerSpan): number | null {
  const r = realSpan(span);
  if (r?.dws != null && r.minutes > 0) return (r.dws / r.minutes) * 36 * 82;
  return preBpmDwsPerSeason(span);
}
/** 2026-11-11: defensive Win Shares before 1973-74, where the real-advanced data stops (bbref's
 * advanced table, `fetch_bbref_deep_browser.js`): [dws, minutes] by name|season-end. */
const PRE_BPM_DWS = preBpmDwsData as unknown as Record<string, [number, number]>;
function preBpmDwsPerSeason(span: PlayerSpan): number | null {
  const name = normalizePlayerName(span.playerName);
  let dws = 0, mp = 0;
  for (const y of spanEndYears(span.spanLabel)) {
    const row = PRE_BPM_DWS[`${name}|${y}`];
    if (row) { dws += row[0]; mp += row[1]; }
  }
  return mp > 0 ? (dws / mp) * 36 * 82 : null;
}
/** 2026-11-11 (the user: Havlicek's early cards): the carried All-Defense floor for a window from
 * before 1973-74, where no BPM or stocks exist — what TAL's defense credit reads for such a window
 * instead of a box-only D that cannot see him. 0 for any later window (their D is measured).
 * Registration-free (award data and the pool only), so a cached TAL never depends on load order. */
export function preBpmCarriedDefense(span: PlayerSpan): number {
  if (realSpan(span) !== null) return 0;
  return carriedAccoladeFloor(span);
}

function carriedAccoladeFloor(span: PlayerSpan): number {
  if (!DTAL_RULES.carry) return 0;
  const hit = carryCache.get(span.id);
  if (hit !== undefined) return hit;
  let result = 0;
  const own = realSpan(span);
  const ownDws = dwsPerSeason(span);
  // 2026-11-11 (the user: "a gracze jak Havlicek"): BBRef has no BPM before 1973-74, so a window
  // from before then could never carry — Havlicek 1966-68 read D 27 beside 81 one season later,
  // DeBusschere 31 / 88, Gus Johnson 7 / 86, West 29 / 81. Without a BPM on either side, defensive
  // Win Shares alone decide, at `CARRY_PRE_BPM_DISCOUNT` more off for the thinner evidence.
  const preBpm = own?.dbpm == null && ownDws != null;
  if ((own?.dbpm != null && own.dbpm >= CARRY_MIN_DBPM && ownDws != null) || preBpm) {
    if (!windowsByName) {
      windowsByName = new Map();
      for (const p of draftPool) {
        const k = normalizePlayerName(p.playerName);
        windowsByName.set(k, [...(windowsByName.get(k) ?? []), p]);
      }
    }
    for (const w of windowsByName.get(normalizePlayerName(span.playerName)) ?? []) {
      if (w.spanLabel === span.spanLabel) continue;
      const floor = accoladeFloor(w);
      if (floor <= 0) continue;
      const r = realSpan(w);
      const dws = dwsPerSeason(w);
      if (dws == null) continue;
      if (preBpm) {
        // 2026-11-11 (Gus Johnson 1963-68 read D 5-11 beside 78-88 once the votes began): a window
        // short of the voted one's defensive Win Shares no longer loses the whole floor, only
        // `CARRY_PRE_BPM_GAP_COST` per Win Share it falls short.
        const gap = Math.max(0, dws - CARRY_DWS_SLACK - ownDws!);
        if (r?.dbpm == null && (gap === 0 || CARRY_PRE_BPM_GAP_COST > 0)) result = Math.max(result, floor - CARRY_DISCOUNT - CARRY_PRE_BPM_DISCOUNT - CARRY_PRE_BPM_GAP_COST * gap);
        continue;
      }
      if (r?.dbpm == null) continue;
      if (own!.dbpm! >= r.dbpm - CARRY_DBPM_SLACK && ownDws! >= dws - CARRY_DWS_SLACK) result = Math.max(result, floor - CARRY_DISCOUNT);
    }
  }
  carryCache.set(span.id, result);
  return result;
}

/**
 * 2026-11-04, the user ("Eaton dalej za dużo" after the era blocks; "gramy na obecne zasady"): a
 * big from an era without the three who defended by standing at the rim gives part of that back at
 * today's rules, where offenses pull the five out to the arc. The cut grows with how few threes the
 * league took (`(0.40 - share) / 0.40`) times how immobile he was — few steals a 36, a heavy frame,
 * a low athleticism read (athleticismLookup.ts) — up to `max` points. Mobile old bigs (Hakeem,
 * Robinson, Duncan) and every big of the three-point era keep their number. Not before 1979-80
 * (no line) or for spans without steals data.
 */
const LEAGUE_THREE_SHARE_BY_END_YEAR = new Map<number, number>([[1980, 0.026], [1981, 0.020], [1982, 0.022], [1983, 0.023], [1984, 0.027], [1985, 0.035], [1986, 0.038], [1987, 0.053], [1988, 0.057], [1989, 0.074], [1990, 0.076], [1991, 0.082], [1992, 0.087], [1993, 0.104], [1994, 0.117], [1995, 0.188], [1996, 0.200], [1997, 0.212], [1998, 0.160], [1999, 0.168], [2000, 0.167], [2001, 0.170], [2002, 0.181], [2003, 0.182], [2004, 0.187], [2005, 0.196], [2006, 0.202], [2007, 0.213], [2008, 0.222], [2009, 0.224], [2010, 0.222], [2011, 0.222], [2012, 0.226], [2013, 0.243], [2014, 0.259], [2015, 0.268], [2016, 0.285], [2017, 0.316], [2018, 0.337], [2019, 0.359], [2020, 0.382], [2021, 0.393], [2022, 0.399], [2023, 0.387], [2024, 0.395], [2025, 0.421], [2026, 0.415]]);
const MODERN_RULES_DEFENSE = { max: 14, modernShare: 0.4 };
function modernRulesDefenseCut(span: PlayerSpan): number {
  if (!MODERN_RULES_DEFENSE.max || (span.primaryPosition !== 'C' && span.primaryPosition !== 'PF')) return 0;
  const shares = spanEndYears(span.spanLabel).map((y) => LEAGUE_THREE_SHARE_BY_END_YEAR.get(y)).filter((v): v is number => v !== undefined);
  if (shares.length === 0) return 0;
  const share = shares.reduce((a, b) => a + b, 0) / shares.length;
  const eraGap = Math.max(0, Math.min(1, (MODERN_RULES_DEFENSE.modernShare - share) / MODERN_RULES_DEFENSE.modernShare));
  const steals = per36(span.box.spg, span);
  const lowSteals = Math.max(0, Math.min(1, (1.3 - steals) / 0.9));
  const weight = getBodyWeightLbs(span.playerName) ?? 240;
  const heavy = weight >= 260 ? 1 : weight >= 245 ? 0.75 : 0.5;
  const athleticism = athleticismScoreForSpan(span);
  const unathletic = athleticism == null ? 1 : Math.max(0, Math.min(1, (80 - athleticism) / 20));
  return MODERN_RULES_DEFENSE.max * eraGap * lowSteals * heavy * unathletic;
}

/**
 * 2026-11-13 (the user on Marc Gasol 2015-17 at 65 between 91 in 2012-14 and 83 in Toronto — "ten
 * spadek nie powinien wynosić 25 punktów z perspektywy zwykłego fana"): defense is a stable skill,
 * and the C box ladder swings 18 points on a two-point DRB% change. The window moves `share` of the
 * way to the player's other windows, each weighed down by half every `halfLife` years between the
 * windows' middles — replacing the one-season neighbour blend when on.
 */
const CAREER_DEFENSE = { share: 0, halfLife: 3, upOnly: false };
const windowsByPlayer = new Map<string, PlayerSpan[]>();
function careerDefenseAround(span: PlayerSpan): number | undefined {
  const key = normalizePlayerName(span.playerName);
  let list = windowsByPlayer.get(key);
  if (!list) {
    list = draftPool.filter((p) => normalizePlayerName(p.playerName) === key);
    windowsByPlayer.set(key, list);
  }
  const mid = (label: string) => { const ys = spanEndYears(label); return (ys[0] + ys[ys.length - 1]) / 2; };
  const at = mid(span.spanLabel);
  let sum = 0, weight = 0;
  for (const p of list) {
    if (p.spanLabel === span.spanLabel) continue;
    const w = 0.5 ** (Math.abs(mid(p.spanLabel) - at) / CAREER_DEFENSE.halfLife);
    sum += ownWindowDefense(ratingSpan(p)) * w;
    weight += w;
  }
  return weight > 0 ? sum / weight : undefined;
}
function ownWindowDefense(span: PlayerSpan): number {
  return Math.max(computeDefensiveTalentBase(span) + namedShiftFor(span).defense, neighbourAwareFloor(span), carriedAccoladeFloor(span));
}

/** The D-TAL everything else reads: the base plus its share of a named TAL adjustment
 * (`namedShift.ts`), with the neighbouring-season corrections above. */
const shiftedDefensiveTalentCache = new Map<string, number>();
/** 2026-11-13 (the user: "wyrównanie obrony najpierw"): each position's D-TAL moves half way onto the
 * pool's D-TAL-to-DBPM line (α·D + β fitted per position, 4,331 windows of 4,000+ minutes) — centers
 * read under their DBPM (−3.9, −7.5 at the top). Real team DRtg judge 0.768 → 0.770 (full: 0.771),
 * real SRS 0.8560 → 0.8567, game 0.8094 → 0.8080 (full 0.8046). `DTAL_POS_SHARE`, default 0.5. */
const DTAL_POSITION_FIT: Record<string, readonly [number, number]> = { PG: [0.9555, 2.189], SG: [0.9705, -0.793], SF: [0.9166, 2.577], PF: [0.918, 3.337], C: [1.1123, -1.993] };
const DTAL_POSITION_SHARE = 0.5;
function onPositionNeutralDefense(position: string, value: number): number {
  const [a, b] = DTAL_POSITION_FIT[position] ?? [1, 0];
  return value + DTAL_POSITION_SHARE * (a * value + b - value);
}
/**
 * 2026-11-27 (the user: a general rule instead of Manu's named cap — per-minute defense in a bench role reads
 * high): `DT_MIN` of a window's D-TAL above 50 fades with minutes — none at `DT_MIN_FULL`+ a game, all of it
 * at 15 — so a 25-minute defender keeps less of his per-minute edge. With it on, the named Manu cap is off.
 */
/**
 * 2026-11-27 (the user: Manu's defense lifted by Duncan — DBPM and the team-defense floor credit a whole defense to
 * its players): `DT_RAPM` of the way toward the D-TAL his defensive RAPM implies (APBRmetrics, 1997-2019, the
 * window ± `DT_RAPM_REACH` seasons, possession-weighted; 50 + `DT_RAPM_SCALE` per point), weighted by sample
 * (poss / (poss + 30000)), at most ±`DT_RAPM_CAP`. RAPM is the one source that takes the teammates out. 0 = off.
 */
const DT_RAPM = 1;
const DT_RAPM_ALLD = Number(envVar('DT_RAPM_ALLD') ?? '3');
const DT_RAPM_SCALE = 20;
const DT_RAPM_DOWN = Number(envVar('DT_RAPM_DOWN') ?? '1.5');
const DT_RAPM_CAP = 12;
const DT_RAPM_REACH = 2;
const DT_RAPM_EST = 1;
const DT_RAPM_EST_TO = 1996;
function towardRapm(span: PlayerSpan, d: number): number {
  const real = apbrDrapmAround(span, DT_RAPM_REACH);
  // 2026-11-27 (`DT_RAPM_EST`, 0 = off): where there is no RAPM (before 1997, after 2019), a box-score estimate of it
  // (`scripts/_box2rapm.ts`, ridge on 1997-2019 windows; held-out players r 0.58-0.66 — DBPM carries most of it),
  // counted as `DT_RAPM_EST` x 20000 possessions.
  // `DT_RAPM_EST_TO`: only windows ending by that year (the estimate misses modern rim deterrence: Gobert 2021-23 0.75).
  const estD = !real && DT_RAPM_EST && Math.max(...spanEndYears(span.spanLabel)) <= DT_RAPM_EST_TO ? (DRAPM_ESTIMATE as Record<string, number>)[span.id] : undefined;
  const r = real ?? (estD === undefined ? null : { d: estD, poss: DT_RAPM_EST * 20000 });
  if (!r) return d;
  const implied = Math.max(0, Math.min(100, 50 + DT_RAPM_SCALE * r.d));
  // 2026-12-03 (`DT_RAPM_ALLD`, measurement; the user: LeBron 2011-13, 1st-team All-Defense, pulled 86 → 75 by a +1 DRAPM):
  // a defender the league voted onto All-Defense keeps that share of his box read against the RAPM pull (by his accolade
  // rate), and only when the pull is downward.
  const allD = DT_RAPM_ALLD && implied < d ? Math.min(1, DT_RAPM_ALLD * Math.min(1, individualDefenseRate(span))) : 0;
  // 2026-12-09 (`DT_RAPM_DOWN`, measurement; the user: Whiteside 2014-16 — blocks and rebounds read 70, RAPM an average
  // defender): a downward pull counts `DT_RAPM_DOWN` times (at most in full).
  const w = Math.min(1, (r.poss / (r.poss + 30000)) * (1 - allD) * (implied < d ? DT_RAPM_DOWN : 1));
  return d + Math.max(-DT_RAPM_CAP, Math.min(DT_RAPM_CAP, DT_RAPM * w * (implied - d)));
}
const DT_MIN = 0.5;
const DT_MIN_FULL = 32;
function minutesShrink(span: PlayerSpan, d: number): number {
  if (d <= 50) return d;
  const mpg = realSpan(span)?.mpg;
  if (mpg === undefined) return d;
  const f = Math.max(0, Math.min(1, (mpg - 15) / (DT_MIN_FULL - 15)));
  return 50 + (d - 50) * (1 - DT_MIN * (1 - f));
}
const DT_CHASER = Number(envVar('DT_CHASER') ?? '0');
const CERT_D = Number(envVar('CERT_D') ?? '0.3');
const CERT_D74 = Number(envVar('CERT_D74') ?? '0.15');
const DT_ERA = Number(envVar('DT_ERA') ?? '2'); // series 0.5848 -> 0.5854, SRS 0.884 -> 0.886, prior 0.692 -> 0.698, fives/pairs held
const DT_SOFT = Number(envVar('DT_SOFT') ?? '85');
const DT_TOP = Number(envVar('DT_TOP') ?? '0');
const DPOY_FLOOR = Number(envVar('DPOY_FLOOR') ?? '88');
const DPOY_K = Number(envVar('DPOY_K') ?? '0.5');
const ALLD_FLOOR = Number(envVar('ALLD_FLOOR') ?? '80');
const ALLD_K = Number(envVar('ALLD_K') ?? '0.5');
const CERT_D_BIGS = (envVar('CERT_D_BIGS') ?? '1') === '1';
const CERT_D_TIER = (envVar('CERT_D_TIER') ?? '1') === '1';
const DT_SOFT_K = Number(envVar('DT_SOFT_K') ?? '0.7');
export function computeDefensiveTalent(rawSpan: PlayerSpan): number {
  const span = ratingSpan(rawSpan);
  const cached = shiftedDefensiveTalentCache.get(span.id);
  if (cached !== undefined) return cached;
  const own = ownWindowDefense(span);
  const career = CAREER_DEFENSE.share > 0 ? careerDefenseAround(span) : undefined;
  const neighbours = neighbourWindowsFor(span).map((n) => ownWindowDefense(ratingSpan(n)));
  const smoothed = career === undefined ? blendWithNeighbours(own, neighbours, NEIGHBOUR_WINDOW_SHARE) : own + (CAREER_DEFENSE.upOnly ? Math.max(0, career - own) : career - own) * CAREER_DEFENSE.share;
  // 2026-10-10: the hustle defenders' bonus (`hustleDefenders.ts`) goes on last, after the floors
  // and the neighbour blend that would otherwise swallow it, and only here — the D-TAL the team
  // scores and the card read — so a player's TAL and tier stay put.
  const CAP = DT_TOP || DT_SOFT ? Infinity : 100;
  const blended = Math.max(0, Math.min(CAP, Math.round(onPositionNeutralDefense(span.primaryPosition, smoothed))));
  const final0 = Math.round(Math.min(CAP, withHustleBonus(span, blended)) - modernRulesDefenseCut(span));
  const final1a = DT_RAPM ? Math.round(towardRapm(span, final0)) : final0;
  const result0 = Math.round(minutesShrink(span, final1a));
  // 2026-11-28 (`DT_PRE_SHRINK`; the user: Frazier ~85, Kareem not 97): a window read from the estimate is an
  // estimate — it moves that share of the way back to 50.
  const result1 = eraStocksEstimate(span) ? Math.round(50 + (result0 - 50) * (1 - DT_PRE_SHRINK)) : result0;
  // 2026-12-04 (`DT_CHASER` / `DT_ERA`, measurement; real-team defense residuals: Chasers' teams defended +0.20 better
  // than the engine said (Reggie, Pierce, Starks), and the older the window the better, r −0.22): a Chaser's D-TAL
  // + `DT_CHASER`; a window ending before 2015 + `DT_ERA` per decade before it.
  const endYear = Math.max(...spanEndYears(span.spanLabel));
  const result2 = Math.max(0, Math.min(CAP, Math.round(result1 + (span.defensiveRole === 'Chaser' ? DT_CHASER : 0) + DT_ERA * Math.max(0, 2015 - endYear) / 10)));
  // 2026-12-09 (`CERT_D`, measurement; the user: Frazier 1970-72 at D-TAL 100, Russell 1961-63 at 100 carrying Bismarck
  // to 55 wins from 11th): an estimated window's D-TAL above 70 shrinks by `CERT_D` (before 1974; `CERT_D74` to 1996).
  // 2026-12-10 (`CERT_D_TIER`, measurement; the user: "Hakeem jest na tyle pewny że powinien mieć 100"): the user's GOAT /
  // Legend / MVP players are not shrunk, as `CERT_O_TIER` spares their offense.
  const calTier = CERT_D_TIER ? tierCalibrationFor(span.playerName)?.tier : undefined;
  // 2026-12-10, later (`CERT_D_BIGS`, measurement; the user: Jordan 1987-89 at 97 against LeBron's peak 87 — "może dla guardów
  // tylko"): the exemption only for fours and fives, whose estimated defense rests on blocks and boards; a guard's or wing's
  // leans on steals and keeps the shrink.
  const spared = (calTier === 'GOAT' || calTier === 'Legend' || calTier === 'MVP') && (!CERT_D_BIGS || span.primaryPosition === 'PF' || span.primaryPosition === 'C');
  const kD = result2 <= 70 || spared ? 0 : endYear <= 1973 ? CERT_D : endYear <= 1996 ? CERT_D74 : 0;
  const result3 = result2 - kD * (result2 - 70);
  // 2026-12-10 (`DT_SOFT`, measurement; the user: "obrona Alonzo jest zawyżona" — Mourning 1998-00 at 100 beside Duncan and
  // Wallace, Shaq tied with him in the top check once defense weighed more): past `DT_SOFT` a window's D-TAL bends — the
  // stretch from `DT_SOFT` to 100 reads as `DT_SOFT` + its share x (100 - `DT_SOFT`) x `DT_SOFT_K`, so 100 needs nothing
  // left to prove and the elite sit closer to the very good (0 = as before).
  // 2026-12-10 (`DT_TOP`, measurement; the user: Mourning "bardzo dobry defensor ale nie najlepszy w historii", Hakeem "na tyle
  // pewny że powinien mieć 100"): no cut at 100 along the way — the era lift took Mourning (own 93) to the cap beside Hakeem
  // (own 97) — and past `DT_TOP` the end result bends toward 100 (the stretch above it halves every `100 - DT_TOP` points).
  const top = DT_TOP && result3 > DT_TOP ? DT_TOP + (100 - DT_TOP) * (1 - Math.exp(-(result3 - DT_TOP) / (100 - DT_TOP))) : result3;
  const result = Math.round(Math.min(100, DT_SOFT > 0 && top > DT_SOFT ? DT_SOFT + (top - DT_SOFT) * DT_SOFT_K : top));
  // 2026-12-10 (`ALLD_FLOOR`, measurement; the user: LeBron 2012-14 at 74 over two All-Defensive teams, his peak 87 to Jordan's 94+):
  // a span with two All-Defensive selections or more reads at least `ALLD_FLOOR` (0 = off) — the box score can miss a defender
  // the voters saw.
  // `ALLD_K` of the way up to it (1 = the floor itself): the voters' word is a lift, not a verdict (Kobe 2010-12, 53, would read 80).
  const floored = ALLD_FLOOR > 0 && allDefenseSelections(span) >= 2 && result < ALLD_FLOOR ? Math.round(result + ALLD_K * (ALLD_FLOOR - result)) : result;
  // 2026-12-10 (`DPOY_FLOOR`, measurement; the user: "podziałaj coś z tą obroną" — Rodman 1989-91, DPOY 1990 and 1991, at 82 under
  // LeBron's 87 and Payton's 92; his defense left no steals or blocks behind): a span with a Defensive Player of the Year award
  // reads at least `DPOY_FLOOR` (0 = off) — the strongest signal of an individual defender there is.
  // `DPOY_K` of the way up (1 = the floor itself, as first measured).
  const dpoy = DPOY_FLOOR > 0 && dpoyAwards(span) >= 1 && floored < DPOY_FLOOR ? Math.round(floored + DPOY_K * (DPOY_FLOOR - floored)) : floored;
  // 2026-12-11 (`MD_K`, measurement; the user: Gordon 2020-24 — the hardest assignments in the league, held them 5-6 points
  // per 100 under their mark, read 49-57): from 2017-18 on, a perimeter window is pulled `MD_K` of the way up toward the
  // defense its matchups imply — `MD_BASE` + `MD_SLOPE` × ((difficulty percentile − 0.5) × 2 − points held / 5), at most
  // `MD_TOP`. Centres are left out (they guard finishers, who score efficiently on everyone).
  const matched0 = matchupPull(span, dpoy);
  // 2026-12-11 (`VOTE_K`, measurement): the All-Defense voting (1989-90+) as a pull for the defenders the voters saw and the
  // box did not — the window's mean vote share implies `VOTE_BASE` + `VOTE_SLOPE` × share (at most `VOTE_TOP`); up only.
  const vs = VOTE_K > 0 ? allDefenseVoteShare(span) : null;
  const voteImplied = vs ? Math.min(VOTE_TOP, VOTE_BASE + VOTE_SLOPE * vs) : 0;
  const matched1 = vs && voteImplied > matched0 ? Math.round(matched0 + VOTE_K * (voteImplied - matched0)) : matched0;
  // 2026-12-12 (`SUSPECT_LIFT`, measurement only; the user: "podejrzanych o słabą obronę zmieniać i zobaczyć czy sędziowie się
  // poprawiają"): the named suspects' windows + `SUSPECT_LIFT` D-TAL (`SUSPECTS`, comma-separated, overrides the list).
  const matched = SUSPECT_LIFT && SUSPECTS.has(span.playerName) ? Math.max(0, Math.min(100, matched1 + SUSPECT_LIFT)) : matched1;
  if (namedShiftRegistered() && neighbourWindowsRegistered()) shiftedDefensiveTalentCache.set(span.id, matched);
  return matched;
}

