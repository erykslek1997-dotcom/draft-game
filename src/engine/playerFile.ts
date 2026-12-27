import { allDefenseSelections } from './defensiveAccolades';
import type { PlayerSpan, Position } from '../data/schema';
import { predatesThreePointLine, spanEndYears } from './era';
import { defenderProfile } from './liveDefense';
import { gameThree } from './liveGame';
import { whereFrom } from './planGame';
import { aloneOf, clubOf, likes } from './playerFacts';
import { OWN_PAGES, type OwnPage } from './playerOwn';
import { TRAITS, type TraitKey } from './playerTalk';
import { defenseRating, offenseRating, ratingGrade } from './ratingScale';
import { isRimProtector, skill, type Skill } from './skills';

/**
 * What kind of player he is and how he plays, from his real numbers in the years on his card and from what he shoots in this game. Plain
 * sentences with a reason in them (2026-12-27, the user: "przydałaby się większa analiza pod naszą grę i mniej AI vibes"); what he does
 * against the other five is in `components/planAhead.ts`.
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
/** One of a few ways to say the same thing, always the same one for him: a team's pages are read one after another. */
const said = (p: PlayerSpan, ...ways: string[]) => ways[[...p.playerName].reduce((v, c) => (v * 31 + c.charCodeAt(0)) >>> 0, 7) % ways.length];
/** The company his numbers keep. */
function company(p: PlayerSpan): string | null {
  const c = clubOf(p);
  if (!c) return null;
  return c.others.length ? `Of all the players here, only ${list(c.others)} also averaged at least ${c.what}.` : `Nobody else here averaged at least ${c.what}.`;
}
/** Where his baskets come from, and what a defense can do about it. */
function making(p: PlayerSpan): string | null {
  const s = (k: Skill) => skill(p, k) ?? 50, own = aloneOf(p), lead = s('selfCreation'), big = isBig(p.primaryPosition);
  if (own != null ? own >= 0.58 && p.box.ppg >= 15 : lead >= 88 && p.box.ppg >= 17)
    return big ? said(p, 'Give him the ball in the post and he gets a shot, with or without help.', 'One man rarely stops him once he has turned to the basket.') : said(p, 'He needs no play and no pass, so the best moment to stop him is before he has the ball.', 'He can start from nothing. Good defenses make him give the ball up early.', 'When a play breaks down, he is the one who gets the ball.');
  if (s('offBall') >= 90) return said(p, 'He is most dangerous when he doesn’t have the ball, because he never stands still.', 'Lose sight of him for a second and he is already behind a screen.');
  if (own != null ? own <= 0.3 : lead <= 35) return big ? said(p, 'He finishes what others start, so take away the pass first.', 'Most of his work is done before he gets the ball, and the pass has to come on time.') : said(p, 'He waits for the pass. If nobody around him can create, he won’t either.', 'He is only as good as the man who passes him the ball.');
  return null;
}
/** The three-point shot, where there is something to know about it: here it is often another thing than it really was. */
function threes(p: PlayerSpan): string | null {
  const t = gameThree(p), old = predatesThreePointLine(p.spanLabel), took = p.box.threePA;
  if (t.rate < 0.03) return old ? 'He played before the three-point line and won’t shoot from there now, either.' : said(p, 'He doesn’t shoot threes, so his man can stand in the lane.', 'Nobody has to follow him to the three-point line.');
  if (old) return `He never had a three-point line. Here ${threesHere(t.rate)} of his shots are threes, and he should make about ${pct(t.pct)}.`;
  if (p.box.threePct <= 0.315 || t.pct <= 0.3) return said(p, 'Teams are happy when he takes a three.', 'He takes threes, but nobody runs out to stop them.');
  return p.box.threePct >= 0.395 && took >= 2.5 ? said(p, 'His man can’t leave him, not even for a second.', 'Whoever helps off him usually sees the ball go in.') : null;
}
function more(p: PlayerSpan): string[] {
  const all = traitsOf(p).map((x) => x.key), is = (k: TraitKey) => all.includes(k), out: string[] = [], ft = pct(p.box.ftPct);
  if (is('pass') || is('bigpass')) out.push(said(p, 'Send two men at him and he finds the one who is open.', 'He sees the help coming and passes before it gets there.', 'A second man on him is a gift to one of his teammates.'));
  if (is('bricks')) out.push(`A foul costs less than a layup with him: he made ${ft} of his free throws.`);
  else if (is('line')) out.push(said(p, 'He gets to the line a lot, so whoever guards him has to watch his own fouls.', 'He is good at getting his man into foul trouble.'));
  if (is('board')) out.push(said(p, 'Somebody has to box him out on every shot.', 'A miss is only half a stop when he is under the rim.'));
  if (is('hole')) out.push('The ball rarely leaves his hands again, so a second man on him costs little.');
  return out;
}
/** For somebody there is little to tell about: where his shots came from, in words, because for the old years it is an estimate, and how many. */
function habits(p: PlayerSpan): string[] {
  const w = whereFrom(p), three = realThree(p), took = Math.round(p.box.threePA), rim = ((1 - three) * w.rim) / Math.max(0.01, w.rim + w.mid), n = Math.round(p.fga), shot = likes(p);
  const [[a, most], [b], [, least]] = ([['at the rim', rim], ['from mid-range', 1 - three - rim], ['from three', three]] as [string, number][]).sort((x, y) => y[1] - x[1]);
  return [
    shot ? said(p, `He likes the ${shot}.`, `The ${shot} is the shot to take away from him.`, `When he can choose, he takes the ${shot}.`) : '',
    took >= 2 && !shot ? said(p, `He took ${took} threes a game and made ${pct(p.box.threePct)}.`, `He made ${pct(p.box.threePct)} of his threes on ${took} tries a game.`) : '',
    most >= 0.55 ? `Most of his shots came ${a}.` : most - least < 0.14 ? 'He shot from everywhere, so there is no one spot to take away.' : `His shots came mostly ${a} and ${b}.`,
    n >= 16 ? said(p, `He took ${n} shots a game, and few plays ended without him.`, `With ${n} shots a game he was the first choice of his team.`) : n <= 6 ? said(p, `He took ${n} shots a game and stayed out of the way.`, `With ${n} shots a game he was never the first choice.`) : `He took ${n} shots a game.`,
  ].filter(Boolean);
}
/** All-Defense, first or second team, in the years of this card. */
export const voted = (p: PlayerSpan) => allDefenseSelections(p) > 0;
/** What a team gets from him at that end, in one sentence. */
export function guarding(p: PlayerSpan): string {
  const g = ratingGrade(defenseRating(p))[0], role = p.defensiveRole, rim = isRimProtector(p), ball = role === 'Point of Attack' || role === 'Chaser', fouls = defenderProfile(p).foulIndex >= 1.3, weak = traitsOf(p).some((x) => x.key === 'weakd'), man = ball ? 'guard' : 'wing';
  const what =
    weak || g === 'D' || g === 'F' ? said(p, 'On defense he is the one teams look for', 'On defense he needs somebody behind him')
      : g === 'S' || g === 'A' ? (rim ? said(p, 'On defense he turns drives into jumpers, because nobody likes to finish over him', 'With him at the rim the other four can press up on their men') : ball || role === 'Wing Stopper' ? said(p, `On defense he takes the best ${man}, and that ${man} works for every shot`, `Put him on the best ${man} and forget about it`) : said(p, 'On defense he needs no help and has time to give some', 'On defense he covers for the mistakes of others'))
      // voted among the best at it, and good here: more than "holds his own"
      : g === 'B' && voted(p) ? (rim ? 'The league voted him All-Defense for what he does at the rim' : said(p, 'The league voted him All-Defense, and few men get past him', 'He made the All-Defense team, and you have to work for a shot over him'))
      : g === 'C' && voted(p) ? 'He made the All-Defense team, but a top scorer still gets past him'
      : g === 'B' ? (rim ? 'On defense he holds the rim' : said(p, 'On defense he can be left alone with most players', 'On defense he holds his own'))
      : said(p, 'On defense he does his job and no more', 'On defense he neither helps nor hurts much');
  return `${what}${fouls ? ', but he fouls a lot' : ''}.`;
}
function told(p: PlayerSpan): string[] {
  const l = [company(p), making(p), threes(p), ...more(p).slice(0, 2)].filter((x): x is string => !!x);
  return [...habits(p).slice(0, Math.max(l.length < 4 ? 1 : 0, 3 - l.length)), ...l, guarding(p)];
}
export function playerFile(p: PlayerSpan): PlayerFile {
  const all = traitsOf(p), up = all.filter((x) => !TRAITS[x.key].bad), down = all.filter((x) => TRAITS[x.key].bad), own = ownPage(p);
  // three good things at most and one or two bad ones, as they stand out
  const some = own?.traits ?? [...up.slice(0, 3), ...down.slice(0, up.length > 1 ? 1 : 2)].map((x) => x.key), badges = some.map((k) => ({ text: TRAITS[k].text, bad: !!TRAITS[k].bad }));
  return { badges, text: own ? [own.text] : told(p) };
}
/** The one or two things he is known for with the ball, or without it. What he does well comes first. */
export const knownFor = (p: PlayerSpan, end: 'attack' | 'defense'): TraitKey[] =>
  (ownPage(p)?.traits ?? traitsOf(p).map((x) => x.key)).filter((k) => BACK.includes(k) === (end === 'defense')).slice(0, 2).sort((a, b) => Number(!!TRAITS[a].bad) - Number(!!TRAITS[b].bad));
/** The same in a few words for the report. */
export function brief(p: PlayerSpan, end: 'attack' | 'defense'): string {
  const l = knownFor(p, end), g = ratingGrade(defenseRating(p))[0];
  if (!l.length) return end === 'attack' ? TRAITS.steady.text : g === 'S' || g === 'A' ? 'Strong defender' : g === 'B' ? 'Solid defender' : g === 'C' ? 'Average defender' : TRAITS.weakd.text;
  return l.map((k, i) => (i ? TRAITS[k].text[0].toLowerCase() + TRAITS[k].text.slice(1) : TRAITS[k].text)).join(', ');
}
