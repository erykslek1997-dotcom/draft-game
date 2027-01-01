import type { Happened } from '../broadcast/highlights';
import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { chasedBy, gameThree, onWhom, OPEN, RIM, type BoxLineStats, type DefenseFocus } from '../engine/liveGame';
import { breakPoints, elapsed, FOUL_OUT, foulsOf, freshOf, linesOf, menOf, paceIn, runAt, samePlan, secondsOf, seenOf, shotsOver, TROUBLE, whereFrom, type Clock, type Match, type Plan, type Side, type State, type Usual } from '../engine/planGame';
import { surprises } from '../engine/planTargets';
import { attackSeen, capital, defenseSeen, nameOf, tempoSeen, type Men } from './planNames';
import { saidOf } from './playWords';

/** What the match with a plan says: the choices by name, how a squad fits them, what comes out of them, and what one sees from the bench. */
export * from './planNames';
export const everybody = (m: Match): Men => new Map(m.teams.flatMap((c) => c.men.map((p) => [p.id, p])));
const best = (l: PlayerSpan[], f: (p: PlayerSpan) => number, n = 1) => [...l].sort((a, b) => f(b) - f(a)).slice(0, n);

/* ------------------------------ the scouting report ------------------------------ */
/** What an average team does here in a game (`scripts/simPlan.ts`, 120 teams). */
export const MOST = { rim: 33, threes: 32, breaks: 21 };
/** The three numbers of a team, a game: shots at the rim, threes, points on the break. */
export function teamNumbers(u: Usual, side: Side, five: PlayerSpan[]): typeof MOST {
  const l = five.map((p) => [u.lines[side][p.id], whereFrom(p)] as const);
  return { rim: l.reduce((v, [x, w]) => v + ((x.fga - x.tpa) * w.rim) / Math.max(0.01, 1 - w.three), 0), threes: l.reduce((v, [x]) => v + x.tpa, 0), breaks: u.breaks[side] };
}

/* ------------------------------ the two choices ------------------------------ */
export type Fit = 'strong' | 'fair' | 'weak';
export const levelOf = (v: number): Fit => (v >= 0.6 ? 'strong' : v <= -0.6 ? 'weak' : 'fair');
/** A shooter and the weak defender who has to chase him: he gets more threes, and better ones. */
export interface Loose {
  p: PlayerSpan;
  by: PlayerSpan;
}
/** The one who matters most among them, if there is one, under the plan of the defense. */
export function looseShooter(off: Lineup, def: Lineup, d: Pick<Partial<Plan>, 'defense' | 'stop' | 'also' | 'guard'>): Loose | null {
  const men = menOf(off), on = onWhom(men, menOf(def), d), worth = (i: number) => (on[i].tough <= -1.2 && gameThree(men[i]).pct >= 0.35 && gameThree(men[i]).rate >= 0.15 ? -on[i].tough * gameThree(men[i]).rate * gameThree(men[i]).pct : 0);
  const i = men.reduce((b, _, k) => (worth(k) > worth(b) ? k : b), 0);
  return worth(i) ? { p: men[i], by: on[i].by } : null;
}
/** For both sides, by who has the ball, while a plan is on. */
export const looseIn = (p: Pick<State['parts'][number], 'fives' | 'plans'>): [Loose | null, Loose | null] => [looseShooter(p.fives[0], p.fives[1], p.plans[1]), looseShooter(p.fives[1], p.fives[0], p.plans[0])];
export const looseFact = (l: Loose) => `${nameOf(l.by)} on ${nameOf(l.p)}. That’s open threes all night.`;

