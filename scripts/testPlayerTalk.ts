import { PLAYER_LINES } from '../src/data/playerLines';
import { PLAYER_TALK } from '../src/data/playerTalk';

/**
 * The hand-written texts about the players (`src/data/playerTalk.ts`): short enough for a card, and not all built alike. The user, 2027-01-01:
 * "to też potrzebuje różnorodności bo wszędzie będziesz używać Will". `npx tsx scripts/testPlayerTalk.ts`
 */
let bad = 0;
const fail = (what: string) => (bad++, console.log(`FAIL ${what}`));
const all = Object.entries(PLAYER_TALK), part = (i: 0 | 1 | 2) => all.map(([n, t]) => [n, t[i]] as const).filter(([, t]) => t), [up, soft, goes] = [part(0), part(1), part(2)];
for (const n of Object.keys(PLAYER_LINES)) if (!PLAYER_TALK[n]) fail(`${n} has no text`);
for (const [what, list, most] of [['up', up, 160], ['soft', soft, 90], ['goes', goes, 80]] as const) {
  const seen = new Set<string>();
  for (const [n, t] of list) {
    if (t.length > most) fail(`${n}, ${what}: ${t.length} characters`);
    if (!/^[A-ZÀ-Ž0-9%].*\.$/.test(t)) fail(`${n}, ${what}: not a whole sentence, "${t}"`);
    if (/[—–·;!?'"]|\.\.|  /.test(t)) fail(`${n}, ${what}: a sign that doesn’t belong here, "${t}"`);
    if (seen.has(t)) fail(`${n}, ${what}: somebody else has it, "${t}"`);
    seen.add(t);
    if (what === 'goes' ? t.split('%').length !== 2 : t.includes('%')) fail(`${n}, ${what}: his name, "${t}"`);
  }
}
/** How many of them start with the same word, or the same two; a name in front is the plain way to say what he does, but not every time. */
function alike(what: string, list: readonly (readonly [string, string])[], one: number, two: number) {
  const words = (t: string, k: number) => t.toLowerCase().replace(/[.,]/g, '').split(' ').slice(0, k).join(' ');
  for (const [k, most] of [[1, one], [2, two]] as const) {
    const n = new Map<string, number>();
    for (const [, t] of list) n.set(words(t, k), (n.get(words(t, k)) ?? 0) + 1);
    for (const [w, c] of n) if (w !== '%' && !w.startsWith('% ') && c > most * list.length) fail(`${what}: ${c} of ${list.length} start with "${w}"`);
  }
}
alike('up', up, 0.12, 0.02);
alike('soft', soft, 0.06, 0.03);
alike('goes', goes, 0.06, 0.03);
const named = goes.filter(([, t]) => t.startsWith('%')).length, will = [...up, ...soft, ...goes].filter(([, t]) => /\bwill\b/i.test(t)).length;
if (named > 0.75 * goes.length) fail(`goes: ${named} of ${goes.length} start with his name`);
if (will > 0.05 * all.length) fail(`"will" in ${will} texts`);
console.log(bad ? `${bad} wrong` : `player texts: ${up.length} what he does, ${soft.length} why him, ${goes.length} how he goes at somebody, "will" ${will} times, all fine`);
if (bad) process.exit(1);
