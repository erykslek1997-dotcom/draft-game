// Primeball 2.0 — SCL i POR (wersja 1).
//
// SCL↓ (skalowanie w dół): ile ataku gracz traci, gdy dostaje mniej piłki. Mierzone na tych samych graczach:
//   jak zmienia się ich atak (TAL-A) między sezonami, gdy zmienia się ich użycie piłki (względem ligi).
//   Nachylenie gracza = jego własne dane ściągane do nachylenia "typowego dla jego typu" (rzut, asysty, wzrost).
// POR (jeden gar): szczyt kariery z
//   TAL sezonu  − kara za epokę (krzywa łańcucha × suwak)  + strata z utraty piłki w drużynie all-time (SCL↓)  + kara za słabą obronę (odporność).
// Sprawdziany: kolejność użytkownika (Spearman), Taylor w obrębie epoki, przypadki testowe, gwiazdy lat 60. w rundach 2–4.
import { readFileSync, writeFileSync } from 'node:fs';
const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const ERA = JSON.parse(readFileSync('primeball2/eraCurve.json', 'utf8'));
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
const rank = a => { const s = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]); const r = Array(a.length); s.forEach(([, i], j) => r[i] = j); return r; };
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const args = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))); const ALPHA = +(args.epoka ?? NaN), CAP = +(args.cap ?? 1.15), GAMMA = +(args.obrona ?? 0.5), QUIET = args.cicho === '1';
// ---------- SCL↓ ----------
const byP = {}; for (const e of T) if (e.min >= 1000) (byP[e.id] ??= []).push(e);
// typ gracza na podstawie szczytu: rzut (3PA/36 × 3P%), asysty, wzrost — przewiduje nachylenie
const typeX = a => { const b = [...a].sort((x, y) => y.t - x.t).slice(0, 4); const m = f => b.reduce((s, e) => s + f(e), 0) / b.length; return [1, m(e => e.tpa * (e.tpp ?? 0.3)), m(e => e.ast), m(e => (e.pos ?? 79) - 79)]; };
const pl = []; for (const id in byP) { const a = byP[id]; if (a.length < 4) continue; const mu = a.reduce((s, e) => s + e.ru, 0) / a.length, mo = a.reduce((s, e) => s + e.o, 0) / a.length;
  let sxy = 0, sxx = 0; for (const e of a) { sxy += (e.ru - mu) * (e.o - mo); sxx += (e.ru - mu) ** 2; } if (sxx < 0.02) continue; pl.push({ id, n: a[0].n, b: sxy / sxx, sxx, x: typeX(a) }); }
// regresja nachyleń na typ (ważona informacją sxx)
const k = pl[0].x.length; const A = Array.from({ length: k }, () => Array(k).fill(0)), bb = Array(k).fill(0);
for (const p of pl) for (let i = 0; i < k; i++) { bb[i] += p.sxx * p.x[i] * p.b; for (let j = 0; j < k; j++) A[i][j] += p.sxx * p.x[i] * p.x[j]; }
for (let i = 0; i < k; i++) A[i][i] += 1e-6; for (let i = 0; i < k; i++) { for (let j = i + 1; j < k; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c < k; c++) A[j][c] -= f * A[i][c]; bb[j] -= f * bb[i]; } }
const wT = Array(k).fill(0); for (let i = k - 1; i >= 0; i--) { let s = bb[i]; for (let c = i + 1; c < k; c++) s -= A[i][c] * wT[c]; wT[i] = s / A[i][i]; }
const popSlope = x => x.reduce((s, v, i) => s + v * wT[i], 0);
// ściąganie: siła tau dobrana tak, by nachylenie gracza było równowagą jego danych i typu (szum nachylenia ~ 1/sxx)
const resid = pl.map(p => p.b - popSlope(p.x)); const noise = pl.reduce((s, p) => s + 1 / p.sxx, 0) / pl.length * 0.5; const varTrue = Math.max(0.01, resid.reduce((s, v) => s + v * v, 0) / resid.length - noise);
const slopeOf = {}; for (const id in byP) { const a = byP[id]; const x = typeX(a); const pr = popSlope(x); const p = pl.find(q => q.id === id);
  if (!p) { slopeOf[id] = pr; continue; } const wd = p.sxx / 0.5, wp = 1 / varTrue; slopeOf[id] = (wd * p.b + wp * pr) / (wd + wp); }
