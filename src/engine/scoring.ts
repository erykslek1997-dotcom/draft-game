import { perTeam } from './teamMemo';
import { defenderProfile } from './liveDefense';
import { isCreator, isPerimeterDefender, isRimProtector, selfCreatorLevel, dataUsageDemand, skill } from './skills';
import { realResidualPoints } from './realTeamResiduals';
import { traitFitBonus, hasTrait } from './traits';
import { astPctForSpan, ballHandlerCost, ballShare } from './ballHandling';
import type { Position, PlayerSpan, OffensiveArchetype } from '../data/schema';
import type { Team } from './types';
import { positionFitMultiplier, STARTER_SLOTS, isUpwardSlide } from './positions';
import { scoreV2 } from './scoringV2';
import { computeOffensiveTalent, computeUncappedOffensiveTalent, computeUncappedOffensiveTalentBase, computeDefensiveTalent, computeDefensiveImpact, computeTalent } from './talent';
import { isPlusShooter } from './shooting';
import {
  spacingBreakdown,
  selfCreationRate,
  WALKING_GRAVITY_FLOOR,
  computeSpacing,
} from './spacing';
import { rimPressure, rimPressureTeam } from './rimPressure';
import { teamSpacingValue } from './midrangeGravity';
import { playmakingScoreForPlayer } from './playmakingLookup';
import { rimPressureForFit } from './rimPressure';
import { LOW_OFFENSE_BIG_OTAL_CEILING } from './aiDrafter';
import { positionCompetence, PARTIAL_POSITION_GRACE_MINUTES } from './positionCompetence';
import { buildSelfCreationYearMap, measuredSelfCreationForSpan } from './selfCreationLookup';
import { maxSustainableMinutes, durabilityValueFactor } from './durability';
import { displayTalentForSpan, effectiveTalent, overallTierForSpan, tierRank } from './grades';
import { tierContextWithSixthMan } from './sixthMan';
import { minuteProfileForSpan, minutesOverrunPenalty, MINUTES_CAP_TOLERANCE } from './rotationRoleMinutes';
import {
  allAssignments,
  benchWithMinutes,
  primaryStarters,
  totalMinutesForPlayer,
  GAME_MINUTES,
  MAX_MINUTES_PER_PLAYER,
  STARTER_MINUTES,
  FORCED_STAR_SLOT_FIT,
  isForcedStarSlot,
  depthChartFromRotation,
} from './rotation';
import { defensiveHuntability } from './defensiveHuntability';
import { teamGlass } from './teamGlass';
import { liftAdjustment } from './teammateLift';
import { chemistryAdjustment } from './chemistry';
import { heliocentricAdjustment } from './heliocentric';
import { fitScore, ELITE_SCORING_GRAVITY_OTAL, ELITE_PRIMARY_CREATOR_THRESHOLD } from './fit';
import { STARTER_STANDARD_TAL, isJustifiedRoleStarter } from './starterStandard';
import spanContext from '../data/spanContext.json';
import { envVar } from './env';
import { usageForSpan } from './usageLookup';
import { positionAdjustedTsBaseline } from './era';
import { estimatedMinutesPerGame } from './minutesPerGame';
import { reviewAdjustment } from './reviewRules';
export type { FitScoreResult, FitScoreComponents } from './fit';

/** Minimum defensive-impact score (box-score activity + rebounding + role weight) required,
 * on top of the role tag itself, for a starter to actually count as a rim protector or
 * perimeter stopper — a generous role label alone shouldn't paper over weak real production. */
const RIM_PROTECTOR_IMPACT_THRESHOLD = 18;
const PERIMETER_DEFENDER_IMPACT_THRESHOLD = 10;

function isStrongRimProtector(player: { defensiveRole: string }): boolean {
  return (
    isRimProtector(player as PlayerSpan) &&
    computeDefensiveImpact(player as Parameters<typeof computeDefensiveImpact>[0]) >= RIM_PROTECTOR_IMPACT_THRESHOLD
  );
}

function isStrongPerimeterDefender(player: { defensiveRole: string }): boolean {
  return (
    isPerimeterDefender(player as PlayerSpan) &&
    computeDefensiveImpact(player as Parameters<typeof computeDefensiveImpact>[0]) >= PERIMETER_DEFENDER_IMPACT_THRESHOLD
  );
}

/** Points deducted per minute a player is pushed past their durability-safe cap
 * (`maxSustainableMinutes`), in `rotationScore`. 0.8 means a single Walking-Glass-tier player
 * (cap 22) forced to a full 40 minutes — 18 over — costs ~14 points on its own, a real but not
 * score-annihilating hit, similar magnitude to the +7 bench-covers-a-gap bonuses nearby. */
const DURABILITY_OVERWORK_PENALTY_PER_MINUTE = 0.8;
/** Caps the total penalty so a wildly abusive rotation (e.g. three fragile players all pushed
 * to 40+) can't single-handedly drag `rotationScore` to 0 — it's still one term among several. */
const DURABILITY_OVERWORK_MAX_PENALTY = 25;

/** Average per-player closeness-to-optimal (0-1) scaled up to this many points, added to
 * `rotationScore`. Kept modest and comparable to the existing +7 gap-covering bonuses and the
 * -25 max overwork penalty nearby, rather than letting this one mechanic dominate the score. */
const OPTIMAL_MINUTES_BONUS_SCALE = 10;
/** Flat deduction per star-tier player whose actual minutes fall below their (durability-
 * capped) minimal floor — a real rotation mistake (benching a star), distinct from the closeness
 * bonus above, which only rewards/tolerates deviation, not specifically punishes under-use.
 * 2026-08-15, user-reported (real diagnostic: "Cedric Maxwell (All-star) underplayed: 12/24 min
 * minimum" barely dented the score at the old 5): raised to 12 — closer in weight to
 * `DOWNWARD_POSITION_PENALTY`'s SF tier (12) below, a comparably real rotation mistake, and still
 * well under its PF/C tiers (25/50) since burying a star's MINUTES is bad but not quite the same
 * category of unrealistic as playing a center at guard. Left uncapped across multiple offenders
 * on purpose, same shape as `downwardPenalty` below — benching two stars is genuinely worse than
 * benching one, not a flat "rotation has a problem" toggle. */
const UNDERPLAYED_STAR_PENALTY = 12;

/**
 * "Cap minutes applied to greatest peak, optimal minutes gives a bonus to rotation, scale cap
 * minutes to the rest" — user's own spec, three pieces:
 * 1. A durability cap still applies to a Greatest-peak/MVP-tier player exactly like anyone else
 *    (no exemption for being a star) — `effectiveOptimal`/`effectiveMinimal` below are both
 *    clamped to the player's own `maxSustainableMinutes`, so a fragile superstar isn't penalized
 *    for missing a 36-minute target their own durability never let them reach.
 * 2. When a player's target gets clamped down by durability, the "lost" optimal-minutes budget
 *    doesn't just vanish — it scales UP the remaining (non-durability-capped) players' own
 *    targets proportionally, since the team still needs real bodies covering ~240 total
 *    game-minutes regardless of any one player's ceiling.
 * 3. The actual bonus rewards closeness between a player's real assigned minutes and their
 *    (redistributed) target, plus a flat penalty for leaving a star under their minimal floor.
 */
function optimalMinutesRotationBonus(team: Team): { bonus: number; notes: string[] } {
  const rows = team.roster.map((player) => {
    const tier = overallTierForSpan(tierContextWithSixthMan(player));
    const target = minuteProfileForSpan(player);
    const cap = maxSustainableMinutes(player, MAX_MINUTES_PER_PLAYER);
    const effectiveOptimal = Math.min(target.optimal, cap);
    const effectiveMinimal = target.minimal === null ? null : Math.min(target.minimal, cap);
    return {
      player,
      tier,
      target,
      cap,
      effectiveOptimal,
      durabilityCapped: effectiveOptimal < target.optimal,
      effectiveMinimal,
      actual: totalMinutesForPlayer(team.rotation, player.id),
    };
  });

  const shortfall = rows.reduce((sum, r) => (r.durabilityCapped ? sum + (r.target.optimal - r.effectiveOptimal) : sum), 0);
  const uncappedTotalOptimal = rows.reduce((sum, r) => (r.durabilityCapped ? sum : sum + r.target.optimal), 0);
  const redistributionScale = uncappedTotalOptimal > 0 ? 1 + shortfall / uncappedTotalOptimal : 1;

  // 2026-09-30, session 4: the tier minimum is a starter's guarantee (minuteAllocation.ts) — a bench
  // All-star behind a better starter at his only position isn't a benched star.
  const starterIds = new Set(primaryStarters(team).map((entry) => entry.player.id));
  const notes: string[] = [];
  let closenessSum = 0;
  let closenessCount = 0;
  let starPenalty = 0;

  for (const r of rows) {
    const scaledOptimal = r.durabilityCapped ? r.effectiveOptimal : r.target.optimal * redistributionScale;
    if (scaledOptimal > 0) {
      const closeness = Math.max(0, 1 - Math.abs(r.actual - scaledOptimal) / scaledOptimal);
      closenessSum += closeness;
      closenessCount += 1;
    }
    if (r.effectiveMinimal !== null && starterIds.has(r.player.id) && r.actual < r.effectiveMinimal) {
      starPenalty += UNDERPLAYED_STAR_PENALTY;
      notes.push(`${r.player.playerName} (${r.tier}) underplayed: ${r.actual}/${r.effectiveMinimal} min minimum.`);
    }
  }

  const bonus = closenessCount > 0 ? Math.round((closenessSum / closenessCount) * OPTIMAL_MINUTES_BONUS_SCALE) - starPenalty : 0;
  return { bonus, notes };
}

export interface ScoreBreakdown {
  talentScore: number;
  benchDepthScore: number;
  offenseScore: number;
  defenseScore: number;
  spacingScore: number;
  /** The starters' functional size (fit's `sizeCoverage`), kept so the league-relative cost needs no second fit pass. */
  sizeCoverage?: number;
  fitScore: number;
  rotationScore: number;
  overall: number;
  /** `overall` before rounding — breaks ties in the ranking and the playoff seeding, so two teams
   * shown at the same rounded number are still ordered by the model, not by list order. */
  overallExact: number;
  /** The four score groups (Starpower, Offense, Defense, Chemistry) that add up to `overallExact`. */
  groups?: ScoreGroups;
  /** What the team pays for how it stands next to its league (`rankTeams`; already in `overall`). */
  league?: LeagueCosts;
  notes: string[];
}

/**
 * `offenseScore`/`defenseScore`/`spacingScore` (all: minutes-weighted team average of a
 * per-player 0-100 metric) never actually reach their nominal 0-100 range in practice — the
 * cap/position rules that make a legal 9-man roster mean even the best-possible-for-that-one-
 * thing team can't hit 100, and the worst-possible team doesn't necessarily bottom out at 0
 * either. User-diagnosed (2026-08-05) and measured directly with a dedicated
 * best-possible/worst-possible-roster search (`scripts/calibrateExtremeTeamScores.ts` — no fit,
 * no talent, no need signal, purely maximizing/minimizing one metric under the real cap/position
 * rules, several attempts to hedge against greedy-fill-order artifacts): offense capped at raw
 * 78 (never near 100) with a real floor of 21, defense reached 94/8, spacing reached 94/0. These
 * three constants stretch each raw average linearly so the *actual* worst/best achievable team
 * read as 0/100 the way the display always implied. **Re-run that script and update these
 * anchors whenever the pool or the underlying OTAL/DTAL/SPC formulas change** — stale anchors
 * quietly drift the displayed 0-100 range away from what's actually achievable again.
 */
// 2026-08-15, recalibrated (`scripts/calibrateExtremeTeamScores.ts`) after `BENCH_INFLUENCE_
// BOOST` and the temporary ROSTER_SIZE 9→8 experiment changed the underlying weighted-average
// math. The roster returned to 9 on 2026-08-19; these anchors remain the current production
// calibration, but should be re-audited before any future scoring change rather than assumed to
// be fresh 9-man extrema. The 2026-08-15 search produced offense 23-92, defense 5-102, spacing
// 0-115.
// 2026-08-31: `best` briefly regressed to 92 in uncommitted work, contradicting the measured
// 5-102 range documented directly above with no re-measurement behind the change — restored to
// 102 after confirming directly (`scripts/calibrateExtremeTeamScores.ts`) that the underlying
// formula was unchanged.
const OFFENSE_SCORE_ANCHORS = { worst: 23, best: 92 };
const DEFENSE_SCORE_ANCHORS = { worst: 5, best: 102 };
/**
 * Unlike the offense/defense axes, spacing is judged against a useful basketball range rather
 * than the optimizer's literal 0/115 extremes. The old 115 ceiling meant a genuinely strong
 * four-shooter construction still displayed in the high 60s. A raw 20 is a cramped floor and
 * 90 is already elite legal-roster spacing; values outside that range still clamp to 0/100.
 */
const SPACING_SCORE_ANCHORS = { worst: 20, best: 90 };

/** Every score tops out at 100. (2026-11-28: `UNCAP`, which let a score pass 100 at a discount, was measured and removed.) */
function capTop(v: number): number {
  return v <= 100 ? v : 100;
}
function rescaleToFullRange(raw: number, anchors: { worst: number; best: number }): number {
  const scaled = ((raw - anchors.worst) / (anchors.best - anchors.worst)) * 100;
  return Math.max(0, anchors === SPACING_SCORE_ANCHORS ? capTop(scaled) : Math.min(100, scaled));
}

/**
 * 2026-08-05 (original), redefined 2026-08-13 per the D1 real in-person human-vote validation
 * ([[alltime_draft_game_project]] memory): the old formula — minutes-weighted average TAL across
 * every rotation assignment, position-fit-discounted — correlated only 0.45-0.49 with the real
 * human vote ranking of 15 actual drafted rosters. The single best predictor found in that
 * validation was a metric this function didn't compute at all: the unweighted average TAL of a
 * roster's 5 best players (0.69 correlation) — a genuinely stronger signal than the old
 * minutes-weighted whole-roster version, and the OPPOSITE of what peak single-player TAL predicts
 * (-0.37 — stacking one superstar and coasting doesn't win real human favor; a deep top-5 core
 * does). Reusing `talentScore`'s existing name/slot/weight in `overall` rather than adding a
 * parallel metric — it's a strictly better answer to the exact same question ("how much real
 * talent does this roster have"), not a different question needing its own new weight.
 *
 * 2026-09-16, user-reported live (a real drafted team: Dave Twardzik 1976-78 as the starting PG
 * next to peak Durant/Wade/Mourning/Rasheed Wallace — "to nie są gracze o wartości startera",
 * ranked ABOVE Kobe+Shaq / Hakeem / Drexler+D.Robinson / Chris Paul+Anthony Davis rosters — user:
 * "jestem pewny że chodziło o starting 5, a nie 5 najlepszych w rotacji"): re-derived from
 * `TOP_CORE_SIZE`-of-the-whole-9-man-roster (unweighted top 5 TAL ANYWHERE, bench included) to the
 * actual 5 tagged starters. The old shape let two truly elite complementary pieces (peak Durant 98,
 * peak Wade 97) fully hide a legitimately inadequate starting PG (TAL 61) from this metric
 * entirely — he never even made the "top 5" being averaged, so his own start never counted against
 * his team at all. This wasn't a guess: a 2026-09-03 re-validation already measured this exact
 * swap and left it unapplied pending more data —
 *   - old (effectiveTalent, top-5-of-9):        Spearman 0.536 (D1, n=15)
 *   - average of the 5 TAGGED starters instead: Spearman 0.700
 * The user's live case is a concrete instance of the same gap that measurement predicted. Also
 * folds in a starter floor (`STARTER_FLOOR_THRESHOLD`/`STARTER_FLOOR_PENALTY_PER_POINT`) —
 * switching to a starters-only average alone still lets 1-2 outlier-elite starters largely absorb
 * one glaringly weak one (Twardzik 61 + Durant 98 + Wade 97 + Wallace 82 + Mourning 87 still
 * averages 85, barely below a genuine top-tier roster's ~86-89) — so a starter reading clearly
 * below credible all-time-starter value now docks the score directly, regardless of how strong the
 * other four are. Deliberately NOT minutes- or position-fit-weighted otherwise, matching the
 * validated metric's own exact shape: bench depth/position legality already have their own
 * dedicated scores (rotationScore, position eligibility itself) — this one is purely "how strong
 * is the starting five, and is every one of them a credible starter."
 */
// 2026-08-19: switched from raw `computeTalent` to `effectiveTalent` as part of the project-wide
// display-vs-real unification (see that function's own docstring).
const STARTER_FLOOR_THRESHOLD = 70;
const STARTER_FLOOR_PENALTY_PER_POINT = 0.6;
/**
 * 2026-10-28, week 2-3 step 5 (the user, 2026-10-24: "Talent 87 przy Offense 70 i Defense 62 wygląda
 * jak błąd"): Talent is the mean of five starters' TAL, so across 160 AI-drafted teams it sits at
 * 85.3 with a spread of 3.3, while Offense and Defense are mapped onto a 74.1 mean / 9.31 spread
 * (`calibrateOffenseToDefenseScale`). A Talent 87 is half a spread above average, not a great team,
 * but reads like one beside a 70. The DISPLAY of Talent is put on the same scale; the number the
 * engine blends (`talentScore`) is untouched, and so are the letters, which are graded against the
 * field. Talent 91 -> 90, 88 -> 82, 85 -> 73, 83 -> 68.
 */
const TALENT_RAW_MEAN = 85.3;
// 2026-10-29 (the user, playtest 6: Talent 73 beside peak Shaq and Kawhi; "80 no już lepiej niż
// 73"): the full Defense spread (2.8 display points per Talent point) made an average five with two
// all-time peaks read like a weak one. The display keeps the field's average at 80 and gives 1.6
// points per Talent point: 91 -> 89, 88 -> 84, 85 -> 80, 83 -> 76, 80 -> 72.
const TALENT_DISPLAY_AT_MEAN = 80;
const TALENT_DISPLAY_PER_POINT = 1.6;
export function talentOnDefenseScale(talent: number): number {
  return Math.max(0, Math.min(100, TALENT_DISPLAY_AT_MEAN + (talent - TALENT_RAW_MEAN) * TALENT_DISPLAY_PER_POINT));
}

const TAL_P = Number(envVar('TAL_P') ?? '2'); // on 2026-12-09: series 0.5866 -> 0.5885, SRS 0.883 -> 0.882, pairs 52 -> 53
const TAL_LIFT = 1;
const TAL_CAP = 100;
export function talentScore(team: Team): number {
  // 2026-11-25 (`TAL_LIFT`, 1 = the card's number; the TAL audit: players whose card is lifted over the
  // engine's TAL — named floors, holds, the All-Star floor — have teams below what Overall says, r -0.20).
  const tal = (p: PlayerSpan) => (TAL_LIFT === 1 ? effectiveTalent(p) : computeTalent(p) + TAL_LIFT * (effectiveTalent(p) - computeTalent(p)));
  const starterTals = primaryStarters(team).map((entry) => tal(entry.player) * durabilityValueFactor(entry.player));
  if (starterTals.length === 0) return 0;
  // 2026-11-25 (`TAL_P`, 1 = the plain average; Wednesday item 2: beside Curry, Iverson 80 and Durant 97
  // as the second star read 1.7 Overall apart): a power mean, so the stars weigh more than the fifth starter.
  const average = TAL_P === 1
    ? starterTals.reduce((sum, t) => sum + t, 0) / starterTals.length
    : Math.pow(starterTals.reduce((sum, t) => sum + Math.pow(Math.max(0, t), TAL_P), 0) / starterTals.length, 1 / TAL_P);
  const weakestStarter = Math.min(...starterTals);
  const floorPenalty = Math.max(0, STARTER_FLOOR_THRESHOLD - weakestStarter) * STARTER_FLOOR_PENALTY_PER_POINT;
  // 2026-11-25 (`TAL_CAP`, 100 = as before; Curry vs Stockton beside Jordan + LeBron: an all-star five's mean
  // TAL passes 100 and the cap erased a 5-point TAL difference).
  return Math.round(Math.max(0, Math.min(TAL_CAP, average - floorPenalty)));
}

/**
 * 2026-08-15, user-reported (real diagnostic: an elite top-5 core, 84-98 TAL, paired with a
 * 39-69 TAL bench that never got any real attention — "taki skład nie powinien kończyć top5").
 * Root-caused, not guessed: `talentScore` above is DELIBERATELY blind to everything past the top
 * 5 (its own docstring explains why — it's the strongest validated predictor of the real human
 * vote), and `fitScore` below only ever reads `primaryStarters`, so between them 0.65 of
 * `overall`'s weight (see `scoreTeam`) never looks at the other 4 roster spots at all. Nothing
 * else in `overall` measures bench TALENT specifically either — `rotationScore` only checks
 * whether minutes are deployed sensibly, not whether the players receiving them are any good.
 *
 * Redefined after the user spotted that the ninth player at 0 minutes lowered the score while the
 * actual reserve unit's fit was invisible. This now reads only non-starters who really play:
 * minute-weighted TAL (55%), position/role fit (25%), and active depth resilience (20%). A DNP is
 * emergency depth, not part of the current bench product, so adding one cannot lower this score.
 */
/**
 * 2026-11-19 (the user: "AI lubi obronę na ławkę bo to tanie i mocno boostuje, a totalnie pomija że
 * atak jest zły"; Bo Outlaw + DeAndre Jordan): bench minutes count toward Defense at a boosted
 * weight, but toward Offense only through an 18% share of O-TAL, so a reserve unit of non-scorers
 * read as a plus. In Overall points, `BENCH_OFF.w` each:
 *  - every reserve beyond the first who plays `minMin`+ with O-TAL under `noOff` (two non-scorers
 *    on the floor together for the second unit);
 *  - the reserves' minute-weighted O-TAL under `floor`, per 10 points short (at most `cap`).
 * `BENCH_OFF_W=0` = off.
 */
const BENCH_OFF = { w: 0, noOff: 50, minMin: 10, floor: 58, cap: 1.5 };
export function benchOffenseAdjustment(team: Team): number {
  if (BENCH_OFF.w === 0) return 0;
  const bench = benchWithMinutes(team).filter(({ minutes }) => minutes >= BENCH_OFF.minMin);
  if (bench.length === 0) return 0;
  const o = bench.map(({ player, minutes }) => ({ o: computeOffensiveTalent(player), minutes }));
  const nonScorers = o.filter((x) => x.o < BENCH_OFF.noOff).length;
  const mins = o.reduce((a, x) => a + x.minutes, 0);
  const mean = o.reduce((a, x) => a + x.o * x.minutes, 0) / mins;
  return -BENCH_OFF.w * (Math.max(0, nonScorers - 1) + Math.min(BENCH_OFF.cap, Math.max(0, BENCH_OFF.floor - mean) / 10));
}
/** 2026-11-19, the second variant (`BENCH_ROLE_W`, 0 = off): O-TAL reads every role player 43-55
 * (DeAndre Jordan 62 as a finisher), so the unit's jobs are read instead — `BENCH_ROLE_W` Overall
 * points for a second unit (reserves at 10+ minutes) with no plus shooter, again for none who
 * creates, and again for two bigs at 10+ minutes who don't space (team spacing under 30). */
const BENCH_ROLE_W = 1;
const BENCH_STAGGER = true;
export function benchRoleAdjustment(team: Team): number {
  const bench = benchWithMinutes(team).filter(({ minutes }) => minutes >= BENCH_OFF.minMin).map((x) => x.player);
  if (bench.length === 0) return 0;
  const noShooter = bench.some((p) => isPlusShooter(p)) ? 0 : 1;
  // 2026-11-22 (BENCH_STAGGER, the user: "Wade i Haliburton będą się dzielić minutami"): with 2+ creators
  // in the five, one of them plays beside the second unit, so it needs no creator of its own.
  const starterCreators = BENCH_STAGGER ? primaryStarters(team).filter((e) => isCreator(e.player)).length : 0;
  const noCreator = bench.some((p) => isCreator(p)) || starterCreators >= 2 ? 0 : 1;
  const bigs = bench.filter((p) => (p.primaryPosition === 'PF' || p.primaryPosition === 'C') && teamSpacingValue(p) < 30).length;
  return -BENCH_ROLE_W * (noShooter + noCreator + Math.max(0, bigs - 1));
}

export function benchDepthScore(team: Team): number {
  const activeBench = benchWithMinutes(team).filter(({ minutes }) => minutes > 0);
  if (activeBench.length === 0) return 0;

  const activeIds = new Set(activeBench.map(({ player }) => player.id));
  const totalBenchMinutes = activeBench.reduce((sum, entry) => sum + entry.minutes, 0);
  const talentRaw = activeBench.reduce(
    (sum, { player, minutes }) => sum + effectiveTalent(player) * durabilityValueFactor(player) * minutes,
    0,
  ) / totalBenchMinutes;
  // An active bench is minute-selected, so its weighted TAL naturally runs above the old bottom-
  // four average. An 85 average is the elite endpoint; using the old 72 ceiling made a merely
  // strong Derrick White/Ingles/Noel unit read as virtually perfect.
  const talentComponent = rescaleToFullRange(talentRaw, { worst: 35, best: 85 });

  const activeAssignments = allAssignments(team).filter(({ player, minutes }) => activeIds.has(player.id) && minutes > 0);
  const deploymentMinutes = activeAssignments.reduce((sum, entry) => sum + entry.minutes, 0);
  const deploymentFit = deploymentMinutes > 0
    ? activeAssignments.reduce(
      (sum, { player, slot, minutes }) => sum + positionFitMultiplier(player, slot) * minutes,
      0,
    ) / deploymentMinutes * 100
    : 0;

  const hasCreator = activeBench.some(({ player }) => isCreator(player));
  const hasSpacer = activeBench.some(({ player }) => isPlusShooter(player));
  const hasDefensiveRole = activeBench.some(({ player }) =>
    isStrongPerimeterDefender(player) || isStrongRimProtector(player),
  );
  const roleCoverage = [hasCreator, hasSpacer, hasDefensiveRole]
    .reduce((sum, covered) => sum + (covered ? 100 : 40), 0) / 3;
  const fitComponent = deploymentFit * 0.65 + roleCoverage * 0.35;
  const resilienceComponent = Math.min(100, (activeBench.length / 3) * 100);

  // Active quality owns most of the score. Fit asks whether those minutes are playable and
  // complementary; resilience rewards a real three-player bench without charging DNP depth.
  return Math.round(
    talentComponent * 0.55 +
    fitComponent * 0.25 +
    resilienceComponent * 0.20,
  );
}

/**
 * 2026-08-15, user's explicit ask, same underlying complaint as `benchDepthScore`'s own docstring
 * (bench should influence more than just TAL) applied to offense/defense/spacing too: these three
 * already read bench minutes proportionally (a 12-minute backup already counts 12/240 of the
 * team average), but that's still a small voice by construction — a real bench upgrade barely
 * moves the number. Backup (non-primary-starter) minutes count `BENCH_INFLUENCE_BOOST`x toward
 * these three weighted averages specifically — inflates bench's real influence without also
 * inflating a starter's (who already dominates by raw minutes share, 36 of 48 a slot, and doesn't
 * need a boost to be heard). Requires recalibrating `OFFENSE_SCORE_ANCHORS`/`DEFENSE_SCORE_
 * ANCHORS`/`SPACING_SCORE_ANCHORS` — `rescaleToFullRange`'s own docstring already instructs this
 * "whenever... the underlying formulas change" (`scripts/calibrateExtremeTeamScores.ts` re-run
 * alongside this change).
 */
const BENCH_INFLUENCE_BOOST = 1.5;
/**
 * 2026-09-25, user ("ławka powinna mieć mniejszy impact" -> "offense x1,2 defense 0,8 spacing
 * 1,2"): one boost for all three axes over-weighted a weak bench defender (Matt Bonner's 16 minutes
 * counted like 24 in Defense) while bench players mostly defend other benches. Per axis now:
 * offense and spacing keep a mild boost (a second unit still has to score and space), defense
 * counts bench minutes at 0.8 — below their real share, since backups face backups
 * (`defensiveHuntability`'s own `BENCH_COMPETITION_DISCOUNT` already charges weak-link minutes at 0.4).
 */
