import { ROT_PAIRS } from '../src/engine/rotation';
import { ROSTER_SIZE } from '../src/engine/rosterConstants';
import { draftPool } from '../src/data/draftPool';
import { normalizePlayerName, type PlayerSpan } from '../src/data/schema';
import { buildTeamFeatureSnapshot } from '../src/engine/insightMapper';
import { DETECTORS, generateRosterInsights, type DetectorId, type TeamFeatureSnapshot } from '../src/engine/insights';
import { CAP_LIMIT } from '../src/engine/positions';
import { autoAssignRotation } from '../src/engine/rotation';
import type { Team } from '../src/engine/types';

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`PASS: ${message}`);
}

function pick(name: string, spanLabel: string): PlayerSpan {
  const span = draftPool.find(
    (candidate) => normalizePlayerName(candidate.playerName) === normalizePlayerName(name) && candidate.spanLabel === spanLabel,
  );
  if (!span) throw new Error(`Missing insight fixture: ${name}, ${spanLabel}`);
  return span;
}

function team(id: string, roster: PlayerSpan[]): Team {
  return { id, name: id, draftSlot: 1, isHuman: false, roster, rotation: autoAssignRotation(roster) };
}

function detector(id: DetectorId, snapshot: TeamFeatureSnapshot) {
  const match = DETECTORS.find((candidate) => candidate.id === id);
  if (!match) throw new Error(`Missing detector: ${id}`);
  return match.evaluate(snapshot);
}

