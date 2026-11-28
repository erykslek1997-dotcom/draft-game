// 2026-11-28 (knob cleanup): dumps the engine's numbers at full precision so a pure refactor can be checked
// bit for bit — every span's ratings, five seeded AI leagues (picks, scores, fit, parts), one live season.
import { writeFileSync } from 'node:fs';
import { draftPool } from '../src/data/draftPool';
import { effectiveTalent } from '../src/engine/grades';
import { computeDefensiveTalent } from '../src/engine/defensiveTalent';
import { computeOffensiveTalent } from '../src/engine/talent';
import { computeSpacing } from '../src/engine/spacing';
import { rimPressureForFit } from '../src/engine/rimPressure';
import { skill } from '../src/engine/skills';
import { activeDraftPool, autoFinishDraft, createDraft, draftCapLimit } from '../src/engine/draft';
import { aiRotation, finalizeAiRoster } from '../src/engine/finalizeAiRoster';
import { scoreTeam, offenseParts, defenseParts } from '../src/engine/scoring';
import { fitScore } from '../src/engine/fit';
import { simulateLiveSeason } from '../src/engine/liveSeason';
const out: Record<string, unknown> = {};
const SK = ['handling', 'selfCreation', 'post', 'roll', 'playmaking'] as const;
out.spans = draftPool.map((p) => [p.id, effectiveTalent(p), computeDefensiveTalent(p), computeOffensiveTalent(p), computeSpacing(p), rimPressureForFit(p), ...SK.map((k) => skill(p, k as never))]);
const leagues = [];
for (const seed of [3, 11, 29, 47, 83]) {
  const s = autoFinishDraft(createDraft(false, activeDraftPool, 'Snap', seed));
  const teams = s.teams.map((t) => { const roster = finalizeAiRoster(t, draftCapLimit(s)); return { ...t, roster, rotation: aiRotation(roster) }; });
  leagues.push({ seed, picks: s.history.map((h: any) => h.playerId ?? h.player?.id ?? JSON.stringify(h)), teams: teams.map((t) => ({ roster: t.roster.map((p) => p.id), rot: t.rotation, score: scoreTeam(t), fit: fitScore(t).components, off: offenseParts(t), def: defenseParts(t) })) });
  if (seed === 3) { const season = simulateLiveSeason(teams); out.season = { standings: season.standings, players: season.players.map((p: any) => [p.id ?? p.playerId, p.totals]) }; }
}
out.leagues = leagues;
writeFileSync(process.argv[2] ?? 'snap.json', JSON.stringify(out));
console.log('snapshot written', process.argv[2]);
