// Primeball 2.0 — model TAL (atak + obrona), jedna metoda dla całej historii.
//
// 1) Box score sezonu -> wartość "z góry" (prior) ataku i obrony, te same wagi dla wszystkich, względem ligi w sezonie.
//    Brakujące statystyki: straty przed 1978, przechwyty/bloki przed 1974 — szacowane z innych statystyk (model z lat 1978-1990).
// 2) Wyniki drużyn w sezonie (rating ataku i obrony względem ligi, 1974-2026) wyjaśnione minutami graczy:
//    wynik = Σ udział_minut × (prior + δ),  δ = osobista poprawka gracza w sezonie,
//    ściągana do zera (λ) i do poprzedniego/następnego sezonu tego samego gracza (κ) — zmienia się płynnie w czasie.
// 3) Wagi box score kalibrowane: start z wag dopasowanych do RAPM 3-letniego 1997-2012, potem doprecyzowane na wynikach drużyn.
// Sprawdziany: przewidywanie odłożonych drużyn-sezonów, prawdziwy RAPM 2013-2019, prawdziwe piątki, przypadki testowe.
import { readFileSync, writeFileSync } from 'node:fs';
const FIT_W = process.env.FIT_W === '1'; // wagi z wyników drużyn: NIE (uczą się księgowości zamiast wpływu)
const T0 = Date.now(); const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0)}s]`, ...a);
const csv = f => { const L = readFileSync(f, 'utf8').replace(/\r/g, '').trim().split('\n'); const H = L[0].split(','); return L.slice(1).map(l => { const c = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; } c.push(cur); const o = {}; H.forEach((h, i) => o[h] = i >= 2 && h !== 'team' ? (+c[i] || 0) : c[i]); return o; }); };
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
function lsq(X, y, w, lam, w0) { // ważona regresja grzbietowa ze ściąganiem do w0 (bez ściągania wyrazu wolnego, kolumna 0)
  const k = X[0].length; const A = Array.from({ length: k }, () => Array(k).fill(0)), b = Array(k).fill(0);
  for (let n = 0; n < X.length; n++) { const x = X[n], ww = w ? w[n] : 1; for (let i = 0; i < k; i++) { b[i] += ww * x[i] * y[n]; for (let j = 0; j < k; j++) A[i][j] += ww * x[i] * x[j]; } }
  for (let i = 1; i < k; i++) { A[i][i] += lam; b[i] += lam * (w0 ? w0[i] : 0); }
  for (let i = 0; i < k; i++) { let p = i; for (let j = i + 1; j < k; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]; for (let j = i + 1; j < k; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c < k; c++) A[j][c] -= f * A[i][c]; b[j] -= f * b[i]; } }
  const out = Array(k).fill(0); for (let i = k - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < k; c++) s -= A[i][c] * out[c]; out[i] = s / A[i][i]; } return out; }
const dot = (w, x) => x.reduce((s, v, i) => s + v * w[i], 0);

// ---------- dane ----------
const stats = csv('src/data/raw/playerSeasonStats.csv'), teams = csv('src/data/raw/playerSeasonTeams.csv');
const TS = JSON.parse(readFileSync('src/data/awards/teamSeasons.json', 'utf8')), rapm = JSON.parse(readFileSync('src/data/apbrRapm.json', 'utf8'));
const HGT = JSON.parse(readFileSync('src/data/awards/height.json', 'utf8'));
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const hgtN = {}; for (const k in HGT) hgtN[norm(k)] = HGT[k];
// minuty w składach (playerSeasonTeams) są niekompletne dla starych sezonów (Cousy 1962: 894 zamiast 2114) — skalujemy do prawdziwych minut gracza w sezonie
{ const statMin = new Map(stats.map(r => [`${r.personId}|${r.seasonEnd}`, r.numMinutes])); const rowSum = {}; for (const t of teams) { const k = `${t.personId}|${t.seasonEnd}`; rowSum[k] = (rowSum[k] || 0) + t.minutes; }
  let fixed = 0; for (const t of teams) { const k = `${t.personId}|${t.seasonEnd}`; const sm = statMin.get(k); if (sm && rowSum[k] > 0 && Math.abs(sm - rowSum[k]) > 50) { t.minutes = t.minutes * sm / rowSum[k]; fixed++; } } console.log(`[minuty w składach] poprawiono ${fixed} wierszy`); }
const P = stats.filter(r => r.numMinutes > 0); const key = r => `${r.personId}|${r.seasonEnd}`; const byKey = new Map(P.map(r => [key(r), r]));
// per 36
for (const r of P) { const m = r.numMinutes / 36; r.h = hgtN[norm(r.name)] ?? null; r.p36 = { pts: r.points / m, fga: r.fieldGoalsAttempted / m, fta: r.freeThrowsAttempted / m, tpa: r.threePointersAttempted / m, ast: r.assists / m, tov: r.turnovers / m, orb: r.reboundsOffensive / m, drb: r.reboundsDefensive / m, trb: r.reboundsTotal / m, stl: r.steals / m, blk: r.blocks / m, pf: r.foulsPersonal / m }; r.mpg = r.numMinutes / Math.max(1, r.games); }
// brak wzrostu: średnia pozycyjna wg zbiórek (proste uzupełnienie)
{ const has = P.filter(r => r.h); const w = lsq(has.map(r => [1, r.p36.trb, r.p36.ast]), has.map(r => r.h), null, 0.01); for (const r of P) if (!r.h) r.h = dot(w, [1, r.p36.trb, r.p36.ast]); }
// uzupełnianie brakujących statystyk modelem z lat 1978-1990 (wszystko na 36 min)
const fitFrom = P.filter(r => r.seasonEnd >= 1978 && r.seasonEnd <= 1990 && r.numMinutes >= 500);
const imp = (target, feats) => { const w = lsq(fitFrom.map(r => [1, ...feats(r)]), fitFrom.map(r => r.p36[target]), fitFrom.map(r => r.numMinutes), 1); return r => Math.max(0, dot(w, [1, ...feats(r)])); };
const impTov = imp('tov', r => [r.p36.fga, r.p36.fta, r.p36.ast, r.p36.pts]);
const impStl = imp('stl', r => [r.p36.ast, r.p36.pts, r.p36.trb, r.h - 79]);
const impBlk = imp('blk', r => [r.p36.trb, r.h - 79, r.p36.ast, (r.h - 79) * r.p36.trb]);
const impOrb = imp('orb', r => [r.p36.trb, r.h - 79]);
let nImp = 0; for (const r of P) { const y = r.seasonEnd; r.est = [];
  if (y < 1978 && r.turnovers === 0) { r.p36.tov = impTov(r); r.est.push('straty'); }
  if (y < 1974 && r.steals === 0) { r.p36.stl = impStl(r); r.est.push('przechwyty'); }
  if (y < 1974 && r.blocks === 0) { r.p36.blk = impBlk(r); r.est.push('bloki'); }
  if (y < 1974 && r.reboundsOffensive === 0 && r.reboundsDefensive === 0) { r.p36.orb = impOrb(r); r.p36.drb = Math.max(0, r.p36.trb - r.p36.orb); r.est.push('zbiórki A/O'); }
  if (r.est.length) nImp++; }
log(`sezonów graczy: ${P.length}, z szacowanymi statystykami: ${nImp}`);
// liga: skuteczność
const lg = {}; for (const r of P) { lg[r.seasonEnd] ??= { p: 0, a: 0 }; lg[r.seasonEnd].p += r.points; lg[r.seasonEnd].a += 2 * (r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted); }
// cechy
const OFF_PLUS = process.env.OFF_PLUS !== '0', ALLDEF = +(process.env.ALLDEF ?? 1), AGING = process.env.AGING !== '0'; // domyślnie włączone (2026-12-21)
const FO = ['stała', 'punkty', 'nadwyżka skuteczności', '3PA', 'asysty', 'straty', 'zb. w ataku', 'min/mecz', ...(OFF_PLUS ? ['wolne', 'użycie piłki', 'asysty×użycie'] : [])];
// użycie piłki względem ligi (rzuty + wolne + straty na 36 min / średnia ligi) — dostępne dla całej historii
const lgU = {}; for (const r of P) { const u = (r.p36.fga + 0.44 * r.p36.fta + r.p36.tov) * r.numMinutes; lgU[r.seasonEnd] ??= [0, 0]; lgU[r.seasonEnd][0] += u; lgU[r.seasonEnd][1] += r.numMinutes; }
/* DEF_REL: zb. w obronie, przechwyty, bloki jako pierwiastek z krotności średniej ligi (malejący zwrot) */
const DEF_REL = process.env.DEF_REL !== '0'; const lgD = {}; for (const r of P) { const g = lgD[r.seasonEnd] ??= [0, 0, 0, 0]; g[0] += r.p36.drb * r.numMinutes; g[1] += r.p36.stl * r.numMinutes; g[2] += r.p36.blk * r.numMinutes; g[3] += r.numMinutes; }
const rel = (v, y, k) => DEF_REL ? Math.sqrt(Math.max(0, v) / Math.max(0.01, lgD[y][k] / lgD[y][3])) : v;
const FD = ['stała', 'zb. w obronie', 'przechwyty', 'bloki', 'faule', 'wzrost', 'wzrost×bloki'];
for (const r of P) { const p = r.p36; const tsa = p.fga + 0.44 * p.fta; const ts = p.pts / Math.max(0.1, 2 * tsa); const lts = lg[r.seasonEnd].p / lg[r.seasonEnd].a;
  const ru = (p.fga + 0.44 * p.fta + p.tov) / (lgU[r.seasonEnd][0] / lgU[r.seasonEnd][1]); r.xo = [1, p.pts, (ts - lts) * tsa, p.tpa, p.ast, p.tov, p.orb, r.mpg, ...(OFF_PLUS ? [p.fta, ru, p.ast * ru] : [])]; const dR = rel(p.drb, r.seasonEnd, 0), sR = rel(p.stl, r.seasonEnd, 1), bR = rel(p.blk, r.seasonEnd, 2); r.xd = [1, dR, sR, bR, p.pf, r.h - 79, (r.h - 79) * bR]; }
// ---------- kalibracja startowa na RAPM 3-letnim (1997-2012) ----------
const r3 = (n, y, j) => { const R = rapm[n]; if (!R) return null; let s = 0, w = 0; for (const yy of [y - 1, y, y + 1]) { const v = R[String(yy)]; if (v && v[0] > 1000) { s += v[j] * v[0]; w += v[0]; } } return w ? s / w : null; };
const cal = P.filter(r => r.seasonEnd >= 1997 && r.seasonEnd <= 2012 && r.numMinutes >= 500 && r3(r.name, r.seasonEnd, 1) !== null);
const w0O = lsq(cal.map(r => r.xo), cal.map(r => r3(r.name, r.seasonEnd, 1)), cal.map(r => r.numMinutes), 50);
const w0D = lsq(cal.map(r => r.xd), cal.map(r => r3(r.name, r.seasonEnd, 2)), cal.map(r => r.numMinutes), 50);
log('wagi startowe atak:', FO.map((f, i) => `${f} ${w0O[i].toFixed(3)}`).join(' · '));
log('wagi startowe obrona:', FD.map((f, i) => `${f} ${w0D[i].toFixed(3)}`).join(' · '));
// ---------- drużyny-sezony ----------
const tsBy = {}; for (const t of TS) { const y = +t.season.slice(0, 4) + 1; (tsBy[y] ??= []).push(t); }
// wyniki drużyn sprzed 1974 (basketball-reference, już w repo): rating ataku i obrony 1951–1973 — ta sama metoda co dla reszty historii
const PRE74 = process.env.PRE74 !== '0'; if (PRE74) { const pre = JSON.parse(readFileSync('src/data/raw/bbref/team_ratings_pre1974.json', 'utf8')); let n = 0;
  for (const y in pre) { if (+y >= 1974 || tsBy[+y]) continue; for (const [team, t] of Object.entries(pre[y])) if (t.off_rtg != null && t.def_rtg != null) { (tsBy[+y] ??= []).push({ team, ortg: t.off_rtg, drtg: t.def_rtg }); n++; } }
  console.log(`[pre-1974] dołożono ${n} drużyn-sezonów (1951–1973)`); }
const tgt = {}; for (const y in tsBy) { const a = tsBy[y]; const lo = a.reduce((s, t) => s + t.ortg, 0) / a.length, ld = a.reduce((s, t) => s + t.drtg, 0) / a.length; for (const t of a) tgt[`${t.team.replace('*', '')}|${y}`] = { o: t.ortg - lo, d: ld - t.drtg }; }
const TT = {}; for (const t of teams) { const k = `${t.team}|${t.seasonEnd}`; if (!tgt[k]) continue; (TT[k] ??= []).push(t); }
// indeks parametrów: sezon gracza
const ps = new Map(); const psList = []; const idx = k => { if (!ps.has(k)) { ps.set(k, psList.length); psList.push(k); } return ps.get(k); };
const obs = []; for (const k in TT) { const tot = TT[k].reduce((s, t) => s + t.minutes, 0); if (tot < 15000) continue; const y = +k.split('|')[1]; const xs = [];
  for (const t of TT[k]) { const pk = `${t.personId}|${y}`; if (!byKey.has(pk)) continue; xs.push([idx(pk), 5 * t.minutes / tot]); } obs.push({ k, y, o: tgt[k].o, d: tgt[k].d, xs, hold: false }); }
for (const r of P) if (r.numMinutes >= 1000) idx(key(r));
// sąsiedztwo czasowe (ten sam gracz, kolejne sezony w puli parametrów; luka do 2 lat)
const byPid = {}; for (const k of psList) { const [id, y] = k.split('|'); (byPid[id] ??= []).push([+y, ps.get(k)]); }
const edges = []; for (const id in byPid) { const a = byPid[id].sort((x, y) => x[0] - y[0]); for (let i = 1; i < a.length; i++) if (a[i][0] - a[i - 1][0] <= 2) edges.push([a[i - 1][1], a[i][1]]); }
const NP = psList.length; log(`drużyn-sezonów: ${obs.length}, sezonów graczy w modelu: ${NP}, połączeń w czasie: ${edges.length}`);
// odłożone drużyny-sezony do sprawdzianu (co 5.)
obs.forEach((o, i) => o.hold = i % 5 === 2);
// ---------- dopasowanie ----------
const xOf = (i, side) => side === 'o' ? byKey.get(psList[i]).xo : byKey.get(psList[i]).xd;
const seasonMean = (w, side) => { const m = {}; for (const r of P) { if (r.numMinutes < 1) continue; const v = dot(w, side === 'o' ? r.xo : r.xd); m[r.seasonEnd] ??= [0, 0]; m[r.seasonEnd][0] += v * r.numMinutes; m[r.seasonEnd][1] += r.numMinutes; } for (const y in m) m[y] = m[y][0] / m[y][1]; return m; };
const SHIFT = { o: null, d: null };
function fit(side, lam, kap, useHold, extra = []) {
  const use = [...obs.filter(o => useHold || !o.hold), ...extra]; let w = (side === 'o' ? w0O : w0D).slice(); let d = new Float64Array(NP);
  for (let outer = 0; outer < (FIT_W ? 4 : 1); outer++) {
    const mu = seasonMean(w, side); const prior = new Float64Array(NP); for (let i = 0; i < NP; i++) prior[i] = dot(w, xOf(i, side)) - mu[+psList[i].split('|')[1]] + (SHIFT[side] ? SHIFT[side][i] : 0);
    // δ: gradient sprzężony na (Σ obs (r - Σ sh δ)^2 + λ Σ δ^2 + κ Σ (δa-δb)^2)
    const Av = v => { const out = new Float64Array(NP); for (const o of use) { const wt = o.wt ?? 1; let s = 0; for (const [i, sh] of o.xs) s += sh * v[i]; for (const [i, sh] of o.xs) out[i] += wt * sh * s; } for (let i = 0; i < NP; i++) out[i] += lam * v[i]; for (const [a, b] of edges) { const df = v[a] - v[b]; out[a] += kap * df; out[b] -= kap * df; } return out; };
    const b = new Float64Array(NP); for (const o of use) { const wt = o.wt ?? 1; let pr = 0; for (const [i, sh] of o.xs) pr += sh * prior[i]; const res = o[side] - pr; for (const [i, sh] of o.xs) b[i] += wt * sh * res; }
    d = new Float64Array(NP); let r = b.slice(), p = r.slice(), rs = r.reduce((s, v) => s + v * v, 0); for (let it = 0; it < 400; it++) { const Ap = Av(p); const a = rs / p.reduce((s, v, i) => s + v * Ap[i], 0); for (let i = 0; i < NP; i++) { d[i] += a * p[i]; r[i] -= a * Ap[i]; } const rn = r.reduce((s, v) => s + v * v, 0); if (rn < 1e-12) break; for (let i = 0; i < NP; i++) p[i] = r[i] + rn / rs * p[i]; rs = rn; }
    // wagi: regresja na poziomie drużyn (cechy uśrednione minutami, względem ligi) ściągana do wag startowych
    const X = [], Y = []; for (const o of use) { const agg = Array(w.length).fill(0); let dd = 0; for (const [i, sh] of o.xs) { const x = xOf(i, side); for (let j = 1; j < w.length; j++) agg[j] += sh * x[j]; dd += sh * d[i]; } X.push(agg); Y.push(o[side] - dd); }
    // względem ligi: odejmij średnią sezonu z cech drużyn
    const sm = {}; X.forEach((x, n) => { const y = use[n].y; sm[y] ??= { s: Array(x.length).fill(0), c: 0, ys: 0 }; x.forEach((v, j) => sm[y].s[j] += v); sm[y].c++; sm[y].ys += Y[n]; });
    const Xc = X.map((x, n) => { const s = sm[use[n].y]; const xc = x.map((v, j) => j === 0 ? 1 : v - s.s[j] / s.c); return xc; });
    if (FIT_W) w = lsq(Xc, Y, null, 200, side === 'o' ? w0O : w0D);
  }
  const mu = seasonMean(w, side); const prior = new Float64Array(NP); for (let i = 0; i < NP; i++) prior[i] = dot(w, xOf(i, side)) - mu[+psList[i].split('|')[1]] + (SHIFT[side] ? SHIFT[side][i] : 0);
  return { w, d, prior, mu };
}
const predTeam = (m, o) => o.xs.reduce((s, [i, sh]) => s + sh * (m.prior[i] + m.d[i]), 0);
const predPrior = (m, o) => o.xs.reduce((s, [i, sh]) => s + sh * m.prior[i], 0);
// wybór λ, κ na odłożonych drużynach
const firstY = {}; for (const r of P) firstY[r.personId] = Math.min(firstY[r.personId] ?? 9999, r.seasonEnd);
const expOf = i => { const [id, y] = psList[i].split('|'); return Math.min(16, +y - firstY[id] + 1); };
if (AGING) { for (const side of ['o', 'd']) { const m = fit(side, 3, 15, false); const acc = {}; for (let i = 0; i < NP; i++) { const e = expOf(i), r = byKey.get(psList[i]); if (r.seasonEnd < 1974) continue; acc[e] ??= [0, 0]; acc[e][0] += m.d[i] * r.numMinutes; acc[e][1] += r.numMinutes; }
    const curve = {}; for (const e in acc) curve[e] = acc[e][0] / acc[e][1]; SHIFT[side] = new Float64Array(NP); for (let i = 0; i < NP; i++) SHIFT[side][i] = curve[expOf(i)] ?? 0;
    log(`krzywa kariery ${side === 'o' ? 'atak' : 'obrona'} (rok kariery: poprawka):`, Object.entries(curve).map(([e, v]) => `${e}:${v >= 0 ? '+' : ''}${v.toFixed(2)}`).join(' ')); } }
const best = {};
for (const side of ['o', 'd']) { let b = null; for (const lam of [1, 3, 10]) for (const kap of [5, 15, 40]) { const m = fit(side, lam, kap, false); const H = obs.filter(o => o.hold);
    const rr = corr(H.map(o => predTeam(m, o)), H.map(o => o[side])), r0 = corr(H.map(o => predPrior(m, o)), H.map(o => o[side]));
    log(`${side === 'o' ? 'ATAK ' : 'OBRONA'} λ=${lam} κ=${kap}: odłożone drużyny r = ${rr.toFixed(3)} (sam box ${r0.toFixed(3)})`); if (!b || rr > b.rr) b = { lam, kap, rr, r0 }; }
  best[side] = b; } { const OL = +(process.env.OFF_LAM ?? 0.1); if (OL !== 1) { best.o.lam *= OL; log('ATAK: λ × ' + OL + ' (mocniej wyniki drużyny)'); } }
log('najlepsze:', JSON.stringify(best));
// końcowe dopasowanie na wszystkich drużynach
// ---------- piątki z pbp (2001–2026): kto był na boisku — nasz własny RAPM tą samą metodą; most do wcześniejszych lat przez łączenie sezonów gracza w czasie ----------
const LINE_W = +(process.env.LINE_W ?? 0); /* piątki wprost rozjeżdżają epoki — wyłączone, patrz WYNIKI.md */ const lineExtra = { o: [], d: [] };
if (LINE_W > 0) { const { readdirSync } = await import('node:fs'); const lg = {}; const raw = [];
  for (const f of readdirSync('src/data/raw/pbpLineups')) { const y = +f.slice(0, 4) + 1; for (const [ids, op, dp, pf, pa] of JSON.parse(readFileSync('src/data/raw/pbpLineups/' + f, 'utf8'))) { if (op + dp < 40) continue; raw.push({ y, ids: ids.split('-'), op, dp, pf, pa }); lg[y] ??= [0, 0, 0, 0]; lg[y][0] += pf; lg[y][1] += op; lg[y][2] += pa; lg[y][3] += dp; } }
  let used = 0; for (const l of raw) { const ks = l.ids.map(id => `${id}|${l.y}`); if (!ks.every(k => ps.has(k))) continue; used++; const xs = ks.map(k => [ps.get(k), 1]);
    lineExtra.o.push({ xs, o: 100 * l.pf / l.op - 100 * lg[l.y][0] / lg[l.y][1], wt: LINE_W * l.op }); lineExtra.d.push({ xs, d: 100 * lg[l.y][2] / lg[l.y][3] - 100 * l.pa / l.dp, wt: LINE_W * l.dp }); }
  log(`piątki pbp: ${used} z ${raw.length} (waga ${LINE_W} na posiadanie)`); }
const MO = fit('o', best.o.lam, best.o.kap, true, lineExtra.o); let MD = fit('d', best.d.lam, best.d.kap, true, lineExtra.d);
// ---------- WOWYR (z nim / bez niego, cała historia, jedna liczba na szczyt kariery) jako obserwacja obrony: obrona = cały wpływ − atak ----------
const WOW = JSON.parse(readFileSync('src/data/awards/wowyrPrimeByName.json', 'utf8')); const wowN = {}; for (const k in WOW) wowN[norm(k)] = WOW[k];
const primeOf = id => { const a = (byPid[id] || []).map(([y, i]) => ({ y, i, r: byKey.get(psList[i]) })).filter(e => e.r.numMinutes >= 1500); a.sort((x, z) => (dot(w0O, z.r.xo) + dot(w0D, z.r.xd)) - (dot(w0O, x.r.xo) + dot(w0D, x.r.xd))); return a.slice(0, 6); };
const tal = (M, i) => M.prior[i] + M.d[i];
const cand = []; for (const id in byPid) { const r0 = byKey.get(psList[byPid[id][0][1]]); const wv = wowN[norm(r0.name)]; if (wv === undefined) continue; const pr = primeOf(id); if (pr.length < 3) continue; cand.push({ id, name: r0.name, wv, pr, early: pr.every(e => e.y < 1974) }); }
// kalibracja skali WOWYR -> TAL na graczach z wynikami drużyn (1974+)
const calW = cand.filter(c => c.pr.every(e => e.y >= 1974)); const tp = calW.map(c => c.pr.reduce((s, e) => s + tal(MO, e.i) + tal(MD, e.i), 0) / c.pr.length);
const ab = lsq(calW.map(c => [1, c.wv]), tp, null, 0.001); log(`WOWYR: graczy ${cand.length} (w tym sprzed 1974: ${cand.filter(c => c.early).length}); skala: TAL ≈ ${ab[0].toFixed(2)} + ${ab[1].toFixed(3)} × WOWYR, r=${corr(calW.map(c => c.wv), tp).toFixed(3)}`);
const mkExtra = om => cand.map(c => { const n = c.pr.length; const oAvg = c.pr.reduce((s, e) => s + tal(MO, e.i), 0) / n; return { xs: c.pr.map(e => [e.i, 1 / n]), d: ab[0] + ab[1] * c.wv - oAvg, wt: om }; });
for (const om of [0, 1, 3, 10]) { const M = fit('d', best.d.lam, best.d.kap, false, [...mkExtra(om), ...lineExtra.d]); const H = obs.filter(o => o.hold);
  const a = [], b = []; for (let i = 0; i < NP; i++) { const [id, y] = psList[i].split('|'); const r = byKey.get(psList[i]); if (+y < 2013 || +y > 2019 || r.numMinutes < 1000) continue; const t = r3(r.name, +y, 2); if (t === null) continue; a.push(tal(M, i)); b.push(t); }
  log(`WOWYR waga ${om}: odłożone drużyny obrona r=${corr(H.map(o => predTeam(M, o)), H.map(o => o.d)).toFixed(3)}, vs RAPM obrona 2013-19 r=${corr(a, b).toFixed(3)}`); }
const OM = +(process.env.WOWYR_W ?? 3); MD = fit('d', best.d.lam, best.d.kap, true, [...mkExtra(OM), ...lineExtra.d]); log(`WOWYR użyty z wagą ${OM}`);
if (ALLDEF > 0) { const AD = JSON.parse(readFileSync('src/data/awards/allDefense.json', 'utf8')); const nameY = new Map(); for (let i = 0; i < NP; i++) { const r = byKey.get(psList[i]); nameY.set(`${norm(r.name)}|${r.seasonEnd}`, i); }
  const sel = []; for (const s0 of AD) { const y = +s0.season.slice(0, 4) + 1; s0.tiers.forEach((t, k) => t.forEach(n => { const i = nameY.get(`${norm(n)}|${y}`); if (i !== undefined) sel.push({ i, k, y }); })); }
  const lvl = [0, 1].map(k => { const a = sel.filter(x => x.k === k && x.y >= 1974); return a.reduce((s1, x) => s1 + tal(MD, x.i), 0) / a.length; }); log(`All-Defense: wyborów ${sel.length} (sprzed 1974: ${sel.filter(x => x.y < 1974).length}); średnia obrona 1. piątki ${lvl[0].toFixed(2)}, 2. piątki ${lvl[1].toFixed(2)}`);
  const extraAD = sel.map(x => ({ xs: [[x.i, 1]], d: lvl[x.k], wt: ALLDEF }));
  { const M = fit('d', best.d.lam, best.d.kap, false, [...mkExtra(OM), ...extraAD, ...lineExtra.d]); const H = obs.filter(o => o.hold); const a = [], b = []; for (let i = 0; i < NP; i++) { const r = byKey.get(psList[i]); if (r.seasonEnd < 2013 || r.seasonEnd > 2019 || r.numMinutes < 1000) continue; const t = r3(r.name, r.seasonEnd, 2); if (t === null) continue; a.push(tal(M, i)); b.push(t); }
    log(`All-Defense waga ${ALLDEF}: odłożone drużyny obrona r=${corr(H.map(o => predTeam(M, o)), H.map(o => o.d)).toFixed(3)}, vs RAPM obrona r=${corr(a, b).toFixed(3)}`); }
  MD = fit('d', best.d.lam, best.d.kap, true, [...mkExtra(OM), ...extraAD, ...lineExtra.d]); }
log('wagi końcowe atak:', FO.map((f, i) => `${f} ${MO.w[i].toFixed(3)}`).join(' · '));
log('wagi końcowe obrona:', FD.map((f, i) => `${f} ${MD.w[i].toFixed(3)}`).join(' · '));
// ---------- TAL dla każdego sezonu gracza (także przed 1974: sam box score, δ z sąsiednich sezonów, jeśli są) ----------
const muO = seasonMean(MO.w, 'o'), muD = seasonMean(MD.w, 'd');
const out = []; for (const r of P) { if (r.numMinutes < 200) continue; const k = key(r); const i = ps.get(k);
  const po = dot(MO.w, r.xo) - muO[r.seasonEnd], pd = dot(MD.w, r.xd) - muD[r.seasonEnd];
  const o = po + (i !== undefined ? MO.d[i] : 0), d = pd + (i !== undefined ? MD.d[i] : 0);
  out.push({ n: r.name, id: r.personId, y: r.seasonEnd, min: r.numMinutes, o: +o.toFixed(2), d: +d.toFixed(2), t: +(o + d).toFixed(2), bo: +po.toFixed(2), bd: +pd.toFixed(2), src: i !== undefined ? 'drużyny' : 'box', est: r.est, ru: +((r.p36.fga + 0.44 * r.p36.fta + r.p36.tov) / (lgU[r.seasonEnd][0] / lgU[r.seasonEnd][1])).toFixed(3), tpa: +r.p36.tpa.toFixed(2), tpp: r.threePointersAttempted >= 50 ? +(r.threePointersMade / r.threePointersAttempted).toFixed(3) : null, ast: +r.p36.ast.toFixed(2), pos: r.h }); }
writeFileSync('primeball2/tal.json', JSON.stringify(out));
log(`zapisano primeball2/tal.json: ${out.length} sezonów`);
// ---------- sprawdziany ----------
const T = new Map(out.map(e => [`${e.n}|${e.y}`, e]));
{ const a = [], b = [], c = [], d1 = [], d2 = [], ob = [], db = []; for (const e of out) { if (e.y < 2013 || e.y > 2019 || e.min < 1000) continue; const o3 = r3(e.n, e.y, 1), dd3 = r3(e.n, e.y, 2), t3 = r3(e.n, e.y, 3); if (o3 === null) continue; a.push(e.o); b.push(o3); c.push(e.d); d1.push(dd3); d2.push(e.t); db.push(t3); ob.push(e.bo); }
  log(`SPRAWDZIAN vs prawdziwy RAPM 3-letni, 2013-19 (n=${a.length}): ATAK r=${corr(a, b).toFixed(3)} (sam box ${corr(ob, b).toFixed(3)}), OBRONA r=${corr(c, d1).toFixed(3)}, RAZEM r=${corr(d2, db).toFixed(3)}`); }
{ const a = [], b = []; for (const e of out) { if (e.min < 1500) continue; const nx = T.get(`${e.n}|${e.y + 1}`); if (nx && nx.min >= 1500) { a.push(e.t); b.push(nx.t); } } log(`stabilność rok do roku: r=${corr(a, b).toFixed(3)}`); }
{ const L = JSON.parse(readFileSync('src/data/awards/lineups5.json', 'utf8')); const TL = new Map(out.map(e => [`${norm(e.n)}|${e.y}`, e])); const a = [], c = [];
  for (const l of L) { const y = +l.season.slice(0, 4) + 1; const es = l.players.map(p => TL.get(`${norm(p)}|${y}`)); if (es.some(e => !e)) continue; a.push(es.reduce((s, e) => s + e.t, 0)); c.push(l.net); }
  log(`prawdziwe piątki 2008+ (n=${a.length}): r=${corr(a, c).toFixed(3)}  (stare TAL 0.49, prosty box+wpływ 0.56)`); }
// przypadki
const show = (n, ys) => log(`${n}: ` + ys.map(y => { const e = T.get(`${n}|${y}`); return e ? `${String(y).slice(2)} A${e.o >= 0 ? '+' : ''}${e.o.toFixed(1)} O${e.d >= 0 ? '+' : ''}${e.d.toFixed(1)} =${e.t >= 0 ? '+' : ''}${e.t.toFixed(1)}` : `${y} —`; }).join(' | '));
show('Brook Lopez', [2011, 2013, 2017, 2019, 2023]); show('Moses Malone', [1979, 1982, 1983, 1985]); show('Damian Lillard', [2018, 2020, 2021, 2023]);
show('Steve Nash', [2005, 2006, 2007]); show('Draymond Green', [2016, 2017]); show('Ben Wallace', [2003, 2004]); show('Michael Jordan', [1988, 1991, 1996]);
show('LeBron James', [2009, 2013]); show('Nikola Jokić', [2022, 2024]); show('Shai Gilgeous-Alexander', [2025, 2026]); show('Bill Russell', [1962, 1965]); show('Wilt Chamberlain', [1962, 1967]); show('Kareem Abdul-Jabbar', [1972, 1977]);
const top = [...out].filter(e => e.min >= 2000).sort((a, b) => b.t - a.t); log('TOP 15 sezonów (TAL względem swojej ligi):', top.slice(0, 15).map(e => `${e.n} ${e.y} ${e.t.toFixed(1)}`).join(', '));
