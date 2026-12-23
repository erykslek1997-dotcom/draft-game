import { isTwilightWindow } from './veteran';
import { isRimProtector, isPerimeterDefender, usageWeight, isSelfCreatorFull, isCreator, dataUsageDemand } from './skills';
import { isPlusShooter } from './shooting';
import type { PlayerSpan, Position } from '../data/schema';
import { positionCompetence, positionCompetenceScore, realSecondaryPositions, FULL_SCORE } from './positionCompetence';
import { offPositionMinutes } from './minuteAllocation';
import { STRUCTURED_AI } from './structuredMode';
import { pickV2 } from './aiV2';
import { BACKUP_PAIRS, backupOptions, bigThreat, startedIrl, canStillComplete, keepsRoles, pairsFor, playsGuard, readStructure, STRUCTURE, STRUCTURE_STAR_TAL, AI_PRIME, AI_MIN_O_ON, isNoStartWindow } from './structuredRoster';
import { isRealRimProtector } from './rimProtection';
import { normalizePlayerName } from '../data/schema';
import {
  STARTER_SLOTS,
  ROSTER_SIZE,
  CAP_LIMIT,
  TEAM_COUNT,
  totalFga,
  topFiveFgaLegal,
  isPickCapLegal,
  isRealPositionFit,
  isPositionEligible,
  buildCheapestLookup,
  canFillFromLookup,
} from './positions';
import { computeOffensiveTalent, computeDefensiveTalent } from './talent';
// 2026-08-19: every real-talent read below uses `effectiveTalent` (tier-capped, the same number
// the displayed badge shows), not raw `computeTalent` — see that function's own docstring
// (grades.ts) for why.
// 2026-12-22 (LEGACY): AI widzi talent + LEGACY_T × LEGACY (tylko decyzje draftu; symulacja liczy zwykły talent).
import { aiTalent as effectiveTalent } from './legacy';
import { autoAssignRotation, projectedStarterValue, totalMinutesForPlayer, MAX_MINUTES_PER_PLAYER, GAME_MINUTES } from './rotation';
import { maxSustainableMinutes } from './durability';
import { computeOffensivePortability, computeDefensivePortability } from './portability';
import { computeSpacing } from './spacing';
import { computeFinishing } from './finishing';
import { spanEndYears, eraBaseline, LEAGUE_PACE_BASELINE } from './era';
import { isRimGravityScorer, isSelfSufficientEngine } from './offensiveProfile';
import { isD1D2D3Player } from './d1d2d3Lookup';
import { isSixthManProfile } from './sixthMan';
import { draftPool } from '../data/draftPool';
import { DRAFT_EXPERIMENT } from './draftExperiment';
import { madeAllNbaInSpan } from './allNbaLookup';
import { hashSeed, mixSeed } from './rng';
import { playoffBpm2ForSpan } from './playoffBpm2Lookup';
import { meetsStarterStandard } from './starterStandard';
import { ballHandlerCost } from './ballHandling';
import { teamSpacingValue } from './midrangeGravity';
import { usageForSpan } from './usageLookup';
import { playmakingScoreForPlayer } from './playmakingLookup';
import { envVar } from './env';

// ---------------------------------------------------------------------------
// dev debug — off by default, no cost on the hot path. `draft.ts` flips it on from a dev-only
// `window.draftDebug()` console hook (see GameShell). When on, every `pickForAi` call prints the
// finalists' full value breakdown and the lottery roll that chose between them, so a surprising
// AI pick can be traced to the exact term that inflated (or sank) its score.
// ---------------------------------------------------------------------------
let aiDraftDebug = false;
const AI_NEED = 1;
export function setAiDraftDebug(on: boolean): void {
  aiDraftDebug = on;
}

type ScoredEntry = { player: PlayerSpan; value: number; talent: number; debug?: Record<string, number> };

function logDraftDebug(
  roster: PlayerSpan[],
  pickNumber: number | undefined,
  top: ScoredEntry[],
  weights: number[],
  roll: number,
  totalWeight: number,
  chosenIndex: number,
): void {
  const label = pickNumber != null ? `pick #${pickNumber}` : 'pick';
  // eslint-disable-next-line no-console
  console.groupCollapsed(
    `%c[draft] ${label} — roster ${roster.length}/${ROSTER_SIZE} → ${top[chosenIndex]?.player.playerName} ${top[chosenIndex]?.player.spanLabel}`,
    'color:#4f8cff',
  );
  // eslint-disable-next-line no-console
  console.log(
    `lottery roll ${roll.toFixed(2)} / ${totalWeight} (weights ${weights.join(':')}) → index ${chosenIndex}`,
  );
  // eslint-disable-next-line no-console
  console.table(
    top.map((entry, i) => ({
      '': i === chosenIndex ? '►' : '',
      player: `${entry.player.playerName} ${entry.player.spanLabel}`,
      value: Number(entry.value.toFixed(1)),
      ...(entry.debug
        ? Object.fromEntries(
            Object.entries(entry.debug)
              .filter(([, v]) => Math.abs(v) > 0.05)
              .map(([k, v]) => [k, Number(v.toFixed(1))]),
          )
        : {}),
    })),
  );
  // eslint-disable-next-line no-console
  console.groupEnd();
}

/** A player this good is a generational, top-of-history peak (Jordan/LeBron/Curry/Hakeem
 * tier) that a real GM drafts regardless of roster redundancy — the "already have two
 * high-usage guys" discount below is real and correct for ordinary stars (a second shot-heavy
 * wing does genuinely compete for touches), but it was firing the same way on LeBron and Curry
 * as it does on a merely-good third scorer, sliding max-or-near-max talent (TAL 96-100) many
 * picks past where the peak-value principle says it should go. Scoped narrowly to the very top
 * of the talent scale so ordinary redundancy logic is untouched for everyone else. */
const ELITE_TALENT_REDUNDANCY_EXEMPTION = 95;

/**
 * 2026-08-14, user-diagnosed (real draft export: Dwyane Wade 2008-10, TAL97/FGA20.8, fell to
 * pick #42 — well past Terry Porter 1989-91, TAL90/FGA11.9, picked #20). Root-caused, not
 * guessed: `value = talent*rampedNeed - fga*fgaPenalty - ...` treats FGA cost identically for
 * every talent level, but `fgaPenalty` itself rises with pressure (BASE_FGA_PENALTY 0.4 up to
 * MAX_FGA_PENALTY 1.3 — see those constants below). Solving `talent_A - talent_B = (fga_A -
 * fga_B) * fgaPenalty` for Wade vs Porter: the crossover sits at fgaPenalty≈0.79 — comfortably
 * inside the real 0.4-1.3 range, so at ordinary late-draft pressure a cheaper very-good player
 * mechanically outvalues a more expensive true peak on this term alone, the exact same shape of
 * problem `ELITE_TALENT_REDUNDANCY_EXEMPTION` above already exists to fix for the redundancy
 * discount ("a real GM drafts [him] regardless of X") — just via a different term. Same
 * philosophy, same threshold, applied to `fgaPenalty` instead: SOFTENED (not waived, unlike the
 * redundancy exemption) — a true peak still has to fit under the cap at all (`isPickCapLegal`
 * governs that separately and is untouched), this only stops the soft cost term from
 * mechanically discounting him below a cheaper merely-very-good alternative. 0.5 keeps a real
 * peak (talent 7 above a candidate, Wade vs Porter's exact gap) ahead across the ENTIRE real
 * pressure range 0.4-1.3, not just at one end — solved directly: 7 >= (fga_A-fga_B) *
 * MAX_FGA_PENALTY * dampening requires dampening <= ~0.6; 0.5 leaves real margin rather than
 * sitting right at the edge.
 *
 * 2026-09-09: a hard gate at `ELITE_TALENT_REDUNDANCY_EXEMPTION` (95) meant a genuine high-usage
 * star just below it ate the FULL FGA penalty — measured directly, T-Mac 2000-02 (eTAL 92, FGA
 * 21.6) fell past pick 96 (round 7) in the AI order across 4 seeds while zero of 29 real human
 * rosters left him that late. The 0.5 endpoint and the >=95 behaviour are unchanged; the gate is
 * now a linear ramp so a star at eTAL 88 gets nothing and one at 92 gets ~0.71 dampening —
 * partial relief proportional to how elite the peak actually is, the same "softened not waived"
 * shape the 0.5 was chosen for.
 */
const ELITE_TALENT_FGA_PENALTY_DAMPENING = 0.5;
/** Below this eTAL the FGA-penalty dampening does not apply at all; from here it ramps linearly
 * down to `ELITE_TALENT_FGA_PENALTY_DAMPENING` at `ELITE_TALENT_REDUNDANCY_EXEMPTION`. */
const ELITE_TALENT_FGA_DAMPENING_RAMP_START = 88;

function eliteTalentFgaPenaltyDampening(talent: number): number {
  if (talent <= ELITE_TALENT_FGA_DAMPENING_RAMP_START) return 1;
  if (talent >= ELITE_TALENT_REDUNDANCY_EXEMPTION) return ELITE_TALENT_FGA_PENALTY_DAMPENING;
  const progress =
    (talent - ELITE_TALENT_FGA_DAMPENING_RAMP_START) /
    (ELITE_TALENT_REDUNDANCY_EXEMPTION - ELITE_TALENT_FGA_DAMPENING_RAMP_START);
  return 1 - progress * (1 - ELITE_TALENT_FGA_PENALTY_DAMPENING);
}

/**
 * User-diagnosed (2026-08-05, playtest: "Howard top4, skąd to się bierze?"): the draft VALUE
 * formula's flat `- fga * fgaPenalty` term doesn't distinguish a genuine top-of-history peak
 * from a merely-very-good player who's simply cheap because he's not an offensive engine — a
 * player with real elite TAL but unusually low FGA gets the SAME dollar-amount cost credit as
 * one with equally low FGA but earned it by being a true low-usage floor-spacer, and that credit
 * is proportionally decisive exactly at the tier where a handful of points separates "legendary
 * peak" from "very good, cheap." Confirmed directly: Dwight Howard's 2009-11 peak (TAL94,
 * FGA11.7 — the lowest FGA of any TAL90+ span in the whole pool by a wide margin) computes to
 * value 89.3, **rank #7 of 328** in the deterministic round-1 ranking, ahead of Hakeem, Shaq,
 * and just behind Kareem — not because his TAL rivals theirs, but because his FGA is roughly
 * half of theirs (Hakeem 20.4, Shaq 18.2, Kareem 19.0) at a similar TAL.
 *
 * Root-caused, not guessed: checked every TAL>=85 center against real per-position-band FGA
 * percentiles (`scripts` — temp, not kept) before picking a threshold. **Scoped to exactly the
 * population that's actually cheap because it isn't an offense** — `primaryPosition === 'C'`
 * (this pattern doesn't occur at PF at all in this dataset, checked directly) AND
 * `computeOffensiveTalent(p) < LOW_OFFENSE_BIG_OTAL_CEILING` AND
 * `p.fga < LOW_USAGE_BIG_FGA_CEILING`. Both conditions matter: OTAL alone would also catch real
 * high-volume post scorers whose O-TAL reads low on the ladder despite taking 18-21 shots a game
 * (peak Hakeem, Ewing, DeMarcus Cousins) — adding the FGA<15 condition leaves every one of those
 * genuinely untouched (checked directly: zero false positives among TAL>=85 centers with FGA>=15
 * regardless of how low their OTAL reads) and narrows the population to exactly 6 span entries
 * in the whole ~3100-span pool: three Dwight Howard spans, Alonzo Mourning 1998-00, David
 * Robinson's declining-usage 1997-99, and Shaq's declining-usage 2003-05 — real "cheap because
 * genuinely low-usage defensive anchor" cases, not a broad rim-protector penalty. Elite
 * playmaking guards with similarly low FGA (Magic, Stockton, Chris Paul, Nash) are structurally
 * excluded by the position check alone — they earn their low FGA through real, high O-TAL
 * playmaking value, which this malus was never meant to touch.
 *
 * Proportional to the actual shortfall (not a cliff) and capped low — this should nudge a real
 * outlier down a handful of ranks, not erase a genuine talent edge the way an uncapped penalty
 * risked doing for e.g. the old MAX_FGA_PENALTY before it was lowered (see that constant's own
 * history above).
 */
// Exported so `scoring.ts`'s defensive-center-needs-a-playmaker floor check (2026-09-23) can
// reuse this exact "cheap because it isn't an offense" population instead of a second copy.
export const LOW_OFFENSE_BIG_OTAL_CEILING = 75;
export const LOW_USAGE_BIG_FGA_CEILING = 15;
const LOW_USAGE_BIG_MALUS_SCALE = 1;
const MAX_LOW_USAGE_BIG_MALUS = 5;

function lowUsageBigMalus(p: PlayerSpan): number {
  if (p.primaryPosition !== 'C') return 0;
  if (computeOffensiveTalent(p) >= LOW_OFFENSE_BIG_OTAL_CEILING) return 0;
  if (p.fga >= LOW_USAGE_BIG_FGA_CEILING) return 0;
  const shortfall = LOW_USAGE_BIG_FGA_CEILING - p.fga;
  return Math.min(MAX_LOW_USAGE_BIG_MALUS, shortfall * LOW_USAGE_BIG_MALUS_SCALE);
}

/**
 * 2026-08-05, user explicit ask (John Stockton: "drafted too fast"): the same underlying dynamic
 * `lowUsageBigMalus` exists to fix — a real elite TAL at a very low FGA cost dominates the draft
 * VALUE formula regardless of whether a real GM would actually take him that early — but that
 * malus is deliberately gated to `primaryPosition === 'C'` AND excludes high-O-TAL players by
 * design, specifically so Magic/Stockton/Chris Paul/Nash-type elite playmakers (who genuinely
 * earn their low FGA through real, high-O-TAL playmaking value) are untouched. The user is now
 * explicitly asking to touch exactly that excluded population anyway — a real, considered
 * decision to reopen, not a bug fix, so scoped as its own smaller, separate malus rather than
 * loosening the original's gates (which would also affect Dwight Howard/Mourning/etc. in ways
 * never asked for).
 *
 * No O-TAL gate at all (the whole point), no position restriction, but **capped much lower**
 * than Howard's (3 vs 5) and requires a much higher TAL floor (85) — this population (elite
 * low-usage playmakers) does earn real value through their game, just apparently not enough for
 * a real GM to draft them quite this fast on cap efficiency alone. Excludes C entirely to avoid
 * double-counting with `lowUsageBigMalus`, which already covers that population with its own
 * larger, purpose-built cap.
 */
const ELITE_LOW_USAGE_TAL_FLOOR = 85;
const ELITE_LOW_USAGE_FGA_CEILING = 15;
const ELITE_LOW_USAGE_MALUS_SCALE = 0.4;
const MAX_ELITE_LOW_USAGE_MALUS = 3;

function eliteLowUsageDraftMalus(p: PlayerSpan): number {
  if (p.primaryPosition === 'C') return 0;
  if (p.fga >= ELITE_LOW_USAGE_FGA_CEILING) return 0;
  if (effectiveTalent(p) < ELITE_LOW_USAGE_TAL_FLOOR) return 0;
  const shortfall = ELITE_LOW_USAGE_FGA_CEILING - p.fga;
  return Math.min(MAX_ELITE_LOW_USAGE_MALUS, shortfall * ELITE_LOW_USAGE_MALUS_SCALE);
}

/**
 * 2026-08-06, user's own hand-graded sub-ranking within the "Legend" tier (the CSV export
 * this file's own value formula doesn't otherwise distinguish — every one of these 16 sits at
 * TAL94-98, close enough that ordinary need/FGA-penalty noise can and does flip their relative
 * draft order).
 *
 * Keyed by (name, spanLabel) — same shape as `POSITION_OVERRIDES` in players.ts — not name
 * alone: a flat per-player bonus would apply identically to every span of that person the AI
 * might ever see, including a real decline-era Jordan span far below his actual "Legend"
 * one. The user's tier list is about these specific peak seasons, not a blanket "always prefer
 * this person" rule, so only the exact span from the Greatest Peak export gets the bonus
 * (`greatestPeakTierBonus` below actually matches by name + TAL-equality — see its own
 * docstring for why, a separate real bug fix, not a reopening of this scoping decision).
 *
 * **2026-08-07 follow-up, magnitude softened, user's own explicit ask**: the original bonus
 * (1000/600/200, "twardy priorytet" — hard priority, confirmed to mean dominates need/talent/FGA
 * entirely) was working exactly as designed once the name-matching bug above was fixed — but
 * fixing that bug made a real side effect fully visible for the first time: these 16 names now
 * drafted in literally 30/30 simulated games (measured directly), which reads as scripted/boring
 * over a longer play session, the user's own follow-up complaint. Rather than reopen the
 * "should legends get a real, permanent priority" decision itself, softened the MAGNITUDE from an
 * absolute lock to a strong-but-beatable nudge: 60/35/15, chosen empirically (grid-tested via a
 * temp simulation script, not guessed) to land these 16 in the pick-1-8 range the large majority
 * of the time while leaving real headroom for an unusually cheap/high-need non-tiered elite
 * (TAL 90+) to occasionally win the pick outright — measured: tier-1 names' average pick moved
 * from a locked ~1-3 to ~2-5 with real spread, still comfortably early, no longer deterministic.
 */
const GREATEST_PEAK_DRAFT_TIERS: Record<string, 1 | 2 | 3> = {
  'michael jordan|1988-90': 1,
  'lebron james|2008-10': 1,
  'stephen curry|2014-16': 1,
  'larry bird|1985-87': 2,
  'hakeem olajuwon|1992-94': 2,
  'nikola jokic|2023-25': 2,
  'magic johnson|1988-90': 2,
  'david robinson|1990-92': 2,
  'tim duncan|2001-03': 2,
  'kevin garnett|2002-04': 2,
  'kevin durant|2012-14': 2,
  'giannis antetokounmpo|2020-22': 2,
  'shai gilgeous-alexander|2024-26': 3,
  'anthony davis|2018-20': 3,
  'victor wembanyama|2024-26': 3,
  // 2026-08-06 fix: the '2023-25' span (his raw-highest-TAL one, TAL96) has
  // `maxSustainableMinutes === 0` — enough real missed games in that stretch that
  // `isDraftableDurability` in this same file excludes it from the AI's candidate pool
  // entirely, so a tier bonus keyed to it would never fire (confirmed directly: he sat
  // undrafted through a full auto-finished draft). '2021-23' is the closest actually-
  // draftable equivalent — same TAL96, same "Legend" tier per grades.ts.
  'joel embiid|2021-23': 3,
  // 2026-09-17, real playtester feedback ("Shaq spada za daleko" — Shaq falls too far): he was
  // simply never in this map at all, despite his real peak (1999-01, TAL 97) grading "Greatest
  // peak" — the same tier as Hakeem/Jokić/Magic, all of whom already carry this protection.
  // Confirmed the omission actually bites: a 10-seed natural-draft harness had him falling to
  // picks 13-18 in every single seed, never earlier — exactly the AI-value-formula-fails-to-
  // protect-a-legend pattern this map exists to prevent for the other 16 names. Tier 2 (not 1),
  // matching the Hakeem/Jokić/Magic/Duncan/Garnett peer group his real TAL sits alongside, not
  // the Jordan/LeBron/Curry tier-1 trio.
  'shaquille o\'neal|1999-01': 2,
};
const GREATEST_PEAK_TIER_BONUS: Record<1 | 2 | 3, number> = { 1: 60, 2: 35, 3: 15 };

/**
 * 2026-08-07, real bug found from live-game reports ("Jordan spadł 4 razy + raz LeBron" — Jordan
 * and LeBron sliding to picks 25-27 despite this exact tier-1 bonus existing to prevent it).
 * Root-caused precisely, not guessed: the real game (`draft.ts`) never hands `pickForAi` the
 * full multi-span `draftPool` this map was written against — it uses `peakDraftPool.ts`, which
 * keeps exactly ONE span per real player (their single highest-`computeTalent` one), with ties
 * broken by first-in-array-order, which is arbitrary/unrelated to which span this hardcoded list
 * happens to name. Checked directly: Jordan has FIVE separate spans tied at his own max (TAL 98:
 * 1986-88, 1987-89, 1988-90, 1989-91, 1990-92) and `peakDraftPool` happened to keep `1987-89` —
 * not the `1988-90` this map names, so the exact-span key match failed and Jordan got ZERO of
 * his +1000 bonus in every real game, falling back to ordinary need/talent scoring like anyone
 * else. LeBron has EIGHT ties at TAL 98 and landed on `2010-12` in the peak pool, not this map's
 * `2008-10` — same failure. Curry (`2014-16`) and Wembanyama (`2024-26`) happened to match by
 * coincidence, which is exactly why only Jordan/LeBron showed the symptom in the user's reports.
 *
 * Fix: match by NAME, and require the candidate's own `computeTalent` to equal the TAL of the
 * exact span this map names (precomputed once below from the real `draftPool`, not re-derived
 * per call) — any span TIED at that same real peak value counts as "this player's greatest
 * peak," which `peakDraftPool`'s own selection logic already guarantees is the only span of
 * that person pickForAi ever sees in the real game anyway. This does NOT reopen the original
 * "must be a specific named peak span, not just any span of this person" protection this map's
 * own docstring describes (e.g. never letting a real decline-era Jordan span qualify) — a
 * lower-TAL span still fails the equality check outright, exactly as before.
 */
const GREATEST_PEAK_TIER_BY_NAME: Map<string, { tier: 1 | 2 | 3; tal: number }> = new Map();
for (const [key, tier] of Object.entries(GREATEST_PEAK_DRAFT_TIERS)) {
  const separatorIndex = key.indexOf('|');
  const name = key.slice(0, separatorIndex);
  const spanLabel = key.slice(separatorIndex + 1);
  const span = draftPool.find((p) => normalizePlayerName(p.playerName) === name && p.spanLabel === spanLabel);
  if (span) GREATEST_PEAK_TIER_BY_NAME.set(name, { tier, tal: effectiveTalent(span) });
}

function greatestPeakTierBonus(p: PlayerSpan): number {
  if (!DRAFT_EXPERIMENT.greatestPeakBonus) return 0;
  const entry = GREATEST_PEAK_TIER_BY_NAME.get(normalizePlayerName(p.playerName));
  if (!entry) return 0;
  const below = entry.tal - effectiveTalent(p);
  const share = Math.max(0, Math.min(1, 1 - (below - GREATEST_PEAK_WINDOW.full) / (GREATEST_PEAK_WINDOW.none - GREATEST_PEAK_WINDOW.full)));
  return GREATEST_PEAK_TIER_BONUS[entry.tier] * share;
}
/**
 * 2026-11-04, the user ("Shaq 00-02 jest tańszy, dlaczego AI woli tego droższego?"): the legend
 * bonus went to the peak window only, so Shaq 2000-02 (TAL 96, 1.4 FGA cheaper) gave up 35 points
 * to 1999-01 (97) and lost every time. Full within `full` TAL of the peak (`WINDOW_EQUAL.within`),
 * gone `none` under it.
 */
const GREATEST_PEAK_WINDOW = { full: 5, none: 8 };

/**
 * 2026-10-29, the user after a live draft (Porter, Butler and Porziņģis in round 2, Kawhi to 23,
 * Chris Paul to 42, Malone to 55, Barkley to 112, and a five built from what fell: "w pewnym
 * momencie powinien wchodzić zdrowy rozsądek"; a slightly weaker AI is fine if it stops absurd
 * fives). Measured on scripts/measureStarPower.ts (TODO.md, "AI draftu: bezpiecznik"):
 *  - `fallNet`: a player whose TAL ranks him `fallSlack` picks (a round) above the current pick is
 *    weighed against the normal pick by the team score and taken if his team is within
 *    `fallFitMargin` of it. Taken outright at first (6 all-AI drafts: picks with a player 8+ TAL
 *    better on the board 27 → 11 a draft, the worst fall 73 → 21, AI Overall 80.8 → 79.3, the loss
 *    all in fit −5 and spacing −4 — stars who don't fit), hence the check.
 *  - `playmakingByBallShare`: the second-playmaker discount follows the ball-share cost the team
 *    score charges (ballHandling.ts), not "7+ assists": Overall unchanged, the worst fall 73 → 33.
 *  - `fallHandlerCost` (2026-11-04, the user: Oscar beside Chris Paul): the net never takes a player
 *    who adds this much ball-share cost to the five (Oscar beside Paul 1.79, Penny beside Wade 0.71).
 * Tried and dropped (no effect): talent-only first picks, the team-score lookahead from the second
 * pick, a cap on the need multiplier, a talent exemption from the playmaker discount.
 * Mutable so the measurement can switch each off.
 */
export const AI_STAR_RULES = { fallNet: true, fallSlack: 48, fallFitMargin: 0.5, playmakingByBallShare: true, fallHandlerCost: 0.7 };
/** How many of the fallen (best TAL first) the net weighs by the team score. */
const FALL_NET_CHECKED = 4;
const FALL_NET_FROM_PICK = 20;
/** Every player's best TAL across his windows, highest first: where TAL says he goes. */
let bestTalentsDesc: number[] | null = null;
function talentRankPick(talent: number): number {
  if (!bestTalentsDesc) {
    const best = new Map<string, number>();
    for (const p of draftPool) {
      const k = normalizePlayerName(p.playerName);
      best.set(k, Math.max(best.get(k) ?? 0, effectiveTalent(p)));
    }
    bestTalentsDesc = [...best.values()].sort((a, b) => b - a);
  }
  let lo = 0;
  let hi = bestTalentsDesc.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bestTalentsDesc[mid] > talent) lo = mid + 1;
    else hi = mid;
  }
  return lo + 1;
}

/** See the "steal" safety-net's own comment on its one use site (`pickForAi`) for the full case.
 * Measured against Kevin Garnett 2002-04's own real observed range (picks 9-15 across 15 fresh
 * drafts, `scripts` — temp, not kept) — comfortably past the worst legitimate lottery outcome
 * seen, so this only ever fires on a genuine tail case, never on ordinary variance. */
const STEAL_PICK_THRESHOLD = 20;

/**
 * 2026-08-06, user-reported (playtest: "centers playing at other positions... może brakuje
 * graczy na innych pozycjach w bazie?"). Root-caused, not guessed — measured directly
 * (`scripts/checkOffPositionBreakdown.ts`, `scripts/checkCenterOverdraft.ts`,
 * `scripts/checkTalentByPosition.ts`): it's NOT a database shortage (PF actually has slightly
 * *more* distinct players than C, 64 vs 65 — essentially even). Two real formula-level causes
 * instead: (1) the top-16 average raw TAL for centers (92.2) is higher than every other
 * position, PF included (83.1) — so pure best-player-available keeps grabbing centers even once
 * a team's real need is met; (2) nearly 2x as many centers as PFs carry the `RIM_PROTECTOR_ROLES`
 * tag (60 vs 39), so the existing `lacksRimProtection` need-bonus above gets satisfied by another
 * center almost twice as often as by a real PF. Net effect measured directly: teams draft 2.5
 * centers per roster on average vs only 1.4 PFs, so the leftover centers get stuffed into the PF
 * starter slot by `autoAssignRotation`'s fallback tiers — exactly the "centers playing at other
 * positions" pattern reported (`PF<-C` was 64 of 177 total off-position starter cases, by far the
 * single largest pattern, more than triple the next-largest).
 *
 * Fix: extend the SAME discount mechanism already used for high-usage offensive redundancy
 * (`needs.usageWeight` above) to same-PRIMARY-POSITION redundancy generally — not center-
 * specific, so it also softens the smaller SF/SG/PG echoes of the same pattern in the data. Once
 * a roster already has real depth at a position (starter + 1 real backup, i.e. 2 real fits),
 * further same-position picks get discounted, scaling with how far past that the roster already
 * is. Same `ELITE_TALENT_REDUNDANCY_EXEMPTION` gate as the usage-weight discount — a genuine
 * top-of-history peak still gets drafted regardless of how many same-position players a team
 * already has, this only discourages piling up ordinary/good-but-not-legendary same-position
 * depth past what the roster can actually use.
 */
const REAL_FIT_REDUNDANCY_THRESHOLD = 2;
const REAL_FIT_REDUNDANCY_DISCOUNT = 0.4;
const MAX_REAL_FIT_REDUNDANCY_DISCOUNT = 1.5;

/**
 * 2026-08-16, user's explicit strategic principle ("centra i tak się znajdą" — teams should
 * prioritize backup PG/SG/SF/PF first, since a real backup center can always be found later):
 * root-caused via a direct diagnostic (`scripts/_checkZeroMinutePlayers.ts`, deleted after use,
 * 4x16 teams) that a THIRD real-fit C (past the general redundancy threshold above) drafted onto a
 * roster still ends up at literally ZERO real minutes ~3% of the time (Marcus Camby drafted behind
 * an already-covered Rudy Gobert, matching the user's own screenshot exactly) — real cap spent for
 * nothing. The general `samePositionRedundancyDiscount` above already exists for exactly this and
 * fires the same way at every position, but its 1.5-point cap on `need` isn't enough to outweigh a
 * genuinely high-TAL redundant center's own raw talent edge (the same "need is a MULTIPLIER on
 * structurally higher big-man TAL" dynamic already root-caused twice this session, for PG bench
 * share and for bench self-creators).
 *
 * Deliberately position-SPECIFIC this time, not a reopening of the general mechanism's own
 * "not center-specific" design choice — every measurement this session (cheap-tier pool inclusion,
 * zero-real-fit-depth rate, this zero-minute check) consistently shows C as the one position that's
 * genuinely, structurally deep and recoverable late, unlike PG/SF's real scarcity. A flat
 * ACROSS-THE-BOARD "prefer non-C" bonus was already tried once this session and reverted for
 * overcorrecting (severe-backup rate 18.8%->23.4%, guards forced into a newly-EMPTY C slot) — this
 * is narrower: it only strengthens the EXISTING redundancy discount specifically for C, still gated
 * on the same `REAL_FIT_REDUNDANCY_THRESHOLD`, so it can never fire on a roster that doesn't
 * already have 2 real C fits (i.e., it can never cause C to go empty — the exact failure mode of
 * the reverted attempt).
 *
 * Measured (`scripts/_checkCRedundancyEffect.ts`, deleted after use, 4x16 teams): zero-total-
 * minute drafted players dropped 0.39%->0.20% (halved), while C's own zero-real-fit-depth rate
 * stayed at 0.0% — confirming the exact failure mode of the earlier flat attempt did NOT
 * reproduce here. Severe-backup rate held in the same healthy band (7.8%->9.4%, within this
 * session's run-to-run noise). `npx tsc -b`/`npm test` clean.
 */
const C_REDUNDANCY_EXTRA_DISCOUNT_SCALE = 1.5;
const MAX_C_REDUNDANCY_EXTRA_DISCOUNT = 4;

function samePositionRedundancyDiscount(roster: PlayerSpan[], p: PlayerSpan): number {
  const realFits = roster.filter((r) => isRealPositionFit(r, p.primaryPosition)).length;
  if (realFits < REAL_FIT_REDUNDANCY_THRESHOLD) return 0;
  const excess = realFits - REAL_FIT_REDUNDANCY_THRESHOLD + 1;
  const base = Math.min(MAX_REAL_FIT_REDUNDANCY_DISCOUNT, excess * REAL_FIT_REDUNDANCY_DISCOUNT);
  if (p.primaryPosition !== 'C') return base;
  const extra = Math.min(MAX_C_REDUNDANCY_EXTRA_DISCOUNT, excess * C_REDUNDANCY_EXTRA_DISCOUNT_SCALE);
  return base + extra;
}

/**
 * 2026-10-29 (the user's auto-finished draft: Jokic, then Embiid at pick 21 — two MVP centres, one
 * forced to a four he never played; `scripts/measureAiTwinCentres.ts`: the strategies took two 90+
 * centres for 6% of 80 teams, mostly a pair one of whom plays the four — Duncan or Wembanyama —
 * and twice two who can't): a starter-grade centre next to one already on the roster, when neither
 * plays the four at least as a stretch, costs `TWIN_CENTRE.share` value a TAL point past
 * `TWIN_CENTRE.floor`. Twin towers who can (Duncan + Wembanyama) and backup centres are untouched.
 */
/** 2026-11-04, the user (Chicago: Barkley 1989-91 beside Giannis 2020-22, both fours only; Boise:
 * Embiid beside Robinson): every position, not only centre — a star who plays one position only
 * beside a star who plays only the same one. 0.8 -> 1.2 a TAL point past the floor. */
