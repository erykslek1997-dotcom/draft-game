// Kandydaci na TAL (wartość przy dużej roli) vs kolumna „1. opcja” użytkownika.
import { readFileSync } from 'node:fs';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const rows = readFileSync('docs/primeball-pary.md', 'utf8').split('\n').map(l => l.match(/^\| (\d+) \| ([^|]+)\| ([^|]+)\| (\S+) \| (\S+) \|$/)).filter(Boolean);
const score = (name, peakFn) => { let ok = 0, n = 0; const bad = []; for (const [, i, a, b, c1] of rows) { if (c1 === '=') continue; const pa = peakFn(a), pb = peakFn(b); if (pa == null || pb == null) { bad.push(`${i}?`); continue; } n++; const m = pa > pb ? 'A' : 'B'; if (m === c1) ok++; else bad.push(`${i}. ${a.trim().split(' ').pop()}/${b.trim().split(' ').pop()}`); } console.log(`${name}: ${ok}/${n}   niezgodne: ${bad.join(', ')}`); };
const top3 = v => { v = v.sort((a, b) => b - a).slice(0, 3); return v.length ? v.reduce((s, x) => s + x, 0) / 3 : null; };
// BPM (box plus-minus, cała historia)
const B = JSON.parse(readFileSync('src/data/awards/bpm2.json', 'utf8')); const bp = {}; for (const e of B) (bp[norm(e.name)] ??= []).push(e.bpm);
score('BPM (szczyt 3 sezonów)', n => top3([...(bp[norm(n)] || [])]));
// All-NBA: punkty za wybory (1. piątka 3, 2. — 2, 3. — 1) w 3 najlepszych sezonach
const AN = JSON.parse(readFileSync('src/data/awards/allNba.json', 'utf8')); const an = {}; for (const s of AN) (s.tiers || []).forEach((t, k) => t.forEach(n => (an[norm(n)] ??= []).push(3 - k)));
score('All-NBA (3 najlepsze sezony)', n => top3([...(an[norm(n)] || [0])]));
// produkcja: punkty + 0.7·asysty na 36 min × względna skuteczność, z primeball2/tal.json (cała historia)
const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const pr = {}; for (const e of T) { if (e.min < 1500) continue; (pr[norm(e.n)] ??= []).push(e.bo + 0.6 * e.ru * 2 + e.bd); }
score('box atak + obrona + premia za użycie (szkic)', n => top3([...(pr[norm(n)] || [])]));
