// Primeball 2.0 — POR (wartość w drafcie all-time, „wszyscy w jednym garze”).
// 1) Sezon gracza: TAL (tal2.json) + α × krzywa epoki (łańcuch graczy na TAL, eraCurve2.json, kształt 6–7–8) + play-offy „trochę” (0.1 × różnica BPM).
// 2) Szczyt = 3 najlepsze sezony (TAL, użycie, nachylenie SCL uśrednione z tych sezonów).
// 3) Wartość w roli, jaką realnie dostanie: gracz wstawiany do losowych piątek z najlepszych graczy all-time (model ograniczonej piłki z team.mjs:
//    gwiazda piątki zachowuje piłkę, reszta dzieli proporcjonalnie, koszt = SCL × oddana piłka, skala kTAL z sclScale.json). POR = średni wkład.
// 4) α (siła kary za epokę) — najmniejsza, przy której mediana gwiazd lat 60. (Wilt, Russell, Oscar, West) ląduje w wyborach 17–64 (rundy 2–4, 16 drużyn).
// Sprawdziany: kolejność użytkownika, Taylor w obrębie dekady, top 50 do przeglądu.
import { readFileSync, writeFileSync } from 'node:fs';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let cv = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { cv += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return cv / Math.sqrt(va * vb); };
const rank = a => { const s = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]); const r = Array(a.length); s.forEach(([, i], j) => r[i] = j); return r; };
const T2 = JSON.parse(readFileSync('primeball2/tal2.json', 'utf8')), T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const SM = JSON.parse(readFileSync('primeball2/scl.json', 'utf8')).smooth;
const { kTAL, CAP } = JSON.parse(readFileSync('primeball2/sclScale.json', 'utf8')); const ERA = JSON.parse(readFileSync('primeball2/eraCurve2.json', 'utf8'))['6-7-8'];
const arg = (k, d) => { const a = process.argv.find(x => x.startsWith(k + '=')); return a ? +a.slice(k.length + 1) : d; }; const PEAK = arg('szczyt', 3), KPO = arg('playoffy', 0.1), MIX = arg('mix', 0), WD = arg('obrona', 1.5); // waga obrony w POR (w TAL 1.5 — pytanie o 1. opcję; w drużynie obrona liczy się w każdej roli) // MIX: udział oceny z wyników drużyn (WPŁYW, przeskalowany ×3) w TAL
const eraOf = y => ERA[y] ?? ERA[Math.min(...Object.keys(ERA).map(Number))];
const PO = {}; for (const e of JSON.parse(readFileSync('src/data/awards/bpm2Playoffs.json', 'utf8'))) if (e.bpmDeltaVsRs != null) PO[`${norm(e.name)}|${+e.season.slice(0, 4) + 1}`] = e.bpmDeltaVsRs * e.minutes / (e.minutes + 300);
const tm = new Map(T.map(e => [`${e.id}|${e.y}`, e]));
const slopeOf = m => Math.max(0, [1, (m.tpa * (m.tpp ?? 0.3) - SM.Z.shoot.m) / SM.Z.shoot.sd, (m.ast - SM.Z.ast.m) / SM.Z.ast.sd, (m.ru - SM.Z.ru.m) / SM.Z.ru.sd].reduce((s, v, i) => s + v * SM.b[i], 0));
const byId = {}; for (const e of T2) { if (e.min < 1500) continue; const m = tm.get(`${e.id}|${e.y}`); if (!m) continue; (byId[e.id] ??= []).push({ e, m }); }
function players(alpha) { return Object.values(byId).map(a => { const sc = a.map(x => ({ ...x, v: x.e.A + WD / 1.5 * x.e.D + MIX * 3 * (x.m.t - x.e.TAL / 3) + alpha * eraOf(x.e.y) + KPO * (PO[`${norm(x.e.n)}|${x.e.y}`] ?? 0) })).sort((p, q) => q.v - p.v).slice(0, PEAK);
  const avg = f => sc.reduce((s, x) => s + f(x), 0) / PEAK; return { n: sc[0].e.n, y: sc[0].e.y, tal: avg(x => x.v), u: sc.reduce((s, x) => s + x.m.ru, 0) / sc.length, s: kTAL * sc.reduce((s, x) => s + slopeOf(x.m), 0) / sc.length }; }); }
function contribution(p, others) { const five = [p, ...others]; const star = five.reduce((b, q, i) => q.tal > five[b].tal ? i : b, 0); const room = Math.max(0, CAP - five[star].u); const need = five.reduce((s, q, i) => i === star ? s : s + q.u, 0); const c = need > room ? room / need : 1;
  return star === 0 ? p.tal : p.tal - p.s * Math.min(DU_MAX, p.u * (1 - c)); }
const DU_MAX = +(process.argv.find(a => a.startsWith('du='))?.slice(3) ?? 0.22); // bez ekstrapolacji poza zakres zmian roli z danych
let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function por(alpha, sims = 300) { const P = players(alpha); const pool = [...P].sort((a, b) => b.tal - a.tal).slice(0, 160); seed = 12345;
  for (const p of P) { let s = 0; for (let k = 0; k < sims; k++) { const o = []; while (o.length < 4) { const q = pool[Math.floor(rnd() * pool.length)]; if (q !== p && !o.includes(q)) o.push(q); } s += contribution(p, o); } p.por = s / sims; }
  return P.sort((a, b) => b.por - a.por); }
