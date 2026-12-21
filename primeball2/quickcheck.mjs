// Szybkie sprawdzenie: czy box score (dostępny dla całej historii) przewiduje RAPM (1997-2019)?
import { readFileSync } from 'node:fs';
const rapm = JSON.parse(readFileSync('src/data/apbrRapm.json', 'utf8'));
const lines = readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').trim().split('\n');
const H = lines[0].split(','); const ix = k => H.indexOf(k);
const rows = lines.slice(1).map(l => { const c = l.split(','); const o = {}; H.forEach((h, i) => o[h] = i < 2 ? c[i] : +c[i]); return o; });
// league TS by season
const lg = {}; for (const r of rows) { const s = r.seasonEnd; lg[s] ??= { p: 0, a: 0 }; lg[s].p += r.points; lg[s].a += 2 * (r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted); }
const feat = r => { const m = r.numMinutes / 36; const ts = r.points / Math.max(1, 2 * (r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted)); const lts = lg[r.seasonEnd].p / lg[r.seasonEnd].a;
  const fga = r.fieldGoalsAttempted / m, fta = r.freeThrowsAttempted / m;
  return [r.points / m, (ts - lts) * (fga + 0.44 * fta), r.threePointersAttempted / m, r.assists / m, r.reboundsOffensive / m, r.reboundsDefensive / m, r.steals / m, r.blocks / m, r.turnovers / m, r.foulsPersonal / m, r.numMinutes / r.games]; };
const NAMES = ['pkt', 'nadwyżka TS×próby', '3PA', 'ast', 'ORB', 'DRB', 'stl', 'blk', 'tov', 'faule', 'min/mecz'];
const data = [];
for (const r of rows) { if (r.numMinutes < 500) continue; const R = rapm[r.name]?.[String(r.seasonEnd)]; if (!R || R[0] < 2000) continue; data.push({ r, x: feat(r), y: R[3], yo: R[1], yd: R[2], w: R[0] }); }
function ridge(D, key, lam = 50) { const k = D[0].x.length + 1; const A = Array.from({ length: k }, () => Array(k).fill(0)), b = Array(k).fill(0);
  for (const d of D) { const x = [1, ...d.x]; for (let i = 0; i < k; i++) { b[i] += d.w * x[i] * d[key]; for (let j = 0; j < k; j++) A[i][j] += d.w * x[i] * x[j]; } }
  const W = D.reduce((a, d) => a + d.w, 0); for (let i = 1; i < k; i++) A[i][i] += lam * W / 1000;
  for (let i = 0; i < k; i++) { let p = i; for (let j = i + 1; j < k; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let j = i + 1; j < k; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c < k; c++) A[j][c] -= f * A[i][c]; b[j] -= f * b[i]; } }
  const w = Array(k).fill(0); for (let i = k - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < k; c++) s -= A[i][c] * w[c]; w[i] = s / A[i][i]; } return w; }
const pred = (w, x) => w[0] + x.reduce((a, v, i) => a + v * w[i + 1], 0);
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let c = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return c / Math.sqrt(va * vb); };
const train = data.filter(d => d.r.seasonEnd <= 2012), test = data.filter(d => d.r.seasonEnd > 2012);
console.log(`sezonów z RAPM: ${data.length} (trening 1997-2012: ${train.length}, test 2013-2019: ${test.length})`);
for (const key of ['y', 'yo', 'yd']) { const w = ridge(train, key); const p = test.map(d => pred(w, d.x)); console.log(`\n${{ y: 'RAPM razem', yo: 'RAPM atak', yd: 'RAPM obrona' }[key]}: r na teście = ${corr(p, test.map(d => d[key])).toFixed(3)}`);
  if (key === 'y') { console.log('wagi:', NAMES.map((n, i) => `${n} ${w[i + 1].toFixed(3)}`).join(' · '));
    const base = corr(test.map(d => d.x[0]), test.map(d => d.y)); console.log(`dla porównania same punkty/36: r = ${base.toFixed(3)}`);
    // stabilność: RAPM rok do roku vs przewidywanie rok do roku
    const byP = {}; for (const d of data) (byP[d.r.name] ??= {})[d.r.seasonEnd] = { p: pred(w, d.x), y: d.y };
    const a1 = [], a2 = [], b1 = [], b2 = []; for (const n in byP) for (const s in byP[n]) { const nx = byP[n][+s + 1]; if (nx) { a1.push(byP[n][s].y); a2.push(nx.y); b1.push(byP[n][s].p); b2.push(nx.p); } }
    console.log(`stabilność rok do roku: RAPM r = ${corr(a1, a2).toFixed(3)}, nasz wzór r = ${corr(b1, b2).toFixed(3)}`);
    globalThis.W = w; } }
