import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { chaser } from '../engine/defenderFile';
import { defenderProfile } from '../engine/liveDefense';
import type { AttackFocus, DefenseFocus } from '../engine/liveGame';
import { assistantGuard, goEdge } from '../engine/liveGame';
import { elapsed, assistantPlan, coachOf, menOf, restedFive, tripsIn, weakOf, whereFrom, type Match, type Plan, type Side, type State } from '../engine/planGame';
import { aimOf, attackKey, edgeWith, focusOf, pairOf } from '../engine/planTargets';
import { STARTER_SLOTS } from '../engine/positions';
import { defenseRating, offenseRating } from '../engine/ratingScale';
import { styleOn } from '../engine/seasonStyle';
import type { Why } from './keyMoments';
import { menUnder, type Man, type Spent } from './planAhead';
import { goCost, goesAt, inStop, stopCost, whatHeDoes, whoGets, whoWaits, whyHim, DRY, type Gets, type Said } from './askWords';
import { canShoot, top } from './planFacts';
import { nameOf } from './planNames';

/**
 * A question in place of the report (2026-12-30, the user on the scouting report: "to jest zbyt skomplikowane dla 1st time gracza"; on this:
 * "generalnie takie coś pod całą grę jest lepsze"). Two or three men, what each of them does to you, and what it costs to take him away.
 * Every answer is a whole plan that makes sense; none of them is marked as the best one, and what you pay stands under each.
 */
export interface Answer {
  key: string;
  /** The man on the card. */
  man: PlayerSpan;
  /** What he does to you, or what there is to go at. */
  says: string;
  /** What you do then, and what it costs. */
  price: string;
  plan: Partial<Plan>;
}
export interface Question {
  ask: string;
  under: string;
  of: Answer[];
}
/** Fresh legs, for looking at two plans before the tip. */
type Energy = [Record<string, number>, Record<string, number>];
const legs = (m: Match) => m.teams.map((t) => Object.fromEntries(t.men.map((p) => [p.id, 100]))) as Energy;
/* ------------------------------ whom you stop ------------------------------ */
const gains = (x: Man) => x.now.pts - x.was.pts;
/** Two answers with the same price are half a choice: whom the price names is somebody new as long as he counts at least half as much as the first. */
function named(l: Man[], v: (x: Man) => number, what: (x: Man) => string, told: Said): Man {
  const all = top(l, v, l.length), x = all.find((y) => v(y) >= Math.max(0.6, v(all[0]) / 2) && !told.has(what(y))) ?? all[0];
  told.add(what(x));
  return x;
}
const gainer = (l: Man[], but: PlayerSpan, told: Said) => named(l.filter((x) => x.p !== but), gains, (x) => `${x.p.id} ${gets(x)}`, told);
const gets = (x: Man): Gets => (x.now.tpa - x.was.tpa >= 0.5 && canShoot(x.p) ? 'threes' : x.now.rim - x.was.rim >= 0.3 || whereFrom(x.p).rim >= 0.5 ? 'rim' : 'shots');
/** What takes this kind of man away, and what takes anybody away. */
const natural = (p: PlayerSpan): DefenseFocus[] => [...(canShoot(p) && whereFrom(p).three >= 0.27 ? ['threes' as const] : []), ...(whereFrom(p).rim >= 0.45 ? ['paint' as const] : [])];
/** What the other bench is likely to do, to weigh two plans by. */
const likely = (m: Match): Plan => ({ defense: 'man', attack: coachOf(m).plays, star: top(menOf(m.teams[1].five), offenseRating)[0].id, hunt: weakOf(m.teams[0].five).id, stop: top(menOf(m.teams[0].five), offenseRating)[0].id });
/**
 * An answer has to do what it says: so many points a game less for him at least (`least`), and up to `most` they count, `cut` for each.
 * `own`: a defense made for his kind of shots. `again`: the same trick on two cards; two men who are stopped by one and the same plan would be no choice. `far`: so much worse than the best answer it may be.
 */
