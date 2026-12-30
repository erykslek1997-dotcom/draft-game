/**
 * How strong the rivals are in the Mini Draft and the Duel: model players draft against them. A `layman` takes any of the
 * ten best names he is allowed; a `fan` minds positions, price, shooting and defense.
 * Run: `npx tsx scripts/simMiniLeagues.ts <mini|duel> <seeds 1-40> <leagues 0,1,10> <bots layman,fan,expert> [ms budget]`
 * League 0: the rivals of the dailies and the rooms. An `expert` drafts as well as the top league's GMs.
 */
import { scoreLineup, type Lineup } from '../src/engine/bestFive';
import { computeDefensiveTalent } from '../src/engine/defensiveTalent';
import { effectiveTalent } from '../src/engine/grades';
import { duelGame, exitRound, simulateMiniTournament } from '../src/engine/miniTournament';
import { availablePlayers, createQuickDraft, createQuickMultiplayerDraft, currentTeamIndex, finalizeQuickRotation, inQuickLeague, isQuickPickLegal, makeQuickPick, resolveQuickAiPickIfNeeded, resolveQuickAutoPick } from '../src/engine/quickDraft';
import { mulberry32 } from '../src/engine/rng';
import { computeSpacing } from '../src/engine/spacing';
import type { Team } from '../src/engine/types';

const [mode = 'mini', seedArg = '1-10', leagueArg = '0', botArg = 'layman,fan', msArg = '50000'] = process.argv.slice(2);
const [from, to] = seedArg.split('-').map(Number);
const lineupOf = (t: Team): Lineup => Object.fromEntries(Object.entries(t.rotation!.slots).map(([k, v]) => [k, t.roster.find((p) => p.id === v[0]?.playerId) ?? null])) as Lineup;
const mid = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

for (const league of leagueArg.split(',').map(Number)) for (const bot of botArg.split(',')) {
  const end = Date.now() + Number(msArg); // each league and bot
  const places: number[] = [], mine: number[] = [], theirs: number[] = [], best: number[] = [];
  let won = 0, games = 0, slow = 0, spent = 0, picks = 0, rate = 0, rates = 0;
  for (let seed = from; seed <= to && Date.now() < end; seed++) {
    const rng = mulberry32(seed * 77 + 5);
    let s = inQuickLeague(mode === 'duel' ? createQuickMultiplayerDraft(seed, seed % 2, 2, 70) : createQuickDraft(undefined, seed), league || undefined);
    while (!s.complete) {
      const team = s.teams[currentTeamIndex(s)];
      let next = null;
      if (team.isHuman && bot === 'expert') {
        const rival = resolveQuickAiPickIfNeeded({ ...s, league: 10, teams: s.teams.map((t) => (t === team ? { ...t, isHuman: false } : t)) })!;
        next = makeQuickPick(s, rival.history[rival.history.length - 1].playerId);
      } else if (team.isHuman) {
        const n = team.roster.length, room = s.capLimit - team.roster.reduce((a, p) => a + p.fga, 0) - (4 - n) * (bot === 'layman' ? 3 : 9);
        const has = new Set(team.roster.map((p) => p.primaryPosition));
        const list = availablePlayers(s).filter((p) => !has.has(p.primaryPosition) && p.fga <= room).sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).filter((p) => isQuickPickLegal(s, p.id)).slice(0, bot === 'layman' ? 10 : 40);
        const p = bot === 'layman' ? list[Math.floor(rng() * list.length)] : list.map((x) => ({ x, v: effectiveTalent(x) - 0.4 * x.fga + 0.08 * computeSpacing(x) + 0.08 * computeDefensiveTalent(x) + rng() * 4 })).sort((a, b) => b.v - a.v)[0]?.x;
        next = p ? makeQuickPick(s, p.id) : null;
        if (!next || next === s) next = resolveQuickAutoPick(s);
      } else {
        const t = performance.now();
        next = resolveQuickAiPickIfNeeded(s);
        const ms = performance.now() - t;
        if (games) slow = Math.max(slow, ms); // the first draft reads the whole pool once
        spent += ms; picks++;
      }
      if (!next || next === s) break;
      s = next;
    }
    const ranked = s.teams.map(finalizeQuickRotation).map((team) => { const l = lineupOf(team), t = performance.now(), v = scoreLineup(l); rate += performance.now() - t; rates++; return { team, v: v.composite as number }; }).sort((a, b) => b.v - a.v);
    const me = ranked.findIndex((r) => r.team.isHuman);
    places.push(me + 1); mine.push(ranked[me].v);
    const others = ranked.filter((r) => !r.team.isHuman).map((r) => r.v);
    theirs.push(mid(others)); best.push(Math.max(...others));
    const seeded = ranked.map((r) => r.team);
    if (mode === 'duel') { const g = duelGame(seeded, String(seed)); if (g.winnerId === ranked[me].team.id) won++; }
    else if (exitRound(simulateMiniTournament(seeded, String(seed)), ranked[me].team.id) === null) won++;
    games++;
  }
  console.log(`${mode} L${league} ${bot} n ${games}: median place ${mid(places)}, first ${Math.round((100 * places.filter((p) => p === 1).length) / games)}%, won ${Math.round((100 * won) / games)}%, mine ${mid(mine).toFixed(1)}, rivals ${mid(theirs).toFixed(1)}, best ${mid(best).toFixed(1)}, a pick ${Math.round(spent / picks)} ms, slowest ${Math.round(slow)} ms, a grade ${(rate / rates).toFixed(2)} ms`);
}
