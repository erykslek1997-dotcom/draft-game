// Gdzie lądują gwiazdy lat 60. po przeliczeniu epoki, dla 3 wariantów krzywej? (8 drużyn x 5 = 40 wyborów, runda = 8 wyborów)
import { readFileSync } from 'node:fs';
const lines = readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').trim().split('\n'); const H = lines[0].split(',');
const rows = lines.slice(1).map(l => { const c = l.split(','); const o = {}; H.forEach((h, i) => o[h] = i < 2 ? c[i] : +c[i]); return o; });
const lg = {}; for (const r of rows) { const s = r.seasonEnd; lg[s] ??= { p: 0, a: 0 }; lg[s].p += r.points; lg[s].a += 2 * (r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted); }
const val = r => { const m = r.numMinutes / 36; const tsa = r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted; const ts = r.points / Math.max(1, 2 * tsa); const lts = lg[r.seasonEnd].p / lg[r.seasonEnd].a;
  return 0.07 * r.points / m + 0.8 * (ts - lts) * tsa / m + 0.28 * r.assists / m + 0.1 * r.reboundsTotal / m; };
const bySeason = {}; for (const r of rows) if (r.numMinutes >= 300) (bySeason[r.seasonEnd] ??= []).push(r);
const z = new Map(); for (const s in bySeason) { const a = bySeason[s]; const W = a.reduce((t, r) => t + r.numMinutes, 0); const mu = a.reduce((t, r) => t + val(r) * r.numMinutes, 0) / W; for (const r of a) z.set(r, val(r) - mu); }
const who = ['Wilt Chamberlain', 'Bill Russell', 'Oscar Robertson', 'Jerry West', 'Elgin Baylor', 'Bob Pettit', 'Michael Jordan', 'Larry Bird', 'Stephen Curry', 'Steve Nash'];
for (const A of ['4,5,6', '6,7,8', '8,9,10']) { const C = JSON.parse(readFileSync(`primeball2/chain_${A}.json`, 'utf8')).curve; const sh = {}; for (const c of C) sh[c.y] = c.v;
  const peak = {}; for (const r of rows) { if (r.numMinutes < 1500 || !z.has(r)) continue; const v = z.get(r) + (sh[r.seasonEnd] ?? sh[1952]); peak[r.name] ??= []; peak[r.name].push(v); }
  const P = Object.entries(peak).map(([n, v]) => { v.sort((a, b) => b - a); return [n, (v[0] + (v[1] ?? v[0])) / 2]; }).sort((a, b) => b[1] - a[1]); const rk = {}; P.forEach(([n], i) => rk[n] = i + 1);
  console.log(`szczyt kariery=${A}: ` + who.map(n => `${n.split(' ')[1]} ${rk[n]}`).join(', ')); }