const STOP = { least: 2.5, most: 10, cut: 0.4, own: 3, again: 3, far: 6 };
export function stopAsk(m: Match, base: Plan, most: number): Question {
  const fives = m.teams.map((t) => t.five) as [Lineup, Lineup], trips = tripsIn(m), energy = legs(m), him = likely(m), usual = menUnder(trips, fives, { ...base, defense: undefined })[1], said: Said = new Set(), told: Said = new Set();
  const all = top(usual, (x) => x.was.pts + 0.25 * offenseRating(x.p), 4).map((x) => ({
    x,
    ways: (['threes', 'paint', 'trap', 'box'] as const).filter((d) => d === 'trap' || d === 'box' || natural(x.p).includes(d)).map((d) => {
      const plan = { defense: d, stop: x.p.id, also: undefined }, l = menUnder(trips, fives, { ...base, ...plan })[1], at = l.find((y) => y.p === x.p)!, less = -gains(at);
      return { plan, at, l, v: edgeWith(energy, fives, [{ ...base, ...plan }, him]) + STOP.cut * Math.min(STOP.most, less) + (natural(x.p).includes(d) ? STOP.own : 0) - (less < STOP.least ? 20 : 0) };
    }).sort((a, b) => b.v - a.v),
  }));
  // his two best men are always asked about; the next two only if stopping them is worth as much
  const best = Math.max(...all.map((a) => a.ways[0].v)), men = [...all.slice(0, 2), ...all.slice(2).filter((a) => a.x.was.pts >= 16 && a.ways[0].v >= best - STOP.far)].slice(0, most), taken = new Set<string>();
  return {
    ask: 'Who do you stop?',
    under: `${men.length > 2 ? 'Three' : 'Two'} of theirs can beat you. You can take one away.`,
    of: men.map(({ x, ways }) => {
      const cost = (d: 'threes' | 'paint' | 'trap' | 'box', a: Man, next: Man) => stopCost(d, a.p, a.by, next.p, gets(next), said), { plan, at, l } = top(ways, (w) => w.v - (taken.has(w.plan.defense) ? (w.plan.defense === 'trap' || w.plan.defense === 'box' ? STOP.again : 99) : 0))[0];
      taken.add(plan.defense);
      return { key: `stop:${x.p.id}`, man: x.p, says: whatHeDoes(x.p, said), price: cost(plan.defense, at, gainer(l, x.p, told)), plan };
    }),
  };
}

