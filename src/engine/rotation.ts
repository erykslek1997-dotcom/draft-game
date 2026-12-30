import { envVar } from './env';
import { isTwilightWindow } from './veteran';
import type { PlayerSpan, Position } from '../data/schema';
import { positionCompetence, positionCompetenceScore, realSecondaryPositions } from './positionCompetence';
import { ballShare } from './ballHandling';
import { getHeightInches } from '../data/heightLookup';
import { STARTER_SLOTS, positionFitMultiplier, isPositionEligible, isRealPositionFit, isUpwardSlide, hardLockedPosition } from './positions';
// 2026-08-19: `computeTalent` import replaced with `effectiveTalent` (grades.ts) throughout —
// every real starter/backup assignment decision here now uses the same tier-capped number
// `aiDrafter.ts` and the displayed badge already use, closing a real raw-vs-display gap (see
// `effectiveTalent`'s own docstring for the full "why").
import { maxSustainableMinutes } from './durability';
import { allocateMinutes, BENCH_MINUTES_CAP, SIXTH_MAN_MINUTES_CAP } from './minuteAllocation';
import { STARTER_STANDARD_TAL, isJustifiedRoleStarter, isStopperOnlyStarter } from './starterStandard';
import { overallTierForSpan, effectiveTalent, spacesTheFloor } from './grades';
import { computeOffensiveTalent, computeDefensiveTalent } from './talent';
import { tierContextWithSixthMan } from './sixthMan';
import { primeOf } from './prime';
import { cardTierMinutesCap, minuteProfileForSpan, playableMinutesCap, MINUTES_CAP_TOLERANCE, OVERRUN_BANDS } from './rotationRoleMinutes';
import { teamSpacingValue } from './midrangeGravity';
import { playmakingScoreForPlayer } from './playmakingLookup';
import type { Rotation, SlotAssignment, Team } from './types';
import { optimizeDepthChart } from './depthChart';

export const GAME_MINUTES = 48;
/** Exported so `scoring.ts`'s Curry spacing floor can treat a normal starter workload as "fully
 * playing," rather than measuring against the unrealistic 48-minute ceiling nobody actually
 * reaches. */
export const STARTER_MINUTES = 36;
/** No NBA player realistically plays a full 48 minutes — this is the ceiling for any single
 * player at a single slot, starter or backup, even in a "no realistic backup" fallback. */
export const MAX_MINUTES_PER_PLAYER = 40;
/** A real bench player realistically covers at most a couple of positions in one game, not four or five. */
const MAX_DISTINCT_BACKUP_SLOTS = 2;
/** A backup stint below this reads as noise (`mergeTinyBackupSlivers`). */
const MIN_USEFUL_BENCH_MINUTES = 8;


/** 2026-08-07, user's explicit rule — see `valueFor`'s use below.
 * 2026-08-15 CRITICAL FIX, same-day regression from the Sixth Man fix just above this file's own
 * history: `belowStarterTier` used to check the RAW `overallTier(computeTalent(player))`
 * (grades.ts), which — per that function's own documented behavior — "never actually returns"
 * 'GOAT' (a display-only tier only `overallTierForSpan`'s per-span upgrade can produce). Switching
 * to the span-aware `overallTierForSpan` to fix Sixth Man immediately exposed that this set was
 * never updated for the one tier ABOVE 'Legend' — Jordan 1990-92 (TAL98, GOAT) and Curry
 * 2014-16 (TAL97, GOAT) both got silently zeroed out of `bestPrimaryAssignment` entirely and
 * benched, despite being the highest-TAL players on their own rosters. 'GOAT' added — it was
 * always meant to mean "even better than Legend," never "ineligible to start." */
const STARTER_ELIGIBLE_TIERS = new Set(['GOAT', 'Legend', 'MVP', 'All-NBA', 'All-star', 'Starter']);

function emptySlots(): Record<Position, SlotAssignment[]> {
  const slots = {} as Record<Position, SlotAssignment[]>;
  for (const slot of STARTER_SLOTS) slots[slot] = [];
  return slots;
}

/**
 * Exact best assignment of primary starters (36 min each): with only 5 slots and at most
 * 9 players, a full search over every way to assign 5 distinct players to the 5 slots is
 * cheap (well under 9*8*7*6*5 = 15,120 leaves) and guarantees the true best total score —
 * no heuristic (even a good one like most-constrained-slot-first) can fully avoid the
 * occasional case where committing a strong player to a slot they merely fit well strands
 * a later slot with nobody eligible left for it, even though a better global arrangement
 * existed. Backtracking search sidesteps that entirely.
 *
 * Every slot also has an explicit "leave it empty" branch, not just "assign whoever's left" —
 * without it, a roster with fewer than 5 players (e.g. an in-progress draft, 1-4 players in)
 * would force its players into whichever slots the search reaches first in iteration order
 * (PG, then SG, ...) regardless of real fit, and could never even complete the recursion to
 * register a scored candidate at all once it ran out of players before reaching the 5th slot
 * — silently returning an empty assignment instead of the best partial one.
 */
/**
 * 2026-08-06, user-reported (playtest: centers visibly starting at PF instead of a real, on-
 * roster PF). Root-caused, not guessed (`scripts/checkPfDeficitRoot.ts`): it wasn't a drafting
 * or database-scarcity problem — most affected teams (46 of 68 measured cases) HAD a real PF-fit
 * player on the roster the whole time. The actual cause is `bestPrimaryAssignment`'s own exact
 * search: it maximizes total score using the SHARED `positionFitMultiplier` (0.75 for the
 * generic "one spot away" fallback), which is steep enough to matter for backups but not steep
 * enough to stop a redundant elite big from outscoring a genuinely-fitting bench role player —
 * e.g. a Hall-of-Fame center (TAL~85) at PF via the 0.75 fallback (score 63.75) beats a real-fit
 * journeyman PF (TAL~35) at the natural 1.0 (score 35), even though the fit is worse. That's a
 * reasonable trade for a BACKUP fill (see `positionFitMultiplier`'s own docstring — "someone
 * stretched a position is more realistic than nobody there"), but wrong for the primary STARTER,
 * which is what's actually visible and what the user's "not just the best players" fit-first
 * design goal is about.
 *
 * Scoped narrowly: only this search's own value function uses the steeper fallback penalty —
 * `positionFitMultiplier` itself (shared by backup-fill, the judge's fit scoring, and
 * `aiDrafter.ts`'s need assessment) is completely untouched, so nothing downstream of THIS
 * function's actual output changes except "who ends up starting where," which should only ever
 * get MORE realistic, never less.
 *
 * 2026-08-07 follow-up, same user-reported pattern as `positions.ts`'s `isUpwardSlide` (a real
 * PG/SG sliding out to a bigger slot — Hoiberg starting over a benched Stockton was one of the
 * clearest reported cases — losing to a genuinely worse but naturally-slotted player because the
 * flat 0.2 fallback punished the slide regardless of direction). Split the same way: sliding up
 * (PG→SG→SF→PF→C) is barely a downgrade for a starter search, so it gets real room to let a
 * clearly better player's talent win; sliding down (a big at a guard slot — Gobert/Claxton/
 * Robinson/Mutombo at PF, KCP/Novak/Diaw at PG in the same report) is the actually-unrealistic
 * case the original 0.75→0.2 fix was diagnosed around, so it stays steep — slightly steeper than
 * before, since the old flat 0.2 was itself a compromise between these two now-separated cases.
 *
 * The up value needed a second look after the first pass (0.35) still didn't flip the reported
 * Hoiberg/Stockton case: TAL47*1.0 (Hoiberg, natural SG) beat TAL93*0.35=32.55 (Stockton sliding
 * up to SG) — the user's own word for an up-slide was "free," and a merely-larger-than-before
 * multiplier isn't the same claim as "free" when the talent gap is this wide (Stockton would
 * need a slide multiplier >=0.505 just to break even against Hoiberg's specific number, checked
 * directly rather than assumed). Raised to 0.7 — comfortably clears that break-even point with
 * real margin for a genuine star, while staying below an explicit secondary position (0.9), so a
 * confirmed real secondary still means strictly more than an assumed one-spot-up fallback. Kept
 * as its own local constant, not raised to match `positions.ts`'s `ADJACENT_UP_FALLBACK` (0.85)
 * — that one feeds `isRealPositionFit` (>=0.9 gate) indirectly through `positionFitMultiplier`,
 * where going that high would start counting the fallback itself as "real" fit and reopen the
 * already-fixed "fallback masks the very gap it exists to patch" bug in `aiDrafter.ts`'s
 * `assessNeeds`; `starterFitMultiplier` here is local to this search only, so no such coupling
 * exists and it can be set purely on its own merits.
 *
 * 2026-08-15 follow-up, user-reported (real diagnostics: Chris Mullin TAL70 sliding up SF->PF
 * beat Dāvis Bertāns TAL50, a real-fit native PF, entirely burying him at 0 minutes; same shape
 * with Mike Miller TAL66 over P.J. Tucker TAL45). The flat 0.7 up-slide multiplier was tuned
 * specifically against the Stockton/Hoiberg gap (TAL90 vs TAL50, a genuine star) and works
 * correctly there — but the SAME flat multiplier also lets a merely-good off-position player
 * (TAL70, nowhere near a real star) beat a weak-but-real specialist, which was never the intent
 * ("a genuine talent gap should still win," not "any positive talent gap should win"). Split by
 * the sliding candidate's own talent: elite (`STARTER_UP_SLIDE_ELITE_TALENT_FLOOR`, 85 — the same
 * "genuine star, not just good" magnitude this file's neighbors already use, e.g.
 * `aiDrafter.ts`'s various 85-96 elite gates) keeps the original 0.7 that Stockton (TAL~90) needs
 * and comfortably clears; below that floor, the steeper `STARTER_FALLBACK_UP_MULTIPLIER_ORDINARY`
 * applies instead. Solved directly, not guessed: fixing BOTH real cases requires the ordinary
 * multiplier < min(45/70, 50/70) = 0.643 (Tucker/Miller is the tighter constraint); 0.55 leaves
 * real margin below that on both, the same "don't sit right at the edge" philosophy
 * `ELITE_TALENT_FGA_PENALTY_DAMPENING` (aiDrafter.ts) already uses for an analogous problem.
 */
const STARTER_FALLBACK_UP_MULTIPLIER = 0.7;
const STARTER_FALLBACK_UP_MULTIPLIER_ORDINARY = 0.55;
const STARTER_UP_SLIDE_ELITE_TALENT_FLOOR = 85;
const STARTER_FALLBACK_DOWN_MULTIPLIER = 0.12;
const PARTIAL_BIG_DOWN_SHARE = 0.9;
const isBigOneSlotDown = (player: PlayerSpan, slot: Position) => player.primaryPosition === 'C' && slot === 'PF';
/**
 * 2026-08-15, user-reported (real diagnostics: "główny problem to że Duncan gra z ławki" — Tim
 * Duncan 2005-07, TAL89, real EXPLICIT PF secondary, lost the PF starting job to Bobby Jones
 * (TAL81, real primary) by 89*0.9=80.1 vs 81*1.0=81 — a 0.9-point margin, decided almost entirely
 * by the discount itself rather than any real basketball judgment). First tried raising the
 * discount (0.9->0.95); the user's own same-session follow-up asked the sharper question
 * directly — "does a confirmed real secondary even need a penalty at all?" A CONFIRMED,
 * explicitly-tagged secondary position is not the same claim as the fallback cases below (an
 * ASSUMED one-spot slide, no real tag at all) — it's real, validated data saying this player
 * genuinely plays this position too. `aiDrafter.ts`'s own need-assessment (`isRealPositionFit`)
 * already treats primary and secondary as equally "real" with no weight difference at all for
 * depth-counting purposes — this search was the one place still second-guessing confirmed data
 * with an arbitrary discount. Dropped to full parity with primary (1.0): a real secondary now
 * means exactly what the tag claims, no residual penalty for being "merely" secondary.
 */
const NON_NATURAL_PG_STARTER_SHARE = 0.94;
function starterFitMultiplier(player: PlayerSpan, slot: Position): number {
  // Named hard locks (Barkley PF-only, Pierce SF-only — see `positions.ts`) apply here too:
  // this search has its own separate fit function precisely so the visible starting five can be
  // stricter than the general backup-fill fallback, and a hard lock is the strictest case there
  // is — it would defeat the whole point if the starter search alone could still ignore it.
  const lock = hardLockedPosition(player);
  if (lock) return slot === lock ? 1 : 0;
  // 2026-09-25: graded competence (positionCompetence.ts) — a real second position costs a
  // marginal drop, and an adjacent slot only counts when the player can play it in an emergency.
  const competence = positionCompetence(player, slot);
  // 2026-10-01, the user (Ginóbili starting at PG over Chauncey Billups): the point guard spot goes
  // to a natural point guard when the roster has one of similar quality — a non-PG starts there
  // only when he is clearly better (about 6 TAL and up), otherwise he plays his own slot or comes
  // off the bench.
  // 2026-10-01: a real second position reads the continuous fit (positionFitMultiplier). The user
  // ("rozbicie minut na innej pozycji, nie start na niej"): only a 'full' second position starts
  // there as a real fit; a 'partial' one covers a stretch off the bench and starts there only as
  // the same fallback as an emergency fit.
  if (slot === 'PG' && competence === 'full') {
    return positionFitMultiplier(player, slot) * NON_NATURAL_PG_STARTER_SHARE;
  }
  if (competence === 'natural' || competence === 'full') return positionFitMultiplier(player, slot);
  if (competence === 'emergency' || competence === 'partial') {
    // 2026-11-04, the user (San Jose: Bam Adebayo, TAL 83, on the bench while Royce O'Neale, 67,
    // started at the four): a big one slot down — a centre at the four he really can play part of —
    // starts there at `PARTIAL_BIG_DOWN_SHARE` of his fit, not as a far-off-position fallback.
    if (competence === 'partial' && isBigOneSlotDown(player, slot)) return positionFitMultiplier(player, slot) * PARTIAL_BIG_DOWN_SHARE;
    if (!isUpwardSlide(player, slot)) return STARTER_FALLBACK_DOWN_MULTIPLIER;
    return effectiveTalent(player) >= STARTER_UP_SLIDE_ELITE_TALENT_FLOOR
      ? STARTER_FALLBACK_UP_MULTIPLIER
      : STARTER_FALLBACK_UP_MULTIPLIER_ORDINARY;
  }
  return 0;
}

/**
 * Now returns the winning assignment's total value alongside the assignment itself — used by
 * `projectedStarterValue` below (2026-08-07, `aiDrafter.ts`'s rotation-aware drafting), which
 * needs bit-identical scoring (`starterFitMultiplier`, the DNP zeroing, everything) to answer
 * "would this candidate actually start" using the SAME ground truth `autoAssignRotation` itself
 * uses, not an independent approximation that could disagree with what actually happens at
 * rotation-build time.
 */
/**
 * 2026-09-09, user-reported ("gra działa wolno" on the draft): `pickForAi`'s bench rounds
 * (`aiDrafter.ts`, roster size >= 5) call `autoAssignRotation` / `projectedStarterValue` — both
 * of which route through this exact search — 40-80 times per pick (a `playable` scan followed by
 * an overlapping `qualityReserve` re-scan over the same `[...roster, candidate]` rosters).
 * Profiled: `pickForAi` cost jumps ~350ms -> ~2500ms at roster size 5, i.e. this search runs
 * tens of thousands of nodes per call and is re-run for rosters it has already solved verbatim.
 * The result is a pure function of the roster (talent/fit lookups it reads are all individually
 * memoized and stable within a session), so memoize by the roster's id sequence. The returned
 * `assignment` is a fresh object every caller only reads — safe to share. Key is order-sensitive
 * on purpose: a different order is a cache miss that recomputes exactly as before (zero behavior
 * change), and every real repeat (`pickForAi`'s two passes, a display re-render of the same
 * roster) passes the same order.
 */
const bestPrimaryAssignmentCache = new Map<string, { assignment: Partial<Record<Position, PlayerSpan>>; score: number }>();
const BEST_PRIMARY_ASSIGNMENT_CACHE_CAP = 20000;

/** 2026-09-11: exported (was module-private) so `quickDraft.ts`'s Szybka 5 mode can reuse this
 * exact optimal starter-slot search directly — it needs "which of my 5 drafted players fits which
 * slot best" without the minutes-distribution half of `autoAssignRotation` below, which is wrong
 * for a bare 5-man roster (see Best Five's own `lineupTeam` docstring: it "leaves sub-Starter-tier
 * slots empty and overworks the rest" there). Pure export, zero behavior change to any existing
 * caller — the function body is untouched. */