if (!QUIET) { console.log(`SCL↓: graczy z własnym nachyleniem ${pl.length}; typowe nachylenie = ${wT.map(v => v.toFixed(2)).join(' / ')} (stała / rzut / asysty / wzrost)`);
  const ex = ['Damian Lillard', 'Brook Lopez', 'Klay Thompson', 'Steve Nash', 'Carmelo Anthony', 'Gilbert Arenas', 'Kyle Korver', 'Draymond Green', 'Moses Malone', 'Allen Iverson', 'James Harden', 'Al Horford'];
  console.log('  atak przy +1.0 użycia piłki (pkt/100):', ex.map(n => { const id = T.find(e => e.n === n)?.id; return `${n} ${slopeOf[id]?.toFixed(2) ?? '—'}`; }).join(', ')); }
// SCL↓ bez skrzywienia (primeball2/scl.mjs: zmiany roli wymuszone przez kolegów)
const SM = JSON.parse(readFileSync('primeball2/scl.json', 'utf8')).smooth; const slopeSm = e => { const f = [1, (e.tpa * (e.tpp ?? 0.3) - SM.Z.shoot.m) / SM.Z.shoot.sd, (e.ast - SM.Z.ast.m) / SM.Z.ast.sd, (e.ru - SM.Z.ru.m) / SM.Z.ru.sd]; return f.reduce((s, v, i) => s + v * SM.b[i], 0); };
// ---------- POR ----------
const curve = ERA['6-7-8']; const eraOf = y => curve[y] ?? curve[Math.min(...Object.keys(curve).map(Number))];
// play-offy ("trochę"): premia/kara z różnicy BPM play-offy − sezon, ściągana do zera przy małej liczbie minut
const PO = {}; for (const e of JSON.parse(readFileSync('src/data/awards/bpm2Playoffs.json', 'utf8'))) if (e.bpmDeltaVsRs != null) PO[`${norm(e.name)}|${+e.season.slice(0, 4) + 1}`] = e.bpmDeltaVsRs * e.minutes / (e.minutes + 300);
const KPO = +(args.playoffy ?? 0.1), TEAMS = +(args.druzyny ?? 16);
// limit użycia zależny od miejsca w rankingu: pierwsze opcje (tyle, ile drużyn) zachowują piłkę, dalej płynnie do CAP
const capFor = rank => CAP + 1.0 / (1 + Math.exp((rank - TEAMS) / (TEAMS / 4)));
function por(alpha, prevRank = {}) { const res = {}; for (const id in byP) { const a = byP[id].filter(e => e.min >= 1500); if (!a.length) continue; const cap = capFor(prevRank[a[0].n] ?? 999);
    const v = a.map(e => { const loss = Math.max(0, slopeSm(e)) * (Math.min(e.ru, cap) - e.ru); const res0 = GAMMA * Math.min(0, e.d); const po = KPO * (PO[`${norm(e.n)}|${e.y}`] ?? 0); return { e, v: e.t + alpha * eraOf(e.y) + loss + res0 + po, loss, res0, po }; }).sort((x, y) => y.v - x.v);
    const top = v.slice(0, 3); res[id] = { n: a[0].n, por: top.reduce((s, x) => s + x.v, 0) / 3, best: top[0] }; }
  return res; }
