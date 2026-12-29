import type { PlayerSpan } from '../data/schema';
import type { Lineup } from './bestFive';
import { focusFits, handlerOf, isZone, OPEN, openMan, RIM, type AttackFocus, type DefenseFocus, type LiveGameResult, type Tempo } from './liveGame';
import type { Kind, Lesson, Match, Side, State } from './planGame';
import { aimOf, attackKey, canDefend, carried, defenseKey, edgeWith, focusOf, freshAfter, guardsFor, pairOf, planOn, preyIn, scorers, seenFor, surprises, type Plan, type Stint } from './planTargets';
import { known, PRACTICE, SUITS } from './practice';
import { styleOn, type Style } from './seasonStyle';
import { STARTER_SLOTS } from './positions';
import { offenseRating } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';

/**
 * The man on the other bench (2026-12-27, the user: "ich trener" in the report). He has habits, they are the same all series long, and the
 * report tells you what they are: how he opens, what he does when he is behind, how soon he changes his mind. Then he plays like that.
 */
export type Temper = 'stubborn' | 'calm' | 'restless';
export interface Coach {
  /** What his team has played all season: a defense and an attack (`practice.ts`). */
  knows: DefenseFocus;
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
/** He opens as he always does this often. Behind by `behind` he does what he always does then. */
const HABIT = { opens: 0.8, ready: 0.4, behind: 8, does: 0.9, chance: 4 };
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
/** How new a defense of one side is to the other now: how long they have looked at it tonight, and in the games before. */
export function freshOf(m: Pick<Match, 'before' | 'home' | 'house'>, parts: State['parts'], side: Side, d: DefenseFocus): number {
  if (side ? m.house?.holds : m.house?.fresh) parts = [];
  const min = (c: { quarter: number; left: number }) => (c.quarter < 4 ? 2880 - c.left : 2880 + 300 * (c.quarter - 3) - c.left) / 60;
  return freshAfter(d, seenFor(d, parts.filter((p) => !p.last).map((p) => ({ defense: p.plans[side].defense, minutes: min(p.ended) - min(p.began) })), carried(d, [...(side === 0 && m.home?.known && m.home.style ? [[{ plan: m.home.style, minutes: 48 }]] : []), ...(m.before ?? []).map((g) => g.plans[side])])));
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
  const one = (of: DefenseFocus[]) => ranked.filter((d) => of.includes(d))[Math.floor(rng() ** 1.4 * 4)], usually = one(OPENS), opens = m.home?.ready ?? usually, behind = one(BEHIND.filter((d) => d !== opens)), roll = rng(), roll2 = rng();
  coaches.set(m, (c = { ...{ knows: usually, opens, plays: PLAYS[him.kind][k], behind, tempo: roll2 < (PACE[him.kind].push ?? 0) ? 'push' : roll2 > 1 - (PACE[him.kind].slow ?? 0) ? 'slow' : undefined, temper: roll < 0.3 ? 'stubborn' : roll < 0.65 ? 'calm' : 'restless' } satisfies Coach, ...m.house?.coach }));
  return c;
}
/** What a team plays when nobody has said anything: every man on his own, and the attack its five are built for. */
export const leftAlone = (kind: Kind): Style => ({ defense: 'man', attack: PLAYS[kind][0] });
/** What a side gets out of what it knows, and out of the time of the year, in points a hundred trips: with the ball, and without it. */
export function suitsOf(m: Match, side: Side, p: Partial<Plan>): [attack: number, defense: number] {
  const h = m.home, d = m.house?.drilled;
  if (d) return side ? [0, m.house!.holds ? PRACTICE.drill : 0] : [d.filter((x) => x === `a-${p.attack}`).length * PRACTICE.drill, d.filter((x) => x === `d-${p.defense}`).length * PRACTICE.drill];
  if (!h) return [0, 0];
  const c = side ? coachOf(m) : undefined, now = SUITS[h.known ? 'playoffs' : 'season'], games = c ? [p.attack === c.plays ? h.games : 0, p.defense === c.knows ? h.games : 0] : [p.attack && h.practice?.attack[p.attack], p.defense && h.practice?.defense[p.defense]];
  return [known(games[0] || 0) * PRACTICE.worth + ((p.attack && now[p.attack]) ?? 0), known(games[1] || 0) * PRACTICE.worth + ((p.defense && now[p.defense]) ?? 0)];
}
/** The same as `edgeWith`, with what both sides know (your side's view). */
function edgeIn(m: Match, energy: State['energy'], fives: [Lineup, Lineup], plans: [Plan, Plan], fresh?: [number, number]): number {
  const [a, b] = ([0, 1] as const).map((s) => suitsOf(m, s, plans[s]).reduce((x, y) => x + y));
  return edgeWith(energy, fives, plans, fresh) + a - b;
}
const dice = (m: Match, t: State, what: string) => mulberry32(hashSeed(`${m.seed}:${what}:${t.trip}:${t.stops.length}`));
/** For a game nobody has a plan for: you attack as your five do best, and your assistant sets the defense against what they usually do. */
export function houseStyle(m: Match): Plan {
  const [a, b] = m.teams, c = coachOf(m), t = { energy: m.teams.map((x) => Object.fromEntries(x.men.map((p) => [p.id, 100]))) as State['energy'] }, fives: [Lineup, Lineup] = [a.five, b.five], legs = focusFits(men(a.five)).fast;
  const his = whole({ defense: c.opens, ...aimOf(c.opens, men(a.five)) }, attacksFor(b.five, a.five).find((x) => x.attack === c.plays)!), mine = usualAttack(a.five, b.five, a.kind);
  const d = defensesFor(b.five).filter((x) => x.defense !== 'hack').map((x) => ({ x, v: edgeIn(m, t.energy, fives, [whole(x, mine), his]) })).reduce((x, y) => (y.v > x.v ? y : x)).x;
  return { ...whole(d, mine), ...(legs >= 0.9 ? { tempo: 'push' } : legs <= -0.9 ? { tempo: 'slow' } : {}) };
}
/** The defenses anybody has heard of: the first ones a new coach sees, and the ones your assistant picks from. */
export const BASICS: DefenseFocus[] = ['man', 'zone23', 'trap'];
/**
 * What lies on the board before you have said anything (2026-12-29, the first-game audit): the attack your five are built for and the best
 * of the simple defenses, out of what the team can play. A fair start and not the best answer: that one is still for you to find.
 */
export function assistantPlan(m: Match): Plan {
  const [a, b] = m.teams, fives: [Lineup, Lineup] = [a.five, b.five], can = (x: Lesson) => !m.house || m.house.book.includes(x);
  const usual = usualAttack(a.five, b.five, a.kind), mine = can(`a-${usual.attack}`) ? usual : attacksFor(a.five, b.five).find((x) => can(`a-${x.attack}`))!;
  const his = whole({ defense: 'man', stop: mine.star }, attacksFor(b.five, a.five).find((x) => x.attack === coachOf(m).plays)!), all = defensesFor(b.five).filter((x) => can(`d-${x.defense}`)), basic = all.filter((x) => BASICS.includes(x.defense)), of = basic.length ? basic : all;
  // with no report there is nothing to choose by
  return whole(m.house?.blind ? of[0] : of.map((x) => ({ x, v: edgeIn(m, fresh(m), fives, [whole(x, mine), his]) })).reduce((x, y) => (y.v > x.v ? y : x)).x, mine);
}
/** What a side did longest in a game: the plan the other bench thinks about until the next one. */
export const longestOf = (l: Stint[]): Plan => l.reduce((x, y) => (y.minutes > x.minutes ? y : x)).plan;
/**
 * Between two games of a series (2026-12-28, the user: "przeciwnik też dostosowuje się pod nas, takie szachy"): how often he changes
 * his defense and his attack after a game he lost, and after one he won. `beaten`: so much more after a bad loss (`by` points). `ahead`:
 * so often he does not answer what you did, but what you would do about his last game.
 */
const REACTS: Record<Temper, { lost: [number, number]; won: [number, number] }> = { stubborn: { lost: [0.55, 0.4], won: [0.1, 0.05] }, calm: { lost: [0.85, 0.65], won: [0.25, 0.15] }, restless: { lost: [1, 0.85], won: [0.55, 0.4] } };
const SERIES = { by: 10, beaten: 0.2, ahead: 0.35 };
/** The best of a few plans for one side, and how often he finds it: his skill. */
const pickOf = <T,>(l: { x: T; v: number }[], skill: number, rng: () => number): T => l.sort((a, b) => a.v - b.v)[rng() < skill ? 0 : Math.min(l.length - 1, 1 + Math.floor(rng() * 2))].x;
/** From the second game on: he keeps what won, changes what lost, and has your last game in his head. */
function hisAnswer(m: Match, t: State): Plan {
  const rng = dice(m, t, 'answer'), g = m.before![m.before!.length - 1], c = coachOf(m), fives: [Lineup, Lineup] = [m.teams[0].five, m.teams[1].five], last = planOn(longestOf(g.plans[1]), fives[1], fives[0]), yours = planOn(longestOf(g.plans[0]), fives[0], fives[1]);
  const lost = g.margin > 0, more = lost && g.margin >= SERIES.by ? SERIES.beaten : 0, k = REACTS[c.temper][lost ? 'lost' : 'won'], who = men(fives[0]).find((p) => p.id === g.top[0]);
  const new1 = (d: DefenseFocus, mine: Plan): [number, number] => [freshOf(m, [], 0, mine.defense), freshOf(m, [], 1, d)], v = (mine: Plan, his: Plan) => edgeIn(m, t.energy, fives, [mine, his], new1(his.defense, mine));
  const reply = (): Plan => {
    const d = defensesFor(fives[1]).map((x) => ({ x, v: -v(whole(x, yours), last) })).sort((a, b) => a.v - b.v)[0].x, p = whole(d, yours);
    return { ...p, ...attacksFor(fives[0], fives[1], last).map((x) => ({ x, v: -v({ ...p, ...x }, last) })).sort((a, b) => a.v - b.v)[0].x };
  };
  const mine = rng() < SERIES.ahead ? reply() : yours, out: Plan = { ...last }, dice2 = [rng(), rng()];
  delete out.guard;
  if (dice2[0] < k[0] + more) (delete out.also, Object.assign(out, pickOf(defensesFor(fives[0], who).filter((x) => defenseKey(whole(x, last)) !== defenseKey(last)).map((x) => ({ x, v: v(mine, whole(x, out)) })), m.skill, rng)));
  if (dice2[1] < k[1] + more) {
    const l = attacksFor(fives[1], fives[0], mine).filter((x) => attackKey({ ...last, ...x }) !== attackKey(last)).map((x) => ({ x, v: v(mine, { ...out, ...x }) }));
    delete out.roll;
    Object.assign(out, pickOf(l, m.skill, rng));
  }
  if (rng() < m.skill * (lost ? 1 : 0.4)) out.tempo = hisTempo(t, fives, mine, out, new1(out.defense, mine), c.tempo);
  return rng() < m.skill ? hisPairs(t, fives, mine, out, new1(out.defense, mine)) : out;
}
/** Somebody saw their practice: one thing they will do from the tip, and three times of four it is true. */
export interface Rumor {
  /** `both`: your scout was there himself, and it is true. */
  end: 'defense' | 'attack' | 'both';
  plan: Plan;
}
export function rumorOf(m: Match, t: State): Rumor | null {
  if (m.house?.spy && !m.house.blind) return { end: 'both', plan: hisFirst(m, t) };
  if (!m.before?.length) return null;
  const rng = dice(m, t, 'rumor'), next = hisFirst(m, t), last = longestOf(m.before[m.before.length - 1].plans[1]), fives: [Lineup, Lineup] = [m.teams[0].five, m.teams[1].five];
  // what is new is what people talk about
  const d = defenseKey(next) !== defenseKey(last), a = attackKey(next) !== attackKey(last), end = d === a ? (rng() < 0.5 ? 'defense' : 'attack') : d ? 'defense' : 'attack';
  if (rng() < 0.75) return { end, plan: next };
  const other = end === 'defense' ? defensesFor(fives[0]).filter((x) => x.defense !== next.defense) : attacksFor(fives[1], fives[0]).filter((x) => x.attack !== next.attack && x.attack !== 'hunt');
  return { end, plan: { ...next, ...other[Math.floor(rng() * other.length)] } };
}
/** Before the first game he plays as he always does, unless something else is too good a chance. */
export function hisFirst(m: Match, t: State): Plan {
  if (m.before?.length) return hisAnswer(m, t);
  // in the playoffs he has seen how you played all season, and thinks about that; in the season he has, if he is ready for you
  const ready = m.home?.ready, seen = m.home?.style && (m.home.known || ready) ? styleOn(m.home.style, m.teams[0].five, m.teams[1].five) : undefined;
  const rng = dice(m, t, 'first'), c = coachOf(m), fives: [Lineup, Lineup] = [m.teams[0].five, m.teams[1].five], his = attacksFor(fives[1], fives[0]), usual = his.find((x) => x.attack === c.plays)!;
  const mine: Plan = seen ?? whole({ defense: 'man', stop: usual.star }, usualAttack(fives[0], fives[1], m.teams[0].kind));
  const new1 = (d: DefenseFocus): [number, number] => [freshOf(m, [], 0, mine.defense), freshOf(m, [], 1, d)];
  const all = defensesFor(fives[0]), ranked = () => all.map((d) => ({ d, v: edgeIn(m, t.energy, fives, [mine, whole(d, usual)], new1(d.defense)) })).sort((x, y) => x.v - y.v);
  const d = ready || rng() < (m.house?.coach?.opens ? 1 : seen ? HABIT.ready : HABIT.opens) ? all.find((x) => x.defense === c.opens)! : ranked()[rng() < m.skill ? 0 : 1 + Math.floor(rng() * 3)].d;
  const worth = (a: (typeof his)[number]) => edgeIn(m, t.energy, fives, [mine, whole(d, a)]), hunts = his.filter((x) => seen || x.attack === 'hunt').map((x) => ({ x, v: worth(x) })).sort((x, y) => x.v - y.v)[0];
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
    const l = attacksFor(fives[1], fives[0], mine).filter((x) => attackKey({ ...his, ...x }) !== attackKey(his)).map((x) => ({ x, v: edgeIn(m, t.energy, fives, [mine, { ...his, ...x }], new1(his.defense)) })).sort((x, y) => x.v - y.v);
    delete out.roll;
    Object.assign(out, l[rng() < m.skill ? 0 : 1].x);
  }
  if (rng() < m.skill * k.turns) out.tempo = hisTempo(t, fives, mine, out, new1(his.defense), c.tempo);
  if (m.house?.holds) return pairs(out);
  const habit = all.find((x) => x.defense === c.behind);
  // behind, he does what he always does then, once
  if (behind && habit && his.defense !== c.behind && !t.parts.some((p) => p.plans[1].defense === c.behind) && rng() < HABIT.does) return put(habit), pairs(out);
  // it does not work, or you have got used to it
  const known = surprises(his.defense) && freshOf(m, t.parts, 1, his.defense) < 0 && d.points[0] / Math.max(1, d.trips[0]) > WORKS.defense + k.more - WORKS.used;
  if (d.trips[0] >= 8 && (known || d.points[0] / d.trips[0] > WORKS.defense + k.more) && rng() < k.turns) {
    const l = all.filter((x) => defenseKey(whole(x, out)) !== defenseKey(his)).map((x) => ({ x, v: edgeIn(m, t.energy, fives, [mine, whole(x, out)], new1(x.defense)) })).sort((x, y) => x.v - y.v);
    put(l[rng() < m.skill ? 0 : 1].x);
  }
  return pairs(out);
}
/** His half of a trip that was drawn up: who shoots, or whom two men go after. */
export function hisDraw(m: Match, t: State, fives: [Lineup, Lineup]): string {
  const rng = dice(m, t, 'draw'), l = men(fives[t.ball]), three = [scorerOf(t, t.ball, l), ...scorers(l)].filter((p, i, a) => a.indexOf(p) === i);
  return three[rng() < 0.6 ? 0 : 1 + Math.floor(rng() * 2)].id;
}
