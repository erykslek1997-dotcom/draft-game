// 2026-12-22 (LEGACY, czwarta statystyka; primeball2/legacy.mjs → src/data/pb2Legacy.json): osiągnięcia ze szczytu gracza.
// Wchodzi tylko do decyzji AI w drafcie (symulacja bez zmian): talent widziany przez AI = talent + LEGACY_T × legacy.
// 2026-12-22: LEGACY jest teraz w samym talencie (exportPb2.mjs, TAL + 0.1 × LEGACY) → LEGACY_T domyślnie 0. Wcześniej: LEGACY_T 1.5 (użytkownik: „Spróbuj 1,5”; wcześniej 1 — po naprawie tytułów i play-offów): najmniejsza z badanych wag, przy której w drafcie seed 7 Kobe wchodzi
// do 1. rundy (#13), a Stockton z niej wypada (#28); Curry #4. LEGACY_W (domyślnie 0): opcjonalnie także w ocenie drużyny
// (Σ legacy, 5 najwyższych × 34/48, reszta × 14/48) — sama prawie nie rusza 1. rundy.
import type { PlayerSpan } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { envVar } from './env';
import raw from '../data/pb2Legacy.json';
const L = raw as Record<string, number>;
export const LEGACY_W = Number(envVar('LEGACY_W') ?? '0');
export const legacyOf = (p: PlayerSpan): number => L[normalizePlayerName(p.playerName)] ?? 0;
export function legacyTeamValue(roster: PlayerSpan[]): number {
  if (!LEGACY_W) return 0;
  const v = roster.map(legacyOf).sort((a, b) => b - a);
  return LEGACY_W * v.reduce((t, x, i) => t + x * (i < 5 ? 34 : 14) / 48, 0);
}
import { effectiveTalent } from './grades';
export const LEGACY_T = Number(envVar('LEGACY_T') ?? '0');
export const aiTalent = (p: PlayerSpan): number => effectiveTalent(p) + LEGACY_T * legacyOf(p);