// przykłady
const show = ['Brook Lopez', 'Ben Wallace', 'Draymond Green', 'Carmelo Anthony', 'Gilbert Arenas', 'Steve Nash', 'Kevin Garnett', 'Zach LaVine', 'Klay Thompson', 'Andrew Wiggins'];
console.log('\nprzykłady (sezon: nasz wzór / prawdziwy RAPM):');
for (const n of show) { const s = data.filter(d => d.r.name === n).map(d => `${String(d.r.seasonEnd).slice(2)}: ${pred(W, d.x).toFixed(1)}/${d.y.toFixed(1)}`); console.log(n.padEnd(16), s.join('  ')); }
// cel odszumiony: RAPM średnia ważona z sezonów s-1, s, s+1
for (const d of data) { const R = rapm[d.r.name]; let s = 0, w = 0; for (const y of [d.r.seasonEnd - 1, d.r.seasonEnd, d.r.seasonEnd + 1]) { const v = R[String(y)]; if (v && v[0] > 1000) { s += v[3] * v[0]; w += v[0]; } } d.y3 = s / w; }
{ const w = ridge(train, 'y3'); const p = test.map(d => pred(w, d.x)); console.log(`\nRAPM 3-letni (odszumiony): r na teście = ${corr(p, test.map(d => d.y3)).toFixed(3)}; RAPM 1 sezonu vs 3-letni: r = ${corr(test.map(d => d.y), test.map(d => d.y3)).toFixed(3)}`);
  const sw = test.filter(d => d.r.numMinutes > 1500); console.log(`tylko gracze z 1500+ minut: r = ${corr(sw.map(d => pred(w, d.x)), sw.map(d => d.y3)).toFixed(3)} (n=${sw.length})`); }
// porównanie ze starym TAL (karta okna kończącego się w danym sezonie) na tych samych sezonach testowych
{ const old = JSON.parse(readFileSync('primeball2/oldTal.json', 'utf8')); const w = ridge(train, 'y3');
  const both = test.filter(d => old[`${d.r.name}|${d.r.seasonEnd}`] !== undefined);
  console.log(`\nSTARE TAL vs NOWY WZÓR (te same ${both.length} sezonów 2013-19, cel: RAPM 3-letni):`);
  console.log(`  stare TAL: r = ${corr(both.map(d => old[`${d.r.name}|${d.r.seasonEnd}`]), both.map(d => d.y3)).toFixed(3)}`);
  console.log(`  nowy wzór: r = ${corr(both.map(d => pred(w, d.x)), both.map(d => d.y3)).toFixed(3)}`); }