/* ------------------------------ whom you go at ------------------------------ */
type Way = Pick<Plan, 'attack' | 'star' | 'hunt'> & { roll?: string };
/** So much worse than the best way it may be; from here on he defends too well; and who goes at him has to be able to score. */
const GO = { far: 6, good: 78, scores: 58 };
interface Path {
  d: PlayerSpan;
  p: PlayerSpan;
  way: Way;
  l: Man[];
  v: number;
}
/** The best way at each of their defenders, the best first; nobody goes at a good one, unless a screen takes him away from the rim. */
function pathsAt(m: Match, fives: [Lineup, Lineup], energy: Energy, base: Plan, him: Plan): { list: Path[]; ball: PlayerSpan; roll: PlayerSpan } {
  const [own, foes] = fives.map(menOf), trips = tripsIn(m), start = menUnder(trips, fives, { ...base, attack: undefined })[0], [ball, roll] = pairOf(own, foes);
  const ways = start.flatMap(({ p, by, tough }): Pick<Path, 'd' | 'p' | 'way'>[] => [
    { d: by, p, way: { attack: 'hunt', star: base.star, hunt: by.id } },
    ...(goEdge(p, tough) >= 0.6 ? [{ d: by, p, way: { attack: 'iso' as const, star: p.id, hunt: by.id } }] : []),
    ...(p === roll ? [{ d: by, p, way: { attack: 'pick' as const, star: ball.id, roll: roll.id, hunt: by.id } }] : []),
    ...(whereFrom(p).rim >= 0.5 && offenseRating(p) >= 70 && defenderProfile(by).rim < 0.4 ? [{ d: by, p, way: { attack: 'inside' as const, star: p.id, hunt: by.id } }] : []),
    ...(canShoot(p) && whereFrom(p).three >= 0.35 && chaser(by) < 0 ? [{ d: by, p, way: { attack: 'threes' as const, star: p.id, hunt: by.id } }] : []),
  ]).map((x) => {
    const c = { ...base, roll: undefined, ...x.way };
    return { ...x, l: menUnder(trips, fives, c)[0], v: edgeWith(energy, fives, [c, him]) };
  });
  const each = foes.flatMap((d) => top(ways.filter((x) => x.d === d), (x) => x.v)).sort((a, b) => b.v - a.v), fair = each.filter((x) => x.way.attack === 'pick' || (defenseRating(x.d) < GO.good && offenseRating(x.p) >= GO.scores && x.v >= each[0].v - GO.far)), list = fair.length > 1 ? fair : each;
  // no two answers play the same for the whole team
  return { list: list.filter((x, i) => x.way.attack === 'hunt' || x.way.attack === 'iso' || list.findIndex((y) => y.way.attack === x.way.attack) === i), ball, roll };
}
/** Who gets the ball less for it. */
function pays({ l, p, way }: Path, told: Said): string {
  const less = named(l.filter((x) => x.p !== p && x.p.id !== way.star), (x) => x.was.fga - x.now.fga, (x) => x.p.id, told);
  return whoWaits(less.was.fga - less.now.fga >= 0.6 ? less.p : undefined, told);
}
export function goAsk(m: Match, base: Plan, most: number): Question {
  const fives = m.teams.map((t) => t.five) as [Lineup, Lineup], own = menOf(fives[0]), him = { ...likely(m), defense: coachOf(m).opens, ...aimOf(coachOf(m).opens, own) }, said: Said = new Set(), told: Said = new Set(), { list, ball, roll } = pathsAt(m, fives, legs(m), base, him);
  return {
    ask: 'Who do you go at?',
    under: 'Pick the defender your team attacks all night.',
    of: list.slice(0, most).map((x) => {
      const { d, p, way } = x, says = whyHim(d, p, way.attack, ball, said), price = goCost(way.attack as 'hunt', d, p, [ball, roll], pays(x, told), said);
      return { key: `go:${d.id}`, man: d, says, price, plan: { roll: undefined, ...way } };
    }),
  };
}
/** Everything before the tip: one question for somebody's first game, and two after that. */
/** Worked out once a match: Draw Five asks for both while you still compare the fives, so the question opens at once. */
const plans = new WeakMap<Match, Plan>(), firsts = new WeakMap<Plan, Map<number, Question>>();
export function firstPlan(m: Match): Plan {
  let p = plans.get(m);
  if (!p) plans.set(m, (p = m.home?.style ? styleOn(m.home.style, m.teams[0].five, m.teams[1].five) : assistantPlan(m)));
  return p;
}
export function asked(m: Match, n: number, base: Plan, so: Answer[]): Question {
  if (so.length) return goAsk(m, { ...base, ...so[0].plan }, 3);
  const most = n > 1 ? 3 : 2, mine = plans.get(m) === base, had = mine ? firsts.get(base)?.get(most) : undefined;
  if (had) return had;
  const q = stopAsk(m, base, most);
  if (mine) firsts.set(base, (firsts.get(base) ?? new Map()).set(most, q));
  return q;
}

