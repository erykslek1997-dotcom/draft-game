import type { Happened } from '../broadcast/highlights';
import type { PlayerSpan } from '../data/schema';
import { nicknameFor, surnameOf } from '../data/nicknames';
import type { Lineup } from '../engine/bestFive';
import { defenderProfile, guardQuality } from '../engine/liveDefense';
import { assistantGuard, focusFits, gameThree, onWhom, paceOf, type AttackFocus, type BoxLineStats, type DefenseFocus } from '../engine/liveGame';
import { STARTER_SLOTS } from '../engine/positions';
import { offenseRating } from '../engine/ratingScale';
import { breakPoints, elapsed, foulsOf, linesOf, menOf, runAt, samePlan, secondsOf, seenOf, shotsOver, weakOf, whereFrom, type Clock, type Match, type Plan, type Side, type State, type Usual } from '../engine/planGame';

/** What the match with a plan says: the choices by name, how a squad fits them, what comes out of them, and what one sees from the bench. */
/** As `lastName` of the night edition, without its styles: the tests read these words too. */
/** As the plays call him: Kareem, SGA, Shaq. */
export const nameOf = (p: PlayerSpan) => nicknameFor(p.playerName) ?? surnameOf(p.playerName);
export type Men = Map<string, PlayerSpan>;
export const everybody = (m: Match): Men => new Map(m.teams.flatMap((c) => c.men.map((p) => [p.id, p])));
const best = (l: PlayerSpan[], f: (p: PlayerSpan) => number, n = 1) => [...l].sort((a, b) => f(b) - f(a)).slice(0, n);
const both = (l: PlayerSpan[]) => l.map(nameOf).join(', ');

/* ------------------------------ the scouting report ------------------------------ */
/** Where he scores from, in two or three words. The conclusion is yours. */
export function wherePhrase(p: PlayerSpan): string {
  const { rim, mid, three } = whereFrom(p);
  if (rim >= 0.7) return 'Only at the rim';
  if (rim >= 0.5) return 'Mostly at the rim';
  // how well he shoots them is a fact too: some of them you can leave alone
  if (three >= 0.45) return `${three >= 0.65 ? 'Threes' : 'Mostly threes'}, makes ${Math.round(gameThree(p).pct * 100)}%`;
  if (three < 0.2) return mid >= 0.55 ? 'Mid-range first' : 'Rim and mid-range';
  if (rim < 0.18) return 'Jump shots, near and far';
  if (mid < 0.2) return 'Rim or three';
  return 'From anywhere';
}
/** What an average team does here in a game (`scripts/simPlan.ts`, 120 teams). */
export const MOST = { rim: 33, threes: 32, breaks: 21 };
/** The three numbers of a team, a game: shots at the rim, threes, points on the break. */
export function teamNumbers(u: Usual, side: Side, five: PlayerSpan[]): typeof MOST {
  const l = five.map((p) => [u.lines[side][p.id], whereFrom(p)] as const);
  return { rim: l.reduce((v, [x, w]) => v + ((x.fga - x.tpa) * w.rim) / Math.max(0.01, 1 - w.three), 0), threes: l.reduce((v, [x]) => v + x.tpa, 0), breaks: u.breaks[side] };
}

