import { draftPool } from '../src/data/draftPool';
import { computeDefensiveTalent } from '../src/engine/defensiveTalent';
import { effectiveTalent } from '../src/engine/grades';
for (const [n,s] of [['Bill Russell','1962-64'],['Wilt Chamberlain','1966-68'],['Shawn Marion','2005-07'],['P.J. Tucker','2016-18'],['Kyle Lowry','2017-19'],['Mookie Blaylock','1996-98'],['Mike Conley','2016-18'],['Klay Thompson','2014-16'],['Kevin Durant','2016-18'],['Derrick White','2022-24']]) { const p=draftPool.find(x=>x.playerName===n&&x.spanLabel===s); console.log(`${n} ${s}`.padEnd(28), p? `D ${computeDefensiveTalent(p)} TAL ${effectiveTalent(p)}`:'?'); }
