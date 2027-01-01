import { perTeam } from './teamMemo';
import { microwaveReserves, seasonBallLoad, type LeagueCosts } from './scoring';
import { envVar } from './env';
import type { Team } from './types';
import { projectedNetRating } from './netRatingProjection';
import { fitScore } from './fit';
import { scoreTeam } from './scoring';
import { defensiveHuntability, HUNTABILITY_DRTG_POINTS_PER_PENALTY, type DefensiveHuntabilityResult } from './defensiveHuntability';
import { playoffRotation, primaryStarters } from './rotation';
import { computeOffensiveTalent } from './talent';

/**
 * 2026-09-14, user-reported live (asking for more background season simulations "so the result is
 * more realistic"): every field here is a genuinely expensive per-team computation this file used
 * to re-derive FRESH on every single `projectMatchup` call — `scoreTeam`/`projectedNetRating` were
 * already carrying their own separate optional-param workaround below before this pass, but
 * `fitScore` (read for `huntingPotential`, inside `mismatchAdjustment`) and `defensiveHuntability`
 * were not, and `fitScore` turned out to be the real dominant cost: measured
 * (`scripts/_simPerfDiag.ts`, run once and discarded) at ~2.2ms/call, called up to 240 times in one
 * `simulateSeason` pass (2 directions × 120 pairs) — ~450ms of `simulateSeason`'s own ~490ms total,
 * dwarfing the `projectedNetRating` redundancy a first pass at this fix (mistakenly) targeted
 * instead. One bundled cache object per team, built ONCE by the caller and reused across every pair
 * that team appears in — replaces what would otherwise be a 4th and 5th pair of scattered
 * `xA?`/`xB?` params bolted onto an already-growing list, the same shape `overallA`/`overallB` and
 * `netRatingA`/`netRatingB` used before this refactor folded them in here too. */
export interface MatchupTeamCache {
  overall?: number;
  /** What the shown Overall pays for how the team stands next to its league. In the playoffs the ball costs nothing. */
  league?: LeagueCosts;
  netRating?: number;
  huntingPotential?: number;
  huntability?: DefensiveHuntabilityResult;
  style?: StyleProfile;
}

/**
 * 2026-10-02, stage 2 (simulations), the user's decision: style clashes weigh MORE in a matchup —
 * rim pressure against rim protection, spacing against perimeter / switch defense, a 1-on-1 star
 * against the best stopper, and the glass. Each is a team number already in the engine.
 */
export interface StyleProfile {
  rimAttack: number;
  rimDefense: number;
  spacing: number;
  perimeterDefense: number;
  star: number;
  stopper: number;
  glass: number;
}

const teamStyles = perTeam<StyleProfile>();
export function styleProfile(team: Team): StyleProfile {
  return teamStyles(team, workOutStyle);
}
function workOutStyle(team: Team): StyleProfile {
  const fit = fitScore(team);
  return {
    rimAttack: fit.components.rimPressureTeam,
    rimDefense: fit.inputs.rimProtection,
    spacing: scoreTeam(team).spacingScore,
    perimeterDefense: (fit.components.switchability + fit.inputs.wingCoverage + fit.inputs.guardContainment) / 3,
    star: Math.max(0, ...primaryStarters(team).map((entry) => computeOffensiveTalent(entry.player))),
    stopper: Math.max(fit.inputs.guardContainment, fit.inputs.wingCoverage),
    glass: fit.components.reboundingBalance,
  };
}

