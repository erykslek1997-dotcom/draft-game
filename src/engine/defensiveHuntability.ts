import { perTeam } from './teamMemo';
import { envVar } from './env';
import { RIM_PROTECTOR_ROLES, type Position, type PlayerSpan, type DefensiveRole } from '../data/schema';
import { isRimProtector } from './skills';
import { eraBlocksPerGame } from './era';
import { draftPool } from '../data/draftPool';
import { computeDefensiveTalent, isEstimatedAnchor } from './defensiveTalent';
import { effectiveTalent } from './grades';
import { athleticismScoreForSpan } from './athleticismLookup';
import { allAssignments, primaryStarters, GAME_MINUTES } from './rotation';
import type { Team } from './types';
import { processEnv } from './env';

/**
 * 2026-09-05, user-reported: a flat D-TAL ceiling (60, for every position alike) doesn't mean
 * "below average" — it means something different depending on position. `computeDefensiveTalent`
 * rewards rim protection/rebounding heavily, so among real Starter-tier-or-better spans (TAL>=60,
 * the same floor `grades.ts`'s `OVERALL_TIER_FLOORS` uses) the position medians are wildly
 * different: PG 51 / SG 46 / SF 47 / PF 64 / C 71 (measured directly against `draftPool`). A flat
 * 60 called almost every legitimate starting guard/wing "below average" while barely ever
 * flagging a center — the exact position bias this replaces.
 *
 * The reference population is deliberately `draftPool` filtered to `effectiveTalent >=
 * STARTER_TAL_FLOOR`, not the whole pool or the whole span-history dataset: the user's own
 * objection to a population-wide average was that "hundreds of weak non-draftable players" drag
 * it down to a number no real rostered starter resembles. A team-relative average (this roster's
 * own mean) was rejected too — it would flag a merely-least-good starter on a genuinely elite
 * defensive five as "huntable," which the user called out directly as not making sense. This is a
 * fixed, position-specific number computed once from the realistic reference group ("an actual
 * NBA-caliber starter at this position"), not context-dependent on either the specific roster or
 * the pool's replacement-level tail.
 */
const STARTER_TAL_FLOOR = 60;
const POSITIONS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
const starterCaliberByPosition: Record<Position, PlayerSpan[]> = Object.fromEntries(
  POSITIONS.map((pos) => [
    pos,
    draftPool.filter(
      (p) =>
        p.primaryPosition === pos &&
        effectiveTalent(p) >= STARTER_TAL_FLOOR &&
        !isEstimatedAnchor(p),
    ),
  ]),
) as Record<Position, PlayerSpan[]>;

/**
 * 2026-09-05, user-reported (Bosh 62 / O'Neale 40 / Embiid 67 flagged as hunt targets they
 * shouldn't clearly be): "below average" was the cohort MEDIAN. A merely somewhat-below-median
 * defender isn't THE weak link opponents scheme around — only a genuinely below-average one is.
 * The bar is now the ~45th percentile of the realistic starter cohort — a small step down from
 * the median, enough to clear the borderline false positives without collapsing the signal for
 * genuinely weak defenders (which a p40 bar started to do — D1 rank correlation moved the wrong
 * way, and Kyle Korver-tier liabilities began slipping through).
 */
const HUNTABLE_COHORT_PERCENTILE = 0.45;
function cohortBar(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * HUNTABLE_COHORT_PERCENTILE)];
}

/** Position-relative "huntable bar" D-TAL — replaces the old flat `TARGETABLE_DTAL_CEILING`. */
const AVERAGE_DTAL_BY_POSITION: Record<Position, number> = Object.fromEntries(
  POSITIONS.map((pos) => [pos, cohortBar(starterCaliberByPosition[pos].map(computeDefensiveTalent))]),
) as Record<Position, number>;