// Offense's bench share moved to `STAR_OTAL_BENCH_SHARE` (2026-09-30).
const BENCH_WEIGHT_DEFENSE = 0.8;
const DEF_POSFIT = Number(envVar('DEF_POSFIT') ?? '0'); // defense vs real DRtg 2020s 0.746 -> 0.796; series 0.5854 -> 0.5859, SRS 0.886 -> 0.887
const BENCH_WEIGHT_SPACING = 1.2;

/** Shared weighted-minutes reducer for `offenseScore`/`defenseScore`/`spacingScore` below —
 * same shape three times over, differing only in which per-player metric and whether
 * `positionFitMultiplier` applies (spacing deliberately excludes it — see its own docstring). */
function benchBoostedWeightedAverage(
  team: Team,
  valueFor: (player: PlayerSpan, slot: Position) => number,
  applyFitMultiplier: boolean,
  benchWeight: number = BENCH_INFLUENCE_BOOST,
  roleWeight?: (player: PlayerSpan, slot: Position) => number,
): number {
  const assignments = allAssignments(team);
  const fullMinutes = STARTER_SLOTS.length * GAME_MINUTES;
  if (assignments.length === 0 || fullMinutes === 0) return 0;
  const starterKeys = new Set(primaryStarters(team).map((s) => `${s.slot}|${s.player.id}`));
  let rawAssignedMinutes = 0;
  let weightSum = 0;
  const weighted = assignments.reduce((sum, { slot, player, minutes }) => {
    rawAssignedMinutes += minutes;
    const isBench = !starterKeys.has(`${slot}|${player.id}`);
    const effectiveMinutes = (isBench ? minutes * benchWeight : minutes) * (roleWeight ? roleWeight(player, slot) : 1);
    weightSum += effectiveMinutes;
    // 2026-12-04 (`DEF_POSFIT`, measurement; defense vs real DRtg by decade — the 2020s read 0.746, the plain D-TAL
    // average 0.787 on the same minutes): the out-of-position cost on defense, as a share (1 = as before).
    const fitMultiplier = applyFitMultiplier ? (benchWeight === BENCH_WEIGHT_DEFENSE ? 1 + DEF_POSFIT * (positionFitMultiplier(player, slot) - 1) : positionFitMultiplier(player, slot)) : 1;
    return sum + valueFor(player, slot) * fitMultiplier * effectiveMinutes;
  }, 0);
  // Normally the rotation fills every slot to exactly 48 (Σ = 240) so this divides by `fullMinutes`
  // and nothing changes. But `autoAssignRotation` deliberately leaves a slot short when a
  // genuinely threadbare roster has every player at their durability cap (see rotation.ts's
  // "leave the slot short" branch): those missing minutes would otherwise dilute the average
  // toward zero as if a 0-value player were on the floor. `Math.min` clamps the denominator to
  // what's actually assigned in that case — the score then reflects who's really playing, and the
  // roster-construction gap stays the concern of bench-depth / rotation / fit, not a silent hit
  // here. Can only ever affect a rotation that already failed to fill 240; every real 9-man
  // roster is untouched.
  // 2026-09-25: a true weighted average (÷ the weighted minutes), times `LEGACY_BENCH_SCALE` —
  // the old reducer divided the bench-boosted sum by the plain 240, so the boost inflated the whole
  // number (~x1.14 for a typical 66 bench minutes) and every anchor was fitted on that inflated
  // scale. Dividing by the weights makes a bench-weight change move only the starter/bench MIX;
  // the constant keeps the anchors' scale. The short-rotation case above is still covered: a
  // missing slot adds no weight, so it can't dilute the average.
  void fullMinutes;
  void rawAssignedMinutes;
  return weightSum > 0 ? (weighted / weightSum) * LEGACY_BENCH_SCALE : 0;
}
/** The old reducer's typical inflation (bench-boosted sum ÷ 240 at x1.5), measured on 128 seeded
 * CPU rosters — keeps OFFENSE/DEFENSE/SPACING_SCORE_ANCHORS on the scale they were fitted on. */
const LEGACY_BENCH_SCALE = 1.1375;

/** Minutes-weighted team average of O-TAL, the same shape as `talentScore` but reading off the
 * split offense component instead of the blended number.
 *
 * 2026-08-19, user's explicit ask ("spacing should be part of offense to be honest"): a team of
 * real plus-shooters (Curry/Drexler/Miller) previously couldn't move this number at all — it read
 * purely off `computeOffensiveTalent`, completely blind to floor spacing. Blended with
 * `spacingScore` below (70% O-TAL / 30% spacing) rather than reimplemented inline — `spacingScore`
 * already carries its own real, separately-validated mechanics (multi-gravity threshold, the
 * Curry-floor blend, anomaly handling) that a from-scratch merge would either duplicate or lose.
 * Both inputs are already independently rescaled to 0-100 (`OFFENSE_SCORE_ANCHORS`/
 * `SPACING_SCORE_ANCHORS`), so the blend needs no new anchor calibration of its own — a weighted
 * average of two 0-100 numbers with weights summing to 1 stays in 0-100 by construction. Spacing
 * no longer gets its own separate weight in `overall` (see `scoreTeam` below) — this is that
 * weight moving structurally inside Offense instead of just being reallocated to it.
 */
/**
 * 2026-09-04, user's explicit ask: `offenseScore` only ever saw two offensive-geometry
 * dimensions — team talent and arc spacing. It was blind to paint pressure (`rimPressureTeam`,
 * shipped earlier this session as a `fitScore`-only signal — "spacing + rim pressure powinno
 * karmić offense") and to two more real offensive qualities entirely absent from any team score:
 * **playmaking** (is there a real engine running this offense, distinct from `fitScore`'s
 * `creationStructure`, which asks whether the hierarchy is clean/uncrowded, not how good the
 * playmaking itself is) and **self-creation** ("czy drużyna potrafi wygenerować rzut po koźle" —
 * can this five get a shot when the set play breaks down, distinct from spacing/talent).
 *
 * Both new components are starter-only, best-player-weighted (60/55% weight on the single best,
 * the rest on the starter mean) — one elite engine or shot-creator matters far more than five
 * mediocre ones averaged flat, but a genuine second option still counts. `selfCreationFgByYear`
 * reads real unassisted-FG rate (1997+, made-weighted, `selfCreationLookup.ts`) with the
 * archetype proxy (`selfCreationRate`) as fallback pre-1997 or below the measured volume floor —
 * the same fallback shape every other real-data lookup in this project uses.
 */
const selfCreationFgByYear = buildSelfCreationYearMap('unassistedFg');
/** Missing career playmaking coverage defaults to a below-average 35, not 0 — most uncovered
 * players are uncatalogued role players, not proven non-playmakers. */
const PLAYMAKING_COVERAGE_DEFAULT = 35;

function teamPlaymakingQuality(starters: PlayerSpan[]): number {
  if (starters.length === 0) return 0;
  const values = starters.map((p) => playmakingScoreForPlayer(p) ?? PLAYMAKING_COVERAGE_DEFAULT);
  const best = Math.max(...values);
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.round(best * 0.6 + mean * 0.4);
}

// 2026-09-05, user-reported (D1S2 Drużyna 3, self-creation 47 too low for a Curry + Kareem core):
// two blind spots in the raw feed —
//  1. `selfCreationRate` (spacing.ts's shared archetype proxy) returns 0 for a `Post Scorer`. But
//     a post-up scorer creating on the block — Kareem's skyhook, Hakeem's Dream Shake — is the
//     purest self-creation there is. Reconstructed here as a local usage ramp (mirroring
//     spacing.ts's own 11→16 FGA ramp) so it stays OUT of that shared table, which feeds
//     `computeSpacing` → `computeTalent` → Taylor/GOAT.
//  2. `measuredSelfCreationForSpan` (real unassisted-FG rate, 1997+) reads Curry 2014-16 at ~54%
//     — correct as a fraction (much of his make diet is assisted catch-and-shoot off the Warriors'
//     motion) but it undersells his pull-up shot-creation THREAT. For a genuine primary-creator
//     archetype the archetype proxy is used as a FLOOR: measured can beat it, never fall under it.
const SC_USAGE_FLOOR = 11;
const SC_USAGE_FULL = 16;
const POST_SCORER_SELF_CREATION = 0.7;
const SELF_CREATION_PROXY_FLOOR_WEIGHT = 0.7;
const PRIMARY_CREATOR_ARCHETYPES: readonly OffensiveArchetype[] = ['Shot Creator', 'Primary Ball Handler'];

function selfCreationProxy(player: PlayerSpan): number {
  const base = selfCreationRate(player);
  if (base > 0 || player.offensiveArchetype !== 'Post Scorer') return base;
  const usage = Math.max(0, Math.min(1, (player.fga - SC_USAGE_FLOOR) / (SC_USAGE_FULL - SC_USAGE_FLOOR)));
  return POST_SCORER_SELF_CREATION * usage;
}

// 2026-11-28 (the user: Robinson 91-93 reading self-creation 0): with no measured unassisted-FG rate (pre-1997) the
// archetype proxy gave 0 to every Versatile Big, Secondary Ball Handler and Movement Shooter. `SC_SKILL_FB` = 1 reads the
// player's selfCreation skill on the measured scale instead (7.4 + 0.562 × skill: r 0.90 over 3692 measured windows), never
// under the proxy. 0 = off.
const SC_SKILL_FB = true;
function starterSelfCreation(player: PlayerSpan): number {
  const measured = measuredSelfCreationForSpan(player, selfCreationFgByYear);
  const proxy = selfCreationProxy(player);
  if (measured == null) {
    const sk = SC_SKILL_FB ? skill(player, 'selfCreation') : null;
    return sk == null ? proxy * 100 : Math.max(proxy * 100, 7.4 + 0.562 * sk);
  }
  const floor = ((selfCreatorLevel(player) ?? (PRIMARY_CREATOR_ARCHETYPES.includes(player.offensiveArchetype) ? 1 : 0)) >= 0.85) ? proxy * SELF_CREATION_PROXY_FLOOR_WEIGHT : 0;
  return Math.max(measured, floor) * 100;
}

function teamSelfCreationQuality(starters: PlayerSpan[]): number {
  if (starters.length === 0) return 0;
  const values = starters.map(starterSelfCreation);
  const best = Math.max(...values);
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.round(best * 0.55 + mean * 0.45);
}

// 2026-09-05: re-normalized (each old weight x0.9) to make room for `mismatchStructure` (0.10)
// below without silently rescaling the whole formula's range — see that field's own docstring.
// 2026-09-12, user-reported live with a real example (Tampa Eagles: spacing 30, still Offense 70
// and a top-3 PR finish): `offensiveCohesion` above already zeroes its own bonus below spacing 55
// (the `spacingReadiness` gate), so that wasn't the leak — the plain blend was. At 13.5% weight, a
// team can be near the worst legal spacing in the whole pool (`SPACING_SCORE_ANCHORS.worst`=20)
// and still only lose ~9 raw points versus a maxed-out spacer, while OTAL alone was worth exactly
// 3x that. Moved weight from OTAL into spacing (0.405->0.34, 0.135->0.20) rather than inventing a
// new penalty mechanism — same six components, same 1.0 sum, just closer to how much a genuinely
// broken floor should cost an NBA-realistic offense relative to raw scoring talent.
// 2026-09-30, engine calibration session 1 (the user: LeBron + Luka, Nash + Kobe + Malone and
// Stockton + Allen + Garnett all read an average Offense next to Giannis + Kareem): the structure
// components (spacing, rim pressure, playmaking...) swing 60-100 between rosters and decided
// Offense on their own, while the talent term moved a few points. Talent now carries the largest
// share, and it's star-weighted (see `starWeightedOffensiveTalent`).
// 2026-10-07, stage 2b step 7 (the user: "połowa drogi"): halfway toward the live game's measure
// (1120 AI-drafted teams): playmaking ~4x and mismatch structure ~2.3x the engine's, self-creation
// ~0, O-TAL and rim pressure about right. Spacing stays (the user: the game's spacing is too weak,
// step 7.5); the others rescaled to keep the sum. Was: O-TAL .46, rim .10, playmaking .10,
// self-creation .07, mismatch .09.
// 2026-10-28, attack audit (`scripts/measureOffense.ts`): against the points a 100 trips of 372 real
// five-man units and of the game's own mechanics, the mismatch-structure part earned more than its
// 0.118 and the offensive-glass term (halved below) pointed the wrong way in the mechanics. Mismatch
// x1.5, the rest scaled back to a sum of 1 so the Offense scale stays where it was.
// 2026-10-28, step 6.3 (`scripts/measureStarSpacingTeams.ts`, 962 real team-seasons 1973-74 on, ORtg
// over the league's): beyond the five's offensive talent, 10 points of team spacing are worth +0.15
// ORtg (90% +0.11…+0.21), ~0.9 O-TAL points — the game played ~1.8 and the Offense score more.
// Spacing 0.17 -> 0.04, the difference to O-TAL: Offense vs real ORtg r 0.622 -> 0.634, Overall vs
// the bench leagues' margin R² 0.57 -> 0.58 (with the game's spacing cut, contextStats.ts).
// 2026-10-28, step 6.4 (the user: "ok"): team rim pressure 0.085 -> 0, to O-TAL. On the same 962
// team-seasons it adds +0.06 ORtg per 10 points beyond the five's talent and spacing (90% −0.04…
// +0.15) — what a rim attack is worth is already in its players' own scoring. Offense vs real ORtg
// r 0.634 -> 0.640, Overall vs the bench leagues' margin R² 0.58 -> 0.59. The bar stays on screen.
// 2026-10-28, later (the user: measure from 1996-97 only): the step 6.3 cut above was read off all
// eras together, and the 1970s-80s (little spacing to tell apart) dragged it down. From 1996-97 on
// 10 points of spacing are worth +0.29 ORtg (90% +0.22…+0.35), ~1.9 O-TAL points; back to 0.17.
// Offense vs real ORtg from 2000 on r 0.650 -> 0.660. An era-aware weight is step 8's.
// 2026-11-12 (measuring, the offense judge — real ORtg against the league, 600 team-seasons: the
// Offense blend r 0.619, team O-TAL alone 0.768): `OFF_MIX` moves that share of the spacing,
// playmaking and mismatch weights onto O-TAL.
const OFF_MIX = 0.5;
const SPC_ADJ = Number(envVar('SPC_ADJ') ?? '0.5');
const SPC_MID = 50;
/**
 * 2026-11-26 (the user: a strong team with no off-the-dribble creator — "czy powinien być top2"; scripts/
 * _creator.ts, 520 real teams 1997+: best self-creation skill in the top quarter beat Overall by +0.41 SRS,
 * the bottom quarter lost 0.15 playoff series beyond SRS): `CREATOR_W` Overall points at the ends of
 * the scale — the best starter's selfCreation skill, (v - `CREATOR_MID`) / 10, clamped to ±1. 1997+
 * skills only (no skill = 0). Measurement knob, 0 = off.
 */
const CREATOR_W = 1;
const CREATOR_MID = 90;
export function creatorAdjustment(team: Team): number {
  if (!CREATOR_W) return 0;
  const v = primaryStarters(team).map((e) => skill(e.player, 'selfCreation')).filter((x): x is number => x !== null);
  if (!v.length) return 0;
  return CREATOR_W * Math.max(-1, Math.min(1, (Math.max(...v) - CREATOR_MID) / 10));
}
// 2026-11-26 (`STAR_W`, Overall points per TAL point, 0 = off; top-end plan step 2.1): the best starter's TAL
// (the card's number, past 100) over `STAR_REF`. On the forecast judge the best player's TAL predicted SRS beyond
// the five's mean (+0.070 SRS a point ≈ +0.27 Overall); the mean alone hid a star's 17 TAL points as ~1.
const STAR_W = Number(envVar('STAR_W') ?? '0.2'); // 2026-12-04 (`STAR_W`, measurement: the live game reads the top star much less than Overall)
const STAR_REF = 95;
export function starAdjustment(team: Team): number {
  const t = primaryStarters(team).map((e) => effectiveTalent(e.player) * durabilityValueFactor(e.player));
  if (!t.length) return 0;
  // 2026-12-04 (`STAR2_W`, measurement): the second-best starter's TAL past `STAR_REF` too, at its own weight.
  const sorted = [...t].sort((x, y) => y - x);
  const stars = STAR_W * (sorted[0] - STAR_REF) + (STAR2_W && sorted.length > 1 ? STAR2_W * (sorted[1] - STAR_REF) : 0) + (STAR3_W && sorted.length > 2 ? STAR3_W * (sorted[2] - STAR_REF) : 0);
  // 2026-12-04 (`ELITE_ROLE_W`, measurement; the user: "za Elite role playera"): a starter past the two best whose defense
  // (D-TAL) or shooting (spacing) is elite earns `ELITE_ROLE_W` per point of it over `ELITE_ROLE_BAR`.
  let role = 0;
  if (ELITE_ROLE_W) {
    const ranked = primaryStarters(team).map((e) => e.player).sort((x, y) => effectiveTalent(y) - effectiveTalent(x)).slice(2);
    for (const p of ranked) role += ELITE_ROLE_W * Math.max(0, Math.max(computeDefensiveTalent(p), teamSpacingValue(p)) - ELITE_ROLE_BAR);
  }
  return stars + role;
}
const STAR3_W = Number(envVar('STAR3_W') ?? '0');
/**
 * 2026-12-04 (`ARCH_*`, measurement; the user: "różne kombinacje … dodatkowe gwiazdy, zadaniowcy, specjalista od shootingu,
 * mikrofalówka z ławki, spacer — różne wartości, różne ilości"): Overall points for roster archetypes, each with a weight
 * (may be negative), a bar, and `_ONE` 1 = only the best one of the kind counts. All 0 = off.
 *  - XSTAR: starters past the two best over `STAR_REF` TAL, per point;
 *  - DEF: starters past the two best with D-TAL over the bar, per point;
 *  - SHOOT: rotation players (12+ minutes) with spacing over the bar, per point;
 *  - SPACER: PF/C rotation players with spacing over the bar, per point;
 *  - MICRO: reserves with the Microwave trait who play 10+ minutes, flat each.
 */
const ARCH = Object.fromEntries(['XSTAR', 'DEF', 'SHOOT', 'SPACER', 'MICRO', 'BRIM', 'BPOA', 'BPG', 'GLUE', 'VET'].map((k) => [k, {
  w: Number(envVar(`ARCH_${k}`) ?? '0'),
  bar: Number(envVar(`ARCH_${k}_BAR`) ?? ({ XSTAR: '95', DEF: '85', SHOOT: '85', SPACER: '70', MICRO: '0', BRIM: '70', BPOA: '70', BPG: '5', GLUE: '0', VET: '0' } as Record<string, string>)[k]),
  one: (envVar(`ARCH_${k}_ONE`) ?? '0') === '1',
}])) as Record<'XSTAR' | 'DEF' | 'SHOOT' | 'SPACER' | 'MICRO' | 'BRIM' | 'BPOA' | 'BPG' | 'GLUE' | 'VET', { w: number; bar: number; one: boolean }>;
const ARCH_ON = Object.values(ARCH).some((a) => a.w !== 0);
/** Reserves with the Microwave trait who play 10+ minutes (2026-12-04, the playoff matchup's `PO_MICRO`). */
export function microwaveReserves(team: Team): number {
  const mins = new Map<string, number>();
  for (const rows of Object.values(team.rotation?.slots ?? {})) for (const r of rows ?? []) mins.set(r.playerId, (mins.get(r.playerId) ?? 0) + r.minutes);
  const starterIds = new Set(primaryStarters(team).map((e) => e.player.id));
  return team.roster.filter((p) => !starterIds.has(p.id) && (mins.get(p.id) ?? 0) >= 10 && hasTrait(p, 'Microwave')).length;
}
/**
 * 2026-12-04 (`DEF_STACK`, measurement; the user on Klay: "mniejszą minut z Draymondem albo że za niego wchodził
 * Iguodala" — the Warriors' whole defense read better than it played): each starter past the first with D-TAL
 * `DEF_STACK_BAR`+ costs `DEF_STACK` Overall points (the elite defenders' value overlaps).
 */
const DEF_STACK = Number(envVar('DEF_STACK') ?? '0');
const DEF_STACK_BAR = Number(envVar('DEF_STACK_BAR') ?? '85');
export function defensiveStackAdjustment(team: Team): number {
  if (!DEF_STACK) return 0;
  const elite = primaryStarters(team).filter((e) => computeDefensiveTalent(e.player) >= DEF_STACK_BAR).length;
  return -DEF_STACK * Math.max(0, elite - 1);
}
export function archetypeAdjustment(team: Team): number {
  if (!ARCH_ON) return 0;
  const mins = new Map<string, number>();
  for (const rows of Object.values(team.rotation?.slots ?? {})) for (const r of rows ?? []) mins.set(r.playerId, (mins.get(r.playerId) ?? 0) + r.minutes);
  const starters = primaryStarters(team).map((e) => e.player);
  const starterIds = new Set(starters.map((p) => p.id));
  const pastTwo = [...starters].sort((x, y) => effectiveTalent(y) - effectiveTalent(x)).slice(2);
  const rotation = team.roster.filter((p) => (mins.get(p.id) ?? 0) >= 12);
  const sum = (k: keyof typeof ARCH, vals: number[]) => {
    const a = ARCH[k];
    if (!a.w) return 0;
    const over = vals.map((v) => Math.max(0, v - a.bar)).filter((v) => v > 0).sort((x, y) => y - x);
    return a.w * (a.one ? (over[0] ?? 0) : over.reduce((x, y) => x + y, 0));
  };
  let total = 0;
  total += sum('XSTAR', pastTwo.map((p) => effectiveTalent(p)));
  total += sum('DEF', pastTwo.map((p) => computeDefensiveTalent(p)));
  total += sum('SHOOT', rotation.map((p) => teamSpacingValue(p)));
  total += sum('SPACER', rotation.filter((p) => p.primaryPosition === 'PF' || p.primaryPosition === 'C').map((p) => teamSpacingValue(p)));
  if (ARCH.MICRO.w) {
    const micro = team.roster.filter((p) => !starterIds.has(p.id) && (mins.get(p.id) ?? 0) >= 10 && hasTrait(p, 'Microwave')).length;
    total += ARCH.MICRO.w * (ARCH.MICRO.one ? Math.min(1, micro) : micro);
  }
  // 2026-12-04 (the user: "rezerwowy rim protector, poa z ławki?"): reserves who play 10+ minutes — an Anchor Big
  // (rim protector) or a Point of Attack defender, per D-TAL point over the bar; a backup point guard, per assist a
  // game over the bar; and the Glue / Veteran traits anywhere in the rotation, flat each.
  const reserves = team.roster.filter((p) => !starterIds.has(p.id) && (mins.get(p.id) ?? 0) >= 10);
  total += sum('BRIM', reserves.filter((p) => p.defensiveRole === 'Anchor Big').map((p) => computeDefensiveTalent(p)));
  total += sum('BPOA', reserves.filter((p) => p.defensiveRole === 'Point of Attack').map((p) => computeDefensiveTalent(p)));
  total += sum('BPG', reserves.filter((p) => p.primaryPosition === 'PG').map((p) => p.box.apg));
  for (const [k, trait] of [['GLUE', 'Glue'], ['VET', 'Veteran']] as const) {
    if (!ARCH[k].w) continue;
    const n = rotation.filter((p) => hasTrait(p, trait)).length;
    total += ARCH[k].w * (ARCH[k].one ? Math.min(1, n) : n);
  }
  return total;
}
const ELITE_ROLE_W = Number(envVar('ELITE_ROLE_W') ?? '0');
const ELITE_ROLE_BAR = Number(envVar('ELITE_ROLE_BAR') ?? '85');
const STAR2_W = Number(envVar('STAR2_W') ?? '0.1'); // 2026-12-04: with STAR_W 0.27 -> 0.2: series 0.5823 -> 0.5848, SRS 0.879 -> 0.884, prior 0.689 -> 0.692, pairs 56/56
/** 2026-12-04 (`STAR_FIT`, measurement; the user: with stacked rosters fit should decide): the star term scales with
 * the fit half — 1 + `STAR_FIT` per 10 points of it over `OVR_MULT_REF`, between 0 and 2. */
const STAR_FIT = Number(envVar('STAR_FIT') ?? '0');
const OFFENSE_OTAL_BLEND_WEIGHT = 0.493 + OFF_MIX * (0.17 + 0.17 + 0.167);
const OFFENSE_SPACING_BLEND_WEIGHT = 0.17 * (1 - OFF_MIX);
const OFFENSE_PLAYMAKING_BLEND_WEIGHT = 0.17 * (1 - OFF_MIX);
// 2026-10-08, the second half: the live game still gives self-creation nothing on top of O-TAL
// (0.001 a point on 960 teams), so its share moves to O-TAL. Was .032 (O-TAL .40).
/** 2026-09-05, user's explicit follow-up to `huntingPotential` (matchup.ts): playmaking and
 * self-creation already price individual SKILL into `offenseScore` on their own terms above.
 * "podpięte pod offense" turned out to mean something genuinely different, not a restatement of
 * those two numbers — "czy skład ma realną STRUKTURĘ do wymuszania switchy (odpowiednie
 * archetypy, spacing wymuszający przełączenia) niezależnie od czystego playmakingu/scoringu."
 * `fit.ts`'s `mismatchStructureScore` (via `fitScore(team).inputs.mismatchStructure`) reads the
 * roster's actual pick-and-roll structure — a real initiator paired with a screener whose own
 * gravity forces a decision, surrounded by real spacing — independent of either player's own
 * skill rating. Reads `fitScore` here (already computed elsewhere in `scoreTeam`, but not
 * threaded through this function) rather than recomputing the underlying shadow-role-profile
 * machinery a second time. */
const OFFENSE_MISMATCH_STRUCTURE_BLEND_WEIGHT = 0.167 * (1 - OFF_MIX);

/** The 6 raw 0-100 dimensions `offenseScore` blends, exposed together so the UI can show
 * playmaking/self-creation individually — 2026-09-05, user's explicit ask ("playmaking i shot
 * creation widoczne do podglądu w ocenie zespołu"). Both were real inputs to `offenseScore`
 * already (same day, earlier session — see that function's own docstring) but had no visible
 * home of their own; a team could read a middling Offense number with no way to tell whether that
 * came from a weak engine, weak self-creation, or just poor spacing. */
export interface OffenseScoreComponents {
  otal: number;
  /** The team Spacing score, unchanged. */
  spacing: number;
  /** Extra spacing credit an elite creator or scorer who can shoot earns the offense (0-15),
   * blended with `spacing` but not displayed as a spacing number of its own. */
  engineSpacingCover: number;
  /** Part of the spacing shortfall a paint-and-glass offense makes up (rim pressure, rebounding,
   * size) — blended with `spacing`, not displayed as a spacing number. */
  interiorSpacingCover: number;
  rimPressure: number;
  playmaking: number;
  selfCreation: number;
  mismatchStructure: number;
}
export interface OffenseScoreBreakdown extends OffenseScoreComponents {
  score: number;
  /** The blended offense before it is mapped onto the Defense score's scale (calibration export). */
  raw: number;
}