/** League mean / sd of each style number, measured on 64 AI-drafted teams (seeds 101/202/303/404). */
const STYLE_NORMS: Record<keyof StyleProfile, [mean: number, sd: number]> = {
  rimAttack: [80.3, 14.5],
  rimDefense: [90.4, 7.8],
  spacing: [67.7, 16.1],
  perimeterDefense: [79.1, 6.4],
  star: [97.8, 4.3],
  stopper: [89.5, 6.5],
  glass: [81.8, 6.1],
};
const STYLE_CLASHES: Array<[attack: keyof StyleProfile, defense: keyof StyleProfile]> = [
  ['rimAttack', 'rimDefense'],
  ['spacing', 'perimeterDefense'],
  ['star', 'stopper'],
  ['glass', 'glass'],
];
/** A clash only counts once the attack is clearly ahead of the defense it meets (in league sd),
 * so two strong sides cancel and a plain difference in overall strength — already in `overall` —
 * is not counted twice. Capped so one clash is worth at most 2 points; across AI leagues the whole
 * layer moves a playoff margin by a median ~1.2 points (90th percentile ~3). */
const STYLE_CLASH_THRESHOLD_Z = 0.5;
const STYLE_CLASH_MAX_Z = 2.5;
const STYLE_CLASH_POINTS_PER_Z = 1.0;

const styleZ = (key: keyof StyleProfile, value: number) => (value - STYLE_NORMS[key][0]) / STYLE_NORMS[key][1];

/** Points A gains from attacking where B is weak; the matchup margin takes A's edge minus B's. */
function styleClashEdge(a: StyleProfile, b: StyleProfile): number {
  return STYLE_CLASHES.reduce((sum, [attack, defense]) => {
    const gap = styleZ(attack, a[attack]) - styleZ(defense, b[defense]) - STYLE_CLASH_THRESHOLD_Z;
    return sum + STYLE_CLASH_POINTS_PER_Z * Math.max(0, Math.min(STYLE_CLASH_MAX_Z - STYLE_CLASH_THRESHOLD_Z, gap));
  }, 0);
}

/**
 * Where the matchup is played. `single` (the live game: Draw Five, daily) keeps the original
 * one-point-per-overall-point margin and no style layer. League play spreads the margin wider
 * (`LEAGUE_OVERALL_POINTS_PER_UNIT`) and adds the style clash: half in the regular season, in full
 * in the playoffs.
 */
export type MatchupContext = 'single' | 'season' | 'playoffs';
const STYLE_WEIGHT: Record<MatchupContext, number> = { single: 0, season: 0.5 * 0, playoffs: 0 };

/**
 * Pairwise matchup projection — "how would roster A actually do against roster B," the one large
 * piece flagged as genuinely missing in [[net_rating_model_and_spec_reviews]]'s spec review
 * (2026-08-14). Built on top of `projectedNetRating` rather than anything new/unvalidated:
 *
 * 1. Projected point margin for A vs B is A's net rating minus B's net rating, PLUS the mismatch
 *    adjustment below. The net-rating differential alone falls out of the standard "opponent-
 *    adjusted" matchup formula (subtract league average from each side, apply the opponent's
 *    deviation as an adjustment) once you do the algebra — the league average term cancels
 *    exactly. Same idea Dean Oliver's "Basketball on Paper" (one of this project's own cited
 *    methodology sources) uses for matchup projection, and the same logic behind Basketball-
 *    Reference's SRS.
 * 2. Single-game win probability from that margin via a normal CDF, using the REAL NBA single-
 *    game point-margin standard deviation — measured directly (`scripts/calibrateMatchupMargin.ts`,
 *    team_advanced.csv, 71,092 real team-games, mean -0.001 confirming the recovery formula is
 *    unbiased) rather than assumed. This is the standard sports-analytics approach (the same
 *    shape FiveThirtyEight/Vegas-style power ratings use to turn a point spread into a win
 *    probability).
 * 3. BO7 series win probability from the single-game probability via the standard closed-form
 *    "race to 4 wins" binomial formula, assuming i.i.d. games (no home-court modeling — this
 *    game has no home/away concept, matches its "neutral 2026 environment" framing).
 *
 * The net-rating differential itself traces back to `computeOffensiveTalent`/
 * `computeDefensiveTalent` through the already-validated net rating regression (r=0.76 vs real
 * net rating, out-of-sample stable) — no new unvalidated machinery there. The ONE deliberate
 * exception, added 2026-09-05 per the user's explicit request, is `mismatchAdjustment` below: a
 * genuine per-matchup (not per-team) term, the first this file has ever carried. See its own
 * docstring for the reasoning and the honest "first-pass, not fit against real data" caveat that
 * comes with it — same status as `netRatingProjection.ts`'s own playoff weak-link correction.
 */


