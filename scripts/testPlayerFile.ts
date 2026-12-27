/** The pages and the report's lines of every card in the pool: `npx tsx scripts/testPlayerFile.ts` */
import dpoy from '../src/data/awards/dpoy.json';
import finalsMvp from '../src/data/awards/finalsMvp.json';
import { draftPool } from '../src/data/draftPool';
import { defenderFile } from '../src/engine/defenderFile';
import { clubOf, ownPlays, ownShots, ownStops, playsLike } from '../src/engine/playerFacts';
import { brief, playerFile, traitsOf } from '../src/engine/playerFile';
import { attackFacts, defenseFacts } from '../src/engine/playerNumbers';
import { PLAYER_LINES } from '../src/data/playerLines';
import { TRAITS, type TraitKey } from '../src/engine/playerTalk';
import { primeOf } from '../src/engine/prime';

let bad = 0, checks = 0;
const ok = (what: string, v: boolean, more = '') => {
  checks++;
  if (!v && bad++ < 15) console.error(`✗ ${what}: ${more}`);
};
// the ones people draft: how much the pages differ is measured on them
const good = [...draftPool].sort((a, b) => primeOf(b) - primeOf(a)).slice(0, 2000), drafted = new Set(good);
const odd = /[{}]|undefined|NaN|Infinity| {2}|\.\./, seen = new Map<TraitKey, number>(), same = new Map<string, Set<string>>();
let told = 0;
for (const p of draftPool) {
  const f = playerFile(p), who = `${p.playerName} ${p.spanLabel}`;
  ok('one to four badges, no two alike', f.badges.length >= 1 && f.badges.length <= 4 && new Set(f.badges.map((x) => x.text)).size === f.badges.length, who);
  ok('something good about everybody', f.badges.some((x) => !x.bad), who);
  for (const end of ['attack', 'defense'] as const) ok('a few words for the report', brief(p, end).length >= 8 && brief(p, end).length <= 58 && !odd.test(brief(p, end)), `${who} "${brief(p, end)}"`);
  if (!drafted.has(p)) continue;
  // the other end: whom he guards and how to attack him, in whole sentences that say something about him and nothing twice
  const d = defenderFile(p), says = d.attack, facts = [attackFacts(p), defenseFacts(p)];
  ok('whom he guards', d.guards.length >= 3 && d.guards.length <= 5 && d.guards.every((x) => Number.isFinite(x.v) && Math.abs(x.v) <= 3) && new Set(d.guards.map((x) => x.who)).size === d.guards.length, `${who} ${JSON.stringify(d.guards)}`);
  ok('one to three ways to attack him', d.attack.length >= 1 && d.attack.length <= 3 && d.badges.length >= 1, `${who} ${d.attack}`);
  ok('whole sentences', says.every((x) => /^[A-Z].*\.$/.test(x) && x.length <= 70 && !odd.test(x)) && new Set(says).size === says.length, `${who} ${says.join(' ')}`);
  // a number, what it counts and somebody to measure it by, or nothing
  for (const l of facts) ok('up to three numbers', l.length <= 3 && l.every((x) => /^[\d.,×%]+$/.test(x.n) && x.n.length <= 5 && /^(Defensive|All-Defense|[a-z]).*\.$/.test(x.says) && x.says.length <= 150 && !odd.test(x.says)), `${who} ${JSON.stringify(l)}`);
  ok('he is not measured by himself', facts.flat().every((x) => !x.says.includes(p.playerName)), `${who} ${JSON.stringify(facts)}`);
  // blocks and steals before 1973 were never counted
  ok('numbers that were counted', Number(p.spanLabel.slice(0, 4)) >= 1973 || !facts.flat().some((x) => /steal|block/.test(x.says)), `${who} ${JSON.stringify(facts)}`);
  if (facts[0].length + facts[1].length) told++;
  for (const x of facts.flat()) same.set(`${x.n} ${x.says}`, (same.get(`${x.n} ${x.says}`) ?? new Set()).add(p.playerName));
  ok('a good defender is not the one to go at', d.guards[0].v < 0.5 || !d.attack.some((x) => /^Go at him/.test(x)), who);
  if (seen.size && checks % 8 === 0) {
    const l = [...ownShots(p), ...ownPlays(p)], stops = ownStops(p), like = playsLike(p), c = clubOf(p);
    ok('shares between nothing and all', l.every((x) => x.his >= 0 && x.his <= 1 && x.others >= 0 && x.others <= 1 && /^[A-Z]/.test(x.what)) && ownShots(p).every((x) => x.his > x.others), `${who} ${JSON.stringify(l)}`);
    ok('compared in words', [...l, ...stops].every((x) => Number.isFinite(x.z) && /^[A-Z0-9].*\.$/.test(x.says) && !odd.test(x.says)) && stops.length >= 2 && (Number(p.spanLabel.slice(0, 4)) >= 1973 || !stops.some((x) => /Steals|Blocks/.test(x.what))), `${who} ${JSON.stringify([...l, ...stops])}`);
    ok('three others who play like him', like.length === 3 && new Set([p, ...like].map((x) => x.playerName)).size === 4, `${who} ${like.map((x) => x.playerName)}`);
    ok('a few others at most did it', !c || (c.others.length <= 4 && !c.others.includes(p.playerName) && (Number(p.spanLabel.slice(0, 4)) >= 1973 || !/steal|block/.test(c.what))), `${who} ${JSON.stringify(c)}`);
  }
  for (const x of traitsOf(p)) seen.set(x.key, (seen.get(x.key) ?? 0) + 1);
}
ok('every trait is somebody’s', Object.keys(TRAITS).every((k) => (seen.get(k as TraitKey) ?? 0) > 10), JSON.stringify([...seen]));
// who they were, by hand: one line each, about people who are here, and the awards it names are his
const names = new Set(draftPool.map((p) => p.playerName)), finals = new Set(finalsMvp.winners.map((x) => x.name.replace(/ *\(.*/, ''))), best = new Set(dpoy.map((x) => x.name.replace(/ *\(.*/, '')));
for (const [n, x] of Object.entries(PLAYER_LINES)) {
  ok('a line about somebody here', names.has(n), n);
  ok('one line', x.length >= 45 && x.length <= 115 && /^[A-Z].*\.$/.test(x) && !odd.test(x) && !/ – | — |!|\?/.test(x), `${n} "${x}"`);
  ok('his Finals MVP', !/Finals MVP/.test(x) || finals.has(n), n);
  ok('his Defensive Player of the Year', !/Defensive Player of the Year/.test(x) || best.has(n), n);
}
ok('no line twice', new Set(Object.values(PLAYER_LINES)).size === Object.keys(PLAYER_LINES).length);
ok('everybody you meet has one', new Set([...draftPool].sort((a, b) => primeOf(b) - primeOf(a)).map((p) => p.playerName)).size > 400 && [...new Set(good.map((p) => p.playerName))].slice(0, 350).every((n) => PLAYER_LINES[n]), [...new Set(good.map((p) => p.playerName))].slice(0, 350).filter((n) => !PLAYER_LINES[n]).join(', '));
const twice = Math.max(...[...same.values()].map((x) => x.size));
ok('hardly a fact is said of many', twice <= 24, [...same].sort((a, b) => b[1].size - a[1].size).slice(0, 3).map(([k, v]) => `${v.size}× ${k}`).join(' | '));
ok('most have something to tell', told >= good.length * 0.85, String(told));
console.log(`${bad ? '✗' : '✓'} player pages: ${checks} checks on ${draftPool.length} cards, ${Object.keys(PLAYER_LINES).length} lines by hand, ${told} of the ${good.length} best with numbers, the commonest on ${twice} pages`);
process.exit(bad ? 1 : 0);
