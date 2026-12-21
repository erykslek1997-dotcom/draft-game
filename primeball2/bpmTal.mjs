// BPM jako TAL (overall przy dużej roli): sprawdziany — pary użytkownika (1. opcja), kolejność draftu, All-NBA, Taylor w obrębie dekady.
import { readFileSync } from 'node:fs';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
const rank = a => { const s = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]); const r = Array(a.length); s.forEach(([, i], j) => r[i] = j); return r; };
const B = JSON.parse(readFileSync('src/data/awards/bpm2.json', 'utf8')); const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8'));
const ruOf = {}; const minOf = {}; for (const e of T) { ruOf[`${norm(e.n)}|${e.y}`] = e.ru; minOf[`${norm(e.n)}|${e.y}`] = e.min; }
const seasons = {}; for (const e of B) { const y = +e.season.slice(0, 4) + 1; const k = `${norm(e.name)}|${y}`; if (!(minOf[k] >= 1500)) continue; (seasons[norm(e.name)] ??= []).push({ y, bpm: e.bpm, ru: ruOf[k] ?? 1 }); }
const rows = readFileSync('docs/primeball-pary.md', 'utf8').split('\n').map(l => l.match(/^\| (\d+) \| ([^|]+)\| ([^|]+)\| (\S+) \| (\S+) \|$/)).filter(Boolean);
const order = JSON.parse(readFileSync('scripts/experimental/idealOrder.json', 'utf8'));
const AN = JSON.parse(readFileSync('src/data/awards/allNba.json', 'utf8')); const an = {}; for (const s of AN) { const y = +s.season.slice(0, 4) + 1; (s.tiers || []).forEach((t, k) => t.forEach(n => an[`${norm(n)}|${y}`] = 3 - k)); }
for (const U of [0, 1, 2, 3]) { const peak = n => { const v = (seasons[norm(n)] || []).map(s => s.bpm + U * (s.ru - 1)).sort((a, b) => b - a).slice(0, 3); return v.length ? v.reduce((s, x) => s + x, 0) / 3 : null; };
  let ok = 0, nn = 0; for (const [, , a, b, c1] of rows) { if (c1 === '=') continue; const pa = peak(a), pb = peak(b); if (pa == null || pb == null) continue; nn++; if ((pa > pb ? 'A' : 'B') === c1) ok++; }
  const res = order.map((n, i) => [i, peak(n)]).filter(x => x[1] != null); const sp = corr(rank(res.map(x => x[1])), rank(res.map(x => -x[0])));
  // All-NBA: czy sezony z wyborem mają wyższą wartość (AUC na sezonach 1500+ min od 1955)
  const pos = [], neg = []; for (const n in seasons) for (const s of seasons[n]) { if (s.y < 1955) continue; const v = s.bpm + U * (s.ru - 1); (an[`${n}|${s.y}`] ? pos : neg).push(v); }
  let c = 0; const sn = neg.sort((a, b) => a - b); for (const p of pos) { let lo = 0, hi = sn.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sn[m] < p) lo = m + 1; else hi = m; } c += lo; } const auc = c / (pos.length * neg.length);
  const top = Object.keys(seasons).map(n => [n, peak(n)]).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([n], i) => `${i + 1}. ${n}`);
  console.log(`BPM + ${U}×(użycie−1): pary 1. opcja ${ok}/${nn}, kolejność użytkownika ${sp.toFixed(3)}, All-NBA AUC ${auc.toFixed(3)}`); if (U === 1) console.log('  top 25:', top.join(', ')); }