// nowy wzór na oknie 2 sezonów (s-1, s) ważonym minutami - jak karty
{ const w = ridge(train, 'y3'); const old = JSON.parse(readFileSync('primeball2/oldTal.json', 'utf8'));
  const byNS = {}; for (const d of data) byNS[`${d.r.name}|${d.r.seasonEnd}`] = d;
  const allRows = {}; for (const r of rows) if (r.numMinutes >= 300) allRows[`${r.name}|${r.seasonEnd}`] = r;
  const both = test.filter(d => old[`${d.r.name}|${d.r.seasonEnd}`] !== undefined);
  const p2 = both.map(d => { const prev = allRows[`${d.r.name}|${d.r.seasonEnd - 1}`]; const a = pred(w, d.x) * d.r.numMinutes; if (!prev) return a / d.r.numMinutes; return (a + pred(w, feat(prev)) * prev.numMinutes) / (d.r.numMinutes + prev.numMinutes); });
  console.log(`  nowy wzór, okno 2 sezonów: r = ${corr(p2, both.map(d => d.y3)).toFixed(3)}`);
  // stare TAL tylko u graczy obwodowych vs wysokich (gdzie RAPM w obronie waży)
}
{ const oO = JSON.parse(readFileSync('primeball2/oldOtal.json', 'utf8')), oD = JSON.parse(readFileSync('primeball2/oldDtal.json', 'utf8'));
  for (const [key, ok, nm, old] of [['yo','o3','ATAK',oO],['yd','d3','OBRONA',oD]]) {
    for (const d of data) { const R = rapm[d.r.name]; let s = 0, w = 0; for (const y of [d.r.seasonEnd - 1, d.r.seasonEnd, d.r.seasonEnd + 1]) { const v = R[String(y)]; if (v && v[0] > 1000) { s += v[key==='yo'?1:2] * v[0]; w += v[0]; } } d[ok] = s / w; }
    const w = ridge(train, ok); const both = test.filter(d => old[`${d.r.name}|${d.r.seasonEnd}`] !== undefined);
    console.log(`${nm}: stare r = ${corr(both.map(d => old[`${d.r.name}|${d.r.seasonEnd}`]), both.map(d => d[ok])).toFixed(3)}, nowy (1 sezon) r = ${corr(both.map(d => pred(w, d.x)), both.map(d => d[ok])).toFixed(3)}`); } }
// próba: obrona + wzrost (dostępny dla całej historii)
{ const H = JSON.parse(readFileSync('src/data/awards/height.json', 'utf8')); const oD = JSON.parse(readFileSync('primeball2/oldDtal.json', 'utf8'));
  const hx = d => { const h = H[d.r.name.toLowerCase()] ?? 79; const x = d.x; return [...x, h - 79, (h - 79) * x[7], (h - 79) * x[5], (h - 79) * x[6]]; };
  const tr = train.filter(d => H[d.r.name.toLowerCase()]).map(d => ({ ...d, x: hx(d) })), te = test.filter(d => H[d.r.name.toLowerCase()]).map(d => ({ ...d, x: hx(d) }));
  const w = ridge(tr, 'd3'); const both = te.filter(d => oD[`${d.r.name}|${d.r.seasonEnd}`] !== undefined);
  console.log(`OBRONA + wzrost: nowy r = ${corr(both.map(d => pred(w, d.x)), both.map(d => d.d3)).toFixed(3)} (n=${both.length}, brak wzrostu u ${test.length - te.length})`); }
// test między epokami: wzór uczony na RAPM 1997-2012, sprawdzany na historycznym APM 1977-1996 i na DARKO 2020-2025
{ const w = ridge(train, 'y3'); const end = s => +s.slice(0, 4) + 1;
  const apm = JSON.parse(readFileSync('src/data/awards/historicalApm.json', 'utf8')), dk = JSON.parse(readFileSync('src/data/awards/darko.json', 'utf8'));
  const R = {}; for (const r of rows) if (r.numMinutes >= 1000) R[`${r.name}|${r.seasonEnd}`] = r;
  const evalOn = (src, val, lo, hi, nm) => { const a = [], b = []; for (const e of src) { const y = end(e.season); if (y < lo || y > hi) continue; const r = R[`${e.name}|${y}`]; if (!r) continue; a.push(pred(w, feat(r))); b.push(val(e)); } console.log(`${nm}: r = ${corr(a, b).toFixed(3)} (n=${a.length})`); };
  console.log('\nTEST MIĘDZY EPOKAMI (wzór z 1997-2012):');
  evalOn(apm, e => e.apm, 1977, 1996, '  historyczny APM 1977-1996');
  evalOn(dk, e => e.dpm, 2020, 2026, '  DARKO 2020-2026');
  evalOn(dk, e => e.ddpm, 2020, 2026, '  DARKO obrona 2020-2026 (wzór ogólny)'); }
