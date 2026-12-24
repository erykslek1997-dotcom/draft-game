/**
 * The drawn highlights tell the game that was played: over many seeded games, every shown play has the
 * engine's own scorer, passer, blocker, stealer and rebounder, the board ends on the final score, and
 * no figure jumps or gets lost. Run: npx tsx scripts/testHighlights.ts [games] [first seed] [drawn]
 */
import { getBodyWeightLbs, getHeightInches } from '../src/data/heightLookup';
import { draftPool } from '../src/data/draftPool';
import type { PlayerSpan, Position } from '../src/data/schema';
import type { Lineup } from '../src/engine/bestFive';
import { LEGEND_FIVES } from '../src/engine/dailyMeta';
import { legendLineup, simulateLiveGame, type LiveGameResult } from '../src/engine/liveGame';
import { BOMB_NAME, maskName, setBombMask } from '../src/components/bombMask';
import { callOf } from '../src/broadcast/calls';
import { castOf } from '../src/broadcast/cast';
import { SIDES, drawn, happened, planHighlights, truthful } from '../src/broadcast/highlights';

const fake = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, set: () => true }) as never;
Object.assign(globalThis, { Image: class {}, document: { createElement: () => ({ getContext: () => fake, style: {} }) } });
const { createLab } = await import('../src/broadcast/stage');

