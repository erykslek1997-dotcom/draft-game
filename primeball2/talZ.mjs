// TAL na skali sezonu: atak i obrona jako odchylenia od ligi w danym sezonie (z-score wśród graczy 1500+ min), łączone w proporcji z RAPM (obrona/atak).
import { readFileSync, writeFileSync } from 'node:fs';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
const rank = a => { const s = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]); const r = Array(a.length); s.forEach(([, i], j) => r[i] = j); return r; };
const T2 = JSON.parse(readFileSync('primeball2/tal2.json', 'utf8')), T = new Map(JSON.parse(readFileSync('primeball2/tal.json', 'utf8')).map(e => [`${e.id}|${e.y}`, e]));
const rows = T2.filter(e => e.min >= 1500 && T.get(`${e.id}|${e.y}`)).map(e => ({ n: e.n, y: e.y, A: e.A, D: T.get(`${e.id}|${e.y}`).d }));
const by = {}; for (const r of rows) (by[r.y] ??= []).push(r);
for (const y in by) { const a = by[y]; for (const k of ['A', 'D']) { const m = a.reduce((s, r) => s + r[k], 0) / a.length, sd = Math.sqrt(a.reduce((s, r) => s + (r[k] - m) ** 2, 0) / a.length) || 1; a.forEach(r => r['z' + k] = (r[k] - m) / sd); } }
const pairs = readFileSync('docs/primeball-pary.md', 'utf8').split('\n').map(l => l.match(/^\| (\d+) \| ([^|]+)\| ([^|]+)\| (\S+) \| (\S+) \|$/)).filter(Boolean);
const order = JSON.parse(readFileSync('scripts/experimental/idealOrder.json', 'utf8'));
const AN = JSON.parse(readFileSync('src/data/awards/allNba.json', 'utf8')); const an = {}; for (const s of AN) { const y = +s.season.slice(0, 4) + 1; (s.tiers || []).forEach(t => t.forEach(n => an[`${norm(n)}|${y}`] = 1)); }
const src = readFileSync('src/engine/taylorValidatedNames.ts', 'utf8'); const taylor = [...src.split('BACKPICKS_GOAT_2022: string[] = [')[1].split('];')[0].matchAll(/'([^']+)'|"([^"]+)"/g)].map(m => m[1] ?? m[2]);
function ev(name, f) { const pk = {}; for (const r of rows) (pk[norm(r.n)] ??= []).push({ v: f(r), y: r.y }); const P = {}; for (const k in pk) { const a = pk[k].sort((x, y) => y.v - x.v).slice(0, 3); P[k] = { p: a.reduce((s, x) => s + x.v, 0) / 3, y: a[0].y }; }
  let ok = 0, nn = 0; const bad = []; for (const [, i, a, b, c1] of pairs) { if (c1 === '=') continue; const pa = P[norm(a)], pb = P[norm(b)]; if (!pa || !pb) continue; nn++; if ((pa.p > pb.p ? 'A' : 'B') === c1) ok++; else bad.push(i); }
  const res = order.map((n, i) => [i, P[norm(n)]?.p]).filter(x => x[1] != null); const sp = corr(rank(res.map(x => x[1])), rank(res.map(x => -x[0])));
  const pos = [], neg = []; for (const r of rows) { if (r.y < 1955) continue; (an[`${norm(r.n)}|${r.y}`] ? pos : neg).push(f(r)); } neg.sort((x, y) => x - y); let c = 0; for (const p of pos) { let lo = 0, hi = neg.length; while (lo < hi) { const m = (lo + hi) >> 1; if (neg[m] < p) lo = m + 1; else hi = m; } c += lo; }
  let tk = 0, tt = 0; for (let i = 0; i < taylor.length; i++) for (let j = i + 1; j < taylor.length; j++) { const a = P[norm(taylor[i])], b = P[norm(taylor[j])]; if (!a || !b || Math.floor((a.y - 1) / 10) !== Math.floor((b.y - 1) / 10)) continue; tt++; if (a.p > b.p) tk++; }
  const L = Object.entries(P).sort((a, b) => b[1].p - a[1].p); const r = n => L.findIndex(x => x[0] === norm(n)) + 1;
  console.log(`${name.padEnd(40)} pary ${ok}/${nn} (źle: ${bad.join(',')})  kolejność ${sp.toFixed(3)}  All-NBA ${(c / pos.length / neg.length).toFixed(3)}  Taylor ${tk}/${tt}`);
  console.log('   ' + ['Tim Duncan', 'Kevin Garnett', 'Hakeem Olajuwon', 'Larry Bird', 'Kobe Bryant', 'Magic Johnson', 'Wilt Chamberlain', 'Bill Russell', 'Russell Westbrook', 'Damian Lillard', 'Michael Jordan'].map(n => `${n.split(' ').pop()} ${r(n)}`).join(', ')); return L; }
ev('obecny TAL (atak + 1.5×obrona modelu)', r => r.A + 1.5 * r.D);
for (const w of [0.5, 0.7, 0.86, 1.0]) ev(`skala sezonu: zAtak + ${w}×zObrona`, r => r.zA + w * r.zD);
