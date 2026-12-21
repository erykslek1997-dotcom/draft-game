// Czy dokładniejsze dane (kto był na boisku: piątki) dają lepsze oceny niż wyniki całych sezonów?
// Test "do przodu": poprawki graczy z sezonów s-2..s, przewidujemy rating ataku/obrony drużyn w sezonie s+1 na ich nowych składach.
// Wersja A: poprawka z wyników drużyn-sezonów (jak w model.mjs). Wersja B: poprawka z piątek (pbpLineups, 2001-2026). Prior: box score z tal.json.
import { readFileSync, readdirSync } from 'node:fs';
const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const prior = new Map(T.map(e => [`${e.id}|${e.y}`, e]));
const pr = (id, y, side) => { const e = prior.get(`${id}|${y}`); return e ? (side === 'o' ? e.bo : e.bd) : -1; };
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
// drużyny-sezony: cel i składy z minutami
const TS = JSON.parse(readFileSync('src/data/awards/teamSeasons.json', 'utf8')); const tgt = {}; const by = {}; for (const t of TS) { const y = +t.season.slice(0, 4) + 1; (by[y] ??= []).push(t); }
for (const y in by) { const a = by[y]; const lo = a.reduce((s, t) => s + t.ortg, 0) / a.length, ld = a.reduce((s, t) => s + t.drtg, 0) / a.length; for (const t of a) tgt[`${t.team.replace('*', '')}|${y}`] = { o: t.ortg - lo, d: ld - t.drtg }; }
const L = readFileSync('src/data/raw/playerSeasonTeams.csv', 'utf8').replace(/\r/g, '').trim().split('\n').slice(1).map(l => { const c = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; } c.push(cur); return { id: c[0], y: +c[2], team: c[3], min: +c[5] }; });
const rosters = {}; for (const r of L) { const k = `${r.team}|${r.y}`; if (!tgt[k]) continue; (rosters[k] ??= []).push(r); }
const teamObs = Object.entries(rosters).map(([k, a]) => { const tot = a.reduce((s, r) => s + r.min, 0); return { k, y: +k.split('|')[1], o: tgt[k].o, d: tgt[k].d, xs: a.map(r => [r.id, 5 * r.min / tot]), w: 1 }; }).filter(o => o.xs.length);
// piątki
const files = readdirSync('src/data/raw/pbpLineups'); const lineRaw = []; const lgL = {};
for (const f of files) { const y = +f.slice(0, 4) + 1; for (const [ids, op, dp, pf, pa] of JSON.parse(readFileSync('src/data/raw/pbpLineups/' + f, 'utf8'))) { if (op + dp < 20) continue; lineRaw.push({ y, ids: ids.split('-'), op, dp, pf, pa }); lgL[y] ??= [0, 0, 0, 0]; lgL[y][0] += pf; lgL[y][1] += op; lgL[y][2] += pa; lgL[y][3] += dp; } }
const lineObs = lineRaw.map(l => ({ y: l.y, o: 100 * l.pf / l.op - 100 * lgL[l.y][0] / lgL[l.y][1], d: 100 * lgL[l.y][2] / lgL[l.y][3] - 100 * l.pa / l.dp, wo: l.op / 100, wd: l.dp / 100, xs: l.ids.map(id => [id, 1]) }));
console.log(`drużyn-sezonów: ${teamObs.length}, piątek: ${lineObs.length}`);
// grzbietowa poprawka δ na graczu (stała w oknie), gradient sprzężony
function fitDelta(obsList, side, lam, wKey) { const ids = new Map(); for (const o of obsList) for (const [id] of o.xs) if (!ids.has(id)) ids.set(id, ids.size); const n = ids.size; const X = obsList.map(o => o.xs.map(([id, sh]) => [ids.get(id), sh])); const W = obsList.map(o => wKey ? o[wKey] : 1);
  const r0 = obsList.map((o, j) => o[side] - o.xs.reduce((s, [id, sh]) => s + sh * pr(id, o.y, side), 0));
  const Av = v => { const out = new Float64Array(n); X.forEach((xs, j) => { let s = 0; for (const [i, sh] of xs) s += sh * v[i]; for (const [i, sh] of xs) out[i] += W[j] * sh * s; }); for (let i = 0; i < n; i++) out[i] += lam * v[i]; return out; };
  const b = new Float64Array(n); X.forEach((xs, j) => { for (const [i, sh] of xs) b[i] += W[j] * sh * r0[j]; });
  const d = new Float64Array(n); let r = b.slice(), p = r.slice(), rs = r.reduce((s, v) => s + v * v, 0); for (let it = 0; it < 300; it++) { const Ap = Av(p); const a = rs / p.reduce((s, v, i) => s + v * Ap[i], 0); for (let i = 0; i < n; i++) { d[i] += a * p[i]; r[i] -= a * Ap[i]; } const rn = r.reduce((s, v) => s + v * v, 0); if (rn < 1e-10) break; for (let i = 0; i < n; i++) p[i] = r[i] + rn / rs * p[i]; rs = rn; }
  const out = new Map(); for (const [id, i] of ids) out.set(id, d[i]); return out; }
for (const side of ['o', 'd']) { const res = {};
  for (const [name, src, lams, wk] of [['sam box score (bez poprawki)', null, [0], null], ['A: wyniki sezonów', teamObs, [2, 5, 15], null], ['B: piątki', lineObs, [100, 300, 1000], side === 'o' ? 'wo' : 'wd']]) {
    for (const lam of lams) { const P = [], Y = [];
      for (let s = 2003; s <= 2025; s++) { const D = src ? fitDelta(src.filter(o => o.y >= s - 2 && o.y <= s), side, lam, wk) : new Map();
        for (const t of teamObs.filter(o => o.y === s + 1)) { P.push(t.xs.reduce((a, [id, sh]) => a + sh * (pr(id, t.y, side) + (D.get(id) ?? 0)), 0)); Y.push(t[side]); } }
      res[`${name}${src ? ` λ=${lam}` : ''}`] = corr(P, Y); } }
  console.log(`\n${side === 'o' ? 'ATAK' : 'OBRONA'} — przewidywanie drużyn w następnym sezonie (2004–2026):`); for (const k in res) console.log(`  ${k}: r = ${res[k].toFixed(3)}`); }
