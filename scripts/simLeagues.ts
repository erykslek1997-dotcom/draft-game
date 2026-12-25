/**
 * How hard each league is (src/engine/leagues.ts): model players draft against its rivals. A `layman` takes any of the ten
 * best names he is allowed; a `fan` minds positions, price, shooting and defense; an `expert` drafts as well as the
 * top league's GMs.
 * Run: `npx tsx scripts/simLeagues.ts <seeds 1-8> <leagues 1,4,10> <bots layman,fan> [ms budget]`
 */
import { availablePlayers, createDraft, currentTeamIndex, isPickLegal, makePick, resolveAiPickIfNeeded, resolveAutoPick, type DraftState } from '../src/engine/draft';
import { aiRotation, finalizeAiRoster } from '../src/engine/finalizeAiRoster';
import { computeDefensiveTalent } from '../src/engine/defensiveTalent';
import { computeFinishing } from '../src/engine/finishing';
import { effectiveTalent } from '../src/engine/grades';
import { powerRanking } from '../src/engine/powerRanking';
import { mulberry32 } from '../src/engine/rng';
import { playerAutoRotation } from '../src/engine/rotationSearch';
import { scoreTeam } from '../src/engine/scoring';
import { computeSpacing } from '../src/engine/spacing';
import { tasteOf } from '../src/engine/leagueAi';
import type { Team } from '../src/engine/types';

const [seedArg = '1-4', leagueArg = '1,10', botArg = 'layman,fan', msArg = '50000'] = process.argv.slice(2);
const [from, to] = seedArg.split('-').map(Number);
const end = Date.now() + Number(msArg);
const cost = (r: { fga: number }[]) => r.reduce((s, p) => s + p.fga, 0);

function human(s: DraftState, team: Team, bot: string, rng: () => number) {
  const n = team.roster.length, left = 10 - n, reserve = bot === 'layman' ? 2 : n < 3 ? 7.5 : 8.5 - n * 0.4;
  const room = 135 - cost(team.roster), count = (pos: string) => team.roster.filter((p) => p.primaryPosition === pos).length;
  const list = [];
  for (const p of availablePlayers(s).filter((x) => count(x.primaryPosition) < 2 && x.fga <= room - (left - 1) * reserve).sort((a, b) => effectiveTalent(b) - effectiveTalent(a))) {
    if (list.length >= (bot === 'layman' ? 10 : 40)) break;
    if (isPickLegal(s, p.id)) list.push(p);
  }
  if (bot === 'layman') return list[Math.floor(rng() * list.length)];
  return list
    .map((p) => ({ p, v: effectiveTalent(p) - (n < 2 ? 0.25 : 0.7) * p.fga - (count(p.primaryPosition) && n < 5 ? 6 : 0) + 0.06 * computeSpacing(p) + 0.06 * computeDefensiveTalent(p) + rng() * 5 }))
    .sort((a, b) => b.v - a.v)[0]?.p;
}

const styles: Record<string, number[][]> = {};
for (let seed = from; seed <= (to ?? from); seed++) for (const league of leagueArg.split(',').map(Number)) for (const bot of botArg.split(',')) {
  if (Date.now() > end) continue;
  const rng = mulberry32(seed * 77 + 5);
  let s = createDraft(false, undefined, undefined, seed, undefined, undefined, league);
  let slow = 0, spent = 0, picks = 0;
  while (!s.complete) {
    const team = s.teams[currentTeamIndex(s)];
    // `expert`: your seat drafts with the top league's own search, whatever league the rivals are in.
    if (team.isHuman && bot === 'expert') {
      const asRival = resolveAiPickIfNeeded({ ...s, league: 10, teams: s.teams.map((t) => (t === team ? { ...t, isHuman: false } : t)) });
      const next = asRival && makePick(s, asRival.history[asRival.history.length - 1].playerId);
      if (next && next !== s) { s = next; continue; }
    }
    const p = team.isHuman ? human(s, team, bot, rng) : undefined;
    const t = performance.now();
    let next: DraftState | null = p ? makePick(s, p.id) : null;
    if (!next || next === s) next = team.isHuman ? resolveAutoPick(s) : resolveAiPickIfNeeded(s);
    if (!next || next === s) break;
    if (!team.isHuman) { const ms = performance.now() - t; slow = Math.max(slow, ms); spent += ms; picks++; }
    s = next;
  }
  const teams = s.teams.map((t) => { const roster = t.isHuman ? t.roster : finalizeAiRoster(t, 135); return { ...t, roster, rotation: t.isHuman ? playerAutoRotation(roster) : aiRotation(roster) }; });
  const me = powerRanking(teams).find((r) => r.team.isHuman)!;
  const rivals = teams.filter((t) => !t.isHuman).map((t) => scoreTeam(t).overallExact).sort((a, b) => a - b);
  console.log(`${bot} seed ${seed} level ${league}: place ${me.place}, overall ${scoreTeam(me.team).overallExact.toFixed(1)}, caps ${Math.round(cost(me.team.roster))} | rivals ${Math.round(rivals[0])} / ${Math.round(rivals[7])} / ${Math.round(rivals[14])} | done ${s.complete}, ${Math.round(spent / picks)} ms a pick, slowest ${Math.round(slow)}`);
  for (const t of teams) if (!t.isHuman && league === Number(leagueArg.split(',').pop())) {
    const mean = (f: (p: (typeof t.roster)[number]) => number) => t.roster.reduce((a, p) => a + f(p), 0) / t.roster.length;
    (styles[tasteOf(t)[0]?.[0] ?? 'none'] ??= []).push([scoreTeam(t).overallExact, mean(computeDefensiveTalent), mean(computeSpacing), mean(computeFinishing), mean((p) => Number(p.spanLabel.slice(0, 4))), Math.max(...t.roster.map(effectiveTalent)), [...t.roster].map(effectiveTalent).sort((a, b) => b - a).slice(5).reduce((a, b) => a + b, 0) / 5, Math.max(...t.roster.map((p) => p.fga))]);
  }
}
for (const [k, l] of Object.entries(styles)) console.log('  STYLE', k.padEnd(9), String(l.length).padStart(3), ...['overall', 'defense', 'shooting', 'rim', 'year', 'star', 'bench', 'top caps'].map((n, i) => `${n} ${(l.reduce((a, x) => a + x[i], 0) / l.length).toFixed(1)}`));
