/**
 * The drawn highlights tell the game that was played: over many seeded games, every shown play has the
 * engine's own scorer, passer, blocker, stealer and rebounder, the board ends on the final score, and
 * no figure jumps or gets lost. Run: npx tsx scripts/testHighlights.ts [games] [first seed] [drawn|teams|stars]
 * `teams`: ten-man rotations out of an All-Time draft, `stars`: twelve a side, as in the All-Star Game.
 */
import { getBodyWeightLbs, getHeightInches } from '../src/data/heightLookup';
import { draftPool } from '../src/data/draftPool';
import type { PlayerSpan, Position } from '../src/data/schema';
import type { Lineup } from '../src/engine/bestFive';
import { LEGEND_FIVES } from '../src/engine/dailyMeta';
import { legendLineup, playPairingGame, prepareTeamPairing, simulateLiveGame, type LiveGameResult, type TeamPairing } from '../src/engine/liveGame';
import { autoAssignRotation } from '../src/engine/rotation';
import type { Team } from '../src/engine/types';
import { BOMB_NAME, maskName, setBombMask } from '../src/components/bombMask';
import { callOf } from '../src/broadcast/calls';
import { castOf } from '../src/broadcast/cast';
import { floors } from '../src/broadcast/floor';
import { soundtrack } from '../src/broadcast/soundtrack';
import { bestPlay } from '../src/broadcast/clip';
import { SIDES, drawn, happened, onFloor, planHighlights, truthful } from '../src/broadcast/highlights';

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
const TEAMS = process.argv[4] === 'teams' || process.argv[4] === 'stars';
/** Full teams with their rotations, dealt from the pool by position: two men for every place, or twelve. */
function team(id: string, seed: number, men: number): Team {
  let x = seed * 6007 + 17;
  const rnd = () => ((x = (x * 48271) % 2147483647), x / 2147483647);
  const roster: PlayerSpan[] = [];
  for (let k = 0; roster.length < men; k++) {
    const l = draftPool.filter((p) => p.primaryPosition === five[k % 5] && !roster.some((r) => r.playerName === p.playerName));
    roster.push(l[Math.floor(rnd() * l.length)]);
  }
  return { id, name: id, draftSlot: 1, isHuman: false, roster, rotation: autoAssignRotation(roster) };
}
const pairs = new Map<number, TeamPairing>();
function teamGame(s: number): LiveGameResult {
  const men = process.argv[4] === 'stars' ? 12 : 10;
  // several games of one pairing: only the first one costs the preparation
  const k = Math.floor(s / 4);
  if (!pairs.has(k)) pairs.set(k, prepareTeamPairing(team('a', k * 2 + 1, men), team('b', k * 2 + 2, men), ((k * 5) % 21) - 10));
  return playPairingGame(pairs.get(k)!, `hl:${s}`, true);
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
const cueMs: number[] = [];
const tops: Record<string, number> = {};
const sounds: Record<string, number> = {};
let subs = 0;
let unseen = 0;
let overtime = 0;
let fouledOut = 0;
let ms = 0;
let worst = 0;
for (let s = S0; s < S0 + N; s++) {
  const [a, b] = TEAMS ? [null, null] : DRAWN ? drawnFives(s) : [LEGEND_FIVES[s % LEGEND_FIVES.length], LEGEND_FIVES[(s * 7 + 3) % LEGEND_FIVES.length]].map((l) => legendLineup(l));
  if (!TEAMS && (!a || !b)) continue;
  const game: LiveGameResult = TEAMS ? teamGame(s) : simulateLiveGame(a!, b!, ((s * 5) % 21) - 10, `hl:${s}`);
  const cast = castOf(game, { height: getHeightInches, weight: getBodyWeightLbs });
  const five = floors(game);
  const lab = createLab(cast.men(five.find((f) => f)!), {}, { a: '#fff', b: '#000' });
  const size = game.labels[0].length;
  game.moments.forEach((_, i) => {
    const w = happened(game, i);
    if (w) seen[w.kind] = (seen[w.kind] ?? 0) + 1;
    if (w && !(five[i] && onFloor(w, five[i]!))) unseen++;
  });
  if (game.quarters[0].length > 4) overtime++;
  if (game.moments[game.moments.length - 1].lines.flat().some((l) => l.pf >= 6)) fouledOut++;
  if (TEAMS && size < 9) fail(`game ${s}: only ${size} men in the rotation`);
  const all = [...cast.names[0], ...cast.names[1]];
  // the '92 and the '01 Horace Grant are one man with one name
  if (new Set(all).size !== new Set(game.players.flat().map((p) => p.playerName)).size) fail(`game ${s}: two men called the same: ${all.join(', ')}`);
  if (process.argv[5] === 'names') console.log(s, all.join(' | '));
  const t0 = performance.now();
  const list = planHighlights(game, lab, { heights: cast.heights, men: cast.men, words: (i) => callOf(game, i, ['You', 'AI'], cast.names) });
  const took = performance.now() - t0;
  const top = bestPlay(game, list, (s % 2) as 0 | 1);
  if (!top || /^(miss|ft)/.test(top.what.kind)) fail(`game ${s}: no play worth sending`);
  else tops[top.what.kind] = (tops[top.what.kind] ?? 0) + 1;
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
    // the ten in the picture are the engine's ten on the floor, each with his own name and size
    const out = five[h.i]!;
    const grown = ([0, 1] as const).map((q) => game.moments[h.i].lines[q].flatMap((l, j) => (l.min > (game.moments[h.i - 1]?.lines[q][j].min ?? 0) + 1e-9 ? [j] : [])));
    grown.forEach((l, q) => { if (l.length && l.join() !== out[q].join()) fail(`${at}: side ${q} has ${l} on the floor, drawn ${out[q]}`); });
    for (const q of [0, 1] as const) SIDES[q].forEach((id, j) => {
      const who = game.players[q][out[q][j]].playerName;
      const w = lab.WHO[id];
      if (w[0] !== cast.names[q][out[q][j]] || (getHeightInches(who) !== undefined && w[1] !== Math.max(69, Math.min(89, getHeightInches(who)!)))) fail(`${at}: ${id} is ${w[0]}, should be ${who}`);
    });
    if (h.flow && out.flat().join() !== five[list[k - 1].i]!.flat().join()) fail(`${at}: flows across a substitution`);
    if (k && out.flat().join() !== five[list[k - 1].i]!.flat().join()) subs++;
    const no = truthful(onFloor(h.what, out)!, P);
    if (no) fail(`${at}: ${no}`);
    if (new Set([...h.spec.at, ...h.spec.df]).size !== 10) fail(`${at}: not ten men`);
    // independent of the picker: the words name the men in the picture
    const said = h.what.kind === 'ft' ? 'x' : h.spec.big;
    if (!said || /[{}]|undefined/.test(said)) fail(`${at}: says "${said}"`);
    const text = game.moments[h.i].play!.text;
    const side = game.moments[h.i].play!.side;
    const first = P.ev.filter((e) => !e[1].clank).pop() ?? P.ev[0];
    const hero = h.what.kind === 'block' ? first[1].hot! : first[1].by;
    if (h.what.kind !== 'ft' && !h.spec.big.includes(cast.names[side][out[side][SIDES[side].indexOf(hero)]])) fail(`${at}: the call "${h.spec.big}" is about somebody else`);
    // and by the box score, not by names: the line that grew is the man in the picture
    // (a technical's free throw is written down with the next trip already in the lines: look one further back)
    const before = game.moments[h.i - (/on the technical/.test(game.moments[h.i - 1]?.play?.text ?? '') ? 2 : 1)];
    const grew = (q: number, k: number, key: 'pts' | 'ast' | 'reb' | 'stl' | 'blk' | 'tov' | 'fga') => game.moments[h.i].lines[q][k][key] - (before?.lines[q][k][key] ?? 0);
    const seat = (id: string) => { const q = (SIDES[0] as readonly string[]).includes(id) ? 0 : 1; return [q, out[q][(SIDES[q] as readonly string[]).indexOf(id)]] as const; };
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
    if (!text.startsWith(game.labels[side][out[side][SIDES[side].indexOf(hero)]])) fail(`${at}: hero is ${hero}`);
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
      return cast.names[q][out[q][(SIDES[q] as readonly string[]).indexOf(id)]];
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
    // the sounds: one for every thing seen, when it is seen
    const c0 = performance.now();
    const cues = soundtrack(P, lab);
    cueMs.push(performance.now() - c0);
    const near = (t: number, ks: string[]) => cues.filter((c) => ks.includes(c.k) && Math.abs(c.t - t) < 0.03).length;
    for (const [t, e] of P.ev) {
      const want = e.clank ? ['rim'] : e.stl ? ['steal'] : e.t === 'BLOCK' ? ['block'] : e.pts ? ['swish', 'slam'] : null;
      if (want && near(t, want) !== 1) fail(`${at}: ${near(t, want)} × ${want.join('/')} at ${t.toFixed(2)}`);
    }
    const thuds = cues.filter((c) => c.k === 'bounce').map((c) => c.t);
    if (thuds.some((t, j) => j && t - thuds[j - 1] < 0.12)) fail(`${at}: two bounces at once`);
    if (cues.some((c) => !Number.isFinite(c.t) || c.t < 0 || !(c.v > 0))) fail(`${at}: a sound out of time`);
    for (const c of cues) sounds[c.k] = (sounds[c.k] ?? 0) + 1;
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
console.log({ games: N, plays, flows, subs, unseen, overtime, fouledOut, msPerGame: Math.round(ms / N), worst: Math.round(worst) });
console.log('lines with names', lines, 'men checked in the box score', counted, forced);
console.log('happened', seen);
console.log('shown', kinds);
console.log('sheets', sheets);
console.log('best play', tops);
console.log('sounds', sounds, 'ms, usual and slowest', cueMs.sort((a, b) => a - b)[cueMs.length >> 1].toFixed(1), cueMs[cueMs.length - 1].toFixed(1));
console.log(bad ? `FAIL ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