/* ------------------------------ the two choices ------------------------------ */
export const DEFENSE_NAME: Record<DefenseFocus, string> = { paint: 'The paint', threes: 'Threes', star: 'One star', breaks: 'Fast breaks' };
export const ATTACK_NAME: Record<AttackFocus, string> = { inside: 'Inside', threes: 'Threes', star: 'The star', hunt: 'One defender', glass: 'Second shots', fast: 'Run' };
export const DEFENSE_PRICE: Record<DefenseFocus, string> = { paint: 'Their shooters get more room.', threes: 'The way to the rim is open.', star: 'The other four get better shots.', breaks: 'Fewer second shots for you.' };
export const ATTACK_PRICE: Record<AttackFocus, string> = { inside: 'Fewer threes, more balls lost.', threes: 'Fewer second shots.', star: 'The others hardly touch the ball.', hunt: 'The others stand and watch.', glass: 'Nobody is back, so they run.', fast: 'Tired legs, more balls lost.' };
export interface Fit {
  level: 'strong' | 'fair' | 'weak';
  who: string;
}
export const levelOf = (v: number): Fit['level'] => (v >= 0.6 ? 'strong' : v <= -0.6 ? 'weak' : 'fair');
/** How your five fits a defense, and who does the work. */
export function defenseFit(five: Lineup, foes: Lineup, d: DefenseFocus, stop: string): Fit {
  const own = menOf(five), f = focusFits(own);
  if (d === 'paint') return { level: levelOf(f.paint), who: `${both(best(own, (p) => defenderProfile(p).rim))} at the rim` };
  if (d === 'threes') return { level: levelOf(f.arc), who: `${both(best(own, (p) => defenderProfile(p).perimeter, 2))}` };
  if (d === 'breaks') return { level: levelOf(f.back), who: f.back >= 0.6 ? 'Quick legs' : f.back <= -0.6 ? 'Slow legs' : 'Average legs' };
  const his = menOf(foes), at = his.findIndex((p) => p.id === stop), g = own.find((p) => p.id === assistantGuard(his, own, { defense: 'star', stop })[stop]);
  return at < 0 || !g ? { level: 'fair', who: 'He sits right now' } : { level: levelOf((guardQuality(g, STARTER_SLOTS[at]) - 58) / 10), who: `${nameOf(g)} takes him` };
}
/** The same for an attack. */
export function attackFit(five: Lineup, foes: Lineup, a: AttackFocus, star: string, hunt: string): Fit {
  const own = menOf(five), f = focusFits(own);
  if (a === 'inside') return { level: levelOf(f.inside), who: both(best(own, (p) => whereFrom(p).rim * offenseRating(p), 2)) };
  if (a === 'threes') return { level: levelOf(f.threes), who: both(best(own, (p) => gameThree(p).pct * Math.min(1, gameThree(p).rate / 0.35), 2)) };
  if (a === 'fast') return { level: levelOf(f.fast), who: both(best(own, paceOf, 2)) };
  if (a === 'glass') return { level: levelOf(f.glass), who: both(best(own, (p) => defenderProfile(p).oreb36, 2)) };
  if (a === 'hunt') {
    // the game goes at the weakest one there while the one you named sits, and so does this line
    const his = menOf(foes), prey = his.find((p) => p.id === hunt) ?? weakOf(foes), on = onWhom(own, his, {}), i = Math.max(0, on.findIndex((x) => x.by.id === prey.id));
    return { level: levelOf((-on[i].tough - 0.5) * 0.7), who: `${nameOf(prey)} guards ${nameOf(own[i])}` };
  }
  const p = own.find((x) => x.id === star) ?? best(own, offenseRating)[0];
  return { level: levelOf((offenseRating(p) - 88) / 8), who: nameOf(p) };
}
/** A shooter and the weak defender who has to chase him: he gets more threes, and better ones. */
export interface Loose {
  p: PlayerSpan;
  by: PlayerSpan;
}
/** The one who matters most among them, if there is one, under the plan of the defense. */
export function looseShooter(off: Lineup, def: Lineup, d: Pick<Partial<Plan>, 'defense' | 'stop'>): Loose | null {
  const men = menOf(off), on = onWhom(men, menOf(def), d), worth = (i: number) => (on[i].tough <= -1.2 && gameThree(men[i]).pct >= 0.35 && gameThree(men[i]).rate >= 0.3 ? -on[i].tough * gameThree(men[i]).rate * gameThree(men[i]).pct : 0);
  const i = men.reduce((b, _, k) => (worth(k) > worth(b) ? k : b), 0);
  return worth(i) ? { p: men[i], by: on[i].by } : null;
}
/** For both sides, by who has the ball, while a plan is on. */
export const looseIn = (p: Pick<State['parts'][number], 'fives' | 'plans'>): [Loose | null, Loose | null] => [looseShooter(p.fives[0], p.fives[1], p.plans[1]), looseShooter(p.fives[1], p.fives[0], p.plans[0])];
export const looseFact = (l: Loose) => `${nameOf(l.by)} has to guard ${nameOf(l.p)}: open threes.`;
/** What they do, once you can see it. */
export function defenseSeen(p: Plan, men: Men): string {
  return { paint: 'They pack the paint', threes: 'They guard the three-point line', star: `They double ${nameOf(men.get(p.stop)!)}`, breaks: 'They get back before you can run' }[p.defense];
}
export function attackSeen(p: Plan, men: Men): string {
  return { inside: 'They go inside every time', threes: 'They let it fly from three', star: `Everything goes through ${nameOf(men.get(p.star)!)}`, fast: 'They run whenever they can', hunt: `They go at ${nameOf(men.get(p.hunt)!)}`, glass: 'They go after every miss' }[p.attack];
}
/** Your own choices as you would say them: "you stop the paint", "you play through Curry". */
export const stopsWhat = (p: Plan, men: Men) => ({ paint: 'the paint', threes: 'threes', star: nameOf(men.get(p.stop)!), breaks: 'fast breaks' })[p.defense];
export const playsHow = (p: Plan, men: Men) => ({ inside: 'inside', threes: 'for threes', star: `through ${nameOf(men.get(p.star)!)}`, fast: 'fast', hunt: `at ${nameOf(men.get(p.hunt)!)}`, glass: 'for second shots' })[p.attack];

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
/** From one moment to another: what came of it, against what is usual here in as many minutes. */
export function reportOf(m: Match, t: Pick<State, 'live'>, plan: Plan, u: Usual, from: number, upTo: number): Report {
  const live = t.live!, had = from ? linesOf(live, from) : null, till = linesOf(live, upTo), last = live.moments[upTo - 1], first = from ? live.moments[from - 1] : null;
  const lines = till.map((l, s) => Object.fromEntries(Object.entries(l).map(([id, x]) => [id, had ? (Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v - (had[s][id] as unknown as Record<string, number>)[k]])) as unknown as BoxLineStats) : x]))) as State['lines'];
  const minutes = Math.max(0.1, (elapsed({ quarter: last.quarter, left: last.left }) - (first ? elapsed({ quarter: first.quarter, left: first.left }) : 0)) / 60), men = everybody(m), base = m.teams.map((c) => menOf(c.five)) as [PlayerSpan[], PlayerSpan[]];
  const usual = (side: Side, id: string): BoxLineStats | undefined => {
    const l = u.lines[side][id], own = lines[side][id];
    return l && own && (Object.fromEntries(Object.entries(l).map(([k, v]) => [k, (v * own.min) / Math.max(1, l.min)])) as unknown as BoxLineStats);
  };
  const shotRow = (side: Side, what: string, now: Shot, was: Shot, value: number, enough: number): Row => ({ what, today: shots(now), usually: shots(was), tone: toned(side, (now.fgm - was.fgm) * value - (now.fga - was.fga) * 1.02, enough, minutes) });
  const man = (side: Side, id: string): Row | null => {
    const now = lines[side][id], was = usual(side, id);
    if (!now || !was) return null;
    const row = shotRow(side, nameOf(men.get(id)!), now, was, 2.2, 2.5);
    // for the man you wanted to stop, a shot he does not take is a point for you
    return { ...row, today: `${shots(now)}${now.tov > 1 ? `, ${now.tov} lost` : ''}`, usually: `${shots(was)}${was.tov >= 1.5 ? `, ${Math.round(was.tov)} lost` : ''}`, tone: toned(side, now.pts - was.pts - (now.tov - was.tov) - (side ? 0 : 0.6 * (now.fga - was.fga)), 2.5, minutes) };
  };
  const share = minutes / 48, team = (side: Side, what: string, f: (x: BoxLineStats) => Shot, value: number, enough: number, skip?: string): Row => {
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
    const k = own.min / Math.max(1, all.min);
    return shotRow(side ? 0 : 1, `Shots over ${nameOf(men.get(id)!)}`, now, { fgm: was.fgm * k, fga: was.fga * k }, 2.2, 3);
  };
  const fouls = (side: Side, id: string): Row | null => (lines[side][id] ? { what: `Fouls on ${nameOf(men.get(id)!)}`, today: String(Math.round(lines[side][id].pf)), usually: String(Math.round(usual(side, id)?.pf ?? 0)), tone: undefined } : null);
  const inner = best(base[1], (p) => whereFrom(p).rim * u.lines[1][p.id].fga)[0].id, some = (...l: (Row | null)[]) => l.filter((x): x is Row => !!x);
  return {
    defense: { paint: () => some(man(1, inner), team(1, 'Their threes', threes, 3, 4)), threes: () => some(team(1, 'Their threes', threes, 3, 4), man(1, inner)), star: () => some(man(1, plan.stop), team(1, 'The other four', all, 2.2, 4, plan.stop)), breaks: () => some(breaks(1), points(1)) }[plan.defense](),
    attack: { inside: () => some(team(0, 'Your twos', twos, 2, 4), lost(0)), threes: () => some(team(0, 'Your threes', threes, 3, 4), points(0)), star: () => some(man(0, plan.star), team(0, 'The other four', all, 2.2, 4, plan.star)), fast: () => some(breaks(0), lost(0)),
      hunt: () => some(over(1, plan.hunt), fouls(1, plan.hunt)), glass: () => some(count(0, 'Your second shots', secondsOf(live, 0, from, upTo), u.seconds[0], 2), breaks(1)) }[plan.attack](),
    aim: [
      { paint: () => team(1, 'Twos', twos, 2, 4), threes: () => team(1, 'Threes', threes, 3, 4), star: () => man(1, plan.stop), breaks: () => ({ ...breaks(1), what: 'On the break' }) }[plan.defense](),
      { inside: () => team(0, 'Twos', twos, 2, 4), threes: () => team(0, 'Threes', threes, 3, 4), star: () => man(0, plan.star), fast: () => ({ ...breaks(0), what: 'On the break' }), hunt: () => over(1, plan.hunt), glass: () => count(0, 'Second shots', secondsOf(live, 0, from, upTo), u.seconds[0], 2) }[plan.attack](),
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
}
export function theirMen(m: Match, t: Pick<State, 'lines'>, u: Usual): ManRow[] {
  return theirFive(m, t).map((p) => {
    const line = t.lines[1][p.id], was = u.lines[1][p.id], share = was ? line.min / Math.max(1, was.min) : 0;
    return { p, line, usually: was ? { fgm: was.fgm * share, fga: was.fga * share } : null };
  });
}

/** One sentence on top of the list, and what it means for you. */
export interface Line {
  text: string;
  more?: string;
  tone?: 'up' | 'dn';
}
const MAKES: Partial<Record<Happened['kind'], string>> = { three: 'hits the three', corner: 'hits the three from the corner', mid: 'hits the jumper', hook: 'hooks it in', floater: 'floats it in', layup: 'scores at the rim', dunk: 'throws it down', lob: 'finishes the lob', putback: 'cleans up the miss' };
/** What happened in a play, said with the plan behind it. `plain`: no plan had anything to do with it. */
export function playLine(live: NonNullable<State['live']>, w: Happened, plans: [Plan, Plan], men: Men, loose: [Loose | null, Loose | null]): Line & { plain?: boolean } {
  const a = plans[w.side], d = plans[w.side ? 0 : 1], mine = w.side === 0, p = live.players[w.side][w.by], by = nameOf(p), other = w.stop === null ? null : nameOf(live.players[w.side ? 0 : 1][w.stop]);
  const made = w.pts > 0 && w.kind !== 'ft', three = w.kind === 'three' || w.kind === 'corner' || w.kind === 'miss3', rim = /dunk|layup|lob|putback|hook/.test(w.kind), doubled = d.defense === 'star' && d.stop === p.id, star = d.defense === 'star' ? men.get(d.stop) : undefined;
  const say = (text: string): Line => ({ text, tone: w.kind === 'ft' ? (w.made ? (mine ? 'up' : 'dn') : undefined) : made === mine ? 'up' : 'dn' }), We = mine ? 'You' : 'They', Them = mine ? 'They' : 'You';
  // the same thing is not said the same way every time
  const one = (...l: string[]) => say(l[w.i % l.length]);
  if (w.kind === 'ft') return { ...say(`${by} makes ${w.made} of 2 at the line`), plain: true };
  if (doubled) return made ? one(`Two men on ${by}, and it still goes in`, `${by} scores over two men`) : w.kind === 'steal' ? one(`Two men on ${by}: ${other} steals the ball`, `${by} is trapped, and ${other} takes the ball`) : w.kind === 'block' ? say(`Two men on ${by}: ${other} blocks it`) : one(`Two men on ${by}: the shot misses`, `${by} shoots over two men and misses`);
  if (w.kind === 'steal') return a.attack === 'fast' ? say(`${We} run too fast: ${other} steals it from ${by}`) : a.attack === 'star' && a.star === p.id ? say(`Everything through ${by}: ${other} steals the ball`) : { ...say(`${other} steals it from ${by}`), plain: true };
  if (w.kind === 'block') return d.defense === 'paint' ? one(`The paint is closed: ${other} blocks ${by}`, `${other} waits at the rim and blocks ${by}`) : { ...say(`${other} blocks ${by}`), plain: true };
  // the last shot of the trip, and the man it went over
  const m = live.moments[w.i], tested = m?.over?.length ? live.players[w.side ? 0 : 1][m.over[m.over.length - 1][0]] : undefined, prey = a.attack === 'hunt' && tested?.id === a.hunt ? nameOf(tested) : null;
  if (prey && !w.brk) return made ? one(`${We} go at ${prey}, and ${by} scores over him`, `${by} takes ${prey} on and scores`, `${prey} again, and ${by} scores`) : one(`${We} go at ${prey}, but ${by} misses`, `${by} takes ${prey} on: no good`);
  if (made && !w.brk && a.attack === 'glass' && (m?.second ?? 0) > 0) return w.kind === 'putback' ? one(`${by} gets the miss back and scores`, `${We} go for every miss: ${by} puts it in`) : one(`Second shot, and ${by} makes it`, `${We} get the miss back, and ${by} scores`);
  if (w.brk && d.attack === 'glass' && a.attack !== 'fast') return one(`${Them} all went for the rebound, and ${by} runs: two points`, `Nobody is back, and ${by} scores`);
  // a weak man on a shooter: that is why he is open
  const late = three && loose[w.side]?.p.id === p.id ? nameOf(loose[w.side]!.by) : null;
  if (late) return made ? one(`${by} loses ${late} and makes the three`, `${late} is late, and ${by} makes the three`) : one(`${by} loses ${late}, but the three misses`, `${late} is late, but ${by} misses the three`);
  // your own attack first: you called it
  if (a.attack === 'fast' && w.brk) return one(`${We} run, and ${by} scores before ${mine ? 'they' : 'you'} are back`, `${We} are off again: ${by} on the break`, `Nobody is back in time, and ${by} scores`);
  if (a.attack === 'star' && a.star === p.id) return made ? one(`Everything through ${by}, and it works`, `The ball goes to ${by}, and ${by} scores`, `${by} again, and it is good`) : one(`Everything through ${by}, but this one misses`, `The ball goes to ${by}: no good`);
  if (d.defense === 'threes' && three) return made ? one(`${Them} guard the line, ${by} hits the three anyway`, `A hand in the face, and ${by} makes the three`) : one(`${Them} guard the line: ${by} misses the three`, `A hand in the face: ${by} misses the three`);
  if (d.defense === 'threes' && rim) return one(`${Them} guard the line, so the rim is open: ${by} scores`, `Everybody is out on the shooters, and ${by} scores inside`);
  if (d.defense === 'paint' && three) return made ? one(`${Them} close the paint, so ${by} is open from three`, `Five men in the paint, and ${by} makes the three`) : say(`${Them} close the paint. ${by} is open from three, and misses`);
  if (d.defense === 'paint' && rim) return one(`${Them} close the paint, and ${by} scores anyway`, `The paint is full, and ${by} still scores`);
  if (star && star.id !== p.id && made) return one(`Two men on ${nameOf(star)}, so ${by} is open and scores`, `${by} is left alone and scores`);
  if (a.attack === 'inside' && rim) return one(`${We} go inside, and ${by} scores`, `The ball goes inside to ${by}: two points`);
  if (a.attack === 'threes' && three) return made ? one(`${We} look for the three, and ${by} makes it`, `Another three: ${by} makes it`) : say(`${We} look for the three: ${by} misses`);
  return { ...say(made ? `${by} ${MAKES[w.kind] ?? 'scores'}` : three ? `${by} misses the three` : `${by} misses the jumper`), plain: true };
}
/** The engine's own line for the list, without the dashes: what he did, `by` whose pass or into whose hands, and `more`: that, and what it did to the score. */
export function tell(text: string): { text: string; by?: string; more?: string } {
  const m = /^(.*?)(?: — (.+ rebound)| \((.+ assist)\))(.*)$/.exec(text), by = m ? (m[2] ?? m[3]) : undefined, all = (m ? m[1] + m[4] : text).replace(/ — /g, ', '), x = /^(.+), (cuts it to \d+|ties it|go-ahead|fouled on purpose)$/.exec(all);
  return { text: x ? x[1] : all, by, more: [by, x?.[2]].filter(Boolean).join(', ') || undefined };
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
export function quarterLine(live: NonNullable<State['live']>, q: number, report: Report | null): Line {
  const till = (n: number) => live.moments.filter((x) => x.quarter <= n).pop()?.score ?? [0, 0], was = q ? till(q - 1) : [0, 0], now = till(q), a = now[0] - was[0], b = now[1] - was[1];
  const facts = report ? report.aim.flatMap((r, i) => (r ? [{ ...r, what: /^(Twos|Threes|Second shots|On the break)$/.test(r.what) ? `${i ? 'Your' : 'Their'} ${r.what === 'On the break' ? 'points on the break' : r.what.toLowerCase()}` : r.what }] : [])) : [], fact = facts.find((r) => r.tone) ?? facts[0];
  return { text: `${quarterName(q)}: ${a === b ? `${a}:${b}` : a > b ? `${a}:${b} for you` : `${b}:${a} for them`}`, more: fact && `${fact.what}: ${fact.today}. Usually ${fact.usually}.`, tone: a - b >= 4 ? 'up' : b - a >= 4 ? 'dn' : undefined };
}
/** The one thing to know about them in a time-out: who hurts you, or that nobody does. */
export function hurtsLine(m: Match, t: Pick<State, 'lines'>, u: Usual): Line {
  const l = theirMen(m, t, u).map((x) => ({ ...x, over: x.usually ? x.line.pts - (u.lines[1][x.p.id].pts * x.line.min) / Math.max(1, u.lines[1][x.p.id].min) : 0 })), hot = [...l].sort((a, b) => b.over - a.over)[0], top = [...l].sort((a, b) => b.line.pts - a.line.pts)[0];
  const hurts = hot.over >= 3, who = hurts ? hot : top;
  return { text: hurts ? `${nameOf(who.p)} hurts you: ${who.line.pts} points` : `Nobody hurts you. ${nameOf(who.p)} leads them with ${who.line.pts}`, more: `${who.line.fgm}/${who.line.fga} from the floor.${who.usually ? ` Usually ${Math.round(who.line.pts - who.over)} points by now.` : ''}`, tone: hurts ? 'dn' : undefined };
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
const an = (n: number) => (n === 8 || n === 11 || n === 18 || (n >= 80 && n < 90) ? 'an' : 'a');
/** What there is to see in a part of the game, in the order it happens. */
export function signalsOf(m: Match, t: State, k: number, code: string): Signal[] {
  const p = t.parts[k], live = t.live!, l = live.moments, men = everybody(m), out: Signal[] = [], stop = Math.max(0, ...t.stops.map((s) => s.moment).filter((x) => x <= p.from));
  let told = 0;
  const streak = new Map<string, number>(), before = p.from ? l[p.from - 1].lines : null;
  for (let i = Math.max(0, p.from - 60); i < p.to; i++) {
    const was = i ? l[i - 1].lines : null;
    for (const side of [0, 1] as const)
      live.players[side].forEach((man, x) => {
        const a = was?.[side][x], b = l[i].lines[side][x], shot = b.fga - (a?.fga ?? 0), made = b.fgm - (a?.fgm ?? 0);
        if (!shot) return;
        const now = made === shot ? (streak.get(man.id) ?? 0) + made : 0;
        streak.set(man.id, now);
        if (now === HOT && i >= p.from) out.push({ i, text: `${nameOf(man)}: ${HOT} shots, ${HOT} makes`, tone: side ? 'dn' : 'up' });
      });
    if (i < p.from) continue;
    const r = runAt(live, i, stop);
    if (r.points < 8) told = 0;
    else if (r.points >= told + 4 || !told) {
      told = r.points;
      out.push({ i, text: r.side ? `${code} on ${an(r.points)} ${r.points}:0 run` : `You are on ${an(r.points)} ${r.points}:0 run`, tone: r.side ? 'dn' : 'up' });
    }
  }
  // a shooter your man can't stay with, or the other way round: said at his third three, and at his sixth
  looseIn(p).forEach((x, side) => {
    const y = x ? live.players[side].findIndex((q) => q.id === x.p.id) : -1;
    for (let i = p.from; x && i < p.to; i++) {
      const now = l[i].lines[side as Side][y].tpm, was = i ? l[i - 1].lines[side as Side][y].tpm : 0;
      if (now > was && now % 3 === 0) out.push({ i, text: `${nameOf(x.p)}: ${now} threes. ${nameOf(x.by)} can't stay with him`, tone: side ? 'dn' : 'up', loose: true });
    }
  });
  const seen = seenOf(t, p.to), his = p.plans[1];
  if (seen.defense !== undefined && seen.defense >= p.from) out.push({ i: seen.defense, text: `${defenseSeen(his, men)}.` });
  if (seen.attack !== undefined && seen.attack >= p.from) out.push({ i: seen.attack, text: `${attackSeen(his, men)}.` });
  // your own men: fouls and legs
  menOf(p.fives[0]).forEach((man) => {
    const x = live.players[0].findIndex((q) => q.id === man.id), had = before?.[0][x].pf ?? 0;
    for (let i = p.from; i < p.to; i++) {
      const now = l[i].lines[0][x].pf, prev = i > p.from ? l[i - 1].lines[0][x].pf : had, bar = l[i].quarter < 3 ? 4 : 5;
      if (now > prev && now === bar) out.push({ i, text: `${nameOf(man)}: ${now} fouls`, tone: 'dn' });
    }
  });
  const weary = menOf(p.fives[0]).filter((man) => p.energy[0][man.id] < 48);
  if (weary.length) out.push({ i: p.from + 3, text: weary.length > 1 ? `Tired legs: ${both(weary.slice(0, 2))}` : `${nameOf(weary[0])} is tired`, tone: 'dn' });
  return out.sort((a, b) => a.i - b.i);
}
/** Who came in and who sat down, in one line. */
export function changes(was: Lineup, now: Lineup): string | null {
  const a = menOf(was), b = menOf(now), on = b.filter((p) => !a.some((q) => q.id === p.id)), off = a.filter((p) => !b.some((q) => q.id === p.id));
  return on.length ? `${both(on)} in for ${both(off)}` : null;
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
