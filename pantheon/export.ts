// Pantheon data: player seasons (single-season ratings) and the real champions' title seasons.
// A season's O / D / TAL = its centred 3-year window's engine rating, moved by how the season's per-36 production differs
// from the window's (slopes fitted across all windows); shooting from the season's own 3-point volume and accuracy.
import { draftPool } from '../src/data/draftPool';
import { effectiveTalent } from '../src/engine/grades';
import { computeOffensiveTalent } from '../src/engine/talent';
import { computeDefensiveTalent } from '../src/engine/defensiveTalent';
import { computeSpacing } from '../src/engine/spacing';
import { usageForSpan } from '../src/engine/usageLookup';
import { spanEndYears } from '../src/engine/era';
import { positionCompetenceScore } from '../src/engine/positionCompetence';
import { normalizePlayerName } from '../src/data/schema';
import comp from '../src/data/positionCompetence.json';
import { readFileSync, writeFileSync } from 'node:fs';
const SL = ['PG', 'SG', 'SF', 'PF', 'C'];
// season rows
const lines = readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').trim().split('\n');
const H = lines[0].split(','); const ix = (k: string) => H.indexOf(k);
type S = { g: number; min: number; pts: number; ast: number; blk: number; stl: number; fga: number; fgm: number; tpa: number; tpm: number; fta: number; ftm: number; drb: number; orb: number; tov: number };
const seasons = new Map<string, S>();
for (const l of lines.slice(1)) { const c = l.split(','); const k = `${normalizePlayerName(c[ix('name')])}|${c[ix('seasonEnd')]}`; const n = (x: string) => +c[ix(x)] || 0;
  const s: S = { g: n('games'), min: n('numMinutes'), pts: n('points'), ast: n('assists'), blk: n('blocks'), stl: n('steals'), fga: n('fieldGoalsAttempted'), fgm: n('fieldGoalsMade'), tpa: n('threePointersAttempted'), tpm: n('threePointersMade'), fta: n('freeThrowsAttempted'), ftm: n('freeThrowsMade'), drb: n('reboundsDefensive'), orb: n('reboundsOffensive'), tov: n('turnovers') };
  const prev = seasons.get(k); if (prev) for (const kk of Object.keys(s) as (keyof S)[]) prev[kk] += s[kk]; else seasons.set(k, s); }
