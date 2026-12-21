// Czy strzelcy tracą mniej przy mniejszej roli, gdy koledzy dobrze podają?
// Jak scl.mjs (zmiany roli wymuszone przez kolegów, 2SLS), ale osobno dla: koledzy słabo / średnio / dobrze podający (asysty kolegów na 36 min, ważone minutami).
import { readFileSync } from 'node:fs';
const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8'));
const L = readFileSync('src/data/raw/playerSeasonTeams.csv', 'utf8').replace(/\r/g, '').trim().split('\n').slice(1).map(l => { const c = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; } c.push(cur); return { id: c[0], y: +c[2], team: c[3], min: +c[5] }; });
const tal = new Map(T.map(e => [`${e.id}|${e.y}`, e])); const team = {}; for (const r of L) (team[`${r.team}|${r.y}`] ??= []).push(r);
const ctx = {}; for (const k in team) { const a = team[k]; const tot = a.reduce((s, r) => s + r.min, 0); for (const r of a) { let lu = 0, la = 0, w = 0; for (const o of a) { if (o.id === r.id) continue; const e = tal.get(`${o.id}|${o.y}`); if (!e) continue; const sh = o.min / tot; lu += sh * e.ru; if (sh > 0.12) la = Math.max(la, e.ast); w += sh; } la = la * w; const key = `${r.id}|${r.y}`; ctx[key] ??= [0, 0, 0]; ctx[key][0] += r.min * (w ? lu / w : 1); ctx[key][1] += r.min * (w ? la / w : 3); ctx[key][2] += r.min; } }
const cx = k => ctx[k] ? [ctx[k][0] / ctx[k][2], ctx[k][1] / ctx[k][2]] : null;
const pairs = []; for (const e of T) { if (e.min < 1000) continue; const n = tal.get(`${e.id}|${e.y + 1}`); if (!n || n.min < 1000) continue; const a = cx(`${e.id}|${e.y}`), b = cx(`${n.id}|${n.y}`); if (!a || !b) continue;
  const p = { dru: n.ru - e.ru, dO: n.o - e.o, dL: b[0] - a[0], pass: b[1], ru: e.ru, shoot: e.tpa * (e.tpp ?? 0.3) }; if ([p.dru, p.dO, p.dL, p.pass].every(Number.isFinite)) pairs.push(p); }
const ols = (x, y) => { const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length; let c = 0, v = 0; x.forEach((xi, i) => { c += (xi - mx) * (y[i] - my); v += (xi - mx) ** 2; }); return c / v; };
const iv = P => { const f = ols(P.map(p => p.dL), P.map(p => p.dru)); return { n: P.length, first: f, slope: ols(P.map(p => f * p.dL), P.map(p => p.dO)) }; };
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
const hiU = pairs.filter(p => p.ru >= q(pairs.map(x => x.ru), 0.67)); const c1 = q(hiU.map(p => p.pass), 0.33), c2 = q(hiU.map(p => p.pass), 0.67);
console.log('gracze z dużym użyciem (górna 1/3) — atak na +1 użycia (bez skrzywienia); im mniej, tym mniej tracą przy mniejszej roli:');
for (const [nm, f] of [['najlepszy podający słaby', p => p.pass < c1], ['najlepszy podający średni', p => p.pass >= c1 && p.pass < c2], ['najlepszy podający świetny', p => p.pass >= c2]]) { const r = iv(hiU.filter(f)); console.log(`  ${nm.padEnd(26)} n=${r.n}, pierwszy krok ${r.first.toFixed(2)}, nachylenie ${r.slope.toFixed(2)}`); }