const threeLayerWithTargets = team('three-layer-with-targets', [
  pick('Jalen Brunson', '2024-26'),
  pick('Dana Barros', '1993-95'),
  pick('Michael Jordan', '1990-92'),
  pick('Paul Pierce', '2009-11'),
  pick('Andre Roberson', '2016-18'),
  pick('Evan Mobley', '2023-25'),
  pick('Rudy Gobert', '2020-22'),
  pick('DeAndre Jordan', '2015-17'),
  pick('Larry Smith', '1991-93'),
]);
const threeLayerInsights = generateRosterInsights(buildTeamFeatureSnapshot(threeLayerWithTargets));
// 2026-12-04: with DT_ERA (D-TAL +2 a decade before 2015) Barros 1993-95 and Larry Smith 1991-93 read a few points
// higher and the same three targets (Brunson, Barros, Larry Smith, 68 minutes) come out as MULTIPLE_DEFENSIVE_WEAK_LINKS
// instead of HUNTABLE_STARTER_EXPOSED — the same finding in prose. Re-measured; either reads.
const weakLinkInsight = threeLayerInsights.concerns.find((insight) => insight.id === 'HUNTABLE_STARTER_EXPOSED' || insight.id === 'MULTIPLE_DEFENSIVE_WEAK_LINKS');
check(Boolean(weakLinkInsight), 'reported Jordan/Mobley/Gobert roster exposes its multiple weak links in prose');
// 2026-09-05: dropped Paul Pierce from this list after `defensiveHuntability.ts`'s huntable
// ceiling moved from a flat 60 to a position-relative average (SF real Starter-tier median 47).
// Pierce's D-TAL (56) clears his own position's real average, so he correctly no longer reads as
// an exposed weak link — the flat 60 was calling an above-average-for-his-position defender
// "huntable" purely because 56 sat under a universal number. Brunson and Barros (both PG, D-TAL
// 21/39 against a 51 real PG average) remain genuine, named targets.
// 2026-09-05, same-day follow-ups: DeAndre Jordan briefly joined this list (RIM_PROTECTOR_ROLES
// split), then dropped back out the same day — the huntable bar moved to the ~45th percentile AND
// an athletic rim-protector-role big is now measured against the Mobile Big (switch-capable) bar,
// not Anchor Big. DJ (athletic C, D-TAL 72) clears the C Mobile Big p45 (~59) comfortably.
// Brunson and Barros (both PG, D-TAL 21/39, genuinely bottom-tier) remain the named targets.
check(
  ['Jalen Brunson', 'Dana Barros'].every((name) => weakLinkInsight?.message.includes(name)),
  'contextual exposure description retains Brunson and Barros rather than hiding bench targets',
);
check(!weakLinkInsight?.message.includes('Paul Pierce'), 'Pierce no longer misreads as huntable');
check(!weakLinkInsight?.message.includes('DeAndre Jordan'), 'an athletic rim-protector big no longer misreads as a switch-space target');
// The useful-bench-minute recovery keeps Larry Smith out of a token defensive stint. 2026-09-04:
// the rim-pressure talent change (1a3d8dc) moved this fixture's real total from 98 to 92.
// 2026-09-05: 92 -> 54 (position-relative huntable ceiling drops Pierce); briefly 84 (DeAndre
// Jordan via the RIM_PROTECTOR_ROLES split); back to 54 the same day once the bar moved to p45
// and DJ moved to the Mobile Big cohort. Brunson/Barros's own minutes (54) unchanged throughout.
// Re-measured directly, not guessed.
// 2026-09-12: 54 -> 50 after `rotation.ts`'s new `consolidateOffPositionFillers` pass moved 4 of
// Barros's off-position SG minutes to Michael Jordan (real SG fit, real spare durability) — same
// real shift documented on `testDefensiveHuntability.ts`'s "two-anchor foundation" check this same
// date. Barros's own real-position (PG) minutes are untouched; only his SG sliver shrank.
// Re-measured directly (50), not guessed.
// 2026-09-25: 50 -> 66. Graded position competence (positionCompetence.ts) rates DeAndre Jordan,
// a classic center, as unable to play PF, so the 18 PF backup minutes he used to cover at a 0.5
// fit now go to Larry Smith at his natural PF — and Smith is a genuine weak defender, so he joins
// Brunson and Barros as a named target. Re-measured directly (66), not guessed.
// 2026-09-27: 66 -> 62 after durability gained the half era correction and the playoff-workload
// boost, which moved rotation minute caps. Same three named targets. Re-measured directly (62).
// 2026-09-30: 62 -> 70 with the whole-roster minute solve (minuteAllocation.ts): Brunson now covers
// 8 SG minutes as well as his 26 at PG (34 total), where the old greedy fill gave that SG time to
// others. Same three named targets. Re-measured directly (70).
// 2026-09-30: 70 -> 72 with the heavy-load band (minutes 38-40 priced near their full value), which
// moves two star minutes to the named bench targets. Re-measured directly (72).
// 2026-10-01: 72 -> 66 once missed games stopped capping minutes per game (durability now costs
// value, not minutes): the stars play their tier minutes and the named bench targets fewer. Same
// three named targets. Re-measured directly (66).
// 2026-10-01: 66 -> 65 with per-36 position competence and the off-position minute curve, which
// reshuffle one backup minute. Re-measured directly (65). Same day, 65 -> 64 with the continuous
// competence score. Re-measured directly (64).
// 2026-10-02: 64 -> 58 with the flat cost past optimal minutes (weak bench players play less).
// Re-measured directly (58).
// 2026-10-02: 58 -> 59 once nobody under 6'2" plays SG unless it is his primary position (#166):
// one backup minute reshuffles. Same named targets. Re-measured directly (59).
// 2026-10-02: 59 -> 61 with the fatigue curve (fatigue.ts): the stars' tired minutes past 36 go to
// the bench, two of them to the named targets. Re-measured directly (61).
// 2026-11-04: 61 -> 59 once the GOAT tier's optimal load rose to 38 (Michael Jordan takes two of
// the named targets' minutes). Re-measured directly (59).
// 2026-11-04 (later): 59 -> 56 with the backup real-minute cap and the 18 own-slot bonus: Barros plays
// fewer PG minutes and Larry Smith's PF stint makes him a named target again. Re-measured (56).
// 2026-11-05: 56 -> 60 with the card-tier minute caps (MVP/All-NBA 38, the rest 36): the starters'
// minutes past their caps go to the bench, Brunson, Larry Smith and Barros among them. Same named
// targets. Re-measured directly (60).
// 2026-11-26: 60 -> 70, same named targets (Brunson, Barros, Larry Smith); the same drift as testDefensiveHuntability
// (earlier rotation work, not the 2026-11-26 Overall changes). Re-measured directly (70).
// 2026-12-02: 70 -> 57 with minutes by rank (the real 1997-2026 profile): the stars play more, the weak reserves less;
// Brunson and Barros stay the named targets. Re-measured directly (57). Same day, 57 -> 68 once the stars stay
// within their 40-minute durability: Larry Smith takes the extra PF minutes and is named again. Re-measured (68).
// 2026-12-03: 68 -> 70 with ROT_ALL / ROT_SLOTCUT (rank minutes: left-out players join, one-slot crowds cut from the bottom);
// same named targets. Re-measured directly (70). Same day, 70 -> 68 with ROT_FLEX (players also listed at their other real
// slots). Re-measured directly (68).
check(weakLinkInsight?.message.includes('68 minutes'), 'weak-link description reports the real 68-minute cost');

