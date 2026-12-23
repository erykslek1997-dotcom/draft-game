// Skala: ile jednostek oceny 1.0 (overallExact) to jeden punkt oceny 2.0 — regresja na losowych dziewiątkach.
import { activeDraftPool } from '../src/engine/draft';
import { scoreTeam } from '../src/engine/scoring';
import { autoAssignRotation } from '../src/engine/rotation';
import { pb2TeamValue, setPb2Fallback } from '../src/engine/pb2Team';
import { effectiveTalent } from '../src/engine/grades';
setPb2Fallback(activeDraftPool);
const pool = [...activeDraftPool].sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).slice(0, 600);
let s = 12345; const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const xs: number[] = [], ys: number[] = [];
for (let i = 0; i < 300; i++) {
  const r: typeof pool = []; const names = new Set<string>();
  const need = { PG: 2, SG: 2, SF: 2, PF: 2, C: 1 } as Record<string, number>;
  while (r.length < 9) { const p = pool[Math.floor(rnd() * pool.length)]; if (names.has(p.playerName) || !need[p.primaryPosition]) continue; need[p.primaryPosition]--; names.add(p.playerName); r.push(p); }
  const rot = autoAssignRotation(r);
  xs.push(pb2TeamValue(r, rot)); ys.push(scoreTeam({ id: 'x', name: '', draftSlot: 0, isHuman: false, roster: r, rotation: rot } as never).overallExact);
}
const m = (a: number[]) => a.reduce((x, y) => x + y) / a.length; const mx = m(xs), my = m(ys);
let sxy = 0, sxx = 0, syy = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; syy += (ys[i] - my) ** 2; });
console.log('r', (sxy / Math.sqrt(sxx * syy)).toFixed(3), 'sd-ratio', Math.sqrt(syy / sxx).toFixed(2), 'slope', (sxy / sxx).toFixed(2), 'mean1.0', my.toFixed(1), 'mean2.0', mx.toFixed(2));