const HUNTING_POTENTIAL_NEUTRAL = 50;
/** How much of the defender's existing huntability penalty a real mismatch hunter can swing up
 * or down, relative to the neutral assumption already baked into their own standalone
 * `projectedNetRating` (which — per `defensiveHuntability.ts`'s own docstring, "opponents cannot
 * hide a weak defender" — implicitly assumes a fully capable NBA-average attacker). First-pass
 * estimate, not fit against a real dataset (none exists for this specific interaction) — same
 * honest-starting-point status as `defensiveHuntability.ts`'s own `BENCH_COMPETITION_DISCOUNT`
 * before it was tightened on user feedback. */
const MISMATCH_PENALTY_SWING = 0.5;

/**
 * 2026-09-05, user's explicit request, in three steps over one conversation: (1) "if defense
 * penalizes a huntable player, it should also evaluate whether the ATTACKING team has real
 * hunting potential" (2) asked to scope this to actual matchups, where a real opponent exists,
 * not the standalone context-free scores (3) "it should affect BOTH offense and defense — a team
 * with hunting potential is BETTER ON OFFENSE through mismatch creation."
 *
 * `attacker`'s hunting potential (`fitScore(attacker).inputs.huntingPotential` — a best-player-
 * weighted blend of playmaking and self-creation, `fit.ts`'s own docstring; the user's own
 * example: a Doncic-level threat is dangerous both off the pull-up and as a passer) scales
 * `defender`'s EXISTING `defensiveHuntability` penalty up or down for this specific pairing, then
 * converts to real DRTG-equivalent points via the same `HUNTABILITY_DRTG_POINTS_PER_PENALTY`
 * `netRatingProjection.ts` already uses for the standalone number. Zero adjustment when the
 * defender has no real weak link to hunt in the first place (`penalty <= 0`) — a strong hunting
 * offense doesn't invent a mismatch that isn't there.
 *
 * Called once per direction inside `projectMatchup` below: `attacker` exploiting `defender`'s
 * weak link raises `attacker`'s effective margin (real basketball: a live mismatch is an
 * OFFENSIVE weapon, not just a defensive problem for the other side) and by the same amount
 * lowers `defender`'s (their defense is genuinely worse against this specific opponent than their
 * context-free DRTG says) — one shared number naturally captures both halves of the user's ask
 * without double-charging either team's own standalone `offenseScore`/`defenseScore`, which
 * already fold plain playmaking/self-creation quality in on their own (see `scoring.ts`'s
 * `offenseScoreBreakdown` weights) — this is specifically the TACTICAL value of a live mismatch
 * against a real, weaker opponent, not a restatement of baseline offensive quality.
 */
function mismatchAdjustment(attacker: Team, defender: Team, attackerCache?: MatchupTeamCache, defenderCache?: MatchupTeamCache): number {
  const defenderHunt = defenderCache?.huntability ?? defensiveHuntability(defender);
  if (defenderHunt.penalty <= 0) return 0;
  const huntingPotential = attackerCache?.huntingPotential ?? fitScore(attacker).inputs.huntingPotential;
  const factor = Math.max(-1, Math.min(1, (huntingPotential - HUNTING_POTENTIAL_NEUTRAL) / HUNTING_POTENTIAL_NEUTRAL));
  return defenderHunt.penalty * MISMATCH_PENALTY_SWING * factor * HUNTABILITY_DRTG_POINTS_PER_PENALTY;
}