/**
 * 2026-11-04, week 3 (the user: Caruso starting 32 minutes for the league's best team, Smart and
 * Bowen in one five — "gracz jak Caruso nie gra nawet irl w s5"): a starter below `floor` O-TAL is
 * valued down `perPoint` for each point short (at most to `min`), so a five takes a real scorer
 * when the roster has one and two non-scorers start together only when nothing else is there.
 */
const STARTER_OFFENSE_FLOOR = { floor: 50, perPoint: 0.015, min: 0.7 };
/** 2026-11-04, the user (Battier 2008-10 at offense 37 while spacing B+: "kara na atak wchodzi poniżej
 * spacingu B"): a starter whose card reads spacing B or better is exempt; the volume is already in
 * that letter (grades.ts `LOW_VOLUME_SPACING`), so the card and the penalty always agree. */
/** 2026-11-11: a veteran window (`veteran.ts`) starts only when clearly the better option — its
 * starter value is `VETERAN_STARTER_KEEP` of the rest; off the bench he is worth what he is. */
const VETERAN_STARTER_KEEP = 0.95;
const ROT_PIN_FLEX = true;
// 2026-11-27 (the user: "piątka to najlepszych pięciu, pozycje do nich" — Curry, Jordan, Kawhi,
// Magic, Shaq started Mikal Bridges at the four, because the pin held Kawhi at the three and Magic
// could not take it): with `ROT_PIN_ANY` a pinned star may also start at any slot he plays at least
// at the partial line (fit >= 0.92), so the search can move him over for another star.
const ROT_PIN_ANY = true;
function starterOffenseFactor(player: PlayerSpan): number {
  if (spacesTheFloor(player)) return 1;
  const gap = Math.max(0, STARTER_OFFENSE_FLOOR.floor - computeOffensiveTalent(player));
  return Math.max(STARTER_OFFENSE_FLOOR.min, 1 - STARTER_OFFENSE_FLOOR.perPoint * gap);
}

export function bestPrimaryAssignment(
  roster: PlayerSpan[],
): { assignment: Partial<Record<Position, PlayerSpan>>; score: number } {
  const cacheKey = roster.map((p) => p.id).join('|');
  const cached = bestPrimaryAssignmentCache.get(cacheKey);
  if (cached) return cached;

  let best: Partial<Record<Position, PlayerSpan>> = {};
  let bestScore = -Infinity;
  let bestPrimaryMatches = -Infinity;
  const used = new Set<string>();
  const current: Partial<Record<Position, PlayerSpan>> = {};

  // `computeTalent(player) * positionFitMultiplier(player, slot)` depends only on the (player,
  // slot) pair, never on the rest of the partial assignment — so it's constant across every
  // branch of the search below. Precomputed once here (roster.length * STARTER_SLOTS.length
  // calls, at most 45 for a 9-man roster) instead of recomputed at every recursive node: the
  // search visits on the order of tens of thousands of nodes for a 9-player/5-slot tree (see
  // the docstring above), and `computeTalent` is not itself free — it chains through several
  // real-data corrections (DARKO, hidden-value/portability regressions, defensive accolades),
  // each with its own lazily-built cache. Redoing that per node measured at 1.6-2.1s for a
  // single `autoAssignRotation` call once those caches were warm — pure waste, since nothing
  // about the value changes between nodes. This cache is scoped to one `bestPrimaryAssignment`
  // call (module-level state would go stale the moment `computeTalent`'s own inputs change).
  const valueByPlayerSlot = new Map<string, number>();
  // 2026-10-02, the user (MVP Westbrook started at SG beside Mike Conley): the roster's best player
  // starts at his own position; the search places everyone else around him.
  // Every MVP-tier star likewise. Two stars of the same position (Robinson and Wembanyama) are left
  // to the search, which finds the one who can really play next door.
  const isStar = (p: PlayerSpan, index: number) => index === 0 || MUST_START_TIERS.has(overallTierForSpan(tierContextWithSixthMan(p)));
  const ranked = [...roster].sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
  const starsByPosition = new Map<Position, number>();
  ranked.forEach((p, index) => {
    if (isStar(p, index)) starsByPosition.set(p.primaryPosition, (starsByPosition.get(p.primaryPosition) ?? 0) + 1);
  });
  const pinnedIds = new Set<string>();
  ranked.forEach((p, index) => {
    if (!isStar(p, index) || hardLockedPosition(p) || maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER) <= 0) return;
    if ((starsByPosition.get(p.primaryPosition) ?? 0) > 1) return;
    pinnedIds.add(p.id);
  });
  let valueFor = function valueForPlain(player: PlayerSpan, slot: Position): number {
    const key = `${player.id}|${slot}`;
    let v = valueByPlayerSlot.get(key);
    // 2026-11-19 (the user's rotations: Bird to the four so Butler starts at three; "piątka to najlepszych
    // pięciu, pozycje do nich"): with `ROT_PIN_FLEX` a pinned star may also start at a position he
    // plays in full (a real second position), not only his own.
    if (v === undefined && pinnedIds.has(player.id) && slot !== player.primaryPosition && !(ROT_PIN_FLEX && positionCompetence(player, slot) === 'full') && !(ROT_PIN_ANY && positionFitMultiplier(player, slot) >= 0.92)) {
      v = 0;
      valueByPlayerSlot.set(key, v);
    }
    if (v === undefined) {
      // A DNP-tier (durability cap 0) player contributes zero real minutes at ANY slot, no
      // matter how high their TAL — without this check the exact search below would still
      // rank them by pure talent and could hand them a primary slot they can literally never
      // play, wasting it, when a much lower-rated but actually-playable teammate exists.
      // Zeroing their value ties them with "leave this slot empty" (score+0 either way), and
      // since the search tries "skip" before any player, ties resolve to skip — the DNP
      // player is left in the bench pool instead, where the backup-fill loop's own cap check
      // (`minutesUsed < maxSustainableMinutes`, 0 < 0 is false) already correctly excludes
      // them from ever being picked there either.
      // 2026-08-07, user's explicit rule: "Starter" is the FLOOR overall tier that can occupy a
      // starting-five slot at all — Role Player/Bench Warmer/Cigarette Butt tier talent can only
      // ever be a backup, never the primary, regardless of position fit. Zeroed the same way the
      // DNP check above does (ties with "leave this slot empty," and skip wins ties), so a
      // below-tier player never displaces a genuine empty-slot outcome — the bench-fill loop
      // (untouched, no tier gate there) is exactly where this population belongs.
      //
      // 2026-08-15, user-reported (real diagnostic: Dana Barros — a real Sixth Man profile,
      // literally the named example `sixthMan.ts`'s own docstring is motivated by — starting at
      // PG for 36 minutes). Root cause: this used the RAW numeric `overallTier(computeTalent(...))`
      // (grades.ts), which never returns 'Sixth Man' at all — that relabel only exists on the
      // span-aware `overallTierForSpan`/`tierContextWithSixthMan` path (sixthMan.ts), which this
      // exact-search never consulted. So the whole point of the tag — "real offense, not a
      // two-way starting case" — had zero effect on whether the search would start him anyway.
      // Switched to the span-aware version so 'Sixth Man' is excluded from `STARTER_ELIGIBLE_
      // TIERS` exactly like every other below-Starter tier already is.
      //
      // 2026-10-01, the user's starter standard (starterStandard.ts): a role player who both spaces
      // and defends belongs in the five whatever his tier label (Ingles 2017-19 is 'Sixth Man'), and
      // a sub-65 starter who misses the standard is valued down by his gap to it, the same price
      // Offense charges him — Charlie Ward (65) starts over Nate McMillan (61, no spacing), Ingles
      // over Bo Outlaw.
      const talent = effectiveTalent(player);
      const justifiedRole = isJustifiedRoleStarter(player);
      const belowStarterTier = !justifiedRole && !STARTER_ELIGIBLE_TIERS.has(overallTierForSpan(tierContextWithSixthMan(player)));
      const standardGap = talent < STARTER_STANDARD_TAL && !justifiedRole ? STARTER_STANDARD_TAL - talent : 0;
      v =
        maxSustainableMinutes(player, MAX_MINUTES_PER_PLAYER) <= 0 || belowStarterTier
          ? 0
          : Math.max(0, talent - standardGap) * starterFitMultiplier(player, slot) * starterOffenseFactor(player) * (isTwilightWindow(player) ? VETERAN_STARTER_KEEP : 1);
      valueByPlayerSlot.set(key, v);
    }
    return v;
  };

  // Admissible branch-and-bound bound. `slotMax[i]` = the highest value ANY roster player could
  // bring to slot i, ignoring whether they are already used elsewhere — using a player at another
  // slot can only *lower* what is available here, so this never underestimates a real completion.
  // `suffixMax[i]` sums that from slot i to the end: the most additional score any completion from
  // slot i onward could possibly reach. A branch whose running `score + suffixMax[slotIdx]` cannot
  // clear the best complete lineup found so far (by a real margin, not a float ULP) can contain
  // no better *or equal* lineup, so it is pruned — the `primaryMatches` tiebreak at a genuine
  // exact tie is never pruned because the cut is strict-with-margin. Cuts the ~30k-node search
  // for a 9-man roster by roughly an order of magnitude; the returned assignment is identical
  // (2026-09-09, draft-speed pass — profiled `pickForAi` bench rounds at ~2.5s/pick, ~90% of it
  // here).
  const slotMax = STARTER_SLOTS.map((slot) => {
    let m = 0;
    for (const player of roster) {
      const v = valueFor(player, slot);
      if (v > m) m = v;
    }
    return m;
  });
  const suffixMax: number[] = new Array(STARTER_SLOTS.length + 1).fill(0);
  for (let i = STARTER_SLOTS.length - 1; i >= 0; i--) suffixMax[i] = suffixMax[i + 1] + slotMax[i];
  const PRUNE_MARGIN = 1e-6;

  function search(slotIdx: number, score: number, primaryMatches: number) {
    if (bestScore > -Infinity && score + suffixMax[slotIdx] < bestScore - PRUNE_MARGIN) return;
    if (slotIdx === STARTER_SLOTS.length) {
      if (!stopperLineupOk(current)) return;
      // Explicit secondary positions remain full-value, exactly as `starterFitMultiplier`
      // promises. When two complete lineups have IDENTICAL value, however, prefer the one that
      // places more players at their primary position. This is a pure tiebreak, not a secondary-
      // position penalty: Wembanyama(C/PF)+Webber(PF/C) should display as Wemby C / Webber PF,
      // rather than the reversed but numerically identical arrangement determined by iteration
      // order alone.
      if (score > bestScore || (score === bestScore && primaryMatches > bestPrimaryMatches)) {
        bestScore = score;
        bestPrimaryMatches = primaryMatches;
        best = { ...current };
      }
      return;
    }
    const slot = STARTER_SLOTS[slotIdx];

    // Leave this slot unfilled and move on — always explored, so players are only ever
    // assigned where they actually help, never forced into an early slot just because the
    // roster doesn't have enough people to reach the end of the iteration order.
    search(slotIdx + 1, score, primaryMatches);

    for (const player of roster) {
      if (used.has(player.id)) continue;
      used.add(player.id);
      current[slot] = player;
      search(slotIdx + 1, score + valueFor(player, slot), primaryMatches + Number(player.primaryPosition === slot));
      used.delete(player.id);
      delete current[slot];
    }
  }

  search(0, 0, 0);
  // 2026-11-04, the user (Reno: Horry 1997-99 at the four while Marion plays the three and Raja Bell
  // sits; Tucson: Alvin Robertson beside Nash, McHale and Duncan): a five that doesn't space the
  // floor is searched again with each player's spacing worth `SPACING_RESEARCH.perPoint` of TAL (up
  // to `SPACING_RESEARCH.cap`), so whole reshuffles — Marion to the four, Bell to the three — are
  // found, not only same-slot swaps. The new five is kept only when it really spaces better.
  const firstSpacing = lineupSpacingOf(best);
  if (bestScore > -Infinity && firstSpacing < SPACING_RESEARCH.need) {
    const plainValue = valueFor;
    const firstBest = { ...best };
    const firstScore = bestScore;
    valueFor = (player, slot) => {
      const v = plainValue(player, slot);
      return v <= 0 ? 0 : v + SPACING_RESEARCH.perPoint * Math.min(SPACING_RESEARCH.cap, teamSpacingValue(player));
    };
    for (const k of [...Object.keys(best)] as Position[]) delete best[k];
    bestScore = -Infinity;
    bestPrimaryMatches = -Infinity;
    for (let i = 0; i < STARTER_SLOTS.length; i++) {
      let m = 0;
      for (const player of roster) m = Math.max(m, valueFor(player, STARTER_SLOTS[i]));
      slotMax[i] = m;
    }
    for (let i = STARTER_SLOTS.length - 1; i >= 0; i--) suffixMax[i] = suffixMax[i + 1] + slotMax[i];
    search(0, 0, 0);
    valueFor = plainValue;
    if (lineupSpacingOf(best) < firstSpacing + SPACING_RESEARCH.minGain) {
      best = firstBest;
      bestScore = firstScore;
    } else {
      bestScore = STARTER_SLOTS.reduce((sum, slot) => sum + (best[slot] ? valueFor(best[slot]!, slot) : 0), 0);
    }
  }
  const swapped = bestScore === -Infinity ? null : spacingAwareStarterSwaps(best, roster, valueFor);
  const searched = swapped ?? { assignment: best, score: bestScore === -Infinity ? 0 : bestScore };
  const result = comboGuardAtTwo(forceStarsIntoLineup(searched, roster, valueFor), valueFor);
  if (bestPrimaryAssignmentCache.size >= BEST_PRIMARY_ASSIGNMENT_CACHE_CAP) bestPrimaryAssignmentCache.clear();
  bestPrimaryAssignmentCache.set(cacheKey, result);
  return result;
}

/**
 * 2026-09-30, engine calibration session 5 (the user, on San Diego starting Amen Thompson — spacing
 * 0 — ahead of Danny Green — 85 — next to Westbrook, Kawhi, Mobley and David Robinson): the search
 * above ranks starters by talent x position fit alone. A five that needs shooting (average team
 * spacing under `SWAP_SPACING_NEED`) now swaps a starter for a bench player at the same slot
 * when the talent given up is at most `SWAP_MAX_TALENT_LOSS` and the five's average spacing gains
 * at least `SWAP_MIN_SPACING_GAIN`. One swap per slot, the largest spacing gain first.
 */
const SWAP_SPACING_NEED = 60;
/**
 * 2026-11-11 (the user: a defender "bez rzutu" belongs in the five "jeśli nie niszczy spacingu
 * drużyny"): a starter let in only by the stopper path (`isStopperOnlyStarter`, below the Starter
 * tier) needs the whole five to average `STOPPER_LINEUP_SPACING` (60, the user) spacing with him in it.
 */
const STOPPER_LINEUP_SPACING = 60;
function stopperLineupOk(lineup: Partial<Record<Position, PlayerSpan>>): boolean {
  const five = STARTER_SLOTS.map((slot) => lineup[slot]).filter((p): p is PlayerSpan => p !== undefined);
  const stoppers = five.filter((p) => isStopperOnlyStarter(p) && !STARTER_ELIGIBLE_TIERS.has(overallTierForSpan(tierContextWithSixthMan(p))));
  if (!stoppers.length) return true;
  return lineupSpacingOf(lineup) >= STOPPER_LINEUP_SPACING;
}
const SPACING_RESEARCH = { need: 55, perPoint: 0.12, cap: 75, minGain: 5 };
function lineupSpacingOf(lineup: Partial<Record<Position, PlayerSpan>>): number {
  const five = STARTER_SLOTS.map((slot) => lineup[slot]).filter((p): p is PlayerSpan => p !== undefined);
  return five.length === 0 ? 0 : five.reduce((sum, p) => sum + teamSpacingValue(p), 0) / five.length;
}
const SWAP_MAX_TALENT_LOSS = 5;
const SWAP_MIN_SPACING_GAIN = 8;
function spacingAwareStarterSwaps(
  best: Partial<Record<Position, PlayerSpan>>,
  roster: PlayerSpan[],
  valueFor: (player: PlayerSpan, slot: Position) => number,
): { assignment: Partial<Record<Position, PlayerSpan>>; score: number } | null {
  const lineup = { ...best };
  const lineupSpacing = () => {
    const five = STARTER_SLOTS.map((slot) => lineup[slot]).filter((p): p is PlayerSpan => p !== undefined);
    return five.length === 0 ? 0 : five.reduce((sum, p) => sum + teamSpacingValue(p), 0) / five.length;
  };
  let changed = false;
  for (let pass = 0; pass < STARTER_SLOTS.length; pass++) {
    const base = lineupSpacing();
    if (base >= SWAP_SPACING_NEED) break;
    const inLineup = new Set(STARTER_SLOTS.map((slot) => lineup[slot]?.id).filter(Boolean));
    let bestSwap: { slot: Position; player: PlayerSpan; gain: number } | null = null;
    for (const slot of STARTER_SLOTS) {
      const incumbent = lineup[slot];
      if (!incumbent) continue;
      for (const candidate of roster) {
        if (inLineup.has(candidate.id)) continue;
        const candidateValue = valueFor(candidate, slot);
        if (candidateValue <= 0 || valueFor(incumbent, slot) - candidateValue > SWAP_MAX_TALENT_LOSS) continue;
        const gain = (teamSpacingValue(candidate) - teamSpacingValue(incumbent)) / STARTER_SLOTS.length;
        if (gain >= SWAP_MIN_SPACING_GAIN && (!bestSwap || gain > bestSwap.gain)) bestSwap = { slot, player: candidate, gain };
      }
    }
    if (!bestSwap) break;
    lineup[bestSwap.slot] = bestSwap.player;
    changed = true;
  }
  if (!changed) return null;
  const score = STARTER_SLOTS.reduce((sum, slot) => sum + (lineup[slot] ? valueFor(lineup[slot]!, slot) : 0), 0);
  return { assignment: lineup, score };
}

