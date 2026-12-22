import { isBannedOldWindow } from './oldEra';
import { autoAssignRotation, totalMinutesForPlayer } from './rotation';
import type { PlayerSpan } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { draftPool } from '../data/draftPool';
import { DRAFT_EXPERIMENT } from './draftExperiment';
import { peakDraftPool } from './peakDraftPool';
import { meetsStarterStandard } from './starterStandard';
import { effectiveTalent } from './grades';
import { CAP_LIMIT, positionDistance } from './positions';

/**
 * Phase 2 of the "draft the player, then choose their span" mechanic (2026-08-03, user's own
 * design). Phase 1 (`peakDraftPool.ts` + the unchanged `draft.ts`/`aiDrafter.ts`) already
 * guarantees a legal 9-player roster using each player's PEAK span's FGA — so this step is NOT
 * about legality, it's a genuine re-optimization: given the 9 real players a team ended up with,
 * which span of EACH should actually be rostered to maximize total TAL under the same cap,
 * now that the full picture (all 9 picks) is known rather than decided one at a time mid-draft.
 */

/** Every real span option for a given player, across the full (non-peak-only) draft pool. */
export function spanOptionsFor(playerName: string): PlayerSpan[] {
  const key = normalizePlayerName(playerName);
  // 2026-12-22 (PEAK_ONLY; the user: only the peak): a player's only window is the one in the pool.
  if (DRAFT_EXPERIMENT.spanPoolMode === 'peak') { const pk = peakDraftPool.find((p) => normalizePlayerName(p.playerName) === key); if (pk) return [pk]; }
  return draftPool.filter((p) => normalizePlayerName(p.playerName) === key && !isBannedOldWindow(p));
}

/** FGA is continuous to one decimal place; discretized to integer "units" of 0.1 FGA for the
 * knapsack DP below — capUnits stays small (~1010 for the real 100.9 cap) regardless of scale,
 * so this costs nothing in practice. */
const FGA_SCALE = 10;
/** A post-draft cap optimization may trade a little peak quality for fit, but it must not turn
 * a third-round star into a completely different, pre-prime version of the same player. */
const MAX_POST_DRAFT_TALENT_DROP = 6;

/**
 * 2026-10-01, user-approved after a 100-draft audit (Vince Carter 1999-01 TAL 86 -> 2011-13 TAL
 * 61, Tatum 2022-24 87 -> 2017-19 60; 107 drops beyond the band on 99 of 1,600 teams): the span a
 * player was actually drafted at always stays an option. A late glue pick drafted far from his own
 * peak used to have no option inside the band at his drafted price, so tiers 1-2 below found no
 * cap-legal roster and tier 3 reopened every span of every player, trading a star down to fund the
 * rest. The drafted roster was cap-legal, so keeping each drafted span keeps tier 1 feasible.
 */
/*
 * 2026-10-01, user-approved (bench-quality pass): a swap also keeps the drafted span's primary
 * position and, if the drafted span met the starter standard (starterStandard.ts), that standard.
 * Bam Adebayo drafted at PF 2019-21 (TAL 77) was swapped to his C-primary 2020-22 (79) and became a
 * 12-minute backup centre while Bo Outlaw started at PF; Horry 2004-06 and Ingles 2016-18 were
 * swapped to higher-TAL windows that neither space nor defend. 200 drafts: rosters with 3+ centres
 * 1,044 -> 727, overall 79.58 -> 79.75.
 */
function peakProtectedOptions(options: PlayerSpan[], draftedSpan: PlayerSpan): PlayerSpan[] {
  if (options.length === 0) return options;
  const bestTalent = Math.max(...options.map(effectiveTalent));
  const keepsStandard = meetsStarterStandard(draftedSpan);
  return options.filter(
    (option) =>
      option.id === draftedSpan.id ||
      (effectiveTalent(option) >= bestTalent - MAX_POST_DRAFT_TALENT_DROP &&
        option.primaryPosition === draftedSpan.primaryPosition &&
        (!keepsStandard || meetsStarterStandard(option))),
  );
}

/**
 * The objective here is pure `Σ effectiveTalent` — it has no position/fit term. Without a bound,
 * a cheaper span at a *different* primary position (a wing's early SF years, a guard's SG-heavy
 * stint) can win, quietly moving a player off the position the draft built the roster's balance
 * around. Keep each player to spans within one position slot of the span they were drafted at
 * (SF↔PF, PG↔SG realistic; SF→C not). The drafted span itself is always distance 0, so this
 * never empties a player's list; if the position bound somehow would, fall back to the full set
 * for that player so the knapsack still has something to choose.
 */
