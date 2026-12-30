/**
 * Drafted teams on the match with a plan against what the engine says of them. `npx tsx scripts/simSeries.ts <league file> [from] [to] [who] [nights]`.
 * The league: `{teams: [{id, ids}]}`, as scripts/simLeagues.ts writes it. One line a pair, and what the margin on the floor is worth.
 */
import { readFileSync } from 'node:fs';
import { spanById } from '../src/engine/bestFive';
import { headToHeadMargin } from '../src/engine/liveGame';
import { projectMatchup } from '../src/engine/matchup';
import { matchOf } from '../src/engine/planSeries';
import { autoAssignRotation } from '../src/engine/rotation';
import type { Team } from '../src/engine/types';
import { playMatch, type Who } from './simPlan';

const [, , file, a = '0', b = '12', who = 'plain', n = '4'] = process.argv;
const teams = (JSON.parse(readFileSync(file, 'utf8')) as { teams: { id: string; ids: string[] }[] }).teams.map((t, i): Team => {
  const roster = t.ids.map((id) => spanById(id)!);
  return { id: t.id, name: t.id, draftSlot: i + 1, isHuman: !i, roster, rotation: autoAssignRotation(roster) };
});
const all: [number, number][] = [];
let won = 0, chance = 0;
for (let i = Number(a); i < Number(b); i++) {
  const x = teams[i % 16], y = teams[(i * 7 + 3 + (i >> 4)) % 16];
  if (x === y) continue;
  const margin = projectMatchup(x, y, undefined, undefined, 'playoffs').marginA, by: number[] = [];
  for (let k = 0; k < Number(n); k++) {
    const m = matchOf(x, y, margin, `series-${i}-${k}`, ['YOU', 'OPP'])!, { t } = playMatch(m, who as Who);
    by.push(t.score[0] - t.score[1]);
    won += by[k] > 0 ? 1 : 0;
    chance += 1 / (1 + Math.exp(-margin / 7));
    if (!k) process.stdout.write(`${x.id} ${m.teams[0].kind} v ${y.id} ${m.teams[1].kind}: engine ${margin.toFixed(1)}, the two fives ${headToHeadMargin(m.teams[0].five, m.teams[1].five).toFixed(1)}, `);
  }
  const mean = by.reduce((v, z) => v + z, 0) / by.length;
  all.push([margin, mean]);
  console.log(`here ${mean.toFixed(1)}`);
}
const avg = (l: number[]) => l.reduce((v, z) => v + z, 0) / l.length, mx = avg(all.map((v) => v[0])), my = avg(all.map((v) => v[1]));
console.log(`slope ${(avg(all.map(([p, q]) => (p - mx) * (q - my))) / avg(all.map(([p]) => (p - mx) ** 2))).toFixed(2)}, engine ${mx.toFixed(1)}, here ${my.toFixed(1)}; won ${won} of ${all.length * Number(n)}, about ${chance.toFixed(0)} expected`);
