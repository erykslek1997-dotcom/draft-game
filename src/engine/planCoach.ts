import type { PlayerSpan } from '../data/schema';
import type { Lineup } from './bestFive';
import { focusFits, OPEN, openMan, RIM, type AttackFocus, type DefenseFocus, type LiveGameResult } from './liveGame';
import type { Kind, Match, Side, State } from './planGame';
import { aimOf, attackKey, canDefend, defenseKey, edgeWith, focusOf, pairOf, preyIn, scorers, type Plan } from './planTargets';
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
  behind: DefenseFocus;
  temper: Temper;
}
/** `yours`: how often he changes something in a time-out of yours. `more`: how much longer he waits for a plan to work, in points a trip. `turns`: how often he then does something about it. */
const TEMPER: Record<Temper, { yours: number; more: number; turns: number }> = { stubborn: { yours: 0.12, more: 0.08, turns: 0.6 }, calm: { yours: 0.4, more: 0, turns: 0.85 }, restless: { yours: 0.8, more: -0.08, turns: 1 } };
/** Points a trip: with more he leaves his attack alone, with fewer against him his defense. */
const WORKS = { attack: 1.2, defense: 1.14 };
/** He opens as he always does this often, and less when he has seen how you play. Behind by `behind` he does what he always does then. */
const HABIT = { opens: 0.8, seen: 0.6, behind: 8, does: 0.9, chance: 4 };
const PLAYS: Record<Kind, AttackFocus[]> = { shooters: ['threes', 'move'], bigs: ['inside', 'glass'], runners: ['fast', 'pick'], star: ['iso', 'pick'] };
const OPENS: DefenseFocus[] = ['man', 'paint', 'threes', 'breaks', 'trap', 'box'], BEHIND: DefenseFocus[] = ['trap', 'scramble', 'box', 'triangle', 'leave', 'hack'];
export const DEFENSES: DefenseFocus[] = ['man', 'paint', 'threes', 'breaks', 'trap', 'scramble', 'box', 'triangle', 'leave', 'hack'];
export const ATTACKS: AttackFocus[] = ['hunt', 'iso', 'pick', 'move', 'inside', 'threes', 'glass', 'fast'];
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
/** Every defense that makes sense against these five. The man to stop is `who`, if he has one in mind. */
export const defensesFor = (foes: Lineup, who?: PlayerSpan): Pick<Plan, 'defense' | 'stop' | 'also'>[] =>
  DEFENSES.filter((d) => canDefend(d, men(foes))).map((defense) => {
    const aim = aimOf(defense, men(foes));
    if (who && defense === 'box') aim.stop = who.id;
    if (who && defense === 'triangle' && who.id !== aim.stop) Object.assign(aim, { stop: who.id, also: aim.stop });
    return { defense, ...aim };
  });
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
  const one = (of: DefenseFocus[]) => ranked.filter((d) => of.includes(d))[Math.floor(rng() ** 1.4 * 4)], opens = one(OPENS), behind = one(BEHIND.filter((d) => d !== opens)), roll = rng();
  coaches.set(m, (c = { opens, plays: PLAYS[him.kind][k], behind, temper: roll < 0.3 ? 'stubborn' : roll < 0.65 ? 'calm' : 'restless' }));
  return c;
}
const dice = (m: Match, t: State, what: string) => mulberry32(hashSeed(`${m.seed}:${what}:${t.trip}:${t.stops.length}`));
/** Before the tip he plays as he always does, unless something else is too good a chance. */
export function hisFirst(m: Match, t: State): Plan {
  const rng = dice(m, t, 'first'), c = coachOf(m), fives: [Lineup, Lineup] = [m.teams[0].five, m.teams[1].five], his = attacksFor(fives[1], fives[0]), usual = his.find((x) => x.attack === c.plays)!;
  const mine: Plan = m.seen ?? whole({ defense: 'man', stop: usual.star }, usualAttack(fives[0], fives[1], m.teams[0].kind));
  const all = defensesFor(fives[0]), ranked = () => all.map((d) => ({ d, v: edgeWith(t.energy, fives, [mine, whole(d, usual)]) })).sort((x, y) => x.v - y.v);
  const d = rng() < (m.seen ? HABIT.seen : HABIT.opens) ? all.find((x) => x.defense === c.opens)! : ranked()[rng() < m.skill ? 0 : 1 + Math.floor(rng() * 3)].d;
  const worth = (a: (typeof his)[number]) => edgeWith(t.energy, fives, [mine, whole(d, a)]), hunts = his.filter((x) => x.attack === 'hunt').map((x) => ({ x, v: worth(x) })).sort((x, y) => x.v - y.v)[0];
  return whole(d, rng() < m.skill && hunts.v < worth(usual) - HABIT.chance ? hunts.x : usual);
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
  const put = (x: Pick<Plan, 'defense' | 'stop' | 'also'>) => (delete out.also, Object.assign(out, x)), all = defensesFor(fives[0], who);
  if (a.trips[1] >= 8 && a.points[1] / a.trips[1] < WORKS.attack - k.more && rng() < k.turns) {
    const l = attacksFor(fives[1], fives[0], mine).filter((x) => attackKey({ ...his, ...x }) !== attackKey(his)).map((x) => ({ x, v: edgeWith(t.energy, fives, [mine, { ...his, ...x }]) })).sort((x, y) => x.v - y.v);
    delete out.roll;
    Object.assign(out, l[rng() < m.skill ? 0 : 1].x);
  }
  const habit = all.find((x) => x.defense === c.behind);
  // behind, he does what he always does then, once
  if (behind && habit && his.defense !== c.behind && !t.parts.some((p) => p.plans[1].defense === c.behind) && rng() < HABIT.does) return put(habit), out;
  if (d.trips[0] >= 8 && d.points[0] / d.trips[0] > WORKS.defense + k.more && rng() < k.turns) {
    const l = all.filter((x) => defenseKey(whole(x, out)) !== defenseKey(his)).map((x) => ({ x, v: edgeWith(t.energy, fives, [mine, whole(x, out)]) })).sort((x, y) => x.v - y.v);
    put(l[rng() < m.skill ? 0 : 1].x);
  }
  return out;
}
/** His half of a trip that was drawn up: who shoots, or whom two men go after. */
export function hisDraw(m: Match, t: State, fives: [Lineup, Lineup]): string {
  const rng = dice(m, t, 'draw'), l = men(fives[t.ball]), three = [scorerOf(t, t.ball, l), ...scorers(l)].filter((p, i, a) => a.indexOf(p) === i);
  return three[rng() < 0.6 ? 0 : 1 + Math.floor(rng() * 2)].id;
}