// 2026-09-16, user-reported live with a real example (Nash + Erving-peak + Garnett-peak + Ewing —
// "ta drużyna ofensywnie nie wiele się różni od core Phoenix Suns... a mimo to dostaje karę" — a
// scouting-report-backed argument, via Ben Taylor's own Nash writeup, that a genuine elite
// playmaking engine shouldn't pay full price for teammates who can't shoot). Investigated with a
// direct diagnostic before touching anything: `fitScore`'s own `spacingCompatibility` ALREADY
// applies exactly this discount (`hasGravityStarter`/`hasElitePrimaryCreator`, 2026-09-12, from a
// near-identical earlier ask) and reads a healthy 77 for this roster — that mechanism works. The
// gap is that `spacingScore` below (this function's own `spacing` field, 20% of `offenseScore`'s
// blend) is a plain weighted average with no equivalent — the same real insight was never ported
// over when spacing was blended into offense (2026-08-19). `hasElitePlaymakingEngine` mirrors
// `fitScore`'s own two gates exactly (same thresholds, imported rather than duplicated) so both
// numbers agree on WHO counts as a self-sufficient engine; `OFFENSE_SPACING_ELITE_ENGINE_BONUS` is
// deliberately more modest than fit.ts's own swing (that one can move a single `geometryScore`
// ladder step by up to 60 raw points before its 0.45 sub-weight; this is a flat, capped credit on
// the simple average, not a ladder-based mechanic) — a real, felt credit without fully erasing the
// cost of a genuinely bad-shooting frontcourt. `fitScore(team)` is computed once and reused for
// `mismatchStructure` below too, instead of the pre-existing redundant second call.
// `SPC_ENGINE_BONUS` (measurement, 2026-11-27): the elite engine's spacing cover, 0 = off.

/**
 * 2026-09-30, engine calibration session 5 (the user: "czasem spacing u niektórych drużyn ssie i nie
 * widać żeby odbijało się w czymś innym co mogłoby być mocniejsze" — Kidd / Edwards / Pippen / Nenê
 * / David Robinson: Spacing 44, Offense 60, beside rim pressure 100, rebounding 90, size 82): a five
 * built to live in the paint and on the glass trades spacing for something real. Up to
 * `INTERIOR_COVER_SHARE` of the spacing shortfall is made up, scaled by how strong that interior
 * game is (rim pressure half, rebounding and functional size a quarter each), from nothing at
 * `INTERIOR_STRENGTH_START` to full at `INTERIOR_STRENGTH_FULL`.
 */
const INTERIOR_COVER_SHARE = 0.35;
const INTERIOR_STRENGTH_START = 60;
const INTERIOR_STRENGTH_FULL = 95;
const PAINT_SCORER_OTAL = 70;
const PAINT_SCORER_MAX_SPACING = 30;
/** Two frontcourt starters who carry a real scoring load but don't shoot from outside. */
function paintScorerOverlap(starterAssignments: ReturnType<typeof primaryStarters>): boolean {
  return (
    starterAssignments.filter(
      ({ player, slot }) =>
        (slot === 'PF' || slot === 'C') && teamSpacingValue(player) < PAINT_SCORER_MAX_SPACING && computeOffensiveTalent(player) >= PAINT_SCORER_OTAL,
    ).length >= 2
  );
}
export function interiorStrength(rimPressure: number, rebounding: number, size: number): number {
  const interior = rimPressure * 0.5 + rebounding * 0.25 + size * 0.25;
  return Math.max(0, Math.min(1, (interior - INTERIOR_STRENGTH_START) / (INTERIOR_STRENGTH_FULL - INTERIOR_STRENGTH_START)));
}

/**
 * 2026-09-30, engine calibration session 1: team offensive talent, weighted toward its best
 * scorers. A minutes-weighted average treats a LeBron and a Walton alike, so two all-time
 * engines next to two ordinary starters averaged out to the same number as five good players —
 * but an offense runs through its best two or three. The starters' O-TAL (after position fit),
 * best first, weighs 30/24/18/15/13%; the bench adds its minutes-weighted average at
 * `STAR_OTAL_BENCH_SHARE`.
 */
/** 2026-11-18 (measuring, the supporting cast: real offense beats both engine and game when the rest of
 * the top eight is strong): `OFF_STAR_FLAT` blends these weights toward an even 20% each (0 = as is). */
const STAR_OTAL_WEIGHTS = [0.3, 0.24, 0.18, 0.15, 0.13];
const STAR_OTAL_BENCH_SHARE = 0.18;

/**
 * 2026-11-19 (the user's review: Jordan's team at Offense 59, Kobe + Tatum + Love at 93 — "za dużo
 * nasrane"): a five shares one ball. Each starter's O-TAL splits into an on-ball part (his usage
 * demand, `dataUsageDemand`, as a share of 0.6 — Curry 2015-17 reads 1) and an off-ball part. Ranked
 * by demand, the first player's on-ball part counts in full, the next ones' less and less
 * (`OFF_BALL` = how much: 0 off, 1 = the second at 0.7, third 0.4, the rest 0.2); the off-ball part
 * (shooting, cutting) always counts. `OFF_TOP` adds that much to the best player's weight in the
 * star-weighted blend (30% today), so the star lifts the team more.
 */
const OFF_BALL = 0.35; // 2026-11-26: 0.2 -> 0.35 with OFF_BALL_SRC=share (offense vs ORtg 0.7934 -> 0.7943, judges held, AI picks 30/30)
const OFF_BALL_SHOOT = 0.5;
const BALL_RANK_KEEP = [1, 0.7, 0.4, 0.2, 0.2];
const OFF_BALL_SRC = 'share';
const OFF_BALL_SHARE_FULL = 0.27;
function ballBudgetValues(entries: { player: PlayerSpan; value: number }[]): number[] {
  if (!OFF_BALL) return entries.map((e) => e.value);
  // `OFF_BALL_SHOOT`: a catch-and-shoot scorer's usage is partly off the ball (Dirk, Klay) — that share of
  // his on-ball part goes away at a spot-up skill of 90 (none at 50), as in the second-handler cost.
  const shoot = (p: PlayerSpan) => Math.max(0, Math.min(1, ((skill(p, 'spotUp') ?? 50) - 50) / 40));
  // 2026-11-26 (the user's calibration brief: two primary ball handlers cost nothing, only FGA did): with
  // `OFF_BALL_SRC=share` the on-ball part is the time of possession (`ballShare`, USG% + AST%, tracking fit
  // R² 0.83; Magic / Stockton ~0.26-0.29, Jordan 0.15) over `OFF_BALL_SHARE_FULL`, not the usage demand.
  const onBall = (p: PlayerSpan) => (OFF_BALL_SRC === 'share' ? ballShare(p) / OFF_BALL_SHARE_FULL : (dataUsageDemand(p) ?? 0.3) / 0.6);
  const share = (p: PlayerSpan) => Math.min(1, onBall(p)) * (1 - OFF_BALL_SHOOT * shoot(p));
  // 2026-11-19 (the user, Jordan + Nash at Offense 77): the ball goes to the best scorers first, so the
  // budget ranks by O-TAL (`OFF_BALL_ORDER=value`), not by usage — by usage Nash (0.38) ranked fourth
  // behind Walton and Pierce and lost a quarter of his 96.
  const order = [...entries].sort((a, b) => share(b.player) - share(a.player));
  return order.map((e, rank) => {
    const on = share(e.player);
    const keep = 1 - OFF_BALL * (1 - BALL_RANK_KEEP[Math.min(rank, BALL_RANK_KEEP.length - 1)]);
    return e.value * (1 - on + on * keep);
  });
}
function starWeightedOffensiveTalent(team: Team): number {
  const starters = primaryStarters(team);
  if (starters.length === 0) return 0;
  const values = ballBudgetValues(starters.map(({ player, slot }) => ({ player, value: teamOffensiveTalent(player) * positionFitMultiplier(player, slot) })))
    .sort((a, b) => b - a);
  const weights = STAR_OTAL_WEIGHTS.slice(0, values.length);
  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  const starterValue = values.reduce((sum, v, i) => sum + v * weights[i], 0) / weightSum;
  const starterKeys = new Set(starters.map((s) => `${s.slot}|${s.player.id}`));
  const bench = allAssignments(team).filter((a) => a.minutes > 0 && !starterKeys.has(`${a.slot}|${a.player.id}`));
  const benchMinutes = bench.reduce((sum, a) => sum + a.minutes, 0);
  if (benchMinutes <= 0) return starterValue;
  const benchValue =
    bench.reduce((sum, a) => sum + computeOffensiveTalent(a.player) * positionFitMultiplier(a.player, a.slot) * a.minutes, 0) / benchMinutes;
  return starterValue * (1 - STAR_OTAL_BENCH_SHARE) + benchValue * STAR_OTAL_BENCH_SHARE;
}

function offenseScoreComponents(team: Team): OffenseScoreComponents {
  const starterAssignments = primaryStarters(team);
  const starters = starterAssignments.map((entry) => entry.player);
  const fit = fitScore(team);
  // 2026-09-17, user-reported live (real Magic Johnson/Klay Thompson/Paul Pierce/Shawn Kemp/
  // Dwight Howard construction: `spacingScore` already read 86 off Klay+Pierce clearing
  // `WALKING_GRAVITY_FLOOR` as starters, then this bonus added +15 more on the SAME signal,
  // capping the display at 100 despite 2 of 5 starters being flat non-shooters): the
  // `spacingBreakdown(...).points >= WALKING_GRAVITY_FLOOR` half of this gate was the literal same
  // check `spacingScore`'s own single/multi-gravity-threat branches already use to floor/boost
  // `rawSpacing` for that exact player — real double counting, not two independent signals. The
  // OTAL-based half is not: raw scoring talent isn't specifically a 3PT-shooting signal, so a
  // Nash-caliber engine who ISN'T necessarily a plus shooter still earns this credit on its own
  // terms, matching the mechanic's original Nash/Erving/Garnett/Ewing motivation. Kept OTAL-only.
  // 2026-09-30, engine calibration session 1 (the user, on Giannis + Kareem: "Giannis nie rzuca a
  // zawsze wokół siebie miał elitarny spacing"): the credit exists for an engine who makes spacing
  // matter less — Nash, a shooter-passer. A paint-bound engine who can't shoot himself needs MORE
  // spacing around him, not less, so an engine only counts if he isn't a hard non-spacer himself.
  const spacingEngines = starters.filter((player) => teamSpacingValue(player) >= HARD_NON_SPACER_VALUE);
  const hasEliteScoringEngine = spacingEngines.some((player) => computeOffensiveTalent(player) >= ELITE_SCORING_GRAVITY_OTAL);
  const leadEngine = [...starters].sort((a, b) => computeOffensiveTalent(b) - computeOffensiveTalent(a))[0];
  const hasElitePrimaryCreator =
    fit.inputs.primaryCreationSignal >= ELITE_PRIMARY_CREATOR_THRESHOLD &&
    (!leadEngine || teamSpacingValue(leadEngine) >= HARD_NON_SPACER_VALUE);
  const hasElitePlaymakingEngine = hasEliteScoringEngine || hasElitePrimaryCreator;
  // 2026-10-01: the offense blend reads the unrounded spacing — a one-minute rotation change could
  // tip the rounded score a whole point (Tulsa 67 -> 68, +0.38 raw offense) across .5.
  const rawSpacing = spacingScoreExact(team);
  // 2026-09-18, user-reported live ("90 nadal za dużo w mojej opinii" — 90 is still too much,
  // after the fix below had already brought a real Magic Johnson/Klay Thompson/Paul Pierce/Shawn
  // Kemp/Dwight Howard construction from 100 to 90): the elite-engine bonus itself was still
  // uncapped by `spacingNonSpacerCeiling` — it could lift the DISPLAYED number past the same 75/65
  // ceiling `spacingScore` now enforces on the raw value, on the theory that a genuine elite
  // playmaking engine is a real, independent value source worth exceeding it for. The user's own
  // call: no — two non-shooting starters cap the team's spacing story regardless of how good the
  // engine running it is. Reusing the same ceiling here closes that gap; the bonus can still lift a
  // team TOWARD the ceiling, just never past it.
  const spacingCeiling = spacingNonSpacerCeiling(starterAssignments, restSpacesForCenter(starterAssignments));
  const engineSpacingCover = hasElitePlaymakingEngine ? Math.max(0, Math.min(spacingCeiling, 100, rawSpacing) - rawSpacing) : 0;
  const rimPressure = rimPressureTeam(starters);
  return {
    otal: rescaleToFullRange(starWeightedOffensiveTalent(team), OFFENSE_SCORE_ANCHORS),
    // 2026-09-30, session 4 (the user: several spacing numbers in one summary are confusing): the
    // offense's spacing is the team Spacing score as is; the engine's cover for weak spacing is its
    // own ingredient, blended with it but never shown as a second spacing number.
    spacing: rawSpacing,
    engineSpacingCover,
    // Two paint scorers who can't shoot (Giannis + Kareem) crowd the same space the interior game
    // needs, so they earn no cover — the user's session-1 verdict on exactly that five.
    interiorSpacingCover: paintScorerOverlap(starterAssignments)
      ? 0
      : Math.max(0, 100 - rawSpacing - engineSpacingCover) * INTERIOR_COVER_SHARE * interiorStrength(rimPressure, fit.components.reboundingBalance, fit.components.sizeCoverage),
    rimPressure,
    playmaking: teamPlaymakingQuality(starters),
    selfCreation: teamSelfCreationQuality(starters),
    mismatchStructure: fit.inputs.mismatchStructure,
  };
}

/**
 * 2026-09-09, user-reported for the 3rd time ("dużo łatwiej zrobić 100 def niż 100 off") and this
 * time with a top-5 human-vs-AI roster comparison as evidence: `defenseScore` gets an additive
 * `defensiveCohesion` bonus (a "you built a complete elite unit → ceiling" term) that routinely
 * pins elite defensive shells to 100, while `offenseScore` was a flat weighted average with no
 * equivalent, so even Curry + Barkley + Wilt + 93-spacing capped at ~81.
 *
 * The 5 previously-reverted attempts at an `offensiveCohesion` bonus all keyed it on offensive
 * STRUCTURE (playmaking chains, spacing geometry) and regressed the human-vote correlation —
 * humans reward STARS on offense, not structure (`analyzeD1HumanVote.ts`: `talentScore` and
 * `offenseScore` both correlate with the vote, structural offense signals do not). This one is
 * keyed on exactly that: a genuine two-elite-scorer starting core (2nd-best starter O-TAL) that
 * is ALSO real playoff offense (a spacing gate, the mirror of `defensiveCohesion`'s huntability-
 * resistance gate). An elite scoring pair with no spacing (Giannis + Ginóbili + weak shooting)
 * gets almost nothing — the same way an elite rim pair with a hunted perimeter does on defense.
 *
 * Same magnitude family as `defensiveCohesion`'s own (post-2026-09-09-cut) caps, so the two axes
 * can reach comparable ceilings for comparably-complete units. Additive on the blended `.score`,
 * clamped 0-100 — the 6 component fields stay raw for the UI breakdown, exactly like
 * `defenseScore`'s linear part vs its final adjusted value.
 */
const MAX_ELITE_SCORING_CORE_BONUS = 9;
const MAX_SECONDARY_SCORING_BONUS = 6;
const SECOND_SCORER_OTAL_START = 82;
const SECOND_SCORER_OTAL_FULL = 92;
const THIRD_SCORER_OTAL_START = 78;
const THIRD_SCORER_OTAL_FULL = 88;
const OFFENSE_COHESION_SPACING_START = 55;
const OFFENSE_COHESION_SPACING_FULL = 85;

export interface OffensiveCohesionResult {
  /** 0-1: a complete two-elite-scorer core that is also real spacing. */
  eliteScoringCore: number;
  secondScorerOtal: number;
  spacingReadiness: number;
  offenseScoreBonus: number;
}

export function offensiveCohesion(team: Team): OffensiveCohesionResult {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const starterOtals = primaryStarters(team)
    .map((entry) => computeOffensiveTalent(entry.player))
    .sort((a, b) => b - a);
  const second = starterOtals[1] ?? 0;
  const third = starterOtals[2] ?? 0;
  const teamSpacing = spacingScore(team);

  const coreReadiness = clamp01(
    (second - SECOND_SCORER_OTAL_START) / (SECOND_SCORER_OTAL_FULL - SECOND_SCORER_OTAL_START),
  );
  const thirdReadiness = clamp01(
    (third - THIRD_SCORER_OTAL_START) / (THIRD_SCORER_OTAL_FULL - THIRD_SCORER_OTAL_START),
  );
  const spacingReadiness = clamp01(
    (teamSpacing - OFFENSE_COHESION_SPACING_START) /
      (OFFENSE_COHESION_SPACING_FULL - OFFENSE_COHESION_SPACING_START),
  );

  // Complete elite core: two genuine elite scorers AND real spacing (the playoff gate).
  const eliteScoringCore = coreReadiness * spacingReadiness;
  const eliteCoreBonus = eliteScoringCore * MAX_ELITE_SCORING_CORE_BONUS;
  // Partial: a real 2nd + 3rd scorer with at least some spacing — bounded credit, mirrors
  // `defensiveCohesion`'s three-layer-core term.
  const secondaryBonus =
    coreReadiness * (0.5 + thirdReadiness * 0.5) * spacingReadiness * MAX_SECONDARY_SCORING_BONUS;

  return {
    eliteScoringCore,
    secondScorerOtal: second,
    spacingReadiness,
    offenseScoreBonus: Math.max(eliteCoreBonus, secondaryBonus),
  };
}

/**
 * 2026-09-25, user-reported ("5 różnicy między Jokiciem a Gobertem nie ma sensu, możliwe że
 * najlepszy w historii gracz w ataku vs słaby ofensywie center"): every offense component is a
 * minutes-weighted team average, so one starter is at most ~15% of each — swapping the best
 * offensive player ever (O-TAL 100) for a weak-offense center (Gobert, 63) moved the whole
 * offense by ~5 points. `offensiveCohesion` only rewards a PAIR of elite scorers, so a single
 * all-time engine had no star term at all. This is that term: an additive lift keyed on the best
 * starter's own O-TAL, scaled by his starter-minutes share (a bench-minutes star leverages less),
 * applied before the weak-starter cap so a star can't carry a lineup with a real offensive hole
 * past it. Spans -2 (no starter at O-TAL 85+) to +6 (a full-minutes O-TAL 100 engine) rather than
 * 0 to +8: a third of AI teams start an O-TAL 100 player, so a pure bonus shifted the whole league
 * (mean 77.0 -> 80.3 over 192 seeded teams); the offset keeps the same 8-point star-vs-no-star
 * spread with less drift (mean 78.9, teams above 90: 3 -> 14 of 192). Same Billups/White/E. Jones/
 * Pippen shell: Jokic 77 -> 83, Gobert stays 72 (engine floor).
 */
/** 2026-11-18, off (the user: "Tak", after the measurement): the term over-read star-plus-thin-cast
 * offenses against real ORtg (top-usage star with a weak rest: real 1.0 worse than the engine said).
 * Offense vs real ORtg 0.7946 → 0.8042, Overall vs real SRS 0.8712 → 0.8710, game vs engine 0.68 →
 * 0.67; Jokic vs Gobert in the same shell still 15 Offense apart (24 with it; 5 when it was added —
 * the star-weighted O-TAL since carries most of it). AI rosters' Overall spread 2.61 → 2.49: to be
 * widened by AI variety, not by this term. `OFF_SUPERSTAR=1` = the old term. */
const OFF_SUPERSTAR = 0;
const MAX_SUPERSTAR_ENGINE_BONUS = 6;
const NO_SUPERSTAR_ENGINE_MALUS = 2;
const SUPERSTAR_ENGINE_OTAL_START = 85;
const SUPERSTAR_ENGINE_OTAL_FULL = 100;

export function superstarEngineBonus(team: Team): number {
  let best = 0;
  for (const { player, minutes } of primaryStarters(team)) {
    if (minutes <= 0) continue;
    const readiness = Math.max(
      0,
      Math.min(
        1,
        (computeOffensiveTalent(player) - SUPERSTAR_ENGINE_OTAL_START) /
          (SUPERSTAR_ENGINE_OTAL_FULL - SUPERSTAR_ENGINE_OTAL_START),
      ),
    );
    best = Math.max(best, readiness * Math.min(1, minutes / STARTER_MINUTES));
  }
  return (best * (MAX_SUPERSTAR_ENGINE_BONUS + NO_SUPERSTAR_ENGINE_MALUS) - NO_SUPERSTAR_ENGINE_MALUS) * OFF_SUPERSTAR;
}

/**
 * 2026-09-16, user's direct follow-up on `OFFENSE_SPACING_ELITE_ENGINE_BONUS` above ("chodzi mi
 * żeby można było zbudować wokół Nasha kompletnie defensywny zespół który i tak będzie mocny w
 * ataku" — a team built around a real elite offensive engine should be able to field an
 * all-defense supporting cast and still read as a genuine offense): mirrors `spacing.ts`'s
 * `SHOOTING_ANOMALY_TEAM_SPACING_FLOOR` (Curry's own minutes floor spacing at 85 regardless of his
 * teammates), but for the WHOLE `offenseScore` blend instead of just spacing — the spacing-only
 * bonus above still leaves a genuinely elite engine's team reading weak overall when literally
 * every teammate is defense-only.
 *
 * Verified against the motivating extreme case (Nash 2005-07 + four genuine defense-only starters
 * — Bruce Bowen, Tony Allen, Ben Wallace, Rudy Gobert): raw offenseScore reads 55 even WITH the
 * spacing bonus already applied (spacing itself only reaches 36). Floored at
 * `ELITE_OFFENSIVE_ENGINE_FLOOR`, scaled by the engine's actual starter-minutes share exactly like
 * Curry's spacing floor (a bench-minutes engine gets proportionally less credit, not the full
 * floor) — can only ever raise the number, and does nothing at 0 minutes.
 *
 * Deliberately gated on the SAME individually-attributable half of `hasGravityStarter` only (a
 * specific starter clearing `WALKING_GRAVITY_FLOOR` spacing or `ELITE_SCORING_GRAVITY_OTAL`
 * themselves) — NOT the team-aggregate `hasElitePrimaryCreator` signal, which has no single
 * attributable player and would otherwise misattribute the floor to whichever starter happens to
 * be first in, say, a Kobe+Shaq+Webber+Porter+Horry lineup (verified this doesn't fire there:
 * Porter himself clears neither threshold, so that team's raw 80 is untouched). A genuinely
 * stacked team (Nash + real shooters, raw 84; Curry + all-defense, raw 68 from Curry's own
 * existing mechanics) is likewise untouched or only lifted the remaining gap to the floor.
 */

/**
 * 2026-09-25 engine audit: the spacing half of the engine gate used to be the shooting tier alone
 * ("Walking gravity"), so role shooters with no engine to speak of (Hedo Turkoglu O-TAL 69,
 * Khris Middleton 75, Ryan Anderson 57) floored their team at 72 while Kevin Garnett (O-TAL 82,
 * no jumper) got nothing — swapping KG for Ryan Anderson raised team offense 52 -> 64. A shooter
 * now also needs a genuine star O-TAL to count as an engine (Curry 98, Nash 97, Dirk 90 still do).
 */

/**
 * 2026-09-23, user ("defensywni centrzy zbyt op - zbyt mało zaniżają ofensywę... brak elitarnego
 * playmakera obok defensywnego centra = spadek w ataku"): the "cheap because it isn't an
 * offense" low-usage defensive anchor `lowUsageBigMalus` (aiDrafter.ts) already targets for
 * draft-value reasons — reused directly rather than a second copy of the same three-condition
 * profile. `fga`/`niski o-tal` alone isn't enough by the user's own follow-up: a low-usage,
 * low-O-TAL big is only genuinely "needs a real passer to be fed" if he's ALSO a real defensive
 * anchor (high D-TAL) — a merely replaceable backup big isn't a case this floor should ever have
 * cared about either way.
 */

/**
 * Real passing quality bar for the engine itself, only checked once a starting defensive center
 * (above) needs someone to actually feed him. `playmakingScoreForPlayer`'s own real distribution
 * (fit.ts's docstring on `starterOnBallDemand`): 84 -> elite-adjacent, 90+ -> genuine elite. Set
 * well below that so the mechanism's own validated motivating case — Nash 2005-07 anchoring an
 * all-defense five including Ben Wallace AND Rudy Gobert — still clears it comfortably; this
 * only excludes an engine with real scoring/shooting but no real point-of-attack passing (a pure
 * shooter or isolation scorer), which is exactly the gap the user is pointing at.
 */


/**
 * 2026-09-23, user-reported ("słaby center w ofensywie - cap na offense z lekkim gradientem",
 * then "tę zasadę można przenieść na inne pozycje"): a starting player with real offensive
 * limitations (O-TAL below `LOW_OFFENSE_BIG_OTAL_CEILING`) at ANY of the five slots shouldn't let
 * the blended offense score climb unchecked — but a hard flat cap felt too static, so this is a
 * gradient instead: the user's own worked example (raw ~90 -> 83, ~87 -> 82, ~85 -> 81) fits a
 * line, `raw*0.4 + 47`, floored at 80 below its own crossover (~82.5) so a modest raw score still
 * reads a flat 80, not something dragged under it. `Math.min(raw, ...)` means this only ever
 * pulls DOWN — a team whose raw blend is already below 80 is untouched, since there's nothing to
 * cap. Originally scoped to `primaryPosition === 'C'` only (matching the defensive-engine-floor
 * check above's own scope); widened to all five starter slots at the user's explicit follow-up —
 * the 75-point bar reads as "not a real all-time offensive threat," which is exactly as fair a
 * question for a starting PG/wing as it is for a center, not something specific to size.
 */
// 2026-09-30, engine calibration session 1: the gradient cap below turned into a ceiling almost
// every roster hit — any starter under the bar (a defensive centre, a 3-and-D guard) pulled the
// blend to ~80-84 whatever the stars around him, so Nash + Kobe + Malone next to Ben Wallace and
// LeBron + Luka next to Walton read as average offenses (the user: "LeBron + Luka = 74 =
// Nash–Kobe–Malone ≈ Giannis–Kareem"). Now a penalty sized by how far each such starter falls
// under the bar and how much he plays, so a weak link still costs points but the talent around
// him keeps separating teams. Ben Wallace (O-TAL 46, 36 min at C) costs ~4.
const WEAK_OFFENSIVE_STARTER_PENALTY_PER_POINT = 0.15;
const WEAK_OFFENSIVE_STARTER_MAX_PENALTY = 8;
function weakOffensiveStarterPenalty(team: Team): number {
  const total = primaryStarters(team).reduce((sum, { player, minutes }) => {
    if (minutes <= 0) return sum;
    const bar = player.primaryPosition === 'C' ? LOW_OFFENSE_BIG_OTAL_CEILING : WEAK_OFFENSIVE_NON_CENTER_OTAL_CEILING;
    const offensiveGap = bar - computeOffensiveTalent(player);
    let gap: number;
    if (effectiveTalent(player) < STARTER_STANDARD_TAL) {
      // 2026-10-01, the user's starter standard (starterStandard.ts): below TAL 65 only a role
      // starter who both spaces and defends belongs in the five; anyone else is a hole, priced by
      // how far he sits under the standard or the offensive bar, whichever is further.
      if (isJustifiedRoleStarter(player)) return sum;
      gap = Math.max(offensiveGap, STARTER_STANDARD_TAL - effectiveTalent(player));
    } else {
      // 2026-09-30, session 5: a 3&D starter (shoots and defends) is in the five for exactly that;
      // his low O-TAL is the role, not a weak link (Fit credits him instead).
      if (player.primaryPosition !== 'C' && player.primaryPosition !== 'PF' && teamSpacingValue(player) >= 70 && computeDefensiveTalent(player) >= 75) return sum;
      gap = offensiveGap;
    }
    return gap > 0 ? sum + gap * WEAK_OFFENSIVE_STARTER_PENALTY_PER_POINT * Math.min(1, minutes / STARTER_MINUTES) : sum;
  }, 0);
  return Math.min(WEAK_OFFENSIVE_STARTER_MAX_PENALTY, total);
}