/* ------------------------------ what comes out of it ------------------------------ */
/** One line under a plan: today, and what is usual here after as many minutes. `tone`: good or bad for you. */
export interface Row {
  what: string;
  today: string;
  usually: string;
  tone?: 'up' | 'dn';
}
const shots = (l: Pick<BoxLineStats, 'fgm' | 'fga'>) => `${Math.round(l.fgm)}/${Math.round(l.fga)}`;
type Shot = { fgm: number; fga: number };
const total = (l: BoxLineStats[], f: (x: BoxLineStats) => Shot): Shot => l.reduce((v, x) => ({ fgm: v.fgm + f(x).fgm, fga: v.fga + f(x).fga }), { fgm: 0, fga: 0 });
const threes = (x: BoxLineStats): Shot => ({ fgm: x.tpm, fga: x.tpa }), twos = (x: BoxLineStats): Shot => ({ fgm: x.fgm - x.tpm, fga: x.fga - x.tpa }), all = (x: BoxLineStats): Shot => ({ fgm: x.fgm, fga: x.fga });
/** Points for a side over the usual of as many minutes, seen from your bench. */
const toned = (side: Side, over: number, enough: number, minutes: number): Row['tone'] => (minutes < 6 || Math.abs(over) < enough * Math.sqrt(minutes / 24) ? undefined : over > 0 === !side ? 'up' : 'dn');
export interface Report {
  /** What your defense and your attack do, two lines each: what you wanted, and what it costs. */
  defense: Row[];
  attack: Row[];
  /** The one number each of them is about, by its name in the comparison of the teams: theirs, then yours. */
  aim: [Row | null, Row | null];
}
/** That number in the comparison of the teams: what is usual by now, or what it did since you changed your mind. */
export interface Mark {
  what: string;
  side: Side;
  today: string;
  note: string;
  tone?: Row['tone'];
}
/** From one moment to another: what came of it, against what is usual here in as many trips. */
export function reportOf(m: Match, t: Pick<State, 'live'>, plan: Plan, u: Usual, from: number, upTo: number): Report {
  const live = t.live!, had = from ? linesOf(live, from) : null, till = linesOf(live, upTo), last = live.moments[upTo - 1], first = from ? live.moments[from - 1] : null;
  const lines = till.map((l, s) => Object.fromEntries(Object.entries(l).map(([id, x]) => [id, had ? (Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v - (had[s][id] as unknown as Record<string, number>)[k]])) as unknown as BoxLineStats) : x]))) as State['lines'];
  const minutes = Math.max(0.1, (elapsed({ quarter: last.quarter, left: last.left }) - (first ? elapsed({ quarter: first.quarter, left: first.left }) : 0)) / 60), men = everybody(m), base = m.teams.map((c) => menOf(c.five)) as [PlayerSpan[], PlayerSpan[]], pace = paceIn(live, u, from, upTo), share = (minutes * pace) / 48;
  const usual = (side: Side, id: string): BoxLineStats | undefined => {
    const l = u.lines[side][id], own = lines[side][id];
    return l && own && (Object.fromEntries(Object.entries(l).map(([k, v]) => [k, (v * own.min * pace) / Math.max(1, l.min)])) as unknown as BoxLineStats);
  };
  const shotRow = (side: Side, what: string, now: Shot, was: Shot, value: number, enough: number): Row => ({ what, today: shots(now), usually: shots(was), tone: toned(side, (now.fgm - was.fgm) * value - (now.fga - was.fga) * 1.02, enough, minutes) });
  const man = (side: Side, id: string): Row | null => {
    const now = lines[side][id], was = usual(side, id);
    if (!now || !was) return null;
    const row = shotRow(side, nameOf(men.get(id)!), now, was, 2.2, 2.5);
    // for the man you wanted to stop, a shot he does not take is a point for you
    return { ...row, today: `${shots(now)}${now.tov > 1 ? `, ${now.tov} lost` : ''}`, usually: `${shots(was)}${was.tov >= 1.5 ? `, ${Math.round(was.tov)} lost` : ''}`, tone: toned(side, now.pts - was.pts - (now.tov - was.tov) - (side ? 0 : 0.6 * (now.fga - was.fga)), 2.5, minutes) };
  };
  const team = (side: Side, what: string, f: (x: BoxLineStats) => Shot, value: number, enough: number, skip?: string): Row => {
    const ids = Object.keys(lines[side]).filter((id) => id !== skip), was = total(base[side].filter((p) => p.id !== skip).map((p) => u.lines[side][p.id]), f);
    return shotRow(side, what, total(ids.map((id) => lines[side][id]), f), { fgm: was.fgm * share, fga: was.fga * share }, value, enough);
  };
  const count = (side: Side, what: string, now: number, usually: number, enough: number, good: 1 | -1 = 1): Row => ({ what, today: String(Math.round(now)), usually: String(Math.round(usually * share)), tone: toned(side, good * (now - usually * share), enough, minutes) });
  const breaks = (side: Side) => count(side, side ? 'Their points on the break' : 'Your points on the break', breakPoints(live, side, from, upTo), u.breaks[side], 3);
  const lost = (side: Side) => count(side, side ? 'Balls they lost' : 'Balls you lost', Object.values(lines[side]).reduce((v, l) => v + l.tov, 0), base[side].reduce((v, p) => v + u.lines[side][p.id].tov, 0), 2, -1);
  const points = (side: Side) => count(side, side ? 'Their points' : 'Your points', last.score[side] - (first?.score[side] ?? 0), base[side].reduce((v, p) => v + u.lines[side][p.id].pts, 0), 4);
  // over one defender: as many minutes of his as he had
  const over = (side: Side, id: string): Row | null => {
    const now = shotsOver(live, side, id, from, upTo), own = lines[side][id], all = u.lines[side][id], was = u.over[side][id];
    if (!own || !all || !was) return null;
    const k = (own.min * pace) / Math.max(1, all.min);
    return shotRow(side ? 0 : 1, `Shots over ${nameOf(men.get(id)!)}`, now, { fgm: was.fgm * k, fga: was.fga * k }, 2.2, 3);
  };
  const fouls = (side: Side, id: string): Row | null => (lines[side][id] ? { what: `Fouls on ${nameOf(men.get(id)!)}`, today: String(Math.round(lines[side][id].pf)), usually: String(Math.round(usual(side, id)?.pf ?? 0)), tone: undefined } : null);
  const inner = best(base[1], (p) => whereFrom(p).rim * u.lines[1][p.id].fga)[0].id, some = (...l: (Row | null)[]) => l.filter((x): x is Row => !!x);
  const sum = (side: Side, k: keyof BoxLineStats) => Object.values(lines[side]).reduce((v, l) => v + l[k], 0), usually = (side: Side, k: keyof BoxLineStats) => base[side].reduce((v, p) => v + u.lines[side][p.id][k], 0);
  // a good attack passes: the assists tell how much of it there was
  const assists = (side: Side) => count(side, side ? 'Their assists' : 'Your assists', sum(side, 'ast'), usually(side, 'ast'), 3), fouls5 = count(0, 'Your fouls', sum(0, 'pf'), usually(0, 'pf'), 4, -1);
  const line = (id: string): Row | null => {
    const now = lines[1][id], was = usual(1, id);
    return now && was ? { what: `${nameOf(men.get(id)!)} at the line`, today: `${Math.round(now.ftm)}/${Math.round(now.fta)}`, usually: `${Math.round(was.ftm)}/${Math.round(was.fta)}`, tone: now.fta >= 6 ? (now.ftm <= now.fta * 0.5 ? 'up' : now.ftm >= now.fta * 0.62 ? 'dn' : undefined) : undefined } : null;
  };
  const four = (side: Side, id: string) => team(side, 'The other four', all, 2.2, 4, id), chased = chasedBy(plan), hunts = plan.hunt === RIM || plan.hunt === OPEN ? null : plan.hunt;
  return {
    defense: {
      man: () => some(assists(1), points(1)), paint: () => some(man(1, inner), team(1, 'Their threes', threes, 3, 4)), threes: () => some(team(1, 'Their threes', threes, 3, 4), man(1, inner)), breaks: () => some(breaks(1), points(1)),
      switch: () => some(assists(1), points(1)), drop: () => some(man(1, inner), points(1)), zone23: () => some(man(1, inner), team(1, 'Their threes', threes, 3, 4)), zone32: () => some(team(1, 'Their threes', threes, 3, 4), man(1, inner)), zone131: () => some(lost(1), team(1, 'Their threes', threes, 3, 4)),
      trap: () => some(lost(1), man(1, plan.stop)), scramble: () => some(lost(1), team(1, 'Their threes', threes, 3, 4)), box: () => some(man(1, plan.stop), four(1, plan.stop)), triangle: () => some(...chased.map((id) => man(1, id))), leave: () => some(man(1, plan.stop), four(1, plan.stop)), hack: () => some(line(plan.stop), fouls5),
    }[plan.defense](),
    attack: {
      hunt: () => (hunts ? some(over(1, hunts), fouls(1, hunts)) : plan.hunt === RIM ? some(team(0, 'Your twos', twos, 2, 4), lost(0)) : some(points(0), lost(0))), iso: () => some(man(0, plan.star), four(0, plan.star)), pick: () => some(man(0, plan.star), plan.roll ? man(0, plan.roll) : null), move: () => some(assists(0), points(0)),
      inside: () => some(team(0, 'Your twos', twos, 2, 4), lost(0)), threes: () => some(team(0, 'Your threes', threes, 3, 4), points(0)), glass: () => some(count(0, 'Your second shots', secondsOf(live, 0, from, upTo), u.seconds[0], 2), breaks(1)),
    }[plan.attack](),
    aim: [
      { man: () => ({ ...assists(1), what: 'Assists' }), paint: () => team(1, 'Twos', twos, 2, 4), threes: () => team(1, 'Threes', threes, 3, 4), breaks: () => ({ ...breaks(1), what: 'On the break' }), switch: () => ({ ...assists(1), what: 'Assists' }), drop: () => man(1, inner), zone23: () => team(1, 'Twos', twos, 2, 4), zone32: () => team(1, 'Threes', threes, 3, 4), zone131: () => ({ ...lost(1), what: 'Balls lost' }), trap: () => ({ ...lost(1), what: 'Balls lost' }), scramble: () => ({ ...lost(1), what: 'Balls lost' }), box: () => man(1, plan.stop), triangle: () => man(1, plan.stop), leave: () => man(1, plan.stop), hack: () => line(plan.stop) }[plan.defense](),
      { hunt: () => (hunts ? over(1, hunts) : plan.hunt === RIM ? team(0, 'Twos', twos, 2, 4) : null), iso: () => man(0, plan.star), pick: () => (plan.roll ? man(0, plan.roll) : null), move: () => ({ ...assists(0), what: 'Assists' }), inside: () => team(0, 'Twos', twos, 2, 4), threes: () => team(0, 'Threes', threes, 3, 4), glass: () => count(0, 'Second shots', secondsOf(live, 0, from, upTo), u.seconds[0], 2) }[plan.attack](),
    ],
  };
}
/** What your plan is about, for the comparison of the teams. `spell`: since when you play it. */
export function marksOf(m: Match, t: Pick<State, 'live'>, spell: Spell, u: Usual, upTo: number): Mark[] {
  if (upTo < 1) return [];
  const whole = reportOf(m, t, spell.plan, u, 0, upTo).aim, now = spell.from ? (upTo > spell.from ? reportOf(m, t, spell.plan, u, spell.from, upTo).aim : [null, null]) : whole, l = t.live!.moments[upTo - 1];
  const fresh = spell.from > 0 && elapsed({ quarter: l.quarter, left: l.left }) - elapsed(spell.at) < 90;
  return whole.flatMap((row, i): Mark[] => (row ? [{ what: row.what, side: i ? 0 : 1, today: row.today, note: !spell.from ? `Usually ${row.usually} by now` : fresh || !now[i] ? `Your plan since ${whenOf(spell.at)}` : `${now[i]!.today} since ${whenOf(spell.at)}, usually ${now[i]!.usually}`, tone: fresh ? undefined : now[i]?.tone }] : []));
}
/** The five who play most for them: a star does not leave the list because he sits for a minute. */
export function theirFive(m: Match, t: Pick<State, 'lines'>): PlayerSpan[] {
  const now = best(m.teams[1].men, (p) => (t.lines[1][p.id]?.min ?? 0) + (menOf(m.teams[1].five).includes(p) ? 3 : 0), 5);
  return m.teams[1].men.filter((p) => now.includes(p));
}
/** A man of theirs today against what he usually does here. */
export interface ManRow {
  p: PlayerSpan;
  line: BoxLineStats;
  usually: Shot | null;
  /** What he usually has by now. */
  pts: number;
}
export function theirMen(m: Match, t: Pick<State, 'lines' | 'live'>, u: Usual): ManRow[] {
  const pace = t.live ? paceIn(t.live, u, 0, t.live.moments.length) : 1;
  return theirFive(m, t).map((p) => {
    const line = t.lines[1][p.id], was = u.lines[1][p.id], share = was ? (line.min * pace) / Math.max(1, was.min) : 0;
    return { p, line, pts: was ? was.pts * share : 0, usually: was ? { fgm: was.fgm * share, fga: was.fga * share } : null };
  });
}

