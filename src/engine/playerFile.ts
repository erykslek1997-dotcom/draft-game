import type { PlayerSpan, Position } from '../data/schema';
import { predatesThreePointLine, spanEndYears } from './era';
import { defenderProfile } from './liveDefense';
import { gameThree } from './liveGame';
import { whereFrom } from './planGame';
import { OWN_PAGES, type OwnPage } from './playerOwn';
import { TRAITS, type TraitKey } from './playerTalk';
import { defenseRating, offenseRating, ratingGrade } from './ratingScale';
import { isRimProtector, skill, type Skill } from './skills';

/**
 * What kind of player he is and how he plays, from his real numbers in the years on his card and from what he shoots in this game. Plain
 * sentences with a reason in them (2026-12-27, the user: "przydałaby się większa analiza pod naszą grę i mniej AI vibes"); what he does
 * against the other five is in `components/planMan.ts`.
 */
export interface PlayerFile {
  badges: { text: string; bad: boolean }[];
  /** How he plays, a sentence each. */
  text: string[];
}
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
  if (!out.some((x) => !TRAITS[x.key].bad)) out.push({ key: 'steady', much: 1 });
  // the same thing twice is once too many
  const has = (k: TraitKey) => out.some((x) => x.key === k), drop = (k: TraitKey, by: TraitKey) => has(by) && out.splice(0, out.length, ...out.filter((x) => x.key !== k));
  drop('help', 'poa'), drop('help', 'wing'), drop('score', 'create'), drop('needs', 'catch'), drop('needs', 'finish'), drop('needs', 'quiet'), drop('hands', 'poa'), drop('nothree', 'finish'), drop('cold', 'badthree'), drop('stretch', 'deep'), drop('catch', 'stretch');
  cache.set(p, out.sort((x, y) => y.much - x.much));
  return out;
}
/** The page somebody wrote for him, if these are the years it is about. */
export function ownPage(p: PlayerSpan): OwnPage | null {
  const own = OWN_PAGES[p.playerName], y = spanEndYears(p.spanLabel);
  return own && y.every((x) => x >= own.from && x <= own.to) ? own : null;
}
const pct = (v: number) => `${Math.round(v * 100)}%`;
const list = (l: string[]) => l.join(', ').replace(/, ([^,]*)$/, ' and $1');
/** How many of his shots here are threes, in words: a man in a five of stars takes a few less than his own rate says. */
const threesHere = (rate: number) => (rate >= 0.62 ? 'most' : rate >= 0.45 ? 'about half' : rate >= 0.3 ? 'about a third' : rate >= 0.18 ? 'about a fifth' : 'a few');
const realThree = (p: PlayerSpan) => (predatesThreePointLine(p.spanLabel) ? 0 : p.box.threePA / Math.max(1, p.fga));
/** What he did in the years on his card, and where he did it from. Where from is only in words: for the old years it is an estimate. */
function scoring(p: PlayerSpan): string {
  const b = p.box, w = whereFrom(p), three = realThree(p), rim = ((1 - three) * w.rim) / Math.max(0.01, w.rim + w.mid), mid = 1 - three - rim;
  const l = ([['at the rim', rim], ['from mid-range', mid], ['from three', three]] as [string, number][]).sort((x, y) => y[1] - x[1]), [[a, most], [c]] = l;
  const did = list([`${Math.round(b.ppg)} points`, ...(b.rpg >= 8 ? [`${Math.round(b.rpg)} rebounds`] : []), ...(b.apg >= 5 ? [`${Math.round(b.apg)} assists`] : [])]);
  return `He averaged ${did} a game. ${most >= 0.55 ? `Most of his shots came ${a}` : most - l[2][1] < 0.14 ? 'He shot from everywhere on the floor' : `His shots came mostly ${a} and ${c}`}.`;
}
function making(p: PlayerSpan): string | null {
  const s = (k: Skill) => skill(p, k) ?? 50, own = s('selfCreation'), big = isBig(p.primaryPosition);
  if (own >= 88 && p.box.ppg >= 17) return p.offensiveArchetype === 'Post Scorer' && big ? 'He can get a shot by himself in the post.' : 'He gets his own shot and doesn’t need a play for it.';
  if (s('offBall') >= 90) return 'He gets open by moving without the ball, so his man has to follow him all the time.';
  return own <= 35 ? 'He rarely creates a shot himself and needs somebody to find him.' : null;
}
/** The three-point shot: his own, and what he does with it here, if that is another thing. */
function threes(p: PlayerSpan): string {
  const t = gameThree(p), old = predatesThreePointLine(p.spanLabel), took = p.box.threePA, more = t.rate - realThree(p) >= 0.15, here = `Here ${threesHere(t.rate)} of his shots are threes, and he should make about ${pct(t.pct)}.`;
  if (t.rate < 0.06) return old ? 'He played before the three-point line and doesn’t shoot threes here, either.' : 'He doesn’t shoot threes, so his man can leave him and help inside.';
  if (old) return `There was no three-point line in his day. ${here}`;
  const means = p.box.threePct <= 0.315 || t.pct <= 0.3 ? 'so teams can leave him open there' : p.box.threePct >= 0.375 && took >= 2.5 ? 'so his man can’t leave him' : null, a = took < 0.95 ? null : Math.round(took);
  const own = a ? `He made ${pct(p.box.threePct)} of his ${a === 1 ? 'one three' : `${a} threes`} a game${means ? `, ${means}` : ''}.` : `He hardly shot threes${p.box.threePct < 0.33 ? ', so his man can leave him and help inside' : ''}.`;
  return more ? `${own} ${here}` : own;
}
function more(p: PlayerSpan): string[] {
  const all = traitsOf(p).map((x) => x.key), is = (k: TraitKey) => all.includes(k), out: string[] = [], ft = pct(p.box.ftPct);
  if (is('pass') || is('bigpass')) out.push('He passes well, so a double-team leaves somebody else open.');
  if (is('bricks')) out.push(`He made only ${ft} of his free throws, so a foul costs less than a layup.`);
  else if (is('line')) out.push(`He draws a lot of fouls and made ${ft} of his free throws.`);
  if (is('board')) out.push('He goes after missed shots, and somebody has to box him out.');
  if (is('hole') && !out.length) out.push('He rarely passes once he has the ball.');
  return out;
}
function guarding(p: PlayerSpan): string {
  const g = ratingGrade(defenseRating(p))[0], role = p.defensiveRole, rim = isRimProtector(p), ball = role === 'Point of Attack' || role === 'Chaser', fouls = defenderProfile(p).foulIndex >= 1.3;
  const what =
    g === 'S' || g === 'A'
      ? rim ? 'On defense he protects the rim, and shots there get harder with him on the floor' : ball ? 'On defense he takes the best guard and makes his shots harder' : role === 'Wing Stopper' ? 'On defense he takes the best wing and makes his shots harder' : 'He is a very good defender, both on his man and in help'
      : g === 'B' ? (rim ? 'On defense he protects the rim' : 'He is a solid defender')
      : g === 'C' ? 'He is an average defender'
      : 'He is a weak defender, and the man he guards gets good shots';
  return `${what}${fouls ? '. He also fouls a lot' : ''}.`;
}
export function playerFile(p: PlayerSpan): PlayerFile {
  const all = traitsOf(p), up = all.filter((x) => !TRAITS[x.key].bad), down = all.filter((x) => TRAITS[x.key].bad), own = ownPage(p);
  // three good things at most and one or two bad ones, as they stand out
  const some = own?.traits ?? [...up.slice(0, 3), ...down.slice(0, up.length > 1 ? 1 : 2)].map((x) => x.key), badges = some.map((k) => ({ text: TRAITS[k].text, bad: !!TRAITS[k].bad }));
  return { badges, text: own ? [own.text] : [scoring(p), making(p), threes(p), ...more(p).slice(0, 2), guarding(p)].filter((x): x is string => !!x) };
}
/** What he is, in a few words for the report: with the ball, or without it. What he does well comes first. */
export function brief(p: PlayerSpan, end: 'attack' | 'defense'): string {
  const own = ownPage(p)?.traits, l = (own ?? traitsOf(p).map((x) => x.key)).filter((k) => BACK.includes(k) === (end === 'defense')).slice(0, 2).sort((a, b) => Number(!!TRAITS[a].bad) - Number(!!TRAITS[b].bad)), g = ratingGrade(defenseRating(p))[0];
  if (!l.length) return end === 'attack' ? TRAITS.steady.text : g === 'S' || g === 'A' ? 'Strong defender' : g === 'B' ? 'Solid defender' : g === 'C' ? 'Average defender' : TRAITS.weakd.text;
  return l.map((k, i) => (i ? TRAITS[k].text[0].toLowerCase() + TRAITS[k].text.slice(1) : TRAITS[k].text)).join(', ');
}