/**
 * 2026-09-24 correction to the widening above: a single 75 bar for every slot was universal, not
 * "weak" — measured on 96 seeded AI-drafted teams, 99% had at least one starter under O-TAL 75
 * (mean 1.9), so the cap moved 44% of all teams and crushed the top end (uncapped max 95 -> 89,
 * teams above 90: 6 -> 0; the ten best offenses all landed on 83-85). Centers keep the 75 bar the
 * original request (Gobert, O-TAL 62) was built on; every other slot now needs a genuinely weak
 * O-TAL (< 55: McMillan 40, Ward 43, Bowen 39). Same sample: 22/96 teams touched, mean 79.2 vs
 * 80.4 uncapped, max 92, two teams still above 90.
 */
const WEAK_OFFENSIVE_NON_CENTER_OTAL_CEILING = 55;


/** Single source of truth for the weighted blend — `offenseScore` (the number every other
 * consumer reads) and `offenseScoreBreakdown` (the UI's per-dimension view) both build on this so
 * the two can never drift apart. */
/** Share of the offensive-glass points the Offense score keeps (attack audit: negative in the game's mechanics, ~0 in real fives). */
const OFFENSIVE_GLASS_SHARE = 0.5;
/** 2026-11-13 (Nash's ceiling: beside Kobe, Dirk and Shaq, Nash, Lillard and Jrue all read Offense 91
 * — the raw blend sat at its 100 cap): the raw offense blend's top before the scale, 110. Game judge
 * 0.8043 → 0.8052, real SRS unchanged (130 reads the same). */
const OFFENSE_RAW_TOP = 110;
/**
 * 2026-11-13, the Offense add-ons taken off one at a time against real teams (`scripts/_offAudit.ts`,
 * 600 team-seasons): the elite-engine floor (72 raw for any five with a star scorer) was the one that
 * hurt — it lifted every weak real team with one star onto the same number. Off: team Offense vs real
 * ORtg 0.657 → 0.730, Overall vs real SRS 0.8577 → 0.8589, game 0.8050 → 0.8059; drafted rosters sit
 * far above 72 and do not move (Nash beside four defenders reads the same). `ENGINE_FLOOR=1` brings it
 * back. Cohesion, the superstar bonus and the weak-starter penalty stay (dropping cohesion: game 0.7922).
 */
const OFF_FLOOR_W = 0.15;
const OFF_PAIR_W = 0.15;
/** 2026-11-18, measuring the supporting cast: the scorers' cohesion bonus and the weak-starter penalty (1 = as is). */
const OFF_WEAK = Number(envVar('OFF_WEAK') ?? '1');
/**
 * 2026-11-20 (the user: "5 solidnych all-around graczy… Motion albo Princeton offense"; docs/motion-offense.md):
 * a five with no heliocentric star where everyone can score, shoot and pass, and a big who passes from
 * the elbow, runs a read-and-react offense the star-weighted O-TAL does not see. Five conditions, each
 * worth `MOTION.w / 5` raw points; none without the first (`OFF_MOTION_W`, 0 = off).
 */
/**
 * 2026-12-03 (`OFFBALL_K`, measurement; the user: "gra traktuje Curry'ego jak iso gracza"): a player who moves without the
 * ball (offBall skill past 50) holds it less than his usage says — his ball demand drops `OFFBALL_K` × (offBall − 50) / 50
 * (Curry 2016-18 0.55 → 0.39, Bird 0.64 → 0.42; Kobe, Harden unchanged). Read by motion offense and the shared ball.
 */
const OFFBALL_K = Number(envVar('OFFBALL_K') ?? '1');
function offBallDiscounted(p: PlayerSpan, use: number): number {
  if (!OFFBALL_K) return use;
  const ob0 = skill(p, 'offBall');
  if (ob0 === null) return use;
  // An elite shooter who already moves off the ball (offBall 70+) bends the defense without it as far as his shooting
  // reaches (the user: Curry's off-ball game "powinna 100"; the skill reads 80, a primary handler's share).
  const ob = ob0 >= 70 ? Math.max(ob0, teamSpacingValue(p)) : ob0;
  return use * (1 - OFFBALL_K * Math.max(0, Math.min(1, (ob - 50) / 50)));
}
const MOT_SOFT = Number(envVar('MOT_SOFT') ?? '0');
const MOT_BALL = Number(envVar('MOT_BALL') ?? '16');
const MOT_SMOOTH = (envVar('MOT_SMOOTH') ?? '1') === '1';
const MOT_SMOOTH_FROM = Number(envVar('MOT_SMOOTH_FROM') ?? '0.4');
const MOT_SMOOTH_TO = Number(envVar('MOT_SMOOTH_TO') ?? '0.6');
const MOTION = { min: 4, w: 4, heliUse: 0.5, minO: 60, spacing: 55, pm: 70, bigPm: 75 };
export function motionOffense(five: PlayerSpan[]): { points: number; met: number } {
  if (MOTION.w === 0 || five.length < 5) return { points: 0, met: 0 };
  // 2026-12-02 (`MOT_BALL`, on; the user: "jak rzucał sporo i miał sporo asyst to znaczy że grał z piłką"):
  // the ball also counts when he runs the offense for others — assists per 36 over `MOT_BALL` (16 = 8 a game reads 0.5).
  const use = (p: PlayerSpan) => { const u = offBallDiscounted(p, dataUsageDemand(p) ?? 0.3); if (!MOT_BALL) return u; const mpg = estimatedMinutesPerGame(p) ?? 34; return Math.max(u, (p.box.apg * 36) / Math.max(10, mpg) / MOT_BALL); };
  const pm = (p: PlayerSpan) => playmakingScoreForPlayer(p) ?? 0;
  // 2026-12-02 (`MOT_SOFT`, measurement): a second heliocentric scorer keeps this share of the points instead of none.
  const heli = five.filter((p) => use(p) >= MOTION.heliUse).length;
  // 2026-12-02 (`MOT_SMOOTH`, on: series 0.5631 → 0.5630, others unchanged, with `MOT_BALL=16`; the user: "płynne bez mocnego przecięcia"): no cliff — the second-heaviest
  // ball user's load fades the points from full at `MOT_SMOOTH_FROM` to none at `MOT_SMOOTH_TO`.
  const second = [...five].map(use).sort((a, b) => b - a)[1];
  const smooth = MOT_SMOOTH ? Math.max(0, Math.min(1, (MOT_SMOOTH_TO - second) / (MOT_SMOOTH_TO - MOT_SMOOTH_FROM))) : 1;
  if (!MOT_SMOOTH && heli > (MOT_SOFT > 0 ? 2 : 1)) return { points: 0, met: 0 };
  const big = (p: PlayerSpan) => p.primaryPosition === 'PF' || p.primaryPosition === 'C';
  // v2 (real system fives — Kings 2002, Spurs 2014 — failed "every starter O-TAL 60+"): the five passes
  // as a team, three shoot, a big passes from the elbow, and nobody is a dead spot.
  const met = 1
    + (five.reduce((a, p) => a + pm(p), 0) / 5 >= MOTION.pm - 5 ? 1 : 0)
    + (five.filter((p) => teamSpacingValue(p) >= MOTION.spacing).length >= 3 ? 1 : 0)
    + (five.some((p) => big(p) && pm(p) >= MOTION.bigPm) ? 1 : 0)
    + (five.every((p) => computeOffensiveTalent(p) >= 50 || teamSpacingValue(p) >= 30 || pm(p) >= 60) ? 1 : 0);
  // Only a five that meets most of it plays this way (`OFF_MOTION_MIN` of the five).
  return { points: (met >= MOTION.min ? (MOTION.w * (met - MOTION.min + 1)) / (6 - MOTION.min) : 0) * (MOT_SMOOTH ? smooth : heli > 1 ? MOT_SOFT : 1), met };
}

/**
 * 2026-11-20 (docs/motion-offense.md, style 2 — Shaq 2000, Hakeem 1994, Duncan 2003): a paint anchor
 * (a big with rim pressure 85+, O-TAL 80+, real usage) who draws the double team, and around him
 * shooters to kick it out to, the other big out of his way. Up to `INSIDE.w` raw points, only with the
 * anchor and at least `INSIDE.min` of the other conditions (`OFF_INSIDE_W`, 0 = off).
 */
const INSIDE = { w: Number(envVar('OFF_INSIDE_W') ?? '0'), min: 2, shooters: 3 };
export function insideOutOffense(five: PlayerSpan[]): { points: number; met: number } {
  if (INSIDE.w === 0 || five.length < 5) return { points: 0, met: 0 };
  const use = (p: PlayerSpan) => dataUsageDemand(p) ?? 0.3;
  const big = (p: PlayerSpan) => p.primaryPosition === 'PF' || p.primaryPosition === 'C';
  const anchor = five.find((p) => big(p) && rimPressureForFit(p) >= 85 && computeOffensiveTalent(p) >= 80 && use(p) >= 0.4);
  if (!anchor) return { points: 0, met: 0 };
  const rest = five.filter((p) => p !== anchor);
  const met =
    (rest.filter((p) => teamSpacingValue(p) >= 55).length >= INSIDE.shooters ? 1 : 0) +
    (rest.filter(big).every((p) => teamSpacingValue(p) >= 40) ? 1 : 0) +
    (rest.filter((p) => use(p) >= 0.5).length <= 1 ? 1 : 0);
  return { points: met >= INSIDE.min ? (INSIDE.w * (met - INSIDE.min + 1)) / (4 - INSIDE.min) : 0, met };
}

/**
 * 2026-11-20 (docs/motion-offense.md, style 3 — Harden 2018, Luka, LeBron 2018): one engine (usage
 * `HELIO.use`+, handling 90+) and four who space the floor for him. Up to `HELIO.w` raw points as the
 * shooters around him reach `HELIO.shooters` (`OFF_HELIO_W`, 0 = off).
 */
const HELIO = { w: 3, use: 0.6, shooters: 4, spacing: 55 };
const HELIO_NEG = 4;
/**
 * 2026-11-25 (`OFF_TWO_POST`, 0 = off; the user: Kidd + Barkley + Embiid — two bigs who want the ball on the
 * block): two frontcourt starters who live on the ball (usage `TWO_POST_USE`+, shooting or not) cost raw offense points.
 */
const TWO_POST = 4;
const TWO_POST_USE = 0.5;
// 2026-11-27 (Durant 2012-14 listed PF, spacing 99): a frontcourt shooter (spacing `OFF_TWO_POST_SPC`+) is not on the block. 0 = off.
const TWO_POST_SPC = 85;
// 2026-11-28 (the user: Hakeem 92-94 -4 next to LeBron 2012-14 listed PF): a frontcourt handler (handling
// `OFF_TWO_POST_HANDLE`+, as in the stair rule) runs it from the perimeter, not the block. 0 = off.
const TWO_POST_HANDLE = 85;
function twoPostOffense(five: PlayerSpan[]): number {
  if (!TWO_POST) return 0;
  // Real cases (scripts/_twopost.ts): Spurs 1990 Cummings + Robinson -2.1, Pelicans 2018 Davis + Cousins -1.0 ORtg
  // under the engine's read — two in 600 teams, because coaches don't build it; the user: "nie bez powodu tak się nie gra".
  const n = new Set(five.filter((p) => (p.primaryPosition === 'PF' || p.primaryPosition === 'C') && (dataUsageDemand(p) ?? 0.3) >= TWO_POST_USE && !(TWO_POST_SPC && computeSpacing(p) >= TWO_POST_SPC) && !(TWO_POST_HANDLE && (skill(p, 'handling') ?? 0) >= TWO_POST_HANDLE)).map((p) => p.id)).size;
  return n >= 2 ? -TWO_POST : 0;
}
const HELIO_SELF = (envVar('HELIO_SELF') ?? '1') === '1';
export function helioOffense(five: PlayerSpan[]): { points: number; met: number } {
  if (HELIO.w === 0 || five.length < 5) return { points: 0, met: 0 };
  const use = (p: PlayerSpan) => dataUsageDemand(p) ?? 0.3;
  const engines = five.filter((p) => use(p) >= HELIO.use && (skill(p, 'handling') ?? 0) >= 90);
  if (engines.length !== 1) return { points: 0, met: 0 };
  const shooters = five.filter((p) => p !== engines[0] && teamSpacingValue(p) >= HELIO.spacing).length;
  const share = Math.max(0, shooters - (HELIO.shooters - 2)) / 2;
  // 2026-11-25 (`OFF_HELIO_NEG`, 0 = off; the user: LeBron + Marion + Russell + Alvin Robertson): the other side —
  // a heliocentric engine with at most one shooter around him (real ORtg 0.55 under the engine's read, 73 teams).
  // 2026-12-03 (`HELIO_SELF`; the user: Curry beside Klay, Bridges, Draymond and Gobert read no better than Stockton): an
  // engine who is himself an elite shooter spaces the floor for his own drives — the cost fades with his own spacing.
  const selfSpace = HELIO_SELF ? Math.max(0, Math.min(1, (teamSpacingValue(engines[0]) - 50) / 40)) : 0;
  if (HELIO_NEG && shooters <= 1) return { points: (-HELIO_NEG * (2 - shooters) / 2) * (1 - selfSpace), met: shooters };
  return { points: HELIO.w * Math.min(1, share), met: shooters };
}

/**
 * 2026-11-20 (docs/motion-offense.md, style 4 — Stockton–Malone, Nash–Amar'e, CP3–Chandler): a lead
 * guard who runs it (handling 90+, playmaking 88+) and a big who finishes the roll (roll 70+) or pops
 * (spacing 55+), with `PNR.shooters`+ shooters among the other three. `PNR.w` raw points (`OFF_PNR_W`,
 * 0 = off). The pairing read (`mismatchStructure`) already scores the pair; this is the full action.
 */
const PNR = { w: 0, shooters: 2 };
export function pnrOffense(five: PlayerSpan[]): { points: number; met: number } {
  if (PNR.w === 0 || five.length < 5) return { points: 0, met: 0 };
  const pm = (p: PlayerSpan) => playmakingScoreForPlayer(p) ?? 0;
  const lead = five.find((p) => (skill(p, 'handling') ?? 0) >= 90 && pm(p) >= 88 && (p.primaryPosition === 'PG' || p.primaryPosition === 'SG'));
  if (!lead) return { points: 0, met: 0 };
  const big = five.find((p) => (p.primaryPosition === 'PF' || p.primaryPosition === 'C') && ((skill(p, 'roll') ?? 0) >= 70 || teamSpacingValue(p) >= 55));
  if (!big) return { points: 0, met: 1 };
  const shooters = five.filter((p) => p !== lead && p !== big && teamSpacingValue(p) >= 55).length;
  return { points: shooters >= PNR.shooters ? PNR.w : 0, met: 2 + (shooters >= PNR.shooters ? 1 : 0) };
}

/**
 * 2026-11-20 (docs/motion-offense.md, style 5 — Lakers 1985-87): an elite passer (playmaking 92+) and
 * three who finish at the rim (rim pressure 75+). `OFF_SHOW_W` raw points, 0 = off.
 */
const SHOW = { w: 0, finishers: 3 };
export function showtimeOffense(five: PlayerSpan[]): { points: number; met: number } {
  if (SHOW.w === 0 || five.length < 5) return { points: 0, met: 0 };
  const passer = five.find((p) => (playmakingScoreForPlayer(p) ?? 0) >= 92);
  if (!passer) return { points: 0, met: 0 };
  const fin = five.filter((p) => p !== passer && rimPressureForFit(p) >= 75).length;
  return { points: fin >= SHOW.finishers ? SHOW.w : 0, met: fin };
}
/**
 * 2026-11-20 (style 8 — isolation scorers): two or more who create their own shot (self-creation 85+)
 * with the floor spaced (3+ shooters among the five). `OFF_ISO_W` raw points, 0 = off.
 */
const ISO = { w: 0 };
export function isoOffense(five: PlayerSpan[]): { points: number; met: number } {
  if (ISO.w === 0 || five.length < 5) return { points: 0, met: 0 };
  const creators = five.filter((p) => (skill(p, 'selfCreation') ?? 0) >= 85).length;
  const shooters = five.filter((p) => teamSpacingValue(p) >= 55).length;
  return { points: creators >= 2 && shooters >= 3 ? ISO.w : 0, met: creators };
}

// 2026-11-26 (the user: "Curry powinien mieć atak bliski 100… wypłaszczenie które pozwala przekroczyć 100"):
// the team offense reads O-TAL past the 100 display cap — above `OFF_SOFTCAP_AT` the uncapped value
// counts at `OFF_SOFTCAP` per point (Curry 112 -> 105 at 0.5; Stockton 95 unchanged). 0 = off.
const OFF_SOFTCAP = Number(envVar('OFF_SOFTCAP') ?? '0.5');
const OFF_SOFTCAP_AT = Number(envVar('OFF_SOFTCAP_AT') ?? '95');
// 2026-12-17 (`OTAL_TEAM_BASE`, the user: the bigs are overvalued — Duncan's O read 103, over Curry and Kobe): a named lift of
// the card's TAL moves O-TAL and D-TAL by the same points, so a defender's lift (Duncan +15) lands on his offense too. The team
// offense reads the engine's own O-TAL (before the lift, uncapped) instead. 0 = off.
const OTAL_TEAM_BASE = envVar('OTAL_TEAM_BASE') === '1';
export function teamOffensiveTalent(p: PlayerSpan): number {
  if (OTAL_TEAM_BASE) { const u = computeUncappedOffensiveTalentBase(p); return OFF_SOFTCAP <= 0 || u < OFF_SOFTCAP_AT ? Math.min(100, u) : OFF_SOFTCAP_AT + (u - OFF_SOFTCAP_AT) * OFF_SOFTCAP; }
  const c = computeOffensiveTalent(p);
  if (OFF_SOFTCAP <= 0 || c < OFF_SOFTCAP_AT) return c;
  return OFF_SOFTCAP_AT + (computeUncappedOffensiveTalent(p) - OFF_SOFTCAP_AT) * OFF_SOFTCAP;
}
const PM_LIFT = Number(envVar('PM_LIFT') ?? '4'); // on 2026-12-09 (linear from PM_FROM 60): series 0.5861 -> 0.5860, SRS/prior/fives/pairs unchanged
const PM_FROM = Number(envVar('PM_FROM') ?? '60'); // the user: Luka (88) should count too
function pmLiftK(team: Team): number {
  const ks = primaryStarters(team).map((a) => Math.max(0, Math.min(1, ((playmakingScoreForPlayer(a.player) ?? 0) - PM_FROM) / (100 - PM_FROM)))).filter((k) => k > 0).sort((a, b) => b - a);
  return (ks[0] ?? 0) + 0.5 * (ks[1] ?? 0);
}
export function offenseScoreBreakdown(team: Team): OffenseScoreBreakdown {
  const components = offenseScoreComponents(team);
  const rawBlend =
    components.otal * OFFENSE_OTAL_BLEND_WEIGHT +
    (components.spacing + components.engineSpacingCover + components.interiorSpacingCover) * OFFENSE_SPACING_BLEND_WEIGHT +
    components.playmaking * OFFENSE_PLAYMAKING_BLEND_WEIGHT +
    components.mismatchStructure * OFFENSE_MISMATCH_STRUCTURE_BLEND_WEIGHT;
  const blended = Math.max(0, Math.min(OFFENSE_RAW_TOP, rawBlend));
  const cappedBlended = Math.max(0, blended - weakOffensiveStarterPenalty(team) * OFF_WEAK);
  // 2026-12-09 (`PM_LIFT`, measurement; the user: "elitarni playmakerzy powinni podnosić indywidualny atak", Nash too low):
  // like `RIM_LIFT` on defense — a starter with playmaking 90+ (in full at 100; the best in full, the second at half)
  // lifts the other four starters' O-TAL by up to `PM_LIFT` points, read through the O-TAL share of the blend.
  const raw0 = cappedBlended + (PM_LIFT ? OFFENSE_OTAL_BLEND_WEIGHT * PM_LIFT * pmLiftK(team) * 0.8 : 0);
  // 2026-11-19 (the user: "gracz z takim atakiem jak Jordan powinien dawać jakąś podłogę"): a soft floor
  // under the best starter — the blend moves `OFF_FLOOR_W` of the way up to 0.9 × his O-TAL when it sits
  // below that (Jordan's five read 71 raw against his 100). 0 = off.
  const starO = Math.max(0, ...primaryStarters(team).map((e) => teamOffensiveTalent(e.player)));
  const raw1 = raw0 + OFF_FLOOR_W * Math.max(0, 0.9 * starO - raw0);
  // 2026-11-19 (the user: LeBron 2012-14 + McGrady 2001-03 at Offense 63 is too low): two elite scorers
  // (both 88+ O-TAL) lift the floor further — `OFF_PAIR_W` of the way to 0.9 × their mean. Real teams
  // rarely have such a pair, so the NBA judges barely see it.
  const topO = primaryStarters(team).map((e) => teamOffensiveTalent(e.player)).sort((a, b) => b - a);
  const pairO = topO[1] >= 88 ? (topO[0] + topO[1]) / 2 : 0;
  const fivePlayers = primaryStarters(team).map((e) => e.player);
  const raw = raw1 + OFF_PAIR_W * Math.max(0, 0.9 * pairO - raw1) + motionOffense(fivePlayers).points + insideOutOffense(fivePlayers).points + helioOffense(fivePlayers).points + pnrOffense(fivePlayers).points + showtimeOffense(fivePlayers).points + isoOffense(fivePlayers).points + twoPostOffense(fivePlayers);
  // 2026-10-07: offensive rebounding, on the final scale (see teamGlass.ts).
  const score = Math.round(Math.max(0, capTop(calibrateOffenseToDefenseScale(raw) + teamGlass(team).offensePoints * OFFENSIVE_GLASS_SHARE + realResidualPoints(allAssignments(team), 'offense'))));
  return { ...components, score, raw };
}

/**
 * 2026-09-26, the user ("przydałoby się równiejsze"): on 192 seeded AI rosters Offense averaged
 * 86.2 (sd 6.5, 10 teams pinned at 100) against Defense 74.1 (sd 9.3) — spacing and rim pressure,
 * two of the blend's inputs, read 100 for roughly half of all drafted fives, so Offense sat high and
 * barely separated teams while Defense carried most of the ranking. The final Offense number is
 * mapped linearly onto the Defense score's own mean and spread, so a given distance from an
 * average roster means the same on both sides. The components (and their bars) are unchanged.
 */
// 2026-09-30, engine calibration session 1: re-measured after the star-weighted offense and the
// D-TAL floors (64 seeded AI leagues' teams, `scripts/calibrationReport.ts 101,202,303,404`): raw
// offense 85.0 / 8.6, Defense 76.3 / 8.3.
// 2026-09-30, session 2: both sides now map onto one fixed scale — the Defense score's pre-session
// level (mean 74.1, sd 9.31) — instead of Offense chasing wherever Defense drifted. The D-TAL floors
// for recognized / rim-protecting / box-elite defenders lifted the raw Defense field to 77.4 / 8.2
// (45.8% of teams over 80, `testDefenseDistribution`'s 45% guard), so Defense is mapped too.
// Raw fields measured with `scripts/calibrationReport.ts 101,202,303,404` (64 teams).
// 2026-09-30, session 4: the team rim-pressure anchor (45 -> 55) and the continuous pick-and-roll
// structure moved the raw field down 0.8 on the same seeds (85.6 -> 84.8); the mean follows so the
// Offense level stays where the session-2 scale put it.
// Same session, later: the continuous centre cover and the capped gravity lift moved the Spacing
// field down (70.1 -> 66.3) and the raw offense field with it (85.2 -> 84.1).
// Session 5: the interior spacing cover, the 3&D weak-starter exemption and spacing-aware starters
// lifted the raw field 84.2 -> 85.2 on the same seeds.
// Then the AI's lower cap reserve (stronger fifth starters) lifted it again, 85.2 -> 86.4.
// 2026-10-07, stage 2b step 7: the new blend weights lift the raw field 0.6 on 60 AI drafts.
// 2026-11-19: the ball budget (`OFF_BALL`) moves the raw field down 4.84 at 0.5 on 160 AI-drafted teams
// (`scripts/_offmean.ts`); the mean follows so an average five keeps its Offense and only the shape moves.
// 2026-11-19: on with the three offense changes (no cohesion bonus, ball budget 0.5, star floor 0.15) the
// raw field of 160 AI-drafted teams moved 83.72 → 77.47; the mean follows (85 − 6.25).
const OFFENSE_RAW_MEAN = 78.75;
// `OFF_RAW_MEAN` / `OFF_RAW_SD` (measurement): re-centre and re-spread the raw field after a change to the blend.
const OFFENSE_RAW_SD = 8.5;
const DEFENSE_RAW_MEAN = 77.4;
const DEFENSE_RAW_SD = 8.2;
const DEFENSE_MEAN = 74.1;
const DEFENSE_SD = 9.31;
export function calibrateOffenseToDefenseScale(raw: number): number {
  return Math.max(0, Math.min(100, DEFENSE_MEAN + (raw - OFFENSE_RAW_MEAN) * (DEFENSE_SD / OFFENSE_RAW_SD)));
}

export function offenseScore(team: Team): number {
  return offenseScoreBreakdown(team).score;
}

/** The team's minutes-weighted D-TAL on the Defense score's own 0-100 scale, before the
 * huntability penalty, cohesion bonus and knee — the defense mirror of the O-TAL bar. */
/** 2026-11-18, defense by on-court role — the engine side of `liveGame.ts`'s `roleWeightedDefAnchor`
 * (same knobs, so the game and the engine weigh a defender alike): the team's main rim protector
 * (best `defenderProfile` rim among its starters) weighs `SIM_ROLE_RIM`, everyone else by the slot he
 * plays (`SIM_ROLE_PG`, `SIM_ROLE_PF`). A weighted mean, so the scale stays put. On since 2026-11-18 at 1.6 / 0.6 (the user: better draft feel, direction right). */