/**
 * 2026-09-05, user-reported follow-up ("da się zrobić podział centrów na interior i perimeter
 * defense?" — can centers be split into interior vs. perimeter defense?): the position-level
 * average above still blends two real, comparably-legitimate defensive archetypes at PF/C.
 * `RIM_PROTECTOR_ROLES` (Anchor Big / Mobile Big) is the existing categorical split this project
 * already uses elsewhere for exactly this question (`anchorDampening` above,
 * `defensiveCohesion.ts`'s `RIM_ROLES`). Measured directly against the Starter-tier-or-better
 * reference group: C Anchor Big median 78 vs C Mobile Big 62 (a 16-point gap); PF Anchor Big 81
 * vs PF Mobile Big 70. A flat C average (71) sits BETWEEN the two — it was quietly grading every
 * real rim-anchor against too LOW a bar (never huntable) and every switchy/mobile big against too
 * HIGH a bar (Mitchell Robinson's 63, this mechanism's own motivating example, is almost exactly
 * the Mobile Big median of 62 — he isn't actually below-average for his real defensive job, only
 * for the wrong reference group).
 *
 * Deliberately scoped to ONLY `RIM_PROTECTOR_ROLES`, not every `defensiveRole` at every position.
 * The guard/wing roles (Point of Attack/Wing Stopper vs. Chaser/Helper/Low Activity) show an even
 * bigger spread (e.g. PG Point of Attack median 69 vs PG Low Activity 35) — but unlike Anchor vs.
 * Mobile Big, that spread is mostly a QUALITY gradient, not two comparably-good alternate jobs:
 * "Low Activity"/"Helper"/"Chaser" describe a weak or passive defensive profile, not a legitimate
 * specialization the way a switch-everything big is a legitimate alternative to a rim-camping one.
 * Splitting guards the same way was tried and rejected on a real measurement: it roughly halved
 * Steve Nash/Dana Barros/Mario Elie's real huntability penalty (10.2 -> 5.5 on the `reported`
 * fixture below) by comparing them only against other already-bad-defender peers — softening
 * exactly the signal this mechanism exists to keep sharp. Bigs are different because
 * `RIM_PROTECTOR_ROLES` really are two separate, both-legitimate jobs; guards' role tags are not.
 *
 * `AVERAGE_DTAL_BY_ROLE_KEY` keys on `${position}|${defensiveRole}`, populated only for
 * `RIM_PROTECTOR_ROLES`; `MIN_ROLE_SAMPLE` guards against noisy small buckets (SF Anchor Big has
 * only 2 real spans in the whole pool) by falling back to the plain position average above.
 */
const MIN_ROLE_SAMPLE = 15;
function roleKey(position: Position, role: DefensiveRole): string {
  return `${position}|${role}`;
}
const starterCaliberByRoleKey = new Map<string, PlayerSpan[]>();
for (const pos of POSITIONS) {
  for (const player of starterCaliberByPosition[pos]) {
    if (!isRimProtector(player)) continue;
    const key = roleKey(pos, player.defensiveRole);
    const bucket = starterCaliberByRoleKey.get(key);
    if (bucket) bucket.push(player);
    else starterCaliberByRoleKey.set(key, [player]);
  }
}
const AVERAGE_DTAL_BY_ROLE_KEY = new Map<string, number>();
for (const [key, group] of starterCaliberByRoleKey) {
  if (group.length >= MIN_ROLE_SAMPLE) AVERAGE_DTAL_BY_ROLE_KEY.set(key, cohortBar(group.map(computeDefensiveTalent)));
}

/**
 * 2026-09-05, user-reported (Chris Bosh 2012-14, D-TAL 62, tagged `Anchor Big` -> huntable against
 * the elite rim-anchor bar; the user: a mobile switch PF who held up on switches shouldn't be the
 * hunt target, a slow true C would be). The `Anchor Big` tag reads off a big's rim-protection box
 * profile, not whether they can switch — but ATHLETICISM is a real proxy for it. Rather than a
 * hard Anchor/Mobile cliff, a rim-protector-role big's bar is INTERPOLATED between the two cohort
 * bars by their athleticism percentile within their position's starter pool: max-athleticism ->
 * the Mobile Big (switch-capable) bar, min-athleticism -> the Anchor Big bar. Embiid (elite
 * athleticism) lands right at the Mobile Big bar and clears it; a plodding true anchor barely
 * moves off the Anchor Big bar. (Bosh's own athleticism data is only ~38th pctile among starting
 * PFs, so he gets partial relief here, not full — his D-TAL 62 vs a real DARKO of +2.0 is a
 * separate "box + capped bonus undervalue him" question.)
 */
