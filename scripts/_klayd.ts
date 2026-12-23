import { draftPool } from '../src/data/draftPool';
import { computeDefensiveTalentRegularSeason } from '../src/engine/defensiveTalent';
const k = draftPool.find((p) => p.playerName === 'Klay Thompson' && p.spanLabel === '2015-17')!;
console.log('Klay 2015-17 RS D-TAL', computeDefensiveTalentRegularSeason(k));