const ROLE_W = { rim: 1.6, PG: 0.6, PF: 1 };
const ROLE_ON = ROLE_W.rim !== 1 || ROLE_W.PG !== 1 || ROLE_W.PF !== 1;
export function teamDefensiveTalentScore(team: Team): number {
  let roleWeight: ((p: PlayerSpan, slot: Position) => number) | undefined;
  if (ROLE_ON) {
    const starters = primaryStarters(team);
    const anchor = starters.reduce<PlayerSpan | null>((best, s) => (!best || defenderProfile(s.player).rim > defenderProfile(best).rim ? s.player : best), null);
    roleWeight = (p, slot) => (anchor && p.id === anchor.id ? ROLE_W.rim : slot === 'PG' ? ROLE_W.PG : slot === 'PF' ? ROLE_W.PF : 1);
  }
  // 2026-12-09 (`DEF_FLOOR`, measurement; the user: "jak obrona jest mocna to podłoga słabego obrońcy jest podniesiona"):
  // a defender below his fellow starters' mean D-TAL is lifted toward it by `DEF_FLOOR` of the gap, in full once that
  // mean reaches `DEF_FLOOR_FULL` (from nothing at `DEF_FLOOR_FROM`) — a strong unit hides its weak man.
  let dtalOf: (p: PlayerSpan) => number = computeDefensiveTalent;
  if (DEF_FLOOR) {
    const starters = primaryStarters(team).map((a) => a.player);
    const lifted = new Map<string, number>();
    for (const p of team.roster) {
      const d = computeDefensiveTalent(p);
      const others = starters.filter((q) => q.id !== p.id);
      if (others.length === 0) continue;
      const mean = others.reduce((a, q) => a + computeDefensiveTalent(q), 0) / others.length;
      const ramp = Math.max(0, Math.min(1, (mean - DEF_FLOOR_FROM) / (DEF_FLOOR_FULL - DEF_FLOOR_FROM)));
      if (mean > d) lifted.set(p.id, d + DEF_FLOOR * ramp * (mean - d));
    }
    dtalOf = (p) => lifted.get(p.id) ?? computeDefensiveTalent(p);
  }
  // 2026-12-09 (`RIM_LIFT`, measurement; the user: "gdyby Elite Rim Protector podnosił też innych obrońców"): an anchor
  // big at D-TAL 88+ (in full at 100) lets the others gamble and funnel — every other player's D-TAL rises by up to
  // `RIM_LIFT` points.
  // The user: "Gobert + KG razem powinni działać" — every big starter at 88+ counts, the strongest in full and the
  // second at half; a big is lifted only by the others.
  if (RIM_LIFT) {
    const bigs = primaryStarters(team)
      .filter((a) => a.slot === 'PF' || a.slot === 'C')
      .map((a) => ({ p: a.player, k: Math.max(0, Math.min(1, (computeDefensiveTalent(a.player) - RIM_FROM) / (100 - RIM_FROM))) }))
      .filter((b) => b.k > 0)
      .sort((a, b) => b.k - a.k);
    if (bigs.length) {
      const base = dtalOf;
      const liftFor = (id: string) => { const o = bigs.filter((b) => b.p.id !== id); return o.length ? o[0].k + 0.5 * (o[1]?.k ?? 0) : 0; };
      dtalOf = (p) => base(p) + RIM_LIFT * liftFor(p.id);
    }
  }
  return rescaleToFullRange(
    benchBoostedWeightedAverage(team, dtalOf, true, BENCH_WEIGHT_DEFENSE, roleWeight),
    DEFENSE_SCORE_ANCHORS,
  );
}
const DEF_FLOOR = Number(envVar('DEF_FLOOR') ?? '0');
// 2026-12-09 (the user: "powinno iść liniowo, a nie zero-jedynkowo"): where the big lift starts; linear to 100.
const RIM_FROM = Number(envVar('RIM_FROM') ?? '88');
const RIM_HUNT = Number(envVar('RIM_HUNT') ?? '0.5'); // on 2026-12-09 (the user: "kierunek dobry"): series 0.5857 -> 0.5859, prior 0.697 -> 0.696, pairs 53 -> 51
/** Elite big starters at D-TAL 88+ (in full at 100): the strongest in full, the second at half (`RIM_LIFT`, `RIM_HUNT`). */
function rimLiftK(team: Team): number {
  const ks = primaryStarters(team).filter((a) => a.slot === 'PF' || a.slot === 'C').map((a) => Math.max(0, Math.min(1, (computeDefensiveTalent(a.player) - RIM_FROM) / (100 - RIM_FROM)))).filter((k) => k > 0).sort((a, b) => b - a);
  return (ks[0] ?? 0) + 0.5 * (ks[1] ?? 0);
}
const RIM_LIFT = Number(envVar('RIM_LIFT') ?? '4'); // on 2026-12-09: series 0.5855 -> 0.5857, SRS 0.887 -> 0.886, prior 0.698 -> 0.697, fives 17/17, pairs 53
const DEF_FLOOR_FROM = Number(envVar('DEF_FLOOR_FROM') ?? '70');
const DEF_FLOOR_FULL = Number(envVar('DEF_FLOOR_FULL') ?? '88');

/** 2026-11-12 (measuring, the defense judge — real DRtg against the league): which parts of the team
 * Defense run. `DEF_OFF=hunt,cohesion,glass,knee` turns parts off for a measurement. */
const DEF_OFF = new Set((envVar('DEF_OFF') ?? '').split(',').filter(Boolean));
const DEF_PARTS = { hunt: !DEF_OFF.has('hunt'), cohesion: !DEF_OFF.has('cohesion'), glass: !DEF_OFF.has('glass'), knee: !DEF_OFF.has('knee') };
/** 2026-11-13, measurement (the user's call pending): the structure bonus's share of Defense. Real SRS /
 * game / real team DRtg at 1: 0.8577 / 0.8050 / 0.775; 0.5: 0.8582 / 0.8063 / 0.778; 0: 0.8587 / 0.8090 / 0.780. */
// 2026-11-14, the user ("to co poprawia wprowadzamy"): off.
/**
 * 2026-11-20 (docs/defense-styles.md; the user: "kilka styli które łapią się w def cohesion"): a five
 * built for one defensive scheme gets `DEF_STYLE.w` raw points for each it fits (the best one counts):
 *  - drop: a rim protector at D-TAL 85+ and two perimeter defenders at 70+;
 *  - switch: four starters at D-TAL 70+ and nobody under 60;
 *  - pressure: three starters with defensive activity 70+;
 *  - paint: two bigs at D-TAL 75+.
 * `DEF_STYLE_W` (0 = off); `DEF_STYLE_ONLY` = one style's name to measure it alone.
 */
const DEF_STYLE = { w: 0, only: '' };
export function defenseStyleBonus(five: PlayerSpan[]): number {
  if (DEF_STYLE.w === 0 || five.length < 5) return 0;
  const d = (p: PlayerSpan) => computeDefensiveTalent(p);
  const big = (p: PlayerSpan) => p.primaryPosition === 'PF' || p.primaryPosition === 'C';
  const styles: Record<string, boolean> = {
    drop: five.some((p) => big(p) && isRimProtector(p) && d(p) >= 85) && five.filter((p) => !big(p) && d(p) >= 70).length >= 2,
    switch: five.filter((p) => d(p) >= 70).length >= 4 && five.every((p) => d(p) >= 60),
    pressure: five.filter((p) => (skill(p, 'activity') ?? 0) >= 70).length >= 3,
    paint: five.filter((p) => big(p) && d(p) >= 75).length >= 2,
  };
  const fits = Object.entries(styles).filter(([k, v]) => v && (!DEF_STYLE.only || k === DEF_STYLE.only));
  return fits.length > 0 ? DEF_STYLE.w : 0;
}

export function defenseScore(team: Team): number {
  const linearScore = teamDefensiveTalentScore(team);
  // Linear minute-weighting lets an elite anchor conceal several attackable defenders. In a
  // series those minutes are hunted repeatedly, so the shared nonlinear penalty stacks every
  // weak stint instead of stopping after the first bad player. At the opposite extreme, a full
  // POA + wing + rim structure earns bounded credit that an average of individual D-TAL values
  // cannot express. A complete no-weak-link shell gets the ceiling treatment; a partial shell
  // can receive only a smaller structural bonus while every weak player's actual minutes remain
  // charged by huntability.
  const adjusted =
    linearScore -
    (DEF_PARTS.hunt ? defensiveHuntability(team).penalty : 0) +
    defenseStyleBonus(primaryStarters(team).map((a) => a.player));
  const kneed = Math.max(0, Math.min(100, DEF_PARTS.knee ? applyDefenseKnee(adjusted) : adjusted));
  // 2026-10-07: defensive rebounding and fouls, on the final scale past the knee (see teamGlass.ts).
  return Math.round(Math.max(0, capTop(DEFENSE_MEAN + (kneed - DEFENSE_RAW_MEAN) * (DEFENSE_SD / DEFENSE_RAW_SD) + (DEF_PARTS.glass ? teamGlass(team).defensePoints : 0) + realResidualPoints(allAssignments(team), 'defense'))));
}

/**
 * 2026-09-24, user-reported after several passes ("nadal zbyt duża przewaga nad atakiem" — top
 * teams' Defense still outruns Offense): diminishing returns above `DEFENSE_SCORE_KNEE`, each
 * point past it counting `DEFENSE_SCORE_KNEE_SLOPE`. Same shape as the offense gradient the user
 * designed (raw 85 -> 81, 90 -> 83). Measured on 128 seeded AI-drafted teams (top-3 per draft):
 * mean Defense-minus-Offense gap +2.6 -> +0.3, teams with a gap >= 10 9/24 -> 4/24, top-1 gap
 * +5.4 -> +2.5, Defense >90 in 4/128 teams -> 0, while the mean Defense of ALL teams moves only
 * 69.9 -> 69.4 (a top-only lever). Rejected: rescaling `DEFENSE_SCORE_ANCHORS.best` (108 lowers
 * every team ~4 points, mean 65.8) and halving the cohesion bonus (gap only +0.7, and it touches
 * structural credit tuned over several sessions).
 */
const DEFENSE_SCORE_KNEE = 80;
const DEFENSE_SCORE_KNEE_SLOPE = 0.5;
function applyDefenseKnee(score: number): number {
  return score > DEFENSE_SCORE_KNEE ? DEFENSE_SCORE_KNEE + (score - DEFENSE_SCORE_KNEE) * DEFENSE_SCORE_KNEE_SLOPE : score;
}

/**
 * Minutes-weighted team spacing, 0-100 — "how well-spaced is this team's floor across a game."
 * Informational like `offenseScore`/`defenseScore`; spacing's effect on `overall` still runs
 * through `fitScore`'s plus-shooter checks, not through this number.
 *
 * Deliberately NOT multiplied by `positionFitMultiplier`, unlike the other three team averages.
 * That factor models a player being less effective out of position, and a jump shot isn't: a
 * shooter slotted at SF instead of SG spaces the floor exactly as well.
 *
 * The shooting-anomaly floor (`SHOOTING_ANOMALY_TEAM_SPACING_FLOOR`, currently Curry only) is
 * applied over **his share of a normal starter's workload**, not a flat override and not
 * measured against the full 48-minute game — `STARTER_MINUTES` (36) is what a real starter
 * actually plays in this engine, so a starter given his normal allocation gets the floor at full
 * strength immediately, not at 75% of it. (Originally measured against 48 and correctly caught
 * that nobody in this rotation model ever plays a full game — the user's own correction:
 * "85 Curry spacing should be in effect at 36 minutes (real starter minutes).") It can only ever
 * raise the number, and at 0 minutes it does nothing at all.
 *
 * **A second real gravity threat solves the problem outright.** The user's own rule (2026-07-30,
 * after a real Curry+Reggie Miller(+Pippen) roster still read only ~80): "Curry + one walking
 * gravity should be 100 spacing, let alone Curry + 2 walking gravity players." The single-player
 * floor above can't reach that on its own — it only guarantees CURRY's minutes clear 85, still
 * blended against whatever the rest of the roster actually is for his time off the floor, which
 * a couple of non-shooting bigs can hold well under 100 even with Miller himself starting.
 * `MULTI_GRAVITY_TEAM_SPACING` is a flat override, not another share-weighted blend, once a
 * shooting-anomaly player AND at least one other real (minutes > 0) span clearing
 * `WALKING_GRAVITY_FLOOR` both share the roster — two genuine floor-warpers is not a partial
 * fix, it's the spacing question being closed, regardless of who else is out there.
 */
const MULTI_GRAVITY_TEAM_SPACING_CAP = 97;
/** 2026-09-30, engine calibration session 4 (the user, on Hardaway + Mitchell + Leonard +
 * Wembanyama + Ben Wallace at Spacing 83): a gravity shooter's floor lifted any five to 80 raw
 * whatever the other starters did. Gravity still lifts the five, by at most this much (raw points,
 * before the display rescale); Curry's own rules are unchanged. */
const GRAVITY_FLOOR_MAX_LIFT = 8;
// A non-Curry walking-gravity shooter raises the offense's geometry substantially, but cannot
// supply Curry's off-ball/on-ball floor by himself. This sits at a strong, not elite, raw team
// spacing level; it is blended only across the shooter's actual starter minutes below.
// 2026-11-04: 70 -> 60 (the user, Bismarck at 71 with Kidd, Miller, Pippen, Garnett and Walton:
// "spacing tragedia" — one shooter doesn't space a five that otherwise doesn't shoot).
const SINGLE_WALKING_GRAVITY_TEAM_SPACING_FLOOR = 60;
/**
 * 2026-09-17, user-reported: the two-threat branch below used to apply no floor of its own —
 * just `base + 10`, capped at `MULTI_GRAVITY_TEAM_SPACING_CAP` — while the one-threat branch
 * above floors at 70. That let a two-genuine-shooter team (Nash + Porziņģis, three real
 * non-shooters around them) score LOWER (43) than a one-shooter team (Lewis alone, four real
 * non-shooters around him, which floors at 70 -> 69) once the `WALKING_GRAVITY_FLOOR` fix
 * (see spacing.ts) let Nash clear the bar on his own real number. Directly contradicts this
 * function's own stated rule two paragraphs up ("two genuine floor-warpers... regardless of who
 * else is out there") — two threats floor lower than one is never the intended ordering.
 *
 * Set above the single-threat floor (two real threats are worth more than one) and blended the
 * same way, over the AVERAGE of the threats' own minutes shares rather than the sum — two
 * shooters who each play a full starter's minutes shouldn't get double the workload credit of
 * one, since they're on the floor together, not back to back.
 */
const MULTI_WALKING_GRAVITY_TEAM_SPACING_FLOOR = 80;
/** Three credible perimeter spacers prevent a two-big lineup from reading like a broken floor.
 * The two non-shooting bigs still cap the ceiling; this is a solid, not elite, construction. */
const THREE_SHOOTER_LINEUP_SPACING_FLOOR = 58;
/**
 * 2026-09-17, user-reported live (Chris Paul 2013-15 + Rashard Lewis 2000-02, both real
 * `isPlusShooter` starters at 78/80 computeSpacing, alongside three genuine zeros): with only
 * TWO qualifying shooters, `THREE_SHOOTER_LINEUP_SPACING_FLOOR`'s `>= 3` gate doesn't fire, and
 * there was no floor at all below it — the roster fell straight to the raw weighted average
 * (~25), a cliff, not a taper. Two real plus-shooters are worse than three but still real: they
 * are exactly what keeps a Paul/Lewis-type five from playing like a truly dead floor. Set below
 * the three-shooter floor and un-gated on `hardNonSpacerCount` (redundant with `plusShooterCount
 * >= 2` here — five starters, two of them plus-shooters, means at most three hard non-spacers by
 * construction, and that's exactly the case this floor exists for). User's own target: "40-50
 * byłoby sprawiedliwe."
 */
const TWO_SHOOTER_LINEUP_SPACING_FLOOR = 45;

/**
 * 2026-09-17, user-reported live with a real construction (Magic Johnson 1988-90 + Klay Thompson
 * 2014-16 + Paul Pierce 2000-02 — two genuine Walking-gravity wings — alongside Shawn Kemp 1994-96
 * and Dwight Howard 2009-11, two flat `computeSpacing`=0 zeros at PF/C): every floor/bonus above
 * exists to make sure a real shooter's OWN gravity reads as real team spacing, but none of them has
 * ever asked how many of the OTHER starters simply cannot shoot at all. That roster's two real
 * gravity threats pushed `spacingScore` to 86 raw (100 once `offenseScoreComponents`'s elite-engine
 * bonus — see that function's own 2026-09-17 fix — added on top) despite 2 of 5 starters being
 * total non-threats a defense can freely sag or help off of. User's own proposed design: 2+ hard
 * non-spacer (`computeSpacing < 30`) starters caps the team at a good-not-elite 75 regardless of
 * how well the other three shoot; a non-shooting PG on top of that — the position whose own
 * shooting gravity most directly opens dribble-drive lanes for the rest of the offense — tightens
 * it further to 65. This is a pure CEILING, the mirror of `TWO_SHOOTER_LINEUP_SPACING_FLOOR`'s own
 * floor above, and — like every other cap in this function — never applies on Curry's own path
 * (`hasCurry`/`isCurry`), matching that mechanic's explicit "regardless of who else is out there"
 * design commitment.
 */
// 2026-09-30, engine calibration session 1 (the user: Billups + Tatum + Caruso around Giannis and
// Kareem read Spacing 75, above Stockton/Allen/Hornacek/Garnett's 71 — "Giannis nie rzuca a zawsze
// wokół siebie miał elitarny spacing"): 75/65 let two shooters and two non-shooting bigs read as a
// good floor. Lowered so two hard non-spacers in the five always cost the team real spacing.
const TWO_NON_SPACER_STARTERS_CEILING = 65;
const NON_SPACER_PG_STARTER_CEILING = 58;
/** A starter below this team-spacing value is a hard non-spacer a defense can leave. */
const HARD_NON_SPACER_VALUE = 30;

/**
 * 2026-09-25, user ("C powinno karać dopiero jeśli reszta spacingu ssie"): one non-shooting big in
 * a four-out lineup is normal basketball, not a spacing hole. When the four non-C starters average
 * at least `C_SPACING_REST_FLOOR` (65 — between the 25th and 50th percentile of CPU fives), a
 * player's minutes at C read at least `C_SPACING_NEUTRAL` and he stops counting as a hard
 * non-spacer. A lineup whose other four don't shoot still pays in full for a non-shooting C.
 */
const C_SPACING_REST_FLOOR = 65;
const C_SPACING_NEUTRAL = 45;
/**
 * 2026-09-30, engine calibration session 4 (the user: "mam wrażenie że spacing się posypał" —
 * Hardaway + Wallace read 83 while LeBron + Gobert read 52): this was a cliff — at a 65 average
 * around him a non-shooting centre read 45, at 64.9 he read his own 0, a 9-point swing in the
 * five's average. The cover now grows with the other four's shooting, from none at
 * `C_SPACING_COVER_START` to the full neutral value at `C_SPACING_REST_FLOOR` + 10.
 */
const C_SPACING_COVER_START = 50;
function restSpacesForCenter(starterAssignments: ReturnType<typeof primaryStarters>): number {
  const others = starterAssignments.filter(({ slot }) => slot !== 'C');
  if (others.length === 0) return 0;
  const rest = others.reduce((sum, { player }) => sum + teamSpacingValue(player), 0) / others.length;
  return Math.max(0, Math.min(1, (rest - C_SPACING_COVER_START) / (C_SPACING_REST_FLOOR + 10 - C_SPACING_COVER_START)));
}
/**
 * 2026-11-12 (the user: "AD i Shaq nie rzucają, ale oboje są zbyt mocni pod koszem, żeby to robiło
 * większą różnicę — zasada powinna dotyczyć gorszych zawodników"): a big a defense must send help
 * at (rim pressure x scoring load) bends it the way a shooter does, so his minutes in the frontcourt
 * read up toward `C_SPACING_NEUTRAL` by how dominant he is inside: none below
 * `INTERIOR_GRAVITY.rimStart` / `.oStart`, full at `.rimFull` / `.oFull` (Shaq 1999-01: full; AD
 * 2017-19: about a third), times `.scale`. A role big who doesn't shoot still counts as the
 * non-spacer he is. Measured (r to 4 places, real SRS / game): none 0.8383 / 0.8024, half 0.8382 /
 * 0.8029, full 0.8382 / 0.8013 — half holds both judges; Conley, Miller, Marion, AD and Shaq read
 * spacing 52 (47 before), Hayes and Przybilla in their place stay 47.
 */
const INTERIOR_GRAVITY = { rimStart: 60, rimFull: 95, oStart: 70, oFull: 90, scale: 0.5 };
const interiorGravityMemo = new Map<string, number>();
export function interiorGravity(player: PlayerSpan): number {
  let hit = interiorGravityMemo.get(player.id);
  if (hit === undefined) {
    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
    const rim = clamp01((rimPressure(player) - INTERIOR_GRAVITY.rimStart) / (INTERIOR_GRAVITY.rimFull - INTERIOR_GRAVITY.rimStart));
    const load = clamp01((computeOffensiveTalent(player) - INTERIOR_GRAVITY.oStart) / (INTERIOR_GRAVITY.oFull - INTERIOR_GRAVITY.oStart));
    hit = rim * load;
    interiorGravityMemo.set(player.id, hit);
  }
  return Math.min(1, hit * INTERIOR_GRAVITY.scale);
}
const SPC_BIG = Number(envVar('SPC_BIG') ?? '10'); // on 2026-12-09: series 0.5882 -> 0.5880, prior 0.691 -> 0.692, rest unchanged
function spacingValueAt(player: PlayerSpan, slot: Position, cCover: number): number {
  // 2026-12-09 (`SPC_BIG`, measurement; the user: Dirk at PF spaces more than Jrue at the same number — a shooting big
  // pulls the rim defender out): at PF / C a shooter above 60 gains up to `SPC_BIG` points (in full at 100).
  const own = teamSpacingValue(player);
  const value = SPC_BIG && (slot === 'C' || slot === 'PF') && own > 60 ? Math.min(100, own + SPC_BIG * (own - 60) / 40) : own;
  const inside = slot === 'C' || slot === 'PF' ? interiorGravity(player) : 0;
  const cover = Math.max(slot === 'C' ? cCover : 0, inside);
  return value + Math.max(0, C_SPACING_NEUTRAL - value) * cover;
}

function spacingNonSpacerCeiling(starterAssignments: ReturnType<typeof primaryStarters>, cCovered = 0): number {
  const hardNonSpacers = starterAssignments.filter(({ player, slot }) => spacingValueAt(player, slot, cCovered) < 30);
  if (hardNonSpacers.length < 2) return 100;
  const pgIsNonSpacer = hardNonSpacers.some(({ slot }) => slot === 'PG');
  return pgIsNonSpacer ? NON_SPACER_PG_STARTER_CEILING : TWO_NON_SPACER_STARTERS_CEILING;
}

/** Unrounded team spacing; `spacingScore` rounds it for display and Fit. */
const SPC_TIERS = (envVar('SPC_TIERS') ?? '1') === '1'; // on 2026-12-09 with ERA3_MAX 3: series 0.5885 -> 0.5882, SRS/prior/fives/pairs unchanged
function spacingScoreExact(team: Team): number {
  const assignments = allAssignments(team);
  const totalMinutes = STARTER_SLOTS.length * GAME_MINUTES;
  if (assignments.length === 0 || totalMinutes === 0) return 0;

  // See `BENCH_INFLUENCE_BOOST`'s own docstring above — the multi-gravity/anomaly-floor logic
  // below already gives bench-minute shooters full (not minutes-diluted) credit on its own terms,
  // so only this base weighted average needs the same boost offense/defense already get.
  // A team is judged first by the five opponents actually have to guard to open each game.
  // Bench shooting still matters, but cannot turn a Wade/Iguodala/Webber front line into an
  // elite-spacing starting lineup merely because Barry or Bonner appears later in the rotation.
  const starterAssignments = primaryStarters(team);
  const cCovered = restSpacesForCenter(starterAssignments);
  const fullRotationBase = benchBoostedWeightedAverage(team, (p, slot) => spacingValueAt(p, slot, cCovered), false, BENCH_WEIGHT_SPACING);
  const starters = starterAssignments.map((entry) => entry.player);
  const starterBase = starterAssignments.length > 0
    ? starterAssignments.reduce((sum, { player, slot }) => sum + spacingValueAt(player, slot, cCovered), 0) / starterAssignments.length
    : fullRotationBase;
  const base = fullRotationBase * 0.35 + starterBase * 0.65;
  const plusShooterCount = starters.filter(isPlusShooter).length;
  const hardNonSpacerCount = starterAssignments.filter(({ player, slot }) => spacingValueAt(player, slot, cCovered) < 30).length;
  const nonSpacerCeiling = spacingNonSpacerCeiling(starterAssignments, cCovered);

  // 2026-08-19, user-reported: a real Paul George "Walking gravity" span (SPC 100, no Curry on
  // the roster) got NONE of this mechanic's credit — both the single-player floor and the
  // multi-threat override below were gated on `isShootingAnomalyPlayer` (Curry by literal name),
  // even though "Walking gravity" is already the same top individual tier Curry's own qualifying
  // spans cap at (`spacingBreakdown`'s points are capped at `MAX_SPACING_POINTS` the moment they
  // clear `WALKING_GRAVITY_FLOOR` — there's no numeric distinction between "Curry" and "any other
  // Walking-Gravity-tier span" left to justify treating them differently here). Generalized to
  // ANY real (minutes>0) Walking-Gravity-tier span, matching this mechanic's own stated intent
  // ("two genuine floor-warpers... regardless of who else is out there" — see this function's own
  // docstring above) instead of just the one motivating example (Curry) it happened to be built
  // around. Scoped to this function only — `isShootingAnomalyPlayer` itself, and its separate
  // consumers in fit.ts/insightMapper.ts, are untouched.
  const gravityThreatAssignments = primaryStarters(team)
    .filter(({ player, minutes }) => minutes > 0 && spacingBreakdown(player).points >= WALKING_GRAVITY_FLOOR);
  const distinctGravityThreatIds = new Set(gravityThreatAssignments.map(({ player }) => player.id));

  // 2026-12-09 (`SPC_TIERS`, measurement; the user: "czy podłoga dla spacingu ma sens?" — 100 lifts to 80, 94-99 to 60,
  // 90-93 to 50, below 90 nothing): the best starter's spacing sets the floor, over his minutes; the old walking-gravity
  // floors (from 80, two threats) are off with it.
  if (SPC_TIERS) {
    const rated = starterAssignments.filter(({ minutes }) => minutes > 0).map((e) => ({ e, v: (spacingBreakdown(e.player).points / 20) * 100 })).sort((a, b) => b.v - a.v);
    const top = rated[0];
    const floor = !top ? 0 : top.v >= 99.5 ? 80 : top.v >= 94 ? 60 : top.v >= 90 ? 50 : 0;
    if (floor > 0) {
      const share = Math.max(0, Math.min(1, top.e.minutes / STARTER_MINUTES));
      const floored = Math.max(base, floor);
      const baseScore = rescaleToFullRange(base * (1 - share) + floored * share, SPACING_SCORE_ANCHORS);
      return Math.min(MULTI_GRAVITY_TEAM_SPACING_CAP, nonSpacerCeiling, baseScore);
    }
    // No tiered floor: the construction floors below still apply (four credible shooters).
  }
  if (!SPC_TIERS && distinctGravityThreatIds.size >= 2) {
    // Two elite threats add real geometric value, but they do not make the other three players
    // disappear. Preserve the user's Curry + another gravity threat = 100 rule; other duos get a
    // strong bounded floor (see `MULTI_WALKING_GRAVITY_TEAM_SPACING_FLOOR`'s own note) and still
    // pay for non-shooters around them over the minutes the threats aren't both on the floor.
    const uniqueThreats = [...new Map(gravityThreatAssignments.map((entry) => [entry.player.id, entry])).values()];
    const avgThreatShare =
      uniqueThreats.reduce((sum, { minutes }) => sum + Math.max(0, Math.min(1, minutes / STARTER_MINUTES)), 0) /
      uniqueThreats.length;
    const floored = Math.min(Math.max(base, MULTI_WALKING_GRAVITY_TEAM_SPACING_FLOOR), base + GRAVITY_FLOOR_MAX_LIFT);
    const withGravityFloor = base * (1 - avgThreatShare) + floored * avgThreatShare;
    const baseScore = rescaleToFullRange(withGravityFloor, SPACING_SCORE_ANCHORS);
    return Math.min(MULTI_GRAVITY_TEAM_SPACING_CAP, nonSpacerCeiling, baseScore);
  }

  // A single Walking-gravity span is an enormous individual asset, but it is not automatically
  // a well-spaced five. Curry retains his unique 85 on-court floor; another elite shooter gets
  // a strong 70 floor over his own minutes. This prevents one shooter from turning
  // Wade/Iguodala/Webber/Embiid into a 90-spacing construction while preserving real gravity.
  //
  // 2026-09-17, audit-found: this branch had NO cap at all, while the two-threat branch above
  // caps non-Curry duos at `MULTI_GRAVITY_TEAM_SPACING_CAP` (97) specifically so 100 stays
  // reserved for the Curry+another-threat case. Verified live: swapping a team's second starter
  // from a good-but-not-elite shooter (Ryan Anderson, not a threat) to a genuinely elite one
  // (Dāvis Bertāns, becomes threat #2) moved the roster from this uncapped branch (Anderson,
  // -> 100) into the capped one (Bertāns, -> 97) — a strictly BETTER shooter lowered the team's
  // spacing score by 3. Applying the same 97 ceiling here (Curry's own case is exempted the same
  // way, via `isShootingAnomalyPlayer` below, matching the two-threat branch's `hasCurry` carve-
  // out) closes that gap: a non-Curry configuration can never score lower by gaining a genuine
  // second threat, because neither a 1-threat nor a 2-threat non-Curry team can exceed 97.
  if (!SPC_TIERS && distinctGravityThreatIds.size === 1) {
    const threatMinutes = gravityThreatAssignments.reduce((sum, { minutes }) => sum + minutes, 0);
    const threatShare = Math.max(0, Math.min(1, threatMinutes / STARTER_MINUTES));
    const floored = Math.min(Math.max(base, SINGLE_WALKING_GRAVITY_TEAM_SPACING_FLOOR), base + GRAVITY_FLOOR_MAX_LIFT);
    const withGravityFloor = base * (1 - threatShare) + floored * threatShare;
    const baseScore = rescaleToFullRange(withGravityFloor, SPACING_SCORE_ANCHORS);
    return Math.min(MULTI_GRAVITY_TEAM_SPACING_CAP, nonSpacerCeiling, baseScore);
  }

  const baseScore = rescaleToFullRange(base, SPACING_SCORE_ANCHORS);
  const constructionFloor =
    plusShooterCount >= 3 && hardNonSpacerCount <= 2
      ? THREE_SHOOTER_LINEUP_SPACING_FLOOR
      : plusShooterCount >= 2
        ? TWO_SHOOTER_LINEUP_SPACING_FLOOR
        : 0;
  return Math.min(nonSpacerCeiling, Math.max(baseScore, constructionFloor));
}