const TWIN_CENTRE = { floor: 80, share: 1.2 };
// A part-time second position (a centre's 0.6 at the four: Embiid, Wembanyama, Bam) is not a real
// one for this cost — two such centres still collide (2026-11-04, round-2 review).
const onlyPosition = (p: PlayerSpan): boolean =>
  (['PG', 'SG', 'SF', 'PF', 'C'] as const).every((slot) => slot === p.primaryPosition || positionCompetenceScore(p, slot) < FULL_SCORE);
function twinCentrePenalty(roster: PlayerSpan[], p: PlayerSpan): number {
  if (!onlyPosition(p)) return 0;
  const talent = effectiveTalent(p);
  if (talent < TWIN_CENTRE.floor) return 0;
  const blocked = roster.some((r) => r.primaryPosition === p.primaryPosition && onlyPosition(r) && effectiveTalent(r) >= TWIN_CENTRE.floor);
  return blocked ? TWIN_CENTRE.share * (talent - TWIN_CENTRE.floor) : 0;
}

/** Real usage, or before 1977-78 a read from shots on today's pace (same scale). */
const usageOf = (x: PlayerSpan): number =>
  usageForSpan(x)?.usgPct ?? 0.1 + 0.009 * x.fga * (LEAGUE_PACE_BASELINE / eraBaseline(x.spanLabel).pace);
/**
 * 2026-11-04, the user's review of 10 AI drafts ("albo Wade albo Harden, po co obu"; Kobe + Harden,
 * SGA + Kobe, Payton, Frazier, Arenas beside McMillan — the most frequent note): from the first pick,
 * a perimeter scorer who needs the ball beside a perimeter star who already has it costs value —
 * `SECOND_BALL.points` at full overlap, read from both players' usage.
 */
const SECOND_BALL = { star: 0.28, from: 0.25, full: 0.32, points: 14 };
function secondBallStarPenalty(roster: PlayerSpan[], p: PlayerSpan): number {
  const perimeter = (x: PlayerSpan) => x.primaryPosition !== 'PF' && x.primaryPosition !== 'C';
  if (!perimeter(p)) return 0;
  const star = roster.filter(perimeter).reduce((m, x) => Math.max(m, usageOf(x)), 0);
  if (star < SECOND_BALL.star) return 0;
  return SECOND_BALL.points * Math.max(0, Math.min(1, (usageOf(p) - SECOND_BALL.from) / (SECOND_BALL.full - SECOND_BALL.from)));
}
/**
 * 2026-11-04, the same review (Don Buse 28 minutes, Don Reid, Tony Allen beside Sefolosha off the
 * bench, Crowder 38 minutes: "PG z tak niskim TAL w ataku nie powinni być brani pod uwagę"): a
 * player who brings no offense (O-TAL under `NO_OFFENSE.otal`) costs value for every such player
 * already on the roster — one defensive specialist is a role, a bench of them is a hole.
 */
const NO_OFFENSE = { otal: 45, perPlayer: 6, max: 14 };
function noOffenseStackPenalty(roster: PlayerSpan[], p: PlayerSpan): number {
  if (computeOffensiveTalent(p) >= NO_OFFENSE.otal) return 0;
  const already = roster.filter((x) => computeOffensiveTalent(x) < NO_OFFENSE.otal).length;
  return Math.min(NO_OFFENSE.max, already * NO_OFFENSE.perPlayer);
}

interface NeedContext {
  emptySlots: Position[];
  /** 2026-10-01: `emptySlots` plus every slot whose starter misses the user's starter standard
   * (`meetsStarterStandard`, starterStandard.ts: TAL 65, or a role starter who both spaces and
   * defends). Read only by the hole-urgency need bonus and the GM-taste cut in `pickForAi`; every
   * older `emptySlots` mechanism keeps its own meaning. */
  holeSlots: Position[];
  /** Has a real starter, but no realistic backup at all yet — distinct from `emptySlots`
   * (no starter) so bench-round picks still have a positional signal to follow once the
   * starting five is set, instead of going position-blind for the remaining 3-4 rounds. */
  thinSlots: Position[];
  /** 2026-08-15, user-reported (draft exports: Amir Johnson drafted as a duplicate PF while
   * Gerald Wallace — already on the roster, SF primary — was already realistically covering PF
   * minutes; same pattern with Dāvis Bertāns drafted over an already-rostered Wally Szczerbiak).
   * Subset of `thinSlots` above where the roster already has at least one player who reaches the
   * slot via the SAME adjacent-fallback tier `autoAssignRotation`'s own `REALISTIC_TIERS` uses to
   * fill real bench minutes there (`isPositionEligible` true, `isRealPositionFit` false — a
   * one-spot-away stretch, not a true primary/secondary fit). `thinSlots` itself stays untouched
   * (it still needs to answer "does this slot have 2 REAL fits," a real roster-construction
   * question independent of this), but the draft-time need bonus built from it was treating a
   * slot backed by nothing beyond a loose fallback player exactly the same as one with genuinely
   * nobody at all — routinely spending a late pick on a fully duplicate real-fit specialist
   * instead of the team's actual biggest remaining gap (both real examples above: the redundant
   * pick's FGA should have gone to a genuinely uncovered bench PG/PG-thin slot instead). */
  looselyBackedThinSlots: Position[];
  /** Starters' minutes-weighted-equivalent average `computeSpacing` (0-100), 50 (neutral) for
   * an empty roster. 2026-08-07, user-reported (6 independent playtest teams: spacing scores
   * of ~40, including at least one — Detroit — with an otherwise well-chosen starting five,
   * ruling out "just bad talent picks" as the explanation). The previous signal,
   * `lacksSpacing` (`!starterPlayers.some(isPlusShooter)`), was purely binary — satisfied
   * permanently by a SINGLE plus-shooter (SPACING>=65) anywhere in the five, after which the
   * AI had zero further incentive to draft anyone else who shoots, even though the team's real
   * `spacingScore` (`scoring.ts`) is a minutes-weighted average across all five, not a "do we
   * have at least one" check — a team can clear the binary gate while still averaging well
   * below a good real-game spacing number. Same continuous, deficit-scaled shape as
   * `avgDefensivePortability` below (which replaced an analogous binary defense signal
   * earlier), not a second copy of the same idea under a new name — spacing had no continuous
   * equivalent yet, unlike defense. */
  avgSpacing: number;
  lacksRimProtection: boolean;
  /** How many current STARTERS carry a real perimeter-defender role (`PERIMETER_DEFENDER_ROLES`).
   * 2026-09-09: replaced a binary `lacksPerimeterDefense` — the AI-vs-human draft comparison
   * (D1 + D1S2) showed the AI takes exactly ONE 3-and-D wing and then never values another, so
   * Iguodala / OG Anunoby / Danny Green-tier connectors real humans stack 2-3 of never came off
   * the board. The `need` bonus below now tapers over the first two rather than vanishing after
   * the first. */
  perimeterDefenderStarterCount: number;
  usageWeight: number;
  /** Starters' average D-POR (`computeDefensivePortability`), 50 (a neutral mid-scale default)
   * for an empty roster. 2026-08-06, user's explicit ask after the O-POR/D-POR split landed:
   * "overall" portability never fed the AI at all (checked directly — neither `aiDrafter.ts` nor
   * `scoring.ts` referenced it before today), so this is genuinely new draft behavior, not a
   * refactor of existing logic. Continuous rather than the categorical `lacksRimProtection`/
   * `lacksPerimeterDefense` above (which only ask "does the team have ANY tagged defender") —
   * this asks "how defensively replaceable is the team's current starting five," and feeds a
   * magnitude-scaled bonus below rather than a flat one. */
  avgDefensivePortability: number;
  /** True if starters already include a real, elite-level playmaking hub (real apg, not
   * archetype-tagged — see `ELITE_PLAYMAKING_APG_THRESHOLD` below for why apg and not
   * `HIGH_USAGE_ARCHETYPE_WEIGHT`). 2026-08-07, user-reported (San Diego Bobcats): a team
   * with Magic Johnson already at PG kept drafting Domantas Sabonis at C — "team should be
   * targeting a defensive center, doesn't need a passing center when it already has Magic."
   * Root-caused: `usageWeight`'s existing redundancy discount only fires past a threshold of 2.0
   * combined usage-weight, which a single Primary Ball Handler (weight 0.5) never reaches alone
   * — and even if it did, Sabonis's own archetype (`Versatile Big`/`Post Scorer`, checked
   * directly against the pool) was never in `HIGH_USAGE_ARCHETYPE_WEIGHT` to begin with, since
   * that map is about ON-BALL SCORING usage (isolation/shot creation), not hub-passing — a real,
   * different skill the existing taxonomy has no entry for at all. Distinct mechanism, gated
   * separately below. */
  hasElitePlaymaking: boolean;
  /** The current five, for the ball-share cost a candidate would add (`playmakingByBallShare`). */
  starterPlayers: PlayerSpan[];
  /** 2026-08-07, offensiveProfile.ts synergy signals (shot-diet + playmaking gravity from the
   * user's zone-efficiency/playmaking CSV batch — explicitly NOT wired into computeTalent).
   * True if a starter is rim-dominant (Shaq/Giannis/LeBron per the user's a/c examples) — the
   * team should actively favor shooters beyond what `avgSpacing`'s general deficit already asks
   * for, since this player's specific value depends on it. */
  hasRimGravityStarter: boolean;
  /** True if a starter is a self-sufficient offensive engine (Nash per the user's d example —
   * elite playmaking, no dominant shot zone) — the team needs two-way/defensive complements more
   * than it needs another high-usage offensive piece. */
  hasSelfSufficientEngineStarter: boolean;
  /** 2026-08-08, user-reported: bench units often have nobody who can "pociągnąć grę" (carry
   * scoring load) once the starters sit — root-caused to `usageWeight`'s redundancy discount
   * below firing against Shot Creator/Slasher candidates in BENCH rounds too, purely because
   * `usageWeight` itself is starter-only (see its own docstring) with no round-awareness, so the
   * exact archetype a bench scorer needs gets suppressed the moment the starting five already has
   * two ball-dominant guys. True whenever NONE of the roster's current non-starters (real bench
   * players, by the same `starterPlayers`/`isRealPositionFit` split used above) carry a real
   * self-creator archetype yet. Deliberately NOT a roster-wide "has 2+ total" count — measured
   * directly (`scripts/_checkBenchCreatorCoverage.ts`, deleted after use) that a roster-wide count
   * is the wrong signal: a team can easily draft 2+ self-creators who all end up starting (they
   * only compete for the SAME slot if they share a position), leaving the bench with none while
   * reading as "covered." Checking the actual current bench split instead measures the real thing
   * being asked for. */
  lacksBenchShotCreator: boolean;
  /** 2026-08-14, user's own idea (`sixthMan.ts`'s own docstring has the full derivation): a real
   * instant-offense-off-the-bench profile (good O-TAL, real defensive liability, not a star-level
   * overall talent) the bench specifically benefits from, distinct from `lacksBenchShotCreator`
   * above — that one asks for a self-creator ARCHETYPE tag regardless of defense, this one asks
   * for the actual weak-defense/scoring-specialist STAT profile `isSixthManProfile` measures.
   * Same "does the current bench already have one" shape as `lacksBenchShotCreator`. */
  lacksSixthMan: boolean;
  /** 2026-09-12, user-reported live (real diagnostic: a team finished 94.7/100.9 shots spent —
   * 6.2 shots of genuine leftover cap — running Nate McMillan (eTAL 68) starting at PG with
   * Mario Chalmers (eTAL 65) behind him, while Kevin Johnson (eTAL 87) sat undrafted the whole
   * game: "AI powinno draftować wtedy lepiej"). `emptySlots`/`thinSlots` above are pure headcount
   * — a slot only ever needs ANY real starter + ANY real backup, never asks whether either is any
   * good — so once a position has two warm bodies, this file had literally no further signal
   * pulling toward a clear talent upgrade there, no matter how large the gap or how much cap was
   * still open. The real starter's `effectiveTalent` at each slot (or missing key, when
   * `emptySlots` already covers it) — read by `starterUpgradeBonus` below, which turns a large gap
   * into a soft pull, the same "nudge the lottery, never a hard override" shape every other need
   * signal in this file already uses. */
  starterTalentBySlot: Partial<Record<Position, number>>;
}

/** Only the full-weight archetypes (`HIGH_USAGE_ARCHETYPE_WEIGHT`'s Shot Creator/Slasher, weight
 * 1) count — a lead guard (Primary/Secondary Ball Handler, weight 0.5/0.25) creates offense for
 * teammates, not necessarily his own shot off the dribble, which is the specific "can go get a
 * bucket himself" trait a bench scorer needs when the starters' half-court sets aren't running. */
const isSelfCreatorArchetype = (p: PlayerSpan) => isSelfCreatorFull(p);

/** Measured against the real in-game pool (`draftPool.json`, ~3,100 spans): apg reads p50=2.9 /
 * p75=4.7 / p90=6.7 / p95=8.2 — 7.0 sits just past p90, "genuinely elite playmaking rate," not a
 * merely-good facilitator. Confirmed against the two named cases directly: Magic Johnson clears
 * it on every one of his 11 pool spans (7.7-12.8 apg), Domantas Sabonis clears it only on his
 * two real passing-hub peaks (2022-24 apg 7.7, 2023-25 apg 7.2) — his earlier, lower-passing
 * spans (1.5-6.4 apg) correctly do NOT trigger the redundancy discount on themselves. */
const ELITE_PLAYMAKING_APG_THRESHOLD = 7;
/** Same shape/magnitude as the existing usage-weight redundancy discount's per-point scale
 * (`* 0.5`) — a flat, not proportional, discount since apg above the threshold doesn't need a
 * finer gradient the way FGA-shortfall maluses elsewhere do; this is a binary "do we already
 * have this skill covered" question, not a "how much excess" one. */
const ELITE_PLAYMAKING_REDUNDANCY_DISCOUNT = 0.6;
/** The ball-share cost (ORtg a 100 trips) of two classic point guards together (Nash beside Chris
 * Paul, 2.3): the full discount. */
const SECOND_HANDLER_FULL_COST = 2.3;

/** Real minutes at a slot below which its top rotation entry is a nominal cover, not a starter (a third of the game). */
const MIN_STARTER_MINUTES_AT_SLOT = 16;

/**
 * 2026-09-30, engine calibration session 4 (the user: "zbyt często drużyny idą w small-ball"): a
 * wing who can only partly play the four (Clifford Robinson, Kukoč, Ingles) counted as real depth
 * there, so a team with one real PF and two centres (who can't play the four) never looked for a
 * backup and its wings covered the PF minutes. In the frontcourt only a natural or full four/five
 * is depth.
 */
function coversSlotForDepth(player: PlayerSpan, slot: Position): boolean {
  if (!isRealPositionFit(player, slot)) return false;
  if (slot !== 'PF' && slot !== 'C') return true;
  const competence = positionCompetence(player, slot);
  return competence === 'natural' || competence === 'full';
}

export function assessNeeds(roster: PlayerSpan[]): NeedContext {
  const { slots } = autoAssignRotation(roster);

  // `slots[slot][0]` is the primary if bestPrimaryAssignment placed a real one there; if not,
  // it's whichever bench player the rotation's backup-filling relaxation ladder stuck there
  // to keep the slot at 48 minutes — including, at its loosest tier, someone with zero real
  // fit. That's the right call for a *finished* 9-man roster's rotation sheet, but it's the
  // wrong signal for "does this team still need a real starter here": a slot only counts as
  // covered if the player actually fits it, not just because *someone's* nominally in the row.
  //
  // Uses `isRealPositionFit` (primary or explicit secondary only), not the more lenient
  // `isPositionEligible` `autoAssignRotation` itself uses to fill the slot — user-reported
  // feedback (2026-08-05 playtest batch) surfaced the same "C at PF" / "PG at SG" mistake
  // recurring across many teams (Mutombo, Jokić, Isiah Thomas, Kirilenko, PJ Tucker, Barkley,
  // Hartenstein...). Root cause: the generic "one spot away" 0.75 fallback IS eligible under
  // `isPositionEligible`, so the moment `autoAssignRotation` plugged an adjacent player into a
  // gap, `assessNeeds` read that slot as already covered and never boosted drafting a real
  // fit for it — a self-perpetuating loop where the fallback masked the very gap it exists to
  // patch, most often at SG (surrounded by PG/SF, both real positions with generic 0.75
  // reach into SG). `isPositionEligible` itself is untouched — `autoAssignRotation`'s own
  // last-resort fill still needs the lenient version, since a real 9-man roster sometimes
  // genuinely lacks depth and stretching someone a slot is more realistic than nobody there.
  const starterPlayers: PlayerSpan[] = [];
  const emptySlots: Position[] = [];
  const substandardSlots: Position[] = [];
  const starterTalentBySlot: Partial<Record<Position, number>> = {};
  for (const slot of STARTER_SLOTS) {
    const top = slots[slot][0];
    const player = top ? roster.find((p) => p.id === top.playerId) : undefined;
    // 2026-09-24, user ("dlaczego AI najpierw nie bada czy ma SG, tylko bierze drugiego PG" — Dragić
    // over Eddie Jones): the slot was read as covered by whoever heads its rotation row with a real
    // fit, however few minutes he plays THERE. Kawhi Leonard (SF, secondary SG) sat at SG for 2 minutes
    // and SF for 38, so SG counted as filled, the empty-slot bonus (+1.5 for an SG, +0.8 for a
    // secondary) and the picks-4-5 starter lock never fired, and the leftover "thin slot" bonus then
    // favoured a second PG (1.3, PG has no lenient backup) over an SG (0.5, lenient backing exists).
    // A slot needs a starter who really plays a starter's share there.
    if (player && top.minutes >= MIN_STARTER_MINUTES_AT_SLOT && isRealPositionFit(player, slot)) {
      starterPlayers.push(player);
      starterTalentBySlot[slot] = effectiveTalent(player);
      // 2026-11-04, the user's round-2 review ("pojedyncze pozycje w starting5 cały czas są dziwne":
      // Ariza at the four, Marion and Cooper at the two, Royce O'Neale at the four, Mikal Bridges at
      // the two): a slot held by someone off his own position is a hole too, until a real one comes.
      if (!meetsStarterStandard(player) || positionCompetenceScore(player, slot) < NATURAL_SLOT_SCORE) substandardSlots.push(slot);
    } else {
      emptySlots.push(slot);
    }
  }

  // A starter alone isn't real depth — a slot needs at least one real backup beyond its
  // starter (2 eligible bodies total) to not need positional attention anymore. Same
  // `isRealPositionFit` tightening as above — a bench SF who merely reaches into PF via the
  // generic fallback shouldn't count as "real depth" either, or the AI would stop looking for
  // an actual backup PF the moment it happens to draft any forward at all.
  //
  // 2026-08-15, user-reported (real diagnostic: 63.7% of teams' final roster spot goes to a
  // player who gets literally 0 real minutes, ~4.8 FGA of cap spent for nothing): this constant
  // was 3, off by one from this comment's own stated intent — `eligibleCount < 3` keeps flagging
  // a slot "thin" even at 2 eligible bodies (starter + a real backup), the exact case the comment
  // above says should already read as covered. Checked directly against 6 concrete 0-minute
  // cases from real simulated drafts: every single one was a 3rd body at a position whose
  // starter+backup pair already covered the full 48 minutes (a 3rd center, a 3rd SF/SG, etc.),
  // while the roster spot could have gone to an actually-uncovered position instead. Fixed to
  // match the comment's own math.
  //
  // 2026-08-15 SAME-DAY FOLLOW-UP, user-reported (real diagnostic: Jaren Jackson Jr. — PF starter,
  // real C secondary, but `maxSustainableMinutes` only 30, already fully spent on his OWN PF
  // slot — counted as C's "2nd real fit" purely by carrying the tag, with zero actual spare
  // capacity to ever help there; C's real gap got covered by Mario Elie, an SF with NO real C fit
  // at all, via true last-resort). Root cause: `eligibleCount` above only asks "does a real-fit
  // body exist SOMEWHERE on the roster," never "is this slot's 48 minutes ACTUALLY coming from
  // real-fit bodies in the rotation this exact roster already produces" — a real secondary tag on
  // a starter who's fully consumed elsewhere is not real depth, just a nominal label. `slots`
  // (this function's own first line) is the ACTUAL computed rotation for this roster — reusing it
  // directly measures the true thing that matters (real minutes covered), not a proxy for it.
  // User's own words, verbatim requirement: "MASZ 3 SPOTY NA ŁAWCE, TE 3 SPOTY MUSZĄ POKRYĆ 5
  // POZYCJI" (3 bench spots MUST cover 5 positions) — a slot is only "not thin" once its real
  // minutes, from real-fit players only, add up to the full game, not before.
  const thinSlots = STARTER_SLOTS.filter((slot) => {
    if (emptySlots.includes(slot)) return false;
    const realFitMinutes = slots[slot].reduce((sum, a) => {
      const player = roster.find((p) => p.id === a.playerId);
      return player && coversSlotForDepth(player, slot) ? sum + a.minutes : sum;
    }, 0);
    // 2026-10-02, the user (Duluth drafting Quinn Buckner behind Kidd with Derrick White starting at
    // SG): the point's backup minutes are covered when a starter next to it really plays the point
    // too — up to the minutes his competence covers there (minuteAllocation.ts).
    const adjacentCover =
      slot === 'PG'
        ? STARTER_SLOTS.filter((other) => other === 'SG')
            .map((other) => slots[other][0])
            .map((a) => (a ? roster.find((p) => p.id === a.playerId) : undefined))
            .filter((p): p is PlayerSpan => !!p && coversSlotForDepth(p, 'PG') && !slots.PG.some((a) => a.playerId === p.id))
            .reduce((sum, p) => sum + offPositionMinutes(positionCompetenceScore(p, 'PG')), 0)
        : 0;
    return realFitMinutes + adjacentCover < GAME_MINUTES;
  });
  // See `NeedContext.looselyBackedThinSlots`'s own docstring.
  const looselyBackedThinSlots = thinSlots.filter((slot) =>
    roster.some((p) => isPositionEligible(p, slot) && !isRealPositionFit(p, slot)),
  );

  return {
    emptySlots,
    holeSlots: [...emptySlots, ...substandardSlots],
    thinSlots,
    looselyBackedThinSlots,
    avgSpacing:
      starterPlayers.length === 0
        ? 50
        : starterPlayers.reduce((sum, p) => sum + teamSpacingValue(p), 0) / starterPlayers.length,
    // 2026-10-02: a rim protector by the numbers (rimProtection.ts), not by the role label.
    lacksRimProtection: !starterPlayers.some((p) => isRealRimProtector(p, isRimProtector(p))),
    perimeterDefenderStarterCount: starterPlayers.filter((p) => isPerimeterDefender(p)).length,
    usageWeight: starterPlayers.reduce((sum, p) => sum + usageWeight(p), 0),
    avgDefensivePortability:
      starterPlayers.length === 0
        ? 50
        : starterPlayers.reduce((sum, p) => sum + computeDefensivePortability(p), 0) / starterPlayers.length,
    hasElitePlaymaking: starterPlayers.some((p) => p.box.apg >= ELITE_PLAYMAKING_APG_THRESHOLD),
    starterPlayers,
    hasRimGravityStarter: starterPlayers.some(isRimGravityScorer),
    hasSelfSufficientEngineStarter: starterPlayers.some(isSelfSufficientEngine),
    lacksBenchShotCreator: !roster.some((p) => !starterPlayers.includes(p) && isSelfCreatorArchetype(p)),
    lacksSixthMan: !roster.some((p) => !starterPlayers.includes(p) && isSixthManProfile(p)),
    starterTalentBySlot,
  };
}

/**
 * See `NeedContext.starterTalentBySlot`'s own docstring for the full diagnosis. Only fires once a
 * position is otherwise considered covered (`emptySlots`/`thinSlots` didn't already claim it) —
 * this is strictly about UPGRADING an occupied starter slot, not filling a gap, which the existing
 * signals already own. Gated on a genuinely large gap (`STARTER_UPGRADE_TALENT_GAP_THRESHOLD`) so
 * this can't fire on routine noise between two similar-quality starters, and capped
 * (`MAX_STARTER_UPGRADE_BONUS`) at the same order of magnitude as `thinSlots`' own 1.3 — a real,
 * competing pull, not one that can dominate every other signal in this file on its own.
 */
const STARTER_UPGRADE_TALENT_GAP_THRESHOLD = 15;
const STARTER_UPGRADE_BONUS_SCALE = 0.08;
const MAX_STARTER_UPGRADE_BONUS = 1.5;

function starterUpgradeBonus(p: PlayerSpan, needs: NeedContext): number {
  if (needs.emptySlots.includes(p.primaryPosition) || needs.thinSlots.includes(p.primaryPosition)) return 0;
  const currentStarterTalent = needs.starterTalentBySlot[p.primaryPosition];
  if (currentStarterTalent === undefined) return 0;
  const gap = effectiveTalent(p) - currentStarterTalent;
  if (gap <= STARTER_UPGRADE_TALENT_GAP_THRESHOLD) return 0;
  return Math.min(MAX_STARTER_UPGRADE_BONUS, (gap - STARTER_UPGRADE_TALENT_GAP_THRESHOLD) * STARTER_UPGRADE_BONUS_SCALE);
}

/** Slots remaining at which point cap-consciousness starts ramping up regardless of how much
 * room is technically left — even a team that's spent nothing still shouldn't stay in pure
 * "best player available" mode all the way to the last pick or two, since the endgame is a
 * genuine multi-team squeeze (three other teams draining the same cheap tail between this
 * team's turns) that a single team's own budget math can't fully see coming. */
const COMFORT_SLOTS_LEFT = 4;
/** How hard a shot attempt is penalized when cap room is comfortable vs. when it's tight.
 * Ramping this up as the roster fills — rather than dividing talent by FGA outright — keeps
 * a real talent gap from ever being erased by cheapness alone (a scrub can't out-earn a
 * genuine star just by costing less), while still making the AI meaningfully more
 * cap-conscious in the back half of a draft than in the front half. */
const BASE_FGA_PENALTY = 0.4;
/** Capped low enough that cost alone can't flip a real talent gap in the range that actually
 * shows up near the cheap end of the pool (e.g. a ~7-TAL-point gap over ~5 FGA, Anthony Davis
 * vs. Mark Price) even at maximum end-of-draft cap pressure — hard cap-legality is already a
 * separate, absolute filter before this soft preference ever runs (`isPickCapLegal` /
 * `canFillFromLookup` above), so this only needs to bias toward cheapness, not enforce it. The
 * previous 3.2 cap let a 5-FGA gap alone erase a 16-point talent edge, which was overpowering
 * ordinary star-vs-cap-glue talent gaps rather than just tie-breaking among similar talents. */
const MAX_FGA_PENALTY = 1.3;

/**
 * A mathematically fillable bench is not necessarily a playable bench. The old lookahead only
 * reserved the cheapest surviving names, which let a five-man core spend 85.5 FGA and leave
 * three ~5-FGA roster spots; the resulting PG gap was then "solved" by TAL 40 Danny Young for
 * 20 minutes. Six FGA is a conservative planning allowance for an ordinary playable reserve in
 * this pool. Once only one or two future picks remain, one true sub-2-FGA glue slot may replace
 * one ordinary reserve. If no candidate preserves this reserve, normal hard-cap legality remains
 * the fallback, so the draft can always finish.
 */
// 2026-09-30, engine calibration session 5 (the user: "niepotrzebnie AI wybiera słabego startera
// Jon Barry / John Collins"): at 6 a round-5 pick with ~30 FGA left and five slots to fill could
// spend only ~7, so the fifth starter went to Danny Green / Jared Dudley while Drexler, Hardaway,
// Grant Hill and Erving (TAL 86-87) sat in the pool. Measured on seeds 101/202/303/404: 6 -> 5 cuts
// weak starters (TAL < 65, not 3&D) 8 -> 6 and lifts talent 84.6 -> 85.8, rotation 95.9 -> 96.8 and
// overall 79.3 -> 79.9, for a bench 73.0 -> 72.2; 4.5 thinned benches to 69.6 for no overall gain.
// 2026-10-01, bench-quality pass (user-approved): back to 6. With the starter standard, hole
// urgency, the bench coverage rule and the span optimizer's position lock in place, the extra FGA
// per open slot buys a real eighth man instead of glue. 200 drafts: bench minute-weighted TAL
// 60.8 -> 61.8 (worst decile 54.3 -> 56.5), teams without a perimeter backup 358 -> 24, without a
// big backup 558 -> 195, 3+ centres 1,044 -> 626, overall 79.58 -> 79.76, five TAL -0.49.
// 2026-10-29 (the user: "the AI stacks the five, takes a garbage bench and off it goes"), with the
// bench floors below at 58 / 62 (`scripts/measureAiBench.ts`, 64 AI teams): bench minute-weighted
// TAL 66.5 -> 68.9, teams with a sub-56 player at 10+ minutes 47% -> 11%, five TAL -0.65, Overall
// 80.98 -> 81.41. The sub-2-FGA ninth man (cap glue) is untouched by both.
const PLAYABLE_RESERVE_FGA_PER_SLOT = 7;
const TRUE_CAP_GLUE_FGA_CEILING = Math.max(2, Number(envVar('AI_GLUE_FGA') ?? '6') - 0.5);

function plannedPlayableReserveFga(slotsRemaining: number): number {
  if (slotsRemaining <= 0) return 0;
  if (slotsRemaining >= 3) return slotsRemaining * PLAYABLE_RESERVE_FGA_PER_SLOT;
  return (slotsRemaining - 1) * PLAYABLE_RESERVE_FGA_PER_SLOT + TRUE_CAP_GLUE_FGA_CEILING;
}

/**
 * 2026-09-17, found live: this reserve was, until today, a hard filter (`reserveAwareCandidates`)
 * — a candidate whose cost would breach it was dropped from the candidate pool entirely, before
 * `value`/`talentTerm` ever got computed for it. Traced a real live pick (Winston-Salem Diggers
 * drafting Nate McMillan at PG over a sitting-right-there Jason Kidd 2008-10 span, 8.0 FGA/TAL 71):
 * every Kidd span above 6.8 FGA failed this check outright at 30.8 FGA remaining / 4 slots left
 * (24 FGA required), so the value formula never got a chance to weigh his +6-9 TAL edge against
 * the ~1-2 extra FGA it would have cost — a hard wall, not a preference, discarding a dramatically
 * better candidate the same way it would a genuinely bad one.
 *
 * `plannedPlayableReserveFga` itself is unchanged and still the right planning target (a
 * mathematically fillable bench is not necessarily a playable one — see that function's own
 * docstring). What changed is how a breach of it is enforced: a soft, value-scaled penalty
 * (applied in the main scoring loop below, alongside `teamDefensiveBalanceBonus`) instead of an
 * outright exclusion, so a large enough talent edge can
 * still buy its way past a thin reserve, the way a real GM would take a clear steal even if it
 * means a slightly leaner bench — while a normal player who ISN'T worth the tradeoff still loses
 * to the cheaper options the reserve was protecting. The genuinely hard safety net — the roster
 * can always still be COMPLETED under cap — is `canFillFromLookup` above, entirely separate from
 * this and untouched: this constant only ever softened a preference layered on top of that
 * guarantee, never the guarantee itself.
 *
 * Rate picked so a modest breach (Kidd's real case: needed 24, offered 22.8, a 1.2 breach) barely
 * registers against a multi-point talent edge. A purely linear, uncapped penalty turned out not
 * to be enough on its own, though: measured directly with an (accidentally) still-available
 * LeBron James sitting in a late-round test pool, a large enough `talentTerm` (peak-talent
 * players scale up to ~400 there) just buys straight through ANY linear breach cost, recreating
 * exactly the "core spends 85.5 FGA, three ~5-FGA scrap slots left" failure this mechanism exists
 * to prevent — a real GM does NOT get to draft a top-3 talent at pick 57 no matter how good he is,
 * because the roster literally cannot be built around that anymore. So this is paired with
 * `RESERVE_HARD_FLOOR_FRACTION` below: a loosened, but still real, hard wall.
 */
const RESERVE_BREACH_PENALTY_PER_FGA = 4;
/**
 * 2026-09-26: the linear rate let a LARGE breach through as easily as the small one it was
 * written for — with the smoothed displayed TAL a 20-FGA Donovan Mitchell at pick 78 bought a
 * 5.4-FGA breach (18.6 left for four bench spots) for 21.6 points of value. The quadratic term
 * keeps a Kidd-sized near-miss cheap (1.2 FGA: 4.8 -> 7.0) and makes a real raid on the bench
 * budget expensive (5.4 FGA: 21.6 -> 65.3), matching this penalty's own stated intent.
 */
