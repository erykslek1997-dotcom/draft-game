// 2026-12-22 (`PB2_SCORE=1`, Primeball 2.0 → silnik 1.0; domyślnie wyłączone): ocena drużyny dla AI jako JEDNA liczba z 2.0
// (primeball2/mix.mjs teamVal, dane: primeball2/exportPb2.mjs → src/data/pb2Team.json):
//   Σ (at + w(miejsce w piątce) × por) × minuty/48 + (2.0 × max użycia piątki − 1.0 × suma użycia piątki) / 2.46
// at = TAL all-time + premia samodzielnych punktów (play-offy), por = co daje bez piłki, u = użycie. Minuty z rotacji 1.0.
// Gracze spoza 2.0 (np. sprzed 1974): at z dopasowania liniowego do talentu 1.0, por 0, u 1.
import type { PlayerSpan } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import type { Rotation } from './types';
import { effectiveTalent } from './grades';
import { envVar } from './env';
import raw from '../data/pb2Team.json';

export const PB2_SCORE = envVar('PB2_SCORE') === '1';
type Row = { at: number; por: number; u: number };
const W_ROLE = [0.1, 0.25, 0.4, 0.5, 0.6];
const T = new Map<string, Row>(Object.entries(raw as Record<string, Row>));
function row(p: PlayerSpan): Row {
  const r = T.get(normalizePlayerName(p.playerName));
  if (r) return r;
  return { at: FALLBACK(effectiveTalent(p)), por: 0, u: 1 };
}
let FALLBACK = (t: number) => (t - 75) / 10; // nadpisywane przez setPb2Fallback (draft.ts, z całej puli)
export function setPb2Fallback(pool: PlayerSpan[]): void {
  const best = new Map<string, number>();
  for (const p of pool) { const k = normalizePlayerName(p.playerName); best.set(k, Math.max(best.get(k) ?? -1e9, effectiveTalent(p))); }
  const xs: number[] = [], ys: number[] = [];
  for (const [k, t] of best) { const r = T.get(k); if (r) { xs.push(t); ys.push(r.at); } }
  if (xs.length < 20) return;
  const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
  let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
  const b = sxy / sxx, a = my - b * mx;
  FALLBACK = (t) => a + b * t;
}
export function pb2TeamValue(roster: PlayerSpan[], rotation: Rotation): number {
  const min = new Map<string, number>();
  for (const list of Object.values(rotation.slots)) for (const s of list) min.set(s.playerId, (min.get(s.playerId) ?? 0) + s.minutes);
  const rows = roster.map((p) => ({ r: row(p), m: min.get(p.id) ?? 0 }));
  // piątka = pięciu z największymi minutami; miejsce w piątce wg at (1. opcja najniżej waży POR)
  const five = [...rows].sort((a, b) => b.m - a.m).slice(0, 5).sort((a, b) => b.r.at - a.r.at);
  let v = 0;
  for (const x of rows) { const k = five.indexOf(x); v += (x.r.at + (k >= 0 ? W_ROLE[k] * x.r.por : 0.6 * x.r.por)) * x.m / 48; }
  if (five.length) v += (2.0 * Math.max(...five.map((x) => x.r.u)) - 1.0 * five.reduce((t, x) => t + x.r.u, 0)) / 2.46;
  return v;
}
