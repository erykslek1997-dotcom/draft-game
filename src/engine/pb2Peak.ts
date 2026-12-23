// 2026-12-22 (użytkownik: szczyt do wyboru — wg Primeball 2.0): szczyt gracza = jego okno 3 sezonów o największej sumie wartości
// sezonów w 2.0 (primeball2/allTime.mjs → src/data/pb2Seasons.json). Gracze spoza 2.0 (sprzed 1974): null → szczyt wg talentu 1.0.
import type { PlayerSpan } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { draftPool } from '../data/draftPool';
import { spanEndYears } from './era';
import raw from '../data/pb2Seasons.json';
import legacyRaw from '../data/pb2LegacySeasons.json';
const LS = legacyRaw as Record<string, Record<string, number>>;
const S = raw as Record<string, Record<string, number>>;
export function pb2SpanScore(span: PlayerSpan): number | null {
  const s = S[normalizePlayerName(span.playerName)]; if (!s) return null;
  // 2026-12-22 (the user: LeBron's Cleveland years win on stats alone): the window is scored by stats + LEGACY on the game's
  // own talent weight (TAL + 0.1 × LEGACY, exportPb2.mjs), per season.
  const lg = LS[normalizePlayerName(span.playerName)] ?? {};
  let v = 0, any = false; for (const y of spanEndYears(span.spanLabel)) if (s[y] !== undefined) { v += s[y] + 0.1 * (lg[y] ?? 0); any = true; }
  return any ? v : null;
}
/** Mean 2.0 value (stats + 0.1 × LEGACY) over the span's seasons that 2.0 covers, and how many it covers. */
export function pb2SpanMean(span: PlayerSpan): { mean: number; n: number } | null {
  const s = S[normalizePlayerName(span.playerName)]; if (!s) return null;
  const lg = LS[normalizePlayerName(span.playerName)] ?? {};
  let v = 0, n = 0; for (const y of spanEndYears(span.spanLabel)) if (s[y] !== undefined) { v += s[y] + 0.1 * (lg[y] ?? 0); n++; }
  return n ? { mean: v / n, n } : null;
}
let peaks: Map<string, PlayerSpan> | null = null;
/** The 2.0 peak span of this player, or null when 2.0 has none. */
export function pb2PeakSpan(name: string): PlayerSpan | null {
  if (!peaks) { peaks = new Map(); for (const sp of draftPool) { const v = pb2SpanScore(sp); if (v === null) continue; const k = normalizePlayerName(sp.playerName); const c = peaks.get(k); if (!c || v > pb2SpanScore(c)!) peaks.set(k, sp); } }
  return peaks.get(normalizePlayerName(name)) ?? null;
}