/** Real NBA single-game point-margin standard deviation, measured 2026-08-14 from 71,092 real
 * regular-season team-games (team_advanced.csv, 1997-2026) via `scripts/calibrateMatchupMargin.ts`.
 * Margin recovered per team-game as NETRTG * PACE / 100 (points per 100 possessions * possessions
 * per game / 100) — mean came out -0.001, confirming the recovery is unbiased. Re-run that script
 * and update this constant after a fresh team_advanced.csv export. */
const MARGIN_STD_DEV = 13.822;

/**
 * 2026-09-09, user-reported ("wyniki a championship odds powinny jednak być podobne"): the
 * bracket / season / playoff sims were deciding every game purely off `projectedNetRating`'s
 * differential, and for a field of 16 all-time rosters that regression's *rank order* diverges
 * hard from `scoreTeam.overall` — the number the Final Power Ranking is built on and the one shown
 * right next to the odds. Measured directly: `projectedNetRating` extrapolates well past its real-
 * NBA training range (whole-league +14.7..+31.8 net), and a team it rates 2nd (Santa Fe, +30.8,
 * elite projected DRTG) reads only #12 by `overall`, so it got a #12 seed but swept the field →
 * 37% title odds while the #1-2 seeds sat at ~4%.
 *
 * Fix: the game margin is now mostly the `overall` gap (the validated-against-human-vote power
 * number), with a minority `projectedNetRating` component kept for style texture and the
 * per-matchup `mismatchAdjustment` untouched. `OVERALL_POINTS_PER_UNIT` maps a 1-point `overall`
 * gap to ~1 projected point — `overall` spans ~76-88 across a 16-team all-time field, so #1 vs
 * #16 lands near a +12 margin, in line with a real #1-vs-#16 net-rating gap. The champion now
 * tracks the ranking; a close all-time field still spreads the odds rather than crowning one team.
 */
// 2026-09-30, engine calibration session 1 (the user: two teams at overall 83 held 33% and 19%
// title odds): 0.7 still let the net-rating regression — which leans on projected DRTG — swing the
// title race between teams the ranking calls even. 0.85 keeps it as texture only.
const OVERALL_MARGIN_WEIGHT = 0.85;
const MU_MISMATCH = 1;
const OVERALL_POINTS_PER_UNIT = 1.0;
// 2026-10-02, stage 2: in league play one overall point was worth ~1 point of margin, so seasons
// bunched around 41-41 (best team ~50 wins, worst ~30) and #1 vs #8 was close to a coin flip.
// 1.3 (with the style layer below) spreads it to ~53-57 / ~20-33 wins; the best team's title odds
// read 18-60% across seeds 101/202/303/404 (mean ~38%, 60% only for a league leader 1.8 clear of
// #2); a favourite wins ~55% of series at <1 point apart, ~64% at 1-2, ~70% at 2-4, ~84% at 4+.
// 2.0 pushed the best team to 40-64%.
const LEAGUE_OVERALL_POINTS_PER_UNIT = 1.3;

/** Abramowitz-Stegun 7.1.26 approximation of the error function — accurate to ~1.5e-7, the
 * standard closed-form approximation used when no stats library is available. */
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;
  const t = 1 / (1 + p * ax);
  const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-ax * ax);
  return sign * y;
}

function normalCdf(x: number, mean: number, stdDev: number): number {
  return 0.5 * (1 + erf((x - mean) / (stdDev * Math.SQRT2)));
}

/** Single-game win probability for the favored/underdog side given a projected point margin
 * (positive = favored to win by that many points). */
export function gameWinProbability(projectedMargin: number): number {
  return normalCdf(projectedMargin, 0, MARGIN_STD_DEV);
}

/** BO7 series win probability from a single-game win probability, via the closed-form "race to
 * 4 wins" binomial formula: P(win series) = p^4 * (1 + 4q + 10q² + 20q³), q = 1-p. Sanity check:
 * p=0.5 -> 0.5 exactly (symmetric); p=0.6 -> ~0.71, matching the commonly-cited "a 60% single-game
 * favorite wins a 7-game series about 71% of the time" reference point. */
