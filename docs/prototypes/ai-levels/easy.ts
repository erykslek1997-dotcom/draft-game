// Prototype: one league at one level with a model human in the human seat. usage: seed level(Q:W:noise) bot out
import { createDraft, resolveAutoPick, makePick, isPickLegal, availablePlayers, currentTeamIndex } from '../../../src/engine/draft';
import { finalizeAiRoster, aiRotation } from '../../../src/engine/finalizeAiRoster'; import { effectiveTalent as tal } from '../../../src/engine/grades'; import { mulberry32 } from '../../../src/engine/rng';
import { playerAutoRotation } from '../../../src/engine/rotationSearch'; import { powerRanking } from '../../../src/engine/powerRanking'; import { scoreTeam } from '../../../src/engine/scoring';
import { computeSpacing } from '../../../src/engine/spacing'; import { computeDefensiveTalent } from '../../../src/engine/defensiveTalent';
const [seeds, lvls, bots, ms] = process.argv.slice(2); const T0 = Date.now();
for (const seedS of seeds.split(',')) for (const lvl of lvls.split(',')) for (const bot of bots.split(',')) { if (Date.now() - T0 > +ms) break;
const seed = +seedS; const [Q, W] = lvl.split(':').map(Number); const rng = mulberry32(seed * 77 + 5);
let s: any = createDraft(false, undefined, undefined, seed); const t0 = Date.now();
const board = (team: any, reserve: number, want = 40) => { const c: any = {}; team.roster.forEach((p: any) => (c[p.primaryPosition] = (c[p.primaryPosition] ?? 0) + 1)); const left = 10 - team.roster.length, room = 135 - team.roster.reduce((a: number, p: any) => a + p.fga, 0);
  const list = availablePlayers(s).filter((p: any) => (c[p.primaryPosition] ?? 0) < 2 && p.fga <= room - (left - 1) * reserve).sort((a: any, b: any) => tal(b) - tal(a)); const got: any[] = []; for (const p of list) { if (got.length >= want) break; if (isPickLegal(s, p.id)) got.push(p); } return got; };
/** layman: any of the ten best numbers on the list that the game lets him take, spends as he goes, fills positions only when told to.
 *  fan: best number for an open spot at a sane price: two or three stars, keeps ~9 caps a man, likes shooting and defence beside them. */
const human = (team: any) => {
  if (bot === 'layman') { const l = board(team, 2, 10); return l[Math.floor(rng() * l.length)]; }
  const n = team.roster.length, l = board(team, n < 3 ? 7.5 : 8.5 - n * 0.4); const have = new Set(team.roster.map((p: any) => p.primaryPosition));
  return l.map((p: any) => ({ p, v: tal(p) - (n < 2 ? 0.25 : 0.7) * p.fga + (have.has(p.primaryPosition) && n < 5 ? -6 : 0) + 0.06 * computeSpacing(p) + 0.06 * computeDefensiveTalent(p) + rng() * 5 })).sort((a: any, b: any) => b.v - a.v)[0]?.p;
};
while (!s.complete) { const team = s.teams[currentTeamIndex(s)]; let next: any = null;
  if (team.isHuman) { const p = human(team); if (p) next = makePick(s, p.id); if (next === s) next = null; }
  else if (rng() < Q) { const l = board(team, 3, W); if (l.length) next = makePick(s, l[Math.floor(rng() * l.length)].id); if (next === s) next = null; }
  next ??= resolveAutoPick(s); if (!next) break; s = next; }
const teams = s.teams.map((t: any) => { const roster = t.isHuman ? t.roster : finalizeAiRoster(t, 135); return { ...t, roster, rotation: t.isHuman ? playerAutoRotation(roster) : aiRotation(roster) }; });
const pr = powerRanking(teams); const me = pr.find((r) => r.team.isHuman)!; const ovs = teams.filter((t: any) => !t.isHuman).map((t: any) => scoreTeam(t).overallExact).sort((a: number, b: number) => a - b);
console.log(`${bot} seed ${seed} level ${lvl}: place ${me.place}, overall ${scoreTeam(me.team).overallExact.toFixed(1)}, caps ${me.team.roster.reduce((a, p) => a + p.fga, 0).toFixed(0)} | rivals ${ovs[0].toFixed(0)} / ${ovs[7].toFixed(0)} / ${ovs[14].toFixed(0)} | ${Math.round((Date.now() - t0) / 1000)}s`);
}