/**
 * 2026-10-29, the user (Harden at the point beside Jason Kidd; "the same goes for SGA — both play
 * PG or SG beside a point guard who does not need the ball", "add a height condition"): a guard
 * who has the ball (Harden, SGA, Luka, Booker) starts at the two when the other starting guard is a
 * point guard who needs it less. Both must play the swapped spot (`COMBO_GUARD_SWAP` scores), the
 * star must have a two's height (6'4") and be no shorter than the point guard, and the point guard
 * holds the ball at most `maxPointShare` of his floor time and `minGap` less than the star
 * (`ballShare`, ballHandling.ts). A label and matchup change: the five's value barely moves.
 */
const COMBO_GUARD_SWAP = { starAtSg: 0.9, pointAtPg: 0.47, minStarInches: 76, maxPointShare: 0.2, minGap: 0.05, organiserPlaymaking: 90, organiserFga: 17 };
function comboGuardAtTwo(
  searched: { assignment: Partial<Record<Position, PlayerSpan>>; score: number },
  valueFor: (player: PlayerSpan, slot: Position) => number,
): { assignment: Partial<Record<Position, PlayerSpan>>; score: number } {
  const star = searched.assignment.PG;
  const point = searched.assignment.SG;
  if (!star || !point) return searched;
  // 2026-11-04, the user (Norfolk: Haliburton at the two while Charlie Ward ran the point): two
  // point guards — the five's real organiser runs the point and the other one plays the two.
  const organises = (p: PlayerSpan) => (playmakingScoreForPlayer(p) ?? 0) >= COMBO_GUARD_SWAP.organiserPlaymaking && p.fga < COMBO_GUARD_SWAP.organiserFga;
  if (
    point.primaryPosition === 'PG' &&
    organises(point) &&
    !organises(star) &&
    (playmakingScoreForPlayer(point) ?? 0) > (playmakingScoreForPlayer(star) ?? 0) &&
    positionCompetenceScore(star, 'SG') >= COMBO_GUARD_SWAP.pointAtPg
  ) {
    const assignment = { ...searched.assignment, PG: point, SG: star };
    return { assignment, score: STARTER_SLOTS.reduce((sum, slot) => sum + (assignment[slot] ? valueFor(assignment[slot]!, slot) : 0), 0) };
  }
  if (positionCompetenceScore(star, 'SG') < COMBO_GUARD_SWAP.starAtSg || positionCompetenceScore(point, 'PG') < COMBO_GUARD_SWAP.pointAtPg) return searched;
  const starHeight = getHeightInches(star.playerName);
  const pointHeight = getHeightInches(point.playerName);
  if (starHeight === undefined || starHeight < COMBO_GUARD_SWAP.minStarInches || (pointHeight !== undefined && pointHeight > starHeight)) return searched;
  // 2026-11-04, the user (Luka 2024-26 at the point, Terry Porter at the two; Haliburton at the two
  // beside Charlie Ward): beside another point guard, the one who holds the ball more and plays the
  // two better goes there — unless he is the five's real organiser (playmaking
  // `COMBO_GUARD_SWAP.organiserPlaymaking`+ on under `COMBO_GUARD_SWAP.organiserFga` shots).
  const organiser = (playmakingScoreForPlayer(star) ?? 0) >= COMBO_GUARD_SWAP.organiserPlaymaking && star.fga < COMBO_GUARD_SWAP.organiserFga;
  if (organiser) return searched;
  const clearGap = ballShare(point) <= COMBO_GUARD_SWAP.maxPointShare && ballShare(star) - ballShare(point) >= COMBO_GUARD_SWAP.minGap;
  const betterTwo = ballShare(star) >= ballShare(point) && positionCompetenceScore(star, 'SG') > positionCompetenceScore(point, 'SG');
  if (!clearGap && !betterTwo) return searched;
  const assignment = { ...searched.assignment, PG: point, SG: star };
  const score = STARTER_SLOTS.reduce((sum, slot) => sum + (assignment[slot] ? valueFor(assignment[slot]!, slot) : 0), 0);
  return { assignment, score };
}

/**
 * 2026-10-01, the user ("David Robinson nie może wchodzić z ławki, forsowanie greatest peak i mvp do
 * starting 5"): a GOAT / Legend / MVP-tier player always starts. If the search left one on
 * the bench (two such centres, say), he takes the slot he plays that costs the lineup least,
 * displacing a lesser starter; with no such slot he starts at the neighbouring position anyway
 * (Robinson at PF beside another centre) — the one exception to "a classic centre can't play the
 * four", which the minute solver honours for a starter's home slot (minuteAllocation.ts).
 */
const MUST_START_TIERS = new Set(['GOAT', 'Legend', 'MVP']);
/** How the rotation score reads a must-start star placed at a neighbouring position he can't
 * normally play — the same share the minute solver gives him there. */
export const FORCED_STAR_SLOT_FIT = 0.75;
/** True for a must-start star started at a slot he can't normally play (forceStarsIntoLineup). */
export function isForcedStarSlot(player: PlayerSpan, slot: Position): boolean {
  return (
    positionFitMultiplier(player, slot) <= 0 &&
    MUST_START_TIERS.has(overallTierForSpan(tierContextWithSixthMan(player))) &&
    Math.abs(STARTER_SLOTS.indexOf(slot) - STARTER_SLOTS.indexOf(player.primaryPosition)) === 1
  );
}
function forceStarsIntoLineup(
  searched: { assignment: Partial<Record<Position, PlayerSpan>>; score: number },
  roster: PlayerSpan[],
  valueFor: (player: PlayerSpan, slot: Position) => number,
): { assignment: Partial<Record<Position, PlayerSpan>>; score: number } {
  const mustStart = (p: PlayerSpan) =>
    MUST_START_TIERS.has(overallTierForSpan(tierContextWithSixthMan(p))) && maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER) > 0;
  const lineup = { ...searched.assignment };
  const starting = () => new Set(STARTER_SLOTS.map((slot) => lineup[slot]?.id).filter(Boolean));
  const benchedStars = roster.filter((p) => mustStart(p) && !starting().has(p.id)).sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
  if (benchedStars.length === 0) return searched;
  for (const star of benchedStars) {
    const open = STARTER_SLOTS.filter((slot) => !lineup[slot] || !mustStart(lineup[slot]!));
    const playable = open.filter((slot) => valueFor(star, slot) > 0);
    const adjacent = open.filter((slot) => Math.abs(STARTER_SLOTS.indexOf(slot) - STARTER_SLOTS.indexOf(star.primaryPosition)) === 1);
    const choices = playable.length > 0 ? playable : adjacent;
    if (choices.length === 0) continue;
    const cost = (slot: Position) => (lineup[slot] ? valueFor(lineup[slot]!, slot) : 0) - valueFor(star, slot);
    const slot = [...choices].sort((a, b) => cost(a) - cost(b))[0];
    lineup[slot] = star;
  }
  // 2026-11-04, the user (Boise: Embiid forced to the four took Erving's place, and Erving sat while
  // Majerle started at the three): with the forced stars fixed, the other slots are searched again
  // from the whole roster, so the player he displaced can move to another slot.
  const fixed = new Map(STARTER_SLOTS.filter((slot) => lineup[slot] && mustStart(lineup[slot]!)).map((slot) => [slot, lineup[slot]!]));
  const free = STARTER_SLOTS.filter((slot) => !fixed.has(slot));
  const pool = roster.filter((p) => ![...fixed.values()].some((f) => f.id === p.id));
  let bestFree: Partial<Record<Position, PlayerSpan>> = Object.fromEntries(free.map((slot) => [slot, lineup[slot]]).filter(([, p]) => p));
  let bestFreeScore = free.reduce((sum, slot) => sum + (lineup[slot] ? valueFor(lineup[slot]!, slot) : 0), 0);
  const used = new Set<string>();
  const current: Partial<Record<Position, PlayerSpan>> = {};
  const search = (i: number, acc: number) => {
    if (i === free.length) {
      if (acc > bestFreeScore + 1e-6) {
        bestFreeScore = acc;
        bestFree = { ...current };
      }
      return;
    }
    const slot = free[i];
    search(i + 1, acc);
    for (const p of pool) {
      if (used.has(p.id)) continue;
      const v = valueFor(p, slot);
      if (v <= 0) continue;
      used.add(p.id);
      current[slot] = p;
      search(i + 1, acc + v);
      delete current[slot];
      used.delete(p.id);
    }
  };
  search(0, 0);
  for (const slot of free) {
    if (bestFree[slot]) lineup[slot] = bestFree[slot];
    else delete lineup[slot];
  }
  const score = STARTER_SLOTS.reduce((sum, slot) => sum + (lineup[slot] ? valueFor(lineup[slot]!, slot) : 0), 0);
  return { assignment: lineup, score };
}

/** Total value (`computeTalent * starterFitMultiplier`, summed) of the true best starting five
 * `autoAssignRotation` would build for this exact roster — the real ground truth for "how good
 * is this roster's starting lineup," not an approximation. Used by `aiDrafter.ts`'s
 * `marginalStarterValue` to ask whether drafting a candidate actually improves the roster's
 * projected starting five, rather than just adding raw talent that might end up buried on the
 * bench behind a better-fitting incumbent. */
export function projectedStarterValue(roster: PlayerSpan[]): number {
  return bestPrimaryAssignment(roster).score;
}

/**
 * Primaries come from an exact search (see `bestPrimaryAssignment`); a second pass then
 * greedily picks the best-fitting remaining player as a 12-minute backup for each slot —
 * the same bench player can end up backing up more than one slot (e.g. a combo guard
 * covering both PG and SG), same as a real rotation. Backups aren't solved exactly (the
 * minutes-cap and distinct-slot-cap constraints make that more involved), but a greedy
 * pass here only affects who's the *backup*, not the more visually obvious starters.
 */
/**
 * 2026-09-09, draft-speed pass: `pickForAi`'s bench rounds call this 40+ times per pick over
 * `[...roster, candidate]` rosters — including a second `qualityReserve` scan over the same
 * rosters — and it was profiled as the remaining hot path once `bestPrimaryAssignment` was
 * memoized (~30ms per call for the greedy backup-fill, ~47ms with the exact search on top).
 * The output is a pure function of the roster (id sequence), so cache it. Callers only ever
 * READ the returned `Rotation` (grep-verified: no `.slots[...].push` / minute reassignment
 * outside this file — the rotation editor builds a fresh object from its own row state), but to
 * keep the cache defensively immune to a future mutating caller, each hit returns a shallow
 * clone of the slot arrays (5 slots x ~2 entries — trivial next to the solve it skips).
 */
const autoAssignRotationCache = new Map<string, Rotation>();
const AUTO_ASSIGN_ROTATION_CACHE_CAP = 20000;

function cloneRotation(rotation: Rotation): Rotation {
  const slots = {} as Record<Position, SlotAssignment[]>;
  for (const slot of STARTER_SLOTS) slots[slot] = rotation.slots[slot].map((a) => ({ ...a }));
  // 2026-12-10 (speed: the AI draft 13% slower with ROT_DEPTH): the chart read off these minutes travels with the copy, so the
  // rotation score does not rebuild it on every team score.
  return rotation.depthChart ? { slots, depthChart: rotation.depthChart } : { slots };
}

/**
 * 2026-09-24, user's own call: the human's Team-tab rotation used to start completely empty
 * (10+ dropdowns/minute boxes before "Submit Team" even enabled), after the earlier one-click
 * optimal auto-fill was removed for doing the thinking for the player. This is the middle ground
 * the user asked for — a complete, legal starting point that is deliberately NOT optimized: it
 * never compares players by talent or fit, so the player still has real decisions left to make
 * and the UI says as much next to it.
 *
 * Starters: the earliest-drafted player at his natural position for each slot, then listed
 * secondary positions, then other real fits, then anyone eligible, then anyone left.
 *
 * Same-day follow-up ("wzmocnij lekko sugestię rotacji" — the first version averaged ~72/100
 * Rotation vs ~91 for `autoAssignRotation`, bottoming out near 10 on unbalanced rosters): two
 * rules the game already enforces, still no talent comparison —
 * - minutes respect each player's own ceiling (durability-safe minutes and the tier minutes cap
 *   `rotationScore` penalizes past): a starter gets up to 36, and whatever he can't cover passes
 *   to the next contributor instead of being played anyway;
 * - backups come by positional fit first (natural or listed position, then an upward slide such
 *   as a PG at SG), so nobody is sent DOWN the lineup (a big at a guard spot) while a real fit is
 *   still available. Earliest-drafted wins within the same fit level.
 * Only when the roster simply can't cover a slot within those limits does it stretch someone.
 */
const DOWNWARD_GRACE_MINUTES: Record<Position, number> = { C: 0, PF: 4, SF: 8, SG: 12, PG: 12 };