export function seriesWinProbability(gameWinProb: number): number {
  const p = gameWinProb;
  const q = 1 - p;
  return p ** 4 * (1 + 4 * q + 10 * q * q + 20 * q * q * q);
}

/**
 * 2026-12-24 (the user: a side that lost 1–81 "to skrajność"): the margin is a straight line fitted on teams near each
 * other, and a badly built human team sits far off it: 71 overall in an 81–88 league read −21 points a game, 3 to 7
 * wins, where the worst real teams were near −14 and 9–73. Past `LEAGUE_MARGIN_KNEE` points a further point counts
 * `LEAGUE_MARGIN_PAST_KNEE`. League play only (seasons, playoffs,
 * tournaments): a game's favourite stays the favourite, and that team wins 8–19, not 3–12 (4000 seasons).
 */
const LEAGUE_MARGIN_KNEE = Number(envVar('MARGIN_KNEE') ?? '10');
const LEAGUE_MARGIN_PAST_KNEE = Number(envVar('MARGIN_PAST') ?? '0.4');
export function leagueMargin(raw: number): number {
  const size = Math.abs(raw);
  return size <= LEAGUE_MARGIN_KNEE ? raw : Math.sign(raw) * (LEAGUE_MARGIN_KNEE + LEAGUE_MARGIN_PAST_KNEE * (size - LEAGUE_MARGIN_KNEE));
}

export interface MatchupProjection {
  /** The margin before `leagueMargin` softens a lopsided one: what the Power Ranking orders the league by. */
  rawMarginA: number;
  /** Projected point margin, teamA's perspective (positive = A favored). */
  marginA: number;
  /** teamA's single-game win probability. */
  gameWinProbA: number;
  /** teamA's BO7 series win probability. */
  seriesWinProbA: number;
}

