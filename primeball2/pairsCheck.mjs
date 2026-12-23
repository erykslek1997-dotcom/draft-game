// Ocena użytkownika par (docs/primeball-pary.md) vs obecny model WPŁYW (szczyt 3 sezonów, 1500+ min).
import { readFileSync } from 'node:fs';
const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const pk = {}; for (const e of T) { if (e.min < 1500) continue; (pk[norm(e.n)] ??= []).push(e.t); } const peak = n => { const v = (pk[norm(n)] || []).sort((a, b) => b - a).slice(0, 3); return v.length ? v.reduce((s, x) => s + x, 0) / 3 : null; };
const rows = readFileSync('docs/primeball-pary.md', 'utf8').split('\n').map(l => l.match(/^\| (\d+) \| ([^|]+)\| ([^|]+)\| (\S+) \| (\S+) \|$/)).filter(Boolean);
let ok1 = 0, ok2 = 0, n1 = 0, n2 = 0; const lines = [];
for (const [, i, a, b, c1, c2] of rows) { const pa = peak(a), pb = peak(b); const model = pa === null || pb === null ? '?' : Math.abs(pa - pb) < 0.15 ? '=' : pa > pb ? 'A' : 'B';
  if (c1 !== '=') { n1++; if (model === c1) ok1++; } if (c2 !== '=') { n2++; if (model === c2) ok2++; }
  lines.push(`${i.padStart(2)}. ${a.trim()} ${pa?.toFixed(2)} vs ${b.trim()} ${pb?.toFixed(2)} → model ${model} | Ty: 1. opcja ${c1}, mała rola ${c2}`); }
console.log(lines.join('\n')); console.log(`\nzgodność WPŁYWU z Twoją kolumną „1. opcja”: ${ok1}/${n1}; z kolumną „3.–5. opcja”: ${ok2}/${n2}`);
