/** The pages and the report's lines of every card in the pool: `npx tsx scripts/testPlayerFile.ts` */
import { draftPool } from '../src/data/draftPool';
import { clubOf, ownPlays, ownShots, playsLike } from '../src/engine/playerFacts';
import { brief, playerFile, traitsOf } from '../src/engine/playerFile';
import { OWN_PAGES } from '../src/engine/playerOwn';
import { TRAITS, type TraitKey } from '../src/engine/playerTalk';
import { primeOf } from '../src/engine/prime';

let bad = 0, checks = 0;
const ok = (what: string, v: boolean, more = '') => {
  checks++;
  if (!v && bad++ < 15) console.error(`✗ ${what}: ${more}`);
};
// the ones people draft: how much the pages differ is measured on them
const good = [...draftPool].sort((a, b) => primeOf(b) - primeOf(a)).slice(0, 2000), drafted = new Set(good);
const odd = /[{}]|undefined|NaN|Infinity| {2}|\.\./, seen = new Map<TraitKey, number>(), texts = new Map<string, string>();
let shared = 0;
for (const p of draftPool) {
  const f = playerFile(p), who = `${p.playerName} ${p.spanLabel}`, all = f.text.join(' ');
  ok('one to four badges, no two alike', f.badges.length >= 1 && f.badges.length <= 4 && new Set(f.badges.map((x) => x.text)).size === f.badges.length, who);
  ok('something good about everybody', f.badges.some((x) => !x.bad), who);
  ok('a few whole sentences', all.length >= 75 && all.length <= 680 && !odd.test(all) && f.text.every((x) => /^[A-Z].*\.$/.test(x)), `${who} "${all}"`);
  // no slogans (2026-12-27): short sentences without a verb of their own, and "not this, but that"
  ok('plain sentences', all.split(/(?<=\.) /).every((x) => x.split(' ').length >= 4) && !/!|\?| is the play|Not |isn’t just/.test(all), `${who} "${all}"`);
  // steals and blocks before 1974 are estimates, and so is where a shot came from
  ok('numbers that were counted', Number(p.spanLabel.slice(0, 4)) >= 1973 || !/ (steals|blocks) a game/.test(all), `${who} "${all}"`);
  for (const end of ['attack', 'defense'] as const) ok('a few words for the report', brief(p, end).length >= 8 && brief(p, end).length <= 58 && !odd.test(brief(p, end)), `${who} "${brief(p, end)}"`);
  if (!drafted.has(p)) continue;
  if (seen.size && checks % 8 === 0) {
    const l = [...ownShots(p), ...ownPlays(p)], like = playsLike(p), c = clubOf(p);
    ok('shares between nothing and all', l.every((x) => x.his >= 0 && x.his <= 1 && x.others >= 0 && x.others <= 1 && /^[A-Z]/.test(x.what)) && ownShots(p).every((x) => x.his > x.others), `${who} ${JSON.stringify(l)}`);
    ok('three others who play like him', like.length === 3 && new Set([p, ...like].map((x) => x.playerName)).size === 4, `${who} ${like.map((x) => x.playerName)}`);
    ok('a few others at most did it', !c || (c.others.length <= 4 && !c.others.includes(p.playerName) && (Number(p.spanLabel.slice(0, 4)) >= 1973 || !/steal|block/.test(c.what))), `${who} ${JSON.stringify(c)}`);
  }
  for (const x of traitsOf(p)) seen.set(x.key, (seen.get(x.key) ?? 0) + 1);
  if ((texts.get(all) ?? p.playerName) !== p.playerName) shared++;
  texts.set(all, p.playerName);
}
ok('every trait is somebody’s', Object.keys(TRAITS).every((k) => (seen.get(k as TraitKey) ?? 0) > 10), JSON.stringify([...seen]));
ok('every page written by hand is somebody’s', Object.keys(OWN_PAGES).every((n) => draftPool.some((p) => p.playerName === n && playerFile(p).text[0] === OWN_PAGES[n].text)));
ok('few share a text with somebody else', shared <= good.length * 0.04, String(shared));
console.log(`${bad ? '✗' : '✓'} player pages: ${checks} checks on ${draftPool.length} cards, ${texts.size} texts for the ${good.length} best`);
process.exit(bad ? 1 : 0);
