import { isBannedEraWindow, isBannedOldWindow } from './oldEra';
import type { PlayerSpan } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { draftPool } from '../data/draftPool';
import { tierContextWithSixthMan } from './sixthMan';
import { effectiveTalent } from './grades';
import { pb2PeakSpan } from './pb2Peak';
import { USER_WINDOW_ORDER } from '../data/userTierCalibration';
import { envVar } from './env';
const PB2_ON = (envVar('PB2') ?? '1') === '1';

/**
 * 2026-08-03, user's own ask (in Polish): draft the PLAYER first, choose which specific span
 * (career window) to actually roster afterward. This is the Phase 1 pool — one entry per real
 * player (328, down from `draftPool.json`'s 3113 spans), each represented by their single
 * highest-TAL ("peak") span.
 *
 * Load-bearing design choice: `draft.ts`/`aiDrafter.ts`/`positions.ts` all operate purely on
 * `PlayerSpan[]` and never care WHERE a span came from — so handing them this peak-only list
 * instead of the full multi-span pool makes Phase 1 behave EXACTLY like today's one-step draft
 * (same cap-legality math, same AI valuation, same dead-end/lookahead checks), with zero changes
 * to any of that machinery. The peak span's own FGA is what the cap-legality checks react to,
 * which is what closes the loophole a naive "cheapest possible span" version would have opened
 * (see the design discussion: without this, a team could draft 9 max-TAL players ignoring FGA
 * entirely, then dump them all into their cheapest spans in Phase 2 — using the PEAK span's real
 * cost in Phase 1 means the same real cap pressure exists at draft time as today).
 *
 * Phase 2 (`spanOptimizer.ts`) is what actually lets a team reconsider which span of an
 * already-drafted player to rostered, once the whole 9-player picture is known.
 */
/** How "two-way balanced" a span is, for breaking exact TAL ties below — the weaker of its two
 * normalized halves, same anchoring `twoWaySynergyBonus` (talent.ts) already uses for the same
 * "genuinely balanced beats one-sided" idea. */
function twoWayBalance(span: PlayerSpan): number {
  // Read through the (memoized, and in production builds precomputed — see precomputedTiers.ts)
  // tier context rather than calling computeOffensiveTalent/computeDefensiveTalent directly: its
  // `otal`/`dtal` ARE those two values, and going direct here forced the full talent pipeline to
  // run at start-up just to break ties (2026-09-24 load-time profile).
  const ctx = tierContextWithSixthMan(span);
  return Math.min(ctx.otal, ctx.dtal);
}

/**
 * The single "peak" span this game treats as a player's representative, keyed by normalized name.
 * Exported so `leanDraftPool.ts` can build on the exact same peak-selection + tiebreak logic
 * rather than a second copy that could drift.
 */
export function buildPeakSpanByName(keep: (span: PlayerSpan) => boolean = () => true, pb2Peaks = false): Map<string, PlayerSpan> {
  // Keyed by NORMALIZED name, not the raw string — the same reason every other name-matching
  // lookup in this project does (normalizePlayerName), so e.g. "Nikola Jokić" and "Nikola Jokic"
  // spellings from different data sources collapse into one Phase 1 pool entry instead of
  // silently letting the same real player appear twice under two different spellings.
  //
  // 2026-08-08, user's v0.2 rating batch: an exact TAL tie between a player's own spans used to
  // fall back to array order (whichever span this loop reached first) — found via Embiid, whose
  // real peak by any reasonable read (2020-22, genuinely two-way: 92 O-TAL/76 D-TAL) was being
  // silently passed over for a later, more offense-only-leaning tied span (2023-25, 99 O-TAL/71
  // D-TAL) purely because of iteration order, never even reaching the AI as an option. Added a
  // real tiebreak: on an exact TAL tie, prefer the more two-way-balanced span (higher
  // `twoWayBalance`, same "weaker of the two sides" idea `twoWaySynergyBonus` already uses
  // elsewhere) over array order. Checked the full blast radius before shipping
  // (`scripts/_v02_tiebreak_audit.ts`, deleted after use): 75 players have an exact peak-TAL tie
  // pool-wide, 26 of them get a different (always more-balanced, never a wild swing) pick under
  // this rule — Embiid included, now correctly landing on 2020-22.
  const bestByPlayer = new Map<string, PlayerSpan>();
  for (const span of draftPool) {
    if (!keep(span)) continue;
    const key = normalizePlayerName(span.playerName);
    const current = bestByPlayer.get(key);
    if (!current) {
      bestByPlayer.set(key, span);
      continue;
    }
    // 2026-08-19: switched to `effectiveTalent` (grades.ts) — the "peak" span this game actually
    // drafts as a player's representative should be their real, tier-capped best, matching every
    // other real gameplay decision now (see that function's own docstring).
    // 2026-12-22 (PB2): szczyt wg 2.0 (pb2Peak.ts), gdy gracz jest w 2.0; inaczej wg talentu 1.0.
    // 2026-12-24 (the user: "tak, LeBron 2012-14"): a player whose windows the user ordered by hand (`USER_WINDOW_ORDER`)
    // keeps that order's first window — 2.0 gave LeBron 2008-10, PRIME 96, while his 2012-14 reads 101.
    const p2 = pb2Peaks && PB2_ON && !USER_WINDOW_ORDER[span.playerName] ? pb2PeakSpan(span.playerName) : null;
    if (p2 && keep(p2)) { bestByPlayer.set(key, p2); continue; }
    const currentTal = effectiveTalent(current);
    const spanTal = effectiveTalent(span);
    if (spanTal > currentTal || (spanTal === currentTal && twoWayBalance(span) > twoWayBalance(current))) {
      bestByPlayer.set(key, span);
    }
  }
  return bestByPlayer;
}

const allPeaks = buildPeakSpanByName();
/** Every player's peak, old era included — the Daily Bomb's candidates read this, so past dailies replay unchanged. */
export const peakDraftPoolAll: PlayerSpan[] = [...allPeaks.values()];
/** 2026-12-02 (the user, oldEra.ts): Quick Five and the quick drafts draw no pre-1974 window but the all-time greats' —
 * a player whose peak is such a window drafts his best later window instead, or not at all. */
export const peakDraftPool: PlayerSpan[] = [...buildPeakSpanByName((s) => !isBannedOldWindow(s)).values()];

/** 2026-12-22: the All-Time Draft's pool — each player's Primeball 2.0 peak, and the era line (`isBannedEraWindow`). Mini,
 * Draw Five and the dailies keep `peakDraftPool` (their fives were tuned on it; testDailyDraft). */
export const allTimePeakPool: PlayerSpan[] = [...buildPeakSpanByName((s) => !isBannedOldWindow(s) && !isBannedEraWindow(s), true).values()];
