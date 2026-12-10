import type { PlayerSpan } from '../data/schema';
import { displayTierForSpan, overallTierForSpan, type OverallTier } from './grades';
import { tierContextWithSixthMan } from './sixthMan';
import { realMinutesCapForSpan } from './usageLookup';
import { playoffMinutesPerGame } from './playoffBpm2Lookup';
import { maxSustainableMinutes } from './durability';

export interface TierMinuteProfile {
  optimal: number;
  minimal: number | null;
  ceiling: number;
}

/** One source of truth for both automatic minute allocation and rotation grading. */
const TIER_MINUTE_PROFILE: Record<OverallTier, TierMinuteProfile> = {
  // 2026-11-04, the user (Jordan 1988-90 at 35 minutes): the very best carry a heavier load.
  GOAT: { optimal: 38, minimal: 34, ceiling: 40 },
  'Legend': { optimal: 37, minimal: 32, ceiling: 40 },
  MVP: { optimal: 36, minimal: 32, ceiling: 40 },
  'All-NBA': { optimal: 34, minimal: 24, ceiling: 40 },
  'All-star': { optimal: 32, minimal: 24, ceiling: 38 },
  Starter: { optimal: 24, minimal: null, ceiling: 32 },
  'Sixth Man': { optimal: 28, minimal: null, ceiling: 28 },
  'Role Player': { optimal: 16, minimal: null, ceiling: 24 },
  'Bench Warmer': { optimal: 8, minimal: null, ceiling: 16 },
  'Cigarette Butt': { optimal: 0, minimal: null, ceiling: 8 },
};

const MAX_REAL_MINUTES_CEILING = 40;
/**
 * 2026-10-01, the user ("wysocy rzadko kiedy grają tyle minut", then the star minutes comparison):
 * every star played ~37-38 minutes, while real playoff minutes run from Embiid 2019-21 (32.9) and
 * Giannis 2018-20 (33.8) to Hakeem 1992-94 (43.1) and Wilt 1967-69 (47.2). A star's ceiling is his
 * real playoff minutes per game (8+ playoff games in the span), else his real regular-season minutes
 * plus `PLAYOFF_MINUTES_MARGIN` (usageLookup.ts), else the tier ceiling, never above 40. Below
 * All-star the real minutes only ever raise the tier ceiling: as a hard limit they starved
 * rotations of bench minutes.
 */
const STAR_MINUTE_TIERS = new Set<OverallTier>(['GOAT', 'Legend', 'MVP', 'All-NBA', 'All-star']);
/**
 * 2026-11-05, the user ("Gracze poniżej goat i legend nie powinni grać 40 minut, poniżej all NBA 38
 * i później all star 36"): the card's tier caps a player's minutes in every rotation — GOAT and
 * Legend as before, MVP and All-NBA 38, everyone else 36.
 */