// obrona vs wybory All-Defense (sygnał ludzki dla całej historii): AUC = szansa, że wybrany ma wyższą ocenę niż losowy niewybrany
{ const wD = ridge(train, 'd3'); const ad = JSON.parse(readFileSync('src/data/awards/allDefense.json', 'utf8')); const oD = JSON.parse(readFileSync('primeball2/oldDtal.json', 'utf8'));
  const sel = new Set(); for (const s of ad) { const y = +s.season.slice(0, 4) + 1; for (const t of s.tiers) for (const n of t) sel.add(`${n}|${y}`); }
  const auc = (pos, neg) => { let c = 0; for (const p of pos) for (const n of neg) c += p > n ? 1 : p === n ? 0.5 : 0; return c / (pos.length * neg.length); };
  for (const [lo, hi] of [[1975, 1996], [1997, 2025]]) { const P = [], N = [], Po = [], No = [];
    for (const r of rows) { if (r.seasonEnd < lo || r.seasonEnd > hi || r.numMinutes < 1500) continue; const k = `${r.name}|${r.seasonEnd}`; const v = pred(wD, feat(r)); const o = oD[k];
      (sel.has(k) ? P : N).push(v); if (o !== undefined) (sel.has(k) ? Po : No).push(o); }
    console.log(`All-Defense ${lo}-${hi}: nowy wzór obrony AUC = ${auc(P, N).toFixed(3)} (wybranych ${P.length}); stare DTAL AUC = ${auc(Po, No).toFixed(3)}`); } }
{ const ad = JSON.parse(readFileSync('src/data/awards/allDefense.json', 'utf8')), dp = JSON.parse(readFileSync('src/data/awards/dpoy.json', 'utf8')); const oD = JSON.parse(readFileSync('primeball2/oldDtal.json', 'utf8'));
  const aw = {}; for (const s of ad) { const y = +s.season.slice(0, 4) + 1; s.tiers.forEach((t, i) => t.forEach(n => aw[`${n}|${y}`] = (aw[`${n}|${y}`] || 0) + (i === 0 ? 2 : 1))); }
  for (const s of dp) { const k = `${s.name}|${+s.season.slice(0, 4) + 1}`; aw[k] = (aw[k] || 0) + 1; }
  const ax = d => [...d.x, aw[`${d.r.name}|${d.r.seasonEnd}`] || 0];
  const tr = train.map(d => ({ ...d, x: ax(d) })), te = test.map(d => ({ ...d, x: ax(d) }));
  const w = ridge(tr, 'd3'); const both = te.filter(d => oD[`${d.r.name}|${d.r.seasonEnd}`] !== undefined);
  console.log(`\nOBRONA box + All-Defense/DPOY: r = ${corr(both.map(d => pred(w, d.x)), both.map(d => d.d3)).toFixed(3)}  (stare DTAL 0.703, sam box 0.428)`);
  const sm = both.filter(d => d.r.numMinutes > 1500); console.log(`  tylko 1500+ minut: nowy ${corr(sm.map(d => pred(w, d.x)), sm.map(d => d.d3)).toFixed(3)}, stare ${corr(sm.map(d => oD[`${d.r.name}|${d.r.seasonEnd}`]), sm.map(d => d.d3)).toFixed(3)}`); }
// czysty test stare vs nowe: historyczny APM 1977-1996 (czy stary silnik go używa - patrz grep)
{ const w = ridge(train, 'y3'); const old = JSON.parse(readFileSync('primeball2/oldTal.json', 'utf8')); const apm = JSON.parse(readFileSync('src/data/awards/historicalApm.json', 'utf8'));
  const R = {}; for (const r of rows) if (r.numMinutes >= 1000) R[`${r.name}|${r.seasonEnd}`] = r;
  const a = [], b = [], c = []; for (const e of apm) { const y = +e.season.slice(0, 4) + 1; if (y > 1996) continue; const k = `${e.name}|${y}`; const r = R[k]; if (!r || old[k] === undefined) continue; a.push(pred(w, feat(r))); b.push(old[k]); c.push(e.apm); }
  console.log(`\nCZYSTY TEST 1977-1996 vs historyczny APM (n=${a.length}): nowy wzór r = ${corr(a, c).toFixed(3)}, stare TAL r = ${corr(b, c).toFixed(3)}`); }
