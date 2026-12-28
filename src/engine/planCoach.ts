import type { PlayerSpan } from '../data/schema';
import type { Lineup } from './bestFive';
import { focusFits, handlerOf, isZone, OPEN, openMan, RIM, type AttackFocus, type DefenseFocus, type LiveGameResult, type Tempo } from './liveGame';
import type { Kind, Match, Side, State } from './planGame';
import { aimOf, attackKey, canDefend, defenseKey, edgeWith, focusOf, freshAfter, guardsFor, pairOf, preyIn, scorers, seenFor, surprises, type Plan } from './planTargets';
import { STARTER_SLOTS } from './positions';
import { offenseRating } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';

/**
 * The man on the other bench (2026-12-27, the user: "ich trener" in the report). He has habits, they are the same all series long, and the
 * report tells you what they are: how he opens, what he does when he is behind, how soon he changes his mind. Then he plays like that.
 */
export type Temper = 'stubborn' | 'calm' | 'restless';
export interface Coach {
  opens: DefenseFocus;
  plays: AttackFocus;
  tempo?: Tempo;
  behind: DefenseFocus;
  temper: Temper;
}
/** `yours`: how often he changes something in a time-out of yours. `more`: how much longer he waits for a plan to work, in points a trip. `turns`: how often he then does something about it. */
const TEMPER: Record<Temper, { yours: number; more: number; turns: number }> = { stubborn: { yours: 0.12, more: 0.08, turns: 0.6 }, calm: { yours: 0.4, more: 0, turns: 0.85 }, restless: { yours: 0.8, more: -0.08, turns: 1 } };
/** Points a trip: with more he leaves his attack alone, with fewer against him his defense. `used`: so much sooner once you know his defense. */
const WORKS = { attack: 1.2, defense: 1.14, used: 0.12 };
/** He opens as he always does this often, and less when he has seen how you play. Behind by `behind` he does what he always does then. */
const HABIT = { opens: 0.8, seen: 0.6, behind: 8, does: 0.9, chance: 4 };
const PLAYS: Record<Kind, AttackFocus[]> = { shooters: ['threes', 'move'], bigs: ['inside', 'glass'], runners: ['move', 'pick'], star: ['iso', 'pick'] };
/** How often a team of this kind has a tempo of its own: legs push, big men walk. */
const PACE: Record<Kind, Partial<Record<Tempo, number>>> = { shooters: { push: 0.2 }, bigs: { slow: 0.45 }, runners: { push: 0.85 }, star: { slow: 0.3 } };
/** `least`: another tempo is worth it from so many points a hundred trips; with so many minutes left a lead is held, and one behind him hurries. */
const CLOCK = { least: 1, legs: 1.2, late: 8, lead: 6 };
const OPENS: DefenseFocus[] = ['man', 'paint', 'threes', 'breaks', 'switch', 'drop', 'zone23', 'trap', 'box'], BEHIND: DefenseFocus[] = ['trap', 'scramble', 'box', 'triangle', 'zone32', 'zone131', 'leave', 'hack'];
/** His own pairs instead of everybody on his position: worth it from so many points a hundred trips. */
const PAIRS = { least: 1.2, look: 4 };
export const DEFENSES: DefenseFocus[] = ['man', 'paint', 'threes', 'breaks', 'switch', 'drop', 'zone23', 'zone32', 'zone131', 'trap', 'scramble', 'box', 'triangle', 'leave', 'hack'];
export const ATTACKS: AttackFocus[] = ['hunt', 'iso', 'pick', 'move', 'inside', 'threes', 'glass'];
export const TEMPOS: (Tempo | undefined)[] = ['slow', undefined, 'push'];
const men = (five: Lineup): PlayerSpan[] => STARTER_SLOTS.map((s) => five[s]!);