const porIter = alpha => { let R = por(alpha, Object.fromEntries(Object.values(por(alpha, {})).map(x => [x.n, 1]))); for (let it = 0; it < 4; it++) { const rk = {}; Object.values(R).sort((a, b) => b.por - a.por).forEach((x, i) => rk[x.n] = i + 1); R = por(alpha, rk); } return R; };
const sixties = ['Wilt Chamberlain', 'Bill Russell', 'Oscar Robertson', 'Jerry West'];
const rankOf = R => { const L = Object.values(R).sort((a, b) => b.por - a.por); const m = {}; L.forEach((x, i) => m[x.n] = i + 1); return [m, L]; };
let alpha = ALPHA;
if (isNaN(alpha)) { // suwak epoki: najmniejsza kara, przy której mediana gwiazd lat 60. ląduje w wyborach 9–32 (rundy 2–4 przy 8 drużynach)
  for (const a of [0, 0.025, 0.05, 0.1, 0.2, 0.3]) { const [m] = rankOf(porIter(a)); const r = sixties.map(n => m[n]).sort((x, y) => x - y); const med = (r[1] + r[2]) / 2; if (!QUIET) console.log(`  suwak epoki ${a}: gwiazdy lat 60. → ${sixties.map(n => `${n.split(' ')[1]} ${m[n]}`).join(', ')} (mediana ${med})`); if (isNaN(alpha) && med >= 9 && med <= 32) alpha = a; }
  if (isNaN(alpha)) alpha = 0.5; }
const R = porIter(alpha); const [m, L] = rankOf(R);
const order = JSON.parse(readFileSync('scripts/experimental/idealOrder.json', 'utf8')); const pk = Object.fromEntries(L.map(x => [norm(x.n), x.por]));
const res = order.map((n, i) => [n, i, pk[norm(n)]]).filter(x => x[2] !== undefined); const sp = corr(rank(res.map(x => x[2])), rank(res.map(x => -x[1])));
console.log(`\nPOR (suwak epoki ${alpha}, drużyn ${TEAMS}, limit użycia poza pierwszymi opcjami ${CAP}, kara za obronę ${GAMMA}, play-offy ${KPO}): Spearman z kolejnością użytkownika ${sp.toFixed(3)} (n=${res.length}; TAL bez POR 0.808)`);
console.log('TOP 48 (3 rundy po 16):', L.slice(0, 48).map((x, i) => `${i + 1}. ${x.n} ${x.por.toFixed(1)}`).join(', '));
const Rr = rank(res.map(x => x[2])); console.log('rozjazdy (Twoje → POR):', res.map((x, i) => [x[0], x[1] + 1, Rr[i] + 1]).sort((a, b) => Math.abs(b[1] - b[2]) - Math.abs(a[1] - a[2])).slice(0, 12).map(([n, a, b]) => `${n} ${a}→${b}`).join(', '));
for (const n of ['Damian Lillard', 'Brook Lopez', 'Moses Malone', 'Steve Nash', 'Bill Russell', 'Wilt Chamberlain', 'Jerry West', 'Rudy Gobert', 'Jrue Holiday', 'OG Anunoby']) { const x = L.find(q => q.n === n); if (!x) continue; const b = x.best;
  console.log(`  ${n}: POR ${x.por.toFixed(2)} (miejsce ${m[n]}); najlepszy sezon ${b.e.y}: TAL ${b.e.t} (A ${b.e.o}, O ${b.e.d}), epoka ${(alpha * eraOf(b.e.y)).toFixed(2)}, utrata piłki ${b.loss.toFixed(2)}, kara obrona ${b.res0.toFixed(2)}`); }
// Taylor w obrębie epoki: zgodność kolejności par z tej samej dekady
{ const src = readFileSync('src/engine/taylorValidatedNames.ts', 'utf8'); const blk = src.split('BACKPICKS_GOAT_2022: string[] = [')[1].split('];')[0]; const list = [...blk.matchAll(/'([^']+)'|"([^"]+)"/g)].map(m => m[1] ?? m[2]);
  const dec = n => { const x = L.find(q => norm(q.n) === norm(n)); return x ? Math.floor((x.best.e.y - 1) / 10) : null; }; let ok = 0, tot = 0;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j]; if (dec(a) === null || dec(a) !== dec(b)) continue; tot++; if (pk[norm(a)] > pk[norm(b)]) ok++; }
  console.log(`Taylor (Backpicks top 40) w obrębie dekady: zgodność par ${ok}/${tot} = ${(ok / tot * 100).toFixed(0)}%`); }
writeFileSync('primeball2/por.json', JSON.stringify(L.map(x => ({ n: x.n, por: +x.por.toFixed(2), y: x.best.e.y }))));
