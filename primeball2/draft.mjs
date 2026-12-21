// Primeball 2.0 — próbny draft (16 drużyn × 5, wężykiem).
// Wartość drużyny = najlepsze ustawienie ról 1.–5. (120 ustawień) z krzywej wartości od roli (roleValue.json).
// AI: kandydaci = 12 najlepszych dostępnych wg wartości jako 1. opcja; wybiera tego, kto najbardziej podnosi drużynę.
// Pozycje: piątka musi dać się ustawić na PG/SG/SF/PF/C (gracz może grać na swojej i sąsiedniej pozycji).
// BRAK w tej wersji: dopasowania (cechy z malejącym zwrotem, rzut dla kolegów) i przeliczenia epoki.
import { readFileSync, writeFileSync } from 'node:fs';
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const RV = JSON.parse(readFileSync('primeball2/roleValue.json', 'utf8'));
const dp = JSON.parse(readFileSync('src/data/draftPool.json', 'utf8')); const posC = {}; for (const p of (Array.isArray(dp) ? dp : Object.values(dp))) { const k = norm(p.playerName); (posC[k] ??= {})[p.primaryPosition] = (posC[k][p.primaryPosition] || 0) + 1; }
const SL = ['PG', 'SG', 'SF', 'PF', 'C']; const posOf = n => { const c = posC[norm(n)]; if (!c) return null; return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]; };
const pool = Object.values(RV).map(p => ({ n: p.n, v: p.role, pos: posOf(p.n) })).filter(p => p.pos && p.v[0] > 0).sort((a, b) => b.v[0] - a.v[0]).slice(0, 220);
const perms = (() => { const out = []; const rec = (a, used) => { if (a.length === 5) { out.push(a.slice()); return; } for (let i = 0; i < 5; i++) if (!used[i]) { used[i] = 1; a.push(i); rec(a, used); a.pop(); used[i] = 0; } }; rec([], []); return out; })();
const teamValue = team => { if (!team.length) return 0; let best = -1e9; for (const p of perms) { const roles = p.slice(0, team.length); if (new Set(roles).size < team.length) continue; let s = 0; team.forEach((pl, i) => s += pl.v[roles[i]]); if (s > best) best = s; } return best; };
const fits = team => { const idx = team.map(p => SL.indexOf(p.pos)); const rec = (i, used) => { if (i === idx.length) return true; for (const d of [0, -1, 1]) { const s = idx[i] + d; if (s >= 0 && s < 5 && !used.has(s)) { used.add(s); if (rec(i + 1, used)) return true; used.delete(s); } } return false; }; return rec(0, new Set()); };
const roleNames = team => { let best = null, bv = -1e9; for (const p of perms) { const roles = p.slice(0, team.length); if (new Set(roles).size < team.length) continue; let s = 0; team.forEach((pl, i) => s += pl.v[roles[i]]); if (s > bv) { bv = s; best = roles; } } return best; };
const N = 16, teams = Array.from({ length: N }, () => []); const avail = new Set(pool); const log = []; let pickNo = 0;
for (let r = 0; r < 5; r++) { const order = r % 2 ? [...Array(N).keys()].reverse() : [...Array(N).keys()];
  for (const t of order) { const cands = [...avail].sort((a, b) => b.v[0] - a.v[0]).filter(c => fits([...teams[t], c])).slice(0, 12);
    const base = teamValue(teams[t]); let best = null, gain = -1e9; for (const c of cands) { const g = teamValue([...teams[t], c]) - base; if (g > gain) { gain = g; best = c; } }
    teams[t].push(best); avail.delete(best); best.pick = ++pickNo; log.push(`${pickNo}. D${t + 1}: ${best.n}`); } }
const lines = teams.map((tm, i) => { const roles = roleNames(tm); const ordered = tm.map((p, j) => [roles[j], p]).sort((a, b) => a[0] - b[0]); return `D${String(i + 1).padStart(2)} (${teamValue(tm).toFixed(1)}): ` + tm.map((p, j) => `${p.n} (${p.pos}, wybór ${p.pick}, rola ${roles[j] + 1})`).join(' · '); });
console.log(lines.join('\n'));
writeFileSync('primeball2/draft-proba.txt', '# Próbny draft Primeball 2.0 (bez dopasowania i epoki)\n\n' + lines.join('\n') + '\n\nKolejność wyborów:\n' + log.join('\n') + '\n');
