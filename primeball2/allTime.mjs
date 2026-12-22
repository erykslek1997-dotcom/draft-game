// Krok 2: skala sezonu → wspólna skala all-time.
// wartość = zAtak + W × zObrona (odchylenia od ligi w sezonie) + α × epoka(rok) [krzywa łańcucha graczy przeliczona na jednostki odchyleń].
// α — kotwica użytkownika: gwiazdy lat 60. (Wilt, Russell, Oscar, West) w wyborach 17–64 (rundy 2–4, 16 drużyn), z graczy do 1970 w top 160 < 30%.
import { readFileSync, writeFileSync } from 'node:fs';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
const rank = a => { const s = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]); const r = Array(a.length); s.forEach(([, i], j) => r[i] = j); return r; };
const arg = (k, d) => { const a = process.argv.find(x => x.startsWith(k + '=')); return a ? +a.slice(k.length + 1) : d; }; const W = arg('obrona', 0.7);
const T2 = JSON.parse(readFileSync('primeball2/tal2.json', 'utf8')), T = new Map(JSON.parse(readFileSync('primeball2/tal.json', 'utf8')).map(e => [`${e.id}|${e.y}`, e])); const SHAPE = (process.argv.find(x => x.startsWith('ksztalt=')) ?? 'ksztalt=6-7-8').slice(8); const ERA = JSON.parse(readFileSync('primeball2/eraCurve2.json', 'utf8'))[SHAPE];
const OD = arg('od', 1974); /* na teraz: tylko sezony od 1974 (pełne dane: przechwyty, bloki) */
// 2026-12-22 (zmierzone na niezależnym wpływie gracza): część ATAKU przypisana z wyników drużyny (o − bo) jest warta 0.55 swojej
// wielkości (RAPM 1997–2014, n 3119) → × `atakDruz` (0.55), wszystkie epoki. Część OBRONY z wyników drużyny (d − bd) przed 1994
// nie ma żadnej niezależnej miary (APM od 1994, RAPM od 1997) → × `obronaPre94` (0.5): brak danych = ostrożność.
const KO = arg('atakDruz', 0.55), KD94 = arg('obronaPre94', 0.5);
// 2026-12-22: od 2001 (piątki z play-by-play) własny RAPM (myRapm.mjs, ridge λ 8000) w połowie zamiast modelu — atak i obrona.
const KR = arg('rapm', 0.5); const MR = new Map(Object.entries(JSON.parse(readFileSync('primeball2/myRapm.json', 'utf8'))));
const rows = T2.filter(e => e.min >= 1500 && e.y >= OD && T.get(`${e.id}|${e.y}`)).map(e => { const t = T.get(`${e.id}|${e.y}`);
  let A = e.A - (1 - KO) * (t.o - t.bo), D = e.y < 1994 ? t.bd + KD94 * (t.d - t.bd) : t.d;
  const r = MR.get(`${e.id}|${e.y}`); if (r && r[0] >= 3000) { const mo = t.bo + KO * (t.o - t.bo); A += KR * (r[1] - mo); D += KR * (r[2] - D); }
  return { n: e.n, y: e.y, A, D, TAL: e.TAL, min: e.min }; });

