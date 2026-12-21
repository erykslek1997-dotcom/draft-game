// Primeball 2.0 — próbny draft (16 drużyn × 5, wężykiem).
// Wartość drużyny = najlepsze ustawienie ról 1.–5. (120 ustawień) z krzywej wartości od roli (roleValue.json).
// AI: kandydaci = 12 najlepszych dostępnych wg wartości jako 1. opcja; wybiera tego, kto najbardziej podnosi drużynę.
// Pozycje: piątka musi dać się ustawić na PG/SG/SF/PF/C (gracz może grać na swojej i sąsiedniej pozycji).
// BRAK w tej wersji: dopasowania (cechy z malejącym zwrotem, rzut dla kolegów) i przeliczenia epoki.
import { readFileSync, writeFileSync } from 'node:fs';
import { PLAYERS, fiveValue as fiveBall } from './team.mjs';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const RV = JSON.parse(readFileSync('primeball2/roleValue.json', 'utf8'));
const dp = JSON.parse(readFileSync('src/data/draftPool.json', 'utf8')); const posC = {}; for (const p of (Array.isArray(dp) ? dp : Object.values(dp))) { const k = norm(p.playerName); (posC[k] ??= {})[p.primaryPosition] = (posC[k][p.primaryPosition] || 0) + 1; }
const SL = ['PG', 'SG', 'SF', 'PF', 'C']; const posOf = n => { const c = posC[norm(n)]; if (!c) return null; return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]; };
const pool = PLAYERS.map(p => ({ ...p, v: [p.tal], pos: posOf(p.n) })).filter(p => p.pos && p.v[0] > 0).sort((a, b) => b.v[0] - a.v[0]).slice(0, 400);
const perms = (() => { const out = []; const rec = (a, used) => { if (a.length === 5) { out.push(a.slice()); return; } for (let i = 0; i < 5; i++) if (!used[i]) { used[i] = 1; a.push(i); rec(a, used); a.pop(); used[i] = 0; } }; rec([], []); return out; })();
const BENCH = 0.25; // zmiennicy grają mniej (ok. 1/4 wagi)
// role w piątce: 1. opcja = gracz z najwyższym TAL (gwiazda zachowuje piłkę), pozostałe role rozdane tak, by suma była największa
const fiveValueRoles = five => { if (!five.length) return [0, null]; const top = five.reduce((b, p, i) => p.v[0] > five[b].v[0] ? i : b, 0); let best = -1e9, br = null;
  for (const p of perms) { const roles = p.slice(0, five.length); if (new Set(roles).size < five.length || roles[top] !== 0) continue; let s = 0; five.forEach((pl, i) => s += pl.v[roles[i]]); if (s > best) { best = s; br = roles; } } return [best, br]; };
// drużyna: na każdej pozycji do 2 graczy; wybieramy podstawową piątkę (32 możliwości) dającą najwięcej, zmiennicy z wagą BENCH w roli 5.
const fiveValue = five => { const r = fiveBall(five); return [r.v, r.use]; };
const teamBest = team => { const byPos = SL.map(ps => team.filter(p => p.pos === ps)); let best = -1e9, bf = null;
  const rec = (i, five, bench) => { if (i === 5) { const [v, r] = fiveValue(five); const tot = v + BENCH * bench.reduce((s, p) => s + p.tal, 0); if (tot > best) { best = tot; bf = { five: five.slice(), roles: r, bench: bench.slice() }; } return; }
    const g = byPos[i]; if (!g.length) return rec(i + 1, five, bench); for (let k = 0; k < g.length; k++) rec(i + 1, [...five, g[k]], [...bench, ...g.filter((_, j) => j !== k)]); };
  rec(0, [], []); return [best, bf]; };
const teamValueOld = team => { if (!team.length) return 0; let best = -1e9; for (const p of perms) { const roles = p.slice(0, team.length); if (new Set(roles).size < team.length) continue; let s = 0; team.forEach((pl, i) => s += pl.v[roles[i]]); if (s > best) best = s; } return best; };
const fitsOld = team => { const idx = team.map(p => SL.indexOf(p.pos)); const rec = (i, used) => { if (i === idx.length) return true; for (const d of [0, -1, 1]) { const s = idx[i] + d; if (s >= 0 && s < 5 && !used.has(s)) { used.add(s); if (rec(i + 1, used)) return true; used.delete(s); } } return false; }; return rec(0, new Set()); };
const fits = team => SL.every(ps => team.filter(p => p.pos === ps).length <= 2);
const teamValue = team => teamBest(team)[0];
const roleNamesOld = team => { let best = null, bv = -1e9; for (const p of perms) { const roles = p.slice(0, team.length); if (new Set(roles).size < team.length) continue; let s = 0; team.forEach((pl, i) => s += pl.v[roles[i]]); if (s > bv) { bv = s; best = roles; } } return best; };
const N = 16, teams = Array.from({ length: N }, () => []); const avail = new Set(pool); const log = []; let pickNo = 0;
for (let r = 0; r < 10; r++) { const order = r % 2 ? [...Array(N).keys()].reverse() : [...Array(N).keys()];
  for (const t of order) { const cands = [...avail].sort((a, b) => b.v[0] - a.v[0]).filter(c => fits([...teams[t], c])).slice(0, 12);
    const base = teamValue(teams[t]); let best = null, gain = -1e9; for (const c of cands) { const g = teamValue([...teams[t], c]) - base; if (g > gain) { gain = g; best = c; } }
    teams[t].push(best); avail.delete(best); best.pick = ++pickNo; log.push(`${pickNo}. D${t + 1}: ${best.n}`); } }
const lines = teams.map((tm, i) => { const [v, b] = teamBest(tm); const five = b.five.map((p, j) => [b.roles[j], p]).sort((x, y) => y[0] - x[0]);
  return `D${String(i + 1).padStart(2)} (${v.toFixed(1)})\n   piątka: ` + five.map(([k, p]) => `${p.n} (${p.pos}, #${p.pick}, użycie ${p.u.toFixed(2)}→${k.toFixed(2)})`).join(' · ') + `\n   ławka:  ` + SL.map(ps => b.bench.find(p => p.pos === ps)).filter(Boolean).map(p => `${p.n} (${p.pos}, #${p.pick})`).join(' · '); });
console.log(lines.join('\n'));
writeFileSync('primeball2/draft-proba.txt', '# Próbny draft Primeball 2.0 — 16 drużyn × 10 (po 2 na pozycję), ograniczona piłka w piątce; bez dopasowania i epoki\n\n' + lines.join('\n') + '\n\nKolejność wyborów:\n' + log.join('\n') + '\n');
