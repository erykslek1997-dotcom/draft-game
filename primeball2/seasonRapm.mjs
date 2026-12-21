// "RAPM z sezonów": wynik drużyny w sezonie (SRS) wyjaśniony minutami jej graczy.
// Wartość gracza w sezonie = box score (ta sama formuła dla wszystkich, względem ligi) + stała poprawka gracza δ (regresja grzbietowa do zera).
// Jedna metoda dla wszystkich sezonów, dla których mamy wyniki drużyn (teraz 1974-2026).
import { readFileSync, writeFileSync } from 'node:fs';
const csv = f => { const L = readFileSync(f, 'utf8').replace(/\r/g, '').trim().split('\n'); const H = L[0].split(','); return L.slice(1).map(l => { const c = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; } c.push(cur); const o = {}; H.forEach((h, i) => o[h] = i >= 2 && h !== 'team' ? (+c[i] || 0) : c[i]); return o; }); };
const stats = csv('src/data/raw/playerSeasonStats.csv'), teams = csv('src/data/raw/playerSeasonTeams.csv');
const TS = JSON.parse(readFileSync('src/data/awards/teamSeasons.json', 'utf8')); const rapm = JSON.parse(readFileSync('src/data/apbrRapm.json', 'utf8'));
const srs = {}; for (const t of TS) srs[`${t.team.replace('*', '')}|${+t.season.slice(0, 4) + 1}`] = t.srs;
// box (wagi z quickcheck, cel: RAPM 1 sezonu), względem ligi
const W = { pts: 0.072, tsx: 0.786, tpa: 0.078, ast: 0.279, orb: -0.033, drb: 0.178, stl: 0.503, blk: 0.306, tov: -0.719, pf: 0.188, mpg: 0.036 };
const lg = {}; for (const r of stats) { lg[r.seasonEnd] ??= { p: 0, a: 0 }; lg[r.seasonEnd].p += r.points; lg[r.seasonEnd].a += 2 * (r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted); }
const boxRaw = r => { const m = Math.max(1, r.numMinutes) / 36; const tsa = r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted; const ts = r.points / Math.max(1, 2 * tsa); const lts = lg[r.seasonEnd].p / lg[r.seasonEnd].a;
  return W.pts * r.points / m + W.tsx * (ts - lts) * tsa / m + W.tpa * r.threePointersAttempted / m + W.ast * r.assists / m + W.orb * r.reboundsOffensive / m + W.drb * r.reboundsDefensive / m + W.stl * r.steals / m + W.blk * r.blocks / m + W.tov * r.turnovers / m + W.pf * r.foulsPersonal / m + W.mpg * r.numMinutes / Math.max(1, r.games); };
const box = new Map(); const bySeason = {}; for (const r of stats) if (r.numMinutes > 0) (bySeason[r.seasonEnd] ??= []).push(r);
for (const s in bySeason) { const a = bySeason[s]; const T = a.reduce((t, r) => t + r.numMinutes, 0); const mu = a.reduce((t, r) => t + boxRaw(r) * r.numMinutes, 0) / T; for (const r of a) box.set(`${r.personId}|${s}`, boxRaw(r) - mu); }
// drużyny-sezony: lista (gracz, udział minut*5)
const TT = {}; for (const t of teams) { const k = `${t.team}|${t.seasonEnd}`; if (srs[k] === undefined) continue; (TT[k] ??= []).push(t); }
const obs = []; const pid = new Map(); let np = 0;
for (const k in TT) { const tot = TT[k].reduce((s, t) => s + t.minutes, 0); if (tot < 15000) continue; const y = +k.split('|')[1];
  let prior = 0; const xs = []; for (const t of TT[k]) { const sh = 5 * t.minutes / tot; const b = box.get(`${t.personId}|${y}`) ?? -2; prior += sh * b; if (!pid.has(t.personId)) pid.set(t.personId, np++); xs.push([pid.get(t.personId), sh]); }
  obs.push({ k, y: srs[k], prior, xs }); }