const guardWingStopper = team('guard-wing-stopper-poa', [
  pick('Ron Harper', '1988-90'),
  pick('Jrue Holiday', '2017-19'),
  pick('Grant Hill', '1995-97'),
  pick('Victor Wembanyama', '2024-26'),
  pick('David Robinson', '1997-99'),
  pick('Anthony Mason', '1995-97'),
  pick('Charlie Ward', '1999-01'),
  pick('Jon Barry', '2001-03'),
  pick('Larry Smith', '1991-93'),
]);
const guardWingInsights = generateRosterInsights(buildTeamFeatureSnapshot(guardWingStopper));
check(
  !guardWingInsights.concerns.some((insight) => insight.id === 'NO_POA_DEFENDER'),
  'credible guard Wing Stoppers no longer trigger a contradictory no-POA concern',
);

// Team Model v1 fixtures use nine real player spans and their real box/FGA/role data. No player
// attributes are synthesized; only the normal auto-rotation decides assigned minutes.
const movementCoverageTeam = team('team-model-movement-coverage', [
  // 2026-10-01: was Chris Paul 2012-14. Star minutes now follow real playoff minutes (36 for that
  // window), and with no second point guard he plays 40 — a real overload the detector flags, so
  // the fixture lost its "structurally sound" premise. 2010-12 (39 playoff minutes, same FGA band)
  // keeps it.
  pick('Chris Paul', '2010-12'),
  // 2026-12-31: was 2014-16. The career rule lifts that window, Klay then starts at SG over Iguodala and the coverage
  // slips under the elite bar (0.839). 2013-15 comes off the bench as before.
  pick('Klay Thompson', '2013-15'),
  // 2026-11-05: was 2005-07. The 3-and-D premium lifts that window to 76; the classic rotation then
  // starts him at SF 38 and splits Klay 17 SG / 8 PG / 10 SF around Iguodala, and the fixture's
  // coverage slips under the elite bar (0.886). 2009-11 keeps the fixture's shape (Klay 33 at SG).
  pick('Shane Battier', '2009-11'),
  pick('Al Horford', '2017-19'),
  pick('Hakeem Olajuwon', '1991-93'),
  // 2026-09-05: was Kyle Korver 2013-15 (D-TAL 44). The huntable bar dropped from the cohort
  // median to the ~45th percentile (SG ~38), and 44 no longer clears it as a genuine bottom-tier
  // reading — the point of the check below is "a real defensive liability registers", so use the
  // span where Korver's own D-TAL (22) genuinely is bottom-tier. Still a validated movement
  // shooter in this window, so the movement-gravity checks above are unaffected.
  // 2026-09-26: 2016-18 now draws only ~6 auto-rotation minutes (seven meaningful players, so the
  // dead-ninth check below lost its "eight meaningful" premise). 2015-17 plays ~14, is still a
  // validated movement shooter and still a named huntable target.
  // 2026-09-27: the two-sided plus-minus correction dropped 2015-17 to ~6 minutes as well;
  // 2012-14 plays ~14 and keeps every check below true.
  // 2026-10-02: the consistent-real-defense D-TAL floor lifts 2012-14 to 58 (his on/off, RAPTOR
  // and BPM2 all read above average), so it is no longer a huntable target; 2015-17 (D-TAL 34,
  // ~15 minutes) is, and keeps every check below true.
  pick('Kyle Korver', '2015-17'),
  // 2026-09-25: was Tyson Chandler 2011-13. Graded position competence (positionCompetence.ts)
  // rates a classic center as unable to play PF, so Larry Smith had to cover the PF backup
  // minutes and stopped being this fixture's dead ninth slot. Elton Brand 2012-14 is a real
  // backup big for both PF and C, keeping the "eight meaningful players + a dead ninth" shape.
  // 2026-10-01: was Elton Brand 2012-14. Per-36 position competence lets Shane Battier cover PF
  // as a small-ball four, so Brand fell to 8 minutes and the roster had seven meaningful players.
  // Taj Gibson 2012-14 earned real backup big minutes and kept the shape; with the continuous
  // competence score he fell back under the meaningful line, and Nick Collison 2009-11 kept it;
  // with per-span competence his 2010-12 window does.
  pick('Nick Collison', '2010-12'),
  pick('Andre Iguodala', '2011-13'),
  pick('Larry Smith', '1991-93'),
  // 2026-12-04: the ten-man roster — a cheap backup point guard makes the tenth.
  pick('Steve Kerr', '1995-97'),
]);
const movementCoverage = buildTeamFeatureSnapshot(movementCoverageTeam);
check(movementCoverage.players.length === ROSTER_SIZE, 'Team Model fixture uses the active ten-player roster');
check(movementCoverage.totalFga <= CAP_LIMIT, 'movement/coverage fixture respects the real FGA cap');
check(detector('MOVEMENT_SHOOTING_GRAVITY', movementCoverage).active, 'validated Klay/Korver movement gravity fires');
check(
  movementCoverage.movementShooterNames?.includes('Klay Thompson') &&
    movementCoverage.movementShooterNames?.includes('Kyle Korver'),
  'movement evidence names only supported real movement shooters',
);
check(
  detector('DEFENSIVE_COVERAGE_CAPACITY_ELITE', movementCoverage).active,
  'confirmed POA-wing-rim coverage reaches the elite available-layer detector',
);
// 2026-08-31: this fixture's own Kyle Korver moved from a real ~12-minute specialist role to
// ~26 real minutes — root cause, checked directly, not guessed: Tyson Chandler's real D-TAL (87)
// now clears `talent.ts`'s new elite-one-way-defense bonus threshold (85, same batch-feedback
// pass that fixed the Brad Miller/Arvydas Sabonis/Mutombo cases), correctly re-rating him as a
// stronger center option and shifting this exact roster's auto-rotation minute split — Korver's
// own D-TAL, and the real "still an attackable weak link" fact, are both completely unchanged.
// `HUNTABLE_SPECIALIST_MITIGATED`'s own 8-24-minute definition of "specialist" no longer fits
// him at 26 (a real rotation regular now, not a bench specialist) — that's the detector correctly
// no longer applying to a role that no longer exists in THIS fixture, not a regression. Checks
// the underlying fact that survives instead: Korver is still a real, named huntability offender.
// 2026-11-13: the huntable bar is capped at 44 (defensiveHuntability.ts HUNT_BAR_CAP — the user:
// Miller and Edwards are "w najgorszym wypadku przeciętni obrońcy", hunting starts at C-). Korver
// 2015-17 reads D-TAL 41, a C- on his card: three under the bar, inside the five-point margin, so he
// is no longer a named target. Re-measured directly; the check now pins the new rule.
check(
  !movementCoverage.targetableRotationNames?.includes('Kyle Korver'),
  'a C- defender inside the huntable margin (Korver 2015-17, D-TAL 41) is not named a weak link',
);
check(
  !movementCoverage.mitigatedSpecialistNames?.includes('Larry Smith'),
  'a zero-minute low-impact ninth man is not mislabeled as a mitigated specialist',
);
// 2026-12-03: with playoff form weighing twice in TAL (PO_TAL 1) Battier 2009-11's impact reads 64, one under the
// 65 bar (it was 65); Korver 2015-17 still qualifies. Re-measured directly; the check now pins the real qualifier.
// 2026-12-22 (the user: re-pin to the new values): with Primeball 2.0 talent Korver 2015-17 reads 64, one under the bar, and the
// pairs give a backup 14 minutes — the check now pins the rule itself: exactly the players who clear the three bars are named.
const lowFgaExpected = movementCoverage.players.filter((p) => p.fga <= 8 && p.minutes >= 14 && (p.overallImpact ?? 0) >= 65).map((p) => p.playerName).sort();
check(
  JSON.stringify([...(movementCoverage.lowFgaImpactPlayers ?? [])].map((p) => (typeof p === 'string' ? p : (p as { playerName: string }).playerName)).sort()) === JSON.stringify(lowFgaExpected),
  'low-FGA rotation evidence names the qualifying real player',
);
// 2026-12-03 (ROT_SLOTCUT: a one-slot crowd is cut from the lowest-ranked up): Hakeem plays his 38 minutes (was 32) and
// Nick Collison falls 16 -> 10, under the 12-minute meaningful line — seven meaningful players, so the dead ninth slot now
// reads as hurting the rotation. Same day, with ROT_FLEX Collison plays 19 (his PF minutes too): eight meaningful players
// again and the dead ninth slot is acceptable. Re-measured directly.
// 2026-12-22 (pairs, the user: re-pin): every one of the ten plays, so there is no dead slot left.
// 2026-12-23 (minutes by the PRIME gap, the user: "zmień próg"): a star's backup plays 10, so at least 10 (was 14).
check(ROT_PAIRS ? movementCoverage.players.every((p) => p.minutes >= 10) && !detector('DEAD_NINTH_SLOT_ACCEPTABLE', movementCoverage).active : detector('DEAD_NINTH_SLOT_ACCEPTABLE', movementCoverage).active, 'cheap dead ninth slot is acceptable behind eight meaningful players (pairs: none is dead)');
check(!detector('DEAD_SLOT_HURTS_ROTATION', movementCoverage).active, 'acceptable dead ninth slot does not also fire the harmful detector');