// prawdziwe piątki 2008+ (stary silnik ich nie używa): suma ocen 5 graczy vs net rating piątki
{ const L = JSON.parse(readFileSync('src/data/awards/lineups5.json', 'utf8')); const old = JSON.parse(readFileSync('primeball2/oldTal.json', 'utf8'));
  const wTot = ridge(data, 'y3'); const R = {}, O = {}; for (const r of rows) if (r.numMinutes >= 300) R[`${r.name.toLowerCase()}|${r.seasonEnd}`] = r;
  for (const k in old) { const [n, y] = k.split('|'); O[`${n.toLowerCase()}|${y}`] = old[k]; }
  const a = [], b = [], c = [];
  for (const l of L) { const y = +l.season.slice(0, 4) + 1; const ks = l.players.map(p => `${p}|${y}`); if (!ks.every(k => R[k] && O[k] !== undefined)) continue;
    a.push(ks.reduce((s, k) => s + pred(wTot, feat(R[k])), 0)); b.push(ks.reduce((s, k) => s + O[k], 0)); c.push(l.net); }
  console.log(`\nPRAWDZIWE PIĄTKI 2008+ (n=${a.length}) vs net rating: nowy wzór r = ${corr(a, c).toFixed(3)}, stare TAL r = ${corr(b, c).toFixed(3)}`); }
// wariant: box jako punkt wyjścia + wpływ (RAPM do 2019, DARKO dalej) tam, gdzie jest - ważony liczbą posiadań
{ const L = JSON.parse(readFileSync('src/data/awards/lineups5.json', 'utf8')); const dk = JSON.parse(readFileSync('src/data/awards/darko.json', 'utf8'));
  const D = {}; for (const e of dk) D[`${e.name.toLowerCase()}|${+e.season.slice(0, 4) + 1}`] = e.dpm;
  const RP = {}; for (const n in rapm) for (const y in rapm[n]) RP[`${n.toLowerCase()}|${y}`] = rapm[n][y];
  const wTot = ridge(data, 'y3'); const R = {}; for (const r of rows) if (r.numMinutes >= 300) R[`${r.name.toLowerCase()}|${r.seasonEnd}`] = r;
  for (const K of [0.5, 2, 5]) { const a = [], c = [];
    for (const l of L) { const y = +l.season.slice(0, 4) + 1; const ks = l.players.map(p => `${p}|${y}`); if (!ks.every(k => R[k])) continue;
      a.push(ks.reduce((s, k) => { const pb = pred(wTot, feat(R[k])); const rp = RP[k]; if (rp) { const n = rp[0] / 2000; return s + (pb * K + rp[3] * n) / (K + n); } if (D[k] !== undefined) return s + (pb + D[k]) / 2; return s + pb; }, 0)); c.push(l.net); }
    console.log(`  box + wpływ (K=${K}): r = ${corr(a, c).toFixed(3)} (n=${a.length})`); } }
{ const L = JSON.parse(readFileSync('src/data/awards/lineups5.json', 'utf8')); const old = JSON.parse(readFileSync('primeball2/oldTal.json', 'utf8')); const dk = JSON.parse(readFileSync('src/data/awards/darko.json', 'utf8'));
  const D = {}; for (const e of dk) D[`${e.name.toLowerCase()}|${+e.season.slice(0, 4) + 1}`] = e.dpm; const RP = {}; for (const n in rapm) for (const y in rapm[n]) RP[`${n.toLowerCase()}|${y}`] = rapm[n][y];
  const O = {}; for (const k in old) { const [n, y] = k.split('|'); O[`${n.toLowerCase()}|${y}`] = old[k]; }
  const wTot = ridge(data, 'y3'); const R = {}; for (const r of rows) if (r.numMinutes >= 300) R[`${r.name.toLowerCase()}|${r.seasonEnd}`] = r;
  const a = [], b = [], c = [];
  for (const l of L) { const y = +l.season.slice(0, 4) + 1; const ks = l.players.map(p => `${p}|${y}`); if (!ks.every(k => R[k] && O[k] !== undefined)) continue;
    a.push(ks.reduce((s, k) => { const pb = pred(wTot, feat(R[k])); const rp = RP[k]; if (rp) { const n = rp[0] / 2000; return s + (pb * 0.5 + rp[3] * n) / (0.5 + n); } if (D[k] !== undefined) return s + (pb + D[k]) / 2; return s + pb; }, 0)); b.push(ks.reduce((s, k) => s + O[k], 0)); c.push(l.net); }
  console.log(`  TE SAME ${a.length} piątek: box + wpływ r = ${corr(a, c).toFixed(3)}, stare TAL r = ${corr(b, c).toFixed(3)}`); }
