// Primeball 2.0 — TAL („overall jak w 2K”, wartość przy dużej roli), wersja do użytku.
//   TAL sezonu = ATAK + OBRONA  (pkt / 100 posiadań względem ligi)
//   ATAK   = OBPM (bpm2.json, cała historia) + (użycie − 1) + on/off ataku (poprawka z wyników drużyn, model.mjs; od 1974)
//   OBRONA = obrona z model.mjs (box + reszta z wyników drużyn + WOWYR/All-Defense), przeskalowana do rozrzutu DBPM (zamiast „×2” na oko)
// Sprawdzane osobno (dodawane tylko, jeśli nie psują reszty): samodzielne zdobywanie punktów (1997+), WOWYR jako sygnał dźwigania.
// Sprawdziany: pary użytkownika (kolumna „1. opcja”), kolejność draftu, All-NBA (AUC), Taylor w obrębie dekady.
import { readFileSync, writeFileSync } from 'node:fs';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
const rank = a => { const s = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]); const r = Array(a.length); s.forEach(([, i], j) => r[i] = j); return r; };
const sd = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
const B = JSON.parse(readFileSync('src/data/awards/bpm2.json', 'utf8')), T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8'));
const tm = {}; for (const e of T) tm[`${norm(e.n)}|${e.y}`] = e;
const SC = {}; for (const e of JSON.parse(readFileSync('src/data/awards/selfCreation.json', 'utf8'))) if (e.unassistedFg != null && e.fieldGoalsMade >= 150) SC[`${norm(e.name)}|${+e.season.slice(0, 4) + 1}`] = e.unassistedFg;
const WOW = {}; for (const [k, v] of Object.entries(JSON.parse(readFileSync('src/data/awards/wowyrPrimeByName.json', 'utf8')))) WOW[norm(k)] = v;
// sezony
const rowsS = []; for (const e of B) { const y = +e.season.slice(0, 4) + 1; const t = tm[`${norm(e.name)}|${y}`]; if (!t || e.bpm == null) continue;
  rowsS.push({ n: t.n, key: norm(t.n), id: t.id, y, min: t.min, obpm: e.bpm - e.dbpm, dbpm: e.dbpm, ru: t.ru, dO: t.o - t.bo, Dm: t.d, sc: SC[`${norm(e.name)}|${y}`] ?? null, src: t.src, est: t.est }); }
const big = rowsS.filter(r => r.min >= 1500); const kD = sd(big.map(r => r.dbpm)) / sd(big.map(r => r.Dm));
console.log(`skala obrony: obrona z modelu × ${kD.toFixed(2)} (rozrzut jak DBPM; wcześniej na oko ×2)`);
// samodzielne zdobywanie punktów: kalibracja na 1997+ — czy procent rzutów bez asysty × użycie dodaje coś ponad OBPM względem prawdziwego RAPM ataku?
const rapm = JSON.parse(readFileSync('src/data/apbrRapm.json', 'utf8')); const r3o = (n, y) => { const R = rapm[n]; if (!R) return null; let s = 0, w = 0; for (const yy of [y - 1, y, y + 1]) { const v = R[String(yy)]; if (v && v[0] > 1000) { s += v[1] * v[0]; w += v[0]; } } return w ? s / w : null; };
{ const a = [], b = [], c = []; for (const r of big) { if (r.sc == null) continue; const t = r3o(r.n, r.y); if (t === null) continue; a.push(r.obpm + (r.ru - 1) + r.dO); b.push(r.sc * (r.ru - 1)); c.push(t); }
  const res = a.map((v, i) => c[i] - v * (c.reduce((s, x) => s + x, 0) / c.length ? 1 : 1)); console.log(`samodzielne punkty: korelacja (bez asysty × użycie) z tym, czego atak nie tłumaczy w RAPM: r = ${corr(b, c.map((v, i) => v - a[i] * corr(a, c) * sd(c) / sd(a))).toFixed(3)} (n=${a.length})`); }