/* ------------------------------ in a time-out ------------------------------ */
export interface Reaction {
  key: string;
  /** What is drawn on the card; nothing on the one that changes nothing. */
  on?: `d-${DefenseFocus}` | `a-${AttackFocus}`;
  name: string;
  says: string;
  /** Under it, on a card with a man. */
  more?: string;
  plan: Partial<Plan>;
  /** The man on the card, in place of a drawing. */
  man?: PlayerSpan;
  /** Who plays after it. */
  five?: Lineup;
  /** The last shot: who takes it, or who has two men on him. */
  last?: string;
}
/** Another moment, another line. */
const seedOf = (t: State) => `${t.score.join(':')}/${Math.round(elapsed(t.clock))}`;
/** What there is to change on both ends at this point of the game: the ways to stop one of theirs, and the ways to score that you don't play already. */
function waysNow(m: Match, t: State, fives: [Lineup, Lineup]) {
  const [was, his] = t.plans!, trips = tripsIn(m), told: Said = new Set(), seed = seedOf(t);
  /** `him`: the question has said his name. */
  const stops = (p: PlayerSpan, most: number, him = false): Reaction[] => {
    const n = nameOf(p), NAME = { trap: `Two men on ${n}`, threes: `Stay on ${n}`, paint: 'Everybody inside' } as Partial<Record<DefenseFocus, string>>;
    const ways = (['threes', 'paint', 'trap', 'box'] as const).filter((d) => (d === 'trap' || d === 'box' || natural(p).includes(d)) && !(was.defense === d && (was.stop === p.id || d === 'threes' || d === 'paint'))).map((d) => {
      const plan = { defense: d, stop: p.id, also: undefined }, l = menUnder(trips, fives, { ...was, ...plan })[1], at = l.find((x) => x.p === p)!;
      return { plan, at, l, v: edgeWith(t.energy, fives, [{ ...was, ...plan }, his]) + STOP.cut * Math.min(STOP.most, -gains(at)) + (natural(p).includes(d) ? STOP.own : 0) };
    });
    return top(ways, (x) => x.v, most).map(({ plan, at, l }) => {
      const next = gainer(l, p, told);
      return { key: plan.defense, on: `d-${plan.defense}`, name: NAME[plan.defense] ?? `${nameOf(at.by)} follows ${him ? 'him' : n} everywhere`, says: whoGets(next.p, gets(next), told), plan };
    });
  };
  const goes = (most: number, not?: PlayerSpan): Reaction[] => {
    const { list, ball, roll } = pathsAt(m, fives, t.energy, was, his), now = (x: Path) => x.way.attack === was.attack && (x.way.attack === 'hunt' ? x.way.hunt === was.hunt : x.way.star === was.star);
    return list.filter((x) => !now(x) && x.p !== not).slice(0, most).map((x) => {
      const n = nameOf(x.p), a = x.way.attack!;
      return { key: `${a}:${x.d.id}`, on: `a-${a}`, name: a === 'hunt' ? `Go at ${nameOf(x.d)}` : a === 'iso' ? `Give ${n} the ball` : a === 'pick' ? 'Pick and roll' : a === 'inside' ? 'Go inside' : 'Shoot threes', says: a === 'hunt' ? `${goesAt(x.p, told)} ${pays(x, told)}` : a === 'iso' ? `${inStop('alone', seed + x.p.id, { d: nameOf(x.d) }, told)} ${pays(x, told)}` : a === 'pick' ? `${inStop('pair', seed, { ball: nameOf(ball), roll: nameOf(roll) }, told)} ${pays(x, told)}` : a === 'inside' ? `${inStop('low', seed, { n }, told)} ${pays(x, told)}` : `${inStop('deep', seed, { n }, told)} ${DRY}`, plan: { roll: undefined, ...x.way } };
    });
  };
  /** Who scores most for them, the way it goes now. */
  const best = () => top(menUnder(trips, fives, was)[1], (x) => x.now.pts)[0].p;
  return { stops, goes, best };
}
/** What hurts you now and two things you can do about it, or where your points could come from; and you can always leave it as it is. */
export function askStop(m: Match, t: State, fives: [Lineup, Lineup], hot?: { p: PlayerSpan; points: number; usually: number }): { ask: string; of: Reaction[] } {
  const lead = t.score[0] - t.score[1], on = hot && menOf(fives[1]).find((p) => p.id === hot.p.id), w = waysNow(m, t, fives);
  if (hot && on)
    return {
      ask: `${nameOf(on)} has ${hot.points} already. What now?`,
      of: [...w.stops(on, 2, true), { key: 'keep', name: 'Play on', says: `Usually he has ${hot.usually} by now. ${inStop('hot', seedOf(t))}`, plan: {} }],
    };
  const go = w.goes(2);
  return {
    ask: lead < 0 ? `Down ${-lead}. Where do you go now?` : lead ? `Up ${lead}. What next?` : 'All even. What next?',
    of: [
      ...go,
      // nowhere else to go: then their best man
      ...(go.length < 2 ? w.stops(w.best(), 2 - go.length) : []),
      { key: 'keep', name: 'Play on', says: inStop(lead > 0 ? 'ahead' : lead ? 'behind' : 'level', seedOf(t)), plan: {} },
    ],
  };
}

