// Która ocena drużyny przewiduje symulację 1.0? Draft (wg env) → sezon → na drużynę: ocena 2.0, ocena 1.0, zwycięstwa.
//   PB2=1 PB2_SCORE=1 npx tsx scripts/_pb2eval.ts <seed>
import { activeDraftPool, autoFinishDraft, createDraft, draftCapLimit } from '../src/engine/draft';
import { aiRotation, finalizeAiRoster } from '../src/engine/finalizeAiRoster';
import { simulateLiveSeason } from '../src/engine/liveSeason';
import { scoreTeam } from '../src/engine/scoring';
import { pb2TeamValue, setPb2Fallback } from '../src/engine/pb2Team';
setPb2Fallback(activeDraftPool);
const seed = Number(process.argv[2] ?? 1);
const s = autoFinishDraft(createDraft(false, activeDraftPool, 'Test', seed));
const teams = s.teams.map((t) => { const roster = finalizeAiRoster(t, draftCapLimit(s)); return { ...t, roster, rotation: aiRotation(roster) }; });
const out: { n: string; v2: number; v1: number; w: number }[] = [];
const reps = 1; const wins = new Map<string, number>(); const net = new Map<string, number>();
for (let k = 0; k < reps; k++) { const season = simulateLiveSeason(teams); for (const r of season.standings as any[]) { wins.set(r.teamId, r.wins); net.set(r.teamId, (r.pointsFor - r.pointsAgainst) / (r.wins + r.losses)); } }
for (const t of teams) out.push({ n: t.name, v2: pb2TeamValue(t.roster, t.rotation), v1: scoreTeam(t as never).overallExact, w: wins.get(t.id) ?? NaN, net: net.get(t.id) ?? NaN, ros: t.roster.map((p) => p.playerName).slice(0, 3).join("/") } as never);
console.log(JSON.stringify({ seed, mode: process.env.PB2_SCORE ?? '0', teams: out }));
