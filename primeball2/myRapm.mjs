// Własny RAPM z piątek pbp 2001–2026 (sumy piątek za sezon, bez rywala). Okna 3-letnie, ridge, osobno atak i obrona.
// node primeball2/myRapm.mjs [lambda=8000]  → myRapm.json {id|y: [poss, O, D]}, porównanie z prawdziwym RAPM (APBR)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))); const LAM = +(arg.lambda || 8000);
const D = 'src/data/raw/pbpLineups/'; const byY = {};
for (const f of readdirSync(D)) { const y = +f.slice(0, 4) + 1; for (const [ids, op, dp, pf, pa] of JSON.parse(readFileSync(D + f, 'utf8'))) (byY[y] ??= []).push({ ids: ids.split('-'), op, dp, pf, pa }); }
const names = {}; for (const l of readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').split('\n').slice(1)) { const c = l.split(','); names[c[0]] = c[1]; }
function ridge(rows, key) { // rows: {ids, w, y}; minimalizuj Σw(y−Σβ)^2 + λΣβ² metodą gradientów sprzężonych
  const idx = new Map(); for (const r of rows) for (const p of r.ids) if (!idx.has(p)) idx.set(p, idx.size); const n = idx.size; const R = rows.map(r => ({ j: r.ids.map(p => idx.get(p)), w: r.w, y: r.y }));
  const Av = v => { const o = new Float64Array(n); for (const r of R) { let s = 0; for (const j of r.j) s += v[j]; s *= r.w; for (const j of r.j) o[j] += s; } for (let i = 0; i < n; i++) o[i] += LAM * v[i]; return o; };
  const b = new Float64Array(n); for (const r of R) for (const j of r.j) b[j] += r.w * r.y;
  let x = new Float64Array(n), rr = b.slice(), p = rr.slice(), rs = rr.reduce((a, v) => a + v * v, 0);
  for (let it = 0; it < 300 && rs > 1e-8; it++) { const Ap = Av(p); const a = rs / p.reduce((s, v, i) => s + v * Ap[i], 0); for (let i = 0; i < n; i++) { x[i] += a * p[i]; rr[i] -= a * Ap[i]; } const rn = rr.reduce((s, v) => s + v * v, 0); for (let i = 0; i < n; i++) p[i] = rr[i] + rn / rs * p[i]; rs = rn; }
  const out = {}; for (const [k, i] of idx) out[k] = x[i]; return out; }
const out = {}; const ys = Object.keys(byY).map(Number).sort((a, b) => a - b);
for (const y of ys) { const L = [y - 1, y, y + 1].flatMap(yy => byY[yy] || []); let pf = 0, op = 0, pa = 0, dp = 0; for (const l of L) { pf += l.pf; op += l.op; pa += l.pa; dp += l.dp; }
  const lo = pf / op * 100, ld = pa / dp * 100;
  const O = ridge(L.filter(l => l.op > 0).map(l => ({ ids: l.ids, w: l.op, y: l.pf / l.op * 100 - lo })));
  const Df = ridge(L.filter(l => l.dp > 0).map(l => ({ ids: l.ids, w: l.dp, y: -(l.pa / l.dp * 100 - ld) })));
  const poss = {}; for (const l of byY[y]) for (const p of l.ids) poss[p] = (poss[p] || 0) + l.op + l.dp;
  for (const p in poss) out[p + '|' + y] = [poss[p], +(O[p] ?? 0).toFixed(2), +(Df[p] ?? 0).toFixed(2)]; }
writeFileSync('primeball2/myRapm.json', JSON.stringify(out));
const rapm = JSON.parse(readFileSync('src/data/apbrRapm.json', 'utf8'));
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let c = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return c / Math.sqrt(va * vb); };
const A = [[], [], [], [], [], []]; for (const k in out) { const [id, y] = k.split('|'); const [ps, o, d] = out[k]; const R = rapm[names[id]]?.[y]; if (!R || R[0] < 2000 || ps < 3000) continue; A[0].push(o); A[1].push(R[1]); A[2].push(d); A[3].push(R[2]); A[4].push(o + d); A[5].push(R[3]); }
console.log(`λ ${LAM}: vs prawdziwy RAPM (n=${A[0].length}) atak r=${corr(A[0], A[1]).toFixed(3)} obrona r=${corr(A[2], A[3]).toFixed(3)} razem r=${corr(A[4], A[5]).toFixed(3)}`);
const top = (y, j) => Object.entries(out).filter(([k, v]) => k.endsWith('|' + y) && v[0] > 3000).sort((a, b) => b[1][j] - a[1][j]).slice(0, 8).map(([k, v]) => `${names[k.split('|')[0]]} ${v[j]}`).join(', ');
if (arg.pokaz) for (const y of [2004, 2008, 2016, 2024]) console.log(y, 'obrona:', top(y, 2));
for (const n of ['Kevin Garnett', 'Tim Duncan', 'Ben Wallace', 'Manute Bol', 'Draymond Green', 'Rudy Gobert']) { const id = Object.keys(names).find(k => names[k] === n); const v = Object.entries(out).filter(([k]) => k.startsWith(id + '|')).filter(([, v]) => v[0] > 3000); if (v.length) console.log(n, v.map(([k, x]) => `${k.split('|')[1].slice(2)}:${x[2]}`).join(' ')); }