/* ------------------------------ when the game stops by itself ------------------------------ */
const nth = (n: number) => ['no', 'one', 'two', 'three', 'four', 'five'][n] ?? String(n);
/** A star in foul trouble: he sits, he guards somebody who does little, or he plays on. */
function askFouls(m: Match, t: State, fives: [Lineup, Lineup], p: PlayerSpan, n: number): { ask: string; of: Reaction[] } {
  const name = nameOf(p), mine = menOf(fives[0]), theirs = menOf(fives[1]), was = t.plans![0], team = m.teams[0], of: Reaction[] = [];
  const five = restedFive({ ...team, men: team.men.filter((x) => x !== p) }, t, 0, fives[0], t.wanted.filter((id) => id !== p.id)), on = team.men.length > 5 ? menOf(five).find((x) => !mine.includes(x)) : undefined;
  if (on) of.push({ key: 'sit', man: p, name: `Sit ${name} down`, says: inStop('sit', seedOf(t), { on: nameOf(on), n: name }), plan: {}, five });
  // the man of theirs with the fewest shots, and whoever has him now takes his
  const guard = assistantGuard(theirs, mine, focusOf(was, fives[0], fives[1])), his = theirs.find((x) => guard[x.id] === p.id), shots = Object.fromEntries(menUnder(tripsIn(m), fives, was)[1].map((x) => [x.p.id, x.now.fga])), at = STARTER_SLOTS.findIndex((s) => fives[0][s] === p);
  const easy = his && theirs.filter((x) => x !== his && Math.abs(theirs.indexOf(x) - at) <= 2).sort((a, b) => shots[a.id] - shots[b.id])[0], other = easy && mine.find((x) => x.id === guard[easy.id]);
  if (his && easy && other && shots[his.id] - shots[easy.id] >= 2.5) of.push({ key: 'easy', on: 'd-switch', name: `${name} guards ${nameOf(easy)}`, says: inStop(shots[easy.id] <= 9 ? 'quiet' : 'less', seedOf(t), { easy: nameOf(easy), other: nameOf(other), his: nameOf(his) }), plan: { guard: { ...guard, [easy.id]: p.id, [his.id]: other.id } }, five: fives[0] });
  of.push({ key: 'keep', name: 'Leave him in', says: inStop('leave', seedOf(t), { left: n >= 5 ? 'One more foul' : `${n === 4 ? 'Two' : 'Three'} more fouls` }), plan: {}, five: fives[0] });
  return { ask: `${name} has ${nth(n)} fouls. What now?`, of };
}
/** The last shot: who takes it, or whom you send two men at. */
function askLast(t: State, fives: [Lineup, Lineup]): { ask: string; of: Reaction[] } {
  const side = t.ball, lead = t.score[0] - t.score[1], men = menOf(fives[side]), have = (p: PlayerSpan) => t.lines[side][p.id], now = (p: PlayerSpan) => have(p)?.pts ?? 0;
  const three = [...new Set([top(men, now)[0], ...top(men, offenseRating, 3)])].slice(0, 3), hot = top(three, now)[0], star = top(three, offenseRating)[0];
  const says = (p: PlayerSpan) => { const x = have(p); return `${now(p)} points tonight${x?.fga ? `, ${x.fgm} of ${x.fga} shots` : ''}.`; };
  const told: Said = new Set(), falls = (p: PlayerSpan) => { const x = have(p); return !!x && x.fga >= 5 && x.fgm / x.fga >= 0.5; };
  const why = (p: PlayerSpan) => (side ? (p === hot ? (falls(p) ? 'hisHot' : 'hisMost') : p === star ? 'hisBest' : 'hisOther') : p === hot && falls(p) ? 'myHot' : p === star || p === hot ? 'myBest' : 'myOther');
  return {
    ask: side ? 'They have the last shot. Who do you put two men on?' : lead < 0 ? `Down ${-lead}, last shot. Who takes it?` : lead ? `Up ${lead}, your ball. Who shoots?` : 'All even, last shot. Who takes it?',
    of: three.map((p) => ({ key: `last:${p.id}`, man: p, name: nameOf(p), says: says(p), more: inStop(why(p), seedOf(t), {}, told), plan: {}, last: p.id })),
  };
}
/** One question for the reason the game has stopped. */
export function askWhy(m: Match, t: State, fives: [Lineup, Lineup], why: Why): { ask: string; of: Reaction[] } {
  const lead = t.score[0] - t.score[1], keep = (says: string): Reaction => ({ key: 'keep', name: 'Play on', says, plan: {} }), here = (p?: PlayerSpan) => (p && menOf(fives[1]).includes(p) ? p : undefined);
  if (why.kind === 'last') return askLast(t, fives);
  if (why.kind === 'fouls' && menOf(fives[0]).includes(why.p)) return askFouls(m, t, fives, why.p, why.n);
  if (why.kind === 'rest' || why.kind === 'fouls') return askStop(m, t, fives);
  const w = waysNow(m, t, fives), up = (l: Reaction[], more: () => Reaction[]) => (l.length < 2 ? [...l, ...more()].slice(0, 2) : l);
  if (why.kind === 'close') {
    const [a, b] = [w.goes(2), w.stops(w.best(), 1)], score = lead < 0 ? `Down ${-lead}` : lead ? `Up ${lead}` : 'All even';
    return { ask: `${score}, two minutes left. What do you play?`, of: [...(lead > 0 ? [...b, ...a.slice(0, 1)] : lead < 0 ? up(a, () => b) : [...a.slice(0, 1), ...b]), keep(inStop('close', seedOf(t)))] };
  }
  if (why.kind === 'run') {
    const p = here(why.p) ?? w.best(), l = [...w.stops(p, 1), ...w.goes(1)];
    return { ask: `They are on ${why.points === 8 || why.points === 11 || why.points === 18 ? 'an' : 'a'} ${why.points}:0 run. What now?`, of: [...up(l, () => w.stops(p, 2).slice(1)), keep(inStop('run', seedOf(t)))] };
  }
  if (why.kind === 'cold') return { ask: `${nameOf(why.p)} has ${why.points} points on ${why.shots}. Where do you go now?`, of: [...up(w.goes(2, why.p), () => w.stops(w.best(), 1)), keep(`Usually he has ${why.usually} by now. ${inStop('cold', seedOf(t))}`)] };
  const p = here(why.p);
  if (!p) return askStop(m, t, fives);
  return { ask: `${nameOf(p)} has ${why.points} already${why.held ? ', and your plan was to stop him' : ''}. What now?`, of: [...w.stops(p, 2, true), keep(`Usually he has ${why.usually} by now. ${inStop('hot', seedOf(t))}`)] };
}