/* ------------------------------ how it goes ------------------------------ */
/** Points and trips of each side between two moments. */
export interface Ends {
  points: [number, number];
  trips: [number, number];
}
export function endsOf(live: LiveGameResult, from: number, to: number): Ends {
  const l = live.moments, seen = [new Set<number>(), new Set<number>()], was = from ? l[from - 1].score : [0, 0], now = to > from ? l[to - 1].score : was;
  for (let i = from; i < to; i++) if (l[i].trip !== undefined && l[i].play) seen[l[i].trip! % 2].add(l[i].trip!);
  return { points: [now[0] - was[0], now[1] - was[1]], trips: [seen[0].size, seen[1].size] };
}
export const pointsOf = (t: Pick<State, 'lines'>, side: Side, id: string) => t.lines[side][id]?.pts ?? 0;
/** The scorer everybody looks at: by what he has tonight, and by name before that. */
export const scorerOf = (t: Pick<State, 'lines'>, side: Side, l: PlayerSpan[]) => [...l].sort((a, b) => pointsOf(t, side, b.id) * 100 + offenseRating(b) - pointsOf(t, side, a.id) * 100 - offenseRating(a))[0];

/* ------------------------------ what he chooses from ------------------------------ */
/** Every way to play these five have against those, each with the men it is about. `theirs`: the defense he is looking at. */
export function attacksFor(own: Lineup, foes: Lineup, theirs?: Plan): Pick<Plan, 'attack' | 'star' | 'roll' | 'hunt'>[] {
  const mine = men(own), them = men(foes), star = scorers(mine)[0].id, prey = preyIn(mine, them, theirs).id, [one, two] = pairOf(mine, them);
  const hunts = [prey, ...(focusFits(them).paint < -0.4 ? [RIM] : []), ...(theirs && openMan(mine, focusOf(theirs, foes, own)) ? [OPEN] : [])];
  return ATTACKS.flatMap((attack): Pick<Plan, 'attack' | 'star' | 'roll' | 'hunt'>[] => (attack === 'pick' ? [{ attack, star: one.id, roll: two.id, hunt: prey }] : (attack === 'hunt' ? hunts : [prey]).map((hunt) => ({ attack, star, hunt }))));
}
/** Every defense that makes sense against these five. The man to stop is `who`, if he has one in mind: two men can go at him as well as at whoever brings the ball. */
export const defensesFor = (foes: Lineup, who?: PlayerSpan): Pick<Plan, 'defense' | 'stop' | 'also'>[] =>
  DEFENSES.filter((d) => canDefend(d, men(foes))).flatMap((defense) => {
    const aim = aimOf(defense, men(foes)), star = who ?? scorers(men(foes))[0];
    if (who && defense === 'box') aim.stop = who.id;
    if (who && defense === 'triangle' && who.id !== aim.stop) Object.assign(aim, { stop: who.id, also: aim.stop });
    return [{ defense, ...aim }, ...(defense === 'trap' && star !== handlerOf(men(foes)) ? [{ defense, stop: star.id }] : [])];
  });
/** How new a defense of one side is to the other now: how long they have looked at it tonight, and how you ended the last game. */
export function freshOf(m: Pick<Match, 'seen'>, parts: State['parts'], side: Side, d: DefenseFocus): number {
  const min = (c: { quarter: number; left: number }) => (c.quarter < 4 ? 2880 - c.left : 2880 + 300 * (c.quarter - 3) - c.left) / 60;
  return freshAfter(d, seenFor(d, parts.filter((p) => !p.last).map((p) => ({ defense: p.plans[side].defense, minutes: min(p.ended) - min(p.began) })), side ? undefined : m.seen?.defense));
}
/** Who he puts on whom under this plan: everybody on his position, unless another way is clearly better against what you play. */
function hisPairs(t: Pick<State, 'energy'>, fives: [Lineup, Lineup], mine: Plan, his: Plan, fresh: [number, number]): Plan {
  const { guard: _, ...plain } = his;
  if (isZone(his.defense)) return plain;
  const v = (p: Plan) => edgeWith(t.energy, fives, [mine, p], fresh), usual = v(plain), best = guardsFor(men(fives[0]), men(fives[1]), PAIRS.look).map((guard): Plan => ({ ...plain, guard })).map((p) => ({ p, v: v(p) })).reduce((x, y) => (y.v < x.v ? y : x));
  return best.v < usual - PAIRS.least ? best.p : plain;
}
const fresh = (m: Match): State['energy'] => m.teams.map((t) => Object.fromEntries(t.men.map((p) => [p.id, 100]))) as State['energy'];
const whole = (d: Pick<Plan, 'defense' | 'stop' | 'also'>, a: Pick<Plan, 'attack' | 'star' | 'roll' | 'hunt'>): Plan => ({ ...a, ...d });
/** What a team usually plays: its kind says so. */
const usualAttack = (own: Lineup, foes: Lineup, kind: Kind, k = 0) => attacksFor(own, foes).find((x) => x.attack === PLAYS[kind][k])!;