export function suggestBasicRotation(roster: PlayerSpan[]): Rotation {
  const slots = emptySlots();
  const used = new Set<string>();
  const minutesUsed = new Map<string, number>();
  const backupSlotsUsed = new Map<string, number>();
  const ceilingOf = (p: PlayerSpan) =>
    Math.min(MAX_MINUTES_PER_PLAYER, maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER), minuteProfileForSpan(p).ceiling);
  const spare = (p: PlayerSpan) => Math.max(0, ceilingOf(p) - (minutesUsed.get(p.id) ?? 0));
  const give = (slot: Position, p: PlayerSpan, minutes: number) => {
    if (minutes <= 0) return;
    const existing = slots[slot].find((a) => a.playerId === p.id);
    if (existing) existing.minutes += minutes;
    else slots[slot].push({ playerId: p.id, minutes });
    minutesUsed.set(p.id, (minutesUsed.get(p.id) ?? 0) + minutes);
  };
  /** 0 natural, 1 listed secondary, 2 upward slide, 3 eligible stretch, 4 anything else. */
  const fitRank = (p: PlayerSpan, slot: Position) =>
    p.primaryPosition === slot
      ? 0
      : realSecondaryPositions(p).includes(slot)
        ? 1
        : isUpwardSlide(p, slot) && isPositionEligible(p, slot)
          ? 2
          : isPositionEligible(p, slot)
            ? 3
            : 4;

  // A starter should be able to play starter-ish minutes at all — a Salary Glue piece (tier
  // minutes cap 0) at his natural position still loses the slot to a real fit who can.
  const canStart = (p: PlayerSpan) => ceilingOf(p) >= 24;
  // Filled tier by tier across ALL slots (every natural-position starter first, then listed
  // secondaries, …), not slot by slot — otherwise an early slot grabs a player by his secondary
  // position (LeBron at PG) and leaves a later slot to a player who can't really start there.
  const starterTiers: ((p: PlayerSpan, slot: Position) => boolean)[] = [
    (p, slot) => p.primaryPosition === slot && canStart(p),
    (p, slot) => realSecondaryPositions(p).includes(slot) && canStart(p),
    (p, slot) => isRealPositionFit(p, slot) && canStart(p),
    (p, slot) => p.primaryPosition === slot,
    (p, slot) => isRealPositionFit(p, slot),
    (p, slot) => isPositionEligible(p, slot),
    () => true,
  ];
  const starterBySlot = new Map<Position, PlayerSpan>();
  for (const fits of starterTiers) {
    for (const slot of STARTER_SLOTS) {
      if (starterBySlot.has(slot)) continue;
      const pick = roster.find((p) => !used.has(p.id) && fits(p, slot));
      if (!pick) continue;
      used.add(pick.id);
      starterBySlot.set(slot, pick);
    }
  }
  for (const slot of STARTER_SLOTS) {
    const starter = starterBySlot.get(slot);
    if (starter) give(slot, starter, Math.min(STARTER_MINUTES, spare(starter)));
  }

  const bench = roster.filter((p) => !used.has(p.id));
  const otherStartersAny = (starter: PlayerSpan) => [...starterBySlot.values()].filter((p) => p.id !== starter.id);
  for (const slot of STARTER_SLOTS) {
    const starter = starterBySlot.get(slot);
    if (!starter) continue;
    const slotTotal = () => slots[slot].reduce((sum, a) => sum + a.minutes, 0);
    // Order of who covers the rest of the slot, all without sending anyone down the lineup:
    // bench players who fit (natural, listed, or an upward slide), then this slot's own starter up
    // to his ceiling, then other starters' leftover minutes — draft order within a fit level
    // (Array.prototype.sort is stable).
    const fittingBench = bench
      .filter((p) => fitRank(p, slot) <= 2)
      .sort((a, b) => fitRank(a, slot) - fitRank(b, slot));
    const otherStarters = [...starterBySlot.values()]
      .filter((p) => p.id !== starter.id && fitRank(p, slot) <= 2)
      .sort((a, b) => fitRank(a, slot) - fitRank(b, slot));
    for (const p of fittingBench) {
      const need = GAME_MINUTES - slotTotal();
      if (need <= 0) break;
      if ((backupSlotsUsed.get(p.id) ?? 0) >= MAX_DISTINCT_BACKUP_SLOTS) continue;
      const minutes = Math.min(need, spare(p));
      if (minutes <= 0) continue;
      give(slot, p, minutes);
      backupSlotsUsed.set(p.id, (backupSlotsUsed.get(p.id) ?? 0) + 1);
    }
    give(slot, starter, Math.min(GAME_MINUTES - slotTotal(), spare(starter)));
    for (const p of otherStarters) {
      const need = GAME_MINUTES - slotTotal();
      if (need <= 0) break;
      give(slot, p, Math.min(need, spare(p)));
    }
    // Still short: a brief stint one spot down the lineup is normal basketball (a SG running the
    // point for a few minutes) and `rotationScore` doesn't charge for it within a per-position
    // grace window — mirrored here (scoring.ts's DOWNWARD_POSITION_GRACE_MINUTES; not imported,
    // scoring.ts already imports this module). Centers get none.
    for (const p of [...bench, ...otherStartersAny(starter)]) {
      const need = GAME_MINUTES - slotTotal();
      if (need <= 0) break;
      if (fitRank(p, slot) !== 3) continue;
      const already = slots[slot].find((a) => a.playerId === p.id)?.minutes ?? 0;
      const minutes = Math.min(need, spare(p), DOWNWARD_GRACE_MINUTES[p.primaryPosition] - already);
      if (minutes <= 0) continue;
      give(slot, p, minutes);
    }
    // Nobody left who fits: the slot's own starter plays through his ceiling — a minutes overage
    // costs far less than a big playing on the perimeter. Never past 48 total for anyone, though
    // (RotationBuilder refuses that outright): if the starter is already maxed, the rest goes to
    // whoever fits best with room left.
    const hardRoom = (p: PlayerSpan) => GAME_MINUTES - (minutesUsed.get(p.id) ?? 0);
    give(slot, starter, Math.min(GAME_MINUTES - slotTotal(), hardRoom(starter)));
    const byFitThenLoad = [...roster].sort(
      (a, b) => fitRank(a, slot) - fitRank(b, slot) || (minutesUsed.get(a.id) ?? 0) - (minutesUsed.get(b.id) ?? 0),
    );
    for (const p of byFitThenLoad) {
      const need = GAME_MINUTES - slotTotal();
      if (need <= 0) break;
      give(slot, p, Math.min(need, hardRoom(p)));
    }
  }
  // 2026-11-05, the UI audit (Robertson 47 + Westbrook 1 at PG; the user on a 1-minute stint: "1
  // minuta cmon"): no stint under `BASIC_MIN_STINT` — it goes to another player already in that
  // slot (the starter first), within his card tier's minutes.
  for (const slot of STARTER_SLOTS) {
    const starterId = starterBySlot.get(slot)?.id;
    for (const sliver of [...slots[slot]]) {
      if (sliver.minutes <= 0 || sliver.minutes >= BASIC_MIN_STINT || sliver.playerId === starterId) continue;
      const others = slots[slot].filter((a) => a !== sliver).sort((a, b) => (a.playerId === starterId ? -1 : b.playerId === starterId ? 1 : b.minutes - a.minutes));
      // Only where the receiver stays within his card tier's minutes: a starter at 48 is no better.
      const capOf = (id: string) => Math.min(BASIC_FOLD_MAX, cardTierMinutesCap(roster.find((q) => q.id === id)!));
      const to = others.find((a) => (minutesUsed.get(a.playerId) ?? 0) + sliver.minutes <= capOf(a.playerId));
      if (!to) continue;
      to.minutes += sliver.minutes;
      minutesUsed.set(to.playerId, (minutesUsed.get(to.playerId) ?? 0) + sliver.minutes);
      minutesUsed.set(sliver.playerId, (minutesUsed.get(sliver.playerId) ?? 0) - sliver.minutes);
      slots[slot] = slots[slot].filter((a) => a !== sliver);
    }
  }
  return { slots };
}
const BASIC_MIN_STINT = 4;
// Folding never takes anyone past this, Legends included (Duncan 46 + 2 is not mended into 48).
const BASIC_FOLD_MAX = 44;

export function autoAssignRotation(roster: PlayerSpan[]): Rotation {
  const pairs = pairRotation(roster); if (pairs) return pairs;
  const cacheKey = roster.map((p) => p.id).join('|');
  const cached = autoAssignRotationCache.get(cacheKey);
  if (cached) return cloneRotation(cached);
  const result = rankMinutes(roster, autoAssignRotationUncached(roster));
  if (autoAssignRotationCache.size >= AUTO_ASSIGN_ROTATION_CACHE_CAP) autoAssignRotationCache.clear();
  autoAssignRotationCache.set(cacheKey, result);
  return cloneRotation(result);
}

const ROT_FILL_EMPTY = true;
function autoAssignRotationUncached(roster: PlayerSpan[]): Rotation {
  const primaryBySlot = bestPrimaryAssignment(roster).assignment;

  // 2026-09-30: every slot's minutes are solved at once (`minuteAllocation.ts` — see its docstring
  // for why the old slot-by-slot fill and its repair passes were replaced). The designated starter
  // stays first in his slot's column.
  const slots = emptySlots();
  const grants = allocateMinutes(roster, primaryBySlot, GAME_MINUTES, MAX_MINUTES_PER_PLAYER);
  for (const slot of STARTER_SLOTS) {
    const starter = primaryBySlot[slot];
    const here = grants.filter((g) => g.slot === slot && g.minutes > 0);
    const starterGrant = starter ? here.find((g) => g.playerId === starter.id) : undefined;
    if (starterGrant) slots[slot].push({ playerId: starterGrant.playerId, minutes: starterGrant.minutes });
    for (const g of here.filter((g) => g !== starterGrant).sort((x, y) => y.minutes - x.minutes)) {
      slots[slot].push({ playerId: g.playerId, minutes: g.minutes });
    }
  }
  // 2026-11-27 (`ROT_FILL_EMPTY`, 0 = off): a slot the starter search left empty (Klay + Drexler, no
  // PG) wrote its top grant first — Klay, already the SF starter — so he started twice and 30-minute
  // Bridges read as bench. The empty slot's starter is its non-starter with the most minutes overall.
  if (ROT_FILL_EMPTY) {
    const primaries = new Set(Object.values(primaryBySlot).filter((p): p is PlayerSpan => !!p).map((p) => p.id));
    const total = (id: string) => grants.filter((g) => g.playerId === id).reduce((a, g) => a + g.minutes, 0);
    for (const slot of STARTER_SLOTS) {
      if (primaryBySlot[slot] || slots[slot].length === 0) continue;
      const pick = slots[slot].filter((e) => !primaries.has(e.playerId)).sort((a, b) => total(b.playerId) - total(a.playerId))[0];
      if (!pick) continue;
      slots[slot] = [pick, ...slots[slot].filter((e) => e !== pick)];
      primaries.add(pick.playerId);
    }
  }
  mergeTinyBackupSlivers(roster, slots, primaryBySlot);
  rehomeTwoAwayFillers(roster, slots);
  relieveCeilingOverruns(roster, slots);
  addMinuteTexture(roster, slots);
  capBenchMinutes(roster, slots);

  return { slots };
}

/**
 * 2026-11-11 (the user: Gerald Wallace 3 x 12 minutes at SG, SF and PF, 36 off the bench, more than
 * two starters; then "co jak starter gra 24"): a bench player plays at most `benchMinutesCap`. What he loses goes first to another
 * bench player who can play that slot (a ninth man who did not play included), then to the slot's
 * starter, each within his own minute ceiling. (A role swap — backup with more minutes at a slot than
 * its starter — was tried and dropped: starters split slots, so it demoted 30-minute starters.)
 */
const BENCH_HARD_CAP = 30;
const ROT_WEAK_TAL = 60;
const ROT_WEAK_STARTER_MAX = 40;
/** Applied by the AI's structured rotation only (passed as `weakMax`); the player's rotation keeps its minutes. */
export const ROT_WEAK_MAX = 9;
/** 2026-11-12 (the user, Fort Worth: Gerald Wallace 36 beside five 36-minute starters — "OBA"): a
 * bench player always plays less than the shortest-playing starter, and never past
 * `BENCH_HARD_CAP`; `BENCH_CAP_FLOOR` keeps a 22-minute starter from squeezing the bench to nothing. */
const BENCH_CAP_FLOOR = 20;
export function benchMinutesCap(shortestStarter: number): number {
  if (!Number.isFinite(shortestStarter)) return BENCH_HARD_CAP;
  return Math.max(BENCH_CAP_FLOOR, Math.min(BENCH_HARD_CAP, shortestStarter - 1));
}
export function capBenchMinutes(roster: PlayerSpan[], slots: Record<Position, SlotAssignment[]>, weakMax: number = Infinity): void {
  const byId = new Map(roster.map((p) => [p.id, p]));
  const total = (id: string) => STARTER_SLOTS.reduce((m, slot) => m + slots[slot].filter((a) => a.playerId === id).reduce((x, a) => x + a.minutes, 0), 0);
  const ceiling = (p: PlayerSpan) => playableMinutesCap(p, MAX_MINUTES_PER_PLAYER);
  const starters = new Set(STARTER_SLOTS.map((slot) => slots[slot][0]?.playerId).filter((id): id is string => !!id));
  const shortestStarter = Math.min(...[...starters].map(total));
  const cap = benchMinutesCap(shortestStarter);
  // A bench player never takes on a third spot (2026-11-12: Wallace at SG, SF and PF).
  const spotsOf = (id: string) => STARTER_SLOTS.filter((slot) => slots[slot].some((a) => a.playerId === id && a.minutes > 0));
  // 2026-11-20 (the user: weak reserves at 10+ minutes — "jesteśmy w stanie zbić do 0%?"): a reserve
  // under `ROT_WEAK_TAL` plays at most `ROT_WEAK_MAX` (off by default); what he loses goes as above.
  const capOf = (p: PlayerSpan) => (effectiveTalent(p) < ROT_WEAK_TAL ? Math.min(cap, weakMax) : cap);
  for (const p of roster) {
    if (starters.has(p.id)) continue;
    let over = total(p.id) - capOf(p);
    if (over <= 0) continue;
    // Take from his smallest rows first, so his main backup role stays.
    const rows = STARTER_SLOTS.flatMap((slot) => slots[slot].map((a, i) => ({ slot, a, i }))).filter((r) => r.a.playerId === p.id && r.i > 0).sort((x, y) => x.a.minutes - y.a.minutes);
    for (const r of rows) {
      if (over <= 0) break;
      let give = Math.min(over, r.a.minutes);
      const takers = [
        ...roster.filter((q) => !starters.has(q.id) && q.id !== p.id && positionFitMultiplier(q, r.slot) > 0 && total(q.id) < capOf(q) && new Set([...spotsOf(q.id), r.slot]).size <= 2).sort((a, b) => effectiveTalent(b) - effectiveTalent(a)),
        ...[slots[r.slot][0]?.playerId].map((id) => (id ? byId.get(id) : undefined)).filter((q): q is PlayerSpan => !!q),
      ];
      for (const q of takers) {
        if (give <= 0) break;
        const room = Math.min(ceiling(q), starters.has(q.id) ? MAX_MINUTES_PER_PLAYER : capOf(q)) - total(q.id);
        const take = Math.max(0, Math.min(give, room));
        if (!take) continue;
        const row = slots[r.slot].find((a) => a.playerId === q.id);
        if (row) row.minutes += take;
        else slots[r.slot].push({ playerId: q.id, minutes: take });
        r.a.minutes -= take;
        give -= take;
        over -= take;
      }
      // A weak reserve's leftover with nobody under his ceiling to take it (Prigioni 34, Salley 26):
      // the slot's starter goes past his tier's minutes, up to `ROT_WEAK_STARTER_MAX`.
      const sid = slots[r.slot][0]?.playerId;
      if (give > 0 && capOf(p) < cap && sid && sid !== p.id) {
        const take = Math.max(0, Math.min(give, ROT_WEAK_STARTER_MAX - total(sid)));
        if (take > 0) {
          slots[r.slot][0].minutes += take;
          r.a.minutes -= take;
          give -= take;
          over -= take;
        }
      }
    }
  }
  for (const slot of STARTER_SLOTS) slots[slot] = slots[slot].filter((a, i) => i === 0 || a.minutes > 0);
}


/**
 * 2026-11-06 (testRotationInvariants after the drafts moved: Bo Outlaw, a PF, 4 minutes at SG while
 * Malcolm Brogdon had room): a stint two positions from a player's own (no fit at all) moves to a
 * teammate who plays the slot and still has room under his durability and tier cap; a must-start star
 * placed next to his spot is left alone.
 */
function rehomeTwoAwayFillers(roster: PlayerSpan[], slots: Record<Position, SlotAssignment[]>): void {
  const totals = new Map<string, number>();
  for (const slot of STARTER_SLOTS) for (const a of slots[slot]) totals.set(a.playerId, (totals.get(a.playerId) ?? 0) + a.minutes);
  const room = (p: PlayerSpan) => Math.min(maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER), cardTierMinutesCap(p)) - (totals.get(p.id) ?? 0);
  for (const slot of STARTER_SLOTS) {
    for (const entry of slots[slot]) {
      const player = roster.find((p) => p.id === entry.playerId);
      if (!player || entry.minutes <= 0 || positionFitMultiplier(player, slot) > 0 || isForcedStarSlot(player, slot)) continue;
      const helpers = roster
        .filter((p) => p.id !== player.id && positionFitMultiplier(p, slot) > 0 && room(p) > 0)
        .sort((a, b) => positionFitMultiplier(b, slot) - positionFitMultiplier(a, slot) || room(b) - room(a));
      for (const h of helpers) {
        if (entry.minutes <= 0) break;
        const take = Math.min(entry.minutes, room(h));
        const row = slots[slot].find((a) => a.playerId === h.id);
        if (row) row.minutes += take;
        else slots[slot].push({ playerId: h.id, minutes: take });
        entry.minutes -= take;
        totals.set(h.id, (totals.get(h.id) ?? 0) + take);
        totals.set(player.id, (totals.get(player.id) ?? 0) - take);
      }
    }
    slots[slot] = slots[slot].filter((a, i) => i === 0 || a.minutes > 0);
  }
}

/**
 * 2026-11-05 (testRotationInvariants, the night session): the solver priced a few soft overruns —
 * Jaren Jackson Jr. 36 of 30 while Joe Ingles and Chuck Hayes had room at his spot. A player past his
 * minutes ceiling by more than the noticeable band hands the excess, in his own slots, to a teammate
 * listed at that slot who is still under his ceiling, durability, tier cap and bench cap. Starters
 * keep their row; slot totals never change.
 */
