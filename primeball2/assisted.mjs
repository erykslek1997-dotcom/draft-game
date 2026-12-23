// Punkty po asyście na 36 min: 2001+ z pbpstats; wcześniej przewidziane ze statystyk (regresja na 2001+). → assisted.json {id|y: pkt}
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const S = (() => { const L = readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').trim().split('\n'); const H = L[0].split(','); return L.slice(1).map(l => { const c = l.split(','); const o = {}; H.forEach((h, i) => o[h] = i >= 2 ? +c[i] || 0 : c[i]); return o; }); })();
const real = {}; for (const f of readdirSync('src/data/raw/pbpstats').filter(f => f.endsWith('-Player.json'))) { const y = +f.slice(0, 4) + 1; for (const r of JSON.parse(readFileSync('src/data/raw/pbpstats/' + f, 'utf8')).multi_row_table_data) real[r.EntityId + '|' + y] = (r.PtsAssisted2s || 0) + (r.PtsAssisted3s || 0); }
const feat = r => { const m = r.numMinutes / 36; return [1, r.points / m, r.threePointersAttempted / m, r.freeThrowsAttempted / m, r.assists / m, r.turnovers / m, r.reboundsOffensive / m, r.fieldGoalsMade / m]; };
const X = [], Y = []; for (const r of S) { const v = real[r.personId + '|' + r.seasonEnd]; if (v == null || r.numMinutes < 1000) continue; X.push(feat(r)); Y.push(v / (r.numMinutes / 36)); }
const k = X[0].length, A = Array.from({ length: k }, () => Array(k).fill(0)), b = Array(k).fill(0);
X.forEach((x, n) => { for (let i = 0; i < k; i++) { b[i] += x[i] * Y[n]; for (let j = 0; j < k; j++) A[i][j] += x[i] * x[j]; } });
for (let i = 0; i < k; i++) { let p = i; for (let j = i + 1; j < k; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]; for (let j = i + 1; j < k; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c < k; c++) A[j][c] -= f * A[i][c]; b[j] -= f * b[i]; } }
const w = Array(k).fill(0); for (let i = k - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < k; c++) s -= A[i][c] * w[c]; w[i] = s / A[i][i]; }
const P = X.map(x => x.reduce((s, v, i) => s + v * w[i], 0)); const my = Y.reduce((a, c) => a + c, 0) / Y.length;
console.log(`n ${Y.length}, R² ${(1 - Y.reduce((s, y, i) => s + (y - P[i]) ** 2, 0) / Y.reduce((s, y) => s + (y - my) ** 2, 0)).toFixed(3)}; wagi [stała, pkt, 3PA, FTA, AST, TOV, ORB, FGM] ${w.map(v => v.toFixed(2)).join(' ')}`);
const out = {}; for (const r of S) { if (r.numMinutes < 300) continue; const k2 = r.personId + '|' + r.seasonEnd; const m = r.numMinutes / 36; out[k2] = +(real[k2] != null ? real[k2] / m : Math.max(0, feat(r).reduce((s, v, i) => s + v * w[i], 0))).toFixed(2); }
writeFileSync('primeball2/assisted.json', JSON.stringify(out));
for (const [n, y] of [['Klay Thompson', 2016], ['Michael Redd', 2007], ['Rudy Gobert', 2022], ['Kyle Korver', 2015], ['Reggie Miller', 1998], ['Ray Allen', 2001]]) { const r = S.find(s => s.name === n && s.seasonEnd === y); if (r) console.log(n, y, 'po asyście/36:', out[r.personId + '|' + y], real[r.personId + '|' + y] != null ? '(pbp)' : '(przewidziane)', 'z pkt/36', (r.points / (r.numMinutes / 36)).toFixed(1)); }
