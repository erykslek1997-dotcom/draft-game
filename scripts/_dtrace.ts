import { draftPool } from '../src/data/draftPool';
import { defensiveTalentTrace } from '../src/engine/defensiveTalent';
for (const [n, s] of [['Hassan Whiteside', '2014-16'], ['Rudy Gobert', '2016-18'], ['Andre Drummond', '2015-17']]) { const p = draftPool.find((x) => x.playerName === n && x.spanLabel === s)!; console.log(n, s, JSON.stringify(defensiveTalentTrace(p)).slice(0, 1500)); }