function relieveCeilingOverruns(roster: PlayerSpan[], slots: Record<Position, SlotAssignment[]>): void {
  const totals = new Map<string, number>();
  for (const slot of STARTER_SLOTS) for (const a of slots[slot]) totals.set(a.playerId, (totals.get(a.playerId) ?? 0) + a.minutes);
  const starterIds = new Set(STARTER_SLOTS.map((slot) => slots[slot][0]?.playerId));
  const sixthId = roster.filter((p) => !starterIds.has(p.id)).sort((a, b) => effectiveTalent(b) - effectiveTalent(a))[0]?.id;
  const limit = (p: PlayerSpan) =>
    Math.min(
      minuteProfileForSpan(p).ceiling,
      maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER),
      cardTierMinutesCap(p),
      starterIds.has(p.id) ? Infinity : p.id === sixthId ? SIXTH_MAN_MINUTES_CAP : BENCH_MINUTES_CAP,
    );
  for (const p of roster) {
    let excess = (totals.get(p.id) ?? 0) - (minuteProfileForSpan(p).ceiling + OVERRUN_BANDS.noticeableUpTo);
    if (excess <= 0) continue;
    for (const slot of STARTER_SLOTS) {
      const mine = slots[slot].find((a) => a.playerId === p.id);
      if (!mine || mine.minutes <= 0) continue;
      const helpers = roster
        .filter((q) => q.id !== p.id && isRealPositionFit(q, slot) && limit(q) - (totals.get(q.id) ?? 0) > 0)
        .sort((a, b) => limit(b) - (totals.get(b.id) ?? 0) - (limit(a) - (totals.get(a.id) ?? 0)));
      for (const q of helpers) {
        if (excess <= 0 || mine.minutes <= 0) break;
        const take = Math.min(excess, mine.minutes, limit(q) - (totals.get(q.id) ?? 0));
        const row = slots[slot].find((a) => a.playerId === q.id);
        if (row) row.minutes += take;
        else slots[slot].push({ playerId: q.id, minutes: take });
        mine.minutes -= take;
        excess -= take;
        totals.set(q.id, (totals.get(q.id) ?? 0) + take);
        totals.set(p.id, (totals.get(p.id) ?? 0) - take);
      }
    }
  }
  for (const slot of STARTER_SLOTS) slots[slot] = slots[slot].filter((a, i) => i === 0 || a.minutes > 0);
}

/**
 * 2026-10-01, the user ("dodaj trochę sosu, żeby było 39, 37, 35 minut"): the minute solver works in
 * 2-minute units, so every rotation read in even numbers. Each slot's first two rows (and second and
 * third) trade one minute in a direction fixed by a hash of the two players, so the same roster
 * always gets the same minutes. A trade is skipped when it would leave a stint under
 * `TEXTURE_MIN_STINT`, takes from a deep-bench share (`TEXTURE_PROTECTED_TOTAL`, which the
 * rotation-depth insights read) or pushes a player past his minutes cap; a roster already playing
 * someone past his cap is left as solved. Slot totals never change.
 */