const viableTwoBigTeam = team('team-model-two-big', [
  pick('Stephen Curry', '2014-16'),
  pick('Klay Thompson', '2014-16'),
  pick('Shane Battier', '2005-07'),
  pick('Dirk Nowitzki', '2006-08'),
  pick('Brook Lopez', '2022-24'),
  pick('Tyson Chandler', '2011-13'),
  pick('Thabo Sefolosha', '2011-13'),
  pick('Steve Blake', '2008-10'),
  pick('Larry Smith', '1991-93'),
]);
const viableTwoBig = buildTeamFeatureSnapshot(viableTwoBigTeam);
check(viableTwoBig.totalFga <= CAP_LIMIT, 'two-big fixture respects the real FGA cap');
check(detector('SPACING_WITH_TWO_BIGS_VIABLE', viableTwoBig).active, 'Dirk/Lopez two-big spacing is treated as viable');
check(!detector('NON_SPACER_OVERLOAD', viableTwoBig).active, 'viable two-big spacing is not contradicted by non-spacer overload');

const expensiveStarWithDepth = team('team-model-star-justified', [
  pick('Chris Paul', '2012-14'),
  pick('Michael Jordan', '1990-92'),
  pick('Shane Battier', '2005-07'),
  pick('Al Horford', '2017-19'),
  pick('Hakeem Olajuwon', '1991-93'),
  pick('Tyson Chandler', '2011-13'),
  pick('Andre Iguodala', '2011-13'),
  pick('Thabo Sefolosha', '2011-13'),
  // 2026-09-30: was Larry Smith 1991-93 — under the whole-roster minute solve (minuteAllocation.ts)
  // a Bench Warmer ninth man at 10 minutes left the fixture a 7-man playoff rotation, so the
  // detector's own "robust eight-man group" premise no longer held. A rotation-grade backup big
  // restores the premise the check is about.
  pick('Nick Collison', '2010-12'),
]);
const starJustified = buildTeamFeatureSnapshot(expensiveStarWithDepth);
check(starJustified.totalFga <= CAP_LIMIT, 'justified-star fixture respects the real FGA cap');
check(!detector('STAR_FGA_COST_HURTS_DEPTH', starJustified).active, 'justified star cost does not also fire the depth concern');

