import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { assistantGuard, NO_FOCUS, nightsOf, type AttackFocus, type DefenseFocus, type Focus, type Orders } from '../engine/liveGame';
import { ATTACKS, DEFENSES, menOf, starOf, tripsIn, weakOf, whereFrom, type Match, type Side } from '../engine/planGame';
import { traitsOf } from '../engine/playerFile';
import { nameOf } from './planWords';

/**
 * What one man means for this match (2026-12-27, the user: "przydałaby się większa analiza pod naszą grę"): what he should score against
 * the other five, with each of them on him and under each plan, and what the man he guards scores. The numbers are the engine's own
 * expectation (`nightsOf`). Against 756 whole games with a plan they were off by 1.8 points for a man, after the minutes he sits.
 */
interface ManIn {
  side: Side;
  /** From the bench: the man he comes in for. */
  instead: PlayerSpan | null;
  pts: number;
  /** Shares of his shots here. */
  rim: number;
  three: number;
  by: PlayerSpan;
  /** The other four of them on him, the best first. */
  others: { p: PlayerSpan; pts: number }[];
  /** What each plan of yours adds to him: your defenses for one of theirs, your attacks for one of yours. */
  plans: Partial<Record<DefenseFocus | AttackFocus, number>>;
  /** The man he guards, what he scores on him, what he adds when his side goes at him, and who would do it better. */
  takes: { p: PlayerSpan; pts: number; hunted: number; best: { p: PlayerSpan; pts: number } };
}
/** A starter sits a few minutes, the star the fewest; he who carries the attack gets tired; and they take the defender you go at out for a while. */
const PLAYS = { star: 0.96, other: 0.9, carries: 0.8, hunted: 0.62 };
const told = (s: Side, focus: Focus): [Orders, Orders] => [s ? NO_FOCUS : { ...NO_FOCUS, focus }, s ? { ...NO_FOCUS, focus } : NO_FOCUS];
/** Everybody as usual, but `d` takes `p`, and whoever had him takes `d`'s man. */
function swapped(off: PlayerSpan[], def: PlayerSpan[], p: PlayerSpan, d: PlayerSpan): Record<string, string> {
  const g = assistantGuard(off, def), was = g[p.id], his = Object.keys(g).find((k) => g[k] === d.id)!;
  return { ...g, [his]: was, [p.id]: d.id };
}
const fivesOf = (m: Match) => m.teams.map((t) => t.five) as [Lineup, Lineup];
/** What everybody should score under these orders, both fives from PG to C. */
function pointsOf(m: Match, fives: [Lineup, Lineup], orders?: [Orders, Orders]): [number[], number[]] {
  const scale = tripsIn(m) / 200, stars = fives.map((f) => menOf(f).indexOf(starOf(menOf(f))));
  return nightsOf(fives, orders).map((l, s) => l.map((x, i) => x.pts * scale * (i === stars[s] ? PLAYS.star : PLAYS.other))) as [number[], number[]];
}
export function manIn(m: Match, p: PlayerSpan): ManIn | null {
  const side: Side = m.teams[0].men.includes(p) ? 0 : 1, other = (1 - side) as Side;
  if (!m.teams[side].men.includes(p)) return null;
  const fives = fivesOf(m), starts = menOf(fives[side]).includes(p), slot = p.primaryPosition, instead = starts ? null : fives[side][slot]!;
  if (!starts) fives[side] = { ...fives[side], [slot]: p };
  const own = menOf(fives[side]), foes = menOf(fives[other]), i = own.indexOf(p), get = (s: Side, k: number, o?: [Orders, Orders]) => pointsOf(m, fives, o)[s][k];
  const by = foes.find((x) => x.id === assistantGuard(own, foes)[p.id])!, pts = get(side, i), shots = nightsOf(fives)[side][i], three = shots.tpa / Math.max(0.01, shots.fga), w = whereFrom(p);
  const others = foes.filter((d) => d !== by).map((d) => ({ p: d, pts: get(side, i, told(other, { guard: swapped(own, foes, p, d) })) })).sort((a, b) => a.pts - b.pts);
  const plans: ManIn['plans'] = {};
  if (side) for (const id of DEFENSES) plans[id] = get(side, i, told(other, { defense: id, stop: p.id })) - pts;
  else for (const id of ATTACKS) plans[id] = (get(side, i, told(side, { attack: id, star: p.id, hunt: weakOf(fives[other]).id })) - pts) * (id === 'star' ? PLAYS.carries : 1);
  // the other end
  const usual = assistantGuard(foes, own), k = foes.findIndex((x) => usual[x.id] === p.id), his = foes[k], gets = get(other, k);
  const best = own.filter((x) => x !== p).map((d) => ({ p: d, pts: get(other, k, told(side, { guard: swapped(foes, own, his, d) })) })).reduce((a, b) => (b.pts < a.pts ? b : a));
  return { side, instead, pts, three, rim: ((1 - three) * w.rim) / Math.max(0.01, w.rim + w.mid), by, others, plans, takes: { p: his, pts: gets, hunted: (get(other, k, told(other, { attack: 'hunt', hunt: p.id })) - gets) * PLAYS.hunted, best } };
}
const n = (v: number) => String(Math.round(Math.abs(v)));
const part = (v: number) => (v >= 0.55 ? 'most' : v >= 0.42 ? 'about half' : v >= 0.28 ? 'about a third' : 'some');
/** From this many points on, a plan or a defender is worth a word. */
const TELLS = 2;
/** The analysis as a scout's sheet: what it is about, and what happens. */
export function manWords(m: Match, p: PlayerSpan): [what: string, text: string][] {
  const x = manIn(m, p);
  if (!x) return [];
  const mine = x.side === 0, by = nameOf(x.by), he = nameOf(p), first = x.others[0], last = x.others[3], has = (k: string) => traitsOf(p).some((t) => t.key === k), out: [string, string][] = [];
  out.push([x.instead ? `In for ${nameOf(x.instead)}` : 'Who guards him', `${by}${x.instead ? ' guards him' : ''}. ${he} should score about ${n(x.pts)}.`]);
  // everybody else on him
  const spread = Math.max(Math.abs(first.pts - x.pts), Math.abs(last.pts - x.pts)) >= TELLS;
  const better = first.pts < x.pts - 1, worse = last.pts > x.pts + 1;
  const who = spread ? [better ? '' : mine ? `${by} is the hardest for him.` : `${by} is your best man for him.`, [better && `With ${nameOf(first.p)} on him it would be about ${n(first.pts)}`, worse && `with ${nameOf(last.p)}${better ? '' : ' on him it would be'} about ${n(last.pts)}`].filter(Boolean).join(', ')].filter(Boolean).join(' ') : 'It makes little difference who else takes him';
  out.push([mine ? 'Their other men' : 'Your other men', `${who.replace(/\. with/, '. With').replace(/\.$/, '')}.`]);
  if (!mine) {
    const paint = x.plans.paint!, arc = x.plans.threes!, less = (v: number, what: string, share: number, where: string) => `Guard ${what} and he scores about ${n(v)} fewer, because ${part(share)} of his shots ${where}.`, more = (v: number, what: string) => `Guard ${what} and he scores about ${n(v)} more.`;
    const say = [paint <= -TELLS && less(paint, 'the paint', x.rim, 'come at the rim'), arc <= -TELLS && less(arc, 'the threes', x.three, 'are threes'), paint >= TELLS && more(paint, 'the paint'), arc >= TELLS && more(arc, 'the threes')].filter(Boolean);
    out.push(['Your defense', say.length ? say.join(' ') : 'Guarding the paint or the threes changes little for him.']);
    out.push(['Two men on him', `He scores about ${n(x.plans.star!)} fewer. ${has('pass') || has('bigpass') ? 'The man you leave gets the ball more often.' : 'The other four get easier shots.'}`]);
    out.push(['When he defends', `He guards ${nameOf(x.takes.p)}, who should score about ${n(x.takes.pts)}. If you attack him, ${nameOf(x.takes.p)} gets about ${n(x.takes.pts + x.takes.hunted)}.`]);
    return out;
  }
  const inside = x.plans.inside!, arc = x.plans.threes!, suits = Math.max(inside, arc) >= 1.5 ? (inside > arc ? ` Going inside gives him about ${n(inside)} more, because ${part(x.rim)} of his shots come at the rim.` : ` Playing for threes gives him about ${n(arc)} more, because ${part(x.three)} of his shots are threes.`) : '';
  out.push(['Your attack', `If you play through him, he scores about ${n(x.plans.star!)} more, but he gets tired.${suits}`]);
  const t = x.takes, them = nameOf(t.p);
  out.push(['When he defends', `He guards ${them}, who should score about ${n(t.pts)}. ${t.pts - t.best.pts >= TELLS ? `With ${nameOf(t.best.p)} on him, ${them} would get about ${n(t.best.pts)}.` : 'Nobody else in your five would do much better.'}`]);
  out.push(['If they attack him', `${them} gets about ${n(t.pts + t.hunted)}.`]);
  return out;
}
/** For the report, everybody at once: who has him and what he should score, and the plan of yours that takes the most off him. */
export function threatsOf(m: Match): { by: PlayerSpan; pts: number; plan: 'paint' | 'threes' | null; less: number }[] {
  const fives = fivesOf(m), [own, foes] = fives.map(menOf), g = assistantGuard(foes, own), usual = pointsOf(m, fives)[1], [paint, threes] = (['paint', 'threes'] as const).map((d) => pointsOf(m, fives, told(0, { defense: d }))[1]);
  return foes.map((p, i) => {
    const a = usual[i] - paint[i], b = usual[i] - threes[i], less = Math.max(a, b);
    return { by: own.find((x) => x.id === g[p.id])!, pts: usual[i], plan: less < TELLS ? null : a > b ? 'paint' : 'threes', less };
  });
}
/** And at the other end: the man of yours each of them guards, what he should score, and what he scores when you go at that defender. */
export function targetsOf(m: Match): { p: PlayerSpan; pts: number; hunted: number }[] {
  const fives = fivesOf(m), [own, foes] = fives.map(menOf), g = assistantGuard(own, foes), usual = pointsOf(m, fives)[0];
  return foes.map((d) => {
    const i = own.findIndex((x) => g[x.id] === d.id);
    return { p: own[i], pts: usual[i], hunted: usual[i] + (pointsOf(m, fives, told(0, { attack: 'hunt', hunt: d.id }))[0][i] - usual[i]) * PLAYS.hunted };
  });
}