const RESERVE_BREACH_PENALTY_QUADRATIC = 1.5;
function reserveBreachPenalty(capRemainingAfterPick: number, slotsLeftAfterPick: number): number {
  const breach = plannedPlayableReserveFga(slotsLeftAfterPick) - capRemainingAfterPick;
  return breach > 0 ? breach * RESERVE_BREACH_PENALTY_PER_FGA + breach * breach * RESERVE_BREACH_PENALTY_QUADRATIC : 0;
}

/**
 * The hard wall a value edge can never buy through, no matter how large — keeps this a loosened
 * gate, not a removed one.
 *
 * 2026-09-17, measured, not guessed: the first pass here loosened this to 0.5 (half the planned
 * reserve). That fixed the motivating case (Kidd's real Winston-Salem miss: needed 24, offered
 * 22.8 — a 95%-of-requirement near-miss) but was a wildly oversized fix for a 5% problem — an
 * isolated before/after over 128 simulated 9-man rosters (scripts/_spacingImpact.ts, deleted
 * after use) showed 0.5 dragging roster-average `computeSpacing` DOWN (median 48.9 -> 46.1) and
 * `computeDefensiveTalent` down too (70.0 -> 68.2), the opposite of this session's actual goal:
 * loosening the gate broadly let teams overspend on raw talent earlier across MANY picks, not
 * just the rare deserving one, squeezing the cap left for the cheap late-round shooting/defense
 * specialists that reserve exists to protect.
 *
 * 0.9 is the surgical fix instead of the broad one: tight enough that it changes almost nothing
 * for the general case (measured: spacing median 49.0, defense median 69.6 — both within noise of
 * the untouched 48.9/70.0 baseline) while still clearing Kidd's real 0.95 ratio specifically. The
 * lesson generalizes: match a gate's loosening to the SIZE of the miss that motivated it, not a
 * round number — a candidate may cost the team as little as
 * `PLAYABLE_RESERVE_FGA_PER_SLOT * 0.9` (5.4) per remaining slot instead of the full 6.
 */
const RESERVE_HARD_FLOOR_FRACTION = 0.7;

/** A 12-minute specialist may be narrow; an 18-24 minute backup cannot be replacement-level. */
const MATERIAL_BENCH_MINUTES = 18;
const USEFUL_BENCH_MINUTES = 12;
const MATERIAL_BENCH_TALENT_FLOOR = 58;
const PENULTIMATE_ROTATION_TALENT_FLOOR = 62;
const BENCH_QUALITY_SCAN_SIZE = 40;

/**
 * The flat FGA cost cannot distinguish a justified all-time offensive burden from a merely good
 * player consuming an unusually large share of the cap. The thresholds are measured p85 values
 * for every position in the full pool. Above them, the penalty scales with excess FGA, offensive
 * shortfall, talent supplied by non-offensive components, and weak defense; PF/C receive an
 * additional surcharge because high-volume non-elite bigs are especially difficult to build
 * around under this game's cap.
 *
 * A strict TAL 96 plus elite-offense-or-defense gate protects real all-time engines and historic
 * two-way anchors. This is deliberately a profile rule rather than a list of player names.
 */
const HIGH_VOLUME_FGA_THRESHOLD: Record<Position, number> = {
  PG: 16.9,
  SG: 17.9,
  SF: 18.3,
  PF: 16.7,
  C: 16.1,
};
const ALL_TIME_VOLUME_TALENT_FLOOR = 96;
const ALL_TIME_VOLUME_OFFENSE_FLOOR = 88;
/**
 * 2026-08-14, user-reported (same session as the `grades.ts` C-position tier-cap fix — this is
 * the second, independently-calibrated occurrence of the identical pattern): Tim Duncan's real
 * defensive ceiling across his whole career is 94, one point under the old 95 floor here, so his
 * high-FGA two-way-anchor peak spans (2001-03/2002-04, TAL96, O-TAL 75-79) got NEITHER exemption
 * path — offense (79) is nowhere near 88, defense (94) missed 95 by exactly one point — and paid
 * the full non-elite-volume penalty (~8 of the 14-point max) that this gate exists specifically to
 * spare a genuine all-time anchor from. Measured directly: across 10 simulated drafts this alone
 * was the dominant reason his average pick (29.6) sat roughly double every real peer in his own
 * tier-2 legends cohort (Bird/Hakeem/Robinson/Garnett/Jokić/Magic/Durant/Giannis, all avg pick
 * 6.4-15.2, all correctly exempt via one path or the other). Lowered to 94. Full-archive blast
 * radius checked before shipping: 3 spans, 2 players (Kareem Abdul-Jabbar 1977-79, Tim Duncan
 * 2001-03/2002-04) — both genuine two-way-anchor cases, nothing else in the archive sits exactly
 * on this one-point line.
 */
const ALL_TIME_VOLUME_DEFENSE_FLOOR = 94;
const HIGH_VOLUME_BASE_SCALE = 0.75;
const HIGH_VOLUME_OFFENSE_REFERENCE = 88;
const HIGH_VOLUME_OFFENSE_SHORTFALL_SCALE = 0.035;
const HIGH_VOLUME_OFFENSE_SHORTFALL_FLAT_SCALE = 0.12;
const HIGH_VOLUME_WEAK_DEFENSE_FLOOR = 50;
const HIGH_VOLUME_WEAK_DEFENSE_SCALE = 0.2;
const HIGH_VOLUME_TALENT_OFFENSE_GAP_SCALE = 0.15;
const HIGH_VOLUME_BIG_EXTRA_SCALE = 1.5;
const MAX_HIGH_VOLUME_PENALTY = 14;
const ELITE_ONE_WAY_CREATOR_DEFENSE_FLOOR = 60;
const ELITE_ONE_WAY_CREATOR_DEFENSE_SCALE = 0.04;
const ELITE_ONE_WAY_CREATOR_EXCESS_FGA_SCALE = 0.05;
const MAX_ELITE_ONE_WAY_CREATOR_PENALTY = 1.5;
const PORTABLE_TWO_WAY_WING_OTAL_FLOOR = 75;
const PORTABLE_TWO_WAY_WING_DTAL_FLOOR = 55;
const PORTABLE_TWO_WAY_WING_SPACING_FLOOR = 80;
const PORTABLE_TWO_WAY_WING_PENALTY_SCALE = 0.35;

function isValidatedPortableTwoWayWing(p: PlayerSpan): boolean {
  if (p.primaryPosition !== 'SG' && p.primaryPosition !== 'SF') return false;
  return (
    madeAllNbaInSpan(p.playerName, p.spanLabel) &&
    computeOffensiveTalent(p) >= PORTABLE_TWO_WAY_WING_OTAL_FLOOR &&
    computeDefensiveTalent(p) >= PORTABLE_TWO_WAY_WING_DTAL_FLOOR &&
    computeSpacing(p) >= PORTABLE_TWO_WAY_WING_SPACING_FLOOR
  );
}

// 2026-12-11 (`AI_HV_K`, measurement; the user: Booker, Rose, Melo never drafted — the shots already cost in `fgaCost`):
// the share of this penalty kept (1 = as before).
const AI_HV_K = Number(envVar('AI_HV_K') ?? '1');
function highVolumeNonElitePenalty(p: PlayerSpan): number {
  return AI_HV_K * highVolumeNonElitePenaltyFull(p);
}
function highVolumeNonElitePenaltyFull(p: PlayerSpan): number {
  const excess = p.fga - HIGH_VOLUME_FGA_THRESHOLD[p.primaryPosition];
  if (excess <= 0) return 0;

  const talent = effectiveTalent(p);
  const offensiveTalent = computeOffensiveTalent(p);
  const defensiveTalent = computeDefensiveTalent(p);
  const isAllTimeVolumeException =
    talent >= ALL_TIME_VOLUME_TALENT_FLOOR &&
    (offensiveTalent >= ALL_TIME_VOLUME_OFFENSE_FLOOR || defensiveTalent >= ALL_TIME_VOLUME_DEFENSE_FLOOR);
  if (isAllTimeVolumeException) {
    // An all-time offensive peak still has to pay a modest construction cost when it is a
    // high-volume, one-way Shot Creator. This separates Harden-like offense-only spans from
    // Jordan/Kobe/Wade-style two-way volume and, within one player's tied TAL/O-TAL spans,
    // stops the cheaper but much weaker defensive stretch from winning automatically.
    if (
      p.offensiveArchetype === 'Shot Creator' &&
      offensiveTalent >= 96 &&
      defensiveTalent < ELITE_ONE_WAY_CREATOR_DEFENSE_FLOOR
    ) {
      return Math.min(
        MAX_ELITE_ONE_WAY_CREATOR_PENALTY,
        (ELITE_ONE_WAY_CREATOR_DEFENSE_FLOOR - defensiveTalent) * ELITE_ONE_WAY_CREATOR_DEFENSE_SCALE +
          excess * ELITE_ONE_WAY_CREATOR_EXCESS_FGA_SCALE,
      );
    }
    return 0;
  }

  const offenseShortfall = Math.max(0, HIGH_VOLUME_OFFENSE_REFERENCE - offensiveTalent);
  const volumeScale = HIGH_VOLUME_BASE_SCALE + offenseShortfall * HIGH_VOLUME_OFFENSE_SHORTFALL_SCALE;
  const weakDefenseSurcharge =
    Math.max(0, HIGH_VOLUME_WEAK_DEFENSE_FLOOR - defensiveTalent) * HIGH_VOLUME_WEAK_DEFENSE_SCALE;
  const offenseShortfallSurcharge = offenseShortfall * HIGH_VOLUME_OFFENSE_SHORTFALL_FLAT_SCALE;
  const talentOffenseGapSurcharge =
    Math.max(0, talent - offensiveTalent) * HIGH_VOLUME_TALENT_OFFENSE_GAP_SCALE;
  const bigPositionSurcharge =
    p.primaryPosition === 'PF' || p.primaryPosition === 'C' ? excess * HIGH_VOLUME_BIG_EXTRA_SCALE : 0;
  const penalty = Math.min(
    MAX_HIGH_VOLUME_PENALTY,
    excess * volumeScale +
      offenseShortfallSurcharge +
      weakDefenseSurcharge +
      talentOffenseGapSurcharge +
      bigPositionSurcharge,
  );
  return isValidatedPortableTwoWayWing(p) ? penalty * PORTABLE_TWO_WAY_WING_PENALTY_SCALE : penalty;
}

const PLAYOFF_BPM_VALUE_BASELINE = 2;
const PLAYOFF_BPM_VALUE_SCALE = 0.9;
const MAX_PLAYOFF_BPM_VALUE_BONUS = 4;

export function playoffBpmDraftBonus(p: PlayerSpan): number {
  const playoff = playoffBpm2ForSpan(p);
  if (!playoff) return 0;
  if (
    p.primaryPosition !== 'PF' &&
    p.primaryPosition !== 'C' &&
    computeDefensiveTalent(p) < PORTABLE_TWO_WAY_WING_DTAL_FLOOR
  ) return 0;
  const excess = Math.max(0, playoff.bpm - PLAYOFF_BPM_VALUE_BASELINE);
  return Math.min(MAX_PLAYOFF_BPM_VALUE_BONUS, excess * playoff.reliability * PLAYOFF_BPM_VALUE_SCALE);
}

const ELITE_PERIMETER_ENGINE_ARCHETYPES = new Set(['Primary Ball Handler', 'Shot Creator']);
/**
 * 2026-11-18 (labels → data, `SKILL_AI=1`): the four role gates of the early-round bonuses and
 * penalties read the skills; a window without them keeps its label.
 *  - post (post-engine bonus): post ≥ 85.
 *  - engine (perimeter-engine bonus): handling ≥ 86 or selfCreation ≥ 89, and post < 85.
 *  - scorer (sub-96 creator must prove elite offense): selfCreation ≥ 89 and handling < 86 — a scorer, not the playmaker.
 *  - offBallShooter (specialist discount): spotUp or offBall ≥ 70, handling < 70, selfCreation < 76.
 */
function aiRole(_p: PlayerSpan, _kind: 'post' | 'engine' | 'scorer' | 'offBallShooter', label: () => boolean): boolean {
  return label();
}
const ELITE_PERIMETER_ENGINE_TALENT_FLOOR = 96;
const ELITE_PERIMETER_ENGINE_OFFENSE_FLOOR = 90;
const ELITE_PERIMETER_ENGINE_FGA_FLOOR = 17.5;
const ELITE_PERIMETER_ENGINE_BONUS_REFERENCE = 88;
const ELITE_PERIMETER_ENGINE_BONUS_SCALE = 0.4;
const MAX_ELITE_PERIMETER_ENGINE_BONUS = 3;
const ELITE_POST_SCORER_BONUS = 2.5;
const ELITE_POST_PLAYMAKING_HUB_BONUS = 2;

function elitePerimeterEngineBonus(p: PlayerSpan): number {
  if (p.fga < ELITE_PERIMETER_ENGINE_FGA_FLOOR) return 0;
  if (effectiveTalent(p) < ELITE_PERIMETER_ENGINE_TALENT_FLOOR) return 0;
  const offensiveTalent = computeOffensiveTalent(p);
  if (aiRole(p, 'post', () => p.offensiveArchetype === 'Post Scorer')) {
    if (offensiveTalent < 88 || computeDefensiveTalent(p) >= 90) return 0;
    // The post-engine bump is meant for a workload a team can actually build around. Embiid's
    // 34-minute/load-managed spans keep their measured TAL but do not receive the same extra
    // draft credit as a fully sustainable Shaq-like peak.
    const sustainableMinutes = maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER);
    const workloadFactor = Math.max(0, Math.min(1, (sustainableMinutes - 32) / 4));
    const postBonus = p.box.apg >= 6 ? ELITE_POST_PLAYMAKING_HUB_BONUS : ELITE_POST_SCORER_BONUS;
    return postBonus * workloadFactor;
  }
  if (!aiRole(p, 'engine', () => ELITE_PERIMETER_ENGINE_ARCHETYPES.has(p.offensiveArchetype))) return 0;
  if (offensiveTalent < ELITE_PERIMETER_ENGINE_OFFENSE_FLOOR) return 0;
  return Math.min(
    MAX_ELITE_PERIMETER_ENGINE_BONUS,
    (offensiveTalent - ELITE_PERIMETER_ENGINE_BONUS_REFERENCE) * ELITE_PERIMETER_ENGINE_BONUS_SCALE,
  );
}

const ELITE_TWO_WAY_FRONTCOURT_OFFENSE_FLOOR = 65;
const ELITE_TWO_WAY_FRONTCOURT_DEFENSE_FLOOR = 91;
const ELITE_TWO_WAY_FRONTCOURT_PLAYMAKING_FLOOR = 3.3;
const ELITE_TWO_WAY_FRONTCOURT_BASE_BONUS = 0.4;
const ELITE_TWO_WAY_FRONTCOURT_DEFENSE_SCALE = 0.06;
const ELITE_TWO_WAY_FRONTCOURT_PLAYMAKING_SCALE = 0.05;
const MAX_ELITE_TWO_WAY_FRONTCOURT_BONUS = 1;
const ELITE_TWO_WAY_POST_FGA_FLOOR = 20;
const ELITE_TWO_WAY_POST_DEFENSE_FLOOR = 97;
const ELITE_TWO_WAY_POST_BONUS = 0.8;
const ELITE_TWO_WAY_SLASHER_OFFENSE_FLOOR = 90;
const ELITE_TWO_WAY_SLASHER_DEFENSE_FLOOR = 85;
const ELITE_TWO_WAY_SLASHER_FGA_FLOOR = 18;
const ELITE_TWO_WAY_SLASHER_BONUS = 0.8;
const ELITE_TWO_WAY_PERIMETER_BONUS = 1;

/**
 * 2026-08-14, user-reported ("Duncan nadal zbyt nisko" — still too low): this bonus is exactly
 * the "real two-way frontcourt anchor" profile it's named for (TAL>=96, real defense>=91, real
 * point-forward-level apg>=3.3), but a blanket `offensiveArchetype === 'Post Scorer'` exclusion
 * (no docstring ever explained why) shut out every Post-Scorer-tagged big regardless of how well
 * they otherwise fit — Duncan's three 96-TAL spans all clear every other gate. `Post Scorer` bigs
 * already have their OWN, much stricter two-way path (`eliteTwoWayPeakBonus`'s Post-Scorer
 * branch, defense>=97 vs this gate's 91) — that path staying separately gated is untouched here;
 * this only removes the total exclusion from THIS looser gate. Checked full-archive blast radius
 * before removing: 13 spans, 4 players — Kareem Abdul-Jabbar (7), Duncan (3), Hakeem Olajuwon (2),
 * David Robinson (1, a different span than his already-qualifying Versatile-Big one) — every one
 * a real, externally-validated (`taylorValidatedNames.ts`) two-way anchor, not a broad reopening.
 */
function eliteTwoWayFrontcourtBonus(p: PlayerSpan): number {
  if (p.primaryPosition !== 'PF' && p.primaryPosition !== 'C') return 0;
  if (effectiveTalent(p) < ELITE_PERIMETER_ENGINE_TALENT_FLOOR) return 0;
  const offensiveTalent = computeOffensiveTalent(p);
  if (offensiveTalent < ELITE_TWO_WAY_FRONTCOURT_OFFENSE_FLOOR) return 0;
  const defensiveTalent = computeDefensiveTalent(p);
  if (defensiveTalent < ELITE_TWO_WAY_FRONTCOURT_DEFENSE_FLOOR) return 0;
  if (p.box.apg < ELITE_TWO_WAY_FRONTCOURT_PLAYMAKING_FLOOR) return 0;
  return Math.min(
    MAX_ELITE_TWO_WAY_FRONTCOURT_BONUS,
    ELITE_TWO_WAY_FRONTCOURT_BASE_BONUS +
      (defensiveTalent - ELITE_TWO_WAY_FRONTCOURT_DEFENSE_FLOOR) * ELITE_TWO_WAY_FRONTCOURT_DEFENSE_SCALE +
      (p.box.apg - ELITE_TWO_WAY_FRONTCOURT_PLAYMAKING_FLOOR) * ELITE_TWO_WAY_FRONTCOURT_PLAYMAKING_SCALE,
  );
}

/**
 * 2026-09-16, found via the strategy-mix investigation ([[pickforai_stacked_fga_stars_bug]]): the
 * user's own sharp diagnosis after seeing Embiid-anchored teams crater under the new 'stack-stars'/
 * 'value-hunter' strategies — "wygląda na to jakby strategia była przypisana z góry i AI skupiało
 * się tylko na tym?" (it looks like the strategy is assigned top-down and the AI only focuses on
 * that?) — confirmed exactly right: neither strategy (nor, on inspection, ANY existing term in
 * this value formula) ever asks "does my roster actually have real defensive value," only
 * positional/offensive-role signals (`NeedContext` has no defensive field at all). Two real traced
 * rosters showed the gap directly: SGA/Embiid/Ray Allen/Kevin Love plus an offense-only bench
 * (defenseScore 56); Durant/Embiid/Markkanen plus another offense-heavy bench (defenseScore 52) —
 * both strategies happily stacked pure offensive talent with zero defensive counterweight, because
 * nothing in the formula would ever have stopped them even under the OLD single-curve formula; the
 * new strategies' cost-timing just changed which teams got exposed to the gap.
 *
 * A genuine team-need signal, not a strategy-specific patch — every candidate's own real
 * `computeDefensiveTalent` is compared to the ROSTER'S current average; below
 * `TEAM_DEFENSE_NEED_THRESHOLD` (44, this pool's own real median individual D-TAL — a team of
 * merely-average defenders already clears it, this only fires for a genuinely below-average unit),
 * a candidate whose own defense is ABOVE the roster's current average gets real credit,
 * proportional to both how deficient the team is and how much better than the existing average
 * this specific candidate is. Applies to every strategy (this was a formula-wide gap, not one
 * strategy's alone) — 'starting-five-first' teams already have other mechanisms that partially
 * cover for it (the starter-lock's positional variety), so this mostly changes behavior for teams
 * whose picks would otherwise stack pure offense with no counterweight at all.
 */
const TEAM_DEFENSE_NEED_THRESHOLD = 60;
const MAX_DEFENSIVE_BALANCE_BONUS = 20;
function teamDefensiveBalanceBonus(roster: PlayerSpan[], p: PlayerSpan): number {
  if (roster.length === 0) return 0;
  const rosterAvgDefense = roster.reduce((sum, r) => sum + computeDefensiveTalent(r), 0) / roster.length;
  if (rosterAvgDefense >= TEAM_DEFENSE_NEED_THRESHOLD) return 0;
  const candidateDefense = computeDefensiveTalent(p);
  if (candidateDefense <= rosterAvgDefense) return 0;
  const deficit = Math.min(1, (TEAM_DEFENSE_NEED_THRESHOLD - rosterAvgDefense) / TEAM_DEFENSE_NEED_THRESHOLD);
  const candidateEdge = Math.min(1, (candidateDefense - rosterAvgDefense) / 40);
  return MAX_DEFENSIVE_BALANCE_BONUS * deficit * candidateEdge;
}

/**
 * 2026-09-17, tried and REVERTED same day: a spacing-need bonus mirroring
 * `teamDefensiveBalanceBonus` (roster-average `computeSpacing` vs. a threshold, credit a
 * candidate whose own spacing clears both the gap and the average) — motivated by a live user
 * catch (a human draft where every pick after a non-shooting center was deliberately chosen to
 * compensate; nothing in this formula did that for AI teams).
 *
 * Shipped, then measured to be worth reverting on two independent findings: (1) the bonus alone
 * moved real drafted-team spacing almost NOT AT ALL (mean 49.4->49.4, isolated A/B,
 * scripts/_spacingImpact.ts deleted after use) — `MAX_SPACING_BALANCE_BONUS` (20) is simply too
 * small next to `talentTerm`'s scale (100-400) to redirect the lottery in aggregate. (2) it
 * measurably increased redundant same-position stacking — user-reported live ("mam wrażenie że
 * needspacing trochę powoduje że draftuje dwóch PG w jednej rotacji"), confirmed: 3+ PG on a
 * roster jumped 10.4%->17.5% after this bonus shipped (240 simulated rosters,
 * scripts/_doublePgDiag.ts deleted after use). A same-position-redundancy gate (mirroring
 * `samePositionRedundancyDiscount`'s own `REAL_FIT_REDUNDANCY_THRESHOLD` pattern) was tried
 * first, correctly made the bonus mathematically impossible to apply directly to a 3rd-same-
 * position candidate, and STILL didn't move the 3+ PG rate (17.9% gated vs. 11.7% fully
 * disabled, vs. 10.4% pre-bonus baseline) — the effect is indirect/emergent: the bonus nudges
 * which 1st/2nd PG a team takes (still legal, real fits < 2 at that point), and that altered
 * roster trajectory cascades into more 3rd-PG situations later through ordinary bench-round
 * value competition, a pathway no candidate-local gate on THIS bonus can reach. Given (1) alone
 * already meant near-zero benefit, and (2) meant a real, non-fixable-in-place cost, reverted
 * outright rather than continuing to patch an emergent side effect. If revisited, the real
 * spacing gap this was meant to close is real (see the docstring history above) — a much larger
 * bonus magnitude, or a mechanism that reasons about the WHOLE remaining draft rather than one
 * pick at a time, would be needed to actually move the needle; a small per-pick nudge does not.
 */

function eliteTwoWayPeakBonus(p: PlayerSpan): number {
  const talent = effectiveTalent(p);
  const offense = computeOffensiveTalent(p);
  const defense = computeDefensiveTalent(p);
  if (
    p.offensiveArchetype === 'Post Scorer' &&
    p.fga >= ELITE_TWO_WAY_POST_FGA_FLOOR &&
    talent >= ELITE_PERIMETER_ENGINE_TALENT_FLOOR &&
    offense >= ELITE_TWO_WAY_FRONTCOURT_OFFENSE_FLOOR &&
    defense >= ELITE_TWO_WAY_POST_DEFENSE_FLOOR
  ) {
    return ELITE_TWO_WAY_POST_BONUS;
  }
  if (
    p.offensiveArchetype === 'Slasher' &&
    p.fga >= ELITE_TWO_WAY_SLASHER_FGA_FLOOR &&
    talent >= ELITE_PERIMETER_ENGINE_TALENT_FLOOR &&
    offense >= ELITE_TWO_WAY_SLASHER_OFFENSE_FLOOR &&
    defense >= ELITE_TWO_WAY_SLASHER_DEFENSE_FLOOR
  ) {
    return ELITE_TWO_WAY_SLASHER_BONUS;
  }
  if (p.primaryPosition !== 'SG' && p.primaryPosition !== 'SF') return 0;
  if (talent < 98) return 0;
  if (offense < 94) return 0;
  if (defense < 95) return 0;
  return ELITE_TWO_WAY_PERIMETER_BONUS;
}

const NON_ELITE_CREATOR_TALENT_CEILING = 96;
const NON_ELITE_CREATOR_OFFENSE_REFERENCE = 88;
const NON_ELITE_CREATOR_BASE_PENALTY = 0.5;
const NON_ELITE_CREATOR_SHORTFALL_SCALE = 0.3;
const MAX_NON_ELITE_CREATOR_PENALTY = 4;
const OFF_BALL_SHOOTER_ARCHETYPES = new Set(['Off Screen Shooter', 'Movement Shooter', 'Stationary Shooter']);
const OFF_BALL_SPECIALIST_TALENT_REFERENCE = 96;
const OFF_BALL_SPECIALIST_PENALTY_SCALE = 0.7;
const OFF_BALL_SPECIALIST_DEFENSE_REFERENCE = 60;
const OFF_BALL_SPECIALIST_DEFENSE_SCALE = 0.08;
const MAX_OFF_BALL_SPECIALIST_PENALTY = 6.5;

/** Keep secondary scorers and shooting specialists fit-dependent in the early rounds. Historic
 * primary engines are exempt; the penalty only asks sub-96 Shot Creators to prove elite offense,
 * and only discounts off-ball specialists below the all-time talent tier. */
function earlyCoreRolePenalty(p: PlayerSpan): number {
  const talent = effectiveTalent(p);
  if (aiRole(p, 'scorer', () => p.offensiveArchetype === 'Shot Creator') && talent < NON_ELITE_CREATOR_TALENT_CEILING) {
    const offenseShortfall = Math.max(0, NON_ELITE_CREATOR_OFFENSE_REFERENCE - computeOffensiveTalent(p));
    const penalty = Math.min(
      MAX_NON_ELITE_CREATOR_PENALTY,
      NON_ELITE_CREATOR_BASE_PENALTY + offenseShortfall * NON_ELITE_CREATOR_SHORTFALL_SCALE,
    );
    return isValidatedPortableTwoWayWing(p) ? penalty * PORTABLE_TWO_WAY_WING_PENALTY_SCALE : penalty;
  }
  if (aiRole(p, 'offBallShooter', () => OFF_BALL_SHOOTER_ARCHETYPES.has(p.offensiveArchetype)) && talent < OFF_BALL_SPECIALIST_TALENT_REFERENCE) {
    return Math.min(
      MAX_OFF_BALL_SPECIALIST_PENALTY,
      (OFF_BALL_SPECIALIST_TALENT_REFERENCE - talent) * OFF_BALL_SPECIALIST_PENALTY_SCALE +
        Math.max(0, OFF_BALL_SPECIALIST_DEFENSE_REFERENCE - computeDefensiveTalent(p)) *
          OFF_BALL_SPECIALIST_DEFENSE_SCALE,
    );
  }
  return 0;
}

/**
 * A team already loaded with high-usage offensive talent should actively favor defense for its
 * remaining picks, not just fill a "zero defenders at all" gap. Reported directly (2026-07-30):
 * a team with Doncic + Durant + Garnett already rostered (offense-heavy) drafted Brent Barry — a
 * shooter, not a defender — at SG, and separately never drafted a real defensive-minded PF,
 * leaving the rotation to lean on Isaiah Hartenstein (a natural center) to cover that slot out
 * of position. `lacksRimProtection`/`lacksPerimeterDefense` below only fire on a binary "do we
 * have literally zero" — a single nominal defender tag doesn't make a real defense once three
 * ball-dominant scorers are already on the floor.
 *
 * Scaled by the SAME `usageWeight` signal the redundancy discount below already uses, so it
 * engages exactly when that discount does — a team with enough offensive juice to discount a 4th
 * high-usage scorer is exactly a team that should be actively shopping for defense instead. Not
 * position-gated, matching the existing binary defense bonuses' own shape (they credit any
 * defensive-tagged candidate, not just ones at a currently-thin slot) — a real defender at any
 * position is real team defense in this model.
 */
const OFFENSE_HEAVY_USAGE_THRESHOLD = 2;
const OFFENSE_HEAVY_DEFENSE_BONUS = 0.5;

/**
 * 2026-08-07 (v2), softened from a hard candidate-pool filter to a soft `need` bonus — same
 * "prefer a real, previously-human-drafted D1/D2/D3 name" idea (see d1d2d3Lookup.ts's own
 * docstring), but the earlier hard-filter version, combined with the tier-1 legends bonus above,
 * was measured (30-run simulation) to be narrowing the WHOLE draft down to only 227 of the
 * 572-player pool ever getting drafted — every one of the 20 most-frequent names was D1/D2/D3 —
 * reading as repetitive/scripted over a longer play session, the user's own explicit follow-up
 * complaint after the tier-bonus fix made the legends' own determinism visible for the first
 * time. Same magnitude family as the other small need-bonuses on this list (0.4-0.6) — a real
 * tie-break toward familiar names when candidates are otherwise close, but small enough that a
 * genuine talent/need gap (a needed position, a real two-way fit) still wins outright, unlike the
 * old hard filter which could exclude a needed non-D1/D2/D3 candidate from consideration
 * entirely. No position-need-aware gating needed anymore for the same reason: a flat 0.3 on top
 * of `need`'s other terms (empty-slot alone adds 1.5) can't override a real positional need the
 * way the old absolute filter risked doing, so the extra bookkeeping that guarded against that is
 * gone too.
 */
const D1D2D3_PREFERENCE_BONUS = 0.3;

/**
 * 2026-08-06, user's explicit ask: portability (split into O-POR/D-POR the same session) should
 * actually influence AI picks, not just sit as an informational stat — confirmed neither this
 * file nor `scoring.ts` referenced portability in any form before today. Same magnitude as the
 * existing offense-heavy defense bonus above (0.5) so it competes fairly rather than dominating
 * or being swamped by the established positional/spacing/defense need signals.
 *
 * `OFFENSE_HEAVY_OPOR_BONUS_SCALE` reuses the SAME "offense-heavy team" gate as
 * `OFFENSE_HEAVY_DEFENSE_BONUS` above — a roster stacked with ball-dominant, high-self-creation
 * starters specifically needs complementary players whose own offense *travels* next to that
 * (high O-POR: efficient off the ball, doesn't need their own touches) — continuous by the
 * candidate's own O-POR/100 rather than a flat credit, so a truly elite fit (Ray Allen-caliber)
 * earns more than a merely decent one.
 */
const OFFENSE_HEAVY_OPOR_BONUS_SCALE = 0.5;

/** Below this, a team's starting five is defensively replaceable enough that adding real
 * defensive value should meaningfully move the pick — 55 sits just above the pool's own
 * `computeDefensivePortability` median, so "below average defensively as a starting five" is
 * the actual trigger, not just "not already elite." Ramped by how far below the threshold the
 * team sits (linear 0-1) so a team at 10 pulls harder toward defense than one at 50. */
const DEFENSIVE_DEPTH_THRESHOLD = 55;
const DEFENSIVE_DEPTH_BONUS_SCALE = 0.5;