/** `drawn`: fives out of the whole pool, as Draw Five deals them, with the awkward ones forced in turn. */
const DRAWN = process.argv[4] === 'drawn';
const five: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
const surname = (n: string) => n.replace(/ (Jr\.|Sr\.|I+V?)$/, '').split(' ').pop()!;
function drawnFives(seed: number): Lineup[] {
  let x = seed * 7919 + 13;
  const rnd = () => ((x = (x * 48271) % 2147483647), x / 2147483647);
  const taken = new Set<string>();
  const pick = (slot: Position, want: (p: PlayerSpan) => boolean = () => true) => {
    const l = draftPool.filter((p) => p.primaryPosition === slot && !taken.has(p.playerName) && want(p));
    const p = l[Math.floor(rnd() * l.length)];
    if (p) taken.add(p.playerName);
    return p;
  };
  const out: Lineup[] = [{}, {}];
  const need = ['', 'mates', 'across', 'short', 'tall', 'unknown'][seed % 6];
  const put = (t: number, slot: Position, want?: (p: PlayerSpan) => boolean) => (out[t][slot] ??= pick(slot, want));
  if (need === 'mates' || need === 'across') {
    for (let k = 0; k < 200 && !out[0].PF; k++) {
      const p = pick('SG')!;
      const q = pick(need === 'mates' ? 'PF' : 'SF', (o) => surname(o.playerName) === surname(p.playerName));
      if (q) (out[0].SG = p), (out[0].PF = need === 'mates' ? q : pick('PF')), need === 'across' && (out[1].SF = q);
    }
  }
  if (need === 'short') put(0, 'PG', (p) => (getHeightInches(p.playerName) ?? 99) <= 70), put(1, 'C', (p) => (getHeightInches(p.playerName) ?? 0) >= 88);
  if (need === 'tall') put(0, 'C', (p) => (getHeightInches(p.playerName) ?? 0) >= 89), put(1, 'SG', (p) => (getHeightInches(p.playerName) ?? 99) <= 73);
  if (need === 'unknown') put(0, 'SF', (p) => !getHeightInches(p.playerName));
  for (const t of [0, 1]) for (const slot of five) put(t, slot);
  forced[need] = (forced[need] ?? 0) + 1;
  return out;
}
const forced: Record<string, number> = {};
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
let counted = 0;
/** The names the sheets are written with. */
const WRITTEN: Record<string, string> = { lil: 'Lillard', dre: 'Drexler', pie: 'Pierce', hor: 'Horford', dun: 'Duncan', par: 'Parker', car: 'Carter', mar: 'Pippen', mob: 'Mobley', sha: 'Shaq' };
const NAMES = new RegExp(`\\b(${Object.values(WRITTEN).join('|')})\\b`, 'g');
let plays = 0;
let flows = 0;
let ms = 0;
let worst = 0;
for (let s = S0; s < S0 + N; s++) {
  const [a, b] = DRAWN ? drawnFives(s) : [LEGEND_FIVES[s % LEGEND_FIVES.length], LEGEND_FIVES[(s * 7 + 3) % LEGEND_FIVES.length]].map((l) => legendLineup(l));
  if (!a || !b) continue;
  const game: LiveGameResult = simulateLiveGame(a, b, ((s * 5) % 21) - 10, `hl:${s}`);
  const cast = castOf(game, { height: getHeightInches, weight: getBodyWeightLbs });
  const lab = createLab(cast.men, {}, { a: '#fff', b: '#000' });
  game.moments.forEach((_, i) => {
    const w = happened(game, i);
    if (w) seen[w.kind] = (seen[w.kind] ?? 0) + 1;
  });
  const all = [...cast.names[0], ...cast.names[1]];
  // the '92 and the '01 Horace Grant are one man with one name
  if (new Set(all).size !== new Set(game.players.flat().map((p) => p.playerName)).size) fail(`game ${s}: two men called the same: ${all.join(', ')}`);
  if (process.argv[5] === 'names') console.log(s, all.join(' | '));
  const t0 = performance.now();
  const list = planHighlights(game, lab, { heights: cast.heights, words: (i) => callOf(game, i, ['You', 'AI'], cast.names) });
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
    if (h.what.kind !== 'ft' && !h.spec.big.includes(cast.names[side][SIDES[side].indexOf(hero)])) fail(`${at}: the call "${h.spec.big}" is about somebody else`);
    // and by the box score, not by names: the line that grew is the man in the picture
    // (a technical's free throw is written down with the next trip already in the lines: look one further back)
    const before = game.moments[h.i - (/on the technical/.test(game.moments[h.i - 1]?.play?.text ?? '') ? 2 : 1)];
    const grew = (q: number, k: number, key: 'pts' | 'ast' | 'reb' | 'stl' | 'blk' | 'tov' | 'fga') => game.moments[h.i].lines[q][k][key] - (before?.lines[q][k][key] ?? 0);
    const seat = (id: string) => { const q = (SIDES[0] as readonly string[]).includes(id) ? 0 : 1; return [q, (SIDES[q] as readonly string[]).indexOf(id)] as const; };
    const did = (id: string | null | undefined, key: Parameters<typeof grew>[2], what: string) => { if (id && grew(...seat(id), key) < 1) fail(`${at}: ${what} is ${id}, but his line did not grow`); counted++; };
    const seen10 = drawn(P);
    // the board moves by what the picture is worth
    const up = [0, 1].map((q) => game.moments[h.i].score[q] - (game.moments[h.i - 1]?.score[q] ?? 0));
    const worth = P.ev.filter((e) => !e[1].clank).reduce((n, e) => n + e[1].pts, 0);
    if (h.what.kind !== 'ft' && (up[h.what.side] !== worth || up[1 - h.what.side])) fail(`${at}: drawn as ${worth}, the board moves ${up}`);
    if (h.what.kind === 'block') did(seen10.stop, 'blk', 'blocker');
    else if (h.what.kind === 'steal') did(seen10.by, 'stl', 'stealer');
    else if (h.what.pts) did(seen10.by, 'pts', 'scorer');
    else if (h.what.kind.startsWith('miss')) did(seen10.by, 'fga', 'shooter');
    if (h.what.assist !== null) did(seen10.passer, 'ast', 'passer');
    if (h.what.reb) did(seen10.reb, 'reb', 'rebounder');
    if (h.what.kind === 'putback') did(seen10.missBy, 'fga', 'who missed');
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
      return cast.names[q][(SIDES[q] as readonly string[]).indexOf(id)];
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
{
  const game = simulateLiveGame(...(drawnFives(0) as [Lineup, Lineup]), 0, 'bomb');
  const him = game.players[0][1].playerName;
  setBombMask(him);
  const names = castOf(game, { height: getHeightInches, weight: getBodyWeightLbs, mask: maskName }).names;
  if (names[0][1] !== BOMB_NAME) fail(`the Bomb is called ${names[0][1]}`);
  game.moments.forEach((_, i) => {
    if (callOf(game, i, ['You', 'AI'], names).includes(surname(him))) fail(`the call gives the Bomb away: ${him}`);
  });
  setBombMask(null);
}
console.log({ games: N, plays, flows, msPerGame: Math.round(ms / N), worst: Math.round(worst) });
console.log('lines with names', lines, 'men checked in the box score', counted, forced);
console.log('happened', seen);
console.log('shown', kinds);
console.log('sheets', sheets);
console.log(bad ? `FAIL ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