const coaches = new WeakMap<Match, Coach>();
/** Who sits there. The two fives decide what suits him, and he keeps his ways through a series. */
export function coachOf(m: Match): Coach {
  let c = coaches.get(m);
  if (c) return c;
  const [you, him] = m.teams, rng = mulberry32(hashSeed(`${him.code}:${men(him.five).map((p) => p.id).join()}:coach`)), fives: [Lineup, Lineup] = [you.five, him.five], energy = fresh(m), a = usualAttack(you.five, him.five, you.kind), k = rng() < 0.5 ? 0 : 1, his = usualAttack(him.five, you.five, him.kind, k);
  const ranked = defensesFor(you.five).map((d) => ({ d: d.defense, v: edgeWith(energy, fives, [whole({ defense: 'man', stop: his.star }, a), whole(d, his)]) })).sort((x, y) => x.v - y.v).map((x) => x.d);
  const one = (of: DefenseFocus[]) => ranked.filter((d) => of.includes(d))[Math.floor(rng() ** 1.4 * 4)], opens = one(OPENS), behind = one(BEHIND.filter((d) => d !== opens)), roll = rng(), roll2 = rng();
  coaches.set(m, (c = { opens, plays: PLAYS[him.kind][k], behind, tempo: roll2 < (PACE[him.kind].push ?? 0) ? 'push' : roll2 > 1 - (PACE[him.kind].slow ?? 0) ? 'slow' : undefined, temper: roll < 0.3 ? 'stubborn' : roll < 0.65 ? 'calm' : 'restless' }));
  return c;
}
const dice = (m: Match, t: State, what: string) => mulberry32(hashSeed(`${m.seed}:${what}:${t.trip}:${t.stops.length}`));
/** Before the tip he plays as he always does, unless something else is too good a chance. */
export function hisFirst(m: Match, t: State): Plan {
  const rng = dice(m, t, 'first'), c = coachOf(m), fives: [Lineup, Lineup] = [m.teams[0].five, m.teams[1].five], his = attacksFor(fives[1], fives[0]), usual = his.find((x) => x.attack === c.plays)!;
  const mine: Plan = m.seen ?? whole({ defense: 'man', stop: usual.star }, usualAttack(fives[0], fives[1], m.teams[0].kind));
  const new1 = (d: DefenseFocus): [number, number] => [freshOf(m, [], 0, mine.defense), freshOf(m, [], 1, d)];
  const all = defensesFor(fives[0]), ranked = () => all.map((d) => ({ d, v: edgeWith(t.energy, fives, [mine, whole(d, usual)], new1(d.defense)) })).sort((x, y) => x.v - y.v);
  const d = rng() < (m.seen ? HABIT.seen : HABIT.opens) ? all.find((x) => x.defense === c.opens)! : ranked()[rng() < m.skill ? 0 : 1 + Math.floor(rng() * 3)].d;
  const worth = (a: (typeof his)[number]) => edgeWith(t.energy, fives, [mine, whole(d, a)]), hunts = his.filter((x) => x.attack === 'hunt').map((x) => ({ x, v: worth(x) })).sort((x, y) => x.v - y.v)[0];
  const out = whole(d, rng() < m.skill && hunts.v < worth(usual) - HABIT.chance ? hunts.x : usual);
  if (c.tempo) out.tempo = c.tempo;
  return rng() < m.skill ? hisPairs(t, fives, mine, out, new1(d.defense)) : out;
}
/** Is there a better tempo for him? What it does to the shots and the breaks, and what it takes out of the legs: a point of energy a minute is worth `legs`. */
function hisTempo(t: State, fives: [Lineup, Lineup], mine: Plan, his: Plan, fresh: [number, number], usual?: Tempo): Tempo | undefined {
  const lead = t.score[1] - t.score[0], late = t.clock.quarter === 3 && t.clock.left <= CLOCK.late * 60;
  if (late && Math.abs(lead) >= CLOCK.lead) return lead > 0 ? 'slow' : 'push';
  const v = (tempo?: Tempo) => edgeWith(t.energy, fives, [mine, { ...his, tempo }], fresh) + (tempo === 'push' ? CLOCK.legs : 0) - (tempo === usual ? CLOCK.least : 0);
  return TEMPOS.map((x) => ({ x, v: v(x) })).reduce((x, y) => (y.v < x.v ? y : x)).x;
}
/** In a time-out he keeps what works and changes what does not; how fast, that is his temper. He knows what you did until now, not what you change. */
export function hisNext(m: Match, t: State): Plan {
  const [mine, his] = t.plans!, rng = dice(m, t, 'next'), c = coachOf(m), k = TEMPER[c.temper];
  if (!t.stops[t.stops.length - 1].side && rng() > k.yours) return his;
  const fives = t.parts[t.parts.length - 1].fives, out: Plan = { ...his };
  /** Since he plays like this at that end. */
  const since = (key: (p: Plan) => string) => {
    let from = t.parts.length - 1;
    while (from > 0 && key(t.parts[from - 1].plans[1]) === key(his)) from--;
    return endsOf(t.live!, t.parts[from].from, t.live!.moments.length);
  };
  const a = since(attackKey), d = since(defenseKey), who = scorerOf(t, 0, men(fives[0])), behind = t.score[0] - t.score[1] >= HABIT.behind;
  const new1 = (d: DefenseFocus): [number, number] => [freshOf(m, t.parts, 0, mine.defense), freshOf(m, t.parts, 1, d)], pairs = (p: Plan) => (rng() < m.skill * k.turns ? hisPairs(t, fives, mine, p, new1(p.defense)) : p);
  const put = (x: Pick<Plan, 'defense' | 'stop' | 'also'>) => (delete out.also, Object.assign(out, x)), all = defensesFor(fives[0], who);
  if (a.trips[1] >= 8 && a.points[1] / a.trips[1] < WORKS.attack - k.more && rng() < k.turns) {
    const l = attacksFor(fives[1], fives[0], mine).filter((x) => attackKey({ ...his, ...x }) !== attackKey(his)).map((x) => ({ x, v: edgeWith(t.energy, fives, [mine, { ...his, ...x }], new1(his.defense)) })).sort((x, y) => x.v - y.v);
    delete out.roll;
    Object.assign(out, l[rng() < m.skill ? 0 : 1].x);
  }
  if (rng() < m.skill * k.turns) out.tempo = hisTempo(t, fives, mine, out, new1(his.defense), c.tempo);
  const habit = all.find((x) => x.defense === c.behind);
  // behind, he does what he always does then, once
  if (behind && habit && his.defense !== c.behind && !t.parts.some((p) => p.plans[1].defense === c.behind) && rng() < HABIT.does) return put(habit), pairs(out);
  // it does not work, or you have got used to it
  const known = surprises(his.defense) && freshOf(m, t.parts, 1, his.defense) < 0 && d.points[0] / Math.max(1, d.trips[0]) > WORKS.defense + k.more - WORKS.used;
  if (d.trips[0] >= 8 && (known || d.points[0] / d.trips[0] > WORKS.defense + k.more) && rng() < k.turns) {
    const l = all.filter((x) => defenseKey(whole(x, out)) !== defenseKey(his)).map((x) => ({ x, v: edgeWith(t.energy, fives, [mine, whole(x, out)], new1(x.defense)) })).sort((x, y) => x.v - y.v);
    put(l[rng() < m.skill ? 0 : 1].x);
  }
  return pairs(out);
}
/** His half of a trip that was drawn up: who shoots, or whom two men go after. */
export function hisDraw(m: Match, t: State, fives: [Lineup, Lineup]): string {
  const rng = dice(m, t, 'draw'), l = men(fives[t.ball]), three = [scorerOf(t, t.ball, l), ...scorers(l)].filter((p, i, a) => a.indexOf(p) === i);
  return three[rng() < 0.6 ? 0 : 1 + Math.floor(rng() * 2)].id;
}
