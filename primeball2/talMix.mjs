// TAL = OBPM (+ premia za użycie) + A × poprawka ataku z wyników drużyn (on/off-podobna, δ_atak) + obrona (D × obrona z modelu WPŁYW albo DBPM)
import { readFileSync } from 'node:fs';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
const rank = a => { const s = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]); const r = Array(a.length); s.forEach(([, i], j) => r[i] = j); return r; };
const B = JSON.parse(readFileSync('src/data/awards/bpm2.json', 'utf8')); const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8'));
const tm = {}; for (const e of T) tm[`${norm(e.n)}|${e.y}`] = e;
// atak drużyny ponad średnią ligi (ważony minutami gracza w drużynach)
const TS = JSON.parse(readFileSync('src/data/awards/teamSeasons.json', 'utf8')); const lgO = {}; for (const t of TS) { const y = +t.season.slice(0, 4) + 1; (lgO[y] ??= []).push(t.ortg); } const relO = {}; for (const t of TS) { const y = +t.season.slice(0, 4) + 1; relO[`${t.team.replace('*', '')}|${y}`] = t.ortg - lgO[y].reduce((a, b) => a + b, 0) / lgO[y].length; }
const PT = readFileSync('src/data/raw/playerSeasonTeams.csv', 'utf8').replace(/\r/g, '').trim().split('\n').slice(1).map(l => { const c = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; } c.push(cur); return c; });
const teamO = {}; for (const c of PT) { const k = `${c[0]}|${c[2]}`; const r = relO[`${c[3]}|${c[2]}`]; if (r === undefined) continue; teamO[k] ??= [0, 0]; teamO[k][0] += r * +c[5]; teamO[k][1] += +c[5]; }
const S = {}; for (const e of B) { const y = +e.season.slice(0, 4) + 1; const t = tm[`${norm(e.name)}|${y}`]; if (!t || t.min < 1500 || e.bpm == null) continue; const to = teamO[`${t.id}|${y}`]; (S[norm(e.name)] ??= []).push({ y, obpm: e.bpm - e.dbpm, dbpm: e.dbpm, ru: t.ru, dO: t.o - t.bo, D: t.d, eng: to ? (to[0] / to[1]) * Math.max(0, t.ru - 0.8) : 0, ast: t.ast, load: t.ru + 0.25 * (t.ast - 3) }); }
const rows = readFileSync('docs/primeball-pary.md', 'utf8').split('\n').map(l => l.match(/^\| (\d+) \| ([^|]+)\| ([^|]+)\| (\S+) \| (\S+) \|$/)).filter(Boolean);
const order = JSON.parse(readFileSync('scripts/experimental/idealOrder.json', 'utf8'));
const AN = JSON.parse(readFileSync('src/data/awards/allNba.json', 'utf8')); const an = {}; for (const s of AN) { const y = +s.season.slice(0, 4) + 1; (s.tiers || []).forEach((t, k) => t.forEach(n => an[`${norm(n)}|${y}`] = 1)); }
const run = (name, f) => { const peak = n => { const v = (S[norm(n)] || []).map(f).sort((a, b) => b - a).slice(0, 3); return v.length ? v.reduce((s, x) => s + x, 0) / 3 : null; };
  let ok = 0, nn = 0; const bad = []; for (const [, i, a, b, c1] of rows) { if (c1 === '=') continue; const pa = peak(a), pb = peak(b); if (pa == null || pb == null) continue; nn++; if ((pa > pb ? 'A' : 'B') === c1) ok++; else bad.push(i); }
  const res = order.map((n, i) => [i, peak(n)]).filter(x => x[1] != null); const sp = corr(rank(res.map(x => x[1])), rank(res.map(x => -x[0])));
  const pos = [], neg = []; for (const n in S) for (const s of S[n]) { if (s.y < 1955) continue; (an[`${n}|${s.y}`] ? pos : neg).push(f(s)); } neg.sort((a, b) => a - b); let c = 0; for (const p of pos) { let lo = 0, hi = neg.length; while (lo < hi) { const m = (lo + hi) >> 1; if (neg[m] < p) lo = m + 1; else hi = m; } c += lo; }
  console.log(`${name.padEnd(52)} pary ${ok}/${nn} (źle: ${bad.join(',')})  kolejność ${sp.toFixed(3)}  All-NBA ${(c / pos.length / neg.length).toFixed(3)}`); };
run('BPM + użycie (dotychczas)', s => s.obpm + s.dbpm + (s.ru - 1));
run('OBPM + użycie + obrona z modelu', s => s.obpm + (s.ru - 1) + 2 * s.D);
for (const A of [1, 2, 3]) run(`OBPM + użycie + ${A}×on/off ataku + obrona z modelu`, s => s.obpm + (s.ru - 1) + A * s.dO + 2 * s.D);
run('OBPM + użycie + 2×on/off ataku + DBPM', s => s.obpm + (s.ru - 1) + 2 * s.dO + s.dbpm);
console.log('--- atak ważniejszy dla 1. opcji ---');
for (const W of [0.5, 1, 1.5]) run(`OBPM + użycie + 1×on/off ataku + ${W}×obrona z modelu`, s => s.obpm + (s.ru - 1) + s.dO + W * s.D);
console.log('--- silnik ataku: atak drużyny ponad średnią × (użycie − 0.8) ---');
for (const E of [0.25, 0.5, 1]) run(`OBPM + użycie + on/off + 2×obrona + ${E}×silnik`, s => s.obpm + (s.ru - 1) + s.dO + 2 * s.D + E * s.eng);
console.log('--- obciążenie ofensywne (rzuty + kreowanie) i waga ataku ---');
run('baza: OBPM + użycie + on/off + 2×obrona', s => s.obpm + (s.ru - 1) + s.dO + 2 * s.D);
for (const L of [1, 2, 3]) run(`baza − użycie + ${L}×obciążenie (użycie + asysty)`, s => s.obpm + L * (s.load - 1) + s.dO + 2 * s.D);
for (const W of [1.2, 1.5]) run(`${W}×atak + 2×obrona`, s => W * (s.obpm + (s.ru - 1) + s.dO) + 2 * s.D);
run('1.3×atak + 2×obciążenie + 2×obrona', s => 1.3 * (s.obpm + s.dO) + 2 * (s.load - 1) + 2 * s.D);