// warianty
const order = JSON.parse(readFileSync('scripts/experimental/idealOrder.json', 'utf8'));
const pairs = readFileSync('docs/primeball-pary.md', 'utf8').split('\n').map(l => l.match(/^\| (\d+) \| ([^|]+)\| ([^|]+)\| (\S+) \| (\S+) \|$/)).filter(Boolean);
const AN = JSON.parse(readFileSync('src/data/awards/allNba.json', 'utf8')); const an = {}; for (const s of AN) { const y = +s.season.slice(0, 4) + 1; (s.tiers || []).forEach(t => t.forEach(n => an[`${norm(n)}|${y}`] = 1)); }
const src = readFileSync('src/engine/taylorValidatedNames.ts', 'utf8'); const taylor = [...src.split('BACKPICKS_GOAT_2022: string[] = [')[1].split('];')[0].matchAll(/'([^']+)'|"([^"]+)"/g)].map(m => m[1] ?? m[2]);
function evaluate(name, f, wowW = 0) {
  const by = {}; for (const r of big) (by[r.key] ??= []).push({ r, v: f(r) });
  const peakOf = {}; for (const k in by) { const a = by[k].sort((x, y) => y.v - x.v).slice(0, 3); let p = a.reduce((s, x) => s + x.v, 0) / 3; if (wowW && WOW[k] !== undefined) p += wowW * WOW[k]; peakOf[k] = { p, best: a[0].r.y }; }
  let ok = 0, nn = 0; const bad = []; for (const [, i, a, b, c1] of pairs) { if (c1 === '=') continue; const pa = peakOf[norm(a)], pb = peakOf[norm(b)]; if (!pa || !pb) continue; nn++; if ((pa.p > pb.p ? 'A' : 'B') === c1) ok++; else bad.push(i); }
  const res = order.map((n, i) => [i, peakOf[norm(n)]?.p]).filter(x => x[1] != null); const sp = corr(rank(res.map(x => x[1])), rank(res.map(x => -x[0])));
  const pos = [], neg = []; for (const r of big) { if (r.y < 1955) continue; (an[`${r.key}|${r.y}`] ? pos : neg).push(f(r)); } neg.sort((x, y) => x - y); let c = 0; for (const p of pos) { let lo = 0, hi = neg.length; while (lo < hi) { const m = (lo + hi) >> 1; if (neg[m] < p) lo = m + 1; else hi = m; } c += lo; }
  let tk = 0, tt = 0; for (let i = 0; i < taylor.length; i++) for (let j = i + 1; j < taylor.length; j++) { const a = peakOf[norm(taylor[i])], b = peakOf[norm(taylor[j])]; if (!a || !b || Math.floor((a.best - 1) / 10) !== Math.floor((b.best - 1) / 10)) continue; tt++; if (a.p > b.p) tk++; }
  console.log(`${name.padEnd(48)} pary ${ok}/${nn} (źle: ${bad.join(',') || '—'})  kolejność ${sp.toFixed(3)}  All-NBA ${(c / pos.length / neg.length).toFixed(3)}  Taylor ${tk}/${tt}`); return peakOf; }
// skala obrony: z danych wychodzi ~2.3 (rozrzut DBPM); między 2.0 a 2.34 kolejność/All-NBA bez zmian, pary wolą 2.0 (Iverson/Payton, Melo/Marion) — przyjęte 1.5 (po korekcie Trae/Conley: pary 18/21; użytkownik: przy 1. opcji atak waży więcej)
const KD_USED = 1.5; const A = r => r.obpm + (r.ru - 1) + r.dO, D = r => KD_USED * r.Dm;
evaluate('baza (obrona ×2 na oko)', r => A(r) + 2 * r.Dm);
evaluate(`obrona × ${kD.toFixed(2)} (skala z danych)`, r => A(r) + kD * r.Dm);
const base = evaluate('TAL (obrona × 1.5)', r => A(r) + D(r));
for (const w of [0.5, 1, 2]) evaluate(`+ ${w} × samodzielne punkty (bez asysty × użycie, 1997+)`, r => A(r) + D(r) + (r.sc == null ? 0 : w * (r.sc - 0.4) * Math.max(0, r.ru - 1) * 5));
for (const w of [0.1, 0.2, 0.3]) evaluate(`+ ${w} × WOWYR (dźwiganie, szczyt kariery)`, r => A(r) + D(r), w);
// zapis wersji bazowej
const out = rowsS.map(r => ({ n: r.n, id: r.id, y: r.y, min: r.min, A: +A(r).toFixed(2), D: +D(r).toFixed(2), TAL: +(A(r) + D(r)).toFixed(2), pewnosc: r.y >= 1997 ? 'wysoka' : r.y >= 1974 ? 'średnia' : 'niska', szac: r.est?.length ? r.est : undefined }));
writeFileSync('primeball2/tal2.json', JSON.stringify(out));
const top = Object.entries(base).sort((a, b) => b[1].p - a[1].p).slice(0, 40).map(([k, v], i) => `${i + 1}. ${out.find(o => norm(o.n) === k)?.n} ${v.p.toFixed(1)}`);
console.log('\nTOP 40 szczytów TAL (bez epoki):', top.join(', '));
for (const n of ['Kevin Durant', 'Kawhi Leonard', 'Steve Nash', 'John Stockton']) { const a = out.filter(o => o.n === n && o.min >= 1500).sort((x, y) => y.TAL - x.TAL).slice(0, 3); console.log(`  ${n}: ` + a.map(o => `${o.y} A${o.A} O${o.D} =${o.TAL}`).join(' | ')); }
// obrona Duranta: model vs prawdziwy RAPM obrony
{ const r3d = (n, y) => { const R = rapm[n]; if (!R) return null; let s = 0, w = 0; for (const yy of [y - 1, y, y + 1]) { const v = R[String(yy)]; if (v && v[0] > 1000) { s += v[2] * v[0]; w += v[0]; } } return w ? s / w : null; };
  console.log('  obrona KD — model vs prawdziwy RAPM obrony (3-letni):', [2012, 2013, 2014, 2016, 2018, 2019].map(y => { const o = out.find(x => x.n === 'Kevin Durant' && x.y === y); const t = r3d('Kevin Durant', y); return `${y} ${o?.D ?? '—'} / ${t?.toFixed(2) ?? '—'}`; }).join(', ')); }
if (process.env.WAGI) { console.log('--- waga obrony w TAL (1. opcja = kto dźwiga atak) ---'); for (const w of [2.0, 1.75, 1.5, 1.25, 1.0]) evaluate(`TAL = atak + ${w} × obrona modelu`, r => A(r) + w * r.Dm); }