// stała ligi c: średnia (y - prior); potem grzbietowa δ: min Σ(y - prior - c - Σ sh δ)^2 + λ Σ δ^2   (gradient sprzężony)
const c = obs.reduce((s, o) => s + o.y - o.prior, 0) / obs.length; console.log(`drużyn-sezonów: ${obs.length}, graczy: ${np}, box sam wyjaśnia SRS: r = ${(() => { const a = obs.map(o => o.prior), b = obs.map(o => o.y); const ma = a.reduce((s, v) => s + v) / a.length, mb = b.reduce((s, v) => s + v) / b.length; let cv = 0, va = 0, vb = 0; a.forEach((v, i) => { cv += (v - ma) * (b[i] - mb); va += (v - ma) ** 2; vb += (b[i] - mb) ** 2; }); return (cv / Math.sqrt(va * vb)).toFixed(3); })()}`);
function solve(lam) { const d = new Float64Array(np); const Av = v => { const out = new Float64Array(np); for (const o of obs) { let s = 0; for (const [i, sh] of o.xs) s += sh * v[i]; for (const [i, sh] of o.xs) out[i] += sh * s; } for (let i = 0; i < np; i++) out[i] += lam * v[i]; return out; };
  const b = new Float64Array(np); for (const o of obs) { const r = o.y - o.prior - c; for (const [i, sh] of o.xs) b[i] += sh * r; }
  let r = b.slice(), p = r.slice(), rs = r.reduce((s, v) => s + v * v, 0); for (let it = 0; it < 300; it++) { const Ap = Av(p); const a = rs / p.reduce((s, v, i) => s + v * Ap[i], 0); for (let i = 0; i < np; i++) { d[i] += a * p[i]; r[i] -= a * Ap[i]; } const rn = r.reduce((s, v) => s + v * v, 0); if (rn < 1e-10) break; for (let i = 0; i < np; i++) p[i] = r[i] + rn / rs * p[i]; rs = rn; } return d; }
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
// sprawdzian: prawdziwy RAPM 3-letni, sezony 1997-2019, gracze 1500+ min
const name = {}; for (const r of stats) name[r.personId] = r.name; const minOf = {}; for (const r of stats) minOf[`${r.personId}|${r.seasonEnd}`] = r.numMinutes;
const r3 = (n, y) => { const R = rapm[n]; if (!R) return null; let s = 0, w = 0; for (const yy of [y - 1, y, y + 1]) { const v = R[String(yy)]; if (v && v[0] > 1000) { s += v[3] * v[0]; w += v[0]; } } return w ? s / w : null; };
for (const lam of [2, 5, 10, 20]) { const d = solve(lam); const A = [], B = [], Cc = [];
  for (const [id, i] of pid) for (let y = 1997; y <= 2019; y++) { const k = `${id}|${y}`; if (!(minOf[k] >= 1500) || !box.has(k)) continue; const t = r3(name[id], y); if (t === null) continue; A.push(box.get(k)); B.push(box.get(k) + d[i]); Cc.push(t); }
  console.log(`λ=${lam}: vs prawdziwy RAPM (n=${A.length}): sam box r=${corr(A, Cc).toFixed(3)}, box + RAPM z sezonów r=${corr(B, Cc).toFixed(3)}`);
  if (lam === 5) { const out = {}; for (const [id, i] of pid) out[name[id]] = +d[i].toFixed(2); writeFileSync('primeball2/seasonRapmDelta.json', JSON.stringify(out));
    console.log('największe poprawki δ:', Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n, v]) => `${n} +${v}`).join(', '));
    console.log('najmniejsze:', Object.entries(out).sort((a, b) => a[1] - b[1]).slice(0, 8).map(([n, v]) => `${n} ${v}`).join(', '));
    console.log('wybrani:', ['Bill Russell', 'Brook Lopez', 'Moses Malone', 'Draymond Green', 'Ben Wallace', 'Steve Nash', 'Damian Lillard', 'Kevin Garnett', 'Tim Duncan', 'Larry Bird'].map(n => `${n} ${out[n] ?? '—'}`).join(', ')); } }
{ const d = JSON.parse(readFileSync('primeball2/seasonRapmDelta.json', 'utf8'));
  for (const n of ['Brook Lopez']) { const rs = stats.filter(r => r.name === n && r.numMinutes >= 1000); console.log(n, 'δ', d[n], rs.map(r => { const b = box.get(`${r.personId}|${r.seasonEnd}`); const R = rapm[n]?.[r.seasonEnd]; return `${String(r.seasonEnd).slice(2)}: box ${b.toFixed(1)} → TAL ${(b + d[n]).toFixed(1)}${R ? ` (RAPM ${R[3].toFixed(1)})` : ''}`; }).join(' | ')); } }