function rimProtectorBar(player: PlayerSpan): number | null {
  const anchor = AVERAGE_DTAL_BY_ROLE_KEY.get(roleKey(player.primaryPosition, 'Anchor Big'));
  const mobile = AVERAGE_DTAL_BY_ROLE_KEY.get(roleKey(player.primaryPosition, 'Mobile Big'));
  if (anchor === undefined || mobile === undefined) {
    return AVERAGE_DTAL_BY_ROLE_KEY.get(roleKey(player.primaryPosition, player.defensiveRole)) ?? null;
  }
  const ath = athleticismScoreForSpan(player);
  const athFrac = ath === null ? 0.35 : percentile(athleticismLadderByPosition[player.primaryPosition], ath) / 100;
  return anchor - athFrac * (anchor - mobile);
}

/** Night session (the user: "hunting / weak link od poziomu C-, żeby gracz nie brał kogoś średniego i
 * był za to karany"): `HUNT_BAR_CAP` caps the huntable bar (D-TAL; C- starts at 39). Unset, no cap. */
// 2026-11-13 (the user: Miller and Edwards "w najgorszym wypadku przeciętni obrońcy którzy nie
// przechylają skali"): on at 44. Real team DRtg judge 0.770 → 0.775, real SRS 0.8569 → 0.8577, game
// 0.8043 → 0.8042 (39: 0.776 / 0.8578 / 0.7992; 47: 0.774 / 0.8575 / 0.8064). It mostly lowers the
// big men's bars (C 78, PF 61 → 44): a center at 70 is not who real offenses hunt. A position-scaled
// bar (the cohort's 30th / 35th percentile) read worse on all three.
const HUNT_BAR_CAP = 44;
function averageDtalFor(player: PlayerSpan): number {
  return Math.min(HUNT_BAR_CAP, averageDtalForUncapped(player));
}
function averageDtalForUncapped(player: PlayerSpan): number {
  if (isRimProtector(player)) {
    const bar = rimProtectorBar(player);
    if (bar !== null) return bar;
  }
  return AVERAGE_DTAL_BY_ROLE_KEY.get(roleKey(player.primaryPosition, player.defensiveRole))
    ?? AVERAGE_DTAL_BY_POSITION[player.primaryPosition];
}

/** Same role-aware reference group, used for the athleticism percentile below — comparing a
 * player's tools against realistic peers doing the same defensive job, not just the same
 * position (a rim-camping Anchor Big and a switch-everything Mobile Big are not the same
 * athleticism population), with the same small-bucket position-level fallback. */
const athleticismLadderByPosition: Record<Position, number[]> = Object.fromEntries(
  POSITIONS.map((pos) => [
    pos,
    starterCaliberByPosition[pos]
      .map(athleticismScoreForSpan)
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b),
  ]),
) as Record<Position, number[]>;
const athleticismLadderByRoleKey = new Map<string, number[]>();
for (const [key, group] of starterCaliberByRoleKey) {
  if (group.length < MIN_ROLE_SAMPLE) continue;
  const ladder = group.map(athleticismScoreForSpan).filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (ladder.length > 0) athleticismLadderByRoleKey.set(key, ladder);
}
function athleticismLadderFor(player: PlayerSpan): number[] {
  return athleticismLadderByRoleKey.get(roleKey(player.primaryPosition, player.defensiveRole))
    ?? athleticismLadderByPosition[player.primaryPosition];
}

function percentile(sorted: number[], value: number): number {
  if (sorted.length === 0) return 50;
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return (lo / sorted.length) * 100;
}

/**
 * A below-average defender with genuinely below-average physical tools for their position is a
 * cleaner target than one whose D-TAL reads low for scheme/box reasons despite real athleticism —
 * recovery speed and length let an athletic-but-lower-D-TAL player survive isolations a true
 * unathletic liability can't. Bounded, symmetric ramp around the position's own median
 * (percentile 50 -> neutral 1.0): bottom of the pool -> `AMPLIFY`, top -> `DAMPEN`. Missing
 * athleticism coverage (some older spans) defaults to the neutral midpoint, not a penalty — no
 * data is not evidence of poor tools.
 */
