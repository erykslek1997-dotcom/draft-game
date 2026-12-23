// Primeball 2.0 — kalibracja SCL na prawdziwych drużynach (1974+), jedna skala.
// Dla gracza w drużynie-sezonie bierzemy NATURALNE wartości z innych sezonów jego kariery (±3 lata, bez bieżącego):
//   A_nat (atak z TAL), u_nat (użycie). Drużyna: suma naturalnego użycia (ważona minutami) vs pojemność CAP.
//   Gdy przekracza: wszyscy oddają piłkę proporcjonalnie (u_po = u_nat × CAP/suma), koszt = Σ udział_minut × s × (u_nat − u_po).
//   Rating ataku drużyny (względem ligi) ≈ a + b·Σ udział×A_nat − k·koszt.  k = skala SCL (wpływ na drużynę).
// Sprawdzian: drużyny z sezonów nieparzystych; osobno drużyny z ≥ 2 graczami o naturalnym użyciu ≥ 1.4 („z gwiazdami”).
import { readFileSync, writeFileSync } from 'node:fs';
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
const T2 = JSON.parse(readFileSync('primeball2/tal2.json', 'utf8')), T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const SM = JSON.parse(readFileSync('primeball2/scl.json', 'utf8'));
if (SM.unit !== 'model') throw new Error('scl.json musi być liczony w jednostkach wpływu: SCL_UNIT=model node primeball2/scl.mjs');
const slopeOf = m => Math.max(0, [1, (m.tpa * (m.tpp ?? 0.3) - SM.smooth.Z.shoot.m) / SM.smooth.Z.shoot.sd, (m.ast - SM.smooth.Z.ast.m) / SM.smooth.Z.ast.sd, (m.ru - SM.smooth.Z.ru.m) / SM.smooth.Z.ru.sd].reduce((s, v, i) => s + v * SM.smooth.b[i], 0));
const tm = new Map(T.map(e => [`${e.id}|${e.y}`, e])); const career = {}; for (const e of T2) { const m = tm.get(`${e.id}|${e.y}`); if (!m || e.min < 800) continue; (career[e.id] ??= []).push({ y: e.y, A: e.A, u: m.ru, s: slopeOf(m) }); }
const nat = (id, y) => { const a = (career[id] || []).filter(x => x.y !== y && Math.abs(x.y - y) <= 3); if (!a.length) return null; const m = f => a.reduce((s, x) => s + f(x), 0) / a.length; return { A: m(x => x.A), u: m(x => x.u), s: m(x => x.s) }; };
const TS = JSON.parse(readFileSync('src/data/awards/teamSeasons.json', 'utf8')); const lg = {}; for (const t of TS) { const y = +t.season.slice(0, 4) + 1; (lg[y] ??= []).push(t.ortg); }
const tgt = {}; for (const t of TS) { const y = +t.season.slice(0, 4) + 1; tgt[`${t.team.replace('*', '')}|${y}`] = t.ortg - lg[y].reduce((a, b) => a + b, 0) / lg[y].length; }
const PT = readFileSync('src/data/raw/playerSeasonTeams.csv', 'utf8').replace(/\r/g, '').trim().split('\n').slice(1).map(l => { const c = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; } c.push(cur); return { id: c[0], y: +c[2], team: c[3], min: +c[5] }; });
const ros = {}; for (const r of PT) { const k = `${r.team}|${r.y}`; if (tgt[k] === undefined) continue; (ros[k] ??= []).push(r); }
const CAP = JSON.parse(readFileSync('primeball2/roles.json', 'utf8')).ru.reduce((s, v) => s + v, 0);
const teams = []; for (const k in ros) { const y = +k.split('|')[1]; const a = ros[k]; const tot = a.reduce((s, r) => s + r.min, 0); let cov = 0, sumA = 0, sumU = 0, stars = 0; const pl = [];
  for (const r of a) { const n = nat(r.id, y); if (!n) continue; const sh = 5 * r.min / tot; cov += r.min / tot; sumA += sh * n.A; sumU += sh * n.u; pl.push({ sh, ...n }); if (n.u >= 1.4 && r.min > 1500) stars++; }
  if (cov < 0.8) continue; sumA /= cov; sumU /= cov; const c = sumU > CAP ? CAP / sumU : 1; const cost = pl.reduce((s, p) => s + p.sh * p.s * p.u * (1 - c), 0) / cov; teams.push({ k, y, t: tgt[k], sumA, cost, stars }); }
