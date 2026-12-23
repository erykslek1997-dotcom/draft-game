// Szkic: wartość w drafcie = a(runda)·TALz + (1−a)·PORz (bez SCL i bez kontekstu składu). Obie w skali z (szczyt 3 sezonów).
import { readFileSync } from 'node:fs';
const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')).filter(r => r.min >= 1500);
const byY = {}; for (const r of T) (byY[r.y] ??= []).push(r);
for (const y in byY) { const a = byY[y]; const mu = a.reduce((s, r) => s + r.t, 0) / a.length, sd = Math.sqrt(a.reduce((s, r) => s + (r.t - mu) ** 2, 0) / a.length); for (const r of a) r.z = (r.t - mu) / sd; }
const tal = {}; const byN = {}; for (const r of T) (byN[r.n] ??= []).push(r.z); for (const n in byN) { const b = byN[n].sort((a, c) => c - a).slice(0, 3); tal[n] = b.reduce((s, v) => s + v, 0) / b.length; }
const P = JSON.parse(readFileSync('primeball2/por3.json', 'utf8')); const mu = P.reduce((s, r) => s + r.por, 0) / P.length, sd = Math.sqrt(P.reduce((s, r) => s + (r.por - mu) ** 2, 0) / P.length);
const por = Object.fromEntries(P.map(r => [r.n, (r.por - mu) / sd]));
const L = Object.keys(por).filter(n => tal[n] != null).map(n => ({ n, t: tal[n], p: por[n] }));
for (const [rd, a] of [[1, 0.9], [3, 0.7], [6, 0.5], [10, 0.3]]) { const s = L.map(x => ({ ...x, v: a * x.t + (1 - a) * x.p })).sort((x, y) => y.v - x.v);
  console.log(`\nRunda ${rd} (TAL ${a}, POR ${(1 - a).toFixed(1)}): ` + s.slice(0, 12).map((x, i) => `${i + 1}. ${x.n} (T ${x.t.toFixed(1)} P ${x.p.toFixed(1)})`).join(', '));
  const r = Object.fromEntries(s.map((x, i) => [x.n, i + 1])); console.log('   ' + ['Kyle Korver', 'Steve Kerr', 'Danny Green', 'Kevin Garnett', 'Tim Duncan', 'Chauncey Billups', 'Russell Westbrook', 'Draymond Green', 'Bruce Bowen'].map(n => `${n.split(' ').pop()} ${r[n]}`).join(', ')); }
