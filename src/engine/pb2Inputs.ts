// 2026-12-22 (Primeball 2.0 → wejścia silnika 1.0; każde pod własnym przełącznikiem, domyślnie wyłączone): wartość części POR z 2.0
// (primeball2/por3.json → src/data/pb2Por.json: obrona, spacing — szczyt 3 sezonów, ta sama skala co TAL) przeliczona przez kwantyle na rozkład tej samej
// cechy w 1.0 (najlepsze okno gracza). Ranking z 2.0, skala z 1.0; każde okno zachowuje swoją różnicę do najlepszego okna w 1.0.
// Gracze spoza 2.0 (sprzed 1974) zostają przy wartości 1.0.
import type { PlayerSpan } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { draftPool } from '../data/draftPool';
import { envVar } from './env';
import por3 from '../data/pb2Por.json';

export const PB2_DEF = envVar('PB2_DEF') === '1';
export const PB2_SPC = envVar('PB2_SPC') === '1';
type Part = 'obrona' | 'spacing';
const maps = new Map<Part, { m: Map<string, number>; best: Map<string, number> }>();
let building = false;
export function pb2Remap(part: Part, span: PlayerSpan, own: number, base: (s: PlayerSpan) => number): number {
  if (building) return own;
  let e = maps.get(part);
  if (!e) {
    building = true;
    try {
      const best = new Map<string, number>();
      for (const sp of draftPool) { const k = normalizePlayerName(sp.playerName); const v = base(sp); if (v > (best.get(k) ?? -1e9)) best.set(k, v); }
      const raw = (por3 as Record<string, unknown>[]).map((r) => [normalizePlayerName(String(r.n)), Number(r[part])] as const).filter(([k, v]) => best.has(k) && Number.isFinite(v));
      const v1 = raw.map(([k]) => best.get(k)!).sort((a, b) => b - a);
      e = { m: new Map([...raw].sort((a, b) => b[1] - a[1]).map(([k], i) => [k, v1[i]])), best };
      maps.set(part, e);
    } finally { building = false; }
  }
  const k = normalizePlayerName(span.playerName); const m = e.m.get(k);
  if (m === undefined) return own;
  return Math.round(m + (own - (e.best.get(k) ?? own)));
}
