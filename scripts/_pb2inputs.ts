import { draftPool } from '../src/data/draftPool';
import { computeDefensiveTalent } from '../src/engine/defensiveTalent';
import { computeSpacing } from '../src/engine/spacing';
for (const n of ['Steve Nash', 'John Stockton', 'Rudy Gobert', 'Klay Thompson', 'Michael Jordan', 'Kobe Bryant', 'Stephen Curry', 'Kevin Garnett', 'Manute Bol', 'Dirk Nowitzki']) {
  const sp = draftPool.filter((p) => p.playerName === n).slice(0, 3);
  console.log(n.padEnd(15), sp.map((p) => `${p.spanLabel} D${computeDefensiveTalent(p)} S${computeSpacing(p)}`).join(' | '));
}