/* ------------------------------ what your answers did ------------------------------ */
export interface Did {
  key: string;
  man: PlayerSpan;
  /** "Two men on Price." */
  what: string;
  /** "12 points on 4 of 13. Usually 24." */
  facts: string;
  /** What it cost, or that it cost nothing. */
  more?: string;
  tone?: 'up' | 'dn';
  /** The same for the line over a running game: "Tatum", "2 points, 1 of 5", "usually 6". */
  now: [who: string, has: string, usually: string];
}
const pts = (n: number) => `${n} point${n === 1 ? '' : 's'}`;
const share = (now: number, usually: number): 'up' | 'dn' | undefined => (now >= usually * 1.12 ? 'up' : now <= usually * 0.88 ? 'dn' : undefined);
/** One plan, from one moment to another: what it did to the man you wanted to stop, and to those you sent. */
/** `base`: nobody asked him about the attack, and as long as it is the one his assistant set, it is not his answer. */
export function didOf(fives: [Lineup, Lineup], trips: number, plan: Plan, s: Spent, base?: Plan): Did[] {
  const out: Did[] = [], [own, foes] = menUnder(trips, fives, plan);
  const of = (side: Side, id: string) => {
    const l = s.line(side, id);
    return l && { pts: Math.round(l.pts), fga: l.fga, shots: `${l.fgm} of ${l.fga}`, has: `${pts(Math.round(l.pts))}, ${l.fga ? `${l.fgm} of ${l.fga}` : 'no shots'}`, usually: Math.round(s.usual(side, 'pts', id)) };
  };
  const at = plan.defense && ['threes', 'paint', 'trap', 'box'].includes(plan.defense) ? foes.find((x) => x.p.id === plan.stop) : undefined, his = at && of(1, at.p.id);
  if (at && his) {
    const n = nameOf(at.p), rest = foes.filter((x) => x !== at).flatMap((x) => { const y = of(1, x.p.id); return y ? [{ ...y, p: x.p }] : []; }), free = top(rest, (x) => x.pts - x.usually)[0], tone = share(his.pts, his.usually);
    out.push({ key: `stop${at.p.id}`, man: at.p, what: plan.defense === 'trap' ? `Two men on ${n}` : plan.defense === 'box' ? `${nameOf(at.by)} on ${n}, everywhere` : plan.defense === 'threes' ? `You stayed on ${n}` : `Help inside against ${n}`, facts: `${his.fga ? `He had ${his.pts} points on ${his.shots}.` : his.pts ? `He had ${his.pts} points without a shot.` : 'He hasn’t taken a shot yet.'}${his.usually ? ` Usually ${his.usually}.` : ''}`, more: free && free.pts - free.usually >= 3 ? `${nameOf(free.p)} had ${free.pts}${free.usually ? `, usually ${free.usually}` : ''}.` : tone === 'dn' ? 'Nobody else made up for it.' : undefined, tone: tone === 'dn' ? 'up' : tone === 'up' ? 'dn' : undefined, now: [n, his.has, his.usually ? `usually ${his.usually}` : ''] });
  }
  const a = base && attackKey(base) === attackKey(plan) ? undefined : plan.attack, one1 = a === 'hunt' ? own.find((x) => x.by.id === plan.hunt) : own.find((x) => x.p.id === (a === 'pick' ? plan.roll : plan.star)), mine = one1 && of(0, one1.p.id), other = a === 'pick' ? own.find((x) => x.p.id === plan.star) : undefined, too = other && of(0, other.p.id);
  if (a && one1 && mine && ['hunt', 'iso', 'pick', 'inside', 'threes'].includes(a)) {
    const n = nameOf(one1.p);
    if (a === 'threes') {
      const made = s.team(0, 'tpm'), all = s.team(0, 'tpa'), usually = Math.round(s.usual(0, 'tpm'));
      out.push({ key: 'go', man: one1.p, what: 'You shot threes', facts: `${made} of ${all} went in. Usually you make ${usually}.`, more: `${n} had ${mine.pts} points, usually ${mine.usually}.`, tone: share(made, usually), now: ['Your threes', `${made} of ${all}`, `usually ${usually} go in`] });
    } else if (other && too) out.push({ key: 'go', man: other.p, what: `${nameOf(other.p)} and ${n} ran the pick and roll`, facts: `${too.pts} points and ${mine.pts}. Usually ${too.usually} and ${mine.usually}.`, tone: share(too.pts + mine.pts, too.usually + mine.usually), now: [`${nameOf(other.p)} and ${n}`, pts(too.pts + mine.pts), `usually ${too.usually + mine.usually}`] });
    else out.push({ key: 'go', man: one1.p, what: a === 'hunt' ? `${n} went at ${nameOf(one1.by)}` : a === 'iso' ? `${n} got the ball` : `You went inside with ${n}`, facts: `${mine.fga ? `${mine.pts} points on ${mine.shots}.` : mine.pts ? `${mine.pts} points without a shot.` : 'No shot for him yet.'}${mine.usually ? ` Usually ${mine.usually}.` : ''}`, tone: share(mine.pts, mine.usually), now: [n, mine.has, mine.usually ? `usually ${mine.usually}` : ''] });
  }
  return out;
}
