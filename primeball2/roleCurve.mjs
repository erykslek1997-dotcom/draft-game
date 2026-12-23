// Jedna krzywa wartości od roli: wartość(rola) = WPŁYW w sezonie + nachylenie SCL × (użycie w nowej roli − użycie gracza).
// Role z danych (27/23/20/17/13 % piłki piątki → względem średniej 20%: 1.35 / 1.15 / 1.0 / 0.85 / 0.65).
// Sprawdzian: oceny par użytkownika (kolumna „1. opcja” i „3.–5. opcja”).
import { readFileSync } from 'node:fs';
const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const SM = JSON.parse(readFileSync('primeball2/scl.json', 'utf8')).smooth;
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// rzut: trójki tam, gdzie są; dodatkowo skuteczność wolnych (cała historia) jako wskaźnik rzutu bez linii za 3 / z półdystansu
const FTW = +(process.argv.find(a => a.startsWith('ft='))?.slice(3) ?? 0); const shootOf = e => e.tpa * (e.tpp ?? 0.3) + FTW * Math.max(0, (e.ftp ?? 0.72) - 0.72) * 10;
const slope = e => [1, (shootOf(e) - SM.Z.shoot.m) / SM.Z.shoot.sd, (e.ast - SM.Z.ast.m) / SM.Z.ast.sd, (e.ru - SM.Z.ru.m) / SM.Z.ru.sd].reduce((s, v, i) => s + v * SM.b[i], 0);
const args = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))); const BIG = +(args.duza ?? 1.35), SMALL = +(args.mala ?? 0.75), K = +(args.k ?? 1);
const at = (e, ru) => e.t + K * slope(e) * (ru - e.ru);
const peak = (n, ru) => { const v = T.filter(e => e.min >= 1500 && norm(e.n) === norm(n)).map(e => at(e, ru)).sort((a, b) => b - a).slice(0, 3); return v.length ? v.reduce((s, x) => s + x, 0) / 3 : null; };
const rows = readFileSync('docs/primeball-pary.md', 'utf8').split('\n').map(l => l.match(/^\| (\d+) \| ([^|]+)\| ([^|]+)\| (\S+) \| (\S+) \|$/)).filter(Boolean);
let ok1 = 0, ok2 = 0, n1 = 0, n2 = 0; const bad = [];
for (const [, i, a, b, c1, c2] of rows) { const m1 = peak(a, BIG) > peak(b, BIG) ? 'A' : 'B', m2 = peak(a, SMALL) > peak(b, SMALL) ? 'A' : 'B';
  if (c1 !== '=') { n1++; if (m1 === c1) ok1++; else bad.push(`${i}. ${a.trim()} vs ${b.trim()} (1. opcja: Ty ${c1}, model ${m1})`); }
  if (c2 !== '=') { n2++; if (m2 === c2) ok2++; else bad.push(`${i}. ${a.trim()} vs ${b.trim()} (mała rola: Ty ${c2}, model ${m2})`); } }
console.log(`duża rola ${BIG}, mała ${SMALL}, siła krzywej ${K}: zgodność 1. opcja ${ok1}/${n1}, mała rola ${ok2}/${n2}`); if (args.pokaz) console.log('  niezgodne:\n   ' + bad.join('\n   '));
