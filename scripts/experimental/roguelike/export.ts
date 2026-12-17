// Exports player windows (engine ratings) and real champion fives for the roguelike prototype.
import { draftPool } from '../../../src/data/draftPool';
import { effectiveTalent } from '../../../src/engine/grades';
import { computeOffensiveTalent } from '../../../src/engine/talent';
import { computeDefensiveTalent } from '../../../src/engine/defensiveTalent';
import { computeSpacing } from '../../../src/engine/spacing';
import { usageForSpan } from '../../../src/engine/usageLookup';
import { spanEndYears } from '../../../src/engine/era';
import { writeFileSync } from 'node:fs';
import { positionCompetenceScore } from '../../../src/engine/positionCompetence';
const row = (p: any) => ({ n: p.playerName, w: p.spanLabel, p: p.primaryPosition, t: Math.round(effectiveTalent(p)), o: computeOffensiveTalent(p), d: computeDefensiveTalent(p), s: Math.round(computeSpacing(p)), u: +((usageForSpan(p)?.usgPct ?? 0.1 + 0.01 * p.fga)).toFixed(3), a: p.box.apg, f: p.fga, c: ['PG','SG','SF','PF','C'].map((sl) => +positionCompetenceScore(p, sl as any).toFixed(2)) });
const best = new Map<string, any>();
for (const p of draftPool) { const t = effectiveTalent(p); if (t < 66) continue; const q = best.get(p.playerName); if (!q || t > q.t) best.set(p.playerName, { ...row(p), t: Math.round(t) }); }
const players = [...best.values()];
const at = (name: string, year: number) => { const c = draftPool.filter((p) => p.playerName === name && spanEndYears(p.spanLabel).includes(year)); c.sort((a, b) => Math.abs(spanEndYears(a.spanLabel)[1] - year) - Math.abs(spanEndYears(b.spanLabel)[1] - year)); return c[0] ? row(c[0]) : null; };
const BOSSES: [string, number, string[]][] = [
  ['2004 Detroit Pistons', 2004, ['Chauncey Billups', 'Richard Hamilton', 'Tayshaun Prince', 'Rasheed Wallace', 'Ben Wallace']],
  ['2016 Cleveland Cavaliers', 2016, ['Kyrie Irving', 'J.R. Smith', 'LeBron James', 'Kevin Love', 'Tristan Thompson']],
  ['1987 Los Angeles Lakers', 1987, ['Magic Johnson', 'Byron Scott', 'James Worthy', 'A.C. Green', 'Kareem Abdul-Jabbar']],
  ['2016 Golden State Warriors (73-9)', 2016, ['Stephen Curry', 'Klay Thompson', 'Harrison Barnes', 'Draymond Green', 'Andrew Bogut']],
  ['1996 Chicago Bulls', 1996, ['Ron Harper', 'Michael Jordan', 'Scottie Pippen', 'Dennis Rodman', 'Luc Longley']],
];
const bosses = BOSSES.map(([name, y, five]) => ({ name, five: five.map((n) => at(n, y)).filter(Boolean) }));
for (const b of bosses) console.log(b.name, b.five.length, b.five.map((p: any) => `${p.n} ${p.w} T${p.t}`).join(', '));
writeFileSync(process.argv[2], JSON.stringify({ players, bosses }));
console.log('players', players.length);
