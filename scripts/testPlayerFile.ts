/** The pages and the report's lines of every card in the pool: `npx tsx scripts/testPlayerFile.ts` */
import { draftPool } from '../src/data/draftPool';
import { playerFile, reportLines, traitsOf } from '../src/engine/playerFile';
import { OWN_PAGES } from '../src/engine/playerOwn';
import { TRAIT_TALK, type TraitKey } from '../src/engine/playerTalk';
import { primeOf } from '../src/engine/prime';

let bad = 0, checks = 0;
const ok = (what: string, v: boolean, more = '') => {
  checks++;
  if (!v && bad++ < 15) console.error(`✗ ${what}: ${more}`);
};
// the ones people draft: how much the pages differ is measured on them
const good = [...draftPool].sort((a, b) => primeOf(b) - primeOf(a)).slice(0, 2000), drafted = new Set(good);
const odd = /[{}]|undefined|NaN|Infinity/, seen = new Map<TraitKey, number>(), heads = new Map<string, number>(), signed = new Map<string, number>();
for (const p of draftPool) {
  const f = playerFile(p), t = traitsOf(p), who = `${p.playerName} ${p.spanLabel}`;
  ok('one to four badges, no two alike', f.badges.length >= 1 && f.badges.length <= 4 && new Set(f.badges.map((x) => x.text)).size === f.badges.length, who);
  ok('something good about everybody', f.badges.some((x) => !x.bad), who);
  ok('a headline', f.head.length >= 12 && f.head.length <= 62 && !odd.test(f.head) && !/\.$/.test(f.head), `${who} "${f.head}"`);
  ok('a few sentences', f.body.length >= 60 && f.body.length <= 480 && !odd.test(f.body) && /[.!?]$/.test(f.body), `${who} "${f.body}"`);
  ok('signed', f.quote.length > 3 && !odd.test(f.quote), who);
  ok('numbers that were counted', Number(p.spanLabel.slice(0, 4)) >= 1973 || !/ (steals|blocks) a night/.test(f.body), `${who} "${f.body}"`);
  if (!drafted.has(p)) continue;
  for (const x of t) seen.set(x.key, (seen.get(x.key) ?? 0) + 1);
  heads.set(f.head, (heads.get(f.head) ?? 0) + 1);
  signed.set(f.by, (signed.get(f.by) ?? 0) + 1);
}
for (let i = 0; i < good.length; i++) {
  const men = Array.from({ length: 5 }, (_, k) => good[(i * 7 + k * 331) % good.length]);
  for (const end of ['attack', 'defense'] as const) {
    const l = Object.values(reportLines(men, end));
    ok('a line for each of them', l.length === new Set(men).size && l.every((x) => x.length >= 8 && x.length <= 66 && !odd.test(x) && !/\.$/.test(x)), l.join(' / '));
    ok('no two alike', new Set(l).size === l.length, l.join(' / '));
  }
}
ok('every trait is somebody’s', Object.keys(TRAIT_TALK).every((k) => (seen.get(k as TraitKey) ?? 0) > 10), JSON.stringify([...seen]));
ok('every page written by hand is somebody’s', Object.keys(OWN_PAGES).every((n) => draftPool.some((p) => p.playerName === n && playerFile(p).head === OWN_PAGES[n].head)));
ok('everybody signs', signed.size === 16, JSON.stringify([...signed]));
const top = [...heads].sort((a, b) => b[1] - a[1])[0];
console.log(`${bad ? '✗' : '✓'} player pages: ${checks} checks on ${draftPool.length} cards; ${heads.size} headlines, the commonest on ${((100 * top[1]) / good.length).toFixed(1)}% of them ("${top[0]}"); the ${good.length} best have: ${[...seen].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${Math.round((100 * n) / good.length)}%`).join(', ')}`);
process.exit(bad ? 1 : 0);