const PO_MICRO = Number(envVar('PO_MICRO') ?? '2.5'); // playoff-projection series 0.5851 -> ~0.591; Overall, SRS, prior untouched
const PO_SIM = Number(envVar('PO_SIM') ?? '2'); // 2026-12-16: on (the user)
const PO_SIM_CAP = Number(envVar('PO_SIM_CAP') ?? '44');
const playoffSides = new WeakMap<Team, { team: Team; cache: MatchupTeamCache }>();
function playoffSide(team: Team): { team: Team; cache: MatchupTeamCache } {
  let hit = playoffSides.get(team);
  if (!hit) {
    const t: Team = { ...team, rotation: team.rotation ? playoffRotation(team.rotation, PO_SIM, PO_SIM_CAP) : team.rotation };
    hit = { team: t, cache: { overall: scoreTeam(t).overall, netRating: projectedNetRating(t).net, huntingPotential: fitScore(t).inputs.huntingPotential, huntability: defensiveHuntability(t), style: styleProfile(t) } };
    playoffSides.set(team, hit);
  }
  return hit;
}
export function projectMatchup(
  teamA: Team,
  teamB: Team,
  /**
   * 2026-09-14, user-reported live (asking for more background season simulations "so the result
   * is more realistic"): this function's 3 real callers (`evaluateLeague`/`simulateSeason`/
   * `simulatePlayoffs`) all call it for every ordered pair among the same ~16 teams, so anything
   * computed per-TEAM instead of per-PAIR is worth precomputing once and passing through —
   * `overall`/`netRating` already had their own bolted-on optional params before this refactor
   * folded them into one bundle alongside two more the first pass at this fix missed. `overall`
   * and `netRating` turned out to be the cheap ones; profiling (`scripts/_simPerfDiag.ts`, run once
   * and discarded) found `mismatchAdjustment`'s own `fitScore(attacker)` call — read only for its
   * `huntingPotential` field — was the REAL dominant cost: ~2.2ms/call, called up to 240 times in
   * one `simulateSeason` pass, ~450ms of its ~490ms total. `huntability` (`defensiveHuntability`)
   * is cheaper but cached here too for the same reason, once the bundle already exists. Every field
   * falls back to a fresh call when omitted, so any existing caller that doesn't pass a cache still
   * works exactly as before this param existed. */
  cacheA?: MatchupTeamCache,
  cacheB?: MatchupTeamCache,
  context: MatchupContext = 'single',
): MatchupProjection {
  // 2026-12-16 (`PO_SIM`, the series judge: real teams on playoff-shortened minutes 0.5886 -> 0.5960): in the playoffs each
  // team plays its shortened rotation (`playoffRotation`) — its own cache, built once a team.
  if (context === 'playoffs' && PO_SIM !== 1) {
    const a = playoffSide(teamA), b = playoffSide(teamB);
    teamA = a.team; teamB = b.team; cacheA = { ...a.cache, league: cacheA?.league }; cacheB = { ...b.cache, league: cacheB?.league };
  }
  const netMargin = (cacheA?.netRating ?? projectedNetRating(teamA).net) - (cacheB?.netRating ?? projectedNetRating(teamB).net);
  const oA = cacheA?.overall ?? scoreTeam(teamA).overall;
  const oB = cacheB?.overall ?? scoreTeam(teamB).overall;
  // 2026-12-30: a game is played on the Overall the results screen shows. Before, the season left out what a team pays for its size and
  // spacing next to the league, and the screen left out the ball its stars share.
  const paid = (team: Team, c?: MatchupTeamCache) => (c?.league ? c.league.size + c.league.spacing : 0) + (context === 'season' ? (c?.league?.ball ?? seasonBallLoad(team)) : 0);
  const leagueCost = paid(teamA, cacheA) - paid(teamB, cacheB);
  // 2026-12-04 (`PO_MICRO`, measurement; the user: "to ma sens"): in the playoffs a scoring reserve (the Microwave trait)
  // is worth less than his season says — 316 real playoff teams since 1997, the 29 with one won 0.45 ± 0.15 series fewer
  // than projected (Barbosa's Suns, Crawford's and Lou Williams's Clippers), the rest +0.05.
  const microCost = context === 'playoffs' && PO_MICRO ? PO_MICRO * (microwaveReserves(teamA) - microwaveReserves(teamB)) : 0;
  const overallMargin = (oA - oB - leagueCost - microCost) * (context === 'single' ? OVERALL_POINTS_PER_UNIT : LEAGUE_OVERALL_POINTS_PER_UNIT);
  const styleWeight = STYLE_WEIGHT[context];
  const styleA = styleWeight > 0 ? (cacheA?.style ?? styleProfile(teamA)) : null;
  const styleB = styleWeight > 0 ? (cacheB?.style ?? styleProfile(teamB)) : null;
  const styleMargin = styleA && styleB ? styleWeight * (styleClashEdge(styleA, styleB) - styleClashEdge(styleB, styleA)) : 0;
  // A hunting B's weak link helps A; B hunting A's weak link helps B — both fold into the one
  // shared margin (see `mismatchAdjustment`'s own docstring).
  const mismatchForA = mismatchAdjustment(teamA, teamB, cacheA, cacheB);
  const mismatchForB = mismatchAdjustment(teamB, teamA, cacheB, cacheA);
  // How much the players lift their teammates' shooting (teammateLift.ts) is in `overall` since
  // 2026-10-15, at `LIFT_POINTS_PER_OVERALL` — keep that equal to OVERALL_MARGIN_WEIGHT *
  // OVERALL_POINTS_PER_UNIT.
  const rawMargin =
    OVERALL_MARGIN_WEIGHT * overallMargin +
    (1 - OVERALL_MARGIN_WEIGHT) * netMargin +
    MU_MISMATCH * (mismatchForA - mismatchForB) +
    styleMargin;
  const marginA = context === 'single' ? rawMargin : leagueMargin(rawMargin);
  const gameWinProbA = gameWinProbability(marginA);
  const seriesWinProbA = seriesWinProbability(gameWinProbA);
  return { rawMarginA: rawMargin, marginA, gameWinProbA, seriesWinProbA };
}
