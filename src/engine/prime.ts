import type { PlayerSpan } from '../data/schema';
import { effectiveTalent } from './grades';

/**
 * 2026-12-23 (the user: "PRIME zamiast TAL i przesunięcie skali"; tiers go, the number stays): PRIME — Prime Rating In
 * Modern Era — is the one number a player shows. It is the game's talent moved onto a friendlier scale,
 * a curve that lifts the bottom and leaves the top alone: the gap under 100 is `1.645 × gap^0.784`, so 100 stays
 * 100 (GOAT from there, unchanged above it), 90 stays 90, the median goes from ~47 to ~63 and the lowest from 12 to
 * ~45. The order never changes. (A straight `30 + 0.7 × TAL` was tried first: it squeezed the stars, ten of them
 * on 97-98.) Display only: the engine, the AI and every team score keep reading `effectiveTalent`.
 */
export function primeFromTalent(tal: number): number {
  const gap = 100 - tal;
  return gap <= 0 ? tal : 100 - 1.645 * gap ** 0.784;
}
export function primeOf(span: PlayerSpan): number {
  return Math.round(primeFromTalent(effectiveTalent(span)));
}

/** The colour step of a PRIME number (the old tier floors on the new scale): goat 100+, p4 95+, p3 90+, p2 85+, p1 81+, p0. */
export function primeTone(prime: number): 'goat' | 'p4' | 'p3' | 'p2' | 'p1' | 'p0' {
  return prime >= 100 ? 'goat' : prime >= 95 ? 'p4' : prime >= 90 ? 'p3' : prime >= 85 ? 'p2' : prime >= 81 ? 'p1' : 'p0';
}

/** The class for a PRIME number shown as text (`prm` plus its tone). */
export function primeClass(prime: number | string): string {
  const n = typeof prime === 'number' ? prime : parseInt(prime, 10);
  return Number.isFinite(n) ? `prm ${primeTone(n)}` : 'prm';
}