const ATHLETICISM_SHORTFALL_AMPLIFY = 1.25;
const ATHLETICISM_SHORTFALL_DAMPEN = 0.75;

function athleticismShortfallFactor(player: PlayerSpan): number {
  const score = athleticismScoreForSpan(player);
  const pct = score === null ? 50 : percentile(athleticismLadderFor(player), score);
  return ATHLETICISM_SHORTFALL_AMPLIFY - (pct / 100) * (ATHLETICISM_SHORTFALL_AMPLIFY - ATHLETICISM_SHORTFALL_DAMPEN);
}

const MAX_HUNTABILITY_PENALTY = 20;

/**
 * 2026-09-03, user-reported (D2 draft #2: "Jordan + McDaniels + Malone + Howard = Def 48?"). A
 * weak on-ball defender is hunted far less effectively when a DPOY-level rim protector is behind
 * him erasing the drive that the switch/blow-by is supposed to create — the possession the
 * offense engineers just runs into a wall. The linear per-stint sum above has no notion of this:
 * #2 ate a near-max penalty for one attackable perimeter starter (Jaden McDaniels) despite
 * Dwight Howard 2009-11 (D-TAL 95) anchoring the paint.
 *
 * `anchorDampening` scales the final penalty down, up to `MAX_ANCHOR_DAMPENING` (35%), for a
 * role-tagged rim protector (Anchor Big / Mobile Big) whose D-TAL clears `ANCHOR_DTAL_GATE` and
 * who actually plays. The gate is deliberately high — a genuine rim-eraser (Gobert, Mutombo,
 * D-Robinson, Ben Wallace, prime Howard, Mobley-tier and up), not merely a good-sized center.
 * Shaq 1999-01 (D-TAL 80) and Tyson Chandler 2011-13 (86) do NOT clear it, so the existing
 * `reported` fixture is untouched; Gobert 2020-22 (92) does, so `reportedThreeLayerCore` gets a
 * bounded ~12% relief (stays inside its 60-70 band). Distinct lever from
 * `defensiveCohesion.backlineFoundation` (which ADDS a bonus for a two-anchor backline) — this
 * one SOFTENS the weak-link cost, and both are intentionally modest.
 */
const ANCHOR_DTAL_GATE = 88;
const ANCHOR_DTAL_FULL = 100;
const ANCHOR_MINUTES_FOR_FULL = 30;
const MAX_ANCHOR_DAMPENING = 0.35;
/**
 * 2026-10-28, step 6.1 (the user: Nash beside Kawhi, Howard and Bell reads Defense 69 — "the weak
 * defender pays twice"): an elite perimeter stopper covers too, not only a rim protector. Real
 * five-man units (`scripts/measureHunting.ts`, 372 units 2007-08+) show a five's DRtg follows its
 * mean D-TAL and the weakest link adds about nothing on top (−0.25 DRtg per SD), and a strong
 * defender beside him leans the right way (gap×cover −0.44). The same gate and ramp as the anchor,
 * for a Point of Attack / Wing Stopper / Chaser; the stronger of the two covers gives its full
 * share, the other half of its own, together at most `MAX_COVER_DAMPENING`.
 */
/** 2026-11-04, week 3 (the user: Shreveport's Defense 71 with Nash the only weak defender; 372 real
 * five-man units show the weakest link adds next to nothing to DRtg beyond the five's mean D-TAL):
 * how much of the hunting penalty counts. */
// 2026-12-16 (the user): 0.25 -> 0.5 — on the playoff-rotation series judge 0.5980 -> ~0.6015, SRS 0.887 -> 0.889, prior 0.712 -> ~0.716.
export const HUNT_RULES = { scale: Number(processEnv?.HUNT_SCALE ?? 0.5) };
const PERIMETER_COVER_ROLES = ['Point of Attack', 'Wing Stopper', 'Chaser'];
const MAX_COVER_DAMPENING = 0.55;

/** 2026-11-06, the user (Nash beside White, Durant, Caruso: "obrona underrated" → "1 i 2 ok"): the
 * D-TAL a perimeter defender needs to start covering the weak link (`COVER_GATE`; the rim keeps 88),
 * and whether the cover also softens the weakest-starter headroom cost (on; `HEAD_DAMP=0` off). On
 * 600 real team-seasons / the game: SRS 0.823 = , game 0.796 -> 0.797. */
