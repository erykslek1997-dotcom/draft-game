import { activeDraftPool } from '../src/engine/draft';
import { effectiveTalent } from '../src/engine/grades';
import { spanEndYears } from '../src/engine/era';
const old = activeDraftPool.filter((p) => Math.min(...spanEndYears(p.spanLabel)) < 1985).sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
console.log('pula', activeDraftPool.length, 'okna sprzed 1985:', old.length, old.slice(0, 20).map((p) => `${p.playerName} ${p.spanLabel}`).join(', '));
for (const n of ['Moses Malone', 'Gus Williams', 'George Gervin', 'Sidney Moncrief', 'Wilt Chamberlain', 'Jerry West', 'Bill Russell']) { const p = activeDraftPool.find((x) => x.playerName === n); console.log(n, p ? p.spanLabel + ' ' + effectiveTalent(p) : 'brak'); }