const off36 = (s: S) => s.min > 0 ? 36 * (s.pts + 0.7 * s.ast + 0.7 * s.orb - 0.7 * (s.fga - s.fgm) - 0.4 * (s.fta - s.ftm) - s.tov) / s.min : NaN;
const def36 = (s: S) => s.min > 0 ? 36 * (s.stl + 0.7 * s.blk + 0.3 * s.drb) / s.min : NaN;
const years = (w: string) => spanEndYears(w);
const winStat = (name: string, w: string, f: (s: S) => number) => { const xs = years(w).map((y) => seasons.get(`${normalizePlayerName(name)}|${y}`)).filter((s): s is S => !!s && s.min > 300); return xs.length ? xs.reduce((a, s) => a + f(s) * s.min, 0) / xs.reduce((a, s) => a + s.min, 0) : NaN; };
// fit slopes: engine O ~ off36, D ~ def36 across windows (TAL 60+)
const fit = (pairs: [number, number][]) => { const n = pairs.length, mx = pairs.reduce((a, p) => a + p[0], 0) / n, my = pairs.reduce((a, p) => a + p[1], 0) / n; let sxy = 0, sxx = 0; for (const [x, y] of pairs) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; } return sxy / sxx; };
const pool = draftPool.filter((p) => effectiveTalent(p) >= 60);
const kO = fit(pool.map((p) => [winStat(p.playerName, p.spanLabel, off36), computeOffensiveTalent(p)] as [number, number]).filter((x) => isFinite(x[0])));
const kD = fit(pool.map((p) => [winStat(p.playerName, p.spanLabel, def36), computeDefensiveTalent(p)] as [number, number]).filter((x) => isFinite(x[0])));
console.log('slopes O', kO.toFixed(2), 'D', kD.toFixed(2));
// positions: every natural position counts in full; a window entry may add, never take away
const compFor = (p: any) => { const e = (comp as any)[normalizePlayerName(p.playerName)] ?? {}; return SL.map((sl) => +Math.max(positionCompetenceScore(p, sl as any), (e.nat ?? []).includes(sl) ? 1 : 0, e.pos?.[sl] ?? 0).toFixed(2)); };
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
function seasonRow(p: any, year: number) {
  const s = seasons.get(`${normalizePlayerName(p.playerName)}|${year}`); if (!s || s.g < 40 || s.min < 1200) return null;
  const dO = kO * (off36(s) - winStat(p.playerName, p.spanLabel, off36)), dD = kD * (def36(s) - winStat(p.playerName, p.spanLabel, def36));
  const o = Math.round(computeOffensiveTalent(p) + (isFinite(dO) ? clamp(dO, -12, 12) : 0)), d = Math.round(computeDefensiveTalent(p) + (isFinite(dD) ? clamp(dD, -12, 12) : 0));
  const t = Math.round(effectiveTalent(p) + 0.6 * (o - computeOffensiveTalent(p)) + 0.4 * (d - computeDefensiveTalent(p)));
  const tpPct = s.tpa ? s.tpm / s.tpa : 0, tpa36 = 36 * s.tpa / s.min;
  const sp = Math.round(clamp(computeSpacing(p) + 120 * (tpPct - (p.box.threePct ?? 0)) * Math.min(1, tpa36 / 3) + 6 * (tpa36 - (winStat(p.playerName, p.spanLabel, (x) => 36 * x.tpa / x.min) || tpa36)), 0, 100));
  const uw = usageForSpan(p)?.usgPct ?? 0.1 + 0.01 * p.fga, load = (x: S) => (x.fga + 0.44 * x.fta + x.tov) / x.min;
  const wl = winStat(p.playerName, p.spanLabel, load);
  return { n: p.playerName, w: String(year), p: p.primaryPosition, t, o, d, s: sp, u: +(uw * (isFinite(wl) && wl > 0 ? load(s) / wl : 1)).toFixed(3), a: +(s.ast / s.g).toFixed(1), f: +(s.fga / s.g).toFixed(1), c: compFor(p) };
}
// every season, read through the window that ends with it (windows hold two seasons)
const out = new Map<string, any>();
for (const p of draftPool) { const ys = years(p.spanLabel); const r = seasonRow(p, ys[ys.length - 1]); if (r && r.t >= 68) out.set(`${r.n}|${r.w}`, r); }
const players = [...out.values()];
const titleSeason = (name: string, year: number) => { const p = draftPool.find((x) => x.playerName === name && years(x.spanLabel).at(-1) === year) ?? draftPool.filter((x) => x.playerName === name && years(x.spanLabel).includes(year))[0]; if (!p) return null; return seasonRow(p, year) ?? { n: name, w: String(year), p: p.primaryPosition, t: Math.round(effectiveTalent(p)), o: computeOffensiveTalent(p), d: computeDefensiveTalent(p), s: Math.round(computeSpacing(p)), u: usageForSpan(p)?.usgPct ?? 0.1 + 0.01 * p.fga, a: p.box.apg, f: p.fga, c: compFor(p) }; };
// The champions: title-season starting fives (PG, SG, SF, PF, C). `legend` ones are boss material.
const CHAMPS: [string, number, string[], boolean?][] = [
  ['1986 Boston Celtics', 1986, ['Dennis Johnson', 'Danny Ainge', 'Larry Bird', 'Kevin McHale', 'Robert Parish'], true],
  ['1987 Los Angeles Lakers', 1987, ['Magic Johnson', 'Byron Scott', 'James Worthy', 'A.C. Green', 'Kareem Abdul-Jabbar']],
  ['1989 Detroit Pistons', 1989, ['Isiah Thomas', 'Joe Dumars', 'Mark Aguirre', 'Rick Mahorn', 'Bill Laimbeer']],
  ['1991 Chicago Bulls', 1991, ['John Paxson', 'Michael Jordan', 'Scottie Pippen', 'Horace Grant', 'Bill Cartwright']],
  ['1994 Houston Rockets', 1994, ['Kenny Smith', 'Vernon Maxwell', 'Robert Horry', 'Otis Thorpe', 'Hakeem Olajuwon']],
  ['1996 Chicago Bulls', 1996, ['Ron Harper', 'Michael Jordan', 'Scottie Pippen', 'Dennis Rodman', 'Luc Longley'], true],
  ['1999 San Antonio Spurs', 1999, ['Avery Johnson', 'Mario Elie', 'Sean Elliott', 'Tim Duncan', 'David Robinson']],
  ['2001 Los Angeles Lakers', 2001, ['Derek Fisher', 'Kobe Bryant', 'Rick Fox', 'Horace Grant', "Shaquille O'Neal"], true],
  ['2003 San Antonio Spurs', 2003, ['Tony Parker', 'Stephen Jackson', 'Bruce Bowen', 'Tim Duncan', 'David Robinson']],
  ['2004 Detroit Pistons', 2004, ['Chauncey Billups', 'Richard Hamilton', 'Tayshaun Prince', 'Rasheed Wallace', 'Ben Wallace']],
  ['2008 Boston Celtics', 2008, ['Rajon Rondo', 'Ray Allen', 'Paul Pierce', 'Kevin Garnett', 'Kendrick Perkins']],
  ['2011 Dallas Mavericks', 2011, ['Jason Kidd', 'DeShawn Stevenson', 'Shawn Marion', 'Dirk Nowitzki', 'Tyson Chandler']],
  ['2013 Miami Heat', 2013, ['Mario Chalmers', 'Dwyane Wade', 'LeBron James', 'Shane Battier', 'Chris Bosh']],
  ['2014 San Antonio Spurs', 2014, ['Tony Parker', 'Danny Green', 'Kawhi Leonard', 'Tim Duncan', 'Tiago Splitter']],
  ['2016 Cleveland Cavaliers', 2016, ['Kyrie Irving', 'J.R. Smith', 'LeBron James', 'Kevin Love', 'Tristan Thompson']],
  ['2016 Golden State Warriors (73-9)', 2016, ['Stephen Curry', 'Klay Thompson', 'Harrison Barnes', 'Draymond Green', 'Andrew Bogut'], true],
  ['2017 Golden State Warriors', 2017, ['Stephen Curry', 'Klay Thompson', 'Kevin Durant', 'Draymond Green', 'Zaza Pachulia'], true],
  ['2019 Toronto Raptors', 2019, ['Kyle Lowry', 'Danny Green', 'Kawhi Leonard', 'Pascal Siakam', 'Marc Gasol']],
  ['2021 Milwaukee Bucks', 2021, ['Jrue Holiday', 'Khris Middleton', 'P.J. Tucker', 'Giannis Antetokounmpo', 'Brook Lopez']],
  ['2023 Denver Nuggets', 2023, ['Jamal Murray', 'Kentavious Caldwell-Pope', 'Michael Porter Jr.', 'Aaron Gordon', 'Nikola Jokic']],
  ['2024 Boston Celtics', 2024, ['Jrue Holiday', 'Derrick White', 'Jaylen Brown', 'Jayson Tatum', 'Kristaps Porziņģis']],
];
// a starter missing from the pool plays as a solid role player at his listed spot
const standIn = (name: string, year: number, i: number) => ({ n: name, w: String(year), p: SL[i], t: 62, o: 58, d: 60, s: i < 3 ? 55 : 10, u: 0.16, a: i === 0 ? 4 : 1.5, f: 8, c: SL.map((_, k) => (k === i ? 1 : 0)), standIn: true });
const champs = CHAMPS.map(([name, y, five, legend]) => ({ name, legend: !!legend, five: five.map((n, i) => titleSeason(n, y) ?? standIn(n, y, i)) }));
for (const c of champs) console.log(c.name, c.five.map((p: any) => `${p.n.split(' ').pop()}${p.standIn ? '*' : ''} T${p.t}`).join(', '));

for (const n of ['Michael Jordan', 'Kareem Abdul-Jabbar', 'Ron Harper', 'Harrison Barnes']) console.log(n, players.filter((p) => p.n === n).map((p) => `${p.w}:T${p.t}`).join(' '), 'pozycje', JSON.stringify(players.find((p) => p.n === n)?.c));
writeFileSync(process.argv[2], JSON.stringify({ players, champs }));
console.log('sezony', players.length);