const HUNT_ENV = processEnv;
const PERIMETER_COVER_GATE = Number(HUNT_ENV?.COVER_GATE ?? 78);
/** 2026-11-06, the user ("78 za niski... powinien współgrać z TAL słabszego; do Nasha musi być mega
 * mocny, a do kogoś lepszego już nie aż tak"): the perimeter gate rises with the weakest link's
 * shortfall — `PERIMETER_COVER_GATE` plus `perShortfall` a point under his bar, at most `max` ("94 też
 * za dużo, 86-88 ok"). Nash (−41) needs an 88 beside him; a −10 weak link an 80-81. */
const COVER_GATE_RAMP = { perShortfall: Number(HUNT_ENV?.COVER_RAMP ?? 0.25), max: 88 };
const COVER_SOFTENS_HEADROOM = HUNT_ENV?.HEAD_DAMP !== '0';
/** 2026-12-12 (the user: "ktoś bardzo dobry na poziomie 76 nie daje nic"): the rim cover's gate (`RIM_GATE`, 72 on; 88 off) and
 * the share a second rim protector adds (`RIM_SECOND`, 0.5 on; 0 off; the perimeter already adds half of its weaker cover). */
const RIM_GATE = Number(HUNT_ENV?.RIM_GATE ?? 72);
const RIM_SECOND = Number(HUNT_ENV?.RIM_SECOND ?? 0.5);
function coverFactors(team: Team, minutesByPlayer: Map<string, number>, roles: readonly string[], gate: number): number[] {
  const out: number[] = [];
  for (const player of team.roster) {
    if (!roles.includes(player.defensiveRole)) continue;
    const minutes = minutesByPlayer.get(player.id) ?? 0;
    const dtal = computeDefensiveTalent(player);
    if (minutes <= 0 || dtal < gate) continue;
    out.push(Math.min(1, (dtal - gate) / (ANCHOR_DTAL_FULL - gate)) * Math.min(1, minutes / ANCHOR_MINUTES_FOR_FULL));
  }
  return out.sort((a, b) => b - a);
}
function coverFactor(team: Team, minutesByPlayer: Map<string, number>, roles: readonly string[], gate = ANCHOR_DTAL_GATE): number {
  let best = 0;
  for (const player of team.roster) {
    if (!roles.includes(player.defensiveRole)) continue;
    const minutes = minutesByPlayer.get(player.id) ?? 0;
    if (minutes <= 0) continue;
    const dtal = computeDefensiveTalent(player);
    if (dtal < gate) continue;
    const dtalFactor = Math.min(1, (dtal - gate) / (ANCHOR_DTAL_FULL - gate));
    const minutesFactor = Math.min(1, minutes / ANCHOR_MINUTES_FOR_FULL);
    best = Math.max(best, dtalFactor * minutesFactor);
  }
  return best;
}

function anchorDampening(team: Team, minutesByPlayer: Map<string, number>, worstShortfall = 0): number {
  const rims = coverFactors(team, minutesByPlayer, RIM_PROTECTOR_ROLES, RIM_GATE);
  const rim = MAX_ANCHOR_DAMPENING * Math.min(1, (rims[0] ?? 0) + RIM_SECOND * (rims[1] ?? 0));
  const gate = Math.min(COVER_GATE_RAMP.max, PERIMETER_COVER_GATE + COVER_GATE_RAMP.perShortfall * worstShortfall);
  const perimeter = MAX_ANCHOR_DAMPENING * coverFactor(team, minutesByPlayer, PERIMETER_COVER_ROLES, gate);
  return 1 - Math.min(MAX_COVER_DAMPENING, Math.max(rim, perimeter) + 0.5 * Math.min(rim, perimeter));
}