const sixties = ['Wilt Chamberlain', 'Bill Russell', 'Oscar Robertson', 'Jerry West'];
let ALPHA = process.argv.find(a => a.startsWith('alfa='))?.slice(5); ALPHA = ALPHA != null ? +ALPHA : null;
if (ALPHA === null) for (const a of [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5]) { const L = por(a, 120); const rk = Object.fromEntries(L.map((p, i) => [p.n, i + 1])); const r = sixties.map(n => rk[n]).sort((x, y) => x - y); const med = (r[1] + r[2]) / 2;
  console.log(`  α=${a}: ${sixties.map(n => `${n.split(' ')[1]} ${rk[n]}`).join(', ')} (mediana ${med})`); const old = L.filter(p => p.y <= 1970).length, oldIn = L.slice(0, 160).filter(p => p.y <= 1970).length; console.log(`     graczy do 1970: ${old}, w top 160: ${oldIn} (${(oldIn / old * 100).toFixed(0)}%)`); if (ALPHA === null && med >= 17 && med <= 64 && oldIn / old < 0.3) { ALPHA = a; break; } }
ALPHA ??= 0;
const L = por(ALPHA); const rk = Object.fromEntries(L.map((p, i) => [norm(p.n), i + 1]));
const order = JSON.parse(readFileSync('scripts/experimental/idealOrder.json', 'utf8')); const res = order.map((n, i) => [i, L.find(p => norm(p.n) === norm(n))?.por]).filter(x => x[1] != null);
const sp = corr(rank(res.map(x => x[1])), rank(res.map(x => -x[0])));
const src = readFileSync('src/engine/taylorValidatedNames.ts', 'utf8'); const taylor = [...src.split('BACKPICKS_GOAT_2022: string[] = [')[1].split('];')[0].matchAll(/'([^']+)'|"([^"]+)"/g)].map(m => m[1] ?? m[2]);
let tk = 0, tt = 0; for (let i = 0; i < taylor.length; i++) for (let j = i + 1; j < taylor.length; j++) { const a = L.find(p => norm(p.n) === norm(taylor[i])), b = L.find(p => norm(p.n) === norm(taylor[j])); if (!a || !b || Math.floor((a.y - 1) / 10) !== Math.floor((b.y - 1) / 10)) continue; tt++; if (a.por > b.por) tk++; }
console.log(`\nPOR (α=${ALPHA}, play-offy 0.1, kTAL ${kTAL}, CAP ${CAP.toFixed(2)}): kolejność użytkownika ${sp.toFixed(3)}, Taylor w obrębie dekady ${tk}/${tt} (${(tk / tt * 100).toFixed(0)}%), gwiazdy lat 60.: ${sixties.map(n => `${n.split(' ')[1]} ${rk[norm(n)]}`).join(', ')}`);
const top = L.slice(0, 64).map((p, i) => `${String(i + 1).padStart(2)}. ${p.n} ${p.por.toFixed(1)} (TAL ${p.tal.toFixed(1)}, ${p.y})`);
console.log(top.join('\n'));
writeFileSync('primeball2/por2.json', JSON.stringify(L.map(p => ({ n: p.n, y: p.y, por: +p.por.toFixed(2), tal: +p.tal.toFixed(2), u: +p.u.toFixed(2), s: +p.s.toFixed(2) }))));
writeFileSync('primeball2/POR-top64.md', `# POR — top 64 (4 rundy po 16)\n\nα (kara za epokę) = ${ALPHA}; kolejność użytkownika ${sp.toFixed(3)}; Taylor w obrębie dekady ${(tk / tt * 100).toFixed(0)}%.\nPrzegląd: przy każdym graczu „czy X powinien być X-tym?” — wpisz uwagę obok.\n\n` + top.map(l => '- ' + l.trim()).join('\n') + '\n');

// uwagi użytkownika do top 64 (2026-12-21): kierunek zmiany miejsca
{ const U = [['Russell Westbrook', -1], ['Wilt Chamberlain', -1], ['Kevin Garnett', 1], ['Larry Bird', 1], ['Damian Lillard', -1], ['Tim Duncan', 1], ['Kobe Bryant', 1], ['Hakeem Olajuwon', 1], ['Tom Boerwinkle', -1], ['Larry Costello', -1]];
  if (process.argv.includes('baza')) { writeFileSync('primeball2/por2-baza.json', JSON.stringify(Object.fromEntries(L.map((p, i) => [p.n, i + 1])))); }
  else { const base = JSON.parse(readFileSync('primeball2/por2-baza.json', 'utf8')); const now = Object.fromEntries(L.map((p, i) => [p.n, i + 1])); let ok = 0;
    console.log('uwagi: ' + U.map(([n, d]) => { const good = d * (base[n] - now[n]) > 0; if (good) ok++; return `${n.split(' ').pop()} ${base[n]}→${now[n]}${good ? '✓' : '✗'}`; }).join(', ') + ` → ${ok}/${U.length}`); } }
