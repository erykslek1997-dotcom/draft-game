import { envVar } from './env';
import type { PlayerSpan } from '../data/schema';
import { runtimeZoneTotalsForSpan } from './runtimeSpanLookups';
import { computeSpacing } from './spacing';
import { preZoneShootingSkill } from './preZoneShooting';
import { closeoutFactor } from './closeout';

/**
 * 2026-09-25, user-confirmed ("KG vs Ryan Anderson do sprawdzenia" -> option A): `computeSpacing`
 * is built from three-point volume and accuracy only, so a genuine high-volume midrange shooter
 * reads exactly like Shaq. Kevin Garnett 2002-04 took ~12.5 midrange shots a game at 45.7% and
 * scored spacing 5 ("Non-shooter"); swapping him for Ryan Anderson (spacing 95, 0.7 midrange
 * attempts a game) raised a neutral lineup's team offense 59 -> 61. Defenses cannot sag off a
 * big hitting 45% from 18 feet, so he is not a hard non-spacer.
 *
 * Scales with the midrange POINTS a player actually produces (attempts x accuracy x 2), gated by
 * accuracy, so more volume at better efficiency earns more gravity (user: "Skalowalność? KG rzuca
 * więcej i na lepszej skuteczności"). Tops out at 80, the "Great shooter" band: KG ~80, Webber
 * ~64, DeRozan ~69, Malone 1996-98 ~66, Duncan ~20, Shaq 0. Same neutral lineup: KG 59 -> 64,
 * Ryan Anderson 61, Malone 68 -> 71.
 *
 * Deliberately a TEAM-spacing input only: `computeSpacing` itself feeds `computeTalent` (TAL,
 * AI draft value, grades), and this must not move any player's individual rating. Capped below
 * the "Walking gravity" tier: a midrange threat pulls his defender out, but does not stretch the
 * floor as far as an elite three-point shooter does.
 *
 * Zone data covers 1996-97 onward only; older spans get no credit (unchanged behaviour).
 */
const MIN_CLASSIFIED_FGA = 150;
const MID_POINTS_START = 4;
const MID_POINTS_FULL = 11;
const MID_ACCURACY_START = 0.36;
const MID_ACCURACY_FULL = 0.44;
const MAX_MIDRANGE_SPACING = 80;
const MID_GEO = (envVar('MID_GEO') ?? '0') === '1';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function midrangeGravitySpacing(span: PlayerSpan): number {
  const totals = runtimeZoneTotalsForSpan(span);
  if (!totals) return 0;
  const classified = totals.rimFga + totals.midFga + totals.threeFga;
  if (classified < MIN_CLASSIFIED_FGA || totals.midFga <= 0) return 0;
  const midPerGame = span.fga * (totals.midFga / classified);
  const midPct = totals.midFgm / totals.midFga;
  const midPoints = midPerGame * midPct * 2;
  const volume = clamp01((midPoints - MID_POINTS_START) / (MID_POINTS_FULL - MID_POINTS_START));
  const accuracy = clamp01((midPct - MID_ACCURACY_START) / (MID_ACCURACY_FULL - MID_ACCURACY_START));
  // 2026-12-10 (`MID_GEO`, measurement; the user: Duncan 2001-03 at spacing 12 — 8.7 mid-range shots a game at 40.6%, both halfway,
  // and their product 0.25): the geometric mean of volume and accuracy instead of the product (0 = the product, as before).
  return MAX_MIDRANGE_SPACING * (MID_GEO ? Math.sqrt(volume * accuracy) : volume * accuracy);
}

function preZoneMidrangeSpacing(span: PlayerSpan): number {
  if (runtimeZoneTotalsForSpan(span)) return 0;
  return preZoneShootingSkill(span) ?? 0;
}

/** A player's spacing as the TEAM's floor geometry sees it: three-point spacing, or partial
 * midrange-gravity credit when that is higher (measured from zone data, or hand-set before it). */
/**
 * 2026-11-04, the user (Detroit at spacing 71 beside Bill Russell; Garnett 2003-05 at 73 from the
 * midrange alone): a big's eighteen-footer pulls his man out of the paint but does not stretch the
 * floor the way a three does, so a four's or five's midrange credit counts at `BIG_MIDRANGE_SHARE` (0.85 at first; 0.6 after the user's Bismarck review — Garnett 2003-05 68 -> 48 — with the judges flat: SRS r 0.795 -> 0.792, sim R² 0.72 -> 0.73).
 */
const BIG_MIDRANGE_SHARE = 0.6;
/** 2026-11-04, the user (Pippen 1990-92 read 49 team spacing on 0.9 threes a game): the pre-zone
 * midrange estimate counts at this share. */
export const PRE_ZONE_MIDRANGE_SHARE = 0.7;
export function teamSpacingValue(span: PlayerSpan): number {
  const big = span.primaryPosition === 'PF' || span.primaryPosition === 'C';
  const midrange = Math.max(midrangeGravitySpacing(span), preZoneMidrangeSpacing(span) * PRE_ZONE_MIDRANGE_SHARE) * (big ? BIG_MIDRANGE_SHARE : 1);
  return Math.max(computeSpacing(span), midrange) * closeoutFactor(span);
}