function positionBoundedOptions(options: PlayerSpan[], draftedSpan: PlayerSpan): PlayerSpan[] {
  const bounded = options.filter(
    (option) => positionDistance(option.primaryPosition, draftedSpan.primaryPosition) <= 1,
  );
  return bounded.length > 0 ? bounded : options;
}

/**
 * Multiple-choice knapsack: choose exactly one span per player (from that player's own real
 * span options) maximizing total TAL, subject to the roster's combined FGA staying at or under
 * `capLimit`. `roster` needs `playerName` *and* `primaryPosition` from each entry: the name looks
 * up the span options, the drafted position bounds them (see `positionBoundedOptions` — the
 * objective is TAL-only and would otherwise drift a player off-position for a point of cheap TAL).
 *
 * DP over (player index, discretized FGA used so far) -> best total TAL, backtracked at the end
 * to recover which span was chosen for each player. `n` (roster size, 9) x `capUnits` (~1010) x
 * average options per player (~10-15) is a few hundred thousand operations at most — trivial.
 */
/**
 * 2026-10-28, step 7 (the user's export, Cheyenne #11: Conley taken at his 2022-24 window, TAL 75,
 * instead of his All-Defense peak): the knapsack summed TAL over all nine alike, so a starter's
 * window was traded down to buy points for the 8th and 9th men. Each player's TAL now counts by his
 * minutes in the drafted roster's own rotation (over 36, at least 0.1). On 64 AI-drafted teams the
 * post-draft windows cost -0.64 Overall against the drafted ones before, 0.00 now. A local search
 * on Overall itself finds ~+1.4 more, but at ~2 s a team it would freeze the screen after the draft
 * (TODO: in a worker).
 */
function minuteWeights(roster: PlayerSpan[]): number[] {
  const rotation = autoAssignRotation(roster);
  return roster.map((p) => Math.max(0.1, totalMinutesForPlayer(rotation, p.id) / 36));
}

export function optimizeSpans(roster: PlayerSpan[], capLimit: number = CAP_LIMIT): PlayerSpan[] {
  const n = roster.length;
  const allOptionsPerPlayer = roster.map((p) => spanOptionsFor(p.playerName));
  const positionBoundedPerPlayer = allOptionsPerPlayer.map((options, i) =>
    positionBoundedOptions(options, roster[i]),
  );
  const capUnits = Math.round(capLimit * FGA_SCALE);
  const weights = minuteWeights(roster);

  function solve(optionsPerPlayer: PlayerSpan[][]): PlayerSpan[] | null {
    if (optionsPerPlayer.some((options) => options.length === 0)) return null;

    const NEG_INF = -Infinity;
    // dp[i][w]: max minutes-weighted TAL using the first i players, with total discretized FGA <= w.
    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(capUnits + 1).fill(NEG_INF));
    const choice: number[][] = Array.from({ length: n + 1 }, () => new Array(capUnits + 1).fill(-1));
    dp[0].fill(0); // 0 players chosen: 0 value, valid at every capacity level.

    for (let i = 1; i <= n; i++) {
      const options = optionsPerPlayer[i - 1];
      for (let w = 0; w <= capUnits; w++) {
        for (let oi = 0; oi < options.length; oi++) {
          const cost = Math.round(options[oi].fga * FGA_SCALE);
          if (cost > w) continue;
          const prev = dp[i - 1][w - cost];
          if (prev === NEG_INF) continue;
          const value = prev + weights[i - 1] * effectiveTalent(options[oi]);
          if (value > dp[i][w]) {
            dp[i][w] = value;
            choice[i][w] = oi;
          }
        }
      }
    }

    // Best achievable value using AT MOST capUnits total — scan the final row for the max.
    let bestW = 0;
    for (let w = 0; w <= capUnits; w++) {
      if (dp[n][w] > dp[n][bestW]) bestW = w;
    }

    if (dp[n][bestW] === NEG_INF) return null;

    const result: PlayerSpan[] = new Array(n);
    let w = bestW;
    for (let i = n; i >= 1; i--) {
      const oi = choice[i][w];
      const span = optionsPerPlayer[i - 1][oi];
      result[i - 1] = span;
      w -= Math.round(span.fga * FGA_SCALE);
    }
    return result;
  }

  // Tiers, most-constrained first — each relaxation only kicks in if the previous genuinely can't
  // fit the cap:
  //   1. position-bounded AND within the peak-quality band  (the normal case)
  //   2. drop the position bound  (a player whose only affordable spans are at another position)
  //   3. drop the quality band too  (emergency legality — reopen every historical span)
  //   4. give up, keep the drafted roster
  return (
    solve(positionBoundedPerPlayer.map((options, i) => peakProtectedOptions(options, roster[i]))) ??
    solve(allOptionsPerPlayer.map((options, i) => peakProtectedOptions(options, roster[i]))) ??
    solve(allOptionsPerPlayer) ??
    roster
  );
}
