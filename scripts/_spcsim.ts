// 2026-12-22: does the live sim punish non-spacing AI teams? Draft (seed) → season → per team: Overall (SPC_ADJ off), spacing, sim net.
//   SPC_SIM=k npx tsx scripts/_spcsim.ts <seed>
import { activeDraftPool, autoFinishDraft, createDraft, draftCapLimit } from '../src/engine/draft';
import { aiRotation, finalizeAiRoster } from '../src/engine/finalizeAiRoster';
import { simulateLiveSeason } from '../src/engine/liveSeason';
import { scoreTeam } from '../src/engine/scoring';
const seed = Number(process.argv[2] ?? 1);
const s = autoFinishDraft(createDraft(false, activeDraftPool, 'Test', seed));
const teams = s.teams.map((t) => { const roster = finalizeAiRoster(t, draftCapLimit(s)); return { ...t, roster, rotation: aiRotation(roster) }; });
const season = simulateLiveSeason(teams);
const st = new Map((season.standings as any[]).map((r) => [r.teamId, r]));
console.log(JSON.stringify(teams.map((t) => { const b = scoreTeam(t as never); const r: any = st.get(t.id); return { seed, ov: b.overallExact, spc: b.spacingScore, w: r.wins, net: (r.pointsFor - r.pointsAgainst) / (r.wins + r.losses) }; })));