/** One sentence on top of the list, and what it means for you. */
export interface Line {
  text: string;
  more?: string;
  tone?: 'up' | 'dn';
}
const MAKES: Partial<Record<Happened['kind'], string>> = { three: 'hits the three', corner: 'hits the three from the corner', mid: 'hits the jumper', hook: 'hooks it in', floater: 'floats it in', layup: 'scores at the rim', dunk: 'throws it down', lob: 'finishes the lob', putback: 'cleans up the mess' };
/** What happened in a play, said with the plan behind it. `plain`: no plan had anything to do with it. */
export function playLine(live: NonNullable<State['live']>, w: Happened, plans: [Plan, Plan], men: Men, loose: [Loose | null, Loose | null]): Line & { plain?: boolean } {
  const a = plans[w.side], d = plans[w.side ? 0 : 1], mine = w.side === 0, p = live.players[w.side][w.by], by = nameOf(p), other = w.stop === null ? null : nameOf(live.players[w.side ? 0 : 1][w.stop]);
  const made = w.pts > 0 && w.kind !== 'ft', three = w.kind === 'three' || w.kind === 'corner' || w.kind === 'miss3', rim = /dunk|layup|lob|putback|hook/.test(w.kind), chased = chasedBy(d), doubled = chased.includes(p.id), trapped = d.defense === 'trap' && d.stop === p.id, star = chased.length ? men.get(chased[0]) : undefined, left = d.defense === 'leave' && d.stop === p.id;
  const say = (text: string): Line => ({ text, tone: w.kind === 'ft' ? (w.made ? (mine ? 'up' : 'dn') : undefined) : made === mine ? 'up' : 'dn' }), We = mine ? 'You' : 'They', Them = mine ? 'They' : 'You', them = mine ? 'them' : 'you', their = mine ? 'their' : 'your';
  // the same thing is not said the same way every time
  const one = (...l: string[]) => say(l[w.i % l.length]);
  if (w.kind === 'ft') return d.defense === 'hack' && d.stop === p.id ? one(`${Them} foul ${by} on purpose, and he makes ${w.made} of 2`, `${by} has to shoot two. ${w.made ? `He makes ${w.made}` : 'Look away'}`) : { ...say(`${by} makes ${w.made} of 2 at the line`), plain: true };
  if (trapped && w.kind === 'steal') return one(`Four arms around ${by}, and two of them belong to ${other}. Gone`, `Two men jump at ${by}, and ${other} runs off with the ball`);
  if (d.defense === 'scramble' && w.kind === 'steal') return one(`Hands everywhere, and ${other} rips it from ${by}`, `${by} looks for the free man, and ${other} says thank you`);
  if (d.defense === 'zone131' && w.kind === 'steal') return one(`${by} throws it right into the arms of ${other}`, `${other} was waiting for that pass from ${by}`);
  if (doubled) return made ? one(`${by} has a man in his jersey and scores anyway`, `Nothing ${Them === 'You' ? 'you' : 'they'} can do. ${by} scores with a man all over him`) : w.kind === 'steal' ? one(`${by} can’t shake ${other}, and now the ball is gone, too`, `${other} sticks to ${by} and comes away with the ball`) : w.kind === 'block' ? say(`${by} shoots over his shadow, and the shadow swats it. ${other}`) : one(`${by} can’t breathe out there, and the shot shows it`, `${by} shoots with a man all over him, and misses`);
  if (w.kind === 'steal') return a.tempo === 'push' && w.i % 2 ? say(`${We} run faster than the ball, and ${other} takes it from ${by}`) : a.attack === 'iso' && a.star === p.id ? say(`${by} goes alone, and ${other} picks his pocket`) : { ...say(`${other} steals it from ${by}`), plain: true };
  if (w.kind === 'block') return d.defense === 'drop' ? one(`${other} never left the rim, and ${by} finds out`, `${by} comes off the screen, and ${other} sends it back`) : d.defense === 'zone23' ? one(`Three men under the rim, and ${other} swats ${by}`, `${by} walks into a wall, and the wall is called ${other}`) : d.defense === 'paint' ? one(`The lane is locked. ${other} swats ${by}`, `${other} and the whole family were waiting for ${by}`) : { ...say(`${other} blocks ${by}`), plain: true };
  // the last shot of the trip, and the man it went over
  const m = live.moments[w.i], tested = m?.over?.length ? live.players[w.side ? 0 : 1][m.over[m.over.length - 1][0]] : undefined, prey = a.attack === 'hunt' && tested?.id === a.hunt ? nameOf(tested) : null;
  if (prey && !w.brk) return made ? one(`${We} find ${prey}, and ${by} scores right over him`, `${by} looks for ${prey}, finds him and scores`, `Poor ${prey}. ${by} scores`, `${prey} on ${by}. You know how that ends`, `${by} licks his lips and goes right at ${prey}`, `Somebody help ${prey}. ${by} scores`, `${by} against ${prey} should be illegal`) : one(`${We} go at ${prey}, and for once he survives. ${by} misses`, `${by} has ${prey} where he wants him, and misses`, `${prey} holds on for dear life, and ${by} misses`);
  if (made && !w.brk && a.attack === 'glass' && (m?.second ?? 0) > 0) return w.kind === 'putback' ? one(`Nobody boxes out ${by}, and he cleans up the mess`, `Miss it, get it, score it. ${by}`) : one(`A second chance, and ${by} takes it`, `${We} get the miss back, and ${by} says thank you`);
  if (w.brk && d.attack === 'glass' && a.tempo !== 'push') return one(`${Them} all went for the rebound, and ${by} is all alone down there`, `Nobody is back, and ${by} can take his time`);
  // a weak man on a shooter: that is why he is open
  const late = three && loose[w.side]?.p.id === p.id ? nameOf(loose[w.side]!.by) : null;
  if (late) return made ? one(`${late} is a step late, and ${by} makes him pay, three`, `${by} loses ${late} and buries the three`) : one(`${late} is late, and ${by} lets him off the hook, no three`, `${by} loses ${late}, and the three rims out`);
  // your own attack first: you called it
  if (a.tempo === 'push' && w.brk) return one(`${We} run, and ${by} scores before ${mine ? 'they' : 'you'} turn around`, `${We} take off, and nobody catches ${by}`, `Blink and you miss it. ${by} on the break`, `${Them} are still walking, and ${by} has scored`);
  // on the break nobody has a defense or a play yet
  if (w.brk && made) return { ...say(`${by} beats them down the floor`), plain: true };
  if (a.attack === 'iso' && a.star === p.id) return made ? one(`Everybody gets out of the way, and ${by} goes to work`, `${by}, one on one. That was never fair`, `${by} is enjoying this`, `Four men watch, and ${by} scores`, `${by} waves everybody away and scores`, `Nobody helps, and nobody could. ${by}`) : one(`Everybody gets out of the way, and ${by} misses`, `${by} goes alone, and this one doesn’t fall`, `Four men watch ${by} miss`);
  if (left) return made ? one(`${Them} leave ${by} alone, and he makes ${them} sorry`, `Nobody goes out to ${by}, and he doesn’t mind at all`) : one(`${Them} leave ${by} alone, and you can see why`, `All the time in the world, and ${by} misses`);
  if (a.attack === 'pick' && (p.id === a.star || p.id === a.roll)) {
    const mate = nameOf(men.get(p.id === a.star ? a.roll! : a.star)!);
    if (p.id === a.roll) return made ? one(three ? `${by} sets the screen, pops out and buries the three` : `${by} sets the screen, rolls, and ${mate} finds him`, `${mate} sees ${by} come off the screen, and it’s ${three ? 'three' : 'two'}`) : one(`${mate} finds ${by}, and he can’t finish it`, `${by} comes off the screen all alone and misses`);
    return made ? one(`${mate} flattens somebody, and ${by} walks through the door`, `${by} comes off ${mate}’s screen, and nobody is there`) : one(`${by} comes off ${mate}’s screen and misses`, `${mate} sets the screen, and ${by} wastes it`);
  }
  if (d.defense === 'threes' && three) return made ? one(`A hand in his face, and ${by} hits the three anyway`, `${by} gets no air at all, and it’s still three`) : one(`No air out there, and ${by} misses the three`, `A hand in his face, and ${by} misses the three`);
  if (d.defense === 'threes' && rim) return one(`Everybody is out on the shooters, and ${by} has the rim to himself`, `The lane is empty, and ${by} noticed`, `Nobody helps under the basket, and ${by} scores`, `${by} gets by his man, and there’s nobody behind him`, `${Them} guard the arc, so ${by} takes the front door`);
  if (d.defense === 'paint' && three) return made ? one(`Five men in the lane, and ${by} is all alone at the arc. Three`, `${Them} lock the lane, so ${by} just shoots the three`) : say(`${Them} lock the lane, and ${by} misses a wide open three`);
  if (d.defense === 'paint' && rim) return one(`The lane is full, and ${by} goes through all of ${them}`, `${by} finds a door in there and scores`, `Arms everywhere in the lane, and ${by} scores through them`);
  if (d.defense === 'zone23' && three) return made ? one(w.kind === 'corner' ? `Nobody is in the corner except ${by}. Three` : `The zone gets there late, and ${by} drills the three`, `Three men guard the rim, and ${by} stands alone. Three`) : one(`The zone forgets ${by}, and he misses the three`, `The zone lets ${by} shoot, and it works`);
  if (d.defense === 'zone23' && rim) return one(`Right through the middle of the zone, and ${by} scores`, `Three men under the rim, and ${by} still gets his two`, `The zone closes, and ${by} is already inside`);
  if (d.defense === 'zone32' && rim) return one(`Nobody is home behind the zone, and ${by} lets himself in`, `The ball gets behind the zone, and ${by} says thank you`);
  if (d.defense === 'zone32' && three) return made ? one(`Three men at the arc, and ${by} shoots over all of them`, `The zone is right there, and ${by} hits the three anyway`) : one(`Three men at the arc, and ${by} misses`, `The zone jumps out at ${by}, and he misses the three`);
  if (d.defense === 'zone131' && made && three) return one(`One pass too many for the zone, and ${by} hits the three`, `${by} waits in the corner until somebody finds him. Three`);
  if (d.defense === 'switch' && made) return one(`${Them} switch, and ${by} likes the new man a lot better`, `A new man on ${by}, and ${by} goes right at him`);
  if (d.defense === 'drop' && made && w.kind === 'mid') return one(`${mine ? 'Their' : 'Your'} big man stays home, and ${by} shoots right in front of him`, `${by} stops in front of ${their} big man and hits it`);
  if (star && star.id !== p.id && made) return one(`Everybody watches ${nameOf(star)}, and ${by} scores`, `${by} waves his arms, gets the ball and scores`);
  if ((d.defense === 'trap' || d.defense === 'scramble') && made) return one(`Two men on the ball, so ${by} is free, and he scores`, `The ball gets out, and ${by} is all alone`, `Two on one means four on three. ${by} scores`, `${Them} forgot somebody, and his name is ${by}`);
  if (a.attack === 'move' && made && /assist/.test(live.moments[w.i].play!.text)) return one(`The ball goes round and round until ${by} is free`, `One more pass, and ${by} can’t miss`, `Everybody touches it, and ${by} finishes it`, `The pass beats everybody, and ${by} scores`);
  if (a.attack === 'hunt' && a.hunt === RIM && rim) return one(`${We} go straight at the rim, and ${by} finishes`, `Nobody gets in his way, and ${by} scores`);
  if (a.attack === 'inside' && rim) return one(`Down low to ${by}, and that’s two`, `${We} feed ${by}, and he eats`);
  if (a.attack === 'threes' && three) return made ? one(`Green light, and ${by} hits the three`, `Bombs away. ${by}, three`) : one(`Green light, and ${by} misses the three`, `The three goes up, and ${by} misses`);
  return { ...say(made ? `${by} ${MAKES[w.kind] ?? 'scores'}` : three ? `${by} misses the three` : `${by} misses the jumper`), plain: true };
}
/** The engine's own line for the list, without the dashes: what he did, `by` whose pass or into whose hands, and `more`: that, and what it did to the score. */
export function tell(text: string): { text: string; by?: string; more?: string } {
  const m = /^(.*?)(?: — (.+ rebound)| \((.+ assist)\))(.*)$/.exec(text), by = m ? (m[2] ?? m[3]) : undefined, all = (m ? m[1] + m[4] : text).replace(/ — /g, ', '), x = /^(.+), (cuts it to \d+|ties it|go-ahead|fouled on purpose)$/.exec(all);
  return { text: x ? x[1] : all, by, more: [by, x?.[2]].filter(Boolean).join(', ') || undefined };
}
/** A play of the list as somebody tells it: `tell` with the words of `playWords.ts`. */
export function retell(live: NonNullable<State['live']>, i: number): ReturnType<typeof tell> {
  const p = live.moments[i].play!, k = actorOf(live, i), name = k < 0 ? null : live.labels[p.side][k];
  return tell(name ? `${name} ${saidOf(p.text.slice(name.length + 1), i)}` : p.text);
}
/** Whose play it is: his place in the roster. */
export function actorOf(live: NonNullable<State['live']>, i: number): number {
  const p = live.moments[i].play!, l = live.labels[p.side];
  return l.reduce((b, x, k) => (p.text.startsWith(`${x} `) && (b < 0 || x.length > l[b].length) ? k : b), -1);
}
/** Under the play on top of the list: who gave him the ball or got the miss, and how much he has by now. */
export function factOf(live: NonNullable<State['live']>, i: number): string {
  const m = live.moments[i], p = m.play!, k = actorOf(live, i), l = k < 0 ? null : m.lines[p.side][k], { by } = tell(p.text), got = m.score[p.side] > (live.moments[i - 1]?.score[p.side] ?? 0);
  const has = !l ? null : got ? `${l.pts} point${l.pts === 1 ? '' : 's'}` : / blocks /.test(p.text) && l.blk > 1 ? `${l.blk} blocks` : / steals /.test(p.text) && l.stl > 1 ? `${l.stl} steals` : /turnover/.test(p.text) && l.tov > 2 ? `${l.tov} balls lost` : null;
  return [has, by].filter(Boolean).join(', ');
}
/** A quarter is over: how it went, and what your plan has done so far. */
export function quarterLine(live: NonNullable<State['live']>, q: number, report: Report | null, names = ['you', 'them']): Line {
  const till = (n: number) => live.moments.filter((x) => x.quarter <= n).pop()?.score ?? [0, 0], was = q ? till(q - 1) : [0, 0], now = till(q), a = now[0] - was[0], b = now[1] - was[1];
  const facts = report ? report.aim.flatMap((r, i) => (r ? [{ ...r, what: r.what === 'Balls lost' ? 'Balls they lost' : /^(Twos|Threes|Second shots|On the break|Assists)$/.test(r.what) ? `${i ? 'Your' : 'Their'} ${r.what === 'On the break' ? 'points on the break' : r.what.toLowerCase()}` : r.what }] : [])) : [], fact = facts.find((r) => r.tone) ?? facts[0];
  return { text: `${quarterName(q)}: ${a === b ? `${a}:${b}` : a > b ? `${a}:${b} for ${names[0]}` : `${b}:${a} for ${names[1]}`}`, more: fact && `${fact.what}: ${fact.today}. Usually ${fact.usually}.`, tone: a - b >= 4 ? 'up' : b - a >= 4 ? 'dn' : undefined };
}
/** The one thing to know about them in a time-out: who hurts you, or that nobody does. */
export function hurtsLine(m: Match, t: Pick<State, 'lines' | 'live'>, u: Usual): Line & { who?: PlayerSpan } {
  const l = theirMen(m, t, u).map((x) => ({ ...x, over: x.usually ? x.line.pts - x.pts : 0 })), hot = [...l].sort((a, b) => b.over - a.over)[0], top = [...l].sort((a, b) => b.line.pts - a.line.pts)[0];
  const hurts = hot.over >= 3, who = hurts ? hot : top;
  return { text: hurts ? `${nameOf(who.p)} is killing you: ${who.line.pts} points` : who.line.pts ? `${who.line.pts < 8 ? 'Nobody has hurt you yet' : 'Nobody is killing you'}. ${nameOf(who.p)} leads them with ${who.line.pts}` : 'Nobody has scored on you yet', more: who.line.fga ? `${who.line.fgm}/${who.line.fga} from the floor.${who.usually && who.line.pts - who.over >= 2 ? ` Usually ${Math.round(who.line.pts - who.over)} by now.` : ''}` : undefined, tone: hurts ? 'dn' : undefined, ...(hurts ? { who: who.p } : {}) };
}