// 2026-09-04: the rim-pressure talent change (1a3d8dc) legitimately raised DeAndre Jordan's
// (2015-17) rim-runner TAL enough that this bench stopped reading as a real drop-off from the
// Jordan/Gobert/Mobley/Pierce/Brunson core (measured: coreTal 88, depthTal 65, only a 26% falloff)
// — STAR_FGA_COST_HURTS_DEPTH stopped firing and STAR_FGA_COST_JUSTIFIED started firing instead.
// Swapped in two real, comparably weak bench spans in place of Andre Roberson/DeAndre Jordan —
// Bill Cartwright's non-shooting backup-center Bulls span and Ira Newble's journeyman defensive
// wing span — so the fixture again represents a real star-plus-thin-depth roster (54% falloff)
// under the current calibration, rather than loosening the assertion to match a roster that no
// longer tests the scenario it's named for.
// 2026-09-27: the user tier calibration flattened the core's display TAL (Jordan 103, Gobert 81),
// which left the falloff at 0.49, a hair under the 0.50 trigger. Charlie Ward (61) swapped for
// Carlos Arroyo's 2006-08 backup-PG span (30) at the same 6.2 FGA, restoring a real thin bench.
// 2026-09-28: neighbour-season spacing smoothing lifted Jordan 1990-92 to 42 (his 1993 window
// shoots better), so he stopped counting as a hard non-spacer and the five had only one. Evan
// Mobley 2023-25 (38) swapped for his own 2022-24 span (11, 11.6 FGA) — the pre-jumper Mobley —
// which gives the five two real non-spacers again.
// 2026-10-01: Bill Cartwright 1990-92 swapped for Primož Brezec 2005-07, another weak backup
// centre. With minutes-based position competence Greg Anderson (who also played centre) took the
// backup centre minutes and Cartwright became a real dead slot.
const exposedStarTeam = team('team-model-exposed-star', [
  pick('Jalen Brunson', '2024-26'),
  pick('Michael Jordan', '1990-92'),
  pick('Paul Pierce', '2009-11'),
  pick('Evan Mobley', '2022-24'),
  pick('Rudy Gobert', '2020-22'),
  pick('Carlos Arroyo', '2006-08'),
  pick('Ira Newble', '2003-05'),
  pick('Primož Brezec', '2005-07'),
  pick('Greg Anderson', '1989-91'),
]);
const exposedStar = buildTeamFeatureSnapshot(exposedStarTeam);
check(exposedStar.totalFga <= CAP_LIMIT, 'exposed-star fixture respects the real FGA cap');
check(detector('NON_SPACER_OVERLOAD', exposedStar).active, 'nonlinear non-spacer overload fires on real cramped personnel');
check(detector('HUNTABLE_STARTER_EXPOSED', exposedStar).active, 'starter weak links remain exposed despite strong back-line talent');
check(
  exposedStar.targetableStarterNames?.includes('Jalen Brunson'),
  'huntability evidence names the real targetable starter',
);
// 2026-12-22 (the user: re-pin to the new values): with Primeball 2.0 talent the bench dropoff reads 0.494, a hair under the
// 0.50 bar, so the concern no longer fires here; the pin keeps the fixture's premise — a sharp dropoff behind a 22-caps star.
check((exposedStar.benchDropoffScore ?? 0) >= 0.45 && exposedStar.totalFga >= 98, 'high star FGA plus sharp support dropoff (0.45+) behind the star');
check(exposedStar.deadRosterSlotCount === 0, 'role-aware nine-man rotation no longer creates an artificial dead slot');
check(!detector('DEAD_SLOT_HURTS_ROTATION', exposedStar).active, 'a fully used nine-man rotation does not trigger a false dead-slot concern');
check(!detector('DEAD_NINTH_SLOT_ACCEPTABLE', exposedStar).active, 'a fully used ninth player is not mislabeled as a dead-slot strength');