/**
 * 2026-08-30, user-reported (batch feedback follow-up: "are bench players scaled for the fact
 * they're bench players who'll mostly face the opponent's bench, playing fewer minutes?"). They
 * weren't — `computeDefensiveTalent` is a pure, context-free per-player rating with no notion of
 * starter/bench at all, and this penalty previously charged every weak-link minute identically
 * regardless of who's realistically on the floor across from it. A real bench stint is rarely
 * "full bench vs full bench" (rotations stagger, 1-2 starters often remain either way), so this is
 * a real but MODEST relief, not a large one — deliberately smaller than `BENCH_INFLUENCE_BOOST`
 * (scoring.ts), which does the opposite job on purpose (amplifying bench's voice in the team
 * average, not softening its exploitability). First-pass estimate, not measured against a real
 * competition-quality dataset (none exists in this project) — the same honest-starting-point
 * status as every other first-pass constant here until a real report justifies tightening it.
 *
 * 2026-09-05, user's explicit follow-up call: 0.7 was too little relief for how one-sided bench
 * play actually is — tightened to 0.4 (bench weak-link minutes now count for less than half their
 * real minutes toward the penalty).
 *
 * 2026-10-28, step 6.1 (the user: "wdrażaj"): back to 0.7. On the 160 bench-league teams the game's
 * own mechanics charge a weak bench defender more than 0.4 did — Defense vs points allowed a 100
 * trips r 0.901 -> 0.908, Overall vs league margin R² 0.566 -> 0.570, on both halves of the leagues.
 */
const BENCH_COMPETITION_DISCOUNT = 0.7;

export interface DefensiveHuntabilityOffender {
  playerId: string;
  playerName: string;
  /** Real assigned minutes — unchanged, still what the UI displays. */
  minutes: number;
  /** `minutes` with the bench portion discounted by `BENCH_COMPETITION_DISCOUNT` — what the
   *  penalty math below actually uses. Equal to `minutes` for a player with no bench minutes. */
  competitionAdjustedMinutes: number;
  defensiveTalent: number;
  shortfall: number;
}

export interface DefensiveHuntabilityResult {
  penalty: number;
  /** The full penalty before `HUNT_RULES.scale`, for the prose that names who gets hunted. */
  exposurePenalty: number;
  resistance: number;
  /** The Hunt resistance shown to the user (team analysis), graded by the weakest starter's headroom. */
  displayResistance: number;
  targetableMinutes: number;
  offenders: DefensiveHuntabilityOffender[];
}

/** Single scalar for the penalty's own 0-100-ish normalization below — the position bars above
 * differ, but the penalty scale itself needs one fixed denominator, not five. Deliberately still
 * the MEAN OF THE POSITION MEDIANS (~56), not the p45 bars: dropping the bar to p45 (2026-09-05)
 * flags fewer players, but it must not also silently make every flagged minute cost more by
 * shrinking this denominator — the two effects should not compound. */
const NORMALIZATION_DTAL = POSITIONS.reduce((sum, pos) => {
  const vals = starterCaliberByPosition[pos].map(computeDefensiveTalent).sort((a, b) => a - b);
  return sum + vals[Math.floor(vals.length / 2)];
}, 0) / POSITIONS.length;

/**
 * Nonlinear playoff weak-link signal. A minutes-weighted average can hide one or two defenders
 * behind an elite rim protector; opponents cannot. This counts the volume and severity of every
 * below-position-average D-TAL stint (see `AVERAGE_DTAL_BY_POSITION` above), scaled by how
 * exploitable the shortfall really is physically (`athleticismShortfallFactor`), so two huntable
 * perimeter players stack while a 10-minute bench weakness remains much cheaper than a 36-minute
 * starter — and cheaper per minute than an equally weak starter, since bench minutes are
 * discounted by `BENCH_COMPETITION_DISCOUNT` to reflect facing real bench-level opposition on
 * average, not starter-level.
 */
/**
 * 2026-09-25, user-reported ("Marc Gasol i Mitchell Robinson targetable? Dpoy i all defense Marc
 * i ceniony w defensywie Robinson"): two gates on who counts as a hunt target at all.
 *  - A marginal gap is not a weak link: Gasol 2015-17 (D-TAL 61) sat 1.2 points under his
 *    cohort bar and was named alongside a genuine target like Nash (35.9 under). Only a real
 *    shortfall counts.
 *  - A rim-protector-role big who actually blocks shots is not who offenses hunt. Mitchell
 *    Robinson (1.7-2.2 bpg) reads D-TAL 52-59 only because his span has no defensive award to
 *    corroborate it (the uncorroborated ceiling); a real shot-blocker at the rim is the thing a
 *    hunting offense avoids, not the target.
 */
