// Primeball 2.0 — krzywa wartości od roli.
// Dla każdego sezonu: wartość gracza jako 1., 2., …, 5. opcja (udział w piłce piątki z danych: 27/23/20/17/13 % → względem średniej 1.35/1.15/1.0/0.85/0.65).
//   wartość(rola) = TAL sezonu + nachylenie SCL × (użycie w roli − użycie gracza w tym sezonie)
//   – TAL (tal2.json) zmierzony przy jego prawdziwym użyciu; nachylenie SCL (scl.json, zmiany roli wymuszone przez kolegów) przeliczone na skalę TAL;
//   – tylko w dół (mniejsza rola niż miał); większa rola = jego TAL (ekstrapolacja w górę dawała Porterowi więcej niż Kobe); zmiana do −0.5.
// Wynik: primeball2/roleValue.json — dla gracza szczyt (3 najlepsze sezony) w każdej roli.
// Sprawdzian: pary użytkownika — kolumna „1. opcja” vs rola 1, kolumna „3.–5. opcja” vs role 3–5.
import { readFileSync, writeFileSync } from 'node:fs';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const sd = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
const T2 = JSON.parse(readFileSync('primeball2/tal2.json', 'utf8')), T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const SM = JSON.parse(readFileSync('primeball2/scl.json', 'utf8')).smooth;
const ROLES = JSON.parse(readFileSync('primeball2/roles.json', 'utf8')).avg.map(x => x / 0.2); // 1.36, 1.15, 0.98, 0.84, 0.68
const tm = {}; for (const e of T) tm[`${e.id}|${e.y}`] = e;
// przeliczenie nachylenia SCL (liczonego na ataku z model.mjs) na skalę ataku w TAL
const pairs = T2.filter(e => e.min >= 1500 && tm[`${e.id}|${e.y}`]); const kS0 = sd(pairs.map(e => e.A)) / sd(pairs.map(e => tm[`${e.id}|${e.y}`].o)); const KS = process.argv.find(a => a.startsWith('k='))?.slice(2); const kS = KS ? +KS : JSON.parse(readFileSync('primeball2/sclScale.json', 'utf8')).kTAL; // jedna skala SCL (sclCal.mjs)
const slope = m => Math.max(0, [1, (m.tpa * (m.tpp ?? 0.3) - SM.Z.shoot.m) / SM.Z.shoot.sd, (m.ast - SM.Z.ast.m) / SM.Z.ast.sd, (m.ru - SM.Z.ru.m) / SM.Z.ru.sd].reduce((s, v, i) => s + v * SM.b[i], 0));
console.log(`skala: nachylenie SCL × ${kS.toFixed(2)} (atak w TAL ma większy rozrzut niż atak modelu); role = ${ROLES.map(r => r.toFixed(2)).join(' / ')}`);
const per = {}; for (const e of T2) { if (e.min < 1500) continue; const m = tm[`${e.id}|${e.y}`]; if (!m) continue; const s = kS * slope(m);
  const vals = ROLES.map((r, k) => k === 0 ? e.TAL : e.TAL + s * Math.max(-0.5, Math.min(0, r - m.ru))); // rola 1 = gwiazda zachowuje piłkę (decyzja użytkownika)
  (per[e.id] ??= { n: e.n, s: [] }).s.push({ y: e.y, vals, ru: m.ru, slope: s }); }
const out = {}; for (const id in per) { const p = per[id]; out[id] = { n: p.n, role: ROLES.map((_, k) => { const v = p.s.map(x => x.vals[k]).sort((a, b) => b - a).slice(0, 3); return +(v.reduce((s, x) => s + x, 0) / 3).toFixed(2); }) }; }
writeFileSync('primeball2/roleValue.json', JSON.stringify(out));
// sprawdzian na parach
const byName = {}; for (const id in out) byName[norm(out[id].n)] = out[id];
const rows = readFileSync('docs/primeball-pary.md', 'utf8').split('\n').map(l => l.match(/^\| (\d+) \| ([^|]+)\| ([^|]+)\| (\S+) \| (\S+) \|$/)).filter(Boolean);
for (const [label, k, col] of [['1. opcja (rola 1)', 0, 4], ['mała rola (rola 4)', 3, 5], ['mała rola (rola 5)', 4, 5]]) { let ok = 0, n = 0; const bad = [];
  for (const m of rows) { const c = m[col]; if (c === '=') continue; const a = byName[norm(m[2])], b = byName[norm(m[3])]; if (!a || !b) continue; n++; if ((a.role[k] > b.role[k] ? 'A' : 'B') === c) ok++; else bad.push(m[1]); }
  console.log(`pary — ${label}: ${ok}/${n} (źle: ${bad.join(',') || '—'})`); }
console.log('\nprzykłady (szczyt w roli 1. / 2. / 3. / 4. / 5. opcji):');
for (const n of ['Michael Jordan', 'Kobe Bryant', 'Terry Porter', 'Carmelo Anthony', 'Shawn Marion', 'Klay Thompson', 'Kyle Korver', 'Brook Lopez', 'Moses Malone', 'Kevin Garnett', 'David Robinson', 'Steve Nash', 'John Stockton', 'Allen Iverson', 'Draymond Green', 'Damian Lillard'])
  { const p = byName[norm(n)]; if (p) console.log(`  ${n.padEnd(16)} ${p.role.map(v => v.toFixed(1).padStart(5)).join(' ')}`); }