// NAGRODY (tylko przed 1997, gdy brak danych z boiska): All-NBA 1./2./3. piątka = 1/0.6/0.3, MVP +0.5; β × wynik dodane do sezonu (z)
const BETA = arg('nagrody', 0.3); const AW = {}; const nm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
for (const e of JSON.parse(readFileSync('src/data/awards/allNba.json', 'utf8'))) { const y = +e.season.slice(0, 4) + 1; e.tiers.forEach((t, i) => t.forEach(n => AW[nm(n) + '|' + y] = (AW[nm(n) + '|' + y] ?? 0) + [1, 0.6, 0.3][i])); }
for (const e of JSON.parse(readFileSync('src/data/awards/mvp.json', 'utf8'))) { const y = +e.season.slice(0, 4) + 1; AW[nm(e.name) + '|' + y] = (AW[nm(e.name) + '|' + y] ?? 0) + 0.5; }
for (const r of rows) r.aw = r.y < 1997 ? BETA * (AW[nm(r.n) + '|' + r.y] ?? 0) : 0;
const by = {}; for (const r of rows) (by[r.y] ??= []).push(r);
for (const y in by) { const a = by[y]; for (const k of ['A', 'D']) { const m = a.reduce((s, r) => s + r[k], 0) / a.length, sd = Math.sqrt(a.reduce((s, r) => s + (r[k] - m) ** 2, 0) / a.length) || 1; a.forEach(r => r['z' + k] = (r[k] - m) / sd); } }
// krzywa epoki (jednostki TAL) → jednostki odchyleń: dzielimy przez rozrzut TAL w ostatniej dekadzie
const modern = rows.filter(r => r.y >= 2016).map(r => r.TAL); const mm = modern.reduce((s, v) => s + v, 0) / modern.length; const sdM = Math.sqrt(modern.reduce((s, v) => s + (v - mm) ** 2, 0) / modern.length);
const eraZ = y => (ERA[y] ?? ERA[Math.min(...Object.keys(ERA).map(Number))]) / sdM;
const KMIN = arg('kmin', 1000); // sezon ważony minutami (jak w POR); brak sezonów do 3 = średnia (0)
const peaks = alpha => { const pk = {}; for (const r of rows) (pk[r.n] ??= []).push({ v: (r.zA + W * r.zD + alpha * eraZ(r.y) + r.aw) * r.min / (r.min + KMIN), y: r.y }); return Object.entries(pk).map(([n, a]) => { a.sort((x, y) => y.v - x.v); const t = a.slice(0, 3); return { n, v: t.reduce((s, x) => s + x.v, 0) / 3, y: t[0].y }; }).sort((a, b) => b.v - a.v); };
const sixties = ['Wilt Chamberlain', 'Bill Russell', 'Oscar Robertson', 'Jerry West'];
let alpha = arg('alfa', NaN);
if (isNaN(alpha)) for (const a of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1]) { const L = peaks(a); const rk = Object.fromEntries(L.map((p, i) => [p.n, i + 1])); const r = sixties.map(n => rk[n]).sort((x, y) => x - y); const old = L.filter(p => p.y <= 1970), oldIn = L.slice(0, 160).filter(p => p.y <= 1970).length;
  console.log(`  α=${a}: ${sixties.map(n => `${n.split(' ')[1]} ${rk[n]}`).join(', ')}; graczy do 1970 w top 160: ${(oldIn / old.length * 100).toFixed(0)}%`); if (isNaN(alpha) && r[0] >= 17 && r[3] <= 64 && oldIn / old.length < 0.3) alpha = a; }
if (isNaN(alpha)) alpha = 0.3;
const L = peaks(alpha); const rk = Object.fromEntries(L.map((p, i) => [norm(p.n), i + 1]));
const order = JSON.parse(readFileSync('scripts/experimental/idealOrder.json', 'utf8')); const res = order.map((n, i) => [i, L.find(p => norm(p.n) === norm(n))?.v]).filter(x => x[1] != null);
const src = readFileSync('src/engine/taylorValidatedNames.ts', 'utf8'); const taylor = [...src.split('BACKPICKS_GOAT_2022: string[] = [')[1].split('];')[0].matchAll(/'([^']+)'|"([^"]+)"/g)].map(m => m[1] ?? m[2]);
let tk = 0, tt = 0; for (let i = 0; i < taylor.length; i++) for (let j = i + 1; j < taylor.length; j++) { const a = L.find(p => norm(p.n) === norm(taylor[i])), b = L.find(p => norm(p.n) === norm(taylor[j])); if (!a || !b || Math.floor((a.y - 1) / 10) !== Math.floor((b.y - 1) / 10)) continue; tt++; if (a.v > b.v) tk++; }
console.log(`\nALL-TIME (obrona ${W}, α ${alpha}): kolejność użytkownika ${corr(rank(res.map(x => x[1])), rank(res.map(x => -x[0]))).toFixed(3)}, Taylor w obrębie dekady ${tk}/${tt} (${(tk / tt * 100).toFixed(0)}%)`);
console.log('  ' + ['Tim Duncan', 'Kevin Garnett', 'Hakeem Olajuwon', 'Larry Bird', 'Kobe Bryant', 'Magic Johnson', 'Wilt Chamberlain', 'Bill Russell', 'Oscar Robertson', 'Jerry West', 'Russell Westbrook', 'Damian Lillard'].map(n => `${n.split(' ').pop()} ${rk[norm(n)]}`).join(', '));
console.log('  top 32: ' + L.slice(0, 32).map((p, i) => `${i + 1}. ${p.n}`).join(', '));
writeFileSync('primeball2/allTime.json', JSON.stringify(L.map(p => ({ n: p.n, v: +p.v.toFixed(3), y: p.y }))));
// 2026-12-22 (szczyt w grze = okno 3 sezonów wg 2.0): wartość każdego sezonu → src/data/pb2Seasons.json { nazwa: { rok: v } }.
{ const S = {}; for (const r of rows) (S[norm(r.n)] ??= {})[r.y] = +((r.zA + W * r.zD + alpha * eraZ(r.y) + r.aw) * r.min / (r.min + KMIN)).toFixed(3); writeFileSync('src/data/pb2Seasons.json', JSON.stringify(S)); }
