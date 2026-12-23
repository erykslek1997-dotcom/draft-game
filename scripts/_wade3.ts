import { activeDraftPool } from '../src/engine/draft';
import { scoreTeam } from '../src/engine/scoring';
import { aiRotation } from '../src/engine/finalizeAiRoster';
import { fillToNine } from '../src/engine/aiV2';
import { effectiveTalent } from '../src/engine/grades';
import { computeSpacing } from '../src/engine/spacing';
const P = (n: string) => activeDraftPool.find((p) => p.playerName === n)!;
const roster = [P('Kawhi Leonard'), P('Kevin Garnett')];
for (const c of ['Dwyane Wade', 'Danny Green']) { const p = P(c); const r = fillToNine([...roster, p], 10); const b = scoreTeam({ id: 'x', name: '', draftSlot: 0, isHuman: false, roster: r, rotation: aiRotation(r) } as never);
  console.log(c, p.spanLabel, 'TAL', effectiveTalent(p), 'SPC', computeSpacing(p), 'fga', p.fga, '| ocena', b.overallExact.toFixed(2), 'off', b.offenseScore, 'def', b.defenseScore, 'spc', Math.round(b.spacingScore), 'fit', Math.round(b.fitScore), 'talent', Math.round(b.talentScore), 'groups', JSON.stringify(Object.fromEntries(Object.entries(b.groups ?? {}).map(([k, v]: any) => [k, Math.round(v.score)])))); }
for (const c of ['Dwyane Wade', 'Danny Green']) { const p = P(c); const r = fillToNine([...roster, p], 10); scoreTeam({ id: 'y' + c, name: '', draftSlot: 0, isHuman: false, roster: r, rotation: aiRotation(r) } as never); const d = (globalThis as any).__scDump; console.log(c, 'fitPart', JSON.stringify(d?.fitPart)?.slice(0, 200), '\n  adj', d?.adj.filter((a: any) => Math.abs(a[1]) > 0.05).map((a: any) => a[0] + ' ' + a[1].toFixed(2)).join(', ')); }
