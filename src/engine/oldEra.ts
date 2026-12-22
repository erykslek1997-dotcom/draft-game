import type { PlayerSpan } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { spanEndYears } from './era';
import { envVar } from './env';
import pb2Talent from '../data/pb2Talent.json';

/**
 * 2026-12-02, the user ("zakaz wyboru dziadów oprócz all time greats"; Neil Johnston 1951-53 at 30 minutes, Dolph
 * Schayes 1951-53 starting): a window that ends before 1974 — no steals, blocks or BPM, much of it estimated — is out of
 * the draft unless the player is one of the all-time greats below (TAL 85+ in those years, plus the user's three).
 * Their later windows stay.
 */
export const OLD_ERA_LAST_YEAR = 1973;
const OLD_ERA_GREATS = new Set(
  ['Kareem Abdul-Jabbar', 'Jerry West', 'Oscar Robertson', 'Bill Russell', 'Wilt Chamberlain', 'John Havlicek', 'Walt Frazier', 'Rick Barry'].map(normalizePlayerName),
);
// 2026-12-22 (the user: "zakaz graczy sprzed 1980 … można pójść krok dalej i np. od sezonu 1985, z wyjątkami"): windows
// ending before `ERA_FROM` (default 1985) are out, but for the top `ERA_TOP` (default 30) of the all-time ranking
// (Primeball 2.0 talent with LEGACY, src/data/pb2Talent.json) — one rule, no hand list. ERA_FROM=0 turns it off.
const ERA_FROM = Number(envVar('ERA_FROM') ?? '1985');
const ERA_TOP = Number(envVar('ERA_TOP') ?? '30');
const ERA_EXCEPTIONS = new Set(Object.entries(pb2Talent as Record<string, number>).sort((a, b) => b[1] - a[1]).slice(0, ERA_TOP).map(([n]) => normalizePlayerName(n)));
export function isBannedOldWindow(span: Pick<PlayerSpan, 'playerName' | 'spanLabel'>): boolean {
  return Math.max(...spanEndYears(span.spanLabel)) <= OLD_ERA_LAST_YEAR && !OLD_ERA_GREATS.has(normalizePlayerName(span.playerName));
}
/** The All-Time Draft's own era line (Mini and the dailies keep the old rule: their fives need the full pool, testDailyDraft). */
export function isBannedEraWindow(span: Pick<PlayerSpan, 'playerName' | 'spanLabel'>): boolean {
  const end = Math.max(...spanEndYears(span.spanLabel));
  return ERA_FROM > 0 && end < ERA_FROM && !ERA_EXCEPTIONS.has(normalizePlayerName(span.playerName));
}
