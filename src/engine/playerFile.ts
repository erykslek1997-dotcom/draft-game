import { allDefenseSelections } from './defensiveAccolades';
import { PLAYER_LINES } from '../data/playerLines';
import type { PlayerSpan, Position } from '../data/schema';
import { predatesThreePointLine, spanEndYears } from './era';
import { defenderProfile } from './liveDefense';
import { gameThree } from './liveGame';
import { whereFrom } from './planGame';
import { TRAITS, type TraitKey } from './playerTalk';
import { defenseRating, offenseRating, ratingGrade } from './ratingScale';
import { isRimProtector, skill, type Skill } from './skills';

/**
 * What kind of player he is: who he was in one line written by hand (`data/playerLines.ts`), and badges from his real numbers in the years on
 * his card and from what he shoots in this game. The numbers worth telling are in `playerNumbers.ts`, what he does against the other five in
 * `components/planAhead.ts`. No sentences put together by a rule (2026-12-27, the user: "czuć że teksty są generowane").
 */
export interface PlayerFile {
  badges: { text: string; bad: boolean }[];
  /** Who he was, if somebody wrote it down. */
  line: string | null;
}
const isBig = (x: Position) => x === 'C' || x === 'PF';
const BACK: TraitKey[] = ['block', 'poa', 'wing', 'help', 'hands', 'switch', 'glass', 'weakd', 'fouls'];
/** Free throws a game, from his points: the box score has no attempts. */
export function lineTrips(p: PlayerSpan): number {
  const b = p.box, made = b.ppg - 2 * b.fgPct * p.fga - b.threePct * b.threePA;
  return Math.max(0, made / Math.max(0.35, b.ftPct));
}
/** Where the numbers of those years miss what everybody saw. `from`, `to`: the seasons (their end years) it is true of. */
const OWN_TRAITS: Record<string, { from: number; to: number; traits: TraitKey[] }> = {
  'Dennis Rodman': { from: 1988, to: 1998, traits: ['glass', 'switch', 'quiet'] },
  'Draymond Green': { from: 2014, to: 2024, traits: ['help', 'switch', 'bigpass'] },
};
const cache = new WeakMap<PlayerSpan, { key: TraitKey; much: number }[]>();
/** What is true about him, the loudest first. `much` is how far he stands out: 1 is just enough to say it. */
export function traitsOf(p: PlayerSpan): { key: TraitKey; much: number }[] {
  const known = cache.get(p);
  if (known) return known;
  const b = p.box, s = (k: Skill) => skill(p, k) ?? 50, w = whereFrom(p), t = gameThree(p), d = defenderProfile(p), big = isBig(p.primaryPosition), old = predatesThreePointLine(p.spanLabel), trips = lineTrips(p), def = defenseRating(p), off = offenseRating(p), a = p.offensiveArchetype, counted = spanEndYears(p.spanLabel)[0] > 1974, good = /^[SAB]/.test(ratingGrade(def)), poor = /^(C-|D|F)/.test(ratingGrade(def));
  const out: { key: TraitKey; much: number }[] = [], say = (key: TraitKey, when: boolean, much: number) => when && out.push({ key, much });
  // a scorer who also guards is a scorer first
  const guard = (much: number) => Math.max(1, much * (off - def > 3 ? 0.55 : 1));
  const shooter = !old && b.threePA >= 1.5 && b.threePct >= 0.375 && t.rate >= 0.15;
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
  say('nothree', !old && (t.rate < 0.03 || b.threePA < 0.8) && !big, 2);
  say('badthree', !old && t.rate >= 0.07 && (b.threePct <= 0.315 || t.pct <= 0.3) && b.threePA >= 0.8, 1.4 + t.rate);
  say('bricks', b.ftPct <= 0.63 && trips >= 2.4, 1.4 + (0.63 - b.ftPct) * 9 + trips / 10);
  say('weakd', poor, 1.4 + (62 - def) / 12);
  say('needs', s('selfCreation') <= 14 && b.ppg < 14, 1.1);
  say('quiet', b.ppg < 8.5, 1.2 + (8.5 - b.ppg) / 5);
  say('hole', b.ppg >= 17 && b.apg <= 1.9, 1.3 + (1.9 - b.apg));
  say('fouls', d.foulIndex >= 1.3, 0.9 + (d.foulIndex - 1.3) * 3);
  say('cold', p.fga >= 15 && b.fgPct <= 0.43 && b.tsPct <= 0.52, 1.3);
  if (!out.some((x) => !TRAITS[x.key].bad)) out.push({ key: 'steady', much: 1 });
  // the same thing twice is once too many
  const has = (k: TraitKey) => out.some((x) => x.key === k), drop = (k: TraitKey, by: TraitKey) => has(by) && out.splice(0, out.length, ...out.filter((x) => x.key !== k));
  drop('help', 'poa'), drop('help', 'wing'), drop('score', 'create'), drop('needs', 'catch'), drop('needs', 'finish'), drop('needs', 'quiet'), drop('hands', 'poa'), drop('nothree', 'finish'), drop('cold', 'badthree'), drop('stretch', 'deep'), drop('catch', 'stretch');
  cache.set(p, out.sort((x, y) => y.much - x.much));
  return out;
}
/** What everybody saw and the numbers of those years miss. */
const seen = (p: PlayerSpan): TraitKey[] | null => {
  const own = OWN_TRAITS[p.playerName], y = spanEndYears(p.spanLabel);
  return own && y.every((x) => x >= own.from && x <= own.to) ? own.traits : null;
};
/** All-Defense, first or second team, in the years of this card. */
export const voted = (p: PlayerSpan) => allDefenseSelections(p) > 0;
export function playerFile(p: PlayerSpan): PlayerFile {
  const all = traitsOf(p), up = all.filter((x) => !TRAITS[x.key].bad), down = all.filter((x) => TRAITS[x.key].bad);
  // three good things at most and one or two bad ones, as they stand out
  const some = seen(p) ?? [...up.slice(0, 3), ...down.slice(0, up.length > 1 ? 1 : 2)].map((x) => x.key);
  return { badges: some.map((k) => ({ text: TRAITS[k].text, bad: !!TRAITS[k].bad })), line: PLAYER_LINES[p.playerName] ?? null };
}
/** The one or two things he is known for with the ball, or without it. What he does well comes first. */
export const knownFor = (p: PlayerSpan, end: 'attack' | 'defense'): TraitKey[] =>
  (seen(p) ?? traitsOf(p).map((x) => x.key)).filter((k) => BACK.includes(k) === (end === 'defense')).slice(0, 2).sort((a, b) => Number(!!TRAITS[a].bad) - Number(!!TRAITS[b].bad));
/** The same in a few words for the report. */
export function brief(p: PlayerSpan, end: 'attack' | 'defense'): string {
  const l = knownFor(p, end), g = ratingGrade(defenseRating(p))[0];
  if (!l.length) return end === 'attack' ? TRAITS.steady.text : g === 'S' || g === 'A' ? 'Strong defender' : g === 'B' ? 'Solid defender' : g === 'C' ? 'Average defender' : TRAITS.weakd.text;
  return l.map((k, i) => (i ? TRAITS[k].text[0].toLowerCase() + TRAITS[k].text.slice(1) : TRAITS[k].text)).join(', ');
}