// tabela znanych graczy: wzór box+wpływ (wartość na 100 posiadań, sezon), stare TAL karty okna kończącego się w sezonie
{ const old = JSON.parse(readFileSync('primeball2/oldTal.json', 'utf8')); const dk = JSON.parse(readFileSync('src/data/awards/darko.json', 'utf8')); const apm = JSON.parse(readFileSync('src/data/awards/historicalApm.json', 'utf8'));
  const D = {}; for (const e of dk) D[`${e.name}|${+e.season.slice(0, 4) + 1}`] = e.dpm; const A = {}; for (const e of apm) A[`${e.name}|${+e.season.slice(0, 4) + 1}`] = e.apm;
  const wTot = ridge(data, 'y3');
  const val = r => { const k = `${r.name}|${r.seasonEnd}`; const pb = pred(wTot, feat(r)); const rp = rapm[r.name]?.[r.seasonEnd]; if (rp) { const n = rp[0] / 2000; return [(pb * 0.5 + rp[3] * n) / (0.5 + n), 'RAPM']; } if (D[k] !== undefined) return [(pb + D[k]) / 2, 'DARKO']; if (A[k] !== undefined) return [(pb + A[k]) / 2, 'APM']; return [pb, 'box']; };
  const pick = [['Brook Lopez', 2013], ['Brook Lopez', 2019], ['Brook Lopez', 2023], ['Ben Wallace', 2003], ['Draymond Green', 2016], ['Zach LaVine', 2018], ['Gilbert Arenas', 2007], ['Carmelo Anthony', 2013], ['Klay Thompson', 2016], ['Steve Nash', 2005], ['Kevin Garnett', 2004], ['Michael Jordan', 1991], ['Hakeem Olajuwon', 1994], ['Wilt Chamberlain', 1967], ['Bill Russell', 1965], ['Nikola Jokic', 2023], ['Shai Gilgeous-Alexander', 2025], ['Victor Wembanyama', 2025]];
  console.log('\nZNANI GRACZE (nowy: +/- na 100 posiadań; źródło wpływu; stare TAL):');
  for (const [n, y] of pick) { const r = rows.find(r => r.name === n && r.seasonEnd === y); if (!r) { console.log(n, y, 'brak w danych'); continue; } const [v, src] = val(r); console.log(`  ${(n + ' ' + y).padEnd(30)} nowy ${v >= 0 ? '+' : ''}${v.toFixed(1)} (${src.padEnd(5)})  stare TAL ${old[`${n}|${y}`]?.toFixed(0) ?? '—'}`); } }