export function spacingScore(team: Team): number {
  return Math.round(spacingScoreExact(team));
}

export interface RotationScoreComponents {
  basePositionFit: number;
  benchSpacingCoverage: number;
  benchRimCoverage: number;
  durabilityOverwork: number;
  optimalMinutes: number;
  downwardPosition: number;
  smallBall: number;
  /** The part of the bonuses above 100, taken back before the penalties (≤ 0). */
  bonusCap: number;
  tierMinutesOverage: number;
  weakStarterTransform: number;
  depthQuality?: number;
}

export interface RotationScoreResult {
  score: number;
  notes: string[];
  components: RotationScoreComponents;
}

const ROT_DEPTH = (envVar('ROT_DEPTH') ?? '1') === '1';
export function rotationScore(team: Team): RotationScoreResult {
  const starters = primaryStarters(team);
  const notes: string[] = [];
  const components: RotationScoreComponents = {
    basePositionFit: 0,
    benchSpacingCoverage: 0,
    benchRimCoverage: 0,
    durabilityOverwork: 0,
    optimalMinutes: 0,
    downwardPosition: 0,
    smallBall: 0,
    bonusCap: 0,
    tierMinutesOverage: 0,
    weakStarterTransform: 0,
  };
  if (starters.length < STARTER_SLOTS.length) {
    return { score: 0, notes: ['Lineup incomplete.'], components };
  }

  const starterSlotFit = (player: PlayerSpan, slot: Position) =>
    isForcedStarSlot(player, slot) ? FORCED_STAR_SLOT_FIT : positionFitMultiplier(player, slot);
  const avgMultiplier =
    starters.reduce((sum, { slot, player }) => sum + starterSlotFit(player, slot), 0) / starters.length;
  let score = Math.round(avgMultiplier * 100);
  components.basePositionFit = score;

  const offPosition = starters.filter(({ slot, player }) => positionFitMultiplier(player, slot) < 0.9);
  if (offPosition.length > 0) {
    notes.push(
      `${offPosition.length} starter(s) out of natural position: ${offPosition
        .map(({ player, slot }) => `${player.playerName} at ${slot}`)
        .join(', ')}.`,
    );
  } else {
    notes.push('All starters in natural or realistic secondary positions.');
  }

  const bench = benchWithMinutes(team).map((b) => b.player);

  const spacingGap = !starters.some((s) => isPlusShooter(s.player));
  if (spacingGap && bench.some(isPlusShooter)) {
    score += 7;
    components.benchSpacingCoverage = 7;
    notes.push('Bench brings shooting the starting five lacks.');
  }

  const rimGap = !starters.some((s) => isRimProtector(s.player));
  if (rimGap && bench.some((p) => isRimProtector(p))) {
    score += 7;
    components.benchRimCoverage = 7;
    notes.push('Bench brings rim protection the starting five lacks.');
  }

  // 2026-09-03, D2 calibration (user: #1 "brak prawdziwego centra z ławki", #5 "brak realnej siły
  // pod koszem"). Center is the least substitutable position — a 9-man rotation can cover a hurt
  // guard with a combo guard, but a hurt center means a power forward playing out of position
  // with no rim protection. A roster with only one credible center has no real answer to foul
  // trouble or an injury there. Nothing else in `overall` sees it — `benchDepthScore` reads the
  // bench as a whole, `fitScore` only the starting five. Roster-level, not rotation-level (the
  // backup a 9-man auto-rotation lands on is too noisy a signal — it slides a PF up to C and
  // papers the gap over). Informational for now — a note, no score change — until the D2 human
  // vote says whether it should also cost points.
  const credibleCenters = team.roster.filter(
    (p) =>
      (p.primaryPosition === 'C' || p.secondaryPositions.includes('C')) &&
      tierRank(overallTierForSpan(tierContextWithSixthMan(p))) >= tierRank('Role Player'),
  );
  if (credibleCenters.length <= 1) {
    notes.push(
      credibleCenters.length === 1
        ? 'Only one real center.'
        : 'No real center on the roster.',
    );
  }

  // `autoAssignRotation` never produces this — every path through it checks
  // `maxSustainableMinutes` before granting minutes, so a durability cap is never exceeded by
  // the auto-fill. This can only fire when a human has manually pushed a fragile player's total
  // minutes past their safe ceiling in RotationBuilder, which (like the human's FGA cap) is
  // allowed, not blocked — it costs rotation score instead of being an illegal state.
  //
  // Scaled by how far over the cap a player is pushed, not just a flat per-player count: 1-2
  // minutes over a rounded cap is a rounding-adjacent nudge and shouldn't read the same as
  // deliberately playing a Load-Management-tier player well past their limit.
  const overworked = team.roster
    .map((p) => ({
      player: p,
      minutes: totalMinutesForPlayer(team.rotation, p.id),
      cap: maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER),
    }))
    .filter(({ minutes, cap }) => minutes > cap);
  if (overworked.length > 0) {
    const totalOverage = overworked.reduce((sum, { minutes, cap }) => sum + (minutes - cap), 0);
    const penalty = Math.min(DURABILITY_OVERWORK_MAX_PENALTY, Math.round(totalOverage * DURABILITY_OVERWORK_PENALTY_PER_MINUTE));
    score -= penalty;
    components.durabilityOverwork = -penalty;
    notes.push(
      `Overworked for their durability: ${overworked
        .map(({ player, minutes, cap }) => `${player.playerName} (${minutes}/${cap} safe min)`)
        .join(', ')}.`,
    );
  }

  const { bonus: optimalBonus, notes: optimalNotes } = optimalMinutesRotationBonus(team);
  score += optimalBonus;
  components.optimalMinutes = optimalBonus;
  notes.push(...optimalNotes);
  // 2026-09-30, engine calibration session 1 (the user: "Rotation zawsze 100"): the bonuses above
  // could lift the score well past 100 before the penalties below were taken, so most misuses
  // were absorbed by the headroom and the clamp at the end read 100 regardless. Bonuses now top
  // out at 100 first; every penalty below comes off a real 100.
  if (score > 100) {
    components.bonusCap = 100 - score;
    score = 100;
  }
  // 2026-12-10 (`ROT_DEPTH`, measurement; the user: "Ocena 100 też powinna być trudna do osiągnięcia ... trzeba dymu, coś typu
  // 70/20/10, kara za słabego drugiego rezerwowego"): the base above read 100 for any five at its spots (12 of 16 AI teams).
  // With `ROT_DEPTH` the score before the penalties below is 70 x the starters' position fit + 20 x the backups' quality + 10 x
  // the emergencies' (TAL x fit, 45 = none of it, 80 = all; an emergency who starts elsewhere counts 3/4), less 3 for each
  // backup under 50.
  if (ROT_DEPTH && team.rotation) {
    const chart = team.rotation.depthChart ?? depthChartFromRotation(team.roster, team.rotation);
    const starterIds = new Set(STARTER_SLOTS.map((s) => chart[s]?.starter));
    const q = (id: string | undefined, slot: Position, elsewhere: number) => {
      const p = team.roster.find((x) => x.id === id);
      return p ? effectiveTalent(p) * positionFitMultiplier(p, slot) * (starterIds.has(p.id) && chart[slot]?.starter !== p.id ? elsewhere : 1) : 0;
    };
    const share = (v: number) => Math.max(0, Math.min(1, (v - 45) / 35));
    let bk = 0, em = 0, weak = 0;
    for (const slot of STARTER_SLOTS) {
      const e = chart[slot] as { backup?: string; rotation?: string; emergency?: string } | undefined;
      const b = q(e?.backup, slot, 1);
      bk += share(b) / STARTER_SLOTS.length;
      em += share(q(e?.rotation ?? e?.emergency, slot, 0.75)) / STARTER_SLOTS.length;
      if (b < 50) weak++;
    }
    const before = score;
    score = Math.round(70 * avgMultiplier + 20 * bk + 10 * em - 3 * weak);
    // The swap is a component too, so the parts still add up to the score (testScoringLogic).
    components.depthQuality = score - before;
    if (weak > 0) notes.push(`${weak} weak backup(s): a slot's second player reads under 50.`);
  }

  // 2026-08-07, user's explicit rule: playing BELOW your natural position (toward the
  // perimeter) is realistically bad and costs real rotation value — even for bench minutes,
  // not just starters ("nawet na ławce"). Upward slides (PG->SG, SF->PF, etc.) stay free, same
  // asymmetry `positions.ts`'s `isUpwardSlide` already established for the starter-search talent
  // multiplier — this is the same real-basketball claim ("a big missing the guard skill set")
  // showing up as an explicit score cost instead of just a softer talent discount. A center off
  // position at all is the extreme, flat case; the penalty tapers going down the ladder for the
  // other positions ("i tak w dół" — PF at SF costs less than a full center misuse, and so on).
  // Explicit secondary positions are real, curated fits, not a fallback stretch, so they're
  // exempt even when technically "downward" (e.g., a big whose actual secondary is one spot down).
  //
  // 2026-08-16, user-reported (real diagnostic: "Rotation 0" despite Talent 93/Fit 82 — Bam
  // Adebayo, a real C, stretched to BOTH SF (6m) and PF (12m) backup on a roster that already had
  // two other real centers). Root cause: unlike every other penalty in this function
  // (`DURABILITY_OVERWORK_MAX_PENALTY`/`MAX_TIER_OVERAGE_PENALTY`, both 25), this one had NO cap —
  // it fires once per (slot, player, minutes>0) ASSIGNMENT, so the same misplaced player counted
  // twice here (once for SF, once for PF) stacked to -100 alone, crashing an otherwise-strong
  // rotation to 0 outright. Capped at **50** — not reused from the other two penalties' 25, since
  // this category's whole design intent (see the 2026-08-07 comment above) is that a single real
  // center-at-a-perimeter-slot instance is a worse, flatter hit than a durability/tier mistake
  // (`DOWNWARD_POSITION_PENALTY.C` itself is already 50) — capping at 25 would have undercut even
  // a single genuine C misplacement, which was never the reported problem. 50 preserves that one
  // single worst-case instance at its full original value while stopping the same or a second
  // misplaced player from stacking past it.
  const DOWNWARD_POSITION_PENALTY: Record<Position, number> = { C: 50, PF: 25, SF: 12, SG: 6, PG: 0 };
  const MAX_DOWNWARD_POSITION_PENALTY = 50;
  // 2026-09-04, user-reported (Manu Ginóbili, SG, playing 12 real minutes at PG in a D2 rotation —
  // a combo guard covering a swing stint, not a rotation mistake): the ramp used to reach its own
  // FULL_PENALTY_MINUTES at exactly 12, so a normal, brief positional swing already read as the
  // single worst-case misuse. A grace window now costs nothing before the ramp starts, sized to
  // how big a stretch the move actually is — a guard sliding one spot (PG<->SG range) is common
  // NBA usage; a genuine size mismatch (a center at the point) almost never happens even briefly,
  // so it keeps none. The ramp's own top end also moves out to 24 so a real, sustained misuse
  // (a center actually playing 24+ minutes of guard) still reaches the full historical penalty —
  // this is a wider grace window, not a smaller maximum.
  const DOWNWARD_POSITION_GRACE_MINUTES: Record<Position, number> = { C: 0, PF: 4, SF: 8, SG: 12, PG: 12 };
  const DOWNWARD_POSITION_FULL_PENALTY_MINUTES = 24;
  // 2026-09-04, user's follow-up ("Manu pasuje na PG ze względu na playmaking" — Manu fits at PG
  // because of his playmaking, not a curated position tag): a guard or wing with a real point-
  // guard skillset can credibly run point regardless of what `secondaryPositions` says, the same
  // real-basketball fact the engine's own shadow role-model (`fit.ts`/`players.ts`/`draftPool.ts`
  // only — this file is deliberately not one of its import-surface's named consumers) already
  // reads for other role proposals. First tried as
  // a scalar `playmakingScoreForPlayer >= 90` cut; the user's own counter-example broke it same
  // day — Jerry West (81.7) and Danny Ainge (84.2) were offered as fits, Jordan (86.8) / Kobe
  // (86.7) / Pippen (86.9) as not, all with a *higher* score. `offensiveArchetype` doesn't
  // separate them either (Pippen shares Manu's own "Secondary Ball Handler" tag). Replaced with a
  // curated named list (`pgEligibility.ts`) built by putting every SG/SF with playmaking >=75
  // (149 players) in front of the user as a checklist and deciding one-by-one — see that file's
  // docstring for the full result (48 yes / 101 no, ranges fully overlapping either way).
  // Scoped to PG only (not every downward slot — ball-handling competence doesn't make a guard a
  // credible power forward) and to guards/wings only (an elite-passing big, e.g. Draymond/Jokić,
  // still isn't a positional point guard — that's a different kind of "can play the point").
  // 2026-09-25: the named PG list above now lives in `positionCompetence.ts` (it seeds 'partial'
  // at PG there) together with every other position — a 'full' second position is never a
  // downward misuse, and a 'partial' one covers `PARTIAL_POSITION_GRACE_MINUTES` before the
  // ramp starts (Wade/Manu can run point for stretches, not a whole game).
  const downwardOffenders: string[] = [];
  let downwardPenalty = 0;
  for (const { slot, player, minutes } of allAssignments(team)) {
    if (minutes <= 0) continue;
    if (player.primaryPosition === slot) continue;
    if (isUpwardSlide(player, slot)) continue;
    // A must-start star at the neighbouring position is the roster's forced answer, priced by the
    // position-fit share above, not a downward-slide mistake.
    if (isForcedStarSlot(player, slot)) continue;
    const competence = positionCompetence(player, slot);
    if (competence === 'natural' || competence === 'full') continue;
    const grace = Math.max(
      DOWNWARD_POSITION_GRACE_MINUTES[player.primaryPosition],
      competence === 'partial' ? PARTIAL_POSITION_GRACE_MINUTES : 0,
    );
    const rampMinutes = Math.max(0, minutes - grace);
    const rampSpan = Math.max(1, DOWNWARD_POSITION_FULL_PENALTY_MINUTES - grace);
    const penalty = DOWNWARD_POSITION_PENALTY[player.primaryPosition] * Math.min(1, rampMinutes / rampSpan);
    if (penalty > 0) {
      downwardPenalty += penalty;
      downwardOffenders.push(`${player.playerName} (${player.primaryPosition}) at ${slot} (${minutes}m)`);
    }
  }
  if (downwardPenalty > 0) {
    const penalty = Math.min(MAX_DOWNWARD_POSITION_PENALTY, Math.round(downwardPenalty));
    score -= penalty;
    components.downwardPosition = -penalty;
    notes.push(`Playing below natural position: ${downwardOffenders.join(', ')}.`);
  }

  // 2026-09-30, engine calibration session 1 (the user, on Kawhi Leonard at PF for 30 minutes and
  // Klay Thompson at SF for 40 while Bo Outlaw and Robert Williams sat: "zbyt dużej zabawy
  // small-ballem"): upward slides were free, so a guard or wing playing the four or five all game
  // cost nothing. A stretch of small-ball is normal; past `SMALL_BALL_GRACE_MINUTES` a perimeter
  // player at PF/C costs rotation value, ramping to the full cost at a starter's 36 minutes.
  const SMALL_BALL_PENALTY: Partial<Record<Position, number>> = { PF: 8, C: 15 };
  const SMALL_BALL_GRACE_MINUTES = 12;
  const MAX_SMALL_BALL_PENALTY = 20;
  let smallBallPenalty = 0;
  const smallBallOffenders: string[] = [];
  for (const { slot, player, minutes } of allAssignments(team)) {
    const full = SMALL_BALL_PENALTY[slot];
    if (!full || minutes <= SMALL_BALL_GRACE_MINUTES) continue;
    if (player.primaryPosition === 'PF' || player.primaryPosition === 'C') continue;
    const competence = positionCompetence(player, slot);
    if (competence === 'natural' || competence === 'full') continue;
    smallBallPenalty += full * Math.min(1, (minutes - SMALL_BALL_GRACE_MINUTES) / (STARTER_MINUTES - SMALL_BALL_GRACE_MINUTES));
    smallBallOffenders.push(`${player.playerName} (${player.primaryPosition}) at ${slot} (${minutes}m)`);
  }
  if (smallBallPenalty > 0) {
    const penalty = Math.min(MAX_SMALL_BALL_PENALTY, Math.round(smallBallPenalty));
    score -= penalty;
    components.smallBall = -penalty;
    notes.push(`Heavy small-ball: ${smallBallOffenders.join(', ')}.`);
  }

  // 2026-08-07, user's explicit rule: each overall tier has a real minutes ceiling, not just an
  // "optimal" target — Starter 32 / Role Player 24 / Bench Warmer 16 / Cigarette Butt 8 (the
  // top four tiers are already effectively uncapped here, since their own optimal+8 would clear
  // `MAX_MINUTES_PER_PLAYER`). Checked against TOTAL minutes across every slot a player appears
  // in (`totalMinutesForPlayer`, already sums across slots) — a player split 24/12 across two
  // real positions is 36 total minutes on his OWN tier's budget, not evaluated per slot.
  // 2026-08-15, user-reported (real diagnostic: "Chris Duhon (Bench Warmer) 24/16m" — 8 minutes
  // over his tier's real ceiling cost only -8 at the old rate of 1/minute, barely registering).
  // Doubled to 2/minute — Duhon's exact case now costs -16, a real dent rather than a rounding
  // error, while `MAX_TIER_OVERAGE_PENALTY` stays at 25 (already matches `DURABILITY_OVERWORK_
  // MAX_PENALTY`'s own ceiling nearby — a consistent, already-calibrated cap for "how much any
  // one minutes-deployment mistake can cost," not something this specific complaint asked to move).
  const MAX_TIER_OVERAGE_PENALTY = 25;
  let tierOveragePenalty = 0;
  const tierOverageOffenders: string[] = [];
  for (const p of team.roster) {
    const minutes = totalMinutesForPlayer(team.rotation, p.id);
    if (minutes <= 0) continue;
    const tier = overallTierForSpan(tierContextWithSixthMan(p));
    const cap = minuteProfileForSpan(p).ceiling;
    if (minutes > cap) {
      // 2026-10-01, the user: a soft limit — 1-2 minutes over barely count, 3-4 are felt, beyond
      // that it bites (`minutesOverrunPenalty`); only an overrun past the near-free band is named.
      tierOveragePenalty += minutesOverrunPenalty(minutes - cap);
      if (minutes - cap > MINUTES_CAP_TOLERANCE) tierOverageOffenders.push(`${p.playerName} (${tier}) ${minutes}/${cap}m`);
    }
  }
  if (tierOveragePenalty > 0) {
    const penalty = Math.min(MAX_TIER_OVERAGE_PENALTY, Math.round(tierOveragePenalty));
    score -= penalty;
    if (penalty > 0) components.tierMinutesOverage = -penalty;
    if (tierOverageOffenders.length > 0) notes.push(`Over their tier's real minutes ceiling: ${tierOverageOffenders.join(', ')}.`);
  }

  // 2026-08-07, user's explicit rule: a genuinely weak starter (TAL<55 — below even "Starter"
  // tier's own floor of 60, so only reachable if a slot's real options were all this thin) drags
  // the WHOLE team's rotation value, not just his own slot — halved outright, not a small
  // deduction. Largely a belt-and-suspenders backstop now that `bestPrimaryAssignment` (rotation.ts)
  // already refuses to start anyone below Starter tier when a real alternative or an empty slot
  // is available — this only fires in the genuine edge case none exists.
  //
  // 2026-09-04, user-reported (D2 #3: KCP designated the SG starter at TAL 53, but plays only 24
  // of the slot's 48 minutes — a genuine 24/24 timeshare with Manu Ginóbili, TAL 81 — "gra tylko
  // 24 minuty więc nie jest to pełnosprawny starter"). The designated-starter identity stays
  // authoritative (see `primaryStarters`'s own docstring — column order, not raw minutes, is the
  // real lineup intent), but a weak "starter" who is genuinely splitting the slot with a real
  // (TAL>=55) co-starter taking a comparable share of the minutes isn't actually anchoring the
  // position the way this rule is meant to catch. Relief requires the co-starter to play at least
  // 80% as many minutes as the weak starter — a token 4-minute mercy appearance doesn't count.
  const WEAK_STARTER_TAL_THRESHOLD = 55;
  const TIMESHARE_RELIEF_MIN_SHARE = 0.8;
  const hasGenuineTimeshareRelief = (weak: { slot: Position; player: PlayerSpan; minutes: number }): boolean =>
    allAssignments(team).some(
      (a) =>
        a.slot === weak.slot &&
        a.player.id !== weak.player.id &&
        effectiveTalent(a.player) >= WEAK_STARTER_TAL_THRESHOLD &&
        a.minutes >= weak.minutes * TIMESHARE_RELIEF_MIN_SHARE,
    );
  const unrelievedWeakStarter = starters.find(
    (entry) => effectiveTalent(entry.player) < WEAK_STARTER_TAL_THRESHOLD && !hasGenuineTimeshareRelief(entry),
  );
  if (unrelievedWeakStarter) {
    const beforeWeakStarter = score;
    score = Math.round(score * 0.5);
    components.weakStarterTransform = score - beforeWeakStarter;
    notes.push('Weak starter (TAL<55) present — whole team rotation value halved.');
  }

  return { score: Math.max(0, Math.min(100, Math.round(score))), notes, components };
}

/**
 * 2026-08-05, explicit user request: `offenseScore`/`defenseScore`/`spacingScore` now feed
 * `overall` — previously deliberately informational-only ("don't feed overall", see the
 * comments on those three functions above, left as historical context rather than edited to
 * avoid erasing the record of that earlier decision). Reopened specifically because those three
 * scores were just fixed to actually span their full 0-100 range (`rescaleToFullRange` above) —
 * before that fix they'd have been unusable as a scoring input (offense topped out at a raw 78,
 * which would've silently capped any team's contribution from this term well under its nominal
 * share no matter how good the roster).
 *
 * Averaged **equally** into one `teamQuality` term, not weighted toward any one of the three —
 * the user's own stated goal ("two-way shooterami" should score highest, second only to
 * genuine greatest-peak talent) is exactly what an equal average rewards: a player/roster
 * excellent at only one of offense/defense/spacing tops out that one axis but drags the other
 * two toward the middle, while a genuine two-way shooter roster scores well on all three
 * simultaneously and wins the average outright. Weighting any single axis higher would blunt
 * exactly that effect.
 *
 * `overall`'s existing three weights (talent 0.4 / fit 0.45 / rotation 0.15) are scaled down
 * proportionally by 0.75 (0.3 / 0.35 / 0.15 — rotation held rather than also cut 25%, since it's
 * measuring something distinct — legal/sensible minutes deployment — that has nothing to do with
 * *which* players were drafted, so diluting it to make room for a roster-construction signal
 * doesn't make sense the way diluting talent/fit does) to make room for `teamQuality` at 0.2,
 * keeping the total at 1.0 (0.3+0.35+0.15+0.2). Not a re-derivation from scratch — `fitScore`
 * still carries the largest single weight, since it's the project's actual "does this roster
 * make basketball sense" judge and this change doesn't reopen that.
 */
/**
 * 2026-08-15, user-reported ("taki skład nie powinien kończyć top5" — see `benchDepthScore`'s own
 * docstring for the root cause): `talentScore` (0.3) and `fitScore` (0.35) together are 0.65 of
 * `overall` and neither one ever looks past the starting five, so an elite top-5-core-plus-garbage-
 * bench roster could rank unrealistically high. Same rebalancing move this file already made once
 * before when `teamQuality` was added (see that change's own docstring above) — scale the existing
 * roster-construction weights (talent/fit/teamQuality) down proportionally to make room, leave
 * `rotation` alone (still measuring something orthogonal: legal/sensible minutes deployment, not
 * which players were drafted). `BENCH_DEPTH_WEIGHT` matches `ROTATION_WEIGHT` (0.15) — a real,
 * meaningful dimension, not a token one, but not bigger than the project's actual "does this
 * roster make basketball sense" judge (`fitScore`, still the largest single weight).
 */
/**
 * 2026-08-17 scoring audit: the former blend let Rotation and Fit dominate the *observed*
 * variance even though Talent had the strongest external signal. On 15 genuinely human-ranked
 * rosters the old blend reached 0.53 Spearman versus 0.82 for top-five TAL; on the separate
 * 48-roster blind qualitative sample it reached 0.02. These weights were selected from a small,
 * predeclared candidate set (not a free parameter fit) and improved both samples to roughly
 * 0.65/0.12. Offense and defense remain meaningful direct axes; spacing stays present but has a
 * smaller direct weight because continuous spacing and rim-gravity interactions already live in
 * Fit. Rotation remains punitive for genuine deployment mistakes, without owning the ranking.
 *
 * 2026-08-19, user's explicit rebalance ask ("lower TAL weight, higher offense, defense and fit.
 * spacing should be part of offense"): the note above is preserved as real history — Talent's
 * 0.82 Spearman against real human rankings was, and remains, the single strongest validated
 * signal this project has measured, so lowering its weight is a deliberate move AWAY from the
 * best empirical fit to real human judgment, not toward it. The user's own goal here is a
 * different, legitimate one (basketball-accuracy over matching intuitive human ranking), made with
 * that trade-off explicit rather than silently reopened. `SPACING_WEIGHT` is removed outright, not
 * folded into `OFFENSE_WEIGHT`'s number — spacing now lives structurally inside `offenseScore`
 * itself (see that function's own docstring), so giving it a second separate weight here would
 * double-count it. The freed 0.10 (talent) + 0.03 (spacing) = 0.13 is split 0.05/0.05/0.03 across
 * offense/defense/fit.
 */
/**
 * 2026-09-04, user's explicit restructure ("overall = tal × 0,5 + fit × 0,5; benchDepth działa na
 * TAL; offense, defense i rotacja działają na FIT"). Two axes, split 50/50:
 *
 *  - **quality** — how good the roster is: top-5 core TAL (`talentScore`) + active bench TAL
 *    (`benchDepthScore`). `TEAM_QUALITY_TALENT_WEIGHT` keeps the old 0.30:0.10 core:bench ratio.
 *  - **fit** — how well it coheres: `fitScore` (the full roster-construction judge, which on this
 *    same date absorbed switchability / hunt resistance / defensive cohesion) plus deployment
 *    sanity (`rotationScore`). `TEAM_FIT_COHERENCE_WEIGHT` leaves rotation ~0.075 of `overall`,
 *    matching its old direct weight.
 *
 * `offenseScore` / `defenseScore` / `spacingScore` no longer feed `overall` — the O-TAL / D-TAL
 * *level* they carry is already the quality half's job, and their contextual half (spacing
 * geometry, rim-protection coverage, huntability) is `fitScore`'s. They stay on `ScoreBreakdown`
 * as display roll-ups and are still consumed directly by `historicalChallenges` / `seasonProfile`
 * / `closingLineups` / `bestFive` (which pins its own weights).
 *
 * Measured on the D1 human vote (n=15, `scripts/analyzeD1HumanVote.ts` + `_fitDecomp.ts`): the
 * old blend reached Spearman 0.536, below `talentScore` alone (0.571) — `fitScore` at −0.06 and
 * `spacingScore` at −0.16 were net-negative dead weight. This structure with the fit rebuild
 * lands ~0.56-0.59. At n=15 (SE ~0.27) that gap is noise; the change is justified by the cleaner
 * model and by folding in two real, previously-unscored signals, not by chasing the number.
 */
