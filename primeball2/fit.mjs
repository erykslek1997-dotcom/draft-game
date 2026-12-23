// Primeball 2.0 — dopasowanie: 6 cech z malejącym zwrotem, wagi z prawdziwych piątek NBA (lineups5.json, net rating).
// Cechy (na 36 min, względem ligi w sezonie, dostępne dla całej historii lub szacowane):
//   kreowanie = asysty × użycie · rzut = 3PA × 3P% (przed 1980 / bez trójek: wolne) · wykończenie = wolne + skuteczność za 2
//   obrona obwodu = przechwyty (niscy) · ochrona kosza = bloki + wzrost · zbiórka = zbiórki
// Model piątki: net ≈ a·ΣTAL + Σ_cechy [b1·S + b2·S²]  (S = suma cechy w piątce; b2 < 0 = malejący zwrot). Test: sezony nieparzyste vs parzyste.
import { readFileSync, writeFileSync } from 'node:fs';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
const L = readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').replace(/\r/g, '').trim().split('\n'); const H = L[0].split(',');
const S = L.slice(1).map(l => { const c = l.split(','); const o = {}; H.forEach((h, i) => o[h] = i < 2 ? c[i] : +c[i] || 0); return o; }).filter(r => r.numMinutes >= 300);
const T2 = new Map(JSON.parse(readFileSync('primeball2/tal2.json', 'utf8')).map(e => [`${e.id}|${e.y}`, e])); const T = new Map(JSON.parse(readFileSync('primeball2/tal.json', 'utf8')).map(e => [`${e.id}|${e.y}`, e]));
const HG = {}; for (const [k, v] of Object.entries(JSON.parse(readFileSync('src/data/awards/height.json', 'utf8')))) HG[norm(k)] = v;
const raw = S.map(r => { const m = r.numMinutes / 36, t = T.get(`${r.personId}|${r.seasonEnd}`); const ru = t?.ru ?? 1, h = HG[norm(r.name)] ?? 79;
  const two = r.fieldGoalsAttempted - r.threePointersAttempted, twoP = two > 20 ? (r.fieldGoalsMade - r.threePointersMade) / two : 0.45, ftp = r.freeThrowsAttempted > 20 ? r.freeThrowsMade / r.freeThrowsAttempted : 0.7;
  const tpp = r.threePointersAttempted > 30 ? r.threePointersMade / r.threePointersAttempted : 0.3;
  return { k: `${norm(r.name)}|${r.seasonEnd}`, id: `${r.personId}|${r.seasonEnd}`, y: r.seasonEnd,
    f: [r.assists / m * ru, r.seasonEnd >= 1980 ? (r.threePointersAttempted / m) * tpp + 2 * (ftp - 0.7) : 4 * (ftp - 0.7), r.freeThrowsAttempted / m + 10 * (twoP - 0.45) * (two / m) / 10,
      h < 80 ? (r.steals > 0 ? r.steals / m : null) : 0, (r.blocks > 0 ? r.blocks / m : null) + 0.15 * (h - 79), r.reboundsTotal / m] }; });
const NAMES = ['kreowanie', 'rzut', 'wykończenie', 'obrona obwodu', 'ochrona kosza', 'zbiórka'];
// standaryzacja w sezonie (z-score); brak danych (przechwyty/bloki przed 1974) → 0
const bySeason = {}; for (const r of raw) (bySeason[r.y] ??= []).push(r);
for (const y in bySeason) { const a = bySeason[y]; for (let j = 0; j < 6; j++) { const v = a.map(r => r.f[j]).filter(x => x != null && isFinite(x)); if (v.length < 20) { a.forEach(r => r.f[j] = 0); continue; } const m = v.reduce((s, x) => s + x, 0) / v.length, sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length) || 1; a.forEach(r => r.f[j] = r.f[j] == null || !isFinite(r.f[j]) ? 0 : (r.f[j] - m) / sd); } }
export const SKILL = new Map(raw.map(r => [r.k, r.f])); export const SKILL_BY_ID = new Map(raw.map(r => [r.id, r.f]));
// piątki
const LU = JSON.parse(readFileSync('src/data/awards/lineups5.json', 'utf8')); const tal = new Map(); for (const [k, e] of T2) tal.set(`${norm(e.n)}|${e.y}`, e.TAL);
const obs = []; for (const l of LU) { const y = +l.season.slice(0, 4) + 1; const ks = l.players.map(p => `${norm(p)}|${y}`); if (!ks.every(k => SKILL.has(k) && tal.has(k))) continue;
  const sumT = ks.reduce((s, k) => s + tal.get(k), 0); const Ssum = [0, 1, 2, 3, 4, 5].map(j => ks.reduce((s, k) => s + SKILL.get(k)[j], 0)); obs.push({ y, net: l.net, w: l.poss, sumT, Ssum }); }
const solve = (X, y, w, lam) => { const k = X[0].length; const A = Array.from({ length: k }, () => Array(k + 1).fill(0)); X.forEach((x, n) => { for (let i = 0; i < k; i++) { A[i][k] += w[n] * x[i] * y[n]; for (let j = 0; j < k; j++) A[i][j] += w[n] * x[i] * x[j]; } }); for (let i = 1; i < k; i++) A[i][i] += lam;
  for (let i = 0; i < k; i++) { let p = i; for (let j = i + 1; j < k; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; for (let j = i + 1; j < k; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c <= k; c++) A[j][c] -= f * A[i][c]; } } const out = Array(k).fill(0); for (let i = k - 1; i >= 0; i--) { let s = A[i][k]; for (let c = i + 1; c < k; c++) s -= A[i][c] * out[c]; out[i] = s / A[i][i]; } return out; };
const X0 = o => [1, o.sumT], X1 = o => [1, o.sumT, ...o.Ssum, ...o.Ssum.map(s => s * s)];
const tr = obs.filter(o => o.y % 2 === 0), te = obs.filter(o => o.y % 2 === 1);
const evalM = (Xf, lam) => { const w = solve(tr.map(Xf), tr.map(o => o.net), tr.map(o => o.w / 1000), lam); const p = te.map(o => Xf(o).reduce((s, v, i) => s + v * w[i], 0)); return { w, r: corr(p, te.map(o => o.net)) }; };
if (process.argv[1].endsWith('fit.mjs')) {
  console.log(`piątek z kompletem danych: ${obs.length} (trening — sezony parzyste ${tr.length}, test — nieparzyste ${te.length})`);
  const m0 = evalM(X0, 0); console.log(`sam TAL piątki: r na teście = ${m0.r.toFixed(3)}`);
  for (const lam of [10, 100, 1000]) { const m1 = evalM(X1, lam); console.log(`TAL + dopasowanie (λ=${lam}): r na teście = ${m1.r.toFixed(3)}`); if (lam === 100) { console.log('  wagi (suma cechy w piątce: liniowa / kwadrat — ujemny kwadrat = malejący zwrot):'); NAMES.forEach((n, j) => console.log(`   ${n.padEnd(14)} ${m1.w[2 + j].toFixed(3)} / ${m1.w[8 + j].toFixed(4)}`)); } }
  const mAll = solve(obs.map(X1), obs.map(o => o.net), obs.map(o => o.w / 1000), 100); writeFileSync('primeball2/fit.json', JSON.stringify({ names: NAMES, w: mAll }));
}