const exposedOutput = generateRosterInsights(exposedStar);
check(
  exposedOutput.allActiveInsights.some((insight) => insight.id === 'HUNTABLE_STARTER_EXPOSED') &&
    !exposedOutput.allActiveInsights.some((insight) => insight.id === 'MULTIPLE_DEFENSIVE_WEAK_LINKS'),
  'contextual exposed-starter detector suppresses the older generic weak-link message',
);
check(
  exposedOutput.allActiveInsights.some((insight) => insight.id === 'NON_SPACER_OVERLOAD') &&
    !exposedOutput.allActiveInsights.some((insight) => insight.id === 'MULTIPLE_NON_SPACERS'),
  'contextual nonlinear spacing detector suppresses the older generic non-spacer message',
);

// 2026-09-25, descriptions part 2: box-score detectors quote real numbers only, and a pre-3-point-
// line non-shooter is described as exactly that.
const oldSchool = team('old-school', [
  pick('Oscar Robertson', '1961-63'),
  pick('Jerry West', '1965-67'),
  pick('Elgin Baylor', '1960-62'),
  pick('Bill Russell', '1964-66'),
  pick('Wilt Chamberlain', '1966-68'),
  pick('Mark Eaton', '1983-85'),
  pick('Ricky Rubio', '2012-14'),
  pick('Rajon Rondo', '2009-11'),
  pick('Ben Wallace', '2002-04'),
]);
const oldSchoolSnapshot = buildTeamFeatureSnapshot(oldSchool);
check(
  oldSchoolSnapshot.players.filter((p) => (p.startYear ?? 0) < 1974).every((p) => p.defensiveStatsTracked === false),
  'pre-1973-74 spans are flagged as having no recorded steals/blocks',
);
const oldSchoolInsights = generateRosterInsights(oldSchoolSnapshot);
const quotedDefense = oldSchoolInsights.allActiveInsights.filter((i) => i.id === 'BALL_HAWKS' || i.id === 'SHOT_BLOCKING_ANCHOR');
check(
  quotedDefense.every((i) => !['Oscar Robertson', 'Jerry West', 'Elgin Baylor', 'Bill Russell', 'Wilt Chamberlain'].some((name) => i.message.includes(name))),
  'steals/blocks descriptions never quote a pre-1973-74 player',
);
// 2026-10-09: the non-shooter lines have several wordings now (insights.ts `vary`), so they are found
// by detector, not by a phrase.
const NON_SHOOTER_LINES = new Set(['NON_SPACER_OVERLOAD', 'NO_FRONTCOURT_SPACING', 'MULTIPLE_NON_SPACERS', 'LOW_STARTING_SPACING']);
const nonShooterLines = oldSchoolInsights.allActiveInsights.filter((i) => NON_SHOOTER_LINES.has(i.id) && i.message.includes('Wilt Chamberlain'));
check(
  nonShooterLines.length > 0 && nonShooterLines.every((i) => i.message.includes('3-point line')),
  'a pre-1980 non-shooter is described as playing before the 3-point line',
);