const TEXTURE_MIN_STINT = 6;
const TEXTURE_PROTECTED_TOTAL = 16;
function textureDirection(a: string, b: string, slot: string): number {
  let h = 2166136261;
  for (const ch of `${a}|${b}|${slot}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 3) - 1;
}
function addMinuteTexture(roster: PlayerSpan[], slots: Record<Position, SlotAssignment[]>): void {
  const totals = new Map<string, number>();
  for (const slot of STARTER_SLOTS) for (const a of slots[slot]) totals.set(a.playerId, (totals.get(a.playerId) ?? 0) + a.minutes);
  const capOf = (id: string) => {
    const player = roster.find((p) => p.id === id);
    return player ? Math.min(MAX_MINUTES_PER_PLAYER, playableMinutesCap(player, MAX_MINUTES_PER_PLAYER) + MINUTES_CAP_TOLERANCE, cardTierMinutesCap(player)) : 0;
  };
  // Any minute moved could open room on a teammate who should be relieving an over-cap player.
  if ([...totals].some(([id, minutes]) => minutes > capOf(id))) return;
  for (const slot of STARTER_SLOTS) {
    const rows = slots[slot];
    for (let i = 0; i + 1 < rows.length && i < 2; i++) {
      const up = rows[i];
      const down = rows[i + 1];
      if (up.playerId === down.playerId) continue;
      const delta = textureDirection(up.playerId, down.playerId, slot);
      if (delta === 0) continue;
      const gain = delta > 0 ? up : down;
      const give = delta > 0 ? down : up;
      if (give.minutes - 1 < TEXTURE_MIN_STINT || gain.minutes < TEXTURE_MIN_STINT) continue;
      if ((totals.get(give.playerId) ?? 0) <= TEXTURE_PROTECTED_TOTAL) continue;
      if ((totals.get(gain.playerId) ?? 0) + 1 > capOf(gain.playerId)) continue;
      gain.minutes += 1;
      give.minutes -= 1;
      totals.set(gain.playerId, (totals.get(gain.playerId) ?? 0) + 1);
      totals.set(give.playerId, (totals.get(give.playerId) ?? 0) - 1);
    }
  }
}

/**
 * 2026-09-12, user-reported live, two real examples: a PF backup need split Duncan-38/George-8/
 * Wallace-2 instead of concentrating George+Wallace's shared SF/PF coverage onto just one of them;
 * an SG backup need split Miller-6/Reeves-2/Hardaway-2, the last two both off-position PGs each
 * contributing a token sliver. Root cause: `fillFromTier`'s greedy loop grants each candidate only
 * up to THEIR OWN remaining capacity before reaching for a second contributor — when the best-fit
 * candidate's spare room happens to fall just short of the slot's full remaining need, the last
 * couple of minutes fall to a second teammate instead, producing a tiny stint that reads as noise
 * rather than a role.
 *
 * A bounded, pure LATERAL swap, not a capacity change for anyone: for a bench-level sliver entry
 * below `MIN_USEFUL_BENCH_MINUTES` (excluding only THIS SLOT's own starter — see the in-loop
 * comment on why a global starter check was wrong), find whichever other player in the SAME slot
 * fits it best-or-equal-to the sliver (real data rarely ties exactly — George's real secondary PF,
 * 0.9, vs Wallace's fallback-only 0.85 — so `>=`, not a near-equality check, is what actually
 * matches the reported case) who ALSO already shares a real, positive-minute "home" slot with the
 * sliver holder (both real examples have this shape — Wallace/George both real-fit SF, Reeves/
 * Hardaway presumably both real-fit PG). Move the whole sliver onto that teammate in THIS slot,
 * and give the sliver holder the same number of minutes back in their shared home slot, taken from
 * the teammate there — both players' own totals (and both slots' totals) are exactly unchanged, so
 * no durability/cap check can be violated by this move; it only ever reduces how many distinct
 * fillers a slot carries. Verified directly against the exact reported PF shape (a unit probe,
 * deleted after use): Duncan-38/George-8/Wallace-2 -> Duncan-38/George-10, SF George-20/Wallace-28
 * — matches the user's own proposed fix exactly.
 */
function mergeTinyBackupSlivers(
  roster: PlayerSpan[],
  slots: Record<Position, SlotAssignment[]>,
  primaryBySlot: Partial<Record<Position, PlayerSpan>>,
): void {
  // 2026-09-12, code-review fix (efficiency), same shape as `consolidateOffPositionFillers`'s own
  // `rosterById` a few lines above — avoids an O(n) `roster.find(...)` linear scan per lookup on
  // this same hot path.
  const rosterById = new Map(roster.map((p) => [p.id, p]));
  for (const slot of STARTER_SLOTS) {
    // 2026-09-12 fix (measured against the exact reported shape via a direct unit probe, not
    // guessed): the first version excluded any player who is a starter AT ANY SLOT from either
    // role here — but the real motivating case (Paul George: SF starter, ALSO an 8-minute PF
    // filler) is exactly a starter-elsewhere-but-bench-here player, and excluding him globally
    // left no eligible partner at all, so nothing ever merged. The only row that must stay
    // untouched is THIS slot's own starter (`primaryBySlot[slot]`) — a starter's role at a
    // DIFFERENT slot is just an ordinary bench-level entry here, exactly like anyone else's.
    const ownStarterId = primaryBySlot[slot]?.id;
    for (const entry of [...slots[slot]]) {
      if (entry.minutes <= 0 || entry.minutes >= MIN_USEFUL_BENCH_MINUTES || entry.playerId === ownStarterId) continue;
      const sliverPlayer = rosterById.get(entry.playerId);
      if (!sliverPlayer || isRealPositionFit(sliverPlayer, slot)) continue;
      const sliverFit = positionFitMultiplier(sliverPlayer, slot);

      // 2026-09-12 fix, same direct-probe measurement as the starter check above: the real
      // motivating case has George (REAL secondary PF, multiplier 0.9) and Wallace (fallback-only
      // PF, 0.85) — a genuine, if small, fit gap, not an exact tie. Requiring near-equal fit
      // (`Math.abs(diff) < 0.01`) never matched real data at all; `>=` picks the best-or-equal
      // fit teammate instead, which is also just the more correct goal — concentrate the slot's
      // need on whoever fits it best, not merely on whoever happens to tie the sliver exactly.
      // 2026-09-12, code-review fix: `a.minutes > 0` added — without it, a same-slot partner
      // already zeroed out earlier in THIS SAME pass (a prior sliver, not yet pruned since
      // pruning was deferred — see below) could still be picked as the new "partner," reviving a
      // dead entry instead of routing onto a genuinely still-active teammate.
      const partnerEntry = slots[slot]
        .filter((a) => a.playerId !== sliverPlayer.id && a.playerId !== ownStarterId && a.minutes > 0)
        .map((a) => ({ a, p: rosterById.get(a.playerId) }))
        .filter((x): x is { a: SlotAssignment; p: PlayerSpan } => !!x.p && positionFitMultiplier(x.p, slot) >= sliverFit)
        .sort(
          (x, y) =>
            positionFitMultiplier(y.p, slot) - positionFitMultiplier(x.p, slot) || y.a.minutes - x.a.minutes,
        )[0];
      if (!partnerEntry) continue;

      // A real, positive-minute slot both already share — the "home" position this swap moves
      // minutes through, keeping both players' own totals unchanged.
      const homeSlot = STARTER_SLOTS.find(
        (s) =>
          s !== slot &&
          slots[s].some((a) => a.playerId === sliverPlayer.id && a.minutes > 0) &&
          slots[s].some((a) => a.playerId === partnerEntry.p.id && a.minutes > 0),
      );
      if (!homeSlot) continue;
      const sliverHomeEntry = slots[homeSlot].find((a) => a.playerId === sliverPlayer.id)!;
      const partnerHomeEntry = slots[homeSlot].find((a) => a.playerId === partnerEntry.p.id)!;
      const m = entry.minutes;
      if (partnerHomeEntry.minutes < m) continue;

      partnerEntry.a.minutes += m;
      partnerHomeEntry.minutes -= m;
      sliverHomeEntry.minutes += m;
      entry.minutes = 0;
    }
  }
  // 2026-09-12, code-review fix: pruning used to happen per-slot, immediately after that slot's
  // own inner loop — but a swap's `partnerHomeEntry`/`sliverHomeEntry` can belong to a DIFFERENT
  // slot (`homeSlot`) that the outer loop already finished and pruned earlier (STARTER_SLOTS order
  // is fixed; a later slot's merge can zero out an entry in an EARLIER one). If that zeroed entry
  // was the home slot's own starter row (index 0), the stale zero-minute row survived uncleaned,
  // and `primaryStarters()`'s `resolved.find(entry => entry.minutes > 0) ?? resolved[0]` fallback
  // would skip it and report a different, wrong player as that slot's starter. Pruning every slot
  // once, only after every slot's swaps are all done, means it no longer matters which order the
  // slots were processed in or which slot a swap's home leg landed in.
  for (const slot of STARTER_SLOTS) {
    slots[slot] = slots[slot].filter((a) => a.minutes > 0);
  }
}




export function totalMinutesForPlayer(rotation: Rotation | null, playerId: string): number {
  if (!rotation) return 0;
  let total = 0;
  for (const slot of STARTER_SLOTS) {
    for (const a of rotation.slots[slot] ?? []) {
      if (a.playerId === playerId) total += a.minutes;
    }
  }
  return total;
}

export interface ResolvedSlotAssignment {
  slot: Position;
  player: PlayerSpan;
  minutes: number;
}

function resolve(roster: PlayerSpan[], assignments: SlotAssignment[], slot: Position): ResolvedSlotAssignment[] {
  const rows = assignments
    .map((a) => {
      const player = roster.find((p) => p.id === a.playerId);
      return player ? { slot, player, minutes: a.minutes } : null;
    })
    .filter((x): x is ResolvedSlotAssignment => x !== null);
  return ROT_Q > 0 ? byQuality(rows) : rows;
}
/**
 * 2026-12-02 (`ROT_Q`, measurement; the user: "gra w symulacji sama dopasowuje kto ile gra?"): a slot's minutes go by
 * quality, as a coach would — the starter weighs `ROT_Q_START`, each backup `ROT_Q_START`·e^((his TAL − starter's)/ROT_Q),
 * the starter held at `ROT_Q_MAX`. A backup as good as the starter splits it ~30/18; one 16 TAL under plays ~8.
 */
const ROT_Q = Number(envVar('ROT_Q') ?? '0');
const ROT_Q_START = 1.7;
const ROT_Q_MAX = Number(envVar('ROT_Q_MAX') ?? '40');
function byQuality(rows: ResolvedSlotAssignment[]): ResolvedSlotAssignment[] {
  const live = rows.filter((r) => r.minutes > 0);
  if (live.length < 2) return rows;
  const total = live.reduce((a, r) => a + r.minutes, 0);
  const st = effectiveTalent(live[0].player);
  const w = live.map((r, i) => (i === 0 ? ROT_Q_START : Math.exp((effectiveTalent(r.player) - st) / ROT_Q)));
  const sum = w.reduce((a, b) => a + b, 0);
  let starter = Math.min(ROT_Q_MAX, (total * w[0]) / sum);
  const restW = sum - w[0];
  const out = live.map((r, i) => ({ ...r, minutes: i === 0 ? starter : ((total - starter) * w[i]) / restW }));
  return [...out, ...rows.filter((r) => r.minutes <= 0)];
}

export function allAssignments(team: Team): ResolvedSlotAssignment[] {
  if (!team.rotation) return [];
  const rows = STARTER_SLOTS.flatMap((slot) => resolve(team.roster, team.rotation!.slots[slot] ?? [], slot));
  return BK_CAP > 0 ? capReserves(rows) : rows;
}
/**
 * 2026-12-02 (`ROT_RANK`, measurement; the user: "sprawdź realizm minut" — real 1997-2026 eight-man shares fall
 * 42/38/35/31/28/25/21/19, the engine read 37/36/35/34/31/27/23/17): the players who play are ranked by TAL and each
 * gets his rank's real share of the 240; each player's slots keep their split and every slot still holds 48
 * (iterative proportional fitting).
 */
/** On (`ROT_RANK=0` off): series 0.5654 → 0.5657, SRS / prior unchanged, pairs 53 → 51 (Curry–Stockton, Shaq–Robinson at the
 * line). Applied where a rotation is built (`autoAssignRotation`, the CPU's `structuredRotation`), so the minutes shown are these;
 * a rotation the player set by hand is left alone. */
/** 2026-12-12 (`MIN_TABLE`, the user): the Team tab sets minutes per player (MinutesTable) instead of the depth chart. */
export const MIN_TABLE = (envVar('MIN_TABLE') ?? '1') === '1';
export const ROT_RANK = (envVar('ROT_RANK') ?? '1') === '1';
const ROT_CONSOL = (envVar('ROT_CONSOL') ?? '1') === '1'; // series 0.5821 -> 0.5823; split reserves 20 -> 17 in 160 teams
const ROT_FLEX = Number(envVar('ROT_FLEX') ?? '1'); // series 0.5757 -> 0.5821; TAL 75+ reserves under 12 min 78 -> 26 (10 drafts)
const ROT_SLOTCUT = (envVar('ROT_SLOTCUT') ?? '1') === '1'; // top-3 players under 30 minutes 78 -> 4 in 10 drafts; series 0.5770 -> 0.5757
const ROT_ALL = Number(envVar('ROT_ALL') ?? '60'); // zero-minute players over 3 FGA 10 -> 0 in 10 drafts; judges unchanged
// The real top-nine profile, 1997-2026 (scripts/_minReal9.ts): sums to 240.
// 2026-12-04: a tenth (`BENCH` 5) plays the real tenth man's share, ~12 (the profile is rescaled to 240).
// 2026-12-11 (`ROT_DEF_K`, measurement; the user: Tampa — Lillard (D 43) 30 minutes, Gobert (D 92) 30, both TAL 81): the minutes
// rank reads TAL plus `ROT_DEF_K` per 10 points of D-TAL over 60 (under it, less).
const ROT_DEF_K = Number(envVar('ROT_DEF_K') ?? '1');
const rankKey = (p: PlayerSpan) => effectiveTalent(p) + (ROT_DEF_K ? (ROT_DEF_K * (computeDefensiveTalent(p) - 60)) / 10 : 0);
const RANK_PROFILE = [39.8, 36.1, 32.6, 29.4, 26.3, 23.3, 20.3, 17.5, 14.7, 12.0];
/** A built rotation's minutes by rank (`byRank`), whole minutes, every slot 48. */
export function rankMinutes(roster: PlayerSpan[], rotation: Rotation): Rotation {
  if (!ROT_RANK) return rotation;
  if (DC && DC_AUTO) {
    // 2026-12-10 (`DC_AUTO`, the user: "depth chart ma być łatwiejszy dla gracza, bardziej realistyczny dla symulacji, ale
    // automat powinien dobrze przypisywać minuty"): the automat keeps the built rotation's minutes (DC on cost the judges
    // 0.005 of series fit); its depth chart is only read off them for the card.
    const built = rankMinutesBuilt(roster, rotation);
    // The chart keeps the built rotation's designated starters (each slot's first entry), which the team score reads.
    const chart = depthChartFromRotation(roster, built);
    const shown = Object.fromEntries(STARTER_SLOTS.map((s) => [s, { starter: chart[s]?.starter, backup: chart[s]?.backup, rotation: chart[s]?.rotation ?? chart[s]?.emergency }])) as Rotation['depthChart'];
    return { ...built, depthChart: shown };
  }
  if (DC) {
    // 2026-12-09 (`DC_POST`, on; real teams: Gobert 34 -> 14 behind a built-rotation "starter" Towns): the chart is read off
    // the finished rank-profile rotation, where the slot's starter is the one with the most minutes there.
    const base = DC_POST ? rankMinutesBuilt(roster, rotation) : rotation;
    if (DC_POST) for (const slot of STARTER_SLOTS) base.slots[slot] = [...(base.slots[slot] ?? [])].sort((a, b) => b.minutes - a.minutes);
    const chart = optimizeDepthChart(roster, depthChartFromRotation(roster, base));
    const shown = Object.fromEntries(STARTER_SLOTS.map((s) => [s, { starter: chart[s]?.starter, backup: chart[s]?.backup, rotation: chart[s]?.rotation ?? chart[s]?.emergency }])) as Rotation['depthChart'];
    return { ...rankMinutesStrict(roster, rotationFromDepthChart(roster, chart)), depthChart: shown };
  }
  return rankMinutesBuilt(roster, rotation);
}
export function rankMinutesBuilt(roster: PlayerSpan[], rotation: Rotation): Rotation {
  const listed = STARTER_SLOTS.flatMap((slot) => resolve(roster, rotation.slots[slot] ?? [], slot));
  // 2026-12-03 (`ROT_ALL`, measurement; the user: Camby, 8 FGA, at 0 minutes as a third centre): a rostered player the
  // built rotation left out, at TAL `ROT_ALL`+, joins at his own position so the rank profile gives him the ninth man's share.
  if (ROT_ALL > 0) for (const p of roster) {
    if (listed.some((r) => r.player.id === p.id && r.minutes > 0) || effectiveTalent(p) < ROT_ALL) continue;
    const slot = STARTER_SLOTS.includes(p.primaryPosition) ? p.primaryPosition : STARTER_SLOTS.find((sl) => positionFitMultiplier(p, sl) > 0);
    if (slot) listed.push({ slot, player: p, minutes: 1 });
  }
  // 2026-12-03 (`ROT_FLEX`, measurement; the user: Parker 81 at 11 minutes while Christie 69 plays 17): every player is also
  // listed at the other slots he really plays (`isRealPositionFit`), so the rank profile can move minutes to him there.
  // `ROT_FLEX` 2: only the reserves (past the five best) — a star listed at several slots loses the one-slot protection.
  const flexTop = ROT_FLEX === 2 ? new Set([...roster].sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).slice(0, 5).map((p) => p.id)) : new Set<string>();
  if (ROT_FLEX) for (const p of roster) {
    if (!listed.some((r) => r.player.id === p.id) || flexTop.has(p.id)) continue;
    for (const slot of STARTER_SLOTS) if (!listed.some((r) => r.player.id === p.id && r.slot === slot) && isRealPositionFit(p, slot)) listed.push({ slot, player: p, minutes: 1 });
  }
  const rows = byRank(listed);
  // 2026-12-10 (`ROT_ZERO_FIT`; testRotationInvariants: Blake Griffin, PF, 20 minutes at SF while the SF starter Iguodala played
  // 19 — the rank profile gave Griffin (82) more minutes than Iguodala (79) and the only slot left was one he can't play): the
  // minutes at a slot a player can't play move to the teammates who play it, up to their durability.
  if (ROT_ZERO_FIT) {
    const total = (id: string) => rows.filter((x) => x.player.id === id).reduce((a, x) => a + x.minutes, 0);
    for (const r of rows.filter((x) => x.minutes > 0 && positionFitMultiplier(x.player, x.slot) <= 0 && !isForcedStarSlot(x.player, x.slot))) {
      for (const to of rows.filter((x) => x.slot === r.slot && x !== r && positionFitMultiplier(x.player, x.slot) > 0).sort((a, b) => positionFitMultiplier(b.player, b.slot) - positionFitMultiplier(a.player, a.slot))) {
        if (r.minutes <= 0) break;
        const room = maxSustainableMinutes(to.player, MAX_MINUTES_PER_PLAYER) - total(to.player.id);
        const move = Math.max(0, Math.min(room, r.minutes));
        to.minutes += move; r.minutes -= move;
      }
    }
  }
  // Last word on short stints (the user: "Hot Rod 8 zamiast Hot Rod 7, Middleton 1"): whatever is still under `MIN_STINT`
  // goes to the teammate at that slot with the most room under his durability, whatever his card ceiling.
  const tot = (id: string) => rows.filter((x) => x.player.id === id).reduce((a, x) => a + x.minutes, 0);
  for (const r of rows.filter((x) => x.minutes > 0 && x.minutes < MIN_STINT).sort((a, b) => a.minutes - b.minutes)) {
    if (r.minutes <= 0 || r.minutes >= MIN_STINT) continue;
    const to = rows.filter((x) => x.slot === r.slot && x !== r && x.minutes > r.minutes)
      .map((x) => ({ x, room: maxSustainableMinutes(x.player, MAX_MINUTES_PER_PLAYER) - Math.ceil(tot(x.player.id)) }))
      .filter((c) => c.room >= Math.ceil(r.minutes) + 1).sort((a, b) => b.room - a.room)[0];
    if (to) { to.x.minutes += r.minutes; r.minutes = 0; }
  }
  const slots = { ...rotation.slots };
  for (const slot of STARTER_SLOTS) {
    const mine = rows.filter((r) => r.slot === slot);
    const floors = mine.map((r) => Math.floor(r.minutes));
    let left = 48 - floors.reduce((a, b) => a + b, 0);
    const order = mine.map((r, i) => [r.minutes - floors[i], i] as const).sort((a, b) => b[0] - a[0]);
    for (const [, i] of order) { if (left <= 0) break; floors[i]++; left--; }
    const kept = (rotation.slots[slot] ?? []).filter((a) => !mine.some((r) => r.player.id === a.playerId));
    slots[slot] = [...mine.map((r, i) => ({ ...((rotation.slots[slot] ?? []).find((a) => a.playerId === r.player.id) ?? { playerId: r.player.id }), minutes: floors[i] })), ...kept];
  }
  // 2026-12-03 (testRotationInvariants: Dwight Howard 41 of 40): the whole-minute rounding can lift a player at his
  // durability one past it; that minute goes to a teammate at the same slot with room.
  const whole = (id: string) => STARTER_SLOTS.reduce((a, sl) => a + (slots[sl] ?? []).filter((x) => x.playerId === id).reduce((b, x) => b + x.minutes, 0), 0);
  const dur = (id: string) => { const p = roster.find((x) => x.id === id); return p ? maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER) : Infinity; };
  for (const slot of STARTER_SLOTS) {
    for (const a of slots[slot] ?? []) {
      while (a.minutes > 0 && whole(a.playerId) > dur(a.playerId)) {
        const to = (slots[slot] ?? []).filter((x) => x !== a && x.minutes > 0 && whole(x.playerId) < dur(x.playerId)).sort((x, y) => (dur(y.playerId) - whole(y.playerId)) - (dur(x.playerId) - whole(x.playerId)))[0];
        if (to) { a.minutes -= 1; to.minutes += 1; continue; }
        // 2026-12-10 (testRotationInvariants: Middleton 42 of 40, the only SF, beside Johnson and Butler at 40 each while Hill,
        // a PG with room, can't play SF): a chain — a slot-mate at his durability gives a minute at another slot he plays to a
        // teammate with room there, and takes this one.
        let chained = false;
        for (const mate of (slots[slot] ?? []).filter((x) => x !== a && x.minutes > 0)) {
          for (const other of STARTER_SLOTS) {
            if (other === slot) continue;
            const own = (slots[other] ?? []).find((x) => x.playerId === mate.playerId && x.minutes > 0);
            if (!own) continue;
            const relief = (slots[other] ?? []).find((x) => x !== own && whole(x.playerId) < dur(x.playerId) && x.playerId !== a.playerId);
            if (!relief) continue;
            own.minutes -= 1; relief.minutes += 1; mate.minutes += 1; a.minutes -= 1; chained = true; break;
          }
          if (chained) break;
        }
        if (!chained) break;
      }
    }
  }
  // 2026-12-03 (`ROT_CONSOL`; the user: Battier 9 at SF + 9 at PF beside Horry 8 + 7 — "po co rozdzielać"): two players who
  // share the same two slots swap minutes so each keeps the one nearer his own position; slot and player totals hold.
  if (ROT_CONSOL) {
    const mins = (id: string, sl: Position) => (slots[sl] ?? []).find((x) => x.playerId === id)?.minutes ?? 0;
    const add = (id: string, sl: Position, d: number) => { const row = (slots[sl] ?? []).find((x) => x.playerId === id); if (row) row.minutes += d; };
    const home = (id: string, sl: Position) => { const p = roster.find((x) => x.id === id); return p ? positionFitMultiplier(p, sl) + (p.primaryPosition === sl ? 1 : 0) : 0; };
    for (let pass = 0; pass < 3; pass++) for (const s1 of STARTER_SLOTS) for (const s2 of STARTER_SLOTS) {
      if (s1 === s2) continue;
      const ids = [...new Set((slots[s1] ?? []).map((x) => x.playerId))].filter((id) => mins(id, s1) > 0 && mins(id, s2) > 0);
      for (const a of ids) for (const b of ids) {
        if (a === b || mins(a, s2) <= 0 || mins(b, s1) <= 0) continue;
        // a goes to s1, b to s2 — only when that is each one's better home.
        const gain = home(a, s1) - home(a, s2) + home(b, s2) - home(b, s1);
        if (gain < 0 || (gain === 0 && mins(a, s1) < mins(a, s2))) continue;
        const x = Math.min(mins(a, s2), mins(b, s1));
        add(a, s1, x); add(a, s2, -x); add(b, s2, x); add(b, s1, -x);
      }
    }
  }
  // 2026-12-16 (`ROT_SLOTRANK`; the user's Long Beach: Bill Russell, TAL 87, at 0 minutes while Divac, 77, backed up Robinson): in a
  // slot, a player ranked `gap`+ higher (`rankKey`) with fewer minutes there than one ranked lower takes that one's minutes in it.
  if (ROT_SLOTRANK > 0) for (const sl of STARTER_SLOTS) {
    const list = slots[sl] ?? [];
    const key = (id: string) => { const p = roster.find((x) => x.id === id); return p ? rankKey(p) : 0; };
    const listed = new Set(list.map((x) => x.playerId));
    // A rostered player with no minutes anywhere who plays this slot is a candidate too.
    const idle = roster.filter((p) => !listed.has(p.id) && !STARTER_SLOTS.some((t) => (slots[t] ?? []).some((x) => x.playerId === p.id && x.minutes > 0)) && (p.primaryPosition === sl || positionFitMultiplier(p, sl) > 0));
    for (const p of idle) list.push({ playerId: p.id, minutes: 0 });
    for (const lo of [...list].sort((a, b) => key(a.playerId) - key(b.playerId))) {
      if (lo.minutes <= 0) continue;
      const total = (id: string) => STARTER_SLOTS.reduce((sum, t) => sum + ((slots[t] ?? []).find((x) => x.playerId === id)?.minutes ?? 0), 0) + (list.find((x) => x.playerId === id && !(slots[sl] ?? []).includes(x))?.minutes ?? 0);
      const hi = list.filter((x) => x !== lo && x.playerId !== lo.playerId && key(x.playerId) >= key(lo.playerId) + ROT_SLOTRANK && x.minutes < lo.minutes && total(x.playerId) + lo.minutes - x.minutes <= MAX_MINUTES_PER_PLAYER).sort((a, b) => key(b.playerId) - key(a.playerId))[0];
      if (!hi) continue;
      const t = hi.minutes; hi.minutes = lo.minutes; lo.minutes = t;
    }
    slots[sl] = list.filter((x) => x.minutes > 0 || list.indexOf(x) < (rotation.slots[sl] ?? []).length);
  }
  return { ...rotation, slots };
}
const ROT_SLOTRANK = Number(envVar('ROT_SLOTRANK') ?? '5');
/**
 * 2026-12-09 (`DC`, measurement; the user: "zamiast minut gracz podaje startera, głównego zmiennika i awaryjnego"): a depth
 * chart lists, per slot, a starter, a main backup and an emergency backup (who plays only in foul trouble, 0 minutes in
 * the rating); a player holds roles at two slots at most. The minutes come from the same rank profile (`byRank`), but
 * only over the chart's starters and main backups — no `ROT_ALL` / `ROT_FLEX` listing and no new stints elsewhere.
 * Off by default until measured.
 */
export const DC = (envVar('DC') ?? '1') === '1';
export const DC_MAX_SLOTS = 2;
const DC_MIN = Number(envVar('DC_MIN') ?? '0');
const DC_FLEX = Number(envVar('DC_FLEX') ?? '2');
export const DC_MAX_ALL = Number(envVar('DC_MAX_ALL') ?? '3');
export const DC_AUTO = (envVar('DC_AUTO') ?? '1') === '1';
const DC_POST = (envVar('DC_POST') ?? '0') === '1';
const DC_TIER = (envVar('DC_TIER') ?? '1') === '1';
/** 2026-12-09 (`DC_ROLES` 3, the user's option c): a third playing role per slot, the rotation player (short minutes). */
export const DC_ROLES = Number(envVar('DC_ROLES') ?? '3');
export interface DepthChartEntry { starter?: string; backup?: string; rotation?: string; emergency?: string }
export type DepthChart = Record<Position, DepthChartEntry>;
/** The chart a built rotation implies: each slot's first listed player starts, the one with the most minutes after him
 * backs up (a player already at `DC_MAX_SLOTS` slots is passed over), the best remaining player who can play it is the
 * emergency backup. */
const POS_ORDER: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
function positionDistance(p: PlayerSpan, slot: Position): number {
  return Math.min(...[p.primaryPosition, ...(p.secondaryPositions ?? [])].map((pos) => Math.abs(POS_ORDER.indexOf(pos as Position) - POS_ORDER.indexOf(slot))));
}
export function depthChartFromRotation(roster: PlayerSpan[], rotation: Rotation): DepthChart {
  const chart = {} as DepthChart;
  const count = new Map<string, number>();
  const inc = (id?: string) => { if (id) count.set(id, (count.get(id) ?? 0) + 1); };
  for (const slot of STARTER_SLOTS) { const st = (rotation.slots[slot] ?? []).find((a) => a.minutes > 0)?.playerId; chart[slot] = { starter: st }; inc(st); }
  const core = new Set(STARTER_SLOTS.map((sl) => chart[sl].starter).filter((x): x is string => !!x));
  const slotOrder = [...STARTER_SLOTS].sort((a, b) => Math.max(0, ...(rotation.slots[b] ?? []).slice(1).map((x) => x.minutes)) - Math.max(0, ...(rotation.slots[a] ?? []).slice(1).map((x) => x.minutes)));
  for (const slot of slotOrder) {
    const st = chart[slot].starter;
    const bk = (rotation.slots[slot] ?? []).filter((a) => a.minutes > 0 && a.playerId !== st && !core.has(a.playerId) && (count.get(a.playerId) ?? 0) < DC_MAX_SLOTS).sort((a, b) => b.minutes - a.minutes)[0]?.playerId;
    chart[slot].backup = bk; inc(bk); if (bk) core.add(bk);
  }
  // A slot left without a main backup takes the best rostered player who holds no core role and can play it.
  for (const slot of STARTER_SLOTS) if (!chart[slot].backup) {
    const fits = roster.filter((p) => p.id !== chart[slot].starter && positionFitMultiplier(p, slot) > 0 && (count.get(p.id) ?? 0) < DC_MAX_SLOTS).sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
    const bk = (fits.find((p) => !core.has(p.id)) ?? fits[0])?.id;
    chart[slot].backup = bk; inc(bk); if (bk) core.add(bk);
  }
  if (DC_ROLES >= 3) for (const slot of slotOrder) {
    const taken = new Set([chart[slot].starter, chart[slot].backup]);
    const rt = (rotation.slots[slot] ?? []).filter((a) => a.minutes > 0 && !taken.has(a.playerId) && (count.get(a.playerId) ?? 0) < DC_MAX_SLOTS).sort((a, b) => b.minutes - a.minutes)[0]?.playerId;
    chart[slot].rotation = rt; inc(rt);
  }
  const tal = (id: string) => effectiveTalent(roster.find((p) => p.id === id)!);
  for (const slot of STARTER_SLOTS) {
    const taken = new Set([chart[slot].starter, chart[slot].backup, chart[slot].rotation]);
    // 2026-12-09 (the user: every team should fill all three roles): the emergency role does not count toward the
    // two-slot limit, and a slot with no one who fits takes the closest fit on the roster.
    // 2026-12-10 (the user: "jeden gracz maksymalnie na 3 pozycjach"): emergency included, three positions at most.
    const free = roster.filter((p) => !taken.has(p.id) && (count.get(p.id) ?? 0) < DC_MAX_ALL);
    const em = (free.filter((p) => positionFitMultiplier(p, slot) > 0).sort((a, b) => tal(b.id) - tal(a.id))[0]
      // 2026-12-11 (the user: Curry as the emergency C): with no one who fits, the nearest position on the floor (a PF for a
      // C, a SG for a PG), then talent — not the best player at any position.
      ?? free.sort((a, b) => positionDistance(a, slot) - positionDistance(b, slot) || tal(b.id) - tal(a.id))[0])?.id;
    chart[slot].emergency = em; inc(em);
  }
  return chart;
}
/** The rotation a chart lists (starter 34, main backup 14 as seeds; `rankMinutesStrict` sets the real minutes). */
export function rotationFromDepthChart(roster: PlayerSpan[], chart: DepthChart): Rotation {
  const slots = emptySlots();
  for (const slot of STARTER_SLOTS) {
    const { starter, backup } = chart[slot] ?? {};
    if (starter) slots[slot].push({ playerId: starter, minutes: backup ? 34 : 48 });
    if (backup) slots[slot].push({ playerId: backup, minutes: starter ? 14 : 48 });
    const rt = chart[slot]?.rotation;
    // 2026-12-09 (the user, item 15: Jalen Williams as an emergency PG read zero): an emergency man who cannot play
    // the slot at all is not given minutes there — he comes in only in foul trouble, so he costs the rating nothing.
    const rtPlayer = rt ? roster.find((p) => p.id === rt) : undefined;
    if (rt && DC_ROLES >= 3 && (!rtPlayer || positionFitMultiplier(rtPlayer, slot) > 0)) slots[slot].push({ playerId: rt, minutes: 6 });
  }
  return { slots };
}
/** `rankMinutes` over a depth chart's own listing only. */
export function rankMinutesStrict(roster: PlayerSpan[], rotation: Rotation): Rotation {
  const listed = STARTER_SLOTS.flatMap((slot) => resolve(roster, rotation.slots[slot] ?? [], slot));
  // 2026-12-09 (`DC_FLEX`, measurement): hidden from the chart, the players it lists (1 = starters, 2 = starters and
  // backups) also take stints at the other slots they really play, as the built rotation does (`ROT_FLEX`).
  if (DC_FLEX > 0) for (const slot of STARTER_SLOTS) (rotation.slots[slot] ?? []).slice(0, DC_FLEX).forEach((a) => {
    const p = roster.find((x) => x.id === a.playerId); if (!p) return;
    for (const sl of STARTER_SLOTS) if (!listed.some((r) => r.player.id === p.id && r.slot === sl) && isRealPositionFit(p, sl)) listed.push({ slot: sl, player: p, minutes: 1 });
  });
  const roleTier = new Map<string, number>();
  for (const slot of STARTER_SLOTS) (rotation.slots[slot] ?? []).forEach((a, i) => roleTier.set(a.playerId, Math.min(roleTier.get(a.playerId) ?? 9, i)));
  const rows = byRank(listed, true, DC_TIER ? roleTier : undefined);
  // 2026-12-09 (`DC_MIN`, the user: "minut nie ma być" — every role in the chart counts): no listed role weighs under
  // `DC_MIN` minutes; the difference comes from the slot's biggest share.
  if (DC_MIN > 0) for (const slot of STARTER_SLOTS) {
    const mine = rows.filter((r) => r.slot === slot);
    for (const r of mine) {
      if (r.minutes >= DC_MIN) continue;
      const need = DC_MIN - r.minutes;
      const from = mine.filter((x) => x !== r).sort((a, b) => b.minutes - a.minutes)[0];
      if (!from || from.minutes - need < DC_MIN) continue;
      from.minutes -= need; r.minutes = DC_MIN;
    }
  }
  const slots = { ...rotation.slots };
  for (const slot of STARTER_SLOTS) {
    const mine = rows.filter((r) => r.slot === slot);
    const floors = mine.map((r) => Math.floor(r.minutes));
    let left = 48 - floors.reduce((a, b) => a + b, 0);
    const order = mine.map((r, i) => [r.minutes - floors[i], i] as const).sort((a, b) => b[0] - a[0]);
    for (const [, i] of order) { if (left <= 0) break; floors[i]++; left--; }
    slots[slot] = mine.map((r, i) => ({ playerId: r.player.id, minutes: floors[i] }));
  }
  return { slots };
}
const PO_PROF = Number(envVar('PO_PROF') ?? '0.6');
const ROT_ZERO_FIT = (envVar('ROT_ZERO_FIT') ?? '1') === '1';
const ROT_PROF_N = Number(envVar('ROT_PROF_N') ?? '8');
function byRank(rows: ResolvedSlotAssignment[], strict = false, roleTier?: Map<string, number>): ResolvedSlotAssignment[] {
  // Every player the rotation lists takes part (a zero-minute row starts from one minute), so the ninth man plays his share.
  const out = rows.map((r) => ({ ...r, minutes: r.minutes > 0 ? r.minutes : 1 }));
  const live = [...new Set(out.map((r) => r.player))];
  if (live.length < 5) return out;
  // Depth chart: starters first, then main backups, then rotation players, each by TAL.
  const ranked = [...live].sort((a, b) => (roleTier ? (roleTier.get(a.id) ?? 9) - (roleTier.get(b.id) ?? 9) : 0) || rankKey(b) - rankKey(a));
  // 2026-12-10 (`ROT_PROF_N`, measurement; the user: Kawhi 2015-17 under Paul George — with Kawhi the built rotation listed
  // Portis as a ninth man, the profile spread over nine ranks and every starter lost 3-6 minutes): ranks past `ROT_PROF_N`
  // start at zero and take only what the others' ceilings leave (0 = off).
  // 2026-12-10 (`PO_PROF`, measurement; the user: aim at 0.60 on real playoff series — a playoff rotation is shorter and the
  // stars play more): the rank profile raised to the power 1 + `PO_PROF`, the top ranks taking a bigger share (0 = as before).
  const prof = RANK_PROFILE.slice(0, ranked.length).map((v, i) => (ROT_PROF_N && i >= ROT_PROF_N ? 0.001 : PO_PROF ? Math.pow(v, 1 + PO_PROF) : v));
  const k = 240 / prof.reduce((a, b) => a + b, 0);
  const target = new Map(ranked.map((p, i) => [p.id, (prof[i] ?? 0) * k]));
  // The game's own per-player ceilings (card tier, durability) hold: what a capped player can't take goes to the rest by share.
  // A player the built rotation already gave minutes past his ceiling (a scrub covering an empty slot) keeps that room.
  const built = new Map<string, number>(); for (const r of rows) built.set(r.player.id, (built.get(r.player.id) ?? 0) + Math.max(0, r.minutes));
  const cap = new Map(ranked.map((p) => [p.id, Math.min(maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER), Math.max(playableMinutesCap(p, MAX_MINUTES_PER_PLAYER), built.get(p.id) ?? 0))]));
  for (let it = 0; it < 8; it++) {
    let excess = 0;
    for (const p of ranked) { const t = target.get(p.id)!, c = cap.get(p.id)!; if (t > c) { excess += t - c; target.set(p.id, c); } }
    if (excess < 0.01) break;
    const open = ranked.filter((p) => target.get(p.id)! < cap.get(p.id)! - 0.01);
    const w = open.reduce((a, p) => a + target.get(p.id)!, 0);
    if (w <= 0) break;
    for (const p of open) target.set(p.id, target.get(p.id)! + (excess * target.get(p.id)!) / w);
  }
  // 2026-12-03 (`ROT_SLOTCUT`, measurement; the user: Hakeem 97 at 24 minutes beside Gasol and Ostertag, all C-only): when
  // the players who only play one slot want more than its 48 minutes, the slot is cut from the lowest-ranked up instead
  // of proportionally; what they lose goes to the others by share.
  if (ROT_SLOTCUT) for (let it = 0; it < 3; it++) {
    let moved = 0;
    for (const slot of STARTER_SLOTS) {
      const only = ranked.filter((p) => { const sl = new Set(out.filter((r) => r.player.id === p.id).map((r) => r.slot)); return sl.size === 1 && sl.has(slot); });
      let over = only.reduce((a, p) => a + target.get(p.id)!, 0) - 48;
      for (const p of [...only].reverse()) {
        if (over <= 0.01) break;
        const keep = p === only[0] ? target.get(p.id)! : Math.max(MIN_STINT, target.get(p.id)! - over);
        const cut = target.get(p.id)! - keep; if (cut <= 0) continue;
        target.set(p.id, keep); over -= cut; moved += cut;
        const open = ranked.filter((q) => !only.includes(q) && target.get(q.id)! < cap.get(q.id)! - 0.01);
        const w = open.reduce((a, q) => a + target.get(q.id)!, 0);
        if (w > 0) for (const q of open) target.set(q.id, Math.min(cap.get(q.id)!, target.get(q.id)! + (cut * target.get(q.id)!) / w));
      }
    }
    if (moved < 0.01) break;
  }
  for (let it = 0; it < 25; it++) {
    for (const p of live) { const mine = out.filter((r) => r.player.id === p.id && r.minutes > 0); const tot = mine.reduce((a, r) => a + r.minutes, 0); const t = target.get(p.id) ?? 0; if (tot > 0) for (const r of mine) r.minutes *= t / tot; }
    for (const slot of STARTER_SLOTS) { const mine = out.filter((r) => r.slot === slot && r.minutes > 0); const tot = mine.reduce((a, r) => a + r.minutes, 0); if (tot > 0) for (const r of mine) r.minutes *= 48 / tot; }
  }
  // The slot balancing can push a player past his ceiling (LeBron 47 of 40): his excess at a slot goes to the others
  // listed there who still have room, best-ranked first.
  const totalOf = (id: string) => out.filter((r) => r.player.id === id).reduce((a, r) => a + r.minutes, 0);
  for (let pass = 0; pass < 4; pass++) {
    for (const p of ranked) {
      let over = totalOf(p.id) - cap.get(p.id)!;
      if (over <= 0.01) continue;
      for (const r of out.filter((x) => x.player.id === p.id).sort((a, b) => b.minutes - a.minutes)) {
        for (const q of out.filter((x) => x.slot === r.slot && x.player.id !== p.id).sort((a, b) => ranked.indexOf(a.player) - ranked.indexOf(b.player))) {
          if (over <= 0.01) break;
          const room = cap.get(q.player.id)! - totalOf(q.player.id);
          const move = Math.min(over, r.minutes, Math.max(0, room));
          if (move <= 0) continue;
          r.minutes -= move; q.minutes += move; over -= move;
        }
        // No one listed there has room: a teammate who can play the slot (best-ranked first) takes a new stint.
        if (!strict) for (const q of ranked) {
          if (over <= 0.01) break;
          if (q.id === p.id || out.some((x) => x.slot === r.slot && x.player.id === q.id) || positionFitMultiplier(q, r.slot) <= 0) continue;
          const room = cap.get(q.id)! - totalOf(q.id);
          const move = Math.min(over, r.minutes, Math.max(0, room));
          if (move <= 0) continue;
          r.minutes -= move; out.push({ slot: r.slot, player: q, minutes: move }); over -= move;
        }
      }
    }
  }
  // 2026-12-02 (the user's screenshots: Mullin 1 minute at SG, Jalen Williams 2 at PF): no stint under `MIN_STINT` minutes —
  // it goes to the others at that slot who have room, best-ranked first.
  for (const slot of STARTER_SLOTS) {
    for (const r of out.filter((x) => x.slot === slot && x.minutes > 0 && x.minutes < MIN_STINT)) {
      let give = r.minutes;
      for (const q of out.filter((x) => x.slot === slot && x !== r && x.minutes >= MIN_STINT).sort((a, b) => ranked.indexOf(a.player) - ranked.indexOf(b.player))) {
        const room = cap.get(q.player.id)! - totalOf(q.player.id);
        const move = Math.min(give, Math.max(0, room));
        q.minutes += move; give -= move;
        if (give <= 0.01) break;
      }
      // A reserve who can play the slot and has room (the user: "czemu drugi rezerwowy nie przejmie") takes a full
      // `MIN_STINT`: the short stint plus the rest from the slot's starter.
      if (give > 0.01) {
        const starterRow = out.filter((x) => x.slot === slot && x !== r).sort((a, b) => b.minutes - a.minutes)[0];
        const sub = strict ? undefined : ranked.find((q) => q.id !== r.player.id && !out.some((x) => x.slot === slot && x.player.id === q.id && x.minutes > 0) && positionFitMultiplier(q, slot) > 0 && cap.get(q.id)! - totalOf(q.id) >= MIN_STINT);
        if (sub && starterRow && starterRow.minutes - (MIN_STINT - give) >= MIN_STINT) {
          starterRow.minutes -= MIN_STINT - give;
          const existing = out.find((x) => x.slot === slot && x.player.id === sub.id);
          if (existing) existing.minutes = MIN_STINT; else out.push({ slot, player: sub, minutes: MIN_STINT });
          give = 0;
        }
      }
      // Everyone there at his card ceiling (the user: "niech ktoś przekroczy liczbę minut"): the stint goes past it, by
      // under `MIN_STINT`, never past his durability.
      if (give > 0.01) for (const q of out.filter((x) => x.slot === slot && x !== r && x.minutes >= MIN_STINT).sort((a, b) => ranked.indexOf(a.player) - ranked.indexOf(b.player))) {
        const room = maxSustainableMinutes(q.player, MAX_MINUTES_PER_PLAYER) - totalOf(q.player.id);
        const move = Math.min(give, Math.max(0, room));
        q.minutes += move; give -= move;
        if (give <= 0.01) break;
      }
      r.minutes = give > 0.01 ? r.minutes - (r.minutes - give) : 0;
    }
  }
  return out;
}
const MIN_STINT = 5;
/**
 * 2026-12-02 (`BK_CAP`, measurement; the user: a classic PF behind LeBron for 16-30 minutes, Splitter at 30): no reserve
 * plays more than `BK_CAP` minutes in all; what he gives up at a slot goes to that slot's starter, up to `BK_STARTER_MAX`
 * minutes in all for the starter.
 */
const BK_CAP = Number(envVar('BK_CAP') ?? '0');
const BK_STARTER_MAX = Number(envVar('BK_STARTER_MAX') ?? '40');
function capReserves(rows: ResolvedSlotAssignment[]): ResolvedSlotAssignment[] {
  const out = rows.map((r) => ({ ...r }));
  const firstOf = new Map<Position, ResolvedSlotAssignment>();
  for (const r of out) if (r.minutes > 0 && !firstOf.has(r.slot)) firstOf.set(r.slot, r);
  const starterIds = new Set([...firstOf.values()].map((r) => r.player.id));
  const total = (id: string) => out.filter((r) => r.player.id === id).reduce((a, r) => a + r.minutes, 0);
  for (const id of new Set(out.filter((r) => !starterIds.has(r.player.id)).map((r) => r.player.id))) {
    let over = total(id) - BK_CAP;
    if (over <= 0) continue;
    for (const r of out.filter((x) => x.player.id === id).sort((a, b) => b.minutes - a.minutes)) {
      if (over <= 0) break;
      const st = firstOf.get(r.slot);
      if (!st) continue;
      const room = Math.max(0, BK_STARTER_MAX - total(st.player.id));
      const move = Math.min(over, r.minutes, room);
      r.minutes -= move; st.minutes += move; over -= move;
    }
  }
  return out;
}

/**
 * The first assignment at each slot is the designated starter.
 *
 * `autoAssignRotation` deliberately writes the primary selected by the exact starter search
 * first, and `RotationBuilder` exposes that same first row as `-- starter --`. Later rotation
 * rebalancing can move part of that player's workload to a real secondary position without
 * changing their lineup status. Re-deriving the starter from the largest single-slot minutes
 * therefore misclassified cases such as Paul George (22 SF + 8 PF) behind a 26-minute SF
 * backup. Keep the stored lineup identity authoritative; use the first valid positive-minute
 * assignment as a defensive fallback for malformed/imported rotations.
 */
export function primaryStarters(team: Team): ResolvedSlotAssignment[] {
  if (!team.rotation) return [];
  const result: ResolvedSlotAssignment[] = [];
  for (const slot of STARTER_SLOTS) {
    const resolved = resolve(team.roster, team.rotation.slots[slot] ?? [], slot);
    if (resolved.length === 0) continue;
    const designated = resolved.find((entry) => entry.minutes > 0) ?? resolved[0];
    result.push(designated);
  }
  return result;
}

/** Every rostered player who isn't the primary starter at some slot, including 0-minute deep bench. */
export function benchWithMinutes(team: Team): { player: PlayerSpan; minutes: number }[] {
  const primaryIds = new Set(primaryStarters(team).map((s) => s.player.id));
  return team.roster
    .filter((p) => !primaryIds.has(p.id))
    .map((p) => ({ player: p, minutes: totalMinutesForPlayer(team.rotation, p.id) }));
}

/**
 * 2026-12-16 (`PO_SIM`; the user approved playoff tightening): a rotation shortened the way playoff rotations are — each player's
 * minutes in all go by minutes^`power`, back to 240, nobody past `cap` (as the series judge's real teams); his slots scale with
 * him and each slot is brought back to 48 (a few rounds of both, iterative proportional fitting).
 */
export function playoffRotation(rotation: Rotation, power: number, cap: number): Rotation {
  const cells = (Object.entries(rotation.slots) as [Position, Rotation['slots'][Position]][]).flatMap(([slot, list]) => list.filter((x) => x.minutes > 0).map((x) => ({ slot, x: { ...x } })));
  const total = new Map<string, number>();
  for (const c of cells) total.set(c.x.playerId, (total.get(c.x.playerId) ?? 0) + c.x.minutes);
  const ids = [...total.keys()];
  const w = ids.map((id) => Math.pow(total.get(id)!, power));
  const target = new Map<string, number>();
  const capped = new Set<string>();
  for (let it = 0; it < 10; it++) {
    const free = 240 - capped.size * cap;
    const ws = ids.reduce((a, id, i) => a + (capped.has(id) ? 0 : w[i]), 0) || 1;
    let changed = false;
    ids.forEach((id, i) => {
      const t = capped.has(id) ? cap : (free * w[i]) / ws;
      if (!capped.has(id) && t > cap) { capped.add(id); changed = true; }
      target.set(id, Math.min(cap, t));
    });
    if (!changed) break;
  }
  for (let it = 0; it < 30; it++) {
    const now = new Map<string, number>();
    for (const c of cells) now.set(c.x.playerId, (now.get(c.x.playerId) ?? 0) + c.x.minutes);
    for (const c of cells) c.x.minutes *= target.get(c.x.playerId)! / (now.get(c.x.playerId) || 1);
    const slotSum = new Map<Position, number>();
    for (const c of cells) slotSum.set(c.slot, (slotSum.get(c.slot) ?? 0) + c.x.minutes);
    for (const c of cells) c.x.minutes *= 48 / (slotSum.get(c.slot) || 48);
  }
  const slots = Object.fromEntries((Object.keys(rotation.slots) as Position[]).map((s) => [s, [] as Rotation['slots'][Position]])) as Rotation['slots'];
  for (const c of cells) slots[c.slot].push(c.x);
  for (const list of Object.values(slots)) {
    let acc = 0;
    for (const x of list) { x.minutes = Math.round(x.minutes); acc += x.minutes; }
    const top = [...list].sort((a, b) => b.minutes - a.minutes)[0];
    if (top) top.minutes += 48 - acc;
    list.sort((a, b) => b.minutes - a.minutes);
  }
  return { ...rotation, slots: Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, v.filter((x) => x.minutes > 0)])) as Rotation['slots'] };
}

/**
 * 2026-12-16 (the user's league optimisation: Portland's Bosh at 48 minutes, the only natural centre): a built rotation where a
 * player runs past `cap` gives the excess, slot by slot, to the teammate under the cap who can play there (fit > 0) and has the
 * most room; slot totals hold. Applied to the CPU's rotation (`aiRotation`).
 */
export function capRotation(roster: PlayerSpan[], rotation: Rotation, cap = MAX_MINUTES_PER_PLAYER): Rotation {
  const slots = Object.fromEntries(Object.entries(rotation.slots).map(([k, l]) => [k, (l ?? []).map((x) => ({ ...x }))])) as Rotation['slots'];
  const total = () => { const t = new Map<string, number>(); for (const l of Object.values(slots)) for (const x of l ?? []) t.set(x.playerId, (t.get(x.playerId) ?? 0) + x.minutes); return t; };
  const can = (p: PlayerSpan, sl: Position) => p.primaryPosition === sl || positionFitMultiplier(p, sl) > 0;
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    const t = total();
    for (const sl of STARTER_SLOTS) for (const x of slots[sl] ?? []) {
      let over = (t.get(x.playerId) ?? 0) - cap;
      if (over <= 0.5) continue;
      const ORDER5: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
      const dist = (p: PlayerSpan) => Math.abs(ORDER5.indexOf(p.primaryPosition as Position) - ORDER5.indexOf(sl));
      const fit = roster.filter((p) => p.id !== x.playerId && can(p, sl) && (t.get(p.id) ?? 0) < cap).sort((a, b) => (t.get(a.id) ?? 0) - (t.get(b.id) ?? 0) || effectiveTalent(b) - effectiveTalent(a));
      // Nobody else can play the slot (one natural centre): the nearest position covers it in an emergency — the team score
      // charges him for playing out of position, instead of the lone big playing 48.
      const emergency = fit.length ? [] : roster.filter((p) => p.id !== x.playerId && dist(p) === 1 && (t.get(p.id) ?? 0) < cap).sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
      const helpers = [...fit, ...emergency];
      for (const h of helpers) {
        if (over <= 0.5) break;
        const give = Math.min(over, x.minutes, cap - (t.get(h.id) ?? 0));
        if (give <= 0) continue;
        x.minutes -= give; over -= give;
        const row = (slots[sl] ?? []).find((e) => e.playerId === h.id);
        if (row) row.minutes += give; else (slots[sl] ??= []).push({ playerId: h.id, minutes: give });
        t.set(x.playerId, (t.get(x.playerId) ?? 0) - give); t.set(h.id, (t.get(h.id) ?? 0) + give);
        moved = true;
      }
    }
    if (!moved) break;
  }
  // Minutes laid where a player cannot play (Embiid 25 at PG beside a bench point guard on 0): they go to the best player who can
  // play there and has room under the cap; the displaced player then takes as many back at a slot he plays, from the weakest
  // player there.
  {
    const t = total();
    for (const sl of STARTER_SLOTS) for (const x of [...(slots[sl] ?? [])]) {
      const px = roster.find((p) => p.id === x.playerId);
      if (!px || x.minutes <= 0 || can(px, sl)) continue;
      const take = roster.filter((p) => p.id !== px.id && can(p, sl) && (t.get(p.id) ?? 0) < cap).sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
      for (const h of take) {
        if (x.minutes <= 0) break;
        const give = Math.min(x.minutes, cap - (t.get(h.id) ?? 0));
        if (give <= 0) continue;
        x.minutes -= give;
        const row = (slots[sl] ?? []).find((e) => e.playerId === h.id);
        if (row) row.minutes += give; else (slots[sl] ??= []).push({ playerId: h.id, minutes: give });
        t.set(h.id, (t.get(h.id) ?? 0) + give); t.set(px.id, (t.get(px.id) ?? 0) - give);
        // px takes `give` back at his own slots from the weakest player there
        let back = give;
        for (const own of STARTER_SLOTS.filter((o) => can(px, o))) {
          const weak = (slots[own] ?? []).filter((e) => e.playerId !== px.id && e.minutes > 0).map((e) => ({ e, p: roster.find((q) => q.id === e.playerId)! })).filter((w) => w.p && effectiveTalent(w.p) < effectiveTalent(px)).sort((a, b) => effectiveTalent(a.p) - effectiveTalent(b.p));
          for (const w of weak) {
            if (back <= 0) break;
            const m = Math.min(back, w.e.minutes);
            w.e.minutes -= m; back -= m;
            const mine = (slots[own] ?? []).find((e) => e.playerId === px.id);
            if (mine) mine.minutes += m; else (slots[own] ??= []).push({ playerId: px.id, minutes: m });
            t.set(px.id, (t.get(px.id) ?? 0) + m); t.set(w.p.id, (t.get(w.p.id) ?? 0) - m);
          }
          if (back <= 0) break;
        }
      }
    }
  }
  for (const sl of STARTER_SLOTS) {
    const l = slots[sl] ?? [];
    let acc = 0; for (const x of l) { x.minutes = Math.round(x.minutes); acc += x.minutes; }
    const top = [...l].sort((a, b) => b.minutes - a.minutes)[0]; if (top) top.minutes += 48 - acc;
    slots[sl] = l.filter((x) => x.minutes > 0).sort((a, b) => b.minutes - a.minutes);
  }
  return { ...rotation, slots };
}

/**
 * 2026-12-22 (`ROT_PAIRS`, domyślnie włączone — pomysł użytkownika): rotacja w parach PG/PG, SG/SG, SF/SF, PF/PF, C/C.
 * Każda pozycja: dwóch dzieli 48 minut według różnicy PRIME (`pairStarterMinutes`; do 2026-12-23 zawsze 34/14). Gracz trafia na swoją główną pozycję; gdy jest tam już dwóch,
 * na pozycję, którą umie zagrać (kompetencja 0.6+), a w ostateczności na najbliższą wolną. Tylko dla 10-osobowych składów.
 */
export const ROT_PAIRS = (envVar('ROT_PAIRS') ?? '1') === '1';
const PAIR_MINUTES = { starter: Number(envVar('ROT_PAIR_START') ?? '34') };
/**
 * 2026-12-23 (the user: with Jordan "nie powinienem być zmuszony wybierać backupa na 14 minut", and two alike "graliby
 * podobną liczbę minut"): one PRIME point between the two is one minute more for the better one, from 24/24 up to 38/10.
 * Over 8 full drafts drawn both ways the mean stays at 33 minutes, gold cards play 36-38, the same rosters move by a win
 * or so (3 at most), and the CPU makes 94% of the same first 32 picks. `ROT_PAIR_GAP=0` = the old fixed 34/14.
 */
export const PAIR_GAP = (envVar('ROT_PAIR_GAP') ?? '1') === '1';
export const pairStarterMinutes = (starter: PlayerSpan, backup: PlayerSpan): number =>
  PAIR_GAP ? 24 + Math.max(0, Math.min(14, primeOf(starter) - primeOf(backup))) : PAIR_MINUTES.starter;
/** Who holds the two spots at each position so far, the better one first. A third at a position (the Bomb, a daily whose rule leaves nobody else) takes an open spot elsewhere, the one he plays best. */
export function pairsAt(roster: PlayerSpan[]): Record<Position, PlayerSpan[]> {
  const at = Object.fromEntries(STARTER_SLOTS.map((s) => [s, [] as PlayerSpan[]])) as Record<Position, PlayerSpan[]>;
  const sorted = [...roster].sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
  const rest: PlayerSpan[] = [];
  for (const p of sorted) { if (at[p.primaryPosition] && at[p.primaryPosition].length < 2) at[p.primaryPosition].push(p); else rest.push(p); }
  for (const p of rest) {
    const open = STARTER_SLOTS.filter((s) => at[s].length < 2).sort((a, b) => positionCompetenceScore(p, b) - positionCompetenceScore(p, a));
    if (open[0]) at[open[0]].push(p);
  }
  return at;
}
/** The better one at this position first. */
const betterFirst = (two: PlayerSpan[], s: Position): PlayerSpan[] =>
  [...two].sort((x, y) => effectiveTalent(y) * positionCompetenceScore(y, s) - effectiveTalent(x) * positionCompetenceScore(x, s));
/** The two at each position, the starter first. */
export type Pairs = Record<Position, PlayerSpan[]>;
export function pairRotation(roster: PlayerSpan[]): Rotation | null {
  const pairs = defaultPairs(roster);
  return pairs && rotationOf(pairs);
}
export function defaultPairs(roster: PlayerSpan[]): Pairs | null {
  if (!ROT_PAIRS || roster.length !== 10) return null;
  const at = pairsAt(roster);
  return Object.fromEntries(STARTER_SLOTS.map((s) => [s, betterFirst(at[s], s)])) as Pairs;
}
/** Their minutes: by the gap in PRIME, and an even split when the weaker one starts. */
export const rotationOf = (pairs: Pairs): Rotation => ({
  slots: Object.fromEntries(STARTER_SLOTS.map((s) => {
    const [a, b] = pairs[s], starter = pairStarterMinutes(a, b);
    return [s, [{ playerId: a.id, minutes: starter }, { playerId: b.id, minutes: 48 - starter }]];
  })) as Rotation['slots'],
});

/**
 * 2026-12-30 (a player with Shai Gilgeous-Alexander and Luka Doncic, both point guards: "dajcie mi grać Luką i Shaiem"):
 * two players can switch spots, across positions too, when each really plays where the other stands.
 */
const playsAt = (p: PlayerSpan, s: Position) => p.primaryPosition === s || realSecondaryPositions(p).includes(s);
const spotOf = (pairs: Pairs, id: string) => STARTER_SLOTS.find((s) => pairs[s].some((p) => p.id === id))!;
export function canSwitch(pairs: Pairs, a: PlayerSpan, b: PlayerSpan): boolean {
  if (a.id === b.id) return false;
  const x = spotOf(pairs, a.id), y = spotOf(pairs, b.id);
  return x === y || (playsAt(a, y) && playsAt(b, x));
}
/** In one pair the starter goes to the bench. Across two positions each takes the other's place and the higher PRIME of each new pair starts, as the screen says. */
export function switchSpots(pairs: Pairs, a: PlayerSpan, b: PlayerSpan): Pairs {
  if (!canSwitch(pairs, a, b)) return pairs;
  const x = spotOf(pairs, a.id), y = spotOf(pairs, b.id);
  if (x === y) return { ...pairs, [x]: [...pairs[x]].reverse() };
  const put = (s: Position, out: PlayerSpan, into: PlayerSpan) => pairs[s].map((p) => (p.id === out.id ? into : p)).sort((p, q) => primeOf(q) - primeOf(p));
  return { ...pairs, [x]: put(x, a, b), [y]: put(y, b, a) };
}
/** The pairs as saved (names, since a player's years can still change), or null when they no longer fit this roster. */
export function pairsFromNames(roster: PlayerSpan[], names: Partial<Record<Position, string[]>>): Pairs | null {
  const base = defaultPairs(roster);
  if (!base) return null;
  const byName = new Map(roster.map((p) => [p.playerName, p]));
  const seen = new Set<string>();
  for (const s of STARTER_SLOTS) for (const n of names[s] ?? []) {
    const p = byName.get(n);
    if (p && (playsAt(p, s) || base[s].includes(p))) seen.add(n);
  }
  if (seen.size !== 10 || STARTER_SLOTS.some((s) => names[s]?.length !== 2)) return null;
  return Object.fromEntries(STARTER_SLOTS.map((s) => [s, names[s]!.map((n) => byName.get(n)!)])) as Pairs;
}

/** A room's rotation with its positions in the one order every screen uses (the database returns them in its own). */
export function roomRotation(r: Rotation): Rotation {
  return { ...r, slots: Object.fromEntries(STARTER_SLOTS.map((p) => [p, r.slots[p] ?? []])) as Rotation['slots'] };
}