const QUALITY_FIT_SPLIT = 0.5;
const OVR_MULT = Number(envVar('OVR_MULT') ?? '0');
const OVR_MULT_REF = Number(envVar('OVR_MULT_REF') ?? '75');

/**
 * 2026-09-04, later same day again: re-grouped once more, user's own correction —
 * "fit = fitscore + offensescore + defensescore / TAL = TAL + BENCH + ROTATION, liczone po 50%".
 * Rotation moves OUT of the fit half and into quality: how well you deployed the talent you
 * drafted (rotation) is closer to "how good is this roster, used correctly" than to "does this
 * roster complement itself" (offense/defense/fitScore's own coherence read). Two 3-way axes:
 *
 *  quality = talentScore + benchDepthScore + rotationScore
 *  fit     = fitScore + offenseScore + defenseScore
 *  overall = quality*0.5 + fit*0.5
 *
 * Both axes' internal weights renormalize the project's last validated 6-way split (talent .30 /
 * bench .10 / offense .17 / defense .17 / fit .18 / rotation .08) to sum to 1 within their new
 * 3-way bucket, rather than freehand new numbers — quality's bucket sums to .48, fit's to .52,
 * which is itself a rough check that grouping them 50/50 isn't far from what the original
 * 6-way weights already implied.
 */
// 2026-10-07, stage 2b step 7: bench depth halfway toward the live game's measure (1.26x the
// engine's), within the same .48 bucket. Was .30 / .10 / .08.
// 2026-10-28, metrics audit (`scripts/auditMetrics.ts`; the user: "ok"): against 600 real
// team-seasons (SRS) and the bench leagues in the game's mechanics, bench depth earned 3.2x / 1.6x
// its weight and rotation less than nothing / 0.5x — the only two parts both judges agree on. Bench
// .113 -> .17, rotation .078 -> .039, talent takes the rest: Overall vs real SRS r 0.752 -> 0.758,
// vs the game 0.736 -> 0.747, vs the bench leagues' margin R² 0.57 -> 0.58 (0.89 -> 0.92 a point).
// 2026-11-05, the night session: Rotation dropped from Overall (off: SRS 0.811 -> 0.816, game 0.776 ->
// 0.777 — it added nothing); talent and bench keep their ratio. Was .271 / .17 / .039 of .48.
// 2026-11-25 (`W_TAL` / `W_BENCH` / `W_FIT` / `W_OFF` / `W_DEF`, multipliers, measurement): the weights audit.
// 2026-11-25 defaults from the audit (scripts/_weights.sh; SRS 0.852 -> 0.862, lineups 0.569 -> 0.579, offense 0.7783 -> 0.7913).
// 2026-12-10 (the weights audit on today's engine, scripts/_weights2.sh and its rounds; the user: "ta bardziej zgodna
// statystycznie akcept"): bench x2, defense x2, fit x0.6 — series 0.5868 -> 0.5914, SRS 0.881 -> 0.886, prior 0.689 -> 0.693,
// fives 17/17; pairs 56 -> 53 (Curry/Stockton, Shaq/Mourning, Nash/Parker, to be fixed). Groups 35/30/16/19 -> 27/23/25/25.
// 2026-12-10, later (the second audit; the user: "daj to dopasowanie x0,8"): fit 0.15 -> 0.12, series 0.5919 -> 0.5921.
// 2026-12-30: a five (Mini Draft, Draw Five, the Duel) keeps these. A team of ten counts its talent by the minutes played (`PRIME_MIN`),
// with offense 2.25 -> 2.7 and defense 1.5 -> 1.1 (600 real teams: a point of Offense is worth twice a point of Defense).
const FIVE_WM: Record<string, number> = { W_TAL: 1.5, W_BENCH: 2, W_FIT: 0.12, W_OFF: 2.25, W_DEF: 1.5 };
const TEN_WM: Record<string, number> = { W_FIT: 0.12, W_OFF: 2.7, W_DEF: 1.1 };
// Normalised: the multipliers change the shares, not the scale (each half keeps its sum).
const FIVE_TALENT = (0.271 * FIVE_WM.W_TAL) / (0.271 * FIVE_WM.W_TAL + 0.17 * FIVE_WM.W_BENCH);
type FitShares = { fit: number; offense: number; defense: number };
// 2026-10-29 (audit follow-up step 2, `scripts/measureDefenseLean.ts`; the user: "Fair"): real teams
// leaning to defense (Defense 8+ over Offense) beat their Overall by 0.63 SRS inside their decade.
// 0.04 of the composite moved from Offense to Defense: that miss 0.63 -> 0.23 (offense-leaning
// -0.05 -> 0.02), Overall vs real SRS r 0.7725 -> 0.7756, vs the bench leagues' mechanics margin R²
// 0.559 -> 0.581 (0.06 gave 0.7761 / 0.580). Was .17 / .17.
function fitShares(wm: Record<string, number>, measured: boolean): FitShares {
  const of = (k: string) => Number((measured ? envVar(k) : undefined) ?? wm[k]);
  const fit = 0.18 * of('W_FIT'), offense = 0.13 * of('W_OFF'), defense = 0.21 * of('W_DEF'), sum = fit + offense + defense;
  return { fit: fit / sum, offense: offense / sum, defense: defense / sum };
}
const FIVE_FIT = fitShares(FIVE_WM, false), TEN_FIT = fitShares(TEN_WM, true);
/**
 * 2026-12-30 (the user's Curry, Wade and Erving came 16th, Lowry, Quickley and Duncan 1st: "według mnie mam lepszy skład"): the talent
 * of a ten is every player's PRIME by the minutes he plays. Before, the starters' and the reserves' averages had weights of
 * their own, .27 and .25 Overall a point, so a reserve's PRIME counted almost as much as a starter's, and 24 or 44 minutes of Curry
 * made two points of difference. On 600 real teams a starter's is worth 2.3 times a reserve's, and PRIME by minutes reads all three judges better:
 * real SRS 0.8965 -> 0.9046, the forecast 0.712 -> 0.724, playoff series 0.606 -> 0.613. `perPoint`: Overall points for a PRIME
 * point over all 240 minutes, counted from a usual reserve (`level`), so a minute moved between two of them moves only what they differ by.
 * `starters` and `bench` place the two parts on the scale they had: a typical team's Overall stays where it was.
 */
const PRIME_MIN = { perPoint: 0.75, level: 74, starters: 20.5, bench: 16.5 };
/** The starters' and the reserves' PRIME over a usual reserve, by the minutes played (team points a minute). */
export function primeByMinutes(team: Team): { starters: number; bench: number } {
  const first = new Set(primaryStarters(team).map((a) => a.player.id)), part = { starters: 0, bench: 0 };
  for (const { player, minutes } of allAssignments(team)) part[first.has(player.id) ? 'starters' : 'bench'] += ((effectiveTalent(player) * durabilityValueFactor(player) - PRIME_MIN.level) * minutes) / 240;
  return part;
}
/** The talent half of Overall in points, from its two parts: the five's and the bench's. */
function talentPoints(team: Team, talent: number, bench: number): { starters: number; bench: number } {
  if (team.roster.length <= 5) return { starters: QUALITY_FIT_SPLIT * FIVE_TALENT * talent, bench: QUALITY_FIT_SPLIT * (1 - FIVE_TALENT) * bench };
  const prime = primeByMinutes(team);
  return { starters: PRIME_MIN.starters + PRIME_MIN.perPoint * prime.starters, bench: PRIME_MIN.bench + PRIME_MIN.perPoint * prime.bench };
}

/** Night-session measurement only (`scripts/_ablate.ts`): `SC_DROP=<part>` drops one part of Overall,
 * renormalising the rest of its half. Unset, nothing changes. */
const SC_DROP = envVar('SC_DROP') ?? '';
const dropW = (part: string, w: number, bucket: Record<string, number>) => {
  if (!SC_DROP || !(SC_DROP in bucket)) return w;
  return part === SC_DROP ? 0 : w / (1 - bucket[SC_DROP]);
};
/**
 * 2026-12-10 (the user: "czy każda rzecz musi liczyć się oddzielnie, czy można je posegregować w grupy" — Starpower,
 * Offense, Defense, Chemistry): Overall split into four groups that add up to it. Each group's `points` is its share of
 * Overall (weight x score, plus its adjustments); `score` is that on a 0-100 scale (points / weight). Mapping:
 *  - Starpower: talent; star, certainty (estimated old data), era.
 *  - Offense: offense (spacing works through it); lift, creator, orgEff.
 *  - Defense: defense; defStack, hunt.
 *  - Chemistry: bench, fit, rotation (weight 0 since 2026-11-05); ballLoad, handler, arch, chem, helio, review, useShare,
 *    orgDup and the bench terms (benchFloor, benchOff, benchRole, benchMin).
 */
export type ScoreGroup = 'starpower' | 'offense' | 'defense' | 'chemistry';
const GROUP_OF: Record<string, ScoreGroup> = {
  star: 'starpower', certainty: 'starpower', era: 'starpower',
  lift: 'offense', creator: 'offense', orgEff: 'offense',
  defStack: 'defense', hunt: 'defense',
};
/** The groups' shares of Overall on the results screen. The talent half splits by the minutes of a five and a bench in a typical team. */
const TALENT_SHARE = { starters: 0.31, bench: 0.19 };
export type ScoreGroups = Record<ScoreGroup, { points: number; weight: number; score: number }>;
export function scoreGroups(talent: { starters: number; bench: number }, fit: number, offense: number, defense: number, shares: FitShares, adj: [string, number][]): ScoreGroups {
  const half = (part: keyof FitShares) => dropW(part, shares[part], shares) * (1 - QUALITY_FIT_SPLIT);
  const w = { starpower: TALENT_SHARE.starters, offense: half('offense'), defense: half('defense'), chemistry: TALENT_SHARE.bench + half('fit') };
  const pts = { starpower: talent.starters, offense: offense * w.offense, defense: defense * w.defense, chemistry: talent.bench + fit * half('fit') };
  for (const [name, v] of adj) pts[GROUP_OF[name] ?? 'chemistry'] += v;
  const out = {} as ScoreGroups;
  for (const g of ['starpower', 'offense', 'defense', 'chemistry'] as ScoreGroup[]) out[g] = { points: pts[g], weight: w[g], score: w[g] > 0 ? pts[g] / w[g] : 0 };
  return out;
}

function teamFitCompositeScore(fit: number, offense: number, defense: number, shares: FitShares): number {
  return fit * dropW('fit', shares.fit, shares) + offense * dropW('offense', shares.offense, shares) + defense * dropW('defense', shares.defense, shares);
}

/**
 * 2026-10-09, scalability (the user: superteams that didn't work outnumber the ones that did). Real
 * teams whose five biggest-minute players brought more usage than one ball holds played a little
 * under their talent: ~1.7 points a game per 1.0 of their real usages added up (739 team-seasons
 * 1952-2025, each player read from his span before that season; weak, t ~-1.3, but the same way as
 * one 24%+ usage player more costing ~0.3, t ~-2). The engine had it the other way: such teams
 * did ~6-7 points better per 1.0 than their O-TAL and D-TAL said. `perUsage` overall points per
 * 1.0 above `ref` (the drafted teams' typical top five) turn the reward into a cost. On 480
 * AI-drafted teams 7.2 gave -6.8 and 5.4 gave -7.8 against a real slope of ~-3.7 — each run is
 * +-2.6, so the size can't be pinned down; 4 is the cautious middle (the user). A team below `ref`
 * gains at most `maxBonus`.
 */
const BALL_LOAD_TUNING = { perUsage: 4, ref: 1.25, maxBonus: 1 };
const SPAN_CONTEXT = spanContext as unknown as Record<string, number[]>;
/** A player's real share of his team's possessions (`spanContext.json`), 0.16 when unknown. */
export function realUsageShare(span: PlayerSpan): number {
  return (SPAN_CONTEXT[span.id]?.[1] ?? 160) / 1000;
}

/** Real usages of the five players with the most minutes, added up (1.0 = one ball). */
function topFiveUsageLoad(team: Team): number {
  if (!team.rotation) return BALL_LOAD_TUNING.ref;
  const rotation = team.rotation;
  const top = team.roster
    .map((p) => ({ p, min: totalMinutesForPlayer(rotation, p.id) }))
    .filter((x) => x.min > 0)
    .sort((a, b) => b.min - a.min)
    .slice(0, 5);
  if (top.length < 5) return BALL_LOAD_TUNING.ref;
  return top.reduce((sum, { p }) => sum + realUsageShare(p), 0);
}
export function ballHandlerAdjustment(team: Team): number {
  return -(ballHandlerCost(primaryStarters(team).map((s) => s.player)) - BALL_HANDLER_REF) * BALL_HANDLER_OVERALL_PER_ORTG;
}
/**
 * Overall points per ORtg point of the starters' cost, and the drafted starters' typical cost (so
 * the league's Overall stays put). Set on the game's own mechanics, 160 bench-league teams with and
 * without the cost (2026-10-28): at 1/0.85 an Overall point of it moved the league margin 0.73 a
 * 100 trips against the ~0.97 the rest of Overall delivers, so 0.75 of that; mean cost 0.54.
 */
const BALL_HANDLER_OVERALL_PER_ORTG = 0.75 / 0.85;
const BALL_HANDLER_REF = 0.54;

/**
 * 2026-11-27 (the user: Magic + LeBron double up — two big organisers; Nash or CP3 beside a star shoot
 * and can play off the ball). Real units 2013-14 on (`scripts/_drive.ts`): a second passer at 30-40%
 * AST% costs ~5 ORtg at 40% (90% -9.8 … +1.0); when one of the two organisers does not shoot
 * (spacing < 75, none at 50) ~10 (90% -16 … -3.5, 15 units). `ORG_DUP` = ORtg at a full pair of
 * non-shooters (both of the two; a shooter beside him plays off the ball). 0 = off.
 */
const ORG_DUP = 10;
// 2026-11-27 (`ORG_FROM`, the user: "25%?"): the second passer's AST% where the cost starts (full 10 points on).
const ORG_FROM = 30;
const ORG_STAIR = 1;
const ORG3_FROM = 25;
const ORG4_FROM = 20;
const ORG_STAIR_PERIM = true;
export function orgDupCost(five: PlayerSpan[]): number {
  if (!ORG_DUP || five.length < 2) return 0;
  const pas = five.map((p) => ({ a: astPctForSpan(p), sp: computeSpacing(p) })).sort((x, y) => y.a - x.a);
  const pair = Math.max(0, Math.min(1, (pas[1].a - ORG_FROM) / 10));
  // Both must be poor shooters: if one shoots, he plays off the ball (spacing 85 → none, 60 → full).
  const nonShoot = (x: { sp: number }) => Math.max(0, Math.min(1, (85 - x.sp) / 25));
  // 2026-11-27 (`ORG_STAIR`, the user: "gdzie kucharek sześć…" — each further organiser crowds the others at a
  // lower bar): the third passer costs from `ORG3_FROM`% and the fourth from `ORG4_FROM`%, `ORG_STAIR` ORtg per 5
  // points, at most 2 each. Real units 2013-14 on read the third at −0.9 (20-25%) / −1.2 (25%+, 7 units). 0 = off.
  // `ORG_STAIR_PERIM=1` (the user: a passing big works from the elbow, not in the guards' way): the staircase
  // ranks the perimeter passers only (PG, SG, SF, and a PF who handles like a wing — LeBron 2011-14); a center is never one
  // of the extra cooks.
  const st = ORG_STAIR_PERIM ? five.filter((p) => p.primaryPosition !== 'C' && !(p.primaryPosition === 'PF' && (skill(p, 'handling') ?? 0) < 85)).map((p) => astPctForSpan(p)).sort((x, y) => y - x) : pas.map((x) => x.a);
  const stair = ORG_STAIR ? Math.min(2, (ORG_STAIR * Math.max(0, (st[2] ?? 0) - ORG3_FROM)) / 5) + Math.min(2, (ORG_STAIR * Math.max(0, (st[3] ?? 0) - ORG4_FROM)) / 5) : 0;
  return ORG_DUP * pair * Math.min(nonShoot(pas[0]), nonShoot(pas[1])) + stair;
}
export function orgDupAdjustment(team: Team): number {
  if (!ORG_DUP) return 0;
  return -orgDupCost(primaryStarters(team).map((s) => s.player)) * BALL_HANDLER_OVERALL_PER_ORTG;
}
/**
 * 2026-11-11, the audit (the user: "ławka z 4 solidnych graczy jest gorzej oceniana niż 3 lepszych +
 * ktoś kto nie gra"): `benchDepthScore` reads only the reserves who play, so the last man on the
 * bench was invisible. The card number of the weakest reserve (playing or not), at `per` Overall a
 * point around the drafted teams' typical one (`ref`, so the league's Overall stays put). Measured:
 * real SRS r 0.8237 -> 0.8269, the game's judge 0.8082 -> 0.8106 — the only bench change that
 * raised both (more bench weight overall: real up, game down; crediting a sitting player's number
 * directly: game 0.81 -> 0.78). Needs a real bench (`minBench`), so a starters-only draft is untouched.
 */
const BENCH_FLOOR = {
  per: 0.05,
  ref: 41,
  minBench: 3,
};
// 2026-12-23 (the user: "tak", a star's backup at 10 minutes): how far a reserve sits under the rest of the bench counts by
// his minutes, in full from 14 on. Real teams the same (SRS r 0.887, forecast 0.704; without the term 0.885 / 0.699); a weak
// backup behind a gold card costs 3.6 wins instead of 4.1. 0 = whatever he plays.
const BENCH_FLOOR_MIN = Number(envVar('BENCH_FLOOR_MIN') ?? '14');
export function weakestReserveTalent(team: Team): number | null {
  const bench = benchWithMinutes(team);
  if (bench.length < BENCH_FLOOR.minBench) return null;
  const talent = bench.map(({ player }) => displayTalentForSpan(tierContextWithSixthMan(player)));
  if (!BENCH_FLOOR_MIN) return Math.min(...talent);
  return Math.min(...talent.map((t, i) => {
    const rest = talent.filter((_, j) => j !== i);
    const mean = rest.reduce((x, y) => x + y, 0) / rest.length;
    return t >= mean ? t : mean - (mean - t) * Math.min(1, bench[i].minutes / BENCH_FLOOR_MIN);
  }));
}
/**
 * 2026-11-11, the audit's decade drift (Eryk: "25-50% korekty"): holding Overall fixed, later
 * team-seasons underperform their SRS — the engine over-credits modern box stats (pace, 3s,
 * efficiency) relative to a team's standing in its own era. The full fit was -2.9 Overall a decade
 * (real SRS r 0.827 -> 0.854); a partial `ERA_PER_YEAR` of that, so modern teams come down and
 * 80s-90s teams up, without overshooting into old-timers-overrated. A team term, not a card change —
 * the draft board numbers stay put; the era discount lives in Overall (the whole-of-Siła-epoki card
 * version is post-launch). Centred on 2003 so the league's mean Overall barely moves.
 */
const ERA_PER_YEAR = -0.073;
const ERA_PIVOT = 2003;
// 2026-11-22 (ERA_ROT=1, the user: "liczone z ławkami czy bez?"): the mean year over the whole rotation by minutes.
// 2026-11-27 (the user: "Frazier też grał w szybkiej koszykówce"): the drift was fitted on 1973-74 on and read
// linearly back; `ERA_FLOOR` stops the lift growing before that year (0 = linear all the way back).
const ERA_FLOOR = 1980;
const eraYear = (y: number) => (ERA_FLOOR ? Math.max(ERA_FLOOR, y) : y);
// 2026-12-09 (`ERA_TEAM`, the user: "czy korekta ery powinna karać modern zespoły" — what if they played today): off.
// Without it series 0.5857 =, SRS 0.886 -> 0.883, prior 0.697 -> 0.693, pairs 53 =.
const ERA_TEAM = (envVar('ERA_TEAM') ?? '0') === '1';
export function eraAdjustment(team: Team): number {
  if (!ERA_TEAM) return 0;
  const years = primaryStarters(team).map((e) => eraYear(Number(e.player.spanLabel.slice(0, 4)) + 2)).filter((y) => Number.isFinite(y));
  if (!years.length) return 0;
  const mean = years.reduce((a, b) => a + b, 0) / years.length;
  return ERA_PER_YEAR * (mean - ERA_PIVOT);
}

/**
 * 2026-12-02 (`BENCH_MIN`, measurement; the user: "Splitter uzupełnia 30 minut"): a reserve costs by his minutes — each
 * reserve `BENCH_MIN` Overall points per TAL point under `BENCH_BAR`, at 24 minutes (scaled by his minutes).
 */
const BENCH_MIN = Number(envVar('BENCH_MIN') ?? '0');
const BENCH_BAR = Number(envVar('BENCH_BAR') ?? '76');
export function benchMinutesAdjustment(team: Team): number {
  if (!BENCH_MIN) return 0;
  const starters = new Set(primaryStarters(team).map((a) => a.player.id));
  const mins = new Map<string, { p: PlayerSpan; m: number }>();
  for (const a of allAssignments(team)) { if (starters.has(a.player.id) || a.minutes <= 0) continue; const e = mins.get(a.player.id) ?? { p: a.player, m: 0 }; e.m += a.minutes; mins.set(a.player.id, e); }
  let cost = 0;
  for (const { p, m } of mins.values()) cost += BENCH_MIN * (m / 24) * Math.max(0, BENCH_BAR - effectiveTalent(p));
  return -cost;
}

export function benchFloorAdjustment(team: Team): number {
  const weakest = weakestReserveTalent(team);
  return weakest === null ? 0 : BENCH_FLOOR.per * (weakest - BENCH_FLOOR.ref);
}

export function ballLoadAdjustment(team: Team): number {
  return Math.min(BALL_LOAD_TUNING.maxBonus, -BALL_LOAD_TUNING.perUsage * (topFiveUsageLoad(team) - BALL_LOAD_TUNING.ref));
}

/**
 * 2026-11-04, the user (Syracuse: Frazier, Wilt and Bird — "za dużo dziadków ... dużo niewiadomych";
 * "kara przy większym udziale zawodników"): before 1973-74 there is no BPM, no blocks and no
 * steals, so an old window's numbers are partly estimated. One such player is no risk; a team built
 * on several is. Measured on the bench leagues against the game's own mechanics (96 teams,
 * `scripts/_old.ts`): no old player +0.3 Overall over what the number said, one with 10+ minutes
 * -0.3, two -3.4. The cost starts past `from` of the minutes and grows `perShare` an Overall point
 * per 1.0 of the minutes beyond it, up to `max`.
 */
const DATA_CERTAINTY = { firstFullYear: 1973, from: 0.12, perShare: 16, max: 6, minPlayers: 2, playerMinutes: 10 };
const isPreBoxEra = (span: PlayerSpan): boolean => Number(span.spanLabel.slice(0, 4)) < DATA_CERTAINTY.firstFullYear;
function preBoxEraShare(team: Team): number {
  if (!team.rotation) return 0;
  let total = 0;
  let old = 0;
  for (const p of team.roster) {
    const minutes = totalMinutesForPlayer(team.rotation, p.id);
    total += minutes;
    if (isPreBoxEra(p)) old += minutes;
  }
  return total > 0 ? old / total : 0;
}
/** 2026-11-04, the user ("procent od minimum dwóch graczy"): one old window is no risk (measured
 * -0.3), so the cost needs `minPlayers` of them at `playerMinutes`+ minutes. */
function preBoxEraPlayers(team: Team): number {
  const rotation = team.rotation;
  if (!rotation) return 0;
  return team.roster.filter((p) => isPreBoxEra(p) && totalMinutesForPlayer(rotation, p.id) >= DATA_CERTAINTY.playerMinutes).length;
}
export function dataCertaintyAdjustment(team: Team): number {
  if (preBoxEraPlayers(team) < DATA_CERTAINTY.minPlayers) return 0;
  return -Math.min(DATA_CERTAINTY.max, Math.max(0, preBoxEraShare(team) - DATA_CERTAINTY.from) * DATA_CERTAINTY.perShare);
}

/** 2026-11-05, the night session (the user: "czy powinno też liczyć ławkę"): the five the bench puts
 * on the floor — each slot's busiest backup first. Fit blends it in by the bench's share of the
 * minutes (SRS 0.816 -> 0.822, game 0.795 -> 0.805 on top of the pruned Fit); Offense was measured the
 * same way and added nothing, so `SC_BENCH=fo` only for measurement. */
function secondUnit(team: Team): Team | null {
  if (!team.rotation) return null;
  const slots = Object.fromEntries(
    Object.entries(team.rotation.slots).map(([slot, rows]) => {
      const backup = rows.slice(1).filter((r) => r.minutes > 0).sort((a, b) => b.minutes - a.minutes)[0];
      return [slot, backup ? [backup, ...rows.filter((r) => r !== backup)] : rows];
    }),
  ) as typeof team.rotation.slots;
  return { ...team, rotation: { ...team.rotation, slots } };
}
/** The share of the spacing bottleneck the second unit pays (`U2_BOTTLENECK`, measurement). */
const U2_BOTTLENECK = 1;
// 2026-12-02 (`SC_BENCH` env, measurement; the user: LeBron at PF, a classic PF behind him for 16 minutes): 'fo' also
// reads the Offense with each backup beside the four starters (`staggeredOffense`), so a backup who breaks the system costs.
const SC_BENCH = envVar('SC_BENCH') ?? 'f';
/** 2026-11-06 (on by default; `STAGGER=0` for the all-backups unit): the bench as it really comes in — each slot's backup beside the four
 * starters, weighted by his minutes there — instead of all five backups at once. */
const STAGGER = true;
function staggeredFit(team: Team, starters: number): number {
  if (!team.rotation) return starters;
  let total = 0;
  let sum = 0;
  for (const [slot, rows] of Object.entries(team.rotation.slots)) {
    for (const r of rows.slice(1)) {
      if (r.minutes <= 0) continue;
      const slots = { ...team.rotation.slots, [slot]: [r, ...rows.filter((x) => x !== r)] } as typeof team.rotation.slots;
      sum += r.minutes * fitScore({ ...team, rotation: { ...team.rotation, slots } }).score;
      total += r.minutes;
    }
  }
  const benchMinutes = Math.min(total, 240);
  return total > 0 ? ((240 - benchMinutes) * starters + benchMinutes * (sum / total)) / 240 : starters;
}
function staggeredOffense(team: Team, starters: number): number {
  if (!team.rotation) return starters;
  let total = 0;
  let sum = 0;
  for (const [slot, rows] of Object.entries(team.rotation.slots)) {
    for (const r of rows.slice(1)) {
      if (r.minutes <= 0) continue;
      const slots = { ...team.rotation.slots, [slot]: [r, ...rows.filter((x) => x !== r)] } as typeof team.rotation.slots;
      sum += r.minutes * offenseScore({ ...team, id: `${team.id}|s${slot}${r.playerId}`, rotation: { ...team.rotation, slots } });
      total += r.minutes;
    }
  }
  const benchMinutes = Math.min(total, 240);
  return total > 0 ? ((240 - benchMinutes) * starters + benchMinutes * (sum / total)) / 240 : starters;
}
function benchShare(team: Team): number {
  if (!team.rotation) return 0;
  let bench = 0;
  for (const rows of Object.values(team.rotation.slots)) for (const r of rows.slice(1)) bench += r.minutes;
  return Math.min(0.4, bench / 240);
}