const fit = (rows, useCost) => { const X = rows.map(r => useCost ? [1, r.sumA, r.cost] : [1, r.sumA]), Y = rows.map(r => r.t); const n = X[0].length; const A = Array.from({ length: n }, () => Array(n + 1).fill(0)); X.forEach((x, i) => { for (let p = 0; p < n; p++) { A[p][n] += x[p] * Y[i]; for (let q = 0; q < n; q++) A[p][q] += x[p] * x[q]; } }); for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c <= n; c++) A[j][c] -= f * A[i][c]; } const w = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = A[i][n]; for (let c = i + 1; c < n; c++) s -= A[i][c] * w[c]; w[i] = s / A[i][i]; } return w; };
const tr = teams.filter(t => t.y % 2 === 0), te = teams.filter(t => t.y % 2 === 1); const pred = (w, r) => w[0] + w[1] * r.sumA - (w[2] !== undefined ? -w[2] * r.cost : 0);
const w0 = fit(tr, false), w1 = fit(tr, true);
const rep = (lab, rows) => { const e0 = rows.map(r => r.t - (w0[0] + w0[1] * r.sumA)), e1 = rows.map(r => r.t - (w1[0] + w1[1] * r.sumA + w1[2] * r.cost)); const rm = e => Math.sqrt(e.reduce((s, v) => s + v * v, 0) / e.length);
  console.log(`${lab.padEnd(34)} n=${rows.length}: bez SCL r=${corr(rows.map(r => w0[0] + w0[1] * r.sumA), rows.map(r => r.t)).toFixed(3)} błąd ${rm(e0).toFixed(2)} | z SCL r=${corr(rows.map(r => w1[0] + w1[1] * r.sumA + w1[2] * r.cost), rows.map(r => r.t)).toFixed(3)} błąd ${rm(e1).toFixed(2)}`); };
console.log(`drużyn-sezonów: ${teams.length} (z ≥ 2 gwiazdami: ${teams.filter(t => t.stars >= 2).length}); CAP ${CAP.toFixed(2)}`);
console.log(`dopasowanie (sezony parzyste): rating ataku ≈ ${w1[0].toFixed(2)} + ${w1[1].toFixed(3)}·ΣA_nat ${w1[2] >= 0 ? '+' : '−'} ${Math.abs(w1[2]).toFixed(2)}·koszt  → skala SCL k = ${(-w1[2]).toFixed(2)}`);
rep('test: wszystkie drużyny', te); rep('test: drużyny z ≥ 2 gwiazdami', te.filter(t => t.stars >= 2)); rep('test: drużyny z ≥ 3 gwiazdami', te.filter(t => t.stars >= 3));

// stabilność: odwrócony trening/test i bootstrap skali k
{ const w1b = fit(te, true); console.log(`odwrotnie (trening nieparzyste): k = ${(-w1b[2]).toFixed(2)}, b = ${w1b[1].toFixed(3)}`);
  const ks = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; for (let b = 0; b < 200; b++) { const s = teams.map(() => teams[Math.floor(rnd() * teams.length)]); ks.push(-fit(s, true)[2]); } ks.sort((a, b) => a - b);
  console.log(`bootstrap k: mediana ${ks[100].toFixed(2)}, 90% przedział ${ks[10].toFixed(2)}–${ks[190].toFixed(2)}`);
  console.log(`w jednostkach TAL (koszt dla drużyny przeliczony na skalę ataku graczy): k/b = ${(-w1[2] / w1[1]).toFixed(2)}`); }

// jedyna skala SCL używana wszędzie (koszt dla drużyny w jednostkach ataku TAL): mediana bootstrapu k / b
{ const ks = []; let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; for (let b = 0; b < 200; b++) { const s = teams.map(() => teams[Math.floor(rnd() * teams.length)]); const w = fit(s, true); ks.push(-w[2] / w[1]); } ks.sort((a, b) => a - b);
  writeFileSync('primeball2/sclScale.json', JSON.stringify({ kTAL: +ks[100].toFixed(2), przedzial90: [+ks[10].toFixed(2), +ks[190].toFixed(2)], CAP, uwaga: 'nachylenie SCL z scl.json (jednostki wpływu) × kTAL = koszt w jednostkach TAL; kalibracja: rating ataku drużyn 1974+' }));
  console.log(`ZAPISANO jedną skalę SCL: kTAL = ${ks[100].toFixed(2)} (90%: ${ks[10].toFixed(2)}–${ks[190].toFixed(2)})`); }
// zakres zmian roli w danych kalibracyjnych: ile użycia oddawali gracze w prawdziwych drużynach (do ustalenia granicy ekstrapolacji)
{ const red = []; for (const k in ros) { const y = +k.split('|')[1]; const a = ros[k]; const tot = a.reduce((s, r) => s + r.min, 0); const pl = []; let cov = 0, sumU = 0; for (const r of a) { const n = nat(r.id, y); if (!n) continue; const sh = 5 * r.min / tot; cov += r.min / tot; sumU += sh * n.u; if (r.min > 1500) pl.push(n.u); } if (cov < 0.8) continue; sumU /= cov; const c = sumU > CAP ? CAP / sumU : 1; for (const u of pl) red.push(u * (1 - c)); }
  red.sort((a, b) => a - b); const q = p => red[Math.floor(p * (red.length - 1))].toFixed(2); console.log(`oddane użycie w prawdziwych drużynach (gracze 1500+ min): mediana ${q(0.5)}, 90% ${q(0.9)}, 99% ${q(0.99)}, maks ${red[red.length - 1].toFixed(2)}`); }