/** Same shape as `DEFENSIVE_DEPTH_THRESHOLD` immediately above, for `avgSpacing`. Both the
 * threshold and scale were measured, not guessed (`scripts/tmpSpacingDiag.ts`/
 * `tmpSpacingEffect.ts`, temp scripts used for this calibration, not kept — see the checked-in
 * regression instead). First tried mirroring the defensive threshold's own reasoning literally
 * ("just above the pool median", 50) with the defensive bonus's own scale (0.5) — measured
 * effect on 400 simulated AI teams' real `spacingScore` was negligible (mean 49.7→50.4). Root
 * cause, checked directly: sampling `avgSpacing` at real in-draft decision points showed it
 * sits at 65 or higher only 9% of the time (mean 48.5) — a threshold of 50 only engaged the
 * bonus for about half of all picks, so most of a team's actual starter-spacing composition
 * was being decided with the bonus silently off. Raised to **65** instead — not an arbitrary
 * round number, it's the same "Good shooter" tier floor `isPlusShooter` already uses elsewhere
 * in this codebase, so the target reads as "starters should collectively be shooters," not a
 * newly-invented number — which alone moved mean spacingScore to 52.7. Scale raised to **1.5**
 * (matching the strongest existing need bonus, `emptySlots`'s 1.5, so this term can compete on
 * equal footing rather than being structurally capped below every other signal) for a further
 * 53.2. Diminishing returns confirmed by also testing scale=3.0 (only 54.3) — most of the
 * remaining gap is structural, not a magnitude problem: `needRampProgress` correctly keeps this
 * bonus at zero for a team's first 3 picks (pure best-talent-available, by design), and those
 * early picks are exactly the ones most likely to end up starting, so no draft-time need signal
 * can fully close the gap without reopening the round-1 talent-first design. */
/** 2026-10-30, the user ("17% składów ma słaby spacing, nieakceptowane"): the five's spacing and
 * the candidate's read the team spacing value (midrange, the closeout rule), the same number the
 * team score uses, not three-point spacing alone, and pulls harder (65/1.1 → 78/4). 6 all-AI drafts
 * (scripts/measureRosterSense.ts): teams under 55 spacing 16% → 7%, Overall 80.87 → 81.33, the worst
 * tenth 75.3 → 75.6. A 105 cap instead did not help spacing (16% → 15%). Mutable only so the
 * measurement can tune it. */
// 2026-11-04: scale 4 -> 6 (the user's review: spacing was the second most frequent note).
export const AI_SPACING_RULES = { threshold: 78, scale: 6 };

/**
 * 2026-08-07, offensiveProfile.ts synergy signals — see `NeedContext.hasRimGravityStarter`/
 * `hasSelfSufficientEngineStarter` above. Additional, not a replacement of the general
 * `avgSpacing`-deficit bonus — a rim-gravity starter's need for shooters is a real, extra pull
 * on top of the team's general spacing deficit (or lack of one), not a re-derivation of it.
 * Same magnitude family as `OFFENSE_HEAVY_DEFENSE_BONUS`/`DEFENSIVE_DEPTH_BONUS_SCALE` nearby.
 */
const RIM_GRAVITY_SHOOTER_BONUS_SCALE = 0.8;
/** Dampens (not zeroes) the pull toward another high-usage archetype once a self-sufficient
 * engine already starts — same shape as the existing redundancy discounts below, same elite-
 * talent exemption gate so a genuine top-of-history peak is still drafted regardless. */
const SELF_SUFFICIENT_USAGE_DAMPENING = 0.4;
/**
 * 2026-08-08, bench-shot-creator fix, option B (positive signal) — see
 * `NeedContext.lacksBenchShotCreator`'s own docstring. Flat, not proportional (matches
 * `lacksRimProtection`/`lacksPerimeterDefense`'s shape) — this is a binary "do we have this skill
 * covered at all" question, not a magnitude one.
 *
 * Tuned by measurement, not picked upfront (`scripts/_checkBenchCreatorCoverage.ts`, deleted
 * after use, tracked "% of AI teams with a real Shot Creator/Slasher among actual bench minutes"
 * across 225 simulated teams): the original magnitude family (this at 0.6, `BENCH_CREATOR_
 * DISCOUNT_SOFTEN` at 0.4) barely moved the number — 0.9% baseline to 3.1% — because the thin-slot
 * / spacing-deficit / rising cap-pressure bonuses competing for the same bench-round picks are
 * all similar or larger magnitude. Scaled up to this value (paired with a near-full discount
 * waiver below) for 11.6% coverage — still a real, deliberate minority (a bench needs at most one
 * such player, and cap/position needs correctly still win when they're the more urgent gap), not
 * a forced-every-team outcome.
 *
 * 2026-08-16, RAISED AGAIN, user-reported ("AI draftuje high TAL centra zamiast... kreacja na
 * piłce" — a bench pick was a high-TAL big, Sabonis-type, TAL84, instead of a real on-ball
 * creator): re-measured directly (`scripts/_checkBenchCreatorVsBig.ts`, deleted after use, 4x16
 * teams) and found the OLD 1.2 magnitude was no longer enough — after this same session's other
 * bench-round changes (dual-position coverage credit, `PG_BENCH_SCARCITY_BONUS`, the widened
 * cheap-guard pool) shifted what else competes for the same picks, **71.9% of teams still ended
 * the draft with literally zero real bench self-creator**, the exact symptom this bonus exists to
 * prevent — same root cause as the PG case just above: `need` MULTIPLIES `talent`, and a genuine
 * high-TAL big's raw advantage (60s-70s TAL for a real creator vs 80s+ for a big like Sabonis) was
 * still large enough to beat a merely-larger need multiplier in a direct comparison. Grid-tested
 * (not guessed) 2.5 and 4.0 against the same measurement: 2.5 dropped zero-coverage to 59.4%
 * (a real, meaningful gain), 4.0 only reached 56.3% (steep diminishing returns past 2.5 — checked
 * separately that pool depth isn't the bottleneck: 63 distinct real cheap self-creators exist in
 * the draftPool, comfortably enough for 48 bench slots across 16 teams, so the residual ~56-60%
 * reflects genuine per-pick competition/timing, not a supply shortage the bonus alone can fix).
 * Landed on **2.5** — the efficient point on the curve, not the ceiling. Full regression pass
 * (`npx tsc -b`, `npm test`) clean at this value.
 */
const BENCH_SHOT_CREATOR_BONUS = 2.5;
/**
 * 2026-08-08, bench-shot-creator fix, option A (softened discount) — same
 * `NeedContext.lacksBenchShotCreator` signal, same measurement pass as `BENCH_SHOT_CREATOR_BONUS`
 * above. Deliberately not a full 0 (a residual discount still applies even to an uncovered team's
 * candidate) but close to it — the positive bonus above is doing most of the real work; this
 * mainly stops the redundancy discount from actively fighting it on the same candidate. A team
 * that's already covered (real self-creator already sitting on the bench) gets the normal, full
 * discount against any further stacking — this only softens the specific "team's only ball-dominant
 * guys are all starters" case, not redundancy discounting in general. */
const BENCH_CREATOR_DISCOUNT_SOFTEN = 0.15;

/**
 * 2026-08-14, `NeedContext.lacksSixthMan`'s own positive-signal bonus — same flat-not-proportional
 * shape and same magnitude as `BENCH_SHOT_CREATOR_BONUS` above (a real, already-measured value for
 * "does the bench have this one specific skill covered"), reused directly rather than picked fresh
 * since it's the closest existing precedent for the same kind of binary bench-coverage question.
 * Not independently re-tuned against its own simulation batch the way the bench-shot-creator pair
 * was — if bench sixth-man coverage measures too low/high in practice, revisit with the same
 * measurement approach (`scripts/_checkBenchCreatorCoverage.ts`'s pattern) rather than guessing a
 * new number.
 */
const SIXTH_MAN_BONUS = 1.2;

/**
 * 2026-08-16, direction-2 follow-up to the `buildDraftPool.ts` cheap-guard/wing pool-widening fix
 * (see that file's own `VALUE_PER_POSITION` docstring for the real archive-scarcity measurement
 * that fix addressed). After widening the pool, re-measured actual bench-round (picks 6-8) pick
 * behavior directly (`scripts/_checkBenchPickPositionBias.ts`, deleted after use, 6x16-team
 * drafts): PG was BOTH the rarest bench pick (14.2% of bench slots, vs an even ~20% baseline) AND
 * the weakest by average talent among what did get picked (avg TAL 49.4, vs C's 62.8 at similar
 * average FGA cost — 6.4 vs 5.5). Root cause: the existing `emptySlots`/`thinSlots` bonus above is
 * additive to `need`, but `need` is a MULTIPLIER on `talent` in the final value formula — a
 * center's structural "free" TAL-per-FGA efficiency (established earlier this session: centers
 * reach good TAL at low usage far more easily than guards, who need real touches to earn it) is
 * large enough (the measured ~13-point TAL gap above) that an equal or even moderately larger need
 * multiplier for a thin PG slot still loses to a simultaneously-thin C candidate's much higher raw
 * talent. Scoped to PG alone, not SG/SF/PF too — those measured close to each other (17.7-26.7%
 * share, TAL 54.2-55.9), only PG stood out as clearly, doubly underserved.
 *
 * Deliberately an EXTRA bonus on top of the existing emptySlots/thinSlots coverage gate, not a
 * flat position-wide malus/bonus — the flat version was tried for this exact "bench needs
 * stronger PG/SG/SF/PF, weaker C" ask once already this session and reverted after it overcorrected
 * (severe-backup rate 18.8%->23.4%, guards forced into a now-EMPTY C backup slot — see the
 * `inBenchRound` coverage-additive mechanism's own docstring above for the full history). This
 * bonus only ever fires when PG is ALREADY a real, roster-specific gap (`emptySlots`/`thinSlots`
 * membership, the same gate the surrounding bonus uses) — it never manufactures a preference for
 * PG on a roster that doesn't actually need one, so it can't reproduce that failure mode.
 *
 * +1.5 chosen and verified by re-running the same measurement script with the bonus active, not
 * guessed: PG bench share rose 14.2%->25.3% (avg TAL 49.4->56.7), while every other position
 * stayed in a healthy, non-collapsed 16.7-19.8% band (C 22.2%->19.8%, still the single most
 * common bench position by count in most individual runs — not starved). Cross-checked against
 * the exact failure mode the earlier flat version caused: severe (not even loosely eligible)
 * backup rate across 96 simulated teams was 12.5% — LOWER than the pre-this-bonus pool-widening-
 * only baseline (18.8-32.8% across several measurement passes), and C's own backup real-fit rate
 * stayed healthy at 75.5% (PG's own hit 100%, up from 53-60%) — the opposite of the old
 * regression, where C specifically got starved by a broad guard preference.
 */
const PG_BENCH_SCARCITY_BONUS = 1.5;

function benchPgScarcityBonus(pos: Position, needs: NeedContext): number {
  if (pos !== 'PG') return 0;
  if (needs.emptySlots.includes('PG') || needs.thinSlots.includes('PG')) return PG_BENCH_SCARCITY_BONUS;
  return 0;
}

/**
 * 2026-08-19, user-reported real diagnostic: a team's final (8th) pick took Jon Barry (SG) while
 * its C slot sat thin (Shaq alone, no real backup). Traced directly, not guessed
 * (`scripts/_checkBarryVsCenter.ts`, deleted after use): reproducing that EXACT pick in isolation
 * (this team's own drafted names removed from the pool, nobody else's) shows the lottery correctly
 * picks a real center 5/5 of 30 samples — Nic Claxton, Rudy Gobert, Tyson Chandler, DeAndre Jordan,
 * Al Horford, all real TAL 71-75 fits, never Barry. So the per-pick value comparison already works;
 * the real board's Barry outcome means those same cheap, efficient centers had already been drafted
 * by the OTHER 15 teams by pick #123 of 128 — a real, shared-pool depletion-by-round-8 problem this
 * isolated reproduction can't see. checkBenchPositionBalance.ts's own measured C thin-rate (~20%)
 * is well above what real total supply alone would predict (44 material-backup centers for 16
 * teams needing ~1-2 each) — pointing at TIMING within each team's own draft, not raw scarcity: a
 * team chasing the single highest-value thin-position candidate at each bench pick (as designed)
 * can correctly pass on an available center at pick 6-7 for a higher-value alternative, then find
 * its own preferred cheap centers gone by picks 8, even though the position pool overall wasn't
 * actually exhausted.
 *
 * Same mechanism and magnitude as `benchPgScarcityBonus` above (the one other position this
 * project has already proven needs this exact "buy it before the crowd does" nudge) — pulls a
 * team toward locking in a real center a pick or two earlier, before 16-team competition for the
 * same cheap tier catches up with it specifically. Re-measure `checkBenchPositionBalance.ts`
 * after any future change to this value; this is a first-pass magnitude, not yet grid-tuned the
 * way the PG version was.
 */
const CENTER_BENCH_SCARCITY_BONUS = 1.5;

function benchCenterScarcityBonus(pos: Position, needs: NeedContext): number {
  if (pos !== 'C') return 0;
  if (needs.emptySlots.includes('C') || needs.thinSlots.includes('C')) return CENTER_BENCH_SCARCITY_BONUS;
  return 0;
}

/** Boosts real defensive/two-way value once a self-sufficient engine covers offense alone —
 * the user's own "needs two-way players, not more offensive talent" framing for the Nash case. */
const SELF_SUFFICIENT_DEFENSE_BONUS_SCALE = 0.6;

/** Weighted-random pool size for a team's very first pick (`roster.length === 0`, where `need`
 * is already flat at 1 for everyone — see `NEED_RAMP_ROSTER_SIZE` below). Diagnosed directly
 * (2026-08-05, playtest feedback): the deterministic round-1 value ranking (talent * durability
 * - fga * BASE_FGA_PENALTY, no lottery) already places genuine peaks reasonably — Bird #10,
 * Shaq #14, Chris Paul #17 of ~300 — but the standard 5-wide lottery at *every* pick still let
 * real top-16-caliber peaks scatter well past round 1 across simulated 16-team drafts purely on
 * lottery variance, contradicting this file's own stated round-1 design goal ("essentially a
 * clean top-N-by-talent"). Narrowed only for the true first pick, not every pick — later picks
 * keep the wider pool for roster-building variety, which is a real feature, not noise. */
const FIRST_PICK_LOTTERY_POOL = 3;
const LOTTERY_POOL = 5;

/**
 * Shapes the weighted lottery over the final shortlist. The weights were linear (`n-i` → 5:4:3:2:1
 * over a 5-wide pool), which handed the AI's own top pick only 5/15 ≈ 33% — two picks in three
 * went to a candidate it rated lower, which reads in playtest as "why did they take *that*."
 * Squaring (`(n-i)²` → 25:16:9:4:1) lifts the top pick to ≈ 45% over the 5-wide pool and ≈ 64%
 * over the first-pick 3-wide pool, keeping real variety while sharpening the AI toward its own
 * evaluation. Pulled out as a constant so it's a one-number tuning knob.
 */
const LOTTERY_WEIGHT_EXPONENT = 2;
let lotteryWeightExponent = LOTTERY_WEIGHT_EXPONENT;

/** `k` is the pool size; returns descending weights `[k^e, (k-1)^e, … 1^e]`. */
function lotteryWeights(k: number): number[] {
  return Array.from({ length: k }, (_, i) => Math.pow(k - i, lotteryWeightExponent));
}

/**
 * 2026-08-07, "draft nie planuje pod rolę w rotacji" — named symptom: Ewing/Jokić/Kirilenko/
 * Nash-caliber players ending up buried as backups. Root cause: `pickForAi`'s value formula only
 * ever asked "how good is this player," never "would this player actually start on the roster
 * I'm building" — `rotation.ts`'s `bestPrimaryAssignment` (the SAME exact search that decides who
 * actually starts once the roster is done) can bench a high-talent pick behind a better-fitting
 * incumbent, and the AI had no way to see that coming at draft time.
 *
 * `marginalStarterValue` asks the same question `bestPrimaryAssignment` will eventually answer,
 * right now, against the CURRENT roster only (not a claim about future picks — see the plan's own
 * honest caveat: true lookahead over other teams' future choices is a combinatorial/game-
 * theoretic problem this doesn't attempt to solve). A candidate who'd cleanly fill a real gap or
 * upgrade a weak incumbent gets full credit, same as today; a candidate who'd be strictly
 * dominated by someone already on the roster at every realistic slot gets discounted toward
 * (never all the way to) the ordinary bench-value read, since a real GM still sometimes drafts a
 * bench-caliber player on purpose (trade value, insurance, depth) — this discounts a false
 * "great value" read, it doesn't zero out bench picks. Same `ELITE_TALENT_REDUNDANCY_EXEMPTION`
 * gate as every other redundancy-style discount here: a genuine top-of-history peak is drafted
 * regardless of who's already on the roster.
 */
function marginalStarterValue(roster: PlayerSpan[], baselineStarterValue: number, candidate: PlayerSpan): number {
  return projectedStarterValue([...roster, candidate]) - baselineStarterValue;
}
const MARGINAL_STARTER_DISCOUNT_SCALE = 0.5;
const MAX_MARGINAL_STARTER_DISCOUNT = 20;
/** See the 2026-08-15 comment on its one use site (the marginal-value shortlist loop below) for
 * the full case (Bam Adebayo, 12.7 FGA for 12 real bench minutes).
 * 2026-08-15, strengthened (0.4->0.6, 6->10), same day, user-reported follow-up: even a
 * genuinely GOOD pick by the new real-coverage need signal (Domantas Sabonis closing a real C
 * gap behind David Robinson) still cost 12.5 FGA for the 12 real minutes he actually plays — the
 * coverage bonus correctly identified he was needed, but nothing pushed the AI toward the
 * CHEAPEST real-fit way to close that same gap. The original magnitude was calibrated before the
 * real-coverage `thinSlots` rewrite (see that constant's own docstring) made this bonus fire more
 * often and more strongly than before; this penalty needed to scale up to match, not because the
 * old value was wrong in isolation, but because the term it competes against got stronger. */
const FGA_WASTE_ON_BENCH_SCALE = 0.6;
const MAX_FGA_WASTE_ON_BENCH_PENALTY = 10;

/** How many roster spots it takes for need-based value (position gaps, spacing, rim
 * protection, perimeter defense, redundancy discount) to reach full strength — 0 spots filled
 * (every team's very first pick) means every one of those need flags is trivially true for
 * literally every team regardless of who's on it, which was silently handing centers/plus-
 * shooters/defensive-tagged players a large "need" multiplier edge over pure elite scorers
 * (Jordan, LeBron, Curry) who don't happen to check one of those specific boxes, even when the
 * scorer's raw talent is equal or higher — real GMs draft the best player available in round 1
 * regardless of fit and only start drafting for team construction once the core is in place.
 * Ramping need's influence in over a team's first few picks (full strength by its 4th pick)
 * lets pure talent decide the truly early picks and hands fit-awareness back for the rest. */
const NEED_RAMP_ROSTER_SIZE = 4;
/** See `holesOpen` in `pickForAi`. */
const HOLE_URGENCY_NEED_BONUS = 1.0;
/** A slot's starter counts as its own man from this competence (natural 1, another natural 0.95). */
const NATURAL_SLOT_SCORE = 0.95;
const HOLE_GM_TASTE_SHARE = 0.5;
/**
 * 2026-10-01, bench-quality pass (user-approved): traced pick by pick, a team's bench coverage is
 * settled in rounds 6-7 (by round 8 an affordable TAL 55+ backup exists ~3% of the time), and in
 * round 6 the AI passed on an available fix for a missing perimeter or big backup in 197 / 281 of
 * 640 picks. While the bench has no TAL 55+ real fit for the perimeter (PG/SG/SF) or for the bigs
 * (PF/C) and at least two picks remain, only candidates who give it one stay in the lottery.
 */
const BENCH_COVER_TALENT = 55;
const BENCH_COVER_GROUPS: Position[][] = [['PG', 'SG', 'SF'], ['PF', 'C']];
function coversGroup(p: PlayerSpan, slots: Position[]): boolean {
  return effectiveTalent(p) >= BENCH_COVER_TALENT && slots.some((slot) => isRealPositionFit(p, slot));
}
function benchPlayersOf(roster: PlayerSpan[]): PlayerSpan[] {
  const rotation = autoAssignRotation(roster);
  const starters = new Set(STARTER_SLOTS.map((slot) => rotation.slots[slot][0]?.playerId).filter(Boolean));
  return roster.filter((p) => !starters.has(p.id));
}

/** Collapse adjacent career spans only after they have been ranked, so one real player receives
 * one lottery place while their best context-specific span remains available. */
/** User-validated peak corrections where the derived TAL/O-TAL tie does not resolve the real
 * span correctly. This changes no statistics: it only selects among real, already-legal spans
 * of the same player. Keep this narrow and evidence-backed. */
const USER_VALIDATED_PEAK_SPANS = new Map<string, string>([
  [normalizePlayerName('James Harden'), '2018-20'],
  // 2026-09-06, user-reported (AI-4 backlog item): without a pin, Shaq's draft-time representative
  // span floated to whichever of his several TAL-97-tied spans scored best in a given pick's
  // context (measured: 2003-05, a real span but not his peak, won at least once) — the mechanism
  // behind the "AI picked a clearly worse Shaq span" 2026-08-19 report. User's own call: 1999-01
  // and 2000-02 are the two real peak-offense-and-defense candidates; checked both directly —
  // 1999-01 wins on both components (O-TAL 94 vs 92, D-TAL 80 vs 74) despite the tied overall TAL
  // (97), so it's the one pinned.
  [normalizePlayerName("Shaquille O'Neal"), '1999-01'],
  // 2026-09-06, systematic follow-up: audited every name in GREATEST_PEAK_DRAFT_TIERS above for
  // the same TAL-tie pattern that caused the Shaq case. Where one tied span is Pareto-dominant
  // on BOTH O-TAL and D-TAL over every other tied span (never worse on either, strictly better on
  // at least one), pinned it directly as the same class of fix; genuine either/or tradeoffs
  // (Bird, Hakeem, Robinson — user's own call: inconsequential either way) were deliberately left
  // unpinned.
  [normalizePlayerName('Michael Jordan'), '1987-89'], // O-TAL 100/D-TAL 100, beats the other 4 TAL-99 spans (1986-88, 1988-90, 1989-91, 1990-92) on both
  [normalizePlayerName('Tim Duncan'), '2001-03'], // O-TAL 79/D-TAL 96, beats 2000-02 and 2002-04 (both TAL-97-tied) on both
  [normalizePlayerName('Kevin Garnett'), '2002-04'], // O-TAL 82/D-TAL 96, beats 2003-05 and 2004-06 (both TAL-97-tied) on both
  [normalizePlayerName('Anthony Davis'), '2017-19'], // O-TAL 85/D-TAL 96, beats 2018-20 (TAL-94-tied) on both
  // Jokić's three TAL-98-tied spans (2021-23/2023-25/2024-26) read IDENTICAL O-TAL(100)/D-TAL(57)
  // — no Pareto answer, since none differs on either axis. User's own tiebreak: the cheapest of
  // the three (16.3 FGA vs 18.5/18.6), same production for less cap cost.
  [normalizePlayerName('Nikola Jokic'), '2021-23'],
]);

/**
 * 2026-11-04, the user ("Shaq 00-02 jest tańszy, dlaczego AI woli tego droższego?" ... "około 3 fga
 * różnicy, a to jest między słabym a dobrym rolesem"): which of a player's windows to take. The
 * pick's `fgaCost` is softened for stars (`eliteTalentFgaPenaltyDampening`) so a star isn't passed
 * over for a cheaper lesser player, but between two windows of the SAME star that softening only
 * hid the price: 1.4 FGA cost Shaq 2000-02 0.3 points. Here a shot is worth `WINDOW_FGA_RATE` TAL
 * — in this pool one FGA buys ~2.5-3 TAL of role player (top 30 at 4/6/8 FGA: 56/67/71), weighed
 * by his ~20 minutes against a star's ~36.
 */
const WINDOW_FGA_RATE = 1.6;

/**
 * 2026-11-04, the user ("jakby uznać wszystkie spany do 5 TAL różnicy za równe temu w peaku?
 * Ewentualnie delikatne bonusy jeśli zespół stać na to"): a player's windows within `within` TAL of
 * his best one (`withinBelowStar` when that best is under `starPeak`: five points is a tier for a role
 * player) count as equal but for the price; the better one keeps `keepComfortable` of its TAL
 * edge while the cap is loose and `keepTight` once it's tight. The post-draft `optimizeSpans` then
 * spends what cap is left on the better windows.
 */
// 2026-11-19: on (15 / 0.3) — 10 drafts: spread 3.13 → 3.41, stars' 90th-percentile pick 25 → 22, Kawhi 2015-17 taken.
const AI_WIN_OTAL = 15;
const AI_WIN_OW = 0.3;
const WINDOW_EQUAL = { within: 5, withinBelowStar: 3, starPeak: 88, keepComfortable: 0.5, keepTight: 0.2 };

function uniqueRankedPlayers<T extends { player: PlayerSpan; value: number; talent: number; windowValue: number; windowTalentCredit: number }>(ranked: T[]): T[] {
  const grouped = new Map<string, T[]>();
  for (const entry of ranked) {
    const key = normalizePlayerName(entry.player.playerName);
    const existing = grouped.get(key);
    if (existing) existing.push(entry);
    else grouped.set(key, [entry]);
  }

  // Rank the real player by their best context/cap value. Only an explicitly validated peak may
  // replace that representative span; a prior broad TAL/O-TAL tie-break changed unrelated center
  // spans and destabilized the whole first round. Harden 2014-16 and 2018-20 both read TAL 96 /
  // O-TAL 100, while the user-validated 2018-20 peak also carries the stronger real D-TAL.
  // 2026-11-04: the pins break TAL ties only — they date from when Shaq's windows read 97 alike;
  // now that a cheaper window can win on price (`WINDOW_FGA_RATE`), a pin overriding it would keep
  // every Shaq at 1999-01.
  return [...grouped.values()].map((entries) => {
    const bestDraftEntry = entries[0];
    const peak = Math.max(...entries.map((entry) => entry.talent));
    const within = peak >= WINDOW_EQUAL.starPeak ? WINDOW_EQUAL.within : WINDOW_EQUAL.withinBelowStar;
    // 2026-11-19 (the user: Kawhi 2013-15 — TAL 92, O 63 — taken over 2015-17 — TAL 95, O 96): two windows
    // count as equal but for the price only when their offense is close too (`AI_WIN_OTAL` O-TAL apart at
    // most); otherwise the better one keeps its whole TAL edge.
    const peakO = AI_WIN_OTAL < Infinity ? Math.max(...entries.map((e) => computeOffensiveTalent(e.player))) : 0;
    const equalWindow = (entry: T) => peak - entry.talent <= within && (AI_WIN_OTAL === Infinity || peakO - computeOffensiveTalent(entry.player) <= AI_WIN_OTAL);
    // `AI_WIN_OW`: each O-TAL point a window gives up against the player's best offense costs that much
    // (TAL hides offense: Kawhi's 3 TAL between 2013-15 and 2015-17 is 33 O-TAL).
    const oGap = (entry: T) => (AI_WIN_OW ? Math.max(...entries.map((e) => computeOffensiveTalent(e.player))) - computeOffensiveTalent(entry.player) : 0);
    const windowScore = (entry: T) => entry.windowValue + (equalWindow(entry) ? (peak - entry.talent) * entry.windowTalentCredit : 0) - AI_WIN_OW * oGap(entry);
    const window = entries.reduce((best, entry) => (windowScore(entry) > windowScore(best) ? entry : best), bestDraftEntry);
    const key = normalizePlayerName(bestDraftEntry.player.playerName);
    const preferredSpan = USER_VALIDATED_PEAK_SPANS.get(key);
    const preferredEntry = preferredSpan ? entries.find((entry) => entry.player.spanLabel === preferredSpan && entry.talent === window.talent) : undefined;
    const chosen = preferredEntry ?? window;
    return { ...bestDraftEntry, player: chosen.player, talent: chosen.talent };
  });
}

