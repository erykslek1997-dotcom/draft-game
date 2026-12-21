// Pozycje graczy: bbref 1974+ (ważone minutami, pozycje z ≥20% minut), wcześniej z bio (guard/forward/center + wzrost). → positions.json {name: ['PG','SG']}
import { readFileSync, writeFileSync } from 'node:fs';
const P = ['PG', 'SG', 'SF', 'PF', 'C'];
const L = readFileSync('src/data/raw/bbref/player_advanced.csv', 'utf8').trim().split('\n'); const H = L[0].split(','); const ix = k => H.indexOf(k);
const acc = {}; for (const l of L.slice(1)) { const c = l.split(','); const n = c[ix('name_display')], mp = +c[ix('mp')] || 0; if (c[ix('team_name_abbr')]?.match(/TM$/)) continue; for (const p of (c[ix('pos')] || '').split('-')) if (P.includes(p)) { acc[n] ??= {}; acc[n][p] = (acc[n][p] || 0) + mp / (c[ix('pos')].split('-').length); } }
const out = {}; for (const n in acc) { const tot = Object.values(acc[n]).reduce((a, b) => a + b, 0); const ps = P.filter(p => (acc[n][p] || 0) / tot >= 0.2); const main = P.reduce((b, p) => (acc[n][p] || 0) > (acc[n][b] || 0) ? p : b, 'PG');
  out[n] = ps.length ? ps : [main]; }
const B = readFileSync('src/data/raw/players_bio.csv', 'utf8').trim().split('\n'); const BH = B[0].split(',');
for (const l of B.slice(1)) { const c = l.split(','); const o = Object.fromEntries(BH.map((h, i) => [h, c[i]])); const n = `${o.firstName} ${o.lastName}`; if (out[n]) continue; const h = +o.heightInches || 78; const ps = [];
  if (o.guard === '1') ps.push(h < 76 ? 'PG' : 'SG'); if (o.forward === '1') ps.push(h < 80 ? 'SF' : 'PF'); if (o.center === '1') ps.push('C'); if (ps.length) out[n] = [...new Set(ps)]; }
writeFileSync('primeball2/positions.json', JSON.stringify(out));
for (const n of ['Larry Bird', 'Magic Johnson', 'Bill Russell', 'Wilt Chamberlain', 'Oscar Robertson', 'Jerry West', 'Tim Duncan', 'Kevin Garnett', 'LeBron James', 'Draymond Green', 'Michael Jordan', 'Nikola Jokić', 'Bob Cousy', 'Elgin Baylor']) console.log(n, out[n]);
