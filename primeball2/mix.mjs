// Mieszanka do draftu: wartość(runda) = TAL all-time (z, z epoką) − strata SCL w roli tej rundy + w(runda) × POR (z)
// Gwiazdy nie tracą: POR tylko dodaje, a SCL odbiera tylko tyle, ile realnie traci się w mniejszej roli.
// node primeball2/mix.mjs [druzyny=16]  → mix.json
import { readFileSync, writeFileSync } from 'node:fs';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))); const TEAMS = +(arg.druzyny || 16);
const AT = new Map(JSON.parse(readFileSync('primeball2/allTime.json', 'utf8')).map(r => [r.n, r.v]));
const RV = JSON.parse(readFileSync('primeball2/roleValue.json', 'utf8')); const RVn = Object.fromEntries((Array.isArray(RV) ? RV : Object.values(RV)).map(r => [r.n, r.role]));
const PO = JSON.parse(readFileSync('primeball2/por3.json', 'utf8'));
const pool = [...AT.keys()].filter(n => RVn[n] && PO.find(p => p.n === n)).slice(0, 400);
const sdOf = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return [m, Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length)]; };
const [, sdTal] = sdOf(pool.map(n => RVn[n][0])); const [, sdAT] = sdOf(pool.map(n => AT.get(n)));
const pm = Object.fromEntries(PO.map(p => [p.n, p.por])); const [mP, sdP] = sdOf(pool.map(n => pm[n]));
const W = (arg.wagi || '0.1,0.2,0.3,0.4,0.5,0.6,0.6,0.6,0.6,0.6').split(',').map(Number); const FLOOR = +(arg.podloga ?? -1); const ROLE = [0, 1, 2, 3, 4, 4, 4, 4, 4, 4];
const SC = +(arg.scl ?? 0.25); const val = (n, rd) => AT.get(n) - SC * Math.max(0, RVn[n][0] - RVn[n][ROLE[rd]]) / sdTal * sdAT + W[rd] * Math.max(FLOOR, (pm[n] - mP) / sdP) * sdAT;
// prosty draft bez kontekstu: w każdej rundzie drużyny biorą najlepszego dostępnego wg wartości tej rundy
const taken = new Set(), order = [];
for (let rd = 0; rd < 10; rd++) for (let t = 0; t < TEAMS; t++) { let best = null, bv = -1e9; for (const n of pool) if (!taken.has(n)) { const v = val(n, rd); if (v > bv) { bv = v; best = n; } } taken.add(best); order.push({ pick: order.length + 1, rd: rd + 1, n: best, v: +bv.toFixed(2) }); }
writeFileSync('primeball2/mix.json', JSON.stringify(order));
for (let rd = 1; rd <= 10; rd++) console.log(`R${rd}: ` + order.filter(o => o.rd === rd).map(o => o.n).join(', '));
const pk = Object.fromEntries(order.map(o => [o.n, o.pick]));
console.log('\n' + ['Michael Jordan', 'Tim Duncan', 'Kevin Garnett', 'Hakeem Olajuwon', 'Kobe Bryant', 'Larry Bird', 'Wilt Chamberlain', 'Bill Russell', 'Oscar Robertson', 'Jerry West', 'Klay Thompson', 'Danny Green', 'Kyle Korver', 'Rudy Gobert', 'Draymond Green', 'Chauncey Billups', 'Russell Westbrook', 'Damian Lillard', 'Steve Nash'].map(n => `${n.split(' ').pop()} ${pk[n] ?? '-'}`).join(', '));
