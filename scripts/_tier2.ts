import { activeDraftPool } from '../src/engine/draft';
import { effectiveTalent, displayTierForSpan, tierContextFor } from '../src/engine/grades';
const a = [...activeDraftPool].sort((x, y) => effectiveTalent(y) - effectiveTalent(x));
const c: Record<string, number> = {}; for (const p of a.slice(0, 200)) { const t = displayTierForSpan(tierContextFor(p)); c[t] = (c[t] ?? 0) + 1; }
console.log(JSON.stringify(c)); console.log(a.slice(0, 22).map((p) => `${p.playerName.split(' ').at(-1)} ${effectiveTalent(p)} ${displayTierForSpan(tierContextFor(p))}`).join(', '));