/* ------------------------------ what one sees from the bench ------------------------------ */
export interface Signal {
  i: number;
  text: string;
  tone?: 'up' | 'dn';
  /** A shooter somebody can't stay with: the first thing to hear about. */
  loose?: boolean;
}
const HOT = 5;
const WORD = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const nth = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;
export const THING: Partial<Record<DefenseFocus, string>> = { zone23: '2-3 zone', zone32: '3-2 zone', zone131: '1-3-1 zone', trap: 'double team', scramble: 'scramble', box: 'box and one', triangle: 'triangle and two', leave: 'trick', switch: 'switching' };
/** What there is to see in a part of the game, in the order it happens. */
export function signalsOf(m: Match, t: State, k: number, code: string): Signal[] {
  const p = t.parts[k], live = t.live!, l = live.moments, men = everybody(m), out: Signal[] = [], stop = Math.max(0, ...t.stops.map((s) => s.moment).filter((x) => x <= p.from));
  let told = 0;
  const streak = new Map<string, number>();
  for (let i = Math.max(0, p.from - 60); i < p.to; i++) {
    const was = i ? l[i - 1].lines : null;
    for (const side of [0, 1] as const)
      live.players[side].forEach((man, x) => {
        const a = was?.[side][x], b = l[i].lines[side][x], shot = b.fga - (a?.fga ?? 0), made = b.fgm - (a?.fgm ?? 0);
        if (!shot) return;
        const now = made === shot ? (streak.get(man.id) ?? 0) + made : 0;
        streak.set(man.id, now);
        if (now === HOT && i >= p.from) out.push({ i, text: `${nameOf(man)} can’t miss. ${capital(WORD[HOT])} in a row`, tone: side ? 'dn' : 'up' });
      });
    if (i < p.from) continue;
    const r = runAt(live, i, stop);
    if (r.points < 8) told = 0;
    else if (r.points >= told + 4 || !told) {
      told = r.points;
      out.push({ i, text: r.side ? `${r.points} straight points for ${code}. Somebody call a time-out` : `${r.points} straight points, and they look lost`, tone: r.side ? 'dn' : 'up' });
    }
  }
  // a shooter your man can't stay with, or the other way round: said at his third three, and at his sixth
  looseIn(p).forEach((x, side) => {
    const y = x ? live.players[side].findIndex((q) => q.id === x.p.id) : -1;
    for (let i = p.from; x && i < p.to; i++) {
      const now = l[i].lines[side as Side][y].tpm, was = i ? l[i - 1].lines[side as Side][y].tpm : 0;
      if (now > was && now % 3 === 0) out.push({ i, text: `${capital(WORD[now] ?? `${now}`)} threes for ${nameOf(x.p)}. ${nameOf(x.by)} just waves at him`, tone: side ? 'dn' : 'up', loose: true });
    }
  });
  const seen = seenOf(t, p.to), his = p.plans[1];
  if (seen.defense !== undefined && seen.defense >= p.from) out.push({ i: seen.defense, text: `${defenseSeen(his, men)}.` });
  // a defense that is no longer new: this is when a coach changes it
  for (const side of [0, 1] as const) {
    const d = p.plans[side].defense, now = surprises(d) ? freshOf(m, t.parts.slice(0, k), side, d) : 1, was = k ? freshOf(m, t.parts.slice(0, k - 1), side, d) : 1;
    if (now <= 0 && was > 0 && (!side || seen.defense !== undefined)) out.push({ i: Math.min(p.to - 1, p.from + 2), text: side ? `You’ve figured out their ${THING[d]}` : `They’ve figured out your ${THING[d]}`, tone: side ? 'up' : 'dn' });
  }
  if (seen.attack !== undefined && seen.attack >= p.from) out.push({ i: seen.attack, text: `${attackSeen(his, men)}.` });
  // how fast they play shows after a few trips
  if (his.tempo !== t.parts[k - 1]?.plans[1].tempo) out.push({ i: Math.min(p.to - 1, p.from + 7), text: `${tempoSeen(his)}.` });
  // fouls, yours and theirs: from the one that makes him careful on, each of them. Said so that nobody takes him for the man at the line above it
  for (const side of [0, 1] as const)
    live.players[side].forEach((man, x) => {
      for (let i = p.from; i < p.to; i++) {
        const now = l[i].lines[side][x].pf, was = i ? l[i - 1].lines[side][x].pf : 0;
        if (now > was && now >= TROUBLE[Math.min(3, l[i].quarter)]) out.push({ i, text: `Foul on ${nameOf(man)}, his ${nth(now)}${now === FOUL_OUT && l[p.to - 1].lines[side][x].min === l[i].lines[side][x].min ? '. He is out' : ''}`, tone: side ? 'up' : 'dn' });
      }
    });
  const weary = menOf(p.fives[0]).filter((man) => p.energy[0][man.id] < 48);
  if (weary.length) out.push({ i: p.from + 3, text: weary.length > 1 ? `${weary.slice(0, 2).map(nameOf).join(' and ')} can barely run` : `${nameOf(weary[0])} can barely run`, tone: 'dn' });
  return out.sort((a, b) => a.i - b.i);
}
/** So many fouls, by quarter, and the screen keeps saying it: in the second half already when the next one would make him careful. */
const TOLD = [2, 3, 3, 4];
export interface Fouls {
  p: PlayerSpan;
  n: number;
  /** He has to be careful now. */
  hot: boolean;
}
/** Who of these men has fouls to think about after this play, the most first (2026-12-30, the user: "muszę sam śledzić kto ile ma w trakcie, albo robić time out"). */
export function foulsNow(live: NonNullable<State['live']>, side: Side, on: number[], i: number): Fouls[] {
  const m = live.moments[i], q = Math.min(3, m.quarter);
  return on.map((k) => ({ p: live.players[side][k], n: m.lines[side][k].pf })).filter((x) => x.n >= TOLD[q]).map((x) => ({ ...x, hot: x.n >= TROUBLE[q] })).sort((a, b) => b.n - a.n);
}
/** Who came in and who sat down, in one line. */
export function changes(was: Lineup, now: Lineup): string | null {
  const a = menOf(was), b = menOf(now), on = b.filter((p) => !a.some((q) => q.id === p.id)), off = a.filter((p) => !b.some((q) => q.id === p.id));
  const all = (l: PlayerSpan[]) => l.map(nameOf).join(', ').replace(/, ([^,]*)$/, ' and $1');
  return on.length ? `${all(on)} in, ${all(off)} out` : null;
}
export const inTrouble = (t: State, five: PlayerSpan[]): PlayerSpan | undefined => five.find((p) => foulsOf(t, 0, p.id) === 5);
export const legsOf = (t: Pick<State, 'energy'>, side: Side, five: PlayerSpan[]) => Math.round(five.reduce((v, p) => v + t.energy[side][p.id], 0) / 5);
export const clockOf = (c: Clock) => {
  const s = Math.max(0, Math.ceil(c.quarter < 4 ? c.left - (3 - c.quarter) * 720 : c.left));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const quarterName = (q: number) => (q < 4 ? `Q${q + 1}` : q === 4 ? 'OT' : `${q - 3}OT`);
/** As the scoreboard has it. */
export const timeOf = (c: Clock) => `${quarterName(c.quarter)} ${clockOf(c)}`;
/** Which plans a side had: from which moment to which, and when that was. */
export interface Spell {
  plan: Plan;
  from: number;
  to: number;
  at: Clock;
}
export const planLog = (t: Pick<State, 'parts'>, side: Side): Spell[] => {
  const out: Spell[] = [];
  for (const p of t.parts) {
    const last = out[out.length - 1];
    if (last && samePlan(last.plan, p.plans[side])) last.to = p.to;
    else out.push({ plan: p.plans[side], from: p.from, to: p.to, at: p.began });
  }
  return out;
};
export const whenOf = (c: Clock) => (c.quarter === 0 && c.left === 2880 ? 'Tip-off' : timeOf(c));
