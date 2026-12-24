/**
 * The drawn highlights tell the game that was played: over many seeded games, every shown play has the
 * engine's own scorer, passer, blocker, stealer and rebounder, the board ends on the final score, and
 * no figure jumps or gets lost. Run: npx tsx scripts/testHighlights.ts [games] [first seed]
 */
import { getBodyWeightLbs, getHeightInches } from '../src/data/heightLookup';
import { LEGEND_FIVES } from '../src/engine/dailyMeta';
import { legendLineup, simulateLiveGame, type LiveGameResult } from '../src/engine/liveGame';
import { callOf } from '../src/broadcast/calls';
import { castOf } from '../src/broadcast/cast';
import { SIDES, happened, planHighlights, truthful } from '../src/broadcast/highlights';

const fake = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, set: () => true }) as never;
Object.assign(globalThis, { Image: class {}, document: { createElement: () => ({ getContext: () => fake, style: {} }) } });
const { createLab } = await import('../src/broadcast/stage');

const N = Number(process.argv[2] ?? 60);
const S0 = Number(process.argv[3] ?? 0);
let bad = 0;
const fail = (s: string) => {
  if (bad++ < 40) console.log('✗', s);
};
const kinds: Record<string, number> = {};
const seen: Record<string, number> = {};
const sheets: Record<string, number> = {};
let lines = 0;
/** The names the sheets are written with. */
const WRITTEN: Record<string, string> = { lil: 'Lillard', dre: 'Drexler', pie: 'Pierce', hor: 'Horford', dun: 'Duncan', par: 'Parker', car: 'Carter', mar: 'Pippen', mob: 'Mobley', sha: 'Shaq' };
const NAMES = new RegExp(`\\b(${Object.values(WRITTEN).join('|')})\\b`, 'g');
let plays = 0;
let flows = 0;
let ms = 0;
let worst = 0;
for (let s = S0; s < S0 + N; s++) {
  const [a, b] = [LEGEND_FIVES[s % LEGEND_FIVES.length], LEGEND_FIVES[(s * 7 + 3) % LEGEND_FIVES.length]].map((l) => legendLineup(l));
  if (!a || !b) continue;
  const game: LiveGameResult = simulateLiveGame(a, b, ((s * 5) % 21) - 10, `hl:${s}`);
  const cast = castOf(game, { height: getHeightInches, weight: getBodyWeightLbs });
  const lab = createLab(cast.men, {}, { a: '#fff', b: '#000' });
  game.moments.forEach((_, i) => {
    const w = happened(game, i);
    if (w) seen[w.kind] = (seen[w.kind] ?? 0) + 1;
  });
  const t0 = performance.now();
  const list = planHighlights(game, lab, { heights: cast.heights, words: (i) => callOf(game, i, ['You', 'AI']) });
  const took = performance.now() - t0;
  ms += took;
  worst = Math.max(worst, took);
  if (list.length < 9) fail(`game ${s}: only ${list.length} plays`);
  let prev: { play: ReturnType<typeof lab.build>; t: number } | null = null;
  list.forEach((h, k) => {
    plays++;
    kinds[h.what.kind] = (kinds[h.what.kind] ?? 0) + 1;
    sheets[h.spec.n] = (sheets[h.spec.n] ?? 0) + 1;
    if (k && h.i <= list[k - 1].i) fail(`game ${s}: order`);
    if (h.flow) flows++;
    const P = lab.build(h.spec, h.flow ? prev : null);
    const at = `game ${s} #${h.i} "${game.moments[h.i].play!.text}" as ${h.spec.n}${h.flow ? ' (flows)' : ''}`;
    const no = truthful(h.what, P);
    if (no) fail(`${at}: ${no}`);
    if (new Set([...h.spec.at, ...h.spec.df]).size !== 10) fail(`${at}: not ten men`);
    // independent of the picker: the words name the men in the picture
    const said = h.what.kind === 'ft' ? 'x' : h.spec.big;
    if (!said || /[{}]|undefined/.test(said)) fail(`${at}: says "${said}"`);
    const text = game.moments[h.i].play!.text;
    const side = game.moments[h.i].play!.side;
    const first = P.ev.filter((e) => !e[1].clank).pop() ?? P.ev[0];
    const hero = h.what.kind === 'block' ? first[1].hot! : first[1].by;
    if (h.what.kind !== 'ft' && !h.spec.big.includes(game.labels[side][SIDES[side].indexOf(hero)])) fail(`${at}: the call "${h.spec.big}" is about somebody else`);
    if (!text.startsWith(game.labels[side][SIDES[side].indexOf(hero)])) fail(`${at}: hero is ${hero}`);
    for (const id of [...SIDES[0], ...SIDES[1]]) {
      let was = P.men[id].spot(0.02);
      for (let t = 0.06; t < P.out; t += 0.04) {
        const q = P.men[id].spot(t);
        if (!Number.isFinite(q[0]) || !Number.isFinite(q[1])) return fail(`${at}: ${id} lost at ${t.toFixed(2)}`);
        const d = Math.hypot(q[0] - was[0], q[1] - was[1]);
        if (d > 26) return fail(`${at}: ${id} jumps ${d.toFixed(0)} at ${t.toFixed(2)}`);
        was = q;
      }
    }
    // the words on the way: every name in the sheet turns into the man standing in that place
    const sheet = lab.Q.find((q) => q.n === h.spec.n)!;
    const own = sheet.s === 'a' ? 0 : 1;
    const place = new Map([...SIDES[own], ...SIDES[1 - own]].map((id, j) => [WRITTEN[id], j]));
    const called = [...h.spec.at, ...h.spec.df].map((id) => {
      const q = (SIDES[0] as readonly string[]).includes(id) ? 0 : 1;
      return game.labels[q][(SIDES[q] as readonly string[]).indexOf(id)];
    });
    const plain = (x: string) => x.replace(/\b(left|right)\b/g, '*');
    for (const [, , , words] of sheet.k) {
      if (!words || words.search(NAMES) < 0) continue;
      const should = plain(words.replace(NAMES, (n) => called[place.get(n)!]));
      const like = new RegExp(`^${plain(words).replace(/[.*?()]/g, '\\$&').replace(NAMES, '.+?')}$`);
      const said = P.say.map((l) => plain(l[1])).filter((l) => like.test(l));
      lines += said.length;
      if (said.length && !said.includes(should)) fail(`${at}: should say "${should}", says "${said[0]}"`);
    }
    prev = { play: P, t: P.out };
  });
  const end = game.moments[game.moments.length - 1];
  if (end.score[0] !== game.final[0] || end.score[1] !== game.final[1]) fail(`game ${s}: last moment is not the final`);
}
console.log({ games: N, plays, flows, msPerGame: Math.round(ms / N), worst: Math.round(worst) });
console.log('lines with names', lines);
console.log('happened', seen);
console.log('shown', kinds);
console.log('sheets', sheets);
console.log(bad ? `FAIL ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
