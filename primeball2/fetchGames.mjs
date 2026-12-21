// Pobiera z api.pbpstats.com: wyniki meczów (z posiadaniami) i minuty każdego gracza w każdym meczu.
// Zapis kompaktowy: primeball2/data/games_<sezon>.json = { games: {GameId: [home, away, homePts, awayPts, poss]}, players: {id: {n, g: [[GameId, team, sekundy]]}} }
import { writeFileSync, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
// curl zamiast fetch: wbudowany fetch w Node nie używa proxy środowiska
const curl = u => new Promise(res => execFile('curl', ['-s', '-m', '90', u], { maxBuffer: 64 << 20 }, (e, out) => res(e ? null : out)));
const seasons = process.argv.slice(2); const base = 'https://api.pbpstats.com';
const get = async (u, tries = 4) => { for (let t = 0; t < tries; t++) { try { const t = await curl(base + u); if (t) return JSON.parse(t); } catch {} await new Promise(r => setTimeout(r, 1500 * (t + 1))); } return null; };
const toSec = m => { const [a, b] = String(m).split(':'); return (+a || 0) * 60 + (+b || 0); };
for (const s of seasons) { const out = `primeball2/data/games_${s}.json`; if (existsSync(out)) { console.log(s, 'już jest'); continue; }
  const st = `Season=${s}&SeasonType=Regular%20Season`;
  const g = await get(`/get-games/nba?${st}`); const games = {}; for (const x of g.results) games[x.GameId] = [x.HomeTeamAbbreviation, x.AwayTeamAbbreviation, x.HomePoints, x.AwayPoints, (x.HomePossessions + x.AwayPossessions) / 2];
  const tot = await get(`/get-totals/nba?${st}&Type=Player`); const ids = [...new Set(tot.multi_row_table_data.filter(p => p.Minutes >= 50).map(p => p.EntityId))];
  const players = {}; let done = 0, fail = 0;
  const work = async id => { const d = await get(`/get-game-logs/nba?${st}&EntityType=Player&EntityId=${id}`); if (!d) { fail++; return; }
    players[id] = { n: d.single_row_table_data?.Name, g: (d.multi_row_table_data || []).map(r => [r.GameId, r.Team, toSec(r.Minutes)]) }; if (++done % 100 === 0) console.log(s, done, '/', ids.length); };
  const q = [...ids]; await Promise.all([0, 1, 2, 3, 4, 5].map(async () => { while (q.length) await work(q.shift()); }));
  writeFileSync(out, JSON.stringify({ games, players })); console.log(s, 'zapisano', Object.keys(games).length, 'meczów,', Object.keys(players).length, 'graczy, błędów', fail); }
