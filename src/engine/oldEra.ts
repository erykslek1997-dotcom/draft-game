import type { PlayerSpan } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { spanEndYears } from './era';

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
export function isBannedOldWindow(span: Pick<PlayerSpan, 'playerName' | 'spanLabel'>): boolean {
  return Math.max(...spanEndYears(span.spanLabel)) <= OLD_ERA_LAST_YEAR && !OLD_ERA_GREATS.has(normalizePlayerName(span.playerName));
}