// 2026-09-25, user-reported live: "Kevin Durant, Steve Nash and Rudy Gobert are all stars who need the
// ball and a lot of shots" — Gobert barely touches the ball and Nash sets others up. Neither may
// be named as a shot-hungry star.
const durantNashGobert = generateRosterInsights(buildTeamFeatureSnapshot(team('durant-nash-gobert', [
  pick('Steve Nash', '2005-07'),
  pick('Klay Thompson', '2014-16'),
  pick('Kevin Durant', '2012-14'),
  pick('Draymond Green', '2015-17'),
  pick('Rudy Gobert', '2020-22'),
  pick('Andre Iguodala', '2011-13'),
  pick('Tyson Chandler', '2011-13'),
  pick('Shane Battier', '2005-07'),
  pick('Larry Smith', '1991-93'),
])));
check(
  durantNashGobert.allActiveInsights
    .filter((i) => /shots|need the ball|want the ball/.test(i.message) && /usage|USAGE|STAR_POWER_WITH/.test(i.id))
    .every((i) => !i.message.includes('Rudy Gobert') && !i.message.includes('Steve Nash')),
  'a pass-first creator (Nash) and a rim-running big (Gobert) are never called shot-hungry stars',
);

// 2026-09-05: the real-drafted-sample cross-team checks (two full seeded drafts + statistical
// sanity checks across all 32 resulting rosters) moved to testInsightsSlow.ts -- run separately
// in `npm test` but skipped by `npm run test:fast`. See that file's own docstring.
console.log('Roster insight (fast, fixture-only) tests complete.');
