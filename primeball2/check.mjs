// Sprawdziany na gotowym primeball2/tal.json: skala vs RAPM, ranking szczytów vs kolejność użytkownika, Taylor w obrębie epoki
import { readFileSync } from 'node:fs';
const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')), rapm = JSON.parse(readFileSync('src/data/apbrRapm.json', 'utf8'));
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const r3 = (n, y) => { const R = rapm[n]; if (!R) return null; let s = 0, w = 0; for (const yy of [y - 1, y, y + 1]) { const v = R[String(yy)]; if (v && v[0] > 1000) { s += v[3] * v[0]; w += v[0]; } } return w ? s / w : null; };
// skala: nachylenie RAPM względem TAL (1997-2019, 1500+ min) i rozrzut
{ const a = [], b = []; for (const e of T) { if (e.y < 1997 || e.y > 2019 || e.min < 1500) continue; const t = r3(e.n, e.y); if (t !== null) { a.push(e.t); b.push(t); } }
  const ma = a.reduce((s, v) => s + v) / a.length, mb = b.reduce((s, v) => s + v) / b.length; let c = 0, v = 0, vb = 0; a.forEach((x, i) => { c += (x - ma) * (b[i] - mb); v += (x - ma) ** 2; vb += (b[i] - mb) ** 2; });
  console.log(`skala: RAPM ≈ ${(c / v).toFixed(2)} × TAL; odch. std. TAL ${Math.sqrt(v / a.length).toFixed(2)} vs RAPM ${Math.sqrt(vb / a.length).toFixed(2)} (n=${a.length})`); }
// szczyt kariery: średnia 3 najlepszych sezonów z 1500+ min
const peak = {}; for (const e of T) { if (e.min < 1500) continue; (peak[e.n] ??= []).push(e.t); } const P = Object.entries(peak).map(([n, v]) => [n, v.sort((a, b) => b - a).slice(0, 3).reduce((s, x) => s + x, 0) / Math.min(3, v.length)]).sort((a, b) => b[1] - a[1]);
console.log('TOP 30 szczytów kariery (TAL względem swojej ligi, bez przeliczenia epoki):'); console.log('  ' + P.slice(0, 30).map(([n, v], i) => `${i + 1}. ${n} ${v.toFixed(1)}`).join(', '));
const rank = a => { const s = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]); const r = Array(a.length); s.forEach(([, i], j) => r[i] = j); return r; };
const pk = Object.fromEntries(P.map(([n, v]) => [norm(n), v]));
const order = JSON.parse(readFileSync('scripts/experimental/idealOrder.json', 'utf8')); const res = order.map((n, i) => [i, pk[norm(n)]]).filter(x => x[1] !== undefined);
console.log(`kolejność użytkownika (n=${res.length}): Spearman ${corr(rank(res.map(x => x[1])), rank(res.map(x => -x[0]))).toFixed(3)}  (stare TAL 0.905; szybki test 0.57–0.72)`);
const R = rank(res.map(x => x[1])); console.log('  rozjazdy (Twoje → model):', res.map((x, i) => [order[x[0]], x[0] + 1, R[i] + 1]).sort((a, b) => Math.abs(b[1] - b[2]) - Math.abs(a[1] - a[2])).slice(0, 10).map(([n, a, b]) => `${n} ${a}→${b}`).join(', '));