// 2026-11-26 (`HUNT_W`, Overall points per point of Fit's hunt resistance, 0 = off; the user: measure RS and
// playoffs, rate for the playoffs): a rotation with a defender to hunt won fewer real playoff series than its Overall
// said (reports/realism.txt). 0.3 took the 317 real playoff teams 0.550 -> 0.565 and real SRS 0.873 -> 0.875.
// Around `HUNT_REF` (a drafted five's typical reading), so the drafted field keeps its level.
const HUNT_W = Number(envVar('HUNT_W') ?? '0.15');
/**
 * 2026-12-02 (`ORG_EFF` 0.4 at `ORG_BAR` 5, on: series 0.5631 → 0.5654, prior 0.684 → 0.690, SRS 0.878 → 0.877, fives/pairs unchanged; the user: "PG który rzuca 51% TS nie powinien być startowym rozgrywającym w all-time
 * fantasy … nie jest w stanie być organizatorem ataku wymaganym na tym poziomie" — Blaylock vs Porter): the starter who
 * runs the offense (most assists a game) costs `ORG_EFF` Overall points per TS point under `ORG_BAR` over his position's era line.
 */
const ORG_EFF = Number(envVar('ORG_EFF') ?? '0.4');
/** The bar sits `ORG_BAR` TS points over the era line: an all-time five's organiser is above average, not average. */
const ORG_BAR = Number(envVar('ORG_BAR') ?? '5');
const ORG_ALL = Number(envVar('ORG_ALL') ?? '0');
function organiserEfficiencyCost(team: Team): number {
  const five = primaryStarters(team).map((a) => a.player);
  if (five.length === 0) return 0;
  // `ORG_ALL` (measurement; the user: "nie tylko PG ale każdą pozycję"): every starter under the bar costs too, by his
  // shots (FGA / 15), `ORG_ALL` points per TS point.
  const all = ORG_ALL ? five.reduce((sum, p) => sum + ORG_ALL * (p.fga / 15) * Math.max(0, ORG_BAR - (p.box.tsPct - positionAdjustedTsBaseline(p.primaryPosition, p.fga, p.spanLabel)) * 100), 0) : 0;
  if (!ORG_EFF) return all;
  const org = five.reduce((a, b) => (b.box.apg > a.box.apg ? b : a));
  const rel = org.box.tsPct - positionAdjustedTsBaseline(org.primaryPosition, org.fga, org.spanLabel);
  return all + ORG_EFF * Math.max(0, ORG_BAR - rel * 100);
}
const HUNT_REF = 90;
/** The weak-link hunt term of Overall (exported so testScoringLogic rebuilds Overall from the same parts). */
export function huntAdjustment(team: Team, fit0 = fitScore(team)): number {
  return HUNT_W * (fit0.components.huntResistance + RIM_HUNT * Math.min(1, rimLiftK(team)) * (100 - fit0.components.huntResistance) - HUNT_REF);
}
/**
 * 2026-12-02 (`USE_SHARE`, measurement; the user: Harden with Kareem — "jeden albo drugi zabiera sobie posiadania"; real
 * 1998-2026 teams with two starters at usage demand 0.5+ played 0.7 net under the engine's read, 36 teams): every
 * starter past the heaviest one costs `USE_SHARE` Overall points per 0.1 of usage demand over `USE_SHARE_FROM`.
 */
const USE_SHARE = Number(envVar('USE_SHARE') ?? '0');
const USE_SHARE_FROM = Number(envVar('USE_SHARE_FROM') ?? '0.45');
/** How much of the ball a player needs, less what he does without it. */
export const ballNeed = (p: PlayerSpan): number => offBallDiscounted(p, dataUsageDemand(p) ?? 0);
/** The ball needed past the heaviest user, in 0.1s over `USE_SHARE_FROM` (`USE_SHARE` and the season matchups read it). */
export const sharedBall = (needs: number[]): number => [...needs].sort((a, b) => b - a).slice(1).reduce((sum, u) => sum + Math.max(0, u - USE_SHARE_FROM) * 10, 0);
/** The starters who take the ball from each other, the one who needs it most first. */
export function ballSharers(team: Team): PlayerSpan[] {
  const [first, ...rest] = primaryStarters(team).map((a) => ({ p: a.player, need: ballNeed(a.player) })).sort((a, b) => b.need - a.need), more = rest.filter((x) => x.need > USE_SHARE_FROM);
  return first && more.length ? [first, ...more].map((x) => x.p) : [];
}
export const sharedBallLoad = (team: Team): number => sharedBall(primaryStarters(team).map((a) => ballNeed(a.player)));
/**
 * 2026-12-02 (the user: Harden with Kareem): two stars on one ball cost over a regular season (real 1998-2026: -0.7 net), not in the
 * playoffs, where the series judge reads no such cost. Overall points a unit of `sharedBallLoad`.
 */
const USE_SHARE_SEASON = Number(envVar('USE_SHARE_SEASON') ?? '1');
export const seasonBallLoad = (team: Team): number => (USE_SHARE_SEASON ? USE_SHARE_SEASON * sharedBallLoad(team) : 0);
function sharedBallCost(team: Team): number {
  return USE_SHARE ? USE_SHARE * sharedBallLoad(team) : 0;
}
const TRAITS_ON = true;
const OVR_DROP = new Set((envVar('OVR_DROP') ?? '').split(',').filter(Boolean));
const POS_REQ = Number(envVar('POS_REQ') ?? '0');
export function positionGaps(team: Team): number {
  return STARTER_SLOTS.filter((sl) => team.roster.filter((p) => p.primaryPosition === sl || positionFitMultiplier(p, sl) >= 0.9).length < 2).length;
}
/**
 * 2026-12-31 (the user, John Stockton for Chauncey Billups took 7.6 off a team, Dwyane Wade for Eddie Jones 8.8): the terms
 * in `BALL_TERMS` all say one thing, two men need the same ball, and they added up. Past `from` Overall points together they
 * count `keep`. 600 real teams read the same with it (SRS r 0.902, forecast 0.725, playoff series 0.617).
 */
const BALL_EASE = { from: Number(envVar('BALL_FROM') ?? '2'), keep: Number(envVar('BALL_KEEP') ?? '0.3') };
const BALL_TERMS = (envVar('BALL_TERMS') ?? 'orgDup,helio').split(',');
export const easedBall = (cost: number): number => (cost <= BALL_EASE.from ? cost : BALL_EASE.from + (cost - BALL_EASE.from) * BALL_EASE.keep);
function easeBall(adj: [string, number][]): void {
  const mine = adj.filter(([name, v]) => BALL_TERMS.includes(name) && v < 0), cost = -mine.reduce((sum, [, v]) => sum + v, 0);
  if (cost > BALL_EASE.from) for (const a of mine) a[1] *= easedBall(cost) / cost;
}
const SCORE_V2 = envVar('SCORE_V2') === '1'; // the simple team score (scoringV2.ts) as Overall
const SC_DUMP = envVar('SC_DUMP') === '1'; // diagnosis only: expose the score's parts
const teamScores = perTeam<ScoreBreakdown>();
export function scoreTeam(team: Team): ScoreBreakdown {
  return teamScores(team, workOutScore);
}
function workOutScore(team: Team): ScoreBreakdown {
  const talent = talentScore(team);
  const benchDepth = benchDepthScore(team);
  const unit2 = SC_BENCH ? secondUnit(team) : null;
  const share = unit2 ? benchShare(team) : 0;
  const offense = unit2 && SC_BENCH.includes('o') ? Math.round(STAGGER ? staggeredOffense(team, offenseScore(team)) : (1 - share) * offenseScore(team) + share * offenseScore(unit2)) : offenseScore(team);
  const defense = defenseScore(team);
  const spacing = spacingScore(team);
  const fit0 = fitScore(team);
  let fit = unit2 && SC_BENCH.includes('f')
    ? { ...fit0, score: Math.round(STAGGER ? staggeredFit(team, fit0.score) : (1 - share) * fit0.score + share * fitScore(unit2, { bottleneckScale: U2_BOTTLENECK }).score) }
    : fit0;
  // 2026-11-11: the traits' FIT (`traits.ts`: a veteran or a microwave off the bench, glue guys).
  const traitFit = TRAITS_ON ? traitFitBonus(team).fit : 0;
  if (traitFit) fit = { ...fit, score: Math.min(100, fit.score + traitFit) };
  const rotation = rotationScore(team);
  // 2026-11-25 (`OVR_DROP`, comma list, measurement only): leave out the named Overall terms.
  const d = (name: string, f: () => number) => (OVR_DROP.has(name) ? 0 : f());
  // 2026-12-04 (`OVR_MULT`, measurement; the user: "ocena całości mnożona przez fit" — with stacked fives and benches the
  // fit should decide): the core blends from quality + fit (0) to quality × fit / `OVR_MULT_REF` (1).
  const talents = talentPoints(team, talent, benchDepth), shares = team.roster.length <= 5 ? FIVE_FIT : TEN_FIT;
  const qualityPart = (talents.starters + talents.bench) / QUALITY_FIT_SPLIT;
  const fitPart = teamFitCompositeScore(fit.score, offense, defense, shares);
  const additiveCore = qualityPart * QUALITY_FIT_SPLIT + fitPart * (1 - QUALITY_FIT_SPLIT);
  const core = OVR_MULT ? (1 - OVR_MULT) * additiveCore + OVR_MULT * (qualityPart * fitPart / OVR_MULT_REF) : additiveCore;
  // The adjustments past the core, each computed once, summed in the same order as before (2026-12-10, the score groups).
  const adj: [string, number][] = [
    ['ballLoad', SC_DROP === 'ballLoad' ? 0 : d('ballLoad', () => ballLoadAdjustment(team))],
    // 2026-10-15: how much the players lift their teammates' shooting (teammateLift.ts).
    ['lift', d('lift', () => liftAdjustment(team))],
    ['creator', creatorAdjustment(team)],
    ['arch', d('arch', () => archetypeAdjustment(team))],
    ['defStack', d('defStack', () => defensiveStackAdjustment(team))],
    ['star', d('star', () => starAdjustment(team) * (STAR_FIT ? Math.max(0, Math.min(2, 1 + (STAR_FIT * (fitPart - OVR_MULT_REF)) / 10)) : 1))],
    // 2026-10-28, step 6.2: a second player holding the ball (ballHandling.ts).
    ['handler', SC_DROP === 'handler' ? 0 : d('handler', () => ballHandlerAdjustment(team))],
    ['certainty', SC_DROP === 'certainty' ? 0 : d('certainty', () => dataCertaintyAdjustment(team))],
    // 2026-11-06: starters who really played (and won) together (chemistry.ts).
    ['chem', d('chem', () => chemistryAdjustment(team))],
    // 2026-11-06: two players who live on the ball, the second one poor without it (heliocentric.ts).
    ['helio', d('helio', () => heliocentricAdjustment(team))],
    // 2026-11-11: the weakest reserve's card number (see BENCH_FLOOR).
    ['benchFloor', d('benchFloor', () => benchFloorAdjustment(team))],
    // 2026-11-11: partial decade-drift correction (see ERA_PER_YEAR).
    ['era', d('era', () => eraAdjustment(team))],
    // 2026-11-18: the user's review rules (reviewRules.ts).
    ['review', d('review', () => reviewAdjustment(primaryStarters(team).map((a) => a.player)))],
    // 2026-11-19: the second unit's offense (see BENCH_OFF).
    ['benchOff', d('benchOff', () => benchOffenseAdjustment(team))],
    ['benchRole', d('benchRole', () => benchRoleAdjustment(team))],
    ['benchMin', d('benchMin', () => benchMinutesAdjustment(team))],
    ['orgDup', d('orgDup', () => orgDupAdjustment(team))],
    // 2026-12-09 (`RIM_HUNT`, measurement; the user: "żeby RIM_LIFT zmniejszał karę za polowanie"): elite bigs close up to
    // `RIM_HUNT` of the gap between the hunt resistance and 100.
    ['hunt', d('hunt', () => huntAdjustment(team, fit0))],
    // 2026-12-02 (`ORG_EFF`, measurement): the five's organiser shooting under his era's line.
    ['orgEff', -d('orgEff', () => organiserEfficiencyCost(team))],
    // 2026-12-02 (`USE_SHARE`, measurement): two high-usage stars share one ball.
    ['useShare', -d('useShare', () => sharedBallCost(team))],
    // 2026-12-16 (`POS_REQ`, the user: the league optimisation's best team had one player who could play centre): each position
    // a rotation cannot cover with two players who really play it (fit 0.9+) costs `POS_REQ` Overall.
    // 2026-12-22 (the user: AI teams draft too little spacing): Overall points per 10 points of team spacing past
    // `SPC_MID`, on top of the spacing already inside Offense (residual measured on 600 real teams, _groupjudge.ts).
    ['spcAdj', d('spcAdj', () => SPC_ADJ * (spacingScore(team) - SPC_MID) / 10)],
    ['posReq', POS_REQ ? -POS_REQ * positionGaps(team) : 0],
  ];
  easeBall(adj);
  let overallExact = core;
  if (SCORE_V2) { overallExact = scoreV2(team); for (const a of adj) a[1] = 0; }
  if (SC_DUMP) (globalThis as any).__scDump = { quality: qualityPart, fitPart, adj };
  for (const [, v] of adj) overallExact += v;
  const groups = scoreGroups(talents, fit.score, offense, defense, shares, adj);
  const overall = Math.round(overallExact);
  const certainty = dataCertaintyAdjustment(team);
  const certaintyNotes =
    certainty <= -0.5
      ? [`${Math.round(preBoxEraShare(team) * 100)}% of the minutes go to players from before 1973-74, whose numbers are partly estimated: no blocks, steals or BPM (${certainty.toFixed(1)}).`]
      : [];
  return {
    talentScore: talent,
    benchDepthScore: benchDepth,
    offenseScore: offense,
    defenseScore: defense,
    spacingScore: spacing,
    sizeCoverage: fit0.components.sizeCoverage,
    fitScore: fit.score,
    rotationScore: rotation.score,
    overall,
    overallExact,
    groups,
    notes: [...fit.notes, ...rotation.notes, ...certaintyNotes],
  };
}

/**
 * 2026-12-11 (`SPC_REL`, measurement; the user's draft: San Jose, spacing 28 in a league at ~60, rated 1st and 11th in the
 * season): Overall points per 10 points of team spacing under the league's median. Real teams 2014+ (scripts/_spcreal.ts):
 * +0.11 SRS per 10 points against the season median beyond Overall, ~0.46 Overall points. Read against the league, not a
 * fixed bar — a 28 was an ordinary 2000s team.
 */
export const SPC_REL = Number(envVar('SPC_REL') ?? '4');
// `SPC_REL_GAP`: only the spacing past this many points under the median costs (real playoff teams 1997+, scripts/_spcpo.ts:
// 20+ under won 0.19 series fewer than their Overall rank said, n 18; within ±10 +0.05).
const SPC_REL_GAP = Number(envVar('SPC_REL_GAP') ?? '20');
export function spacingLeagueCost(spacing: number, median: number): number {
  return SPC_REL * Math.max(0, median - SPC_REL_GAP - spacing) / 10;
}
export function leagueSpacingMedian(spacings: number[]): number {
  const v = [...spacings].sort((a, b) => a - b);
  return v.length ? (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2 : 0;
}
/**
 * 2026-12-11 (`REL_SIZE_K` / `REL_WEAK_K` / `REL_BENCH_K`, measurement; the user: what else read against the league's median
 * helps — scripts/_medscan.ts, 527 real teams 1997+, 1.5 sd under the season median beyond Overall: size coverage −0.58 SRS
 * and −0.54 series, the weakest starter's TAL −1.07 SRS, the bench's minutes-weighted TAL −0.70 SRS): Overall points per sd
 * under the league's median past `REL_GAP` sd.
 */
const REL_K = { size: Number(envVar('REL_SIZE_K') ?? '2') /* 2026-12-16: 4 -> 2 (the user) */, weak: Number(envVar('REL_WEAK_K') ?? '0'), bench: Number(envVar('REL_BENCH_K') ?? '0') };
const REL_SD = { size: 7.51, weak: 10.96, bench: 6.77 };
// 2026-12-11 (`REL_USG_K`, measurement; the user: Spokane — Harden, Pierce, Payton beside Shaq): the two highest usage rates in
// the five OVER the league's median (scripts/_ball.ts, 527 real teams 1997+: top fifth −0.36 SRS beyond Overall, playoffs
// +0.22). A window without usage data (before 1996-97) reads 0.10 + 0.010 × FGA (r 0.87 over 7177 windows with both).
const REL_USG_K = Number(envVar('REL_USG_K') ?? '0');
const REL_USG_SD = Number(envVar('REL_USG_SD') ?? '0.05');
const REL_USG_GAP = Number(envVar('REL_USG_GAP') ?? '0.5');
const REL_GAP = Number(envVar('REL_GAP') ?? '0.5');
export const REL_ON = REL_K.size || REL_K.weak || REL_K.bench || REL_USG_K;
export type RelFeatures = { size: number; weak: number; bench: number; usg?: number };
/** The starting five's two highest usage rates, summed (a window without usage data: 0.10 + 0.010 × FGA). */
export function topTwoUsage(team: Team): number {
  return primaryStarters(team).map((a) => usageForSpan(a.player)?.usgPct ?? 0.1 + 0.01 * a.player.fga).sort((a, b) => b - a).slice(0, 2).reduce((a, c) => a + c, 0);
}
export function relFeatures(team: Team, scored?: ScoreBreakdown): RelFeatures {
  const st = primaryStarters(team).map((a) => a.player);
  const bench = allAssignments(team).filter((a) => !st.some((p) => p.id === a.player.id));
  const bm = bench.reduce((s, a) => s + a.minutes, 0);
  return {
    size: scored?.sizeCoverage ?? fitScore(team).components.sizeCoverage ?? 0,
    weak: Math.min(...st.map((p) => effectiveTalent(p))),
    bench: bm ? bench.reduce((s, a) => s + a.minutes * effectiveTalent(a.player), 0) / bm : 0,
    usg: REL_USG_K ? topTwoUsage(team) : undefined,
  };
}
export function relMedians(fs: RelFeatures[]): RelFeatures {
  const u = fs.map((f) => f.usg).filter((v): v is number => v !== undefined);
  return { size: leagueSpacingMedian(fs.map((f) => f.size)), weak: leagueSpacingMedian(fs.map((f) => f.weak)), bench: leagueSpacingMedian(fs.map((f) => f.bench)), usg: u.length >= 4 ? leagueSpacingMedian(u) : undefined };
}
export function relCost(f: RelFeatures, med: RelFeatures): number {
  let c = 0;
  for (const k of ['size', 'weak', 'bench'] as const) if (REL_K[k]) c += REL_K[k] * Math.max(0, (med[k] - f[k]) / REL_SD[k] - REL_GAP);
  if (REL_USG_K && f.usg !== undefined && med.usg !== undefined) c += REL_USG_K * Math.max(0, (f.usg - med.usg) / REL_USG_SD - REL_USG_GAP);
  return c;
}
/** What a team pays, in Overall points, for how it stands next to its league: too small, too little shooting, and more men who need the ball than usual (under zero: fewer). */
export interface LeagueCosts { size: number; spacing: number; ball: number }
/** 2026-12-31, as `BALL_EASE`: one swap could take the shooting, the ball and the size cost at once (Dwyane Wade for Vince Carter 6.5). Past `from` together they count `keep`. */
const LEAGUE_EASE = { from: Number(envVar('LEAGUE_FROM') ?? '3'), keep: Number(envVar('LEAGUE_KEEP') ?? '0.5') };
function easeLeague(c: LeagueCosts): LeagueCosts {
  const cost = c.size + c.spacing + Math.max(0, c.ball);
  if (cost <= LEAGUE_EASE.from) return c;
  const share = (LEAGUE_EASE.from + (cost - LEAGUE_EASE.from) * LEAGUE_EASE.keep) / cost;
  return { size: c.size * share, spacing: c.spacing * share, ball: c.ball > 0 ? c.ball * share : c.ball };
}
const COST_OF: Record<keyof LeagueCosts, ScoreGroup> = { size: 'defense', spacing: 'offense', ball: 'chemistry' };
/** 2026-12-30: worked out in one place for the shown Overall and for every game (`matchup.ts`), so the season is played on the rating you see. */
export function leagueCosts(teams: Team[]): LeagueCosts[] {
  const scored = teams.map(scoreTeam), fs = teams.map((t, i) => relFeatures(t, scored[i])), med = relMedians(fs);
  const spacing = leagueSpacingMedian(scored.map((b) => b.spacingScore)), loads = teams.map(seasonBallLoad), ball = leagueSpacingMedian(loads);
  return teams.map((_, i) => easeLeague({ size: REL_ON ? relCost(fs[i], med) : 0, spacing: SPC_REL ? spacingLeagueCost(scored[i].spacingScore, spacing) : 0, ball: loads[i] - ball }));
}
/** The same before the league is known, for a rival judging a ten he could still draft: next to the usual league (the medians of four drafts). */
const USUAL_LEAGUE = { size: 70, spacing: 57 };
export function usualCosts(team: Team, scored: ScoreBreakdown): number {
  const c = easeLeague({ size: relCost(relFeatures(team, scored), { size: USUAL_LEAGUE.size, weak: 0, bench: 0 }), spacing: spacingLeagueCost(scored.spacingScore, USUAL_LEAGUE.spacing), ball: seasonBallLoad(team) });
  return c.size + c.spacing + c.ball;
}
export function rankTeams(teams: Team[]): { team: Team; breakdown: ScoreBreakdown; rank: number }[] {
  const costs = leagueCosts(teams);
  const scored = teams.map((team, i) => {
    const b = scoreTeam(team), league = costs[i];
    const overallExact = b.overallExact - league.size - league.spacing - league.ball;
    const groups = b.groups && ({ ...b.groups } as ScoreGroups);
    if (groups) for (const k of ['size', 'spacing', 'ball'] as const) {
      const g = groups[COST_OF[k]], points = g.points - league[k];
      groups[COST_OF[k]] = { ...g, points, score: g.weight > 0 ? points / g.weight : 0 };
    }
    return { team, breakdown: { ...b, overallExact, overall: Math.round(overallExact), groups, league } };
  });
  // 2026-09-30, engine calibration session 1 (two teams at 83 held 33% and 19% title odds): ties
  // on the rounded number used to fall back to list order, which also decided the bracket seed.
  scored.sort((a, b) => b.breakdown.overallExact - a.breakdown.overallExact);
  return scored.map((entry, index) => ({ ...entry, rank: index + 1 }));
}

/**
 * 2026-11-28 (the user: "pasek z odcinkami… pokazuje dlaczego taki wynik"): Offense and Defense split into the
 * parts the score is really built from, in score points that add up exactly to the shown number. Every
 * adjustment (floors, style bonuses, penalties, glass, the real-team residual, the knee) is its own signed
 * part on the final scale; what is left is the blend itself, shared among its inputs by weight × value.
 */
export interface ScorePart { key: string; label: string; points: number }
function shareBase(base: number, inputs: { key: string; label: string; w: number }[]): ScorePart[] {
  const total = inputs.reduce((s, x) => s + Math.max(0, x.w), 0);
  return inputs.map((x) => ({ key: x.key, label: x.label, points: total > 0 ? (base * Math.max(0, x.w)) / total : 0 }));
}
function finishParts(score: number, base: { key: string; label: string; w: number }[], adj: ScorePart[]): ScorePart[] {
  const kept = adj.filter((a) => Math.abs(a.points) >= 0.05);
  const rest = score - kept.reduce((s, a) => s + a.points, 0);
  return [...shareBase(rest, base), ...kept];
}
export function offenseParts(team: Team): ScorePart[] {
  const c = offenseScoreComponents(team);
  const k = DEFENSE_SD / OFFENSE_RAW_SD;
  const rawBlend =
    c.otal * OFFENSE_OTAL_BLEND_WEIGHT + (c.spacing + c.engineSpacingCover + c.interiorSpacingCover) * OFFENSE_SPACING_BLEND_WEIGHT +
    c.playmaking * OFFENSE_PLAYMAKING_BLEND_WEIGHT + c.mismatchStructure * OFFENSE_MISMATCH_STRUCTURE_BLEND_WEIGHT;
  const blended = Math.max(0, Math.min(OFFENSE_RAW_TOP, rawBlend));
  const weak = weakOffensiveStarterPenalty(team) * OFF_WEAK;
  const capped = Math.max(0, blended - weak);
  const raw0 = capped;
  const starO = Math.max(0, ...primaryStarters(team).map((e) => teamOffensiveTalent(e.player)));
  const raw1 = raw0 + OFF_FLOOR_W * Math.max(0, 0.9 * starO - raw0);
  const topO = primaryStarters(team).map((e) => teamOffensiveTalent(e.player)).sort((a, b) => b - a);
  const pairO = topO[1] >= 88 ? (topO[0] + topO[1]) / 2 : 0;
  const five = primaryStarters(team).map((e) => e.player);
  const pair = OFF_PAIR_W * Math.max(0, 0.9 * pairO - raw1);
  const styles: [string, string, number][] = [
    ['motion', 'Motion offense', motionOffense(five).points], ['insideOut', 'Inside-out', insideOutOffense(five).points],
    ['helio', 'One engine, shooters around', helioOffense(five).points], ['pnr', 'Pick-and-roll duo', pnrOffense(five).points],
    ['showtime', 'Showtime', showtimeOffense(five).points], ['iso', 'Isolation scorer', isoOffense(five).points],
    ['twoPost', 'Two post players crowd the paint', twoPostOffense(five)],
  ];
  const score = offenseScoreBreakdown(team).score;
  const adj: ScorePart[] = [
    { key: 'weak', label: 'A weak offensive starter', points: -k * (blended - capped) },
    { key: 'floor', label: 'Star scorer floor', points: k * (raw1 - capped) },
    { key: 'pair', label: 'Two elite scorers', points: k * pair },
    ...styles.map(([key, label, p]) => ({ key, label, points: k * p })),
    { key: 'glass', label: 'Offensive rebounding', points: teamGlass(team).offensePoints * OFFENSIVE_GLASS_SHARE },
    { key: 'real', label: 'Real-team results', points: realResidualPoints(allAssignments(team), 'offense') },
  ];
  return finishParts(score, [
    { key: 'otal', label: 'Offensive talent', w: c.otal * OFFENSE_OTAL_BLEND_WEIGHT },
    { key: 'playmaking', label: 'Playmaking', w: c.playmaking * OFFENSE_PLAYMAKING_BLEND_WEIGHT },
    { key: 'spacing', label: 'Spacing', w: (c.spacing + c.engineSpacingCover + c.interiorSpacingCover) * OFFENSE_SPACING_BLEND_WEIGHT },
    { key: 'mismatch', label: 'Pick-and-roll & mismatches', w: c.mismatchStructure * OFFENSE_MISMATCH_STRUCTURE_BLEND_WEIGHT },
  ], adj);
}
// What the best defenses lose to `applyDefenseKnee` is part of their talent's points (2026-12-29, the user took it for a penalty).
export function defenseParts(team: Team): ScorePart[] {
  const k = DEFENSE_SD / DEFENSE_RAW_SD;
  const hunt = DEF_PARTS.hunt ? defensiveHuntability(team).penalty : 0;
  const style = defenseStyleBonus(primaryStarters(team).map((a) => a.player));
  const score = defenseScore(team);
  return finishParts(score, [{ key: 'dtal', label: 'Defensive talent', w: 1 }], [
    { key: 'hunt', label: 'A defender to hunt', points: -k * hunt },
    { key: 'style', label: 'Defensive scheme', points: k * style },
    { key: 'glass', label: 'Defensive rebounding & fouls', points: DEF_PARTS.glass ? teamGlass(team).defensePoints : 0 },
    { key: 'real', label: 'Real-team results', points: realResidualPoints(allAssignments(team), 'defense') },
  ]);
}
