import { draftPool } from '../src/data/draftPool';
import { defensiveTalentTrace } from '../src/engine/defensiveTalent';
for (const [n, s] of [['Klay Thompson', '2014-16'], ['Klay Thompson', '2015-17'], ['Danny Green', '2012-14'], ['Jalen Williams', '2023-25']]) { const p = draftPool.find((x) => x.playerName === n && x.spanLabel === s)!; console.log(n, s, JSON.stringify(defensiveTalentTrace(p)).slice(0, 1500)); }
