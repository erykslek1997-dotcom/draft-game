import { draftPool } from '../src/data/draftPool';
import { effectiveTalent } from '../src/engine/grades';
import { computeOffensiveTalent } from '../src/engine/talent';
import { computeDefensiveTalent } from '../src/engine/defensiveTalent';
import { writeFileSync } from 'node:fs';
const out: Record<string, number> = {}, o: Record<string, number> = {}, dd: Record<string, number> = {};
for (const p of draftPool as any[]) { const m = /-(\d{4})-(\d{4})$/.exec(p.id); if (!m) continue; const k = `${p.playerName}|${m[2]}`; out[k] = effectiveTalent(p); o[k] = computeOffensiveTalent(p); dd[k] = computeDefensiveTalent(p); }
writeFileSync('primeball2/oldTal.json', JSON.stringify(out)); writeFileSync('primeball2/oldOtal.json', JSON.stringify(o)); writeFileSync('primeball2/oldDtal.json', JSON.stringify(dd));