function uniquePlayerSpans(ranked: PlayerSpan[]): PlayerSpan[] {
  const seen = new Set<string>();
  return ranked.filter((player) => {
    const key = normalizePlayerName(player.playerName);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Picks a player for an AI team: reuses the same need signals the judge scores on, so the AI
 * is playing to the same rubric. `teamCount` defaults to the real game's `TEAM_COUNT` — only
 * validation scripts simulating a different number of contending teams need to override it,
 * so the contention margin actually reflects that scenario instead of silently assuming 4.
 *
 * `pickNumber` (1-based, the caller's own running pick count — e.g. draft.ts's
 * `state.history.length + 1`) is optional and only feeds the "steal" safety net below; every
 * other signal in this function is unaffected by it, and it's safe to omit entirely (validation
 * scripts that don't track a real running pick count simply never trigger that check).
 *
 * `rng` (defaults to `Math.random`) is only consulted by the final weighted lottery — the entire
 * value pipeline above it is deterministic. `draft.ts` threads a seeded `mulberry32` stream here
 * so a whole draft can be replayed from its logged seed (see that file's `seed` field); every
 * other caller leaves it unseeded.
 */
/**
 * Overrides the module's real 9-man `ROSTER_SIZE`/`CAP_LIMIT` for a differently-shaped draft —
 * added 2026-09-11 for `quickDraft.ts` (the 5-round "Szybka 5" mode), so it can reuse this exact
 * AI pick logic instead of forking a duplicate copy that could drift from it over time. Every
 * existing caller omits this and gets byte-identical behavior to before (verified via
 * `testAiPickRegression.ts`'s 30 pinned picks, unchanged) — this is a purely additive default,
 * not a behavior change to the real 9-man/100.9-FGA draft. */
/**
 * 2026-09-16, user's own follow-up on the Hakeem/Jokić/Magic pickForAi investigation
 * ([[pickforai_stacked_fga_stars_bug]]): real human drafters use genuinely different strategies —
 * some fill the starting five first then go for role players, some stack 2-3 stars early then
 * economize (finishing the starting five last, off the leftovers), others stay cheap/value-driven
 * early specifically to preserve cap room for a high-FGA star that inevitably survives past other
 * cap-conscious drafters ("zawsze zostanie jakiś Westbrook"). Two single-lever fixes earlier that
 * same session (a reserve-filter elite-talent relief; a flat post-star-pick fgaPenalty "cooldown")
 * both measured as net-negative redistributions in a 10-seed win-rate harness — helping some
 * Greatest-peak anchors at other anchors' direct expense, since a global scalar knob just
 * reallocates who gets the same finite pool of good cheap complementary players. This mixes
 * DISTINCT team-level draft personalities into the same 16-team field instead, so the underlying
 * pool of "who goes for value early vs late" varies by team rather than by one global setting —
 * the "Value Hunter" teams are what actually create a realistic Westbrook-survives-to-round-4
 * dynamic for anyone (not just Greatest-peak anchors) to exploit.
 *
 * `'starting-five-first'` is the exact pre-existing default behavior (today's `BASE_FGA_PENALTY`/
 * `MAX_FGA_PENALTY`, `DRAFT_EXPERIMENT.starterFiveLock` unchanged) — not a new mechanism, just
 * named for what it already does. `'stack-stars'` disables the starter-five lock (pure
 * best-available regardless of position, backfilling the starting five last off the leftovers)
 * and steepens the cost curve (very cheap early, very expensive once pressure mounts).
 * `'value-hunter'` keeps the starter-five lock but INVERTS the curve — expensive from pick 1
 * (immediately cost-conscious), cheap once pressure would normally be highest, so a team that
 * banked cap room early is willing to spend it on a star who fell further than expected.
 */
export type AiDraftStrategy = 'starting-five-first' | 'stack-stars' | 'value-hunter';

/**
 * 2026-09-27, engine audit ("Drużyny AI są do siebie bardzo podobne": AI team scores averaged
 * 79.8 with a spread of only 2.7): each AI team gets a GM personality, a taste on top of the
 * shared value pipeline. `'balanced'` has none. The others add a bounded bonus (up to
 * `strength` value points, 15 unless the caller sets it) for what that GM loves. Measured over 8 seeded 16-team
 * drafts, against the balanced teams' first five picks: defense-first +9 D-TAL, old-school a
 * starting five nine years older, paint-beasts +6 FIN, pace-and-space +2 SPC (most early stars
 * already shoot), with average team score unchanged (78.5-80.9 by profile). Hidden from the
 * player on purpose (the user: "człowiek nie powinien tego widzieć"); rivals just draft
 * differently:
 * `'defense-first'` D-TAL, `'pace-and-space'` shooting (SPC), `'paint-beasts'` finishing at the
 * rim (FIN), `'old-school'` players from older eras.
 */
export type AiGmProfile = 'balanced' | 'defense-first' | 'pace-and-space' | 'paint-beasts' | 'old-school';
export const AI_GM_PROFILES: readonly AiGmProfile[] = ['balanced', 'defense-first', 'pace-and-space', 'paint-beasts', 'old-school'];
/** Default strength of a taste when the caller gives none; `draft.ts` draws one per GM. */
const GM_PROFILE_DEFAULT_BONUS = 15;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function gmProfileBonus(profile: AiGmProfile | undefined, p: PlayerSpan, strength = GM_PROFILE_DEFAULT_BONUS): number {
  const GM_PROFILE_MAX_BONUS = strength;
  switch (profile) {
    case 'defense-first':
      return GM_PROFILE_MAX_BONUS * clamp01((computeDefensiveTalent(p) - 55) / 40);
    case 'pace-and-space':
      return GM_PROFILE_MAX_BONUS * clamp01((computeSpacing(p) - 40) / 50);
    case 'paint-beasts':
      return GM_PROFILE_MAX_BONUS * clamp01((computeFinishing(p) - 50) / 45);
    case 'old-school': {
      const years = spanEndYears(p.spanLabel);
      const end = years[years.length - 1] ?? 2000;
      return GM_PROFILE_MAX_BONUS * clamp01((2000 - end) / 30);
    }
    default:
      return 0;
  }
}

export interface AiDraftRuleset {
  rosterSize: number;
  /** `AI_FORECAST`: for this team's k-th turn ahead (index k), the players the other teams are predicted to take before it. */
  forecast?: Set<string>[];
  /** `AI_V2`: rosters of the teams picking before this team's next turn. */
  between?: PlayerSpan[][];
  capLimit: number;
  /** Omitted (every existing caller) is byte-identical to today's behavior — see this type's own
   * docstring. Only `draft.ts`'s real 16-team AI draft assigns one per team, by `draftSlot`. */
  strategy?: AiDraftStrategy;
  /** The team's GM personality (`AiGmProfile`); omitted means none. */
  profile?: AiGmProfile;
  /** How hard that GM leans on the taste: its maximum bonus in value points. */
  profileStrength?: number;
  /** Seed of this GM's own board (`boardNoise`); omitted means the shared board. */
  boardSeed?: number;
  /** Planned drafting (`AI_PLAN`): this team's key and the draft's shared player claims
   * (normalized name -> team key), so AI plans don't chase the same players. */
  planTeam?: string;
  planClaims?: Map<string, string>;
}

/**
 * 2026-10-07, the user ("nie chodzi żeby Battier nie był draftowany, ale czasem może być wybrany już
 * w 4 rundzie a czasem w 7"): every GM read the same board, so a role player went within a round
 * of the same spot every draft. Each GM now holds his own small opinion of every player — fixed for
 * the draft, drawn from the draft's seed — worth `BOARD_NOISE_POINTS` value points (one standard
 * deviation) and `BOARD_NOISE_TEAM_POINTS` team-overall points in the lookahead. Stars sit far
 * apart and barely move; role players a few points apart reshuffle.
 */
const BOARD_NOISE_POINTS = 8;
const BOARD_NOISE_TEAM_POINTS = 0.7;
/**
 * 2026-11-04, the user (Payton 1995-97, TAL 84, taken at #32 before Chris Paul 2013-15, TAL 92 and
 * cheaper — the boards read +14.7 and -9.8): the opinion shrinks toward the stars, from
 * `BOARD_NOISE_POINTS` at TAL `BOARD_NOISE_STAR_FROM` to `BOARD_NOISE_STAR_POINTS` at
 * `BOARD_NOISE_STAR_FULL`, so it reshuffles role players and never jumps eight points of TAL.
 */
/**
 * 2026-11-04, the user ("AI zawsze te same spany graczy wybiera" — 51 of the 161 players taken 10+
 * times in 30 drafts always came as the same window, Shaq 1999-01 30 of 30): each GM also holds a
 * small opinion of each WINDOW (sd `WINDOW_NOISE_POINTS`), so among a player's windows close in
 * value a different one comes some drafts; a clearly weaker window still never wins.
 */
const WINDOW_NOISE_POINTS = 4;
function windowNoise(boardSeed: number | undefined, p: PlayerSpan): number {
  if (boardSeed === undefined) return 0;
  return boardNoise(boardSeed + 7919, { ...p, playerName: `${p.playerName}|${p.spanLabel}` } as PlayerSpan);
}
const BOARD_NOISE_STAR_FROM = 72;
const BOARD_NOISE_STAR_FULL = 86;
const BOARD_NOISE_STAR_POINTS = 3;
function boardNoisePoints(talent: number): number {
  const t = clamp01((talent - BOARD_NOISE_STAR_FROM) / (BOARD_NOISE_STAR_FULL - BOARD_NOISE_STAR_FROM));
  return BOARD_NOISE_POINTS + (BOARD_NOISE_STAR_POINTS - BOARD_NOISE_POINTS) * t;
}
const boardNoiseCache = new Map<string, number>();
function boardNoise(boardSeed: number | undefined, p: PlayerSpan): number {
  if (boardSeed === undefined) return 0;
  const key = `${boardSeed}|${p.playerName}`;
  let n = boardNoiseCache.get(key);
  if (n === undefined) {
    // Roughly normal, mean 0, sd 1 (sum of three uniforms).
    const h = hashSeed(key);
    const u = (i: number) => (mixSeed(h, i) >>> 0) / 0x100000000;
    n = (u(1) + u(2) + u(3) - 1.5) * 2;
    if (boardNoiseCache.size > 200000) boardNoiseCache.clear();
    boardNoiseCache.set(key, n);
  }
  return n;
}

/**
 * 2026-10-02, the user (Andre Roberson beside Giannis and Kirilenko, Matisse Thybulle, Dirk beside
 * Jokić: "wybiera jakieś śmieci których nikt nie zna i nic nie zapewniają rosterowi"): from the fifth pick
 * the AI ranks its best candidates by what each one really adds — the whole team's score with him
 * (rotation, offense, defense, fit) — instead of the sum of hand-tuned need bonuses alone. More
 * defense on a roster that already defends adds little; shooting next to a five without it adds a
 * lot. Registered by draft.ts (scoring.ts imports this file, so it can't be imported here).
 */
let teamScorer: ((roster: PlayerSpan[]) => number) | null = null;
/** The structured test's count of holes in a full roster other than the glue's price (draft.ts). */
let structureHoles: ((roster: PlayerSpan[]) => number) | null = null;
export function setAiStructureHoles(fn: ((roster: PlayerSpan[]) => number) | null): void {
  structureHoles = fn;
}
export function setAiTeamScorer(scorer: ((roster: PlayerSpan[]) => number) | null): void {
  teamScorer = scorer;
}
/** The classic team score (autoAssignRotation), for drafts that are not the nine-man shape. */
let classicTeamScorer: ((roster: PlayerSpan[]) => number) | null = null;
export function setAiClassicTeamScorer(scorer: ((roster: PlayerSpan[]) => number) | null): void {
  classicTeamScorer = scorer;
}
/** How many of the best-valued candidates are re-ranked by the team score. */
const TEAM_SCORE_SHORTLIST = 10;

/** From the fifth pick the AI looks ahead (see `completeRosterGreedy`). */
const LOOKAHEAD_ROSTER_SIZE = 4;
/** The cheapest a fill is assumed to cost when reserving cap for the slots after it. */
const LOOKAHEAD_MIN_FILL_FGA = 3;
/** Team-score points the starting five's biggest gap is worth: a near-tie breaker, not a driver. */
const NEAR_TIE_COMPLEMENT_POINTS = 0.3;
/** A GM's taste (`gmProfileBonus`, up to ~25 value points) in team-overall points when the lookahead
 * compares candidates, and in talent points when he fills the rest of the roster in his head. */
const LOOKAHEAD_TASTE_POINTS_PER_VALUE = 0.04;
const LOOKAHEAD_TASTE_COMPLETION_SHARE = 0.5;

/**
 * Completes a roster with the best affordable players still on the board, covering each position
 * at least twice first — the team a candidate leaves room for.
 */
export function completeRosterGreedy(roster: PlayerSpan[], byTalent: PlayerSpan[], capLeft: number, slots: number): PlayerSpan[] {
  const out = [...roster];
  const names = new Set(out.map((p) => normalizePlayerName(p.playerName)));
  let cap = capLeft;
  for (let i = 0; i < slots; i++) {
    const reserve = (slots - i - 1) * LOOKAHEAD_MIN_FILL_FGA;
    const counts = new Map<Position, number>();
    for (const p of out) counts.set(p.primaryPosition, (counts.get(p.primaryPosition) ?? 0) + 1);
    const thin = new Set(STARTER_SLOTS.filter((slot) => (counts.get(slot) ?? 0) < 2));
    const affordable = (p: PlayerSpan) => p.fga <= cap - reserve && !names.has(normalizePlayerName(p.playerName));
    const pick = byTalent.find((p) => affordable(p) && thin.has(p.primaryPosition)) ?? byTalent.find(affordable);
    if (!pick) break;
    out.push(pick);
    names.add(normalizePlayerName(pick.playerName));
    cap -= pick.fga;
  }
  return out;
}

/**
 * 2026-11-04, the user ("AI uznaje pierwsze 5 picków za starting 5 i później dobiera ławkę.
 * Kolejność w zasadzie jest dowolna"; "AI wcześniej robi drużyny żeby wyszło jak najmocniejsze"):
 * stage 1 of planned drafting. Before a pick the AI builds the whole rest of its roster — the board's
 * best affordable fill (`completeRosterGreedy`), then `passes` rounds of swapping each planned player
 * for one of `alternatives` others while the team score (`teamScorer`) rises — and takes the planned
 * player the board values most, the one least likely to last. Candidates come in the board's own
 * order (taste and noise included), so GMs still differ.
 */
const STAR_GUARD = { minTal: 96, gap: 5 };
const AI_BENCH_ROLES = 4;
// 2026-11-20 (the user: weak reserves at 10+ minutes "do 0%?"): a role is filled only by a player of
// `AI_BENCH_ROLE_MINTAL`+ TAL; none left, the planner takes the pick (0 = no floor).
const AI_LEGEND_ROUNDS = 1;
const AI_STAR_GAP = { gap: 0, tal: 88, rounds: 4 };
const AI_OLD = { points: 0, starTal: 85 };
const AI_NO_WEAK = 62;
const AI_BENCH_ROLE_MINTAL = 60;
const AI_BENCH_ROLE_D = 70;
const AI_BENCH_ROLE_GAP = Number(envVar('AI_BENCH_ROLE_GAP') ?? '8');
const AI_BENCH_RESERVE = 6;
const AI_GLUE_SLACK = 5;
const AI_NEED_FLOOR = 0;
// 2026-12-16 (`AI_DEEP`, the user's reference draft: "każda ma wyjść najlepiej jak może"): a deeper plan search — more candidates and
// swap passes; too slow for the browser, for a reference draft only.
const AI_DEEP = (envVar('AI_DEEP') ?? '0') === '1';
export const AI_PLAN = {
  // 2026-11-19 (the user: "zrób żeby wszystko dobrze było w grze"): on everywhere, not only in the
  // worker — auto-finish and the page's fallback pick drafted unplanned (a weaker AI). AI_PLAN=0 turns it off.
  on: true,
  // The structured test plans from the first pick (the user: two centres in the first two rounds,
  // Embiid left as a 19.9-FGA glue).
  fromRoster: STRUCTURED_AI ? 0 : 2,
  alternatives: AI_DEEP ? 24 : STRUCTURED_AI ? 8 : 14,
  cheapFga: 7,
  talentAlternatives: AI_DEEP ? 30 : Number(envVar('AI_PLAN_TAL') ?? '12'), // 2026-12-03: AI OVR 82.75 -> 83.12 (Gross 69 over Amen Thompson 77: the swap pool never tried him)
  /** The structured test (STRUCT=1, structuredRoster.ts) also tries the best players on few shots. */
  glueFga: 4,
  reserveGlue: STRUCTURED_AI,
  reserveGlueFga: Number(envVar('AI_GLUE_FGA') ?? '6'),
  nearTal: 3,
  nearFga: 1,
  scarceRole: -1,
  glueAlternatives: STRUCTURED_AI ? 4 : 0,
  structuralPerPair: 2,
  structuralPerSlot: AI_DEEP ? 3 : 1,
  cheapAlternatives: STRUCTURED_AI ? 4 : 6,
  passes: AI_DEEP ? 4 : 2,
  warmPasses: AI_DEEP ? 3 : 1,
  crowdCost: 1.5,
  benchCost: 1,
  benchFloor: 68,
  benchMinO: 55,
  benchOCost: Number(envVar('AI_BENCH_O') ?? '0'),
  share: ['AI_PLAN_SHARE', 'JOINT'].some((k) => (envVar(k) ?? '0') === '1'),
};
/** Each team's plan from its last turn (normalized names), by draft and team (`planPick`). */
const planMemory = new Map<string, string[]>();
/** `AI_FORECAST_PLANS` (draft.ts): a rival AI team's remembered plan — the names it means to take next. */
export function rememberedPlan(planSeed: number, team: string): string[] | undefined {
  return planMemory.get(`${planSeed}|${team}`);
}
/** 2026-11-19: a new draft starts from empty plan memory — a second draft with the same seed in one
 * process (tests, judges, a replayed daily) read the first one's finished plans and diverged by the
 * third pick; across processes the drafts were already identical. */
export function resetAiPlanMemory(planSeed?: number): void {
  if (planSeed === undefined) return planMemory.clear();
  for (const k of [...planMemory.keys()]) if (k.startsWith(`${planSeed}|`)) planMemory.delete(k);
}
/** Seeds a team's plan memory — the joint pre-draft plan (jointPlan.ts) is where it starts. */
export function seedPlanMemory(planSeed: number, team: string, names: string[]): void {
  planMemory.set(`${planSeed}|${team}`, names);
}
const PLAN_MEMORY_MAX = 4_000;
const AI_BENCH_FGA = Number(envVar('AI_BENCH_FGA') ?? '0');
const AI_BENCH_FGA_FROM = Number(envVar('AI_BENCH_FGA_FROM') ?? '12');
// 2026-12-12 (`AI_REACH`, measured and dropped 2026-12-16: the plan's later players laid on the team's later turns, each over the
// talent likely left there paying for it — AI mean Overall 86.60 -> 86.36).
const AI_PLAN_DEF = Number(envVar('AI_PLAN_DEF') ?? '0');
const AI_PICK_LOSS = (envVar('AI_PICK_LOSS') ?? '0') === '1';
const AI_V2 = (envVar('AI_V2') ?? '0') === '1';
const AI_OLD1 = (envVar('AI_OLD1') ?? '0') === '1';
const AI_REAL = Number(envVar('AI_REAL') ?? '0'); // team points per planned player the league will have taken by his turn (0 = off)
const REAL2_FREE = new Set((envVar('AI_REAL2_FREE') ?? '').split(',').filter(Boolean).map((n) => normalizePlayerName(n)));
const AI_REAL_GONE = Number(envVar('AI_REAL_GONE') ?? '16'); // board players gone per turn
const AI_DUO_SPC = Number(envVar('AI_DUO_SPC') ?? '0');
const AI_DUO_SPC_FLOOR = Number(envVar('AI_DUO_SPC_FLOOR') ?? '50');
const AI_REAL2 = (envVar('AI_REAL2') ?? '0') === '1';
const AI_REAL2_ROOTS = Number(envVar('AI_REAL2_ROOTS') ?? '0');
const AI_REAL2_ROOTS_UPTO = Number(envVar('AI_REAL2_ROOTS_UPTO') ?? '3'); // the first rounds only (speed)
const AI_REAL2_ROOT_PASSES = Number(envVar('AI_REAL2_ROOT_PASSES') ?? '2');
const AI_DOM_GUARD = (envVar('AI_DOM_GUARD') ?? '0') === '1';
const AI_CORE_BAL = Number(envVar('AI_CORE_BAL') ?? '0');
const AI_CORE_D = Number(envVar('AI_CORE_D') ?? '66');
const AI_CORE_SPC = Number(envVar('AI_CORE_SPC') ?? '50');
const AI_CORE_POS = Number(envVar('AI_CORE_POS') ?? '0');
const AI_CORE_POS_D = Number(envVar('AI_CORE_POS_D') ?? '45');
const AI_CORE_POS_SPC = Number(envVar('AI_CORE_POS_SPC') ?? '40');
const AI_CORE_POS_RIM = Number(envVar('AI_CORE_POS_RIM') ?? '80');
const AI_DOM_GUARD2 = (envVar('AI_DOM_GUARD2') ?? '0') === '1';
const AI_DOM_TAL = Number(envVar('AI_DOM_TAL') ?? '4');
const AI_DOM_FGA = Number(envVar('AI_DOM_FGA') ?? '1.5');
const AI_REAL2_FIRST = (envVar('AI_REAL2_FIRST') ?? '0') === '1';
const AI_REAL2_UPTO = Number(envVar('AI_REAL2_UPTO') ?? '99');
const AI_REAL2_POOL = Number(envVar('AI_REAL2_POOL') ?? '30');
const AI_ANCHOR = Number(envVar('AI_ANCHOR') ?? '0'); // rounds after the first that build around the anchor (0 = off)
const AI_ANCHOR_FROM = Number(envVar('AI_ANCHOR_FROM') ?? '1'); // 0 = from the first pick
const AI_ANCHOR_CAND = Number(envVar('AI_ANCHOR_CAND') ?? '12');
const AI_ANCHOR_POOL = Number(envVar('AI_ANCHOR_POOL') ?? '25');
const AI_ANCHOR_GONE = Number(envVar('AI_ANCHOR_GONE') ?? '16');
const AI_OLD1_TAL = Number(envVar('AI_OLD1_TAL') ?? '85');
const AI_PLAN_FIT = Number(envVar('AI_PLAN_FIT') ?? '0');
const AI_PLAN_FIT_OF = Number(envVar('AI_PLAN_FIT_OF') ?? '60');
const AI_SCARCE = Number(envVar('AI_SCARCE') ?? '1'); // on 2026-12-09: 4 AI drafts, mean team Overall 86.06 -> 86.17; Paul George 34/43/38/29 -> 38/42/21/31
/** 2026-12-09 (`AI_PLAN_WIN`, the user: Terry Porter 1989-91 — TAL 80, 11.9 shots — was the better fit, but the board
 * had kept only his 1991-93 window, 78 at 13.7, by its window noise): the plan also tries a candidate's other windows
 * that are no weaker and no dearer (AI mean Overall 85.63 -> 86.03 over 3 drafts, +27% draft time; trying every window
 * was ~5x slower). `planWindows` is set per pick from the scored spans; `AI_PLAN_WIN=0` turns it off. */
const AI_PLAN_WIN = (envVar('AI_PLAN_WIN') ?? '1') !== '0';
let planWindows: Map<string, PlayerSpan[]> | null = null;
function planPick(
  roster: PlayerSpan[],
  fullBoard: PlayerSpan[],
  capLeft: number,
  slots: number,
  team?: string,
  claims?: Map<string, string>,
  planSeed?: number,
  /** The roster the pick check reads (`canStillComplete`) — without a stand-in glue, which the
   * reading would otherwise count as the backup covering his spot. */
  realRoster?: PlayerSpan[],
  forecast?: Set<string>[],
): { pick: PlayerSpan; score: number; plan: PlayerSpan[] } | null {
  if (!teamScorer || slots <= 0 || fullBoard.length === 0) return null;
  // `AI_REAL2_UPTO`: the realistic plan for the first picks only (the user's hybrid: rounds one and two).
  const real2 = AI_REAL2 && roster.length < AI_REAL2_UPTO;
  const key = (p: PlayerSpan) => normalizePlayerName(p.playerName);
  // Stage 2 (`AI_PLAN.share`): players another AI team has planned for are off this team's board.
  const shared = AI_PLAN.share && team !== undefined && claims !== undefined;
  const board0 = shared ? fullBoard.filter((p) => (claims!.get(key(p)) ?? team) === team) : fullBoard;
  // `AI_PRIME` (structuredRoster.ts): no window off a player's prime for a spot the team has no starter for yet.
  const startersHeld = AI_PRIME || AI_MIN_O_ON ? new Set(roster.filter((p) => !isNoStartWindow(p)).map((p) => p.primaryPosition)) : null;
  const board = startersHeld ? board0.filter((p) => !isNoStartWindow(p) || startersHeld.has(p.primaryPosition)) : board0;
  if (board.length === 0) return null;
  // Warm start (2026-11-05, speed in the browser): this team's plan from its last turn, less the
  // players gone since, is the starting point; only the gaps are filled fresh, and one swap pass
  // (`AI_PLAN.warmPasses`) instead of `AI_PLAN.passes` tidies it.
  const memoryKey = team !== undefined ? `${planSeed ?? ''}|${team}` : undefined;
  const remembered = memoryKey ? planMemory.get(memoryKey) : undefined;
  const byName = new Map(board.map((p) => [key(p), p]));
  const kept: PlayerSpan[] = [];
  if (remembered) {
    let spend = 0;
    for (const name of remembered) {
      const p = byName.get(name);
      if (!p || kept.length >= slots) continue;
      const reserveAfter = (slots - kept.length - 1) * LOOKAHEAD_MIN_FILL_FGA;
      if (spend + p.fga > capLeft - reserveAfter) continue;
      kept.push(p);
      spend += p.fga;
    }
  }
  const warm = kept.length > 0;
  const plan = [
    ...kept,
    ...completeRosterGreedy([...roster, ...kept], board, capLeft - kept.reduce((sum, p) => sum + p.fga, 0), slots - kept.length).slice(roster.length + kept.length),
  ];
  if (plan.length === 0) return null;
  // A third player at one position (three point guards: 15% of AI teams, 24% with plans, the cheap
  // backups being guards) costs `crowdCost` team points each.
  const score = (team: PlayerSpan[]) => {
    const counts = new Map<Position, number>();
    for (const p of team) counts.set(p.primaryPosition, (counts.get(p.primaryPosition) ?? 0) + 1);
    let crowd = 0;
    for (const n of counts.values()) crowd += Math.max(0, n - 2);
    // 2026-11-19 (the user: Prigioni / Hauser / Hayes playing 27-30 minutes): the plan spent the cap
    // on the five and left the bench the scraps — a backup who covers two spots plays near 30
    // minutes. Each reserve (past the five best, glue aside) under `benchFloor` TAL costs
    // `benchCost` per point short (0 = off).
    let short = 0;
    if (AI_PLAN.benchCost > 0) {
      const reserves = [...team].sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).slice(5).filter((p) => p.fga > AI_PLAN.reserveGlueFga);
      for (const p of reserves) short += Math.max(0, AI_PLAN.benchFloor - effectiveTalent(p));
      // 2026-11-20 (the user: Mbah a Moute, Chuck Hayes — "to nie są gracze na all-time"): a reserve who
      // brings nothing on offense (O-TAL under `benchMinO`) is a specialist, not a rotation player in an
      // all-time draft, whatever his defense lifts his TAL to.
      for (const p of reserves) short += AI_PLAN.benchOCost * Math.max(0, AI_PLAN.benchMinO - computeOffensiveTalent(p));
    }
    const old = AI_OLD.points > 0 ? team.filter((p) => Math.max(...spanEndYears(p.spanLabel)) < 1974 && effectiveTalent(p) < AI_OLD.starTal).length : 0;
    // 2026-12-09 (`AI_BENCH_FGA`, measurement; the user: Rasheed's cheaper window started, Lillard 2023-25 at 17.3 caps
    // came off the bench): a reserve's shots past `AI_BENCH_FGA_FROM` are caps a 15-minute role cannot use — each costs
    // `AI_BENCH_FGA` team points.
    // The user: not when the team can afford it — only when a starter sits in a weaker window the bench's extra shots
    // would have paid for. Each starter's best window on the board that the bench's excess covers counts its TAL gap.
    let lost = 0;
    if (AI_BENCH_FGA) {
      const sorted = [...team].sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
      let excess = sorted.slice(5).reduce((sum, p) => sum + Math.max(0, p.fga - AI_BENCH_FGA_FROM), 0);
      for (const st of sorted.slice(0, 5)) {
        if (excess <= 0) break;
        const better = board.filter((o) => key(o) === key(st) && effectiveTalent(o) > effectiveTalent(st) && o.fga - st.fga <= excess).sort((a, b) => effectiveTalent(b) - effectiveTalent(a))[0];
        if (better) { lost += effectiveTalent(better) - effectiveTalent(st); excess -= Math.max(0, better.fga - st.fga); }
      }
    }
    // 2026-12-16 (`AI_DUO_SPC`, the user's two-round review: Wade + Pippen, Jordan + Draymond "słabe", Nash over Stockton next to
    // Garnett): the team's two best, neither a center, averaging under `AI_DUO_SPC_FLOOR` spacing cost `AI_DUO_SPC` per 10 points short.
    let duo = 0;
    if (AI_DUO_SPC > 0 && team.length >= 2) {
      const [a, b] = [...team].sort((x, y) => effectiveTalent(y) - effectiveTalent(x));
      if (a.primaryPosition !== 'C' && b.primaryPosition !== 'C') duo = Math.max(0, AI_DUO_SPC_FLOOR - (computeSpacing(a) + computeSpacing(b)) / 2) / 10;
    }
    // 2026-12-16 (`AI_CORE_BAL`, the user's review of the reference draft: Long Beach all offense, Chicago and Tampa with no
    // shooting, "obrona się spina?"): the four best averaging under `AI_CORE_D` D-TAL or `AI_CORE_SPC` spacing cost
    // `AI_CORE_BAL` per 5 points short.
    let core = 0, corePos = 0;
    if (AI_CORE_BAL > 0 && team.length >= 4) {
      const four = [...team].sort((x, y) => effectiveTalent(y) - effectiveTalent(x)).slice(0, 4);
      const d = four.reduce((sum, p) => sum + computeDefensiveTalent(p), 0) / 4, sp = four.reduce((sum, p) => sum + computeSpacing(p), 0) / 4;
      core = (Math.max(0, AI_CORE_D - d) + Math.max(0, AI_CORE_SPC - sp)) / 5;
    }
    // 2026-12-17 (`AI_CORE_POS`, the user: judge defense and shooting by position, not one average — Nash fell 22 picks under
    // AI_CORE_BAL): in the best five, one weak perimeter defender and one perimeter non-shooter are free (hidden), each
    // further one costs by how far short it is; bigs never need to shoot, but the five needs a rim anchor.
    if (AI_CORE_POS > 0 && team.length >= 4) {
      const five = [...team].sort((x, y) => effectiveTalent(y) - effectiveTalent(x)).slice(0, 5);
      const isBig = (p: PlayerSpan) => p.primaryPosition === 'PF' || p.primaryPosition === 'C';
      const perim = five.filter((p) => !isBig(p));
      const dShort = perim.map((p) => Math.max(0, AI_CORE_POS_D - computeDefensiveTalent(p))).sort((a, b) => b - a).slice(1);
      const sShort = perim.map((p) => Math.max(0, AI_CORE_POS_SPC - computeSpacing(p))).sort((a, b) => b - a).slice(1);
      const rim = Math.max(0, ...five.filter(isBig).map((p) => computeDefensiveTalent(p)));
      corePos = (dShort.reduce((a, b) => a + b, 0) + sShort.reduce((a, b) => a + b, 0) + Math.max(0, AI_CORE_POS_RIM - rim)) / 10;
    }
    return teamScorer!(team) - AI_CORE_POS * corePos - AI_CORE_BAL * core - AI_PLAN.crowdCost * crowd - AI_PLAN.benchCost * short - AI_OLD.points * 0.25 * old - AI_BENCH_FGA * lost - AI_DUO_SPC * duo;
  };
  // 2026-12-16 (`AI_PLAN_FIT`, measurement; the user's ideal draft, Kidd untried for 40 picks): of the board's best `AI_PLAN_FIT_OF`
  // by talent, the `AI_PLAN_FIT` that lift the current roster most (each added alone) join every swap pool.
  const fitScreen = AI_PLAN_FIT > 0 && teamScorer
    ? (() => { const base = [...board].filter((p) => p.fga <= capLeft).sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).slice(0, AI_PLAN_FIT_OF); const now = roster.length ? teamScorer!(roster) : 0; return base.map((p) => ({ p, d: teamScorer!([...roster, p]) - now })).sort((a, b) => b.d - a.d).slice(0, AI_PLAN_FIT).map((x) => x.p); })()
    : [];
  // 2026-12-16 (`AI_REAL`, the user's reference draft: Tulsa took Wade at #14 for a plan of Wade, Kawhi, Garnett, Draymond,
  // Harden… — five stars the league would never leave it): the plan's players, taken best-ranked first, each get one turn;
  // the one at the k-th turn ahead must rank past the top `AI_REAL_GONE` x k on the board, or costs `AI_REAL` points.
  const rank = AI_REAL ? new Map([...board].sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).map((p, i) => [p.id, i])) : null;
  const plain = score;
  const realScore = (team: PlayerSpan[]) => {
    const v = plain(team);
    if (!rank) return v;
    const ranks = team.slice(roster.length).map((p) => rank.get(p.id) ?? 1e9).sort((a, b) => a - b);
    let miss = 0;
    ranks.forEach((r, k) => { if (r < AI_REAL_GONE * k) miss += 1; });
    return v - AI_REAL * miss;
  };
  // 2026-12-16 (`AI_REAL2`, the user's reference draft: Tulsa took Wade at #14 for a plan of Wade, Kawhi, Garnett, Draymond,
  // Harden… — five stars the league would never leave it): the plan is a list of turns; the player planned for the k-th turn
  // ahead must rank past the best `AI_REAL_GONE` x k players on the board (by talent, one per player) — the ones the league
  // takes first. The plan is filled turn by turn, then the usual swap passes work within the same limit; the pick is turn 0.
  const nameRank = new Map<string, number>();
  if (real2) for (const p of [...board].sort((a, b) => effectiveTalent(b) - effectiveTalent(a))) if (!nameRank.has(key(p))) nameRank.set(key(p), nameRank.size);
  // `AI_REAL2_FREE=<names,...>` (diagnosis only): these never count as gone.
  const slotOk = (p: PlayerSpan, i: number) => !real2 || REAL2_FREE.has(key(p)) || (forecast ? i === 0 || !(forecast[Math.min(i, forecast.length - 1)]?.has(key(p)) ?? false) : (nameRank.get(key(p)) ?? 1e9) >= AI_REAL_GONE * i);
  const realFill = (first?: PlayerSpan): PlayerSpan[] => {
    const out: PlayerSpan[] = first ? [first] : [];
    let room = capLeft - (first?.fga ?? 0);
    const used = new Set([...roster, ...out].map(key));
    for (let i = out.length; i < slots; i++) {
      const reserve = (slots - i - 1) * LOOKAHEAD_MIN_FILL_FGA;
      const pool = [...board].filter((p) => !used.has(key(p)) && slotOk(p, i) && p.fga <= room - reserve).sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).slice(0, AI_REAL2_POOL);
      let pick: PlayerSpan | null = null, top = -Infinity;
      for (const p of pool) { const v = score([...roster, ...out, p]); if (v > top) { top = v; pick = p; } }
      if (!pick) break;
      out.push(pick); used.add(key(pick)); room -= pick.fga;
    }
    return out;
  };
  if (real2) {
    plan.splice(0, plan.length, ...realFill());
    if (plan.length === 0) return null;
  }
  const swapPasses = (plan: PlayerSpan[], from: number, passes: number): number => {
  let best = realScore([...roster, ...plan]);
  for (let pass = 0; pass < passes; pass++) {
    let improved = false;
    for (let i = from; i < plan.length; i++) {
      const others = plan.filter((_, j) => j !== i);
      const taken = new Set([...roster, ...others].map(key));
      const reserve = (slots - plan.length) * LOOKAHEAD_MIN_FILL_FGA;
      const room = capLeft - others.reduce((sum, p) => sum + p.fga, 0) - reserve;
      const open = board.filter((p) => !taken.has(key(p)) && p.fga <= room && p.id !== plan[i].id && slotOk(p, i));
      // The board's best, plus its best cheap ones: a 10-14-minute backup costs 5-6 shots (the user).
      const glue = AI_PLAN.glueAlternatives > 0 ? [...open].filter((p) => p.fga <= AI_PLAN.glueFga).sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).slice(0, AI_PLAN.glueAlternatives) : [];
      // The structured test also tries the best few for every backup pair and every starting slot,
      // so a PF/C or a PG/SG the board ranks low still comes up.
      const structural = structureHoles
        ? [
            ...BACKUP_PAIRS.flatMap((pair) => open.filter((p) => pairsFor(p).some((x) => x[0] === pair[0] && x[1] === pair[1])).slice(0, AI_PLAN.structuralPerPair)),
            ...STARTER_SLOTS.flatMap((slot) => open.filter((p) => p.primaryPosition === slot).slice(0, AI_PLAN.structuralPerSlot)),
          ]
        : [];
      // 2026-11-19 (bench): the board's order buries a backup the need terms mark down (DeAndre Jordan
      // 6930th), so the plan never tries him though the team score rates him well; the best talents
      // that fit the room come up too (`AI_PLAN_TAL`, 0 = as before).
      const byTal = AI_PLAN.talentAlternatives > 0 ? [...open].sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).slice(0, AI_PLAN.talentAlternatives) : [];
      // 2026-12-16 (`AI_PLAN_DEF`, measurement; the user's ideal draft: Kidd 2001-03, TAL 87 / D-TAL 94, left from #46 to #89 — he
      // was never among the candidates tried): the best defenders of TAL 75+ that fit the room join the swap pool.
      const byDef = AI_PLAN_DEF > 0 ? open.filter((p) => effectiveTalent(p) >= 75).sort((a, b) => computeDefensiveTalent(b) - computeDefensiveTalent(a)).slice(0, AI_PLAN_DEF) : [];
      const pool = [...new Set([...fitScreen.filter((p) => !taken.has(key(p)) && p.fga <= room), ...byDef, ...byTal, ...open.slice(0, AI_PLAN.alternatives), ...open.filter((p) => p.fga <= AI_PLAN.cheapFga).slice(0, AI_PLAN.cheapAlternatives), ...glue, ...structural])];
      // A candidate's window that is no dearer and no weaker (one of the two strictly) joins the pool.
      if (planWindows) for (const c of [...pool, plan[i]]) for (const alt of planWindows.get(key(c)) ?? []) {
        const tc = effectiveTalent(c), ta = effectiveTalent(alt);
        if (alt.id !== c.id && alt.id !== plan[i].id && alt.fga <= room && alt.fga <= c.fga && ta >= tc && (alt.fga < c.fga || ta > tc) && !pool.includes(alt) && (key(alt) === key(plan[i]) || !taken.has(key(alt)))) pool.push(alt);
      }
      for (const candidate of (real2 ? pool.filter((c) => slotOk(c, i)) : pool)) {
        const value = realScore([...roster, ...others, candidate]);
        if (value > best + 1e-6) {
          best = value;
          plan[i] = candidate;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return best;
  };
  let best = swapPasses(plan, 0, warm && !real2 ? AI_PLAN.warmPasses : AI_PLAN.passes);
  // 2026-12-16 (`AI_REAL2_ROOTS`, the user's reference draft: Tulsa with Kawhi took Eddie Jones at #19 over David Robinson — its
  // plan already held two centers, and one swap at a time could not rebuild it around Robinson): each of the board's best
  // `AI_REAL2_ROOTS` for this pick gets a plan of its own, built and swapped around him; the best plan's first turn is the pick.
  if (real2 && AI_REAL2_ROOTS > 0 && roster.length < AI_REAL2_ROOTS_UPTO) {
    const roots = [...board].filter((p) => p.fga <= capLeft - (slots - 1) * LOOKAHEAD_MIN_FILL_FGA && p.id !== plan[0]?.id).sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
    const seenRoot = new Set<string>([key(plan[0])]);
    for (const c of roots) {
      if (seenRoot.size > AI_REAL2_ROOTS) break;
      if (seenRoot.has(key(c))) continue;
      seenRoot.add(key(c));
      const alt = realFill(c);
      const v = swapPasses(alt, 1, AI_REAL2_ROOT_PASSES);
      if (v > best + 1e-6) { best = v; plan.splice(0, plan.length, ...alt); }
    }
  }
  // The planned player most likely to be gone by the next turn: the best one. Ordering by the board's
  // own value (need bonuses in) took Wesley Person (70) in round four ahead of Rudy Gobert (83).
  const byTalent = [...plan].sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
  // The structured test: the best planned player whose pick still lets the roster reach the full
  // shape (`canStillComplete`); the best one only if none does.
  const checked = realRoster ?? roster;
  const size = roster.length + slots;
  // 2026-12-09 (`AI_SCARCE`, the user: Paul George at #48 while the league ran short of good small forwards): the plan's
  // players are taken in order of talent plus `AI_SCARCE` x how far the best player left at the same position falls
  // below him — the one whose position empties out first goes first.
  const planned0 = new Set(plan.map((p) => p.id));
  const dropOff = (p: PlayerSpan) => {
    if (!AI_SCARCE) return 0;
    const next = board.filter((o) => !planned0.has(o.id) && o.primaryPosition === p.primaryPosition && o.fga <= capLeft).reduce((m, o) => Math.max(m, effectiveTalent(o)), 0);
    return Math.max(0, effectiveTalent(p) - next);
  };
  const ordered = AI_SCARCE ? [...byTalent].sort((a, b) => effectiveTalent(b) + AI_SCARCE * dropOff(b) - (effectiveTalent(a) + AI_SCARCE * dropOff(a))) : byTalent;
  // 2026-12-16 (`AI_PICK_LOSS`, measurement; the user's reference draft: Tulsa planned Wade, Nash, Stockton, Wembanyama, Ben Wallace…
  // and took Nash first — the cover never came): the plan's players go in order of what the plan loses without each, each one
  // replaced by the best player off the plan that fits the room — the hardest to replace first.
  let byLoss = ordered;
  if (AI_PICK_LOSS && plan.length > 1) {
    const inPlan = new Set(plan.map((p) => key(p)));
    const spare = [...board].filter((p) => !inPlan.has(key(p))).sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
    const spend = plan.reduce((sum, p) => sum + p.fga, 0);
    const loss = new Map(plan.map((m) => {
      const room = capLeft - (spend - m.fga);
      const sub = spare.find((p) => p.fga <= room);
      const rest = plan.filter((p) => p !== m);
      return [m.id, best - score([...roster, ...rest, ...(sub ? [sub] : [])])];
    }));
    byLoss = [...ordered].sort((a, b) => (loss.get(b.id) ?? 0) - (loss.get(a.id) ?? 0));
  }
  // 2026-12-16 (`AI_ANCHOR`, the user: "AI powinno budować wokół gracza wybranego w 1st round"): in the rounds right after the
  // first, each of the board's best candidates is scored with the rest of the roster filled only from players likely still
  // there at later turns (the top `AI_ANCHOR_GONE` x turns-ahead by talent are gone) — a cover that will not last to round
  // five does not count, and a star still wins when his value outweighs the poorer fit.
  if (AI_ANCHOR && roster.length >= AI_ANCHOR_FROM && roster.length <= AI_ANCHOR) {
    const byTal = [...board].sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
    const fill = (team: PlayerSpan[], room: number, left: number) => {
      const out = [...team];
      const used = new Set(out.map(key));
      for (let j = 1; j <= left; j++) {
        const reserve = (left - j) * LOOKAHEAD_MIN_FILL_FGA;
        const pool = byTal.slice(AI_ANCHOR_GONE * j).filter((p) => !used.has(key(p)) && p.fga <= room - reserve).slice(0, AI_ANCHOR_POOL);
        let bestP: PlayerSpan | null = null, bestV = -Infinity;
        for (const p of pool) { const v = score([...out, p]); if (v > bestV) { bestV = v; bestP = p; } }
        if (!bestP) break;
        out.push(bestP); used.add(key(bestP)); room -= bestP.fga;
      }
      return out;
    };
    let top: PlayerSpan | null = null, topV = -Infinity;
    for (const c of byTal.filter((p) => p.fga <= capLeft - (slots - 1) * LOOKAHEAD_MIN_FILL_FGA).slice(0, AI_ANCHOR_CAND)) {
      if (structureHoles && !(canStillComplete([...checked, c], size) && keepsRoles(checked, c))) continue;
      const v = score(fill([...roster, c], capLeft - c.fga, slots - 1));
      if (v > topV) { topV = v; top = c; }
    }
    if (top) byLoss = [top, ...byLoss.filter((p) => p !== top)];
  }
  // 2026-12-16 (`AI_REAL2_FIRST`, the user's reference draft: Tulsa at #46 planned Adebayo now and Embiid at its next turn —
  // the same two players either way round, and Embiid was gone by #51): of the plan's players, the best one whose turn the
  // first turn's player can take instead (still on the board by then) goes now.
  if (real2 && AI_REAL2_FIRST) {
    for (const m of [...plan].sort((a, b) => effectiveTalent(b) - effectiveTalent(a))) {
      if (m === plan[0]) break;
      const j = plan.indexOf(m);
      if (slotOk(plan[0], j)) { plan[j] = plan[0]; plan[0] = m; break; }
    }
  }
  if (real2) byLoss = [plan[0], ...byLoss.filter((p) => p !== plan[0])];
  let pick = (structureHoles ? byLoss.find((p) => canStillComplete([...checked, p], size) && keepsRoles(checked, p)) : undefined) ?? byLoss[0] ?? null;
  // The structured test: a planned backup whose pair has few others left on the board goes first —
  // Honolulu planned a PG/SG, took its stars first and found none left (`AI_PLAN.scarceRole`).
  if (structureHoles) {
    const planned = new Set(plan.map((p) => p.id));
    const others = board.filter((p) => !planned.has(p.id) && p.fga <= capLeft);
    let scarcest: { p: PlayerSpan; left: number } | null = null;
    for (const p of plan) {
      const pairs = pairsFor(p);
      if (pairs.length === 0) continue;
      const left = Math.min(...pairs.map((pair) => others.filter((o) => pairsFor(o).some((x) => x[0] === pair[0] && x[1] === pair[1])).length));
      if (left <= AI_PLAN.scarceRole && (!scarcest || left < scarcest.left)) scarcest = { p, left };
    }
    if (scarcest) pick = scarcest.p;
  }
  // 2026-12-16 (`AI_DOM_GUARD`, the user: DeAndre Jordan 73 at #62 with Ben Wallace 84 and Rudy Gobert 81 on the board — "skrajna
  // głupota"): a player at the same position, `AI_DOM_TAL`+ TAL better, no worse on defense or spacing and at most
  // `AI_DOM_FGA` shots dearer (room left for the rest) is taken instead.
  if (AI_DOM_GUARD && pick) {
    const p0 = pick;
    const room = capLeft - (slots - 1) * LOOKAHEAD_MIN_FILL_FGA;
    const better = board
      .filter((q) => q.primaryPosition === p0.primaryPosition && key(q) !== key(p0) && effectiveTalent(q) >= effectiveTalent(p0) + AI_DOM_TAL && q.fga <= p0.fga + AI_DOM_FGA && q.fga <= room
        && computeDefensiveTalent(q) >= computeDefensiveTalent(p0) - 3 && computeSpacing(q) >= computeSpacing(p0) - 5
        && (!structureHoles || (canStillComplete([...checked, q], size) && keepsRoles(checked, q))))
      .sort((a, b) => effectiveTalent(b) - effectiveTalent(a))[0];
    if (envVar('AI_DOM_DBG')) console.log(`[dom] ${p0.playerName} ${p0.spanLabel} -> ${better ? better.playerName + ' ' + better.spanLabel : '-'} room ${room.toFixed(1)}`);
    if (better) pick = better;
  }
  if (memoryKey) {
    if (planMemory.size >= PLAN_MEMORY_MAX) planMemory.clear();
    planMemory.set(memoryKey, plan.filter((p) => p !== pick).map(key));
  }
  if (shared) {
    for (const [name, owner] of claims!) if (owner === team) claims!.delete(name);
    for (const p of plan) if (p !== pick) claims!.set(key(p), team!);
  }
  // 2026-12-16 (`AI_TRACE_PLAN=<team id>`, diagnosis only): print this team's plan at each turn.
  if (team !== undefined && envVar('AI_TRACE_PLAN') === team) {
    const alts = [...board].filter((p) => p.fga <= capLeft).sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).slice(0, 15);
    console.log(`[alts ${team}] ` + alts.map((p) => `${p.playerName} ${p.primaryPosition} T${Math.round(effectiveTalent(p))} now ${teamScorer!([...roster, p]).toFixed(1)}`).join(' | '));
  }
  if (team !== undefined && envVar('AI_TRACE_PLAN') === team) console.log(`[plan ${team}] roster ${roster.map((p) => p.playerName).join(', ')} | pick ${pick?.playerName} | plan ${plan.map((p) => `${p.playerName} ${p.spanLabel} T${Math.round(effectiveTalent(p))}`).join(', ')} | score ${best.toFixed(2)}`);
  return pick ? { pick, score: best, plan } : null;
}

interface FiveGaps {
  spacing: number;
  defense: number;
  size: number;
}
/** How badly the current starting five lacks shooting, defense and size, each 0..1. */
function startingFiveGaps(roster: PlayerSpan[]): FiveGaps {
  if (roster.length === 0) return { spacing: 0, defense: 0, size: 0 };
  const rotation = autoAssignRotation(roster);
  const starters = STARTER_SLOTS.map((slot) => rotation.slots[slot][0]?.playerId)
    .map((id) => roster.find((p) => p.id === id))
    .filter((p): p is PlayerSpan => !!p);
  if (starters.length === 0) return { spacing: 0, defense: 0, size: 0 };
  const mean = (f: (p: PlayerSpan) => number) => starters.reduce((sum, p) => sum + f(p), 0) / starters.length;
  const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
  const bigs = starters.filter((p) => p.primaryPosition === 'PF' || p.primaryPosition === 'C').length;
  return {
    spacing: clamp01((60 - mean((p) => computeSpacing(p))) / 25),
    defense: clamp01((70 - mean((p) => computeDefensiveTalent(p))) / 20),
    size: bigs >= 2 ? 0 : 1,
  };
}
/**
 * 2026-11-04, the user's review of draft 3009740454 — three things the team score alone let through
 * in the lookahead, each in team-overall points:
 *  - `benchCost` (Bill Walton 1976-78, 14.7 caps for 15 minutes behind Howard; Bill Russell 12.3
 *    caps for 14): a player pays for the caps he takes beyond what his minutes are worth — the cap
 *    spread over 240 minutes, with `capSlack` room — so a cheap backup (Mutombo 1998-00, 6.9 caps
 *    for 13 minutes) costs nothing and a dear one on the bench does.
 *  - `starGap` (Jokić without a defensive four): a star in the five who defends poorly leaves a
 *    job — a defensive big beside a big star, a perimeter stopper beside a guard star — and a
 *    candidate who does it gains.
 *  - `ballFit` (Penny next to Kobe; Erving next to LeBron): beside a high-usage star a second
 *    high-usage scorer at a guard or wing costs, a pass-first guard gains — "a classic point guard".
 */
const AI_ROLE_RULES = {
  on: true,
  capSlack: 1.3,
  benchCostPerCap: 0.12,
  starTal: 85,
  starWeakD: 62,
  starGapPoints: 0.6,
  ballStarUsage: 0.3,
  ballSecondUsage: 0.25,
  ballCostPoints: 0.8,
  passFirstPoints: 0.4,
  /** 2026-11-04, the user (Tucson: Alvin Robertson, spacing 12, beside Nash, McHale and Duncan):
   * two starting bigs who don't shoot need a perimeter that does. */
  nonShootingBig: 36,
  perimeterSpacingPoints: 1.2,
};
function lookaheadRoleTerms(roster: PlayerSpan[], completed: PlayerSpan[], p: PlayerSpan, capLimit: number) {
  const rotation = autoAssignRotation(completed);
  const minutes = totalMinutesForPlayer(rotation, p.id);
  const fairCaps = minutes * (capLimit / (STARTER_SLOTS.length * GAME_MINUTES)) * AI_ROLE_RULES.capSlack;
  const benchCost = Math.max(0, p.fga - fairCaps) * AI_ROLE_RULES.benchCostPerCap;
  const starterIds = new Set(STARTER_SLOTS.map((slot) => rotation.slots[slot][0]?.playerId));
  const five = completed.filter((x) => starterIds.has(x.id) && x.id !== p.id && roster.some((r) => r.id === x.id));
  const isBig = (x: PlayerSpan) => x.primaryPosition === 'PF' || x.primaryPosition === 'C';
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  let starGap = 0;
  for (const star of five) {
    if (effectiveTalent(star) < AI_ROLE_RULES.starTal || computeDefensiveTalent(star) >= AI_ROLE_RULES.starWeakD) continue;
    if (isBig(star) !== isBig(p)) continue;
    const covered = five.some((x) => x.id !== star.id && isBig(x) === isBig(star) && computeDefensiveTalent(x) >= 80);
    if (covered) continue;
    starGap = Math.max(starGap, AI_ROLE_RULES.starGapPoints * clamp01((computeDefensiveTalent(p) - 70) / 20));
  }
  let ballFit = 0;
  // Usage exists from 1977-78; before it (Oscar, Wilt, West) the share is read from shots on today's
  // pace, the same scale (2026-11-04, the user: Oscar 1961-63 beside LeBron).
  const usage = usageOf;
  const starUsage = Math.max(0, ...five.filter((x) => effectiveTalent(x) >= AI_ROLE_RULES.starTal).map((x) => usage(x) ?? 0));
  if (starUsage >= AI_ROLE_RULES.ballStarUsage && !isBig(p) && starterIds.has(p.id)) {
    const u = usage(p);
    if (u !== null && u > AI_ROLE_RULES.ballSecondUsage) ballFit -= AI_ROLE_RULES.ballCostPoints * clamp01((u - AI_ROLE_RULES.ballSecondUsage) / 0.06);
    if (p.primaryPosition === 'PG' && u !== null && u <= AI_ROLE_RULES.ballSecondUsage - 0.03) {
      ballFit += AI_ROLE_RULES.passFirstPoints * clamp01(((playmakingScoreForPlayer(p) ?? 0) - 80) / 15);
    }
  }
  let perimeterSpacing = 0;
  const nonShootingBigs = five.filter((x) => isBig(x) && teamSpacingValue(x) < AI_ROLE_RULES.nonShootingBig).length;
  if (nonShootingBigs >= 2 && !isBig(p) && starterIds.has(p.id)) {
    perimeterSpacing = AI_ROLE_RULES.perimeterSpacingPoints * Math.max(-0.5, Math.min(1, (teamSpacingValue(p) - 40) / 40));
  }
  return { benchCost, starGap, ballFit: ballFit + perimeterSpacing };
}

/** How well a candidate fills the five's biggest gap, 0..1. */
function complementScore(gaps: FiveGaps, p: PlayerSpan): number {
  const isBig = p.primaryPosition === 'PF' || p.primaryPosition === 'C';
  return Math.max(
    gaps.spacing * (computeSpacing(p) / 100),
    gaps.defense * (computeDefensiveTalent(p) / 100),
    gaps.size * (isBig ? 1 : 0),
  );
}

const BENCH_OFFENSE = { floor: 50, share: 0.3, specialistD: 90 };
function benchOffenseAdjustment(p: PlayerSpan, roster: PlayerSpan[], talentTerm: number): number {
  if (!BENCH_OFFENSE.share) return 0;
  const o = computeOffensiveTalent(p);
  if (o >= BENCH_OFFENSE.floor) return 0;
  // One defensive specialist off the bench is fine: let him through while the roster holds fewer than
  // two such players (a starter like Ben Wallace counts as the first).
  if (computeDefensiveTalent(p) >= BENCH_OFFENSE.specialistD) {
    const specialists = roster.filter((q) => computeOffensiveTalent(q) < BENCH_OFFENSE.floor && computeDefensiveTalent(q) >= BENCH_OFFENSE.specialistD).length;
    if (specialists < 2) return 0;
  }
  return -BENCH_OFFENSE.share * ((BENCH_OFFENSE.floor - o) / BENCH_OFFENSE.floor) * talentTerm;
}
/** See `veteranEarly` in the candidate value. */
const VETERAN_AI = { earlyRounds: 5, share: 0.15 };

const AI_MIN_TAL_ALL = Number(envVar('AI_MIN_TAL_ALL') ?? '55'); // TAL<50 at 10+ min 16 -> 0, zero-minute 22 -> 2, AI OVR +0.34 (10 drafts)
const AI_TRACE = envVar('AI_TRACE') ?? '';
const AI_TRACE_DBG = envVar('AI_TRACE_DBG') ?? '';
const AI_EXCLUDE_ON = (envVar('AI_EXCLUDE') ?? '1') === '1'; // AI OVR 83.13 -> 82.96, the struck names 42 -> 0 in 10 drafts
const AI_EXCLUDED_NAMES: ReadonlySet<string> = new Set(
  ['Bob Gross', 'Bobby Jones', 'Cedric Maxwell', 'Tree Rollins', 'Micheal Williams', 'Oliver Miller'].map(normalizePlayerName),
);
export function pickForAi(
  roster: PlayerSpan[],
  currentFgas: number[],
  available: PlayerSpan[],
  teamCount: number = TEAM_COUNT,
  pickNumber?: number,
  rng: () => number = Math.random,
  ruleset?: AiDraftRuleset,
): PlayerSpan {
  // 2026-12-03 (the user: "ławka ma być średnia, ale grywalna i z graczami których znamy"): players the user struck
  // from the AI's board as unknown to anyone playing today. The human can still take them.
  // 2026-12-03 (`AI_MIN_TAL_ALL`, measurement; the user: Caldwell Jones 34 at 20 minutes): the cheap big taken as salary glue
  // now plays (rank minutes); no one under `AI_MIN_TAL_ALL` TAL while a cap-legal player above it is left.
  if (AI_MIN_TAL_ALL > 0) {
    const cl = ruleset?.capLimit ?? CAP_LIMIT;
    const kept = available.filter((p) => effectiveTalent(p) >= AI_MIN_TAL_ALL);
    if (kept.some((p) => isPickCapLegal(currentFgas, p.fga, cl))) available = kept;
  }
  if (AI_EXCLUDE_ON) {
    const kept = available.filter((p) => !AI_EXCLUDED_NAMES.has(normalizePlayerName(p.playerName)));
    if (kept.length > 0) available = kept;
  }
  // 2026-11-05, the audit: the structured roster (structuredRoster.ts) is a nine-man shape. A
  // draft of another size (Mini Draft's five) picks as before, with the classic team score.
  if ((ruleset?.rosterSize ?? ROSTER_SIZE) !== ROSTER_SIZE && (structureHoles || classicTeamScorer)) {
    const holes = structureHoles;
    const scorer = teamScorer;
    structureHoles = null;
    if (classicTeamScorer) teamScorer = classicTeamScorer;
    try {
      return pickForAiSized(roster, currentFgas, available, teamCount, pickNumber, rng, ruleset);
    } finally {
      structureHoles = holes;
      teamScorer = scorer;
    }
  }
  return pickForAiSized(roster, currentFgas, available, teamCount, pickNumber, rng, ruleset);
}
function pickForAiSized(
  roster: PlayerSpan[],
  currentFgas: number[],
  available: PlayerSpan[],
  teamCount: number = TEAM_COUNT,
  pickNumber?: number,
  rng: () => number = Math.random,
  ruleset?: AiDraftRuleset,
): PlayerSpan {
  const rosterSize = ruleset?.rosterSize ?? ROSTER_SIZE;
  const capLimit = ruleset?.capLimit ?? CAP_LIMIT;
  // 2026-12-16 (`AI_OLD1`, the user: "maksymalnie jeden zawodnik przed 1976 w drużynie, ale w miarę realnie a nie jakiegoś
  // pastucha"): a window ending before 1976 only at `AI_OLD1_TAL`+ TAL, and only when the roster has none yet.
  if (AI_OLD1) {
    const old = (p: PlayerSpan) => Math.max(...spanEndYears(p.spanLabel)) < 1976;
    const hasOld = roster.some(old);
    const kept = available.filter((p) => !old(p) || (!hasOld && effectiveTalent(p) >= AI_OLD1_TAL));
    if (kept.length) available = kept;
  }
  // `isPickCapLegal` (positions.ts) hardcodes the real 9-man CAP_LIMIT — this local mirrors its
  // exact `totalFga([...currentFgas, fga]) <= limit` check against the resolved `capLimit`
  // instead, so every legality check inside this function honors a ruleset override too. Byte-
  // identical to `isPickCapLegal` when `ruleset` is omitted (capLimit === CAP_LIMIT). Named
  // `isCapLegal` (not `capLegal`) to avoid colliding with an existing local `capLegal` array
  // further down this same function.
  const isCapLegal = (fga: number) => totalFga([...currentFgas, fga]) <= capLimit && topFiveFgaLegal(currentFgas, fga, capLimit);
  // The five-dearest limit (`TOP5_CAP`): a player who would break it is off the board for this pick.
  {
    const fits = available.filter((p) => topFiveFgaLegal(currentFgas, p.fga, capLimit));
    if (fits.length > 0) available = fits;
  }
  // 2026-11-20 (the user: weak reserves "do 0%?"): nobody under `AI_NO_WEAK` TAL who would play —
  // only glue (≤ 2.5 shots) may be that weak. If that empties the board, the full board stays (0 = off).
  if (AI_NO_WEAK > 0) {
    const kept = available.filter((p) => p.fga <= 2.5 || effectiveTalent(p) >= AI_NO_WEAK);
    // The floor must not leave a hole the glue then has to start in (Kurt Rambis 39 minutes): when no
    // player it keeps can still complete the shape, the full board stays.
    const shapeOk = (list: PlayerSpan[]) => !structureHoles || list.some((p) => canStillComplete([...roster, p], rosterSize, capLimit - currentFgas.reduce((a, b) => a + b, 0) - p.fga));
    if (kept.length > 0 && shapeOk(kept)) available = kept;
  }
  if (AI_V2 && teamScorer) {
    const spent0 = currentFgas.reduce((a, b) => a + b, 0);
    const legal = (p: PlayerSpan) => isCapLegal(p.fga) && (!structureHoles || canStillComplete([...roster, p], rosterSize, capLimit - spent0 - p.fga));
    const v2 = pickV2(roster, available, legal, teamScorer, ruleset?.between, ruleset?.boardSeed ?? 0);
    if (v2) return v2;
  }
  const slotsLeft = rosterSize - roster.length;
  const needs = assessNeeds(roster);
  const spent = currentFgas.reduce((s, f) => s + f, 0);
  const capRemaining = capLimit - spent;
  const budgetPerSlot = capRemaining / slotsLeft;
  // Two independent signals, whichever is more urgent wins: a team that's overspent gets
  // pressure from tight actual cap room, and every team gets rising pressure in the last few
  // picks regardless of room left, since the endgame squeeze is structural, not just a
  // function of this one team's own spending so far.
  const comfortableBudgetPerSlot = capLimit / rosterSize;
  const budgetPressure = Math.max(0, Math.min(1, 1 - budgetPerSlot / comfortableBudgetPerSlot));
  const slotsLeftPressure = Math.max(0, Math.min(1, (COMFORT_SLOTS_LEFT - slotsLeft) / COMFORT_SLOTS_LEFT));
  const pressure = Math.max(budgetPressure, slotsLeftPressure);
  // See `AiDraftRuleset`'s own docstring for the full rationale. `undefined`/`'starting-five-
  // first'` is byte-identical to the pre-existing single curve; the other two strategies swap in a
  // different (for 'value-hunter', inverted) BASE/MAX pair for this same formula shape.
  const strategyFgaCurve: Record<AiDraftStrategy, { base: number; max: number }> = {
    'starting-five-first': { base: BASE_FGA_PENALTY, max: MAX_FGA_PENALTY },
    'stack-stars': { base: 0.2, max: 1.5 },
    'value-hunter': { base: 1.1, max: 0.5 },
  };
  const { base: strategyBaseFgaPenalty, max: strategyMaxFgaPenalty } =
    strategyFgaCurve[ruleset?.strategy ?? 'starting-five-first'];
  const fgaPenalty = strategyBaseFgaPenalty + pressure * (strategyMaxFgaPenalty - strategyBaseFgaPenalty);
  const needRampProgress = Math.min(1, roster.length / NEED_RAMP_ROSTER_SIZE);
  // 2026-10-01, user-approved after tracing every AI five that started a sub-50-TAL player (100
  // drafts: 6 of 7 were 'stack-stars' teams, which skip the picks-4-5 starter lock by design,
  // run by big-loving GMs). From the fifth pick on, a candidate who would fill a hole in the five
  // (an empty slot, or one whose starter misses the user's starter standard) with a player who
  // meets that standard gets a real need pull, and while any hole is open a GM's personal taste
  // counts at half weight for players who fill none — Ben Wallace (+24 defense-first taste) as a
  // second centre no longer outbids Bobby Jones for an empty PF.
  const holesOpen = roster.length >= NEED_RAMP_ROSTER_SIZE && needs.holeSlots.length > 0;
  const fillsHole = (p: PlayerSpan) =>
    holesOpen &&
    meetsStarterStandard(p) &&
    // 2026-11-04: a hole is filled by a player who really plays the slot, not one more stretch (Royce
    // O'Neale "filling" the four he was already covering off position).
    needs.holeSlots.some((slot) => slot === p.primaryPosition || (realSecondaryPositions(p).includes(slot) && positionCompetenceScore(p, slot) >= NATURAL_SLOT_SCORE));

  // A DNP-tier span (maxSustainableMinutes <= 0 — the player physically couldn't stay on the
  // floor across that real stretch, e.g. Joel Embiid's 2023-25 games-missed span) isn't a real
  // draft option regardless of whether `value` below applies any durability scaling — the span
  // still occupied the "this player's name is available" slot, so a genuinely great alternate
  // span of the same person
  // (Embiid's 2020-22/2021-23, both TAL95 and fully playable) never got evaluated on its own
  // merits — the elite talent just sat undrafted the whole game instead of the AI reaching for
  // the healthier season. Excluding DNP spans from the normal candidate pool lets a real
  // alternate span win on its own value instead.
  const isDraftableDurability = (p: PlayerSpan) => maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER) > 0;

  // Built once and reused for every candidate below — rebuilding a filtered pool + sorted
  // lookup per candidate (as before) is O(n log n) per candidate, i.e. O(n^2 log n) for the
  // whole scan, which chokes once the pool is thousands of players instead of dozens.
  const lookup = buildCheapestLookup(available);
  const candidates = available.filter((p) => {
    if (!isDraftableDurability(p)) return false;
    if (!isCapLegal(p.fga)) return false;
    const slotsLeftAfterPick = slotsLeft - 1;
    if (slotsLeftAfterPick > 0) {
      const capRemainingAfterPick = capLimit - (spent + p.fga);
      if (!canFillFromLookup(lookup, slotsLeftAfterPick, capRemainingAfterPick, normalizePlayerName(p.playerName), teamCount)) return false;
    }
    return true;
  });

  // Preserve enough cap for a *playable* remainder, not merely the cheapest mathematically
  // possible remainder. 2026-09-17: loosened from a hard wall at the FULL reserve to one at half
  // of it (`RESERVE_HARD_FLOOR_FRACTION`) — the old, tighter wall could exclude a genuinely great
  // candidate before the value formula ever got to compare it (see `reserveBreachPenalty`'s own
  // docstring). Any remaining breach up to this looser wall is a soft, value-scaled penalty in
  // the main scoring loop below, not a filter. Falls back to `candidates` whenever the board/cap
  // leaves no reserve-preserving choice at all, same as before.
  const reserveAwareCandidates = candidates.filter((p) => {
    const slotsLeftAfterPick = slotsLeft - 1;
    const capRemainingAfterPick = capLimit - (spent + p.fga);
    return capRemainingAfterPick + 1e-9 >= plannedPlayableReserveFga(slotsLeftAfterPick) * RESERVE_HARD_FLOOR_FRACTION;
  });
  const planningCandidates = reserveAwareCandidates.length > 0 ? reserveAwareCandidates : candidates;

  // 2026-08-15, user's explicit ask ("gracze jak KG jeśli spadają poniżej X picku... AI traktuje
  // go jako steal i wybiera z automatu"): `greatestPeakTierBonus` below is a real, but SOFT nudge
  // — it wins the weighted top-5 lottery most of the time (Kevin Garnett 2002-04 measured at
  // picks 9-15 across 15 fresh drafts) but is still a lottery, so a genuine legend can occasionally
  // slide much further on pure bad luck. This is the hard safety net for that tail: once a listed
  // legend (`GREATEST_PEAK_TIER_BY_NAME`, the same lookup `greatestPeakTierBonus` already uses —
  // matched by name + real peak-or-better talent, same rule, not a new one) is STILL on the board
  // past `STEAL_PICK_THRESHOLD`, take him immediately, bypassing the rest of this function's
  // scoring entirely — an obvious value mismatch a real GM would never pass on twice. Still
  // respects every hard constraint `candidates` above already filtered for (cap-legal, fillable,
  // durability-playable) — this can never force an illegal or unplayable pick, only skip the
  // SOFT scoring/lottery step for an unambiguous case.
  //
  // 2026-08-15 follow-up, user's explicit ask: on the rare turn where MORE than one qualifying
  // legend has fallen this far at once, don't just grab the highest raw talent blindly — prefer
  // whichever one actually fills a real gap (`needs.emptySlots`/`thinSlots`, the same signal
  // every other pick in this function already reads) over one that would only duplicate a
  // position the roster already has real depth at. This is a tie-break among steals, not a
  // filter: with only one qualifying legend on the board (the overwhelmingly common case), he's
  // still taken regardless of fit — the whole point of a "steal" is that a real GM takes him
  // anyway, same philosophy as `ELITE_TALENT_REDUNDANCY_EXEMPTION` elsewhere in this file.
  // The structured test skips the steal: a legend taken regardless of fit was the second star centre
  // (Embiid at 23 beside Kareem) that sits on the bench. Its own pick checks see legends there anyway.
  if (pickNumber !== undefined && pickNumber > STEAL_PICK_THRESHOLD && !(structureHoles && AI_PLAN.on)) {
    const steals = planningCandidates.filter((p) => {
      const entry = GREATEST_PEAK_TIER_BY_NAME.get(normalizePlayerName(p.playerName));
      return entry !== undefined && effectiveTalent(p) >= entry.tal;
    });
    if (steals.length > 0) {
      const fillsRealGap = (p: PlayerSpan) => needs.emptySlots.includes(p.primaryPosition) || needs.thinSlots.includes(p.primaryPosition);
      return steals.sort((a, b) => {
        const gapDiff = Number(fillsRealGap(b)) - Number(fillsRealGap(a));
        return gapDiff || effectiveTalent(b) - effectiveTalent(a) || a.fga - b.fga;
      })[0];
    }
  }

  // The common-sense net (see `AI_STAR_RULES`): players TAL puts a round ahead of this pick, never a
  // third at one position. Weighed against the normal pick at the end, by the team score.
  const atPosition = (pos: Position) => roster.filter((r) => r.primaryPosition === pos).length;
  const fallen =
    AI_STAR_RULES.fallNet && pickNumber !== undefined && pickNumber > FALL_NET_FROM_PICK
      ? planningCandidates.filter(
          (p) =>
            talentRankPick(effectiveTalent(p)) + AI_STAR_RULES.fallSlack < pickNumber &&
            atPosition(p.primaryPosition) < 2 &&
            // 2026-11-04 (the user: Oscar beside Chris Paul, Penny beside Wade — "trochę overkill"):
            // never a second ball-dominant handler for the five.
            !(needs.starterPlayers.length > 0 &&
              ballHandlerCost([...needs.starterPlayers, p]) - ballHandlerCost(needs.starterPlayers) >= AI_STAR_RULES.fallHandlerCost),
        )
      : [];

  // 2026-08-07, user's own diagnosis: force the starting five to actually complete EARLY, while
  // the pool is still deep at every position (100+ per position), not late. Two hard-filter
  // attempts scoped to the ENDGAME (last 1-3 picks, pool already thinned by 13+ other teams'
  // worth of picks) both measured WORSE on severe backups than doing nothing (4.7% baseline ->
  // 17.2% "any gap" -> 25.0% "single scarcest gap") — forcing a position then costs real value
  // with few good options left, stealing draft capital from whichever OTHER position wasn't the
  // one being forced. Left undone deliberately; do not re-attempt an endgame-scoped hard filter
  // without a fundamentally different mechanism. This is the opposite scope: picks 4-5
  // specifically (right after `needRampProgress`'s pure-best-talent picks 1-3, before any bench-
  // phase logic), while a REAL starting-five slot is still empty. The pool is at its deepest
  // here, so a hard requirement rarely costs a genuinely bad pick, and it directly guarantees a
  // real 5-man starting five exists before redundancy/bench considerations ever compete for
  // those same slots — the user's own mental model ("po 5 pickach mieć starting5").
  const STARTER_LOCK_ROSTER_SIZE = STARTER_SLOTS.length;
  const MINIMUM_CREDIBLE_STARTER_TALENT = 55;
  // 'stack-stars' (see `AiDraftRuleset`'s own docstring) deliberately skips this lock — pure
  // best-available regardless of position, backfilling the starting five last off the leftovers.
  const starterFiveLockActive = ruleset?.strategy === 'stack-stars' ? false : DRAFT_EXPERIMENT.starterFiveLock;
  let phaseFilteredCandidates = planningCandidates;
  if (
    starterFiveLockActive &&
    roster.length >= NEED_RAMP_ROSTER_SIZE - 1 &&
    roster.length < STARTER_LOCK_ROSTER_SIZE &&
    needs.emptySlots.length > 0
  ) {
    const starterFillers = planningCandidates.filter((p) => needs.emptySlots.some((slot) => isRealPositionFit(p, slot)));
    if (starterFillers.length > 0) {
      // `rotationScore` treats a starter below TAL55 as a lineup-breaking weak starter. Prefer
      // candidates that clear the same boundary while the board is still deep, but retain the
      // full filler set as a cap/availability fallback so this can never dead-end the draft.
      const credibleStarterFillers = starterFillers.filter((p) => effectiveTalent(p) >= MINIMUM_CREDIBLE_STARTER_TALENT);
      phaseFilteredCandidates = credibleStarterFillers.length > 0 ? credibleStarterFillers : starterFillers;
    }
  }

  // 2026-08-07, user's follow-up diagnosis from a live draft-order export (Hakeem #5, then a
  // SECOND center — Ewing #37 — before PG/SG/SF/PF were even filled): the soft need bonuses
  // (even ramped in by pick 3) weren't enough to stop a high-usage duplicate at an
  // ALREADY-FILLED position from beating a real empty-slot candidate on raw talent. The user's
  // own rule, deliberately not absolute: a CHEAP duplicate at a filled position is fine (a
  // low-usage role player doesn't compete for cap room or a real roster slot the same way), but
  // a high-FGA duplicate — competing for real touches at a position the team doesn't need
  // more of — is excluded outright while any starting-five slot is still empty. Distinct from
  // the starter-lock above (which REQUIRES filling an empty slot at picks 4-5 specifically);
  // this instead EXCLUDES a specific bad category of pick for as long as any slot is empty,
  // independent of pick number.
  const HIGH_FGA_DUPLICATE_THRESHOLD = 15;
  if (needs.emptySlots.length > 0) {
    const withoutHighFgaDuplicates = phaseFilteredCandidates.filter((p) => {
      const positionAlreadyFilled = !needs.emptySlots.includes(p.primaryPosition);
      return !(positionAlreadyFilled && p.fga > HIGH_FGA_DUPLICATE_THRESHOLD);
    });
    if (withoutHighFgaDuplicates.length > 0) phaseFilteredCandidates = withoutHighFgaDuplicates;
  }

  // 2026-08-19, user's explicit ask, prototype for a `BENCH_SLOT_COUNT` 3->4 experiment (see that
  // constant's own docstring for the 2026-08-15 reasoning behind shrinking it to 3 in the first
  // place — the removed 4th spot routinely ended up a same-position duplicate with 0 real
  // minutes, since a position's 48 real minutes are already fully claimed once 2 real fits exist
  // there). The user's fix for a restored 4th spot: don't let the AI draft that duplicate at all
  // during bench rounds, rather than merely discount it (`samePositionRedundancyDiscount` above
  // already discounts, doesn't exclude). Hard-excludes a bench-round candidate whose EVERY real
  // position (primary + secondary) already has `REAL_FIT_REDUNDANCY_THRESHOLD` (2) real fits —
  // same threshold the existing soft discount already uses, just enforced as a wall instead of a
  // nudge. Same `ELITE_TALENT_REDUNDANCY_EXEMPTION` gate as every other redundancy mechanism here
  // (a genuine top-of-history peak still drafts regardless), and the same "never leaves zero
  // candidates" safety every hard filter in this function already follows.
  if (roster.length >= STARTER_LOCK_ROSTER_SIZE) {
    const withoutRedundantBenchPicks = phaseFilteredCandidates.filter((p) => {
      if (effectiveTalent(p) >= ELITE_TALENT_REDUNDANCY_EXEMPTION) return true;
      const positions = [p.primaryPosition, ...realSecondaryPositions(p)];
      return positions.some((pos) => roster.filter((r) => isRealPositionFit(r, pos)).length < REAL_FIT_REDUNDANCY_THRESHOLD);
    });
    if (withoutRedundantBenchPicks.length > 0) phaseFilteredCandidates = withoutRedundantBenchPicks;
  }

  if (candidates.length === 0) {
    // Every candidate fails the strict lookahead — other teams have already drained
    // the affordable tier. Rather than picking by need/value (which could still spend
    // enough to make a later slot unaffordable), grab from the cheapest legal options
    // to preserve as much cap as possible for whatever slots remain. Still prefers a
    // playable span here (DNP is a genuinely worse pick than an ordinary cheap one, not just
    // an ignorable one), and only drops that preference in the true last-resort tiers below,
    // where filling the roster at all matters more than which span fills it.
    const capLegal = available.filter((p) => isCapLegal(p.fga) && isDraftableDurability(p));
    if (capLegal.length === 0) {
      const capLegalAnyDurability = available.filter((p) => isCapLegal(p.fga));
      if (capLegalAnyDurability.length === 0) {
        // Nothing fits under the cap at all anymore — a full (if imperfect) roster beats
        // a permanently unfillable slot, so take the single cheapest player available,
        // matching the last-resort tier `isPickLegal` allows through over the cap.
        return [...available].sort((a, b) => a.fga - b.fga)[0];
      }
      return [...capLegalAnyDurability].sort((a, b) => a.fga - b.fga)[0];
    }
    const cheapestFirst = uniquePlayerSpans([...capLegal].sort((a, b) => a.fga - b.fga));
    const cheapPool = cheapestFirst.slice(0, Math.min(5, cheapestFirst.length));
    const weights = lotteryWeights(cheapPool.length);
    const totalWeight = weights.reduce((s, w) => s + w, 0);
    let roll = rng() * totalWeight;
    for (let i = 0; i < cheapPool.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return cheapPool[i];
    }
    return cheapPool[0];
  }

  // Computed once per pick (the roster is fixed across every candidate this pick) — see
  // `marginalStarterValue` above. Skipped entirely once the roster is basically full (last 2
  // picks): bench-round picks are legitimately about depth/insurance, not "will this start," and
  // the exact search's cost grows with roster size, so this also caps the worst-case per-pick
  // overhead to the rounds where the signal actually matters. The earlier 8-man prototype moved
  // this boundary from 7 to 6; because it derives from `ROSTER_SIZE`, the active 9-man format now
  // correctly restores the boundary to 7 while retaining the same "last 2 picks" proportion.
  const MARGINAL_VALUE_ROSTER_SIZE_CEILING = rosterSize - 2;
  const baselineStarterValue = roster.length < MARGINAL_VALUE_ROSTER_SIZE_CEILING ? projectedStarterValue(roster) : null;

  // 2026-08-08, bench-shot-creator fix (options A+B): measured directly
  // (`scripts/_checkSelfCreatorDistribution.ts`, deleted after use) that gating this on
  // `needs.lacksBenchShotCreator` alone wasn't enough — 80% of teams already draft 2+ self-creator
  // (Shot Creator/Slasher) spans, but 98% of THOSE teams still end up with zero on the bench,
  // because a pick applied during starter rounds just becomes an extra starter (self-creators
  // skew high-talent, so they win an empty/thin starter slot at whatever position they play,
  // rather than ever reaching the bench) — reinforcing the exact problem instead of fixing it.
  // Restricting both options to genuine bench rounds (starters already locked, same
  // `STARTER_LOCK_ROSTER_SIZE` boundary the starter-fill phase above uses) means a pick this
  // nudges toward is one `autoAssignRotation` will actually seat on the bench, barring an
  // extreme talent mismatch with an existing starter.
  const inBenchRound = roster.length >= STARTER_LOCK_ROSTER_SIZE;

  const scoredBySpan = phaseFilteredCandidates.map((p) => {
    let need = 1;
    // 2026-08-15, user's explicit ask: with only `BENCH_SLOT_COUNT` (3) bench spots covering 5
    // starter positions, a real GM can't afford a bench built from single-position duplicates —
    // the only way 3 bodies realistically backstop 5 slots is real dual-position coverage (e.g.
    // "PG/SG + SF/PF + C"), each bench player reaching two starter positions instead of one. The
    // ORIGINAL cascade below only ever credits ONE of a candidate's real positions (primary if
    // it's in need, secondary only as a fallback if primary isn't) — a genuine dual-position
    // player who could help TWO thin slots at once got no more credit than a single-position
    // player helping just one, so nothing here previously favored the versatile pick.
    //
    // First attempt at the user's SEPARATE, earlier ask ("bench needs stronger PG/SG/SF/PF,
    // weaker C") was a flat position-wide malus/bonus — measured and reverted: it worked
    // (`scripts/_checkBenchByPosition.ts`: bench C count 61->17 across 96 teams) but overcorrected
    // into exactly the failure this fixes, confirmed directly (`checkBenchAbsurdities.ts`: severe-
    // backup rate rose 18.8%->23.4%, almost entirely off-position guards/wings forced into a
    // now-empty C backup slot). This additive-coverage version replaces that flat malus/bonus
    // entirely — a real dual-position PF/C still earns full credit for genuinely covering C (no
    // more starvation), it just no longer beats a PG/SG covering two thin guard spots by default.
    //
    // Scoped to bench rounds only (`inBenchRound`) — starter-round selection (picks before the
    // roster locks its five) is unchanged, matching how every other bench-specific mechanism in
    // this file (`lacksBenchShotCreator`, `lacksSixthMan`) is already scoped.
    if (inBenchRound) {
      let positionalNeed = 0;
      for (const pos of [p.primaryPosition, ...realSecondaryPositions(p)]) {
        if (needs.emptySlots.includes(pos)) positionalNeed += 1.5;
        else if (needs.thinSlots.includes(pos)) {
          positionalNeed += needs.looselyBackedThinSlots.includes(pos) ? 0.5 : 1.3;
        }
        positionalNeed += benchPgScarcityBonus(pos, needs);
        positionalNeed += benchCenterScarcityBonus(pos, needs);
      }
      // 2026-09-09, user-reported ("AI draftuje słabo" / weak benches): a bench-round positional
      // need stacks to ~2.8 (thin-slot 1.3 + scarcity bonus 1.5), and on a genuinely replacement-
      // level filler (eTAL ~55) that turned into picks like Satoranský / George Hill / Delonte
      // West at 87-98 over clearly better players at covered positions. Scale the whole positional
      // pull by candidate talent: a real backup (eTAL >= 67) still gets the full pull that keeps
      // PG/C bench coverage from collapsing, but a sub-60-eTAL body no longer gets drafted two
      // rounds early purely for playing a thin position.
      const benchTalent = effectiveTalent(p);
      const benchNeedScale = Math.max(0.4, Math.min(1, (benchTalent - 50) / 17));
      need += positionalNeed * benchNeedScale;
    } else {
      if (needs.emptySlots.includes(p.primaryPosition)) need += 1.5;
      // See `NeedContext.looselyBackedThinSlots`'s own docstring — a thin slot already backed by
      // an adjacent-fallback roster player gets a discounted (not zeroed) version of the thin-slot
      // pull, so a genuinely uncovered position elsewhere isn't mechanically outbid by a duplicate
      // specialist here purely on this bonus.
      else if (needs.thinSlots.includes(p.primaryPosition)) {
        need += needs.looselyBackedThinSlots.includes(p.primaryPosition) ? 0.5 : 1.3;
      }
      else if (realSecondaryPositions(p).some((s) => needs.emptySlots.includes(s))) need += 0.8;
      else if (realSecondaryPositions(p).some((s) => needs.thinSlots.includes(s))) need += 0.6;
    }
    need += starterUpgradeBonus(p, needs);
    if (fillsHole(p)) need += HOLE_URGENCY_NEED_BONUS;
    if (needs.avgSpacing < AI_SPACING_RULES.threshold) {
      const deficitRatio = (AI_SPACING_RULES.threshold - needs.avgSpacing) / AI_SPACING_RULES.threshold;
      need += deficitRatio * (teamSpacingValue(p) / 100) * AI_SPACING_RULES.scale;
    }
    if (needs.lacksRimProtection && isRealRimProtector(p, isRimProtector(p))) need += 0.6;
    // A real contender stacks 2-3 perimeter defenders, not one — taper the bonus over the first
    // two starters rather than dropping it to zero the moment one is aboard (see
    // `perimeterDefenderStarterCount`'s own docstring). Third and beyond: nothing.
    if (isPerimeterDefender(p)) {
      const already = needs.perimeterDefenderStarterCount;
      // 2026-09-09: halved from 0.4/0.25 — the original was reaching cheap Point-of-Attack guards
      // (Kris Dunn eTAL 55 → pick ~99, Don Buse) well past their talent. The smaller nudge still
      // gets a genuine 3&D wing drafted without inventing a round-6 reach.
      need += already === 0 ? 0.22 : already === 1 ? 0.12 : 0;
    }
    if (
      needs.usageWeight >= OFFENSE_HEAVY_USAGE_THRESHOLD &&
      (isRealRimProtector(p, isRimProtector(p)) || isPerimeterDefender(p))
    ) {
      need += OFFENSE_HEAVY_DEFENSE_BONUS;
    }
    if (needs.usageWeight >= OFFENSE_HEAVY_USAGE_THRESHOLD) {
      need += (computeOffensivePortability(p) / 100) * OFFENSE_HEAVY_OPOR_BONUS_SCALE;
    }
    if (needs.avgDefensivePortability < DEFENSIVE_DEPTH_THRESHOLD) {
      const deficitRatio = (DEFENSIVE_DEPTH_THRESHOLD - needs.avgDefensivePortability) / DEFENSIVE_DEPTH_THRESHOLD;
      need += deficitRatio * (computeDefensivePortability(p) / 100) * DEFENSIVE_DEPTH_BONUS_SCALE;
    }
    if (needs.hasRimGravityStarter) {
      need += (computeSpacing(p) / 100) * RIM_GRAVITY_SHOOTER_BONUS_SCALE;
    }
    if (needs.hasSelfSufficientEngineStarter) {
      need += (computeDefensivePortability(p) / 100) * SELF_SUFFICIENT_DEFENSE_BONUS_SCALE;
    }
    // Option B (bench-shot-creator fix): positive pull toward a self-creator archetype while the
    // team still lacks a real bench-caliber one — see `NeedContext.lacksBenchShotCreator` and
    // `inBenchRound`'s own docstring for why this is round-gated.
    if (inBenchRound && needs.lacksBenchShotCreator && isSelfCreatorArchetype(p)) {
      need += BENCH_SHOT_CREATOR_BONUS;
    }
    // 2026-08-14, user's own "Sixth Man" idea: same round-gated positive pull as the bench-shot-
    // creator bonus above, but toward `isSixthManProfile`'s real weak-defense/scoring-specialist
    // stat profile instead of an archetype tag — see `NeedContext.lacksSixthMan`'s own docstring
    // for how the two differ.
    if (inBenchRound && needs.lacksSixthMan && isSixthManProfile(p)) {
      need += SIXTH_MAN_BONUS;
    }
    if (DRAFT_EXPERIMENT.d1d2d3Preference && isD1D2D3Player(p)) need += D1D2D3_PREFERENCE_BONUS;
    // 2026-08-14, user's explicit ask after the Jayson Tatum investigation: the AI was valuing
    // every candidate off raw `computeTalent` alone, completely blind to the same tier-cap
    // system (`grades.ts`'s `overallTierForSpan`/`displayTalentForSpan` — two-way position
    // gates, playoff collapse, era validation) that the UI already uses to tell the user "this
    // span's real production says 96, but it's only earned an All-NBA badge, not MVP+." A span
    // whose badge disagrees with its raw number was still drafted (and exempted from redundancy
    // discounting) as if it were the real top-of-history peak the raw number alone suggests.
    // `displayTalentForSpan` IS that judgment, already built and validated — reusing it here
    // instead of re-deriving a second opinion. Deliberately scoped to this one central `talent`
    // (used below for the redundancy exemption, the main value formula, and the marginal-
    // starter-value shortlist gate).
    // 2026-08-19: this and every smaller specialized malus/bonus function above
    // (`eliteLowUsageDraftMalus`, `greatestPeakTierBonus`, `highVolumeNonElitePenalty`,
    // `elitePerimeterEngineBonus`, `eliteTwoWayFrontcourtBonus`, `eliteTwoWayPeakBonus`,
    // `earlyCoreRolePenalty`) now read `effectiveTalent` (grades.ts), not raw `computeTalent` —
    // part of the project-wide display-vs-real unification (see that function's own docstring).
    // Full-pool scan found 242 spans/117 players where the two disagreed, up to 21 points (Brent
    // Barry, this file's own long-standing motivating case for `OFFENSE_HEAVY_DEFENSE_BONUS`
    // below, real=86/display=65) — those candidates were being valued here off a number higher
    // than what the game's own credibility-gated judgment (and every other real decision point)
    // actually thought they were worth.
    const talent = effectiveTalent(p);
    if (needs.usageWeight >= 2 && talent < ELITE_TALENT_REDUNDANCY_EXEMPTION) {
      const usageDiscount = usageWeight(p) * 0.5;
      // Option A (bench-shot-creator fix): this discount fires off `usageWeight`, which is
      // starter-only (see its own docstring) — it can't tell "competing with starters for
      // touches" apart from "this exact archetype is the one thing the bench still lacks," so
      // soften (not waive) it for a self-creator candidate specifically while that's still true,
      // and only in genuine bench rounds (see `inBenchRound`'s own docstring).
      const stillNeedsBenchCreator = inBenchRound && needs.lacksBenchShotCreator && isSelfCreatorArchetype(p);
      need -= stillNeedsBenchCreator ? usageDiscount * BENCH_CREATOR_DISCOUNT_SOFTEN : usageDiscount;
    }
    if (talent < ELITE_TALENT_REDUNDANCY_EXEMPTION) {
      need -= samePositionRedundancyDiscount(roster, p);
    }
    if (AI_STAR_RULES.playmakingByBallShare) {
      // 2026-10-29, the user ("a nie lepiej użyć AST%? ... LeBron, Bird czy Jokić w składzie nie
      // znaczy że drugi rozgrywający nie jest potrzebny"): the second-playmaker discount follows the
      // ball-share cost the team score itself charges (ballHandling.ts, from real AST% and USG%) —
      // full at the cost of a Nash beside a Chris Paul, next to nothing beside Bird or Draymond.
      if (talent < ELITE_TALENT_REDUNDANCY_EXEMPTION && needs.starterPlayers.length > 0) {
        const added = ballHandlerCost([...needs.starterPlayers, p]) - ballHandlerCost(needs.starterPlayers);
        need -= ELITE_PLAYMAKING_REDUNDANCY_DISCOUNT * Math.min(1, Math.max(0, added) / SECOND_HANDLER_FULL_COST);
      }
    } else if (needs.hasElitePlaymaking && p.box.apg >= ELITE_PLAYMAKING_APG_THRESHOLD && talent < ELITE_TALENT_REDUNDANCY_EXEMPTION) {
      need -= ELITE_PLAYMAKING_REDUNDANCY_DISCOUNT;
    }
    if (needs.hasSelfSufficientEngineStarter && talent < ELITE_TALENT_REDUNDANCY_EXEMPTION) {
      need -= usageWeight(p) * SELF_SUFFICIENT_USAGE_DAMPENING;
    }

    // Ramp need's above-baseline influence (both bonuses and the redundancy discount) in over
    // a team's first few picks — see NEED_RAMP_ROSTER_SIZE above. At roster.length 0 this
    // collapses `need` to a flat 1 for everyone (pure best-talent-available); by
    // NEED_RAMP_ROSTER_SIZE picks in, `need` applies at its full computed value.
    // 2026-11-19 (the user: "AI powinno wybierać ławkę mądrze"): the stacked redundancy discounts took
    // need below zero, so a backup's talent counted against him (DeAndre Jordan 2014-16, TAL 77, 6.6
    // shots, ranked 6930th of 8488 behind Jokić). A backup still plays minutes: need never under
    // `AI_NEED_FLOOR` (0 = as before).
    const rampedNeed = Math.max(AI_NEED_FLOOR, 1 + (need - 1) * needRampProgress);

    // 2026-08-05, experiment per explicit user request: durability REMOVED from the AI's draft
    // VALUE (previously `talent * durabilityScale(...) * rampedNeed`, 2026-08-01). Reason: it
    // was diagnosed as the actual mechanism pushing genuinely elite peaks (Jokić, Anthony
    // Davis, Paul George — durabilityScale 0.85-0.95, not the full 1.0 several classic bigs
    // have) several picks below their raw-talent rank in the round-1 deterministic ranking,
    // which read as an unwanted "slide" in playtest feedback. Talent (not talent/FGA) is still
    // the primary signal — dividing by FGA mathematically favors any low-usage player over a
    // star, since talent never scales down as steeply as usage does. The legality/relief-valve
    // checks above handle hard cap-safety; `fgaPenalty` handles the softer "how much should
    // cost matter right now" question. DNP-tier spans are still excluded entirely above (a
    // separate, harder "is this specific span even playable" filter, not a value discount) —
    // removing durability from `value` does not reopen that. If reintroduced later, don't
    // silently restore the exact prior formula without re-checking this diagnosis — the
    // complaint was about elite peaks specifically, a milder/partial durability weight (rather
    // than a full multiplier) might resolve it without the all-or-nothing swing this is.
    // See `ELITE_TALENT_FGA_PENALTY_DAMPENING`'s own docstring above — a true top-of-history
    // peak still feels cap pressure, just softened, rather than being mechanically discounted
    // below a cheaper merely-very-good alternative the same way an ordinary star would be.
    const effectiveFgaPenalty = fgaPenalty * eliteTalentFgaPenaltyDampening(talent);
    // 2026-11-18 (the user's review: stars slide, role players picked — Wade 95 passed over for up to
    // 49 picks in every one of 10 drafts; Artest 79 at need ×3.2 out-valued him): `AI_NEED` scales how
    // far the positional need multiplies talent (1 = as before, 0 = talent alone), scaled back so the
    // average need keeps the value level the other terms were set against.
    // 2026-11-20 (the user: Schayes 1951-53, Gola still in AI fives; the team's data-certainty cost only
    // starts at several such players): a window before 1973-74 under `AI_OLD.starTal` TAL is worth
    // `AI_OLD.points` TAL less to the AI — the numbers behind him are partly estimated.
    const oldCut = AI_OLD.points > 0 && Math.max(...spanEndYears(p.spanLabel)) < 1974 && talent < AI_OLD.starTal ? AI_OLD.points : 0;
    const talentTerm = AI_NEED === 1 ? (talent - oldCut) * rampedNeed : talent * (1 + (rampedNeed - 1) * AI_NEED) * (rampedNeed > 0 ? 1 : 0);
    const fgaCost = p.fga * effectiveFgaPenalty;
    const slotsLeftAfterPick = slotsLeft - 1;
    const capRemainingAfterPick = capLimit - (spent + p.fga);
    const adjustments = {
      // 2026-11-19 (the user: "dlaczego łapie to backup centra na 12 minut"): the malus is for a cheap
      // defensive star drafted early to start; a backup centre behind a starter owes no points
      // (`AI_BIG_BENCH=1`: off for a C when a C already starts).
      lowUsageBigMalus: -lowUsageBigMalus(p),
      eliteLowUsageDraftMalus: -eliteLowUsageDraftMalus(p),
      highVolumeNonElitePenalty: -highVolumeNonElitePenalty(p),
      elitePerimeterEngineBonus: elitePerimeterEngineBonus(p),
      eliteTwoWayFrontcourtBonus: eliteTwoWayFrontcourtBonus(p),
      eliteTwoWayPeakBonus: eliteTwoWayPeakBonus(p),
      earlyCoreRolePenalty: -earlyCoreRolePenalty(p),
      greatestPeakTierBonus: greatestPeakTierBonus(p),
      playoffBpmDraftBonus: playoffBpmDraftBonus(p),
      teamDefensiveBalanceBonus: teamDefensiveBalanceBonus(roster, p),
      twinCentrePenalty: -twinCentrePenalty(roster, p),
      secondBallStarPenalty: -secondBallStarPenalty(roster, p),
      noOffenseStackPenalty: -noOffenseStackPenalty(roster, p),
      reserveBreachPenalty: -reserveBreachPenalty(capRemainingAfterPick, slotsLeftAfterPick),
      gmProfileBonus: gmProfileBonus(ruleset?.profile, p, ruleset?.profileStrength) * (holesOpen && !fillsHole(p) ? HOLE_GM_TASTE_SHARE : 1),
      boardNoise: boardNoisePoints(talent) * boardNoise(ruleset?.boardSeed, p) + WINDOW_NOISE_POINTS * windowNoise(ruleset?.boardSeed, p),
      // 2026-11-11 (the user: Mullin 1997-99 in an all-time five): a veteran window is a bench piece
      // in the first `VETERAN_AI.earlyRounds` rounds — worth `share` less of its talent term then.
      veteranEarly: roster.length < VETERAN_AI.earlyRounds && isTwilightWindow(p) ? -VETERAN_AI.share * talentTerm : 0,
      // 2026-11-11 (the user: "nie jestem fanem tego że AI dobiera na ławkę PFa i C którzy nic nie
      // dają w ataku" — Rodman, Ostertag, Joel Anthony on one bench): in the bench rounds a reserve
      // under `BENCH_OFFENSE.floor` O-TAL is worth less, by how far under; one defensive specialist
      // (D-TAL `specialistD`+) is let through if the bench has none yet.
      benchOffense: inBenchRound ? benchOffenseAdjustment(p, roster, talentTerm) : 0,
      // 2026-11-19 (the user's review: Howard 2009-11 behind Hakeem, 12 minutes for a star's shots):
      // in the bench rounds a candidate whose every real position already has a starter at least as
      // good will play a backup's minutes — his shots cost what they'd buy elsewhere (`AI_BENCH_WASTE`
      // per FGA). A cheap backup (Ben Wallace behind Duncan) costs little.
      benchFgaWaste: 0,
    };
    const value =
      talentTerm - fgaCost + Object.values(adjustments).reduce((s, v) => s + v, 0);
    // The per-candidate value breakdown is only materialised when the dev debug flag is on (see
    // `setAiDraftDebug`) — otherwise it's dead weight on the hot scoring loop.
    const debug = aiDraftDebug
      ? { talent, rampedNeed, talentTerm, fga: p.fga, effectiveFgaPenalty, fgaCost, ...adjustments }
      : undefined;
    // Same player, another window: the shots one saves are worth what they buy on the rest of the
    // roster (`WINDOW_FGA_RATE`), not the star-dampened `fgaCost`.
    const windowValue = value + fgaCost - p.fga * WINDOW_FGA_RATE;
    const windowTalentCredit = rampedNeed * (1 - (WINDOW_EQUAL.keepComfortable + (WINDOW_EQUAL.keepTight - WINDOW_EQUAL.keepComfortable) * pressure));
    return { player: p, value, talent, windowValue, windowTalentCredit, debug };
  });

  // A player may have several legal spans. The context-optimal representative used for draft
  // value can be a cheaper, lower-TAL span, while post-draft span optimization can realize a
  // stronger legal version of the same name. Keep the best legal talent by name for the bench
  // quality gate so Nate McMillan is recognized as a playable reserve even if his cheapest span
  // wins the immediate value comparison; Danny Young, whose entire profile tops out at TAL 40,
  // remains correctly below the floor.
  const bestLegalTalentByName = new Map<string, number>();
  for (const entry of scoredBySpan) {
    const key = normalizePlayerName(entry.player.playerName);
    bestLegalTalentByName.set(key, Math.max(bestLegalTalentByName.get(key) ?? 0, entry.talent));
  }

  scoredBySpan.sort((a, b) => b.value - a.value);
  // Dev hook (scripts only): every candidate's value, for tracing a pick.
  (globalThis as { __aiScoredHook?: (r: PlayerSpan[], e: typeof scoredBySpan) => void }).__aiScoredHook?.(roster, scoredBySpan);
  const scored = uniqueRankedPlayers(scoredBySpan);

  // `marginalStarterValue` (see its own docstring above) is expensive — an exact rotation
  // search per candidate — so it's only ever applied to a generous SHORTLIST of the top-by-raw-
  // value candidates, not all ~300. It can only ever REDUCE a candidate's value, so a candidate
  // ranked below the shortlist could never have out-scored one inside it anyway; the shortlist
  // just needs to be wide enough that nothing outside it could plausibly reach the final lottery
  // pool after in-shortlist discounting. 25 comfortably covers that at `LOTTERY_POOL`'s width of
  // 5. Measured directly: without this shortlisting, a single 16-team simulated draft went from
  // a few seconds to ~80s (~300 candidates x up to 8 rounds x exact-search calls) — this cuts the
  // expensive call count by roughly (poolSize / 25).
  const MARGINAL_VALUE_SHORTLIST_SIZE = 25;
  if (baselineStarterValue !== null) {
    const shortlistCount = Math.min(MARGINAL_VALUE_SHORTLIST_SIZE, scored.length);
    for (let i = 0; i < shortlistCount; i++) {
      const entry = scored[i];
      if (entry.talent >= ELITE_TALENT_REDUNDANCY_EXEMPTION) continue;
      const marginalGain = marginalStarterValue(roster, baselineStarterValue, entry.player);
      const shortfall = Math.max(0, entry.talent - marginalGain);
      const wastedPickDiscount = Math.min(MAX_MARGINAL_STARTER_DISCOUNT, shortfall * MARGINAL_STARTER_DISCOUNT_SCALE);
      // 2026-08-15, user-reported (real diagnostic: Bam Adebayo, 12.7 FGA, projected/ended up a
      // 12-real-minute backup C — "grający 12 minut za 12.7 FGA jest problemem"): `shortfall`
      // above already answers "will this candidate actually start" (the same question
      // `marginalStarterValue` exists for) and discounts by wasted TALENT when the answer is no,
      // but says nothing about wasted FGA/cap specifically — a bench-fated candidate who's
      // expensive because he was a heavy offensive focal point in his own stint is a strictly
      // worse cap fit than an equally bench-fated candidate who's naturally cheap, even at similar
      // projected minutes, and the existing discount doesn't distinguish them. Fires only when
      // `shortfall > 0` (not a real projected starter upgrade — the same gate `wastedPickDiscount`
      // uses), scaled by the candidate's OWN fga so a high-FGA bench-fated pick pays more than a
      // low-FGA one. Magnitude picked by analogy to this file's other small profile maluses
      // (`MAX_LOW_USAGE_BIG_MALUS`=5, `MAX_ELITE_LOW_USAGE_MALUS`=3), not yet grid-measured —
      // revisit with a real simulation pass if bench FGA efficiency doesn't move as expected.
      const fgaWasteOnBench = shortfall > 0 ? Math.min(MAX_FGA_WASTE_ON_BENCH_PENALTY, entry.player.fga * FGA_WASTE_ON_BENCH_SCALE) : 0;
      entry.value -= wastedPickDiscount + fgaWasteOnBench;
    }
    // `.slice().sort()` sorts a copy, so the reordered shortlist is written back into the front
    // of `scored` explicitly rather than relying on an in-place sort of a slice.
    const shortlist = scored.slice(0, shortlistCount).sort((a, b) => b.value - a.value);
    for (let i = 0; i < shortlistCount; i++) scored[i] = shortlist[i];
  }

  let lotteryCandidates = scored;
  // 2026-12-11 (`AI_TRACE`, debug: the user — Booker, Rose, Melo never drafted): where a named player stands at each step.
  const traceAt = (step: string, list: { player: PlayerSpan; value?: number }[]) => {
    if (!AI_TRACE) return;
    const i = list.findIndex((e) => e.player.playerName === AI_TRACE);
    console.error(`[trace] pick ${pickNumber} roster ${roster.length} ${step}: ${AI_TRACE} ${i < 0 ? 'absent' : `#${i + 1}/${list.length} value ${list[i].value?.toFixed?.(2)} (top ${list[0]?.player.playerName} ${list[0]?.value?.toFixed?.(2)})`}`);
    if (i >= 0 && AI_TRACE_DBG) for (const e of [list[i], ...list.filter((e) => AI_TRACE_DBG.split(',').includes(e.player.playerName))]) console.error(`   ${e.player.playerName} ${e.player.spanLabel}: ${JSON.stringify((e as any).debug ?? {}).slice(0, 1500)}`);
  };
  traceAt('scored', scored as any);
  if (inBenchRound) {
    const scan = scored.slice(0, Math.min(BENCH_QUALITY_SCAN_SIZE, scored.length));
    let playable = scan.filter((entry) => {
      if (entry.player.fga < TRUE_CAP_GLUE_FGA_CEILING) return true;
      const projectedRotation = autoAssignRotation([...roster, entry.player]);
      const projectedMinutes = totalMinutesForPlayer(projectedRotation, entry.player.id);
      const bestLegalTalent = bestLegalTalentByName.get(normalizePlayerName(entry.player.playerName)) ?? entry.talent;
      // A 3-6 FGA player projected for 0-7 minutes is not "harmlessly cheap" — he is the exact
      // dead paid roster slot surfaced by Eric Snow/Greg Buckner/Hoiberg/Ratliff. Only true
      // sub-2-FGA glue may occupy that construction role; everyone else must project to useful
      // minutes and clear a basic talent floor.
      return (
        projectedMinutes >= USEFUL_BENCH_MINUTES &&
        entry.talent >= MATERIAL_BENCH_TALENT_FLOOR &&
        bestLegalTalent >= MATERIAL_BENCH_TALENT_FLOOR
      );
    });

    const picksIncludingThisOne = rosterSize - roster.length;
    if (picksIncludingThisOne > 1) {
      const realRotationCandidates = playable.filter((entry) => entry.player.fga >= TRUE_CAP_GLUE_FGA_CEILING);
      if (realRotationCandidates.length > 0) playable = realRotationCandidates;
    }
    if (picksIncludingThisOne === 2) {
      // With two slots left, secure one actual rotation player first. This prevents two cheap,
      // low-TAL 3-5 FGA picks from consuming the remaining cap while neither can play.
      const qualityReserve = playable.filter((entry) => {
        if (entry.player.fga < TRUE_CAP_GLUE_FGA_CEILING) return false;
        const projectedRotation = autoAssignRotation([...roster, entry.player]);
        const projectedMinutes = totalMinutesForPlayer(projectedRotation, entry.player.id);
        const bestLegalTalent = bestLegalTalentByName.get(normalizePlayerName(entry.player.playerName)) ?? entry.talent;
        return projectedMinutes >= MATERIAL_BENCH_MINUTES && bestLegalTalent >= PENULTIMATE_ROTATION_TALENT_FLOOR;
      });
      if (qualityReserve.length > 0) playable = qualityReserve;
    } else if (picksIncludingThisOne === 1 && !roster.some((player) => player.fga < TRUE_CAP_GLUE_FGA_CEILING) && capLimit - spent < AI_GLUE_SLACK) {
      // 2026-11-19 (the user: "jak zostaje więcej to AI powinno reagować na to"): only when the cap is
      // really tight — with `AI_GLUE_SLACK`+ shots left the last pick is the best backup that fits
      // (Tucson: 7 shots left, Jarron Collins 36 over Camby 72 / Tyson Chandler 77).
      // Once eight meaningful names are aboard, the ninth slot may deliberately be cap glue.
      // It is never rewarded with minutes for being cheap; rotation quality still decides that.
      const glue = playable.filter((entry) => entry.player.fga < TRUE_CAP_GLUE_FGA_CEILING);
      if (glue.length > 0) playable = glue;
    }
    // Never dead-end the draft for a soft quality preference. If the cap/board truly offers no
    // playable material-minutes option, keep the original lottery as the emergency fallback.
    if (playable.length > 0) {
      lotteryCandidates = playable;
      // 2026-08-18, user-reported (real diagnostic: repeated rosters with an all-guard bench —
      // Barros/Barry/Buckner backing up Malone/Horry/Yao at PF/SF/C with zero real fit — or the
      // mirror case, two redundant same-position bigs). Measured directly
      // (`scripts/_checkBenchPositionBalance.ts`, 64 simulated 16-team teams): PG finished the
      // draft real-fit-thin 0.0% of the time, but SF/PF/C sat thin 27-34% — because the ONLY hard
      // guarantee here (this block) was scoped to PG alone; SF/PF/C relied purely on the additive
      // `need` bonus above (`emptySlots`/`thinSlots`, same +1.5/+1.3 shape PG also gets), which a
      // higher-raw-talent guard in the SAME top-5 lottery pool can and does outscore, since `need`
      // only multiplies `talent` rather than gating the pool. PG itself needed both its own soft
      // `benchPgScarcityBonus` AND this hard narrowing to reach 0% — the soft bonus alone (which
      // SF/PF/C already have) was demonstrably not enough on its own for PG either.
      //
      // Generalized to every starter slot, not just PG: once ANY position is genuinely thin
      // (`emptySlots`/`thinSlots`, the same real-fit-minutes gate every other need signal in this
      // file already uses), a playable real fit there cannot share the narrowed lottery with an
      // unrelated candidate and vanish on random variance. Still gated by the exact same quality
      // filter above (never forces an unplayable/replacement-level pick) and still falls back to
      // the full playable set if no gap-fitting candidate exists, so a thin position that
      // genuinely has no board option left can never dead-end the draft.
      // Bench coverage first (see `BENCH_COVER_GROUPS`).
      if (picksIncludingThisOne >= 2) {
        const benchNow = benchPlayersOf(roster);
        const missingGroups = BENCH_COVER_GROUPS.filter((slots) => !benchNow.some((b) => coversGroup(b, slots)));
        if (missingGroups.length > 0) {
          const fixers = playable.filter((entry) => missingGroups.some((slots) => coversGroup(entry.player, slots)));
          if (fixers.length > 0) lotteryCandidates = playable = fixers;
        }
      }
      const gapPositions = STARTER_SLOTS.filter((slot) => needs.emptySlots.includes(slot) || needs.thinSlots.includes(slot));
      if (gapPositions.length > 0) {
        const playableGapFit = playable.filter((entry) => gapPositions.some((slot) => isRealPositionFit(entry.player, slot)));
        if (playableGapFit.length > 0) lotteryCandidates = playableGapFit;
      }
    }
  }

  if (roster.length >= LOOKAHEAD_ROSTER_SIZE && teamScorer) {
    // 2026-10-02, the user (late picks that "nic nie zapewniają": the cap spent on the first seven
    // leaves only 3-FGA fringe players): each shortlisted candidate is judged by the team he leaves
    // room for — the roster completed with the best affordable players still on the board — not by
    // himself alone. Near-ties are broken by what the starting five lacks most.
    // 2026-10-07, the user ("jeśli co draft AI dostaje różne osobowości, to dlaczego wszystko wygląda
    // podobnie"): this team-level judgement used to be the same for every GM, so from the fifth
    // pick on taste and strategy were gone and every team converged on the same few dozen role
    // players. The GM now imagines the rest of his roster through his own taste, and his taste
    // weighs on the final call (`LOOKAHEAD_TASTE_*`).
    const taste = (p: PlayerSpan) => gmProfileBonus(ruleset?.profile, p, ruleset?.profileStrength);
    const byTalent = available
      .filter((p) => isDraftableDurability(p))
      .map((p) => ({ p, rank: effectiveTalent(p) + LOOKAHEAD_TASTE_COMPLETION_SHARE * taste(p) }))
      .sort((a, b) => b.rank - a.rank)
      .map((x) => x.p);
    const shortlist = lotteryCandidates.slice(0, Math.min(TEAM_SCORE_SHORTLIST, lotteryCandidates.length));
    const gaps = startingFiveGaps(roster);
    const rescored = shortlist.map((entry) => {
      const completed = completeRosterGreedy(
        [...roster, entry.player],
        byTalent,
        capLimit - spent - entry.player.fga,
        rosterSize - roster.length - 1,
      );
      const overall = teamScorer!(completed);
      const complement = complementScore(gaps, entry.player) * NEAR_TIE_COMPLEMENT_POINTS;
      const roleTerms = AI_ROLE_RULES.on ? lookaheadRoleTerms(roster, completed, entry.player, capLimit) : { benchCost: 0, starGap: 0, ballFit: 0 };
      const teamValue = overall + complement - roleTerms.benchCost + roleTerms.starGap + roleTerms.ballFit + LOOKAHEAD_TASTE_POINTS_PER_VALUE * taste(entry.player) + BOARD_NOISE_TEAM_POINTS * (boardNoisePoints(effectiveTalent(entry.player)) / BOARD_NOISE_POINTS) * boardNoise(ruleset?.boardSeed, entry.player);
      return {
        ...entry,
        value: teamValue,
        debug: entry.debug ? { ...entry.debug, teamOverall: overall, complement, ...roleTerms, teamValue } : entry.debug,
      };
    });
    lotteryCandidates = rescored.sort((a, b) => b.value - a.value);
    traceAt('team-rescored', lotteryCandidates as any);
  }

  if (AI_PLAN.on && teamScorer && roster.length >= AI_PLAN.fromRoster) {
    const slots = rosterSize - roster.length;
    // 2026-11-19 (the user: "AI powinno wybierać ławkę mądrze"; the value terms kept burying useful
    // backups — DeAndre Jordan 77 ranked 6930th): the last `AI_BENCH_GREEDY` picks ask the team score
    // directly — of the best talents that fit the cap and keep the shape reachable, the one that lifts
    // the roster most (0 = off). No star (`STRUCTURE_STAR_TAL`+) goes to the bench this way.
    // 2026-11-19 (the user's rotation templates, docs/lineup-principles.md; "AI lubi obronę na ławkę
    // bo to tanie"): the bench is planned by role, not by the value terms — a guard who shoots or runs
    // the point, a 3&D wing, a big who defends, never two bigs who don't space. Each pick fills the
    // first role the bench still lacks with the best talent that fits the cap (`AI_BENCH_ROLES`, the
    // last that many picks; 0 = off). A filled template hands the pick back to the planner.
    if (AI_BENCH_ROLES > 0 && slots <= AI_BENCH_ROLES && roster.length >= 5) {
      const starters = new Set(Object.values(readStructure(roster).starters).filter(Boolean).map((p) => (p as PlayerSpan).id));
      const bench = roster.filter((p) => !starters.has(p.id));
      const guard = (p: PlayerSpan) => (p.primaryPosition === 'PG' || p.primaryPosition === 'SG') && (isCreator(p) || isPlusShooter(p));
      const wing = (p: PlayerSpan) => (p.primaryPosition === 'SG' || p.primaryPosition === 'SF') && computeDefensiveTalent(p) >= AI_BENCH_ROLE_D && teamSpacingValue(p) >= 55;
      const bigNoSpace = (p: PlayerSpan) => (p.primaryPosition === 'PF' || p.primaryPosition === 'C') && teamSpacingValue(p) < 30;
      const big = (p: PlayerSpan) => (p.primaryPosition === 'PF' || p.primaryPosition === 'C') && computeDefensiveTalent(p) >= AI_BENCH_ROLE_D && !(bigNoSpace(p) && bench.some(bigNoSpace));
      // `AI_BENCH_SCORER`: a fourth job, a reserve who scores (O-TAL 65+) — the Microwave of the unit.
      const roles = [guard, wing, big].filter((r) => !bench.some(r));
      const room = capLimit - spent - (slots - 1) * AI_BENCH_RESERVE;
      const taken = new Set(roster.map((r) => normalizePlayerName(r.playerName)));
      for (const role of roles) {
        const pick = available
          .filter((p) => role(p) && effectiveTalent(p) >= AI_BENCH_ROLE_MINTAL && (AI_PLAN.benchOCost === 0 || computeOffensiveTalent(p) >= AI_PLAN.benchMinO) && !taken.has(normalizePlayerName(p.playerName)) && p.fga <= room && effectiveTalent(p) < STRUCTURE_STAR_TAL
            && (!structureHoles || (canStillComplete([...roster, p], rosterSize, capLimit - spent - p.fga) && keepsRoles(roster, p))))
          .sort((a, b) => effectiveTalent(b) - effectiveTalent(a))[0];
        // 2026-12-10 (`AI_BENCH_ROLE_GAP`, measurement; the user: Phil Chenier 1973-75, TAL 71 at 20.5 shots, taken as the 3-and-D
        // wing with Erving 81 and Hamilton 79 on the board): a role pick this many TAL under the best affordable reserve on the
        // board is no bargain — the planner takes the pick instead (0 = the role always picks).
        if (pick && AI_BENCH_ROLE_GAP > 0) {
          const bestTal = available.filter((p) => p.fga <= room && effectiveTalent(p) < STRUCTURE_STAR_TAL && !taken.has(normalizePlayerName(p.playerName))).reduce((m, p) => Math.max(m, effectiveTalent(p)), 0);
          if (bestTal - effectiveTalent(pick) > AI_BENCH_ROLE_GAP) continue;
        }
        if (pick) return pick;
      }
    }
    // 2026-11-05, the user ("KD czy Nash z ławki nieakceptowalne"): in the structured test a player's
    // window goes where his roster has room — a window whose own position is still open, within
    // `WINDOW_EQUAL.within` TAL of his best legal one, beats one at a filled spot (Durant's SF years
    // when the four is taken).
    const openSlots = structureHoles ? new Set(STARTER_SLOTS.filter((slot) => !readStructure(roster).starters[slot])) : new Set<Position>();
    const spansByName = new Map<string, (typeof scoredBySpan)[number][]>();
    if (structureHoles) for (const entry of scoredBySpan) {
      const k = normalizePlayerName(entry.player.playerName);
      spansByName.set(k, [...(spansByName.get(k) ?? []), entry]);
    }
    const fullBoard = scored.map((entry) => {
      if (!structureHoles || openSlots.has(entry.player.primaryPosition)) return entry.player;
      const alts = spansByName.get(normalizePlayerName(entry.player.playerName)) ?? [];
      const top = Math.max(...alts.map((a) => a.talent));
      const fit = alts.filter((a) => openSlots.has(a.player.primaryPosition) && a.talent >= top - WINDOW_EQUAL.within).sort((a, b) => b.talent - a.talent)[0];
      return fit ? fit.player : entry.player;
    });
    // 2026-11-05, the user ("błędy struktury najbardziej psują immersję"): in the structured test a
    // drafted starter keeps his job — a better player at his position is off this team's board, since
    // the reading would start him and push the starter to a one-position backup spot (Mario Chalmers,
    // then Walt Frazier at the point; Jon Barry at the two). Off only if nobody else is left.
    const lockedStarters = structureHoles ? readStructure(roster).starters : {};
    const unlocked = fullBoard.filter((p) => {
      // A guard who can't shoot has no place at the point or the two; with no other shape to play he
      // is glue at best (Tony Allen, Penny 1998-00 drafted to start, left there or as dear glue).
      const guard = p.primaryPosition === 'PG' || p.primaryPosition === 'SG';
      if (structureHoles && guard && !playsGuard(p) && backupOptions(p).length === 0 && p.fga > STRUCTURE.glueFga) return false;
      const starter = lockedStarters[p.primaryPosition];
      // A big who can't shoot would start beside a non-shooting big at the other spot: off the
      // board (the user: one of the two is some threat from the midrange; Shaq beside Bobby Jones).
      const bigSpot = p.primaryPosition === 'PF' ? 'C' : p.primaryPosition === 'C' ? 'PF' : null;
      const partner = bigSpot ? lockedStarters[bigSpot] : undefined;
      if (structureHoles && !starter && partner && !bigThreat(partner) && !bigThreat(p) && p.fga > STRUCTURE.glueFga) return false;
      // 2026-11-05, the user ("pojedynczy Prigioni i tego typu śmiecie, jeszcze do eliminacji"): a
      // rotation player is `STRUCTURE.minRotationTal`+; under it only as glue (no minutes).
      if (structureHoles && effectiveTalent(p) < STRUCTURE.minRotationTal && p.fga > STRUCTURE.glueFga) return false;
      // A real-life bench player (Michael Cooper 1985-87: 7% of games started) would start at an
      // empty spot: off the board until a starter holds it.
      if (structureHoles && !starter && !startedIrl(p) && p.fga > STRUCTURE.glueFga) return false;
      // A star at a filled spot would come off the bench: off the board too.
      // 2026-11-19 (the user: Barkley prime, Grant Hill, Bobby Jones never drafted — every team had a
      // four by round three): a player clearly better than the starter at his spot (`AI_STAR_SWAP` TAL+)
      // takes the job; the starter becomes his backup, so the star still starts.
            return !starter || (effectiveTalent(p) <= effectiveTalent(starter) && effectiveTalent(p) < STRUCTURE_STAR_TAL);
    });
    const board = unlocked.length > 0 ? unlocked : fullBoard;
    // 2026-11-05, the user ("Czy AI nie mogą sobie z góry zaplanować salary glue? Jest więcej niż 16
    // tanich zapychaczy" — 126 players have a 3-shot window): in the structured test the glue is
    // planned from the start — the board's best cheap player stands in for it while the other
    // slots are planned on the cap less his shots, and he is only taken with the last pick.
    const glue =
      AI_PLAN.reserveGlue && slots >= 2 && !roster.some((p) => p.fga <= AI_PLAN.reserveGlueFga) && capLimit - spent - (slots - 1) * LOOKAHEAD_MIN_FILL_FGA * 2 < AI_GLUE_SLACK
        ? [...board].filter((p) => p.fga <= AI_PLAN.reserveGlueFga).sort((a, b) => effectiveTalent(b) - effectiveTalent(a))[0]
        : undefined;
    // The structured test's last pick: with the shape already whole but for the glue, the glue is a
    // 3-shot player, not a fourth backup (Satoranský 4.1, Crowder 4.3, Boucher 5.9 came that way).
    // The last pick: the player who leaves the fewest breaks in the shape, the best of those
    // (Detroit left C uncovered with Chris Andersen on the board; the cheap 3-shot glue rule before
    // only fired when the glue alone closed every hole).
    if (structureHoles && slots === 1) {
      // Among equal breaks, a player the filters above allow comes first (Prigioni as the last backup).
      const allowed = new Set(unlocked.map((p) => p.id));
      let best: { p: PlayerSpan; breaks: number; off: number; tal: number } | null = null;
      for (const p of fullBoard) {
        const breaks = readStructure([...roster, p]).problems.length;
        const off = allowed.has(p.id) ? 0 : 1;
        const tal = effectiveTalent(p);
        if (!best || breaks < best.breaks || (breaks === best.breaks && (off < best.off || (off === best.off && tal > best.tal)))) best = { p, breaks, off, tal };
      }
      // 2026-11-19 (the user: "AI powinno wybierać ławkę mądrze"; scripts/_leftover.ts: a swap of the
      // last pick for an undrafted player in the cap gained 1.6 Overall a team — Aşık 42 for DeAndre
      // Jordan 77 with 6 shots left): among the players who leave the fewest breaks and fit the cap,
      // the one the team score rates highest, not the best talent of the cheapest.
      if (best) return best.p;
    }
    planWindows = AI_PLAN_WIN ? new Map() : null;
    if (planWindows) for (const e of scoredBySpan) { const k = normalizePlayerName(e.player.playerName); planWindows.set(k, [...(planWindows.get(k) ?? []), e.player]); }
    const full = () => planPick(roster, board, capLimit - spent, slots, ruleset?.planTeam, ruleset?.planClaims, ruleset?.boardSeed, undefined, ruleset?.forecast);
    let planned = glue
      ? planPick([...roster, glue], board.filter((p) => p.id !== glue.id), capLimit - spent - glue.fga, slots - 1, ruleset?.planTeam, ruleset?.planClaims, ruleset?.boardSeed, roster, ruleset?.forecast)
      : full();
    // The user ("Jeśli drużyna z góry wie że ma brak, niech zaplanuje drużynę bez kleja"): a plan that
    // still leaves a hole with the glue set aside is weighed against one that uses all nine slots.
    if (glue && planned && structureHoles && structureHoles([...roster, glue, ...planned.plan]) > 0) {
      const open = full();
      if (open && open.score > planned.score) planned = open;
    }
    // 2026-11-05, the user ("Gracze zbliżeni do siebie TAL mogliby rozwiązać problem?"): among players
    // within `AI_PLAN.nearTal` TAL of the planned pick and at most `AI_PLAN.nearFga` shots dearer, the
    // one who leaves the roster more ways to cover the five goes — Brent Barry (SG only) over a SG/SF
    // of his level was the commonest start of an open spot.
    if (planned && structureHoles && AI_PLAN.nearTal > 0) {
      const base = planned.pick;
      const reading = readStructure(roster);
      const covered = new Set(reading.backups.flatMap((b) => b.pair));
      const flexibility = (p: PlayerSpan) => {
        const starts = !reading.starters[p.primaryPosition];
        if (starts) return 10;
        const opts = pairsFor(p);
        const fills = STARTER_SLOTS.filter((slot) => !covered.has(slot) && (opts.some((pair) => pair.includes(slot)) || p.primaryPosition === slot)).length;
        return fills * 2 + (opts.length > 0 ? 1 : 0);
      };
      const near = board.filter(
        (p) => Math.abs(effectiveTalent(p) - effectiveTalent(base)) <= AI_PLAN.nearTal && p.fga <= base.fga + AI_PLAN.nearFga && canStillComplete([...roster, p], rosterSize, capLimit - spent - p.fga) && keepsRoles(roster, p),
      );
      const better = near.filter((p) => flexibility(p) > flexibility(base)).sort((a, b) => flexibility(b) - flexibility(a) || effectiveTalent(b) - effectiveTalent(a))[0];
      if (better) planned = { ...planned, pick: better };
    }
    // 2026-11-21 (the user: Shaq at pick 20 in the normal draft; 9-16 unplanned): in the first
    // `AI_LEGEND_ROUNDS` picks a greatest-peak legend at least as good as the planned pick goes first —
    // the plan prefers stars that fit it, and the legend would fall past every team (0 = off).
    if (planned && roster.length < AI_LEGEND_ROUNDS) {
      const legend = board
        .filter((p) => GREATEST_PEAK_TIER_BY_NAME.has(normalizePlayerName(p.playerName)) && effectiveTalent(p) >= effectiveTalent(planned!.pick) && p.fga <= capLimit - spent)
        .sort((a, b) => effectiveTalent(b) - effectiveTalent(a) || greatestPeakTierBonus(b) - greatestPeakTierBonus(a))[0];
      if (legend && legend.id !== planned.pick.id && (!structureHoles || keepsRoles(roster, legend))) planned = { ...planned, pick: legend };
    }
    // 2026-11-21 (the user: "Blaylocków itd" — Oscar, Westbrook, Harden, McGrady, Barkley, Malone at TAL
    // 91-92 undrafted through round five in every draft while TAL 75-85 role players went): in the first
    // `AI_STAR_GAP.rounds` picks a player of `AI_STAR_GAP.tal`+ TAL who is `AI_STAR_GAP.gap`+ above the
    // planned pick goes instead, when the roster keeps its roles (0 = off).
    if (planned && AI_STAR_GAP.gap > 0 && roster.length < AI_STAR_GAP.rounds) {
      const star = board
        // A ball-dominant star only where nobody holds the ball yet — a second one broke rosters (Overall
        // 81.8 -> 80.7, worst tenth 77.5 -> 71.1).
        .filter((p) => !((dataUsageDemand(p) ?? 0.3) >= 0.5 && roster.some((r) => (dataUsageDemand(r) ?? 0.3) >= 0.5)))
        .filter((p) => effectiveTalent(p) >= AI_STAR_GAP.tal && effectiveTalent(p) >= effectiveTalent(planned!.pick) + AI_STAR_GAP.gap && p.fga <= capLimit - spent && topFiveFgaLegal(currentFgas, p.fga, capLimit))
        .sort((a, b) => effectiveTalent(b) - effectiveTalent(a))[0];
      if (star && (!structureHoles || (keepsRoles(roster, star) && canStillComplete([...roster, star], rosterSize, capLimit - spent - star.fga)))) planned = { ...planned, pick: star };
    }
    // No planned player keeps the shape reachable (the plan itself has a hole): the best player on
    // the board who does, before any pick that breaks it.
    if (planned && structureHoles && !(canStillComplete([...roster, planned.pick], rosterSize, capLimit - spent - planned.pick.fga) && keepsRoles(roster, planned.pick))) {
      const keeps = board.find((p) => canStillComplete([...roster, p], rosterSize, capLimit - spent - p.fga) && keepsRoles(roster, p));
      if (keeps) return keeps;
    }
    // 2026-11-05, the user ("LeBron w pierwszym drafcie spadł na 10 pick XD"): the plan's cap
    // efficiency never passes a Legend/GOAT (`STAR_GUARD.minTal`+) who is `STAR_GUARD.gap`+ TAL over
    // the planned pick — LeBron 2012-14 (104, ~20 FGA) went behind Kawhi (98, 16.5).
    if (planned && structureHoles) {
      const star = board.reduce<PlayerSpan | null>((best, p) => (!best || effectiveTalent(p) > effectiveTalent(best) ? p : best), null);
      if (
        star &&
        effectiveTalent(star) >= STAR_GUARD.minTal &&
        effectiveTalent(star) - effectiveTalent(planned.pick) >= STAR_GUARD.gap &&
        canStillComplete([...roster, star], rosterSize, capLimit - spent - star.fga)
      )
        return star;
    }
    // `AI_DOM_GUARD2`: the dominance check of `planPick` over the whole board — a backup at a held spot (Jason Kidd beside a
    // starting point guard) is off the structured board, so Walt Frazier went at #58 with Kidd 2002-04 left.
    if (planned && AI_DOM_GUARD2) {
      const p0 = planned.pick;
      const room = capLimit - spent - (slots - 1) * LOOKAHEAD_MIN_FILL_FGA;
      const better = available
        .filter((q) => q.primaryPosition === p0.primaryPosition && normalizePlayerName(q.playerName) !== normalizePlayerName(p0.playerName) && effectiveTalent(q) >= effectiveTalent(p0) + AI_DOM_TAL && q.fga <= p0.fga + AI_DOM_FGA && q.fga <= room
          && computeDefensiveTalent(q) >= computeDefensiveTalent(p0) - 3 && computeSpacing(q) >= computeSpacing(p0) - 5 && topFiveFgaLegal(currentFgas, q.fga, capLimit)
          && (!structureHoles || canStillComplete([...roster, q], rosterSize, capLimit - spent - q.fga)))
        .sort((a, b) => effectiveTalent(b) - effectiveTalent(a))[0];
      if (envVar('AI_DOM_DBG')) console.log(`[dom2] ${p0.playerName} ${p0.spanLabel} -> ${better ? better.playerName + ' ' + better.spanLabel : '-'}`);
      if (better) return better;
    }
    if (planned) return planned.pick;
  }
  const lotteryPoolSize = roster.length === 0 ? FIRST_PICK_LOTTERY_POOL : LOTTERY_POOL;
  const top = lotteryCandidates.slice(0, Math.min(lotteryPoolSize, lotteryCandidates.length));
  const weights = lotteryWeights(top.length);
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  let roll = rng() * totalWeight;
  const rolledFrom = roll;
  let chosenIndex = 0;
  for (let i = 0; i < top.length; i++) {
    roll -= weights[i];
    if (roll <= 0) { chosenIndex = i; break; }
  }
  if (aiDraftDebug) {
    logDraftDebug(roster, pickNumber, top, weights, rolledFrom, totalWeight, chosenIndex);
  }
  const normal = top[chosenIndex].player;
  // 2026-11-04: a fallen star comes in at the window the board chose for him (`uniqueRankedPlayers`
  // — cheaper within `WINDOW_EQUAL`), not at his peak: taken by `effectiveTalent` below, every
  // fallen Shaq was 1999-01.
  const windowByName = new Map(scored.map((entry) => [normalizePlayerName(entry.player.playerName), entry.player]));
  const fallenWindows = [...new Map(fallen.map((p) => [normalizePlayerName(p.playerName), windowByName.get(normalizePlayerName(p.playerName)) ?? p])).values()];
  if (fallenWindows.length === 0 || fallenWindows.some((p) => p.playerName === normal.playerName)) return normal;
  // A fallen star comes in only if he fits (2026-10-29, the user: "ma brać gwiazdy które pasują,
  // nic na siłę"): his team, completed with the best affordable players left, scores within
  // `fallFitMargin` of the normal pick's; of several, the one whose team scores best.
  if (!teamScorer) return normal;
  const byTalent = available.filter((p) => isDraftableDurability(p)).sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
  const teamWith = (p: PlayerSpan) => teamScorer!(completeRosterGreedy([...roster, p], byTalent, capLimit - spent - p.fga, rosterSize - roster.length - 1));
  const best = fallenWindows
    .sort((a, b) => effectiveTalent(b) - effectiveTalent(a))
    .slice(0, FALL_NET_CHECKED)
    .map((p) => ({ p, score: teamWith(p) }))
    .sort((a, b) => b.score - a.score)[0];
  return best.score >= teamWith(normal) - AI_STAR_RULES.fallFitMargin ? best.p : normal;
}