const CARD_TIER_MINUTES = { goat: 42, legend: 40, high: 38, rest: 36 };
export function cardTierMinutesCap(span: PlayerSpan): number {
  const tier = displayTierForSpan(tierContextWithSixthMan(span));
  // 2026-11-06, the user (Kawhi 48 minutes with "no one else here" at SF; "GOAT 42, legend 40"):
  // nobody plays the whole game, so every spot has someone coming in.
  if (tier === 'GOAT') return CARD_TIER_MINUTES.goat;
  if (tier === 'Legend') return CARD_TIER_MINUTES.legend;
  return tier === 'MVP' || tier === 'All-NBA' ? CARD_TIER_MINUTES.high : CARD_TIER_MINUTES.rest;
}
// 2026-12-10 (speed; the AI draft profile: ~7.5% of it here, the card tier recomputed on every call): a span's profile depends on
// the span alone, so it is kept by id.
const minuteProfileCache = new Map<string, TierMinuteProfile>();
export function minuteProfileForSpan(span: PlayerSpan): TierMinuteProfile {
  const hit = minuteProfileCache.get(span.id);
  if (hit) return hit;
  const result = minuteProfileForSpanUncached(span);
  if (minuteProfileCache.size > 50000) minuteProfileCache.clear();
  minuteProfileCache.set(span.id, result);
  return result;
}
function minuteProfileForSpanUncached(span: PlayerSpan): TierMinuteProfile {
  const profile = minuteProfileUncapped(span);
  const cap = cardTierMinutesCap(span);
  if (profile.ceiling <= cap) return profile;
  return {
    optimal: Math.min(profile.optimal, cap),
    minimal: profile.minimal === null ? null : Math.min(profile.minimal, cap),
    ceiling: cap,
  };
}
function minuteProfileUncapped(span: PlayerSpan): TierMinuteProfile {
  if (span.fga < 2) return { optimal: 0, minimal: null, ceiling: 0 };
  const tier = overallTierForSpan(tierContextWithSixthMan(span));
  const tierProfile = TIER_MINUTE_PROFILE[tier];
  if (STAR_MINUTE_TIERS.has(tier)) {
    const playoff = playoffMinutesPerGame(span);
    const real = playoff !== null ? Math.round(playoff) : realMinutesCapForSpan(span);
    if (real === null) return tierProfile;
    const ceiling = Math.min(MAX_REAL_MINUTES_CEILING, real);
    return {
      optimal: Math.min(tierProfile.optimal, ceiling),
      minimal: tierProfile.minimal === null ? null : Math.min(tierProfile.minimal, ceiling),
      ceiling,
    };
  }
  // With real minutes on record (1996-97 on) a role player's ceiling can rise to what he really
  // played plus the playoff margin (Josh Hart 2023-25: 34 mpg, not the Role Player 24).
  const realCap = realMinutesCapForSpan(span);
  if (realCap === null || realCap <= tierProfile.ceiling) return tierProfile;
  return { ...tierProfile, ceiling: Math.min(MAX_REAL_MINUTES_CEILING, realCap) };
}

/**
 * 2026-10-01, the user: the minutes limit is not a hard cap — "kary za przekraczanie, które dość
 * szybko wystrzeliwują w górę: 1 do 2 minut prawie zerowe, 3 do 4 odczuwalne, +4 mocno odczuwalne".
 * `MINUTES_CAP_TOLERANCE` is the near-free band; `minutesOverrunPenalty` prices any overrun for the
 * rotation grade, and the minute solver (minuteAllocation.ts) prices the same three bands.
 */
export const MINUTES_CAP_TOLERANCE = 2;
const OVERRUN_NOTICEABLE_UPTO = 4;
const OVERRUN_PENALTY_PER_MINUTE = { free: 0.25, noticeable: 2, heavy: 5 } as const;
export function minutesOverrunPenalty(minutesOver: number): number {
  if (minutesOver <= 0) return 0;
  const free = Math.min(minutesOver, MINUTES_CAP_TOLERANCE);
  const noticeable = Math.min(Math.max(0, minutesOver - MINUTES_CAP_TOLERANCE), OVERRUN_NOTICEABLE_UPTO - MINUTES_CAP_TOLERANCE);
  const heavy = Math.max(0, minutesOver - OVERRUN_NOTICEABLE_UPTO);
  return (
    free * OVERRUN_PENALTY_PER_MINUTE.free +
    noticeable * OVERRUN_PENALTY_PER_MINUTE.noticeable +
    heavy * OVERRUN_PENALTY_PER_MINUTE.heavy
  );
}
/** Overrun bands for the minute solver: the near-free band ends here, the noticeable one here. */
export const OVERRUN_BANDS = { freeUpTo: MINUTES_CAP_TOLERANCE, noticeableUpTo: OVERRUN_NOTICEABLE_UPTO } as const;

/** The most minutes a player can carry in one game: his minutes ceiling, zero for a DNP span. */
export function playableMinutesCap(span: PlayerSpan, maxMinutesPerPlayer: number): number {
  return Math.min(minuteProfileForSpan(span).ceiling, maxSustainableMinutes(span, maxMinutesPerPlayer));
}
