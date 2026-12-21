// Łańcuch graczy na nowym TAL (te same jednostki co TAL: pkt/100 posiadań względem ligi).
// Zmiana TAL tego samego gracza rok do roku = efekt roku kariery + efekt sezonu; siła ligi = −suma efektów sezonu.
// Kotwica (dane jej nie rozstrzygną): w których latach kariery gracz "stoi w miejscu".
import { readFileSync, writeFileSync } from 'node:fs';
const T = JSON.parse(readFileSync('primeball2/tal2.json', 'utf8'));
const first = {}; for (const e of T) first[e.id] = Math.min(first[e.id] ?? 9999, e.y);
for (const e of T) e.t = e.TAL; const by = new Map(T.filter(e => e.min >= 500).map(e => [`${e.id}|${e.y}`, e]));
const pairs = []; for (const e of by.values()) { const n = by.get(`${e.id}|${e.y + 1}`); if (!n) continue; pairs.push({ d: n.t - e.t, exp: Math.min(15, e.y - first[e.id] + 1), s: e.y + 1, w: 2 / (1 / e.min + 1 / n.min) }); }
const out = {};
for (const A of [[4, 5, 6], [6, 7, 8], [8, 9, 10]]) { const E = {}, S = {}; for (const p of pairs) { E[p.exp] = 0; S[p.s] = 0; }
  for (let it = 0; it < 300; it++) { for (const k in S) S[k] = 0; const sw = {}; for (const p of pairs) { S[p.s] += p.w * (p.d - E[p.exp]); sw[p.s] = (sw[p.s] || 0) + p.w; } for (const k in S) S[k] /= sw[k];
    for (const k in E) E[k] = 0; const ew = {}; for (const p of pairs) { E[p.exp] += p.w * (p.d - S[p.s]); ew[p.exp] = (ew[p.exp] || 0) + p.w; } for (const k in E) E[k] /= ew[k];
    const pk = A.reduce((s, k) => s + E[k], 0) / A.length; for (const k in E) E[k] -= pk; for (const k in S) S[k] += pk; }
  const ys = Object.keys(S).map(Number).sort((a, b) => a - b); let c = 0; const curve = { [ys[0] - 1]: 0 }; for (const y of ys) { c -= S[y]; curve[y] = c; } const last = curve[ys[ys.length - 1]]; for (const y in curve) curve[y] -= last;
  out[A.join('-')] = curve; console.log(`szczyt ${A.join('–')}: ` + [1955, 1965, 1975, 1985, 1995, 2005, 2015].map(y => `${y} ${curve[y]?.toFixed(2)}`).join(' · ')); }
writeFileSync('primeball2/eraCurve2.json', JSON.stringify(out));
