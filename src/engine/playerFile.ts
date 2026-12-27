import type { PlayerSpan, Position } from '../data/schema';
import { nicknameFor, surnameOf } from '../data/nicknames';
import { hates, loves } from './deskTastes';
import { VOICES, type Speaker } from './deskSeriesTalk';
import { predatesThreePointLine, spanEndYears } from './era';
import { defenderProfile } from './liveDefense';
import { gameThree } from './liveGame';
import { whereFrom } from './planGame';
import { OWN_PAGES, type OwnPage } from './playerOwn';
import { TRAIT_TALK, VERDICT, type TraitKey } from './playerTalk';
import { defenseRating, offenseRating, ratingGrade } from './ratingScale';
import { hashSeed } from './rng';
import { isRimProtector, skill, type Skill } from './skills';
import { teamsForSpan } from './spanTeams';

/** What kind of player he is, in words: true things only, from his real numbers in the years on his card (`playerTalk.ts` has the words). */
export interface PlayerFile {
  badges: { text: string; bad: boolean }[];
  head: string;
  body: string;
  by: Speaker;
  quote: string;
}
const at = <T,>(l: readonly T[], n: number): T => l[((n % l.length) + l.length) % l.length];
const called = (p: PlayerSpan) => nicknameFor(p.playerName) ?? surnameOf(p.playerName);
const isBig = (x: Position) => x === 'C' || x === 'PF';
const BACK: TraitKey[] = ['block', 'poa', 'wing', 'help', 'hands', 'switch', 'glass', 'weakd', 'fouls'];
/** Free throws a game, from his points: the box score has no attempts. */
export function lineTrips(p: PlayerSpan): number {
  const b = p.box, made = b.ppg - 2 * b.fgPct * p.fga - b.threePct * b.threePA;
  return Math.max(0, made / Math.max(0.35, b.ftPct));
}
const cache = new WeakMap<PlayerSpan, { key: TraitKey; much: number }[]>();
/** What is true about him, the loudest first. `much` is how far he stands out: 1 is just enough to say it. */
export function traitsOf(p: PlayerSpan): { key: TraitKey; much: number }[] {
  const known = cache.get(p);
  if (known) return known;
  const b = p.box, s = (k: Skill) => skill(p, k) ?? 50, w = whereFrom(p), t = gameThree(p), d = defenderProfile(p), big = isBig(p.primaryPosition), old = predatesThreePointLine(p.spanLabel), trips = lineTrips(p), def = defenseRating(p), off = offenseRating(p), a = p.offensiveArchetype, counted = spanEndYears(p.spanLabel)[0] > 1974, good = /^[SAB]/.test(ratingGrade(def)), poor = /^(C-|D|F)/.test(ratingGrade(def));
  const out: { key: TraitKey; much: number }[] = [], say = (key: TraitKey, when: boolean, much: number) => when && out.push({ key, much });
  // a scorer who also guards is a scorer first
  const guard = (much: number) => Math.max(1, much * (off - def > 3 ? 0.55 : 1));
  const shooter = !old && b.threePA >= 1.5 && b.threePct >= 0.375 && t.rate >= 0.3;
  say('deep', !old && b.threePA >= 5 && b.threePct >= 0.37 && s('pullUp3') >= 88, 1.2 + (b.threePA - 5) / 3 + (b.threePct - 0.37) * 14);
  say('catch', shooter && s('spotUp') >= 82 && s('selfCreation') < 70, 1.5 + (b.threePct - 0.375) * 16 + t.rate);
  say('move', s('offBall') >= 90 || a === 'Movement Shooter' || a === 'Off Screen Shooter', 1.3 + (s('offBall') - 85) / 20);
  say('create', s('selfCreation') >= 88 && b.ppg >= 18, 1.2 + (b.ppg - 18) / 9);
  say('mid', !big && w.mid >= 0.36 && b.ppg >= 15, 1.2 + (w.mid - 0.36) * 5);
  say('post', a === 'Post Scorer' && b.ppg >= 13 && s('selfCreation') >= 55, 1.7 + (b.ppg - 13) / 11);
  say('rim', !big && s('rimPressure') >= 82 && w.rim >= 0.27 && b.ppg >= 12, 1.1 + (s('rimPressure') - 82) / 18 + (w.rim - 0.27) * 3);
  say('finish', big && w.rim >= 0.6 && a !== 'Post Scorer' && b.ppg >= 6, 1.1 + (w.rim - 0.6) * 2.5);
  say('line', trips >= 7, 1.2 + (trips - 7) / 2.6);
  say('pass', !big && b.apg >= (p.primaryPosition === 'PG' ? 7 : 5.5), 1.3 + (b.apg - (p.primaryPosition === 'PG' ? 7 : 5.5)) / 2);
  say('bigpass', big && b.apg >= (p.primaryPosition === 'C' ? 4 : 5.2), 1.6 + (b.apg - (p.primaryPosition === 'C' ? 4 : 5.2)) / 2.2);
  say('board', s('offGlass') >= 92 && b.rpg >= 7, 1 + (d.oreb36 - 3) / 2.5);
  say('score', b.ppg >= 19, Math.max(1, 1 + (b.ppg - 25) / 6));
  say('stretch', big && !old && b.threePA >= 2 && b.threePct >= 0.345, 1.6 + t.rate + (b.threePct - 0.345) * 8);
  say('block', isRimProtector(p) && (!counted || b.bpg >= 1.5), counted ? 1.4 + (b.bpg - 1.5) / 1.3 : 1.4 + (def - 70) / 9);
  say('poa', !big && good && s('pointOfAttack') >= 88 && (p.defensiveRole === 'Point of Attack' || p.defensiveRole === 'Chaser'), guard(1.4 + (def - 70) / 14));
  say('wing', !big && good && p.defensiveRole === 'Wing Stopper' && off - def < 8, guard(1.5 + (def - 70) / 13));
  say('help', !big && /^[SA]/.test(ratingGrade(def)), guard(1.1 + (def - 78) / 14));
  say('hands', counted && b.spg >= 1.9, 1.2 + (b.spg - 1.9) * 1.6);
  say('switch', big && good && (p.defensiveRole === 'Switch Big' || p.defensiveRole === 'Mobile Big'), 1.4 + (def - 70) / 14);
  say('glass', b.rpg >= 10, 1.2 + (b.rpg - 10) / 3.2);
  say('nothree', !old && (t.rate < 0.06 || b.threePA < 0.8) && !big, 2);
  say('badthree', !old && t.rate >= 0.14 && (b.threePct <= 0.315 || t.pct <= 0.3) && b.threePA >= 0.8, 1.4 + t.rate);
  say('bricks', b.ftPct <= 0.63 && trips >= 2.4, 1.4 + (0.63 - b.ftPct) * 9 + trips / 10);
  say('weakd', poor, 1.4 + (62 - def) / 12);
  say('needs', s('selfCreation') <= 14 && b.ppg < 14, 1.1);
  say('quiet', b.ppg < 8.5, 1.2 + (8.5 - b.ppg) / 5);
  say('hole', b.ppg >= 17 && b.apg <= 1.9, 1.3 + (1.9 - b.apg));
  say('fouls', d.foulIndex >= 1.3, 0.9 + (d.foulIndex - 1.3) * 3);
  say('cold', p.fga >= 15 && b.fgPct <= 0.43 && b.tsPct <= 0.52, 1.3);
  if (!out.some((x) => !TRAIT_TALK[x.key].bad)) out.push({ key: 'steady', much: 1 });
  // the same thing twice is once too many
  const has = (k: TraitKey) => out.some((x) => x.key === k), drop = (k: TraitKey, by: TraitKey) => has(by) && out.splice(0, out.length, ...out.filter((x) => x.key !== k));
  drop('help', 'poa'), drop('help', 'wing'), drop('score', 'create'), drop('needs', 'catch'), drop('needs', 'finish'), drop('needs', 'quiet'), drop('hands', 'poa'), drop('nothree', 'finish'), drop('cold', 'badthree'), drop('stretch', 'deep'), drop('catch', 'stretch');
  cache.set(p, out.sort((x, y) => y.much - x.much));
  return out;
}
function fill(text: string, p: PlayerSpan): string {
  const b = p.box, n: Record<string, string> = { p: called(p), ppg: String(Math.round(b.ppg)), rpg: String(Math.round(b.rpg)), apg: b.apg < 3 ? b.apg.toFixed(1).replace(/\.0$/, '') : String(Math.round(b.apg)), spg: b.spg.toFixed(1), bpg: b.bpg.toFixed(1), tp: String(Math.round(b.threePct * 100)), ft: String(Math.round(b.ftPct * 100)), fta: String(Math.round(lineTrips(p))) };
  return text.replace(/\{(\w+)\}/g, (_, k: string) => n[k] ?? '');
}
/** The page somebody wrote for him, if these are the years it is about. */
export function ownPage(p: PlayerSpan): OwnPage | null {
  const own = OWN_PAGES[p.playerName], y = spanEndYears(p.spanLabel);
  return own && y.every((x) => x >= own.from && x <= own.to) ? own : null;
}
/** Does an expert who has no opinion about the man himself like his kind? */
function likes(who: Speaker, p: PlayerSpan, turn: number): boolean {
  const b = p.box, is = (k: TraitKey) => traitsOf(p).some((x) => x.key === k), end = spanEndYears(p.spanLabel)[0], def = defenseRating(p), off = offenseRating(p);
  switch (who) {
    case 'sosini': return is('deep') || is('catch') || is('move') || is('stretch');
    case 'shyman': return !is('weakd') && def >= 72;
    case 'solin': return is('post') || is('mid') || is('rim');
    case 'binash': return end < 1992;
    case 'jert': return off < 78;
    case 'rotation': return b.ppg < 15;
    case 'rightwing': return !is('cold') && !is('hole') && b.ppg < 22;
    case 'batt': return def >= 72 && off >= 72;
    case 'prab': return is('create') || is('mid');
    case 'onoffsky': return b.tsPct >= 0.565;
    case 'bannerman': return teamsForSpan(p).some((t) => t.code === 'BOS');
    case 'natalie': return p.fga <= 15 || off + def >= 168;
    case 'jeremy': return end >= 1988 && end <= 2000;
    case 'lex': return b.ppg >= 24;
    case 'zoran': return b.apg >= 5;
    case 'moonbat': return turn % 2 === 0;
  }
}
const SIGNERS = Object.keys(VOICES) as Speaker[];
export function playerFile(p: PlayerSpan): PlayerFile {
  const all = traitsOf(p), up = all.filter((x) => !TRAIT_TALK[x.key].bad), down = all.filter((x) => TRAIT_TALK[x.key].bad), own = ownPage(p), turn = hashSeed(p.id);
  // three good things at most and one or two bad ones, as they stand out
  const some = own?.traits ?? [...up.slice(0, 3), ...down.slice(0, up.length > 1 ? 1 : 2)].map((x) => x.key), badges = some.map((k) => ({ text: TRAIT_TALK[k].badge, bad: !!TRAIT_TALK[k].bad }));
  if (own) return { badges, head: own.head, body: own.body, by: own.by, quote: own.quote };
  // the numbers nobody wrote down before 1974 aren't quoted
  const counted = spanEndYears(p.spanLabel)[0] > 1974, words = (x: { key: TraitKey }) => TRAIT_TALK[x.key].say.filter((t) => counted || !/\{[sb]pg\}/.test(t)), named = (t: string) => t.includes('{p}');
  const say = (x: { key: TraitKey }, k: number, name: boolean) => {
    const l = words(x), fit = l.filter((t) => named(t) === name);
    return fill(at(fit.length ? fit : l, turn >>> k), p);
  };
  // what he does best, then what he does at the other end or what else he does, then what he can't
  const first = up[0], other = up.find((x) => x !== first && BACK.includes(x.key) !== BACK.includes(first.key)) ?? up[1], bad = down[0], more = bad ? down[1] && !other && down[1] : up.find((x) => x !== first && x !== other);
  const body = [say(first, 3, true), other && say(other, 5, false), more && say(more, 6, false), bad && say(bad, 7, false)].filter(Boolean);
  if (body.length < 3 && first.key !== 'steady') body.splice(1, 0, fill(at(ALSO, turn >>> 4), p));
  const by = [...SIGNERS].map((who) => ({ who, v: (hashSeed(`${p.playerName}:${who}`) % 100) / 100 + (loves(who, p) ? 0.9 : hates(who, p) ? 0.75 : 0) })).sort((a, b) => b.v - a.v)[0].who;
  return { badges, head: fill(at(TRAIT_TALK[first.key].head, turn >>> 1), p), body: body.join(' '), by, quote: at(VERDICT[by][loves(by, p) || (!hates(by, p) && likes(by, p, turn)) ? 'yes' : 'no'], turn >>> 9) };
}
/** One line about each of them for the report, no two alike: with the ball, or without it. */
export function reportLines(men: PlayerSpan[], end: 'attack' | 'defense'): Record<string, string> {
  const out: Record<string, string> = {}, said = new Set<string>();
  for (const p of men) {
    const own = ownPage(p), turn = hashSeed(p.id), l = traitsOf(p).filter((x) => BACK.includes(x.key) === (end === 'defense')).sort((x, y) => Number(!!TRAIT_TALK[x.key].bad) - Number(!!TRAIT_TALK[y.key].bad)), lines = l.flatMap((x) => TRAIT_TALK[x.key].line.map((_, i, a) => at(a, turn + i)));
    const plain = end === 'defense' ? PLAIN_BACK[ratingGrade(defenseRating(p))[0]] : TRAIT_TALK.steady.line, rest = plain.map((_, i) => at(plain, turn + i));
    out[p.id] = own ? own[end] : ([...lines, ...rest].find((x) => !said.has(x)) ?? rest[0]);
    said.add(out[p.id]);
  }
  return out;
}
/** For a man with one thing to say about him. */
const ALSO = ['Around that: {ppg} points, {rpg} rebounds and {apg} assists a night.', 'His usual night: {ppg} points, {rpg} rebounds, {apg} assists.', 'The rest of his line is {ppg} points, {rpg} rebounds and {apg} assists, and it hardly ever changes.'];
/** A defender with nothing special about him. */
const PLAIN_BACK: Record<string, string[]> = {
  S: ['One of the best there is on this end', 'Take him somewhere else, please'],
  A: ['A very good defender, wherever you go at him', 'Hard to score on. He makes few mistakes'],
  B: ['Solid. Knows where to be', 'Makes you work for it', 'Good enough to be left alone with you'],
  C: ['Holds his own, no more', 'You can score on him, with some patience', 'Average. Try him early', 'Does his part, and that’s all'],
  D: ['You can go at him', 'Not much of a defender'],
  F: ['You can go at him', 'Not much of a defender'],
};
