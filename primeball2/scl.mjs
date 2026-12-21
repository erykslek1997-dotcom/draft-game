// SCL bez skrzywienia: zmiana roli wymuszona przez kolegów (przyjście / odejście innych "biorących piłkę").
// Dla gracza: obciążenie kolegów = Σ (udział minut kolegi × jego użycie piłki). Para sezonów: Δużycie gracza ~ Δobciążenie kolegów (pierwszy krok),
// Δatak ~ Δużycie przewidziane z kolegów (drugi krok) — osobno dla typów graczy (rzut, kreowanie). Wynik: ile ataku zmienia się przy zmianie roli.
import { readFileSync, writeFileSync } from 'node:fs';
const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8'));
const UNIT = process.env.SCL_UNIT ?? 'model'; // jednostki wpływu (skala do TAL: sclScale.json) const T2m = new Map(JSON.parse(readFileSync('primeball2/tal2.json', 'utf8')).map(e => [`${e.id}|${e.y}`, e.A])); if (UNIT === 'tal') for (const e of T) { const a = T2m.get(`${e.id}|${e.y}`); e.o = a ?? NaN; }
const L = readFileSync('src/data/raw/playerSeasonTeams.csv', 'utf8').replace(/\r/g, '').trim().split('\n').slice(1).map(l => { const c = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; } c.push(cur); return { id: c[0], y: +c[2], team: c[3], min: +c[5] }; });
const tal = new Map(T.map(e => [`${e.id}|${e.y}`, e]));
const team = {}; for (const r of L) { const k = `${r.team}|${r.y}`; (team[k] ??= []).push(r); }
const load = {}; for (const k in team) { const a = team[k]; const tot = a.reduce((s, r) => s + r.min, 0); for (const r of a) { let s = 0, w = 0; for (const o of a) { if (o.id === r.id) continue; const e = tal.get(`${o.id}|${o.y}`); if (!e) continue; s += (o.min / tot) * e.ru; w += o.min / tot; } const key = `${r.id}|${r.y}`; load[key] ??= [0, 0]; load[key][0] += r.min * (w ? s / w : 1); load[key][1] += r.min; } }
const ld = k => load[k] ? load[k][0] / load[k][1] : null;
const pairs = []; for (const e of T) { if (e.min < 1000) continue; const n = tal.get(`${e.id}|${e.y + 1}`); if (!n || n.min < 1000) continue; const a = ld(`${e.id}|${e.y}`), b = ld(`${n.id}|${n.y}`); if (a === null || b === null) continue;
  const p = { e, dru: n.ru - e.ru, dO: n.o - e.o, dL: b - a, shoot: e.tpa * (e.tpp ?? 0.3), ast: e.ast, ru: e.ru }; if ([p.dru, p.dO, p.dL, p.shoot, p.ast].every(Number.isFinite)) pairs.push(p); }
const ols = (x, y) => { const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length; let c = 0, v = 0; x.forEach((xi, i) => { c += (xi - mx) * (y[i] - my); v += (xi - mx) ** 2; }); return c / v; };
const iv = P => { const f = ols(P.map(p => p.dL), P.map(p => p.dru)); const ruHat = P.map(p => f * p.dL); return { first: f, slope: ols(ruHat, P.map(p => p.dO)), naive: ols(P.map(p => p.dru), P.map(p => p.dO)), n: P.length }; };
console.log(`jednostka ataku: ${UNIT === 'tal' ? 'TAL (OBPM + użycie + on/off)' : 'model WPŁYW'}; par sezonów: ${pairs.length}`); const all = iv(pairs); console.log(`wszyscy: pierwszy krok ${all.first.toFixed(2)} (więcej piłki u kolegów → mniej u gracza), atak na +1 użycia: wprost ${all.naive.toFixed(2)}, bez skrzywienia ${all.slope.toFixed(2)}`);
const q = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(p * (s.length - 1))]; };
const sh = q(pairs.map(p => p.shoot), 0.5), as = q(pairs.map(p => p.ast), 0.5), ru = q(pairs.map(p => p.ru), 0.67);
const groups = { 'strzelcy, mało kreowania': p => p.shoot >= sh && p.ast < as, 'strzelcy-kreatorzy': p => p.shoot >= sh && p.ast >= as, 'kreatorzy bez rzutu': p => p.shoot < sh && p.ast >= as, 'bez rzutu i kreowania (wysocy, obrońcy)': p => p.shoot < sh && p.ast < as, 'duże użycie (górna 1/3)': p => p.ru >= ru };
const out = {}; for (const g in groups) { const r = iv(pairs.filter(groups[g])); out[g] = r; console.log(`  ${g}: n=${r.n}, pierwszy krok ${r.first.toFixed(2)}, atak na +1 użycia: wprost ${r.naive.toFixed(2)}, bez skrzywienia ${r.slope.toFixed(2)}`); }
writeFileSync('primeball2/scl.json', JSON.stringify({ unit: UNIT, all, groups: out, cut: { sh, as, ru } }));
// wersja płynna (bez progów): nachylenie = b0 + b1·rzut + b2·asysty + b3·użycie (z-score), 2SLS z instrumentami Δobciążenie_kolegów × cechy
{ const z = f => { const v = pairs.map(f); const m = v.reduce((s, x) => s + x, 0) / v.length, sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length); return { m, sd }; };
  const Z = { shoot: z(p => p.shoot), ast: z(p => p.ast), ru: z(p => p.ru) }; const feat = p => [1, (p.shoot - Z.shoot.m) / Z.shoot.sd, (p.ast - Z.ast.m) / Z.ast.sd, (p.ru - Z.ru.m) / Z.ru.sd];
  const solve = (X, y) => { const k = X[0].length; const A = Array.from({ length: k }, () => Array(k + 1).fill(0)); X.forEach((x, n) => { for (let i = 0; i < k; i++) { A[i][k] += x[i] * y[n]; for (let j = 0; j < k; j++) A[i][j] += x[i] * x[j]; } });
    for (let i = 0; i < k; i++) { for (let j = i + 1; j < k; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c <= k; c++) A[j][c] -= f * A[i][c]; } } const w = Array(k).fill(0); for (let i = k - 1; i >= 0; i--) { let s = A[i][k]; for (let c = i + 1; c < k; c++) s -= A[i][c] * w[c]; w[i] = s / A[i][i]; } return w; };
  const Zi = pairs.map(p => feat(p).map(v => v * p.dL)); const endo = pairs.map(p => feat(p).map(v => v * p.dru));
  const hat = endo[0].map((_, k) => { const w = solve(Zi, endo.map(e => e[k])); return Zi.map(zz => zz.reduce((s, v, i) => s + v * w[i], 0)); });
  const Xh = pairs.map((_, n) => hat.map(h => h[n])); const b = solve(Xh, pairs.map(p => p.dO));
  console.log(`płynne nachylenie (atak na +1 użycia) = ${b[0].toFixed(2)} + ${b[1].toFixed(2)}·rzut + ${b[2].toFixed(2)}·asysty + ${b[3].toFixed(2)}·użycie   (w odchyleniach standardowych)`);
  const j = JSON.parse(readFileSync('primeball2/scl.json', 'utf8')); j.smooth = { b, Z }; writeFileSync('primeball2/scl.json', JSON.stringify(j)); }
