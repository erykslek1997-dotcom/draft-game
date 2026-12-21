// Primeball 2.0 — wartość piątki z ograniczoną ilością piłki (zamiast sztywnych ról 27/23/20/17/13 %).
// Każdy gracz: szczyt (3 najlepsze sezony TAL): TAL, naturalne użycie u, nachylenie SCL s (w skali TAL).
// Piątka ma pojemność piłki CAP (suma median użycia piątek najlepszych drużyn = roles.json).
// Gwiazda (najwyższy TAL) zachowuje swoje użycie; pozostali dzielą resztę proporcjonalnie do naturalnego użycia;
// strata gracza = s × (u − u_po_podziale) gdy oddaje piłkę; gdy piłki jest więcej niż potrzebują — brak zysku.
import { readFileSync } from 'node:fs';
const sd = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
const T2 = JSON.parse(readFileSync('primeball2/tal2.json', 'utf8')), T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const SM = JSON.parse(readFileSync('primeball2/scl.json', 'utf8')).smooth;
export const CAP = JSON.parse(readFileSync('primeball2/roles.json', 'utf8')).ru.reduce((s, v) => s + v, 0);
const tm = {}; for (const e of T) tm[`${e.id}|${e.y}`] = e;
const both = T2.filter(e => e.min >= 1500 && tm[`${e.id}|${e.y}`]); const kS = +(process.env.KS ?? 1); // kara drużynowa w jednostkach wpływu (rzuty przechodzą do kolegi — gra o sumie prawie zerowej), nie ×2.98
const slopeOf = m => Math.max(0, [1, (m.tpa * (m.tpp ?? 0.3) - SM.Z.shoot.m) / SM.Z.shoot.sd, (m.ast - SM.Z.ast.m) / SM.Z.ast.sd, (m.ru - SM.Z.ru.m) / SM.Z.ru.sd].reduce((s, v, i) => s + v * SM.b[i], 0));
const by = {}; for (const e of both) (by[e.id] ??= []).push({ e, m: tm[`${e.id}|${e.y}`] });
export const PLAYERS = Object.values(by).map(a => { const top = a.sort((x, y) => y.e.TAL - x.e.TAL).slice(0, 3); const avg = f => top.reduce((s, x) => s + f(x), 0) / 3;
  return { n: top[0].e.n, id: top[0].e.id, tal: avg(x => x.e.TAL), u: avg(x => x.m.ru), s: kS * avg(x => slopeOf(x.m)), y: top[0].e.y }; });
export function fiveValue(five) { if (!five.length) return { v: 0, use: [] }; const star = five.reduce((b, p, i) => p.tal > five[b].tal ? i : b, 0);
  const rest = five.filter((_, i) => i !== star); const need = rest.reduce((s, p) => s + p.u, 0); const room = Math.max(0, CAP * five.length / 5 - five[star].u); const c = need > room ? room / need : 1;
  const use = five.map((p, i) => i === star ? p.u : p.u * c); const v = five.reduce((s, p, i) => s + p.tal - p.s * Math.max(0, p.u - use[i]), 0); return { v, use }; }
// sprawdzenie na prawdziwych duetach gwiazd i parach użytkownika
if (process.argv[1].endsWith('team.mjs')) {
  const P = Object.fromEntries(PLAYERS.map(p => [p.n, p])); console.log(`pojemność piłki piątki CAP = ${CAP.toFixed(2)}`);
  const typical = ['Derek Fisher', 'Rick Fox', 'Robert Horry']; // przykładowi zadaniowcy
  for (const [a, b] of [['Kobe Bryant', "Shaquille O'Neal"], ['Dwyane Wade', 'LeBron James'], ['Kevin Durant', 'Stephen Curry'], ['Scottie Pippen', 'Michael Jordan']]) {
    const five = [P[a], P[b], ...typical.map(n => P[n]).filter(Boolean)]; const r = fiveValue(five); console.log(`  ${a} obok ${b}: TAL ${P[a].tal.toFixed(1)} → w piątce ${(P[a].tal - P[a].s * Math.max(0, P[a].u - r.use[0])).toFixed(1)} (użycie ${P[a].u.toFixed(2)} → ${r.use[0].toFixed(2)})`); }
}