const HUNTABLE_MIN_SHORTFALL = 5;
/** The shown Hunt resistance: a weakest starter this far above his position bar reads full headroom. */
const DISPLAY_HEADROOM_FULL_MARGIN = 20;
/** ...and one sitting right at the huntable line costs this many shown points. */
const DISPLAY_HEADROOM_SPAN = 15;
/** Defense points the weakest starter's headroom swings, centred (±half). */
const HEADROOM_DEFENSE_POINTS = 6;
/** The headroom that costs nothing: 2026-10-28, step 6.1, with the swing doubled (3 -> 6, the
 * game's mechanics charge a weakest starter near the bar more) — moved from the middle so the
 * league's mean Defense stays put (76.0 -> 75.6). Together with the bench discount: Defense vs
 * points allowed r 0.901 -> 0.908, Overall vs margin R² 0.566 -> 0.575. */
const HEADROOM_NEUTRAL = 0.35;
const REAL_SHOT_BLOCKER_BPG = 1.5;
function isRealShotBlocker(player: PlayerSpan): boolean {
  return (
    isRimProtector(player) &&
    eraBlocksPerGame(player) >= REAL_SHOT_BLOCKER_BPG
  );
}

const HUNT_HEAD = envVar('HUNT_HEAD') ?? '';
const HUNT_TEAM = Number(envVar('HUNT_TEAM') ?? '0');
const HUNT_TEAM_FROM = Number(envVar('HUNT_TEAM_FROM') ?? '70');
const HUNT_TEAM_FULL = Number(envVar('HUNT_TEAM_FULL') ?? '88');
const teamHunts = perTeam<DefensiveHuntabilityResult>();
export function defensiveHuntability(team: Team): DefensiveHuntabilityResult {
  return teamHunts(team, workOutHuntability);
}
function workOutHuntability(team: Team): DefensiveHuntabilityResult {
  const minutesByPlayer = new Map<string, number>();
  // Same starter/bench split `scoring.ts`'s `benchBoostedWeightedAverage` already keys off of —
  // reused here for the opposite adjustment (discount, not boost). A player split across a
  // starter slot and a bench slot (a real possibility with cross-slot backup minutes) gets each
  // portion weighted separately, not an all-or-nothing label.
  const starterKeys = new Set(primaryStarters(team).map((s) => `${s.slot}|${s.player.id}`));
  const benchMinutesByPlayer = new Map<string, number>();
  for (const assignment of allAssignments(team)) {
    minutesByPlayer.set(assignment.player.id, (minutesByPlayer.get(assignment.player.id) ?? 0) + assignment.minutes);
    if (!starterKeys.has(`${assignment.slot}|${assignment.player.id}`)) {
      benchMinutesByPlayer.set(assignment.player.id, (benchMinutesByPlayer.get(assignment.player.id) ?? 0) + assignment.minutes);
    }
  }
  // 2026-12-09 (`HUNT_TEAM`, measurement; the user: "jak obrona jest mocna to podłoga słabego obrońcy jest podniesiona"):
  // a weak defender's shortfall shrinks by up to `HUNT_TEAM` as the other starters' mean D-TAL rises from
  // `HUNT_TEAM_FROM` to `HUNT_TEAM_FULL` — a strong unit hides him in its scheme.
  const starters = primaryStarters(team).map((a) => a.player);
  const teamLift = (id: string): number => {
    if (!HUNT_TEAM) return 1;
    const others = starters.filter((p) => p.id !== id);
    if (others.length === 0) return 1;
    const mean = others.reduce((a, p) => a + computeDefensiveTalent(p), 0) / others.length;
    return 1 - HUNT_TEAM * Math.max(0, Math.min(1, (mean - HUNT_TEAM_FROM) / (HUNT_TEAM_FULL - HUNT_TEAM_FROM)));
  };
  const offenders = team.roster.flatMap((player) => {
    const minutes = minutesByPlayer.get(player.id) ?? 0;
    const benchMinutes = benchMinutesByPlayer.get(player.id) ?? 0;
    const starterMinutes = minutes - benchMinutes;
    const competitionAdjustedMinutes = starterMinutes + benchMinutes * BENCH_COMPETITION_DISCOUNT;
    const defensiveTalent = computeDefensiveTalent(player);
    const rawShortfall = Math.max(0, averageDtalFor(player) - defensiveTalent);
    const shortfall = rawShortfall * athleticismShortfallFactor(player) * teamLift(player.id);
    return minutes > 0 && shortfall >= HUNTABLE_MIN_SHORTFALL && !isRealShotBlocker(player)
      ? [{ playerId: player.id, playerName: player.playerName, minutes, competitionAdjustedMinutes, defensiveTalent, shortfall }]
      : [];
  }).sort((left, right) => right.shortfall * right.competitionAdjustedMinutes - left.shortfall * left.competitionAdjustedMinutes);
  const shortfallMinutes = offenders.reduce((sum, offender) => sum + offender.shortfall * offender.competitionAdjustedMinutes, 0);
  const rawPenalty = Math.min(
    MAX_HUNTABILITY_PENALTY,
    (shortfallMinutes / (NORMALIZATION_DTAL * GAME_MINUTES)) * MAX_HUNTABILITY_PENALTY,
  );
  const dampening = anchorDampening(team, minutesByPlayer, offenders.reduce((m, o) => Math.max(m, o.shortfall), 0));
  const exposure = rawPenalty * dampening;
  const penalty = exposure * HUNT_RULES.scale;
  // 2026-10-02, the user (Hunt resistance 100 for 30% of teams): the shown reading also grades how
  // close the five's weakest defender sits to his position's huntable bar, so a five with nobody
  // to hunt still reads 85 when one starter is right at the bar and 100 only with real headroom.
  // `resistance` (read by defensiveCohesion.ts) stays the minutes-based reading.
  const starterMargins = primaryStarters(team).map(({ player }) =>
    isRealShotBlocker(player) ? DISPLAY_HEADROOM_FULL_MARGIN : Math.min(0, computeDefensiveTalent(player) - averageDtalFor(player)) * teamLift(player.id) + Math.max(0, computeDefensiveTalent(player) - averageDtalFor(player)),
  );
  const weakestMargin = starterMargins.length > 0 ? Math.min(...starterMargins) : DISPLAY_HEADROOM_FULL_MARGIN;
  const headroom = Math.max(0, Math.min(1, (weakestMargin + HUNTABLE_MIN_SHORTFALL) / (DISPLAY_HEADROOM_FULL_MARGIN + HUNTABLE_MIN_SHORTFALL)));
  const resistance = Math.round(100 - (penalty / MAX_HUNTABILITY_PENALTY) * 100);
  // 2026-10-02, the user ("dlaczego się nie liczą"): the same headroom reaches the Defense score,
  // centred on a typical five so the scale doesn't move — a weakest starter right at the bar costs
  // up to `HEADROOM_DEFENSE_POINTS / 2`, real headroom earns as much back.
  // 2026-12-02 (`HUNT_HEAD`, measurement; the user: Porter, an upper-half defender, cost Denver like a weak link):
  // 'off' drops the weakest-starter headroom term, 'neg' keeps only its cost (no credit for headroom).
  const headroomFull = (HEADROOM_NEUTRAL - headroom) * HEADROOM_DEFENSE_POINTS;
  const headroomRaw = HUNT_HEAD === 'off' ? 0 : HUNT_HEAD === 'neg' ? Math.max(0, headroomFull) : headroomFull;
  const headroomPenalty = COVER_SOFTENS_HEADROOM && headroomRaw > 0 ? headroomRaw * dampening : headroomRaw;
  return {
    penalty: penalty + headroomPenalty,
    exposurePenalty: exposure + headroomPenalty,
    resistance,
    displayResistance: Math.max(0, Math.round(resistance - (1 - headroom) * DISPLAY_HEADROOM_SPAN)),
    targetableMinutes: offenders.reduce((sum, offender) => sum + offender.minutes, 0),
    offenders,
  };
}

/** Existing real-team regression shrinks one D-TAL point by 0.277 DRTG. Using 0.20 here keeps
 * the nonlinear playoff adjustment smaller than that validated linear relationship. */
export const HUNTABILITY_DRTG_POINTS_PER_PENALTY = 0.20;
