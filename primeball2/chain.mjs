// Łańcuch graczy: siła ligi rok po roku z tych samych graczy w kolejnych sezonach.
// Miara tylko ze statystyk dostępnych od 1947 (punkty, skuteczność względem ligi, asysty, zbiórki) - bez bloków/przechwytów/strat.
// Model: zmiana względnej oceny gracza = efekt doświadczenia (lata w lidze) + efekt sezonu. Siła ligi = -suma efektów sezonu.
import { readFileSync, writeFileSync } from 'node:fs';
const lines = readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').trim().split('\n'); const H = lines[0].split(',');
const rows = lines.slice(1).map(l => { const c = l.split(','); const o = {}; H.forEach((h, i) => o[h] = i < 2 ? c[i] : +c[i]); return o; });
const lg = {}; for (const r of rows) { const s = r.seasonEnd; lg[s] ??= { p: 0, a: 0 }; lg[s].p += r.points; lg[s].a += 2 * (r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted); }
const val = r => { const m = r.numMinutes / 36; const tsa = r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted; const ts = r.points / Math.max(1, 2 * tsa); const lts = lg[r.seasonEnd].p / lg[r.seasonEnd].a;
  return 0.07 * r.points / m + 0.8 * (ts - lts) * tsa / m + 0.28 * r.assists / m + 0.1 * r.reboundsTotal / m; };
// względna ocena w sezonie: minus średnia ważona minutami (usuwa tempo i styl ligi)
const bySeason = {}; for (const r of rows) if (r.numMinutes >= 300) (bySeason[r.seasonEnd] ??= []).push(r);
const z = new Map(); for (const s in bySeason) { const a = bySeason[s]; const W = a.reduce((t, r) => t + r.numMinutes, 0); const mu = a.reduce((t, r) => t + val(r) * r.numMinutes, 0) / W; for (const r of a) z.set(r, val(r) - mu); }
const first = {}; for (const r of rows) first[r.personId] = Math.min(first[r.personId] ?? 9999, r.seasonEnd);
const byP = {}; for (const r of rows) if (r.numMinutes >= 500) (byP[r.personId] ??= {})[r.seasonEnd] = r;
const pairs = []; for (const id in byP) for (const s in byP[id]) { const a = byP[id][s], b = byP[id][+s + 1]; if (!b || !z.has(a) || !z.has(b)) continue;
  pairs.push({ d: z.get(b) - z.get(a), exp: Math.min(15, +s - first[id] + 1), s: +s + 1, w: 2 / (1 / a.numMinutes + 1 / b.numMinutes) }); }
// dwukierunkowe efekty stałe (doświadczenie + sezon), naprzemienne średnie
const E = {}, S = {}; for (const p of pairs) { E[p.exp] = 0; S[p.s] = 0; }
for (let it = 0; it < 200; it++) {
  for (const k in S) S[k] = 0; const sw = {}; for (const p of pairs) { S[p.s] += p.w * (p.d - E[p.exp]); sw[p.s] = (sw[p.s] || 0) + p.w; } for (const k in S) S[k] /= sw[k];
  for (const k in E) E[k] = 0; const ew = {}; for (const p of pairs) { E[p.exp] += p.w * (p.d - S[p.s]); ew[p.exp] = (ew[p.exp] || 0) + p.w; } for (const k in E) E[k] /= ew[k];
  // normalizacja: średni efekt sezonu = 0 przenosi trend do doświadczenia - tu kotwica: efekt doświadczenia 6-8 lat = 0 (szczyt kariery)
  const peak = (E[6] + E[7] + E[8]) / 3; for (const k in E) E[k] -= peak; for (const k in S) S[k] += peak; }
const years = Object.keys(S).map(Number).sort((a, b) => a - b); let cum = 0; const curve = [{ y: years[0] - 1, v: 0 }];
for (const y of years) { cum -= S[y]; curve.push({ y, v: cum, n: pairs.filter(p => p.s === y).length }); }
const last = curve[curve.length - 1].v; for (const c of curve) c.v -= last; // dzisiaj = 0
writeFileSync('primeball2/chain.json', JSON.stringify({ curve, aging: E }, null, 0));
console.log('efekt doświadczenia (zmiana oceny rok do roku):', Object.entries(E).map(([k, v]) => `${k}:${v >= 0 ? '+' : ''}${v.toFixed(2)}`).join(' '));
console.log('siła ligi względem 2026 (0 = dziś; ujemne = słabsza liga), co 5 lat:');
for (const c of curve) if (c.y % 5 === 0 || c.y === curve[0].y) console.log(`  ${c.y}: ${c.v >= 0 ? '+' : ''}${c.v.toFixed(2)}  (par: ${c.n ?? '-'})`);
