import { readFileSync } from 'node:fs';
const rows = process.argv.slice(2).flatMap((f) => readFileSync(f, 'utf8').trim().split('\n').filter((l) => l.startsWith('[')).flatMap((l) => JSON.parse(l)));
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
// centre per seed
const by = {}; for (const r of rows) (by[r.seed] ??= []).push(r);
for (const g of Object.values(by)) { const mo = mean(g.map((r) => r.ov)), mn = mean(g.map((r) => r.net)); for (const r of g) { r.o = r.ov - mo; r.n = r.net - mn; } }
const ols = (x, y) => { const mx = mean(x), my = mean(y); let a = 0, b = 0; x.forEach((v, i) => { a += (v - mx) * (y[i] - my); b += (v - mx) ** 2; }); return a / b; };
const k = ols(rows.map((r) => r.o), rows.map((r) => r.n));
const res = rows.map((r) => r.n - k * r.o);
const sp = rows.map((r) => r.spc);
const sorted = rows.map((r, i) => ({ s: sp[i], e: res[i], w: r.w })).sort((a, b) => a.s - b.s); const q = Math.floor(rows.length / 5);
console.log('n', rows.length, 'net/pkt oceny', k.toFixed(3), 'reszta net na +10 spacingu', (10 * ols(sp, res)).toFixed(2), '| dolne 20% reszta', mean(sorted.slice(0, q).map((x) => x.e)).toFixed(2), 'spc<', sorted[q].s.toFixed(0), '| górne 20%', mean(sorted.slice(-q).map((x) => x.e)).toFixed(2), '| sd wygranych', Math.sqrt(mean(rows.map((r) => (r.w - mean(rows.map((x) => x.w))) ** 2))).toFixed(1));
