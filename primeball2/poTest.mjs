// Test: czy w play-offach (lepsze obrony, bliżej „ligi all-time”) liczy się lider, który bierze piłkę?
// A) gracze 1974+: zmiana OBPM w play-offach vs sezon, wyjaśniana użyciem piłki i udziałem samodzielnych punktów (kontrola: poziom w sezonie)
// B) drużyny 1997+: wygrane serie ponad oczekiwania z SRS, wyjaśniane użyciem lidera (max użycia w piątce) i niedoborem piłki
import { readFileSync } from 'node:fs';
const nm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, '').trim();
const ols = (X, Y, W) => { const n = X[0].length; const A = Array.from({ length: n }, () => Array(n + 1).fill(0)); X.forEach((x, i) => { const w = W ? W[i] : 1; for (let p = 0; p < n; p++) { A[p][n] += w * x[p] * Y[i]; for (let q = 0; q < n; q++) A[p][q] += w * x[p] * x[q]; } }); for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c <= n; c++) A[j][c] -= f * A[i][c]; } const b = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = A[i][n]; for (let c = i + 1; c < n; c++) s -= A[i][c] * b[c]; b[i] = s / A[i][i]; } return b; };
const boot = (X, Y, W, k, B = 300) => { let seed = 9; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const v = []; for (let b = 0; b < B; b++) { const ix = X.map(() => Math.floor(r() * X.length)); v.push(ols(ix.map(i => X[i]), ix.map(i => Y[i]), W && ix.map(i => W[i]))[k]); } v.sort((a, c) => a - c); return `${v[Math.floor(B * 0.05)].toFixed(2)}…${v[Math.floor(B * 0.95)].toFixed(2)}`; };
const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const TN = new Map(T.map(e => [nm(e.n) + '|' + e.y, e]));
const AS = JSON.parse(readFileSync('primeball2/assisted.json', 'utf8'));
const ST = new Map(readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').trim().split('\n').slice(1).map(l => { const c = l.split(','); return [c[0] + '|' + c[2], { pts36: +c[5] / Math.max(1, +c[4]) * 36 }]; }));
// A
const RS = new Map(JSON.parse(readFileSync('src/data/awards/bpm2.json', 'utf8')).map(r => [nm(r.name) + '|' + (+r.season.slice(0, 4) + 1), r]));
const X = [], Y = [], W = []; for (const p of JSON.parse(readFileSync('src/data/awards/bpm2Playoffs.json', 'utf8'))) { const y = +p.season.slice(0, 4) + 1; if (y < 1974 || p.minutes < 150) continue; const k = nm(p.name) + '|' + y; const r = RS.get(k), t = TN.get(k); if (!r || !t || t.min < 1500) continue;
  const st = ST.get(t.id + '|' + y); const ap = AS[t.id + '|' + y]; if (!st || ap == null) continue; const self = Math.max(0, Math.min(1, 1 - ap / Math.max(1, st.pts36)));
  const rsO = r.bpm - r.dbpm; X.push([1, rsO, t.ru, self]); Y.push(p.obpm - rsO); W.push(p.minutes); }
const bA = ols(X, Y, W); console.log(`A) gracze (n=${X.length}): ΔOBPM w play-offach ≈ ${bA[0].toFixed(2)} ${bA[1].toFixed(2)}·OBPM_sezon + ${bA[2].toFixed(2)}·użycie + ${bA[3].toFixed(2)}·udział samodzielnych pkt`);
console.log(`   90% przedział: użycie ${boot(X, Y, W, 2)}, samodzielne ${boot(X, Y, W, 3)}`);
// B
const SO = JSON.parse(readFileSync('src/data/playoffSeriesOutcomes.json', 'utf8')); const TS = JSON.parse(readFileSync('src/data/awards/teamSeasons.json', 'utf8')); const srs = new Map(TS.map(t => [t.team.replace('*', '') + '|' + (+t.season.slice(0, 4) + 1), t.srs]));
const PT = readFileSync('src/data/raw/playerSeasonTeams.csv', 'utf8').replace(/\r/g, '').trim().split('\n').slice(1).map(l => { const c = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; } c.push(cur); return { id: c[0], y: +c[2], team: c[3], min: +c[5] }; });
const ros = {}; for (const r of PT) (ros[r.team + '|' + r.y] ??= []).push(r); const TI = new Map(T.map(e => [e.id + '|' + e.y, e]));
const XB = [], YB = []; for (const s of SO) { const k = s.team + '|' + s.season; const sr = srs.get(k), a = ros[k]; if (sr == null || !a) continue; const top = [...a].sort((p, q) => q.min - p.min).slice(0, 5).map(r => TI.get(r.id + '|' + r.y)).filter(Boolean); if (top.length < 5) continue;
  const maxU = Math.max(...top.map(e => e.ru)); const sumU = top.reduce((x, e) => x + e.ru, 0); XB.push([1, sr, maxU, sumU]); YB.push(s.seriesWins); }
const bB = ols(XB, YB); console.log(`B) drużyny w play-offach 1997+ (n=${XB.length}): wygrane serie ≈ ${bB[0].toFixed(2)} + ${bB[1].toFixed(3)}·SRS + ${bB[2].toFixed(2)}·użycie lidera + ${bB[3].toFixed(2)}·suma użycia piątki`);
console.log(`   90% przedział: lider ${boot(XB, YB, null, 2)}, suma ${boot(XB, YB, null, 3)}`);
