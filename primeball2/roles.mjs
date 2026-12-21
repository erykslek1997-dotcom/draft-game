// Rozkład ról w piątce z danych: najlepsze drużyny (top 3 SRS w sezonie, 1980+), 5 graczy z największą liczbą minut,
// udział każdego w "piłce" piątki (rzuty + 0.44 wolne + straty + 0.33 asysty), posortowane od największego.
import { readFileSync, writeFileSync } from 'node:fs';
const csv = f => { const L = readFileSync(f, 'utf8').replace(/\r/g, '').trim().split('\n'); const H = L[0].split(','); return L.slice(1).map(l => { const c = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; } c.push(cur); const o = {}; H.forEach((h, i) => o[h] = i >= 2 && h !== 'team' ? (+c[i] || 0) : c[i]); return o; }); };
const S = csv('src/data/raw/playerSeasonStats.csv'), PT = csv('src/data/raw/playerSeasonTeams.csv'); const st = new Map(S.map(r => [`${r.personId}|${r.seasonEnd}`, r]));
const TS = JSON.parse(readFileSync('src/data/awards/teamSeasons.json', 'utf8')); const by = {}; for (const t of TS) { const y = +t.season.slice(0, 4) + 1; if (y < 1980) continue; (by[y] ??= []).push(t); }
const best = new Set(); for (const y in by) by[y].sort((a, b) => b.srs - a.srs).slice(0, 3).forEach(t => best.add(`${t.team.replace('*', '')}|${y}`));
const roster = {}; for (const r of PT) { const k = `${r.team}|${r.seasonEnd}`; if (best.has(k)) (roster[k] ??= []).push(r); }
const shares = []; for (const k in roster) { const five = roster[k].sort((a, b) => b.minutes - a.minutes).slice(0, 5); const u = five.map(r => { const s = st.get(`${r.personId}|${r.seasonEnd}`); if (!s) return null; const m = s.numMinutes / 36; return (s.fieldGoalsAttempted + 0.44 * s.freeThrowsAttempted + s.turnovers + 0.33 * s.assists) / m; });
  if (u.some(x => x === null)) continue; const t = u.reduce((a, b) => a + b, 0); shares.push(u.map(x => x / t).sort((a, b) => b - a)); }
const avg = [0, 1, 2, 3, 4].map(i => shares.reduce((s, a) => s + a[i], 0) / shares.length); const med = [0, 1, 2, 3, 4].map(i => { const v = shares.map(a => a[i]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; });
console.log(`drużyn: ${shares.length}`); console.log('średnio:', avg.map(v => (v * 100).toFixed(1) + '%').join(' / ')); console.log('mediana:', med.map(v => (v * 100).toFixed(1) + '%').join(' / '));
writeFileSync('primeball2/roles.json', JSON.stringify({ avg, med, n: shares.length }));
// użycie (względem ligi, jak w tal.json) graczy piątek najlepszych drużyn — żeby przeliczyć udziały ról na tę samą skalę
{ const T = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const ru = new Map(T.map(e => [`${e.id}|${e.y}`, e.ru])); const byRole = [[], [], [], [], []];
  for (const k in roster) { const five = roster[k].sort((a, b) => b.minutes - a.minutes).slice(0, 5); const u = five.map(r => ru.get(`${r.personId}|${r.seasonEnd}`)); if (u.some(x => x == null)) continue; u.sort((a, b) => b - a).forEach((v, i) => byRole[i].push(v)); }
  const med = byRole.map(a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; });
  console.log('użycie (względem ligi) 1.–5. opcji w piątkach najlepszych drużyn, mediana:', med.map(v => v.toFixed(2)).join(' / '));
  const j = JSON.parse(readFileSync('primeball2/roles.json', 'utf8')); j.ru = med; writeFileSync('primeball2/roles.json', JSON.stringify(j)); }