// EGZAMIN POR (wstępnie): kolejność draftu użytkownika (79 graczy) vs szczyt kariery (najlepsze 2 sezony z 1500+ min)
{ const order = JSON.parse(readFileSync('scripts/experimental/idealOrder.json', 'utf8')); const old = JSON.parse(readFileSync('primeball2/oldTal.json', 'utf8'));
  const dk = JSON.parse(readFileSync('src/data/awards/darko.json', 'utf8')); const apm = JSON.parse(readFileSync('src/data/awards/historicalApm.json', 'utf8'));
  const D = {}; for (const e of dk) D[`${e.name}|${+e.season.slice(0, 4) + 1}`] = e.dpm; const A = {}; for (const e of apm) A[`${e.name}|${+e.season.slice(0, 4) + 1}`] = e.apm;
  const wTot = ridge(data, 'y3'); const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const val = (r, useImpact) => { const k = `${r.name}|${r.seasonEnd}`; const pb = pred(wTot, feat(r)); if (!useImpact) return pb; const rp = rapm[r.name]?.[r.seasonEnd]; if (rp) { const n = rp[0] / 2000; return (pb * 0.5 + rp[3] * n) / (0.5 + n); } if (D[k] !== undefined) return (pb + D[k]) / 2; if (A[k] !== undefined) return (pb + A[k]) / 2; return pb; };
  const peak = (n, f) => { const v = rows.filter(r => norm(r.name) === norm(n) && r.numMinutes >= 1500).map(f).sort((a, b) => b - a); return v.length ? (v[0] + (v[1] ?? v[0])) / 2 : null; };
  const rank = a => { const s = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]); const r = Array(a.length); s.forEach(([, i], j) => r[i] = j); return r; };
  const sp = (a, b) => corr(rank(a), rank(b));
  const oldPeak = n => { const v = Object.entries(old).filter(([k]) => norm(k.split('|')[0]) === norm(n)).map(([, t]) => t).sort((a, b) => b - a); return v.length ? v[0] : null; };
  const res = order.map((n, i) => ({ n, u: -i, b: peak(n, r => val(r, false)), w: peak(n, r => val(r, true)), o: oldPeak(n) })).filter(x => x.b !== null && x.o !== null);
  console.log(`\nEGZAMIN KOLEJNOŚCI (Spearman z Twoją kolejnością, n=${res.length}): sam box ${sp(res.map(x => x.b), res.map(x => x.u)).toFixed(3)}, box+wpływ ${sp(res.map(x => x.w), res.map(x => x.u)).toFixed(3)}, stare TAL ${sp(res.map(x => x.o), res.map(x => x.u)).toFixed(3)}`);
  const rw = rank(res.map(x => x.w)); console.log('największe rozjazdy (Twoje miejsce → nowy wzór):', res.map((x, i) => [x.n, i + 1, rw[i] + 1]).sort((a, b) => Math.abs(b[1] - b[2]) - Math.abs(a[1] - a[2])).slice(0, 10).map(([n, a, b]) => `${n} ${a}→${b}`).join(', ')); }
// obciążenie: udział w posiadaniach (rzuty + wolne + asysty) na 36 min; wartość = wpływ + k * obciążenie
{ const order = JSON.parse(readFileSync('scripts/experimental/idealOrder.json', 'utf8')); const dk = JSON.parse(readFileSync('src/data/awards/darko.json', 'utf8')); const apm = JSON.parse(readFileSync('src/data/awards/historicalApm.json', 'utf8'));
  const D = {}; for (const e of dk) D[`${e.name}|${+e.season.slice(0, 4) + 1}`] = e.dpm; const A = {}; for (const e of apm) A[`${e.name}|${+e.season.slice(0, 4) + 1}`] = e.apm;
  const wTot = ridge(data, 'y3'); const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const imp = r => { const k = `${r.name}|${r.seasonEnd}`; const pb = pred(wTot, feat(r)); const rp = rapm[r.name]?.[r.seasonEnd]; if (rp) { const n = rp[0] / 2000; return (pb * 0.5 + rp[3] * n) / (0.5 + n); } if (D[k] !== undefined) return (pb + D[k]) / 2; if (A[k] !== undefined) return (pb + A[k]) / 2; return pb; };
  const load = r => { const m = r.numMinutes / 36; return (r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted + 0.5 * r.assists + r.turnovers) / m; };
  const rank = a => { const s = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]); const r = Array(a.length); s.forEach(([, i], j) => r[i] = j); return r; };
  for (const k of [0, 0.1, 0.2, 0.3, 0.5]) { const res = order.map((n, i) => { const v = rows.filter(r => norm(r.name) === norm(n) && r.numMinutes >= 1500).map(r => imp(r) + k * (load(r) - 20)).sort((a, b) => b - a); return v.length ? { n, u: -i, w: (v[0] + (v[1] ?? v[0])) / 2 } : null; }).filter(Boolean);
    const rw = rank(res.map(x => x.w)); console.log(`k=${k}: Spearman ${corr(rank(res.map(x => x.w)), rank(res.map(x => x.u))).toFixed(3)}` + (k === 0.3 ? '  rozjazdy: ' + res.map((x, i) => [x.n, i + 1, rw[i] + 1]).sort((a, b) => Math.abs(b[1] - b[2]) - Math.abs(a[1] - a[2])).slice(0, 8).map(([n, a, b]) => `${n} ${a}→${b}`).join(', ') : '')); } }
