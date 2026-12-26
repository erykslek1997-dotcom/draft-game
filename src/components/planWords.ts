import type { PlayerSpan } from '../data/schema';
import { nicknameIfNeeded, surnameOf } from '../data/nicknames';
import type { Lineup } from '../engine/bestFive';
import { defenderProfile, guardQuality } from '../engine/liveDefense';
import { assistantGuard, focusFits, gameThree, paceOf, type AttackFocus, type BoxLineStats, type DefenseFocus } from '../engine/liveGame';
import { STARTER_SLOTS } from '../engine/positions';
import { offenseRating } from '../engine/ratingScale';
import { breakPoints, elapsed, foulsOf, linesOf, menOf, runAt, samePlan, seenOf, whereFrom, type Clock, type Match, type Plan, type Side, type State, type Usual } from '../engine/planGame';

/** What the match with a plan says: the choices by name, how a squad fits them, what comes out of them, and what one sees from the bench. */
/** As `lastName` of the night edition, without its styles: the tests read these words too. */
export const nameOf = (p: PlayerSpan) => nicknameIfNeeded(p.playerName, surnameOf(p.playerName));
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
export const ATTACK_NAME: Record<AttackFocus, string> = { inside: 'Inside', threes: 'Threes', star: 'The star', fast: 'Run' };
export const DEFENSE_PRICE: Record<DefenseFocus, string> = { paint: 'Their shooters get more room.', threes: 'The way to the rim is open.', star: 'The other four get better shots.', breaks: 'Fewer second shots for you.' };
export const ATTACK_PRICE: Record<AttackFocus, string> = { inside: 'Fewer threes, more balls lost.', threes: 'Fewer second shots.', star: 'The others hardly touch the ball.', fast: 'Tired legs, more balls lost.' };
export interface Fit {
  level: 'strong' | 'fair' | 'weak';
  who: string;
}
const level = (v: number): Fit['level'] => (v >= 0.6 ? 'strong' : v <= -0.6 ? 'weak' : 'fair');
/** How your five fits a defense, and who does the work. */
export function defenseFit(five: Lineup, foes: Lineup, d: DefenseFocus, stop: string): Fit {
  const own = menOf(five), f = focusFits(own);
  if (d === 'paint') return { level: level(f.paint), who: `${both(best(own, (p) => defenderProfile(p).rim))} at the rim` };
  if (d === 'threes') return { level: level(f.arc), who: `${both(best(own, (p) => defenderProfile(p).perimeter, 2))}` };
  if (d === 'breaks') return { level: level(f.back), who: f.back >= 0.6 ? 'Quick legs' : f.back <= -0.6 ? 'Slow legs' : 'Average legs' };
  const his = menOf(foes), at = his.findIndex((p) => p.id === stop), g = own.find((p) => p.id === assistantGuard(his, own, { defense: 'star', stop })[stop]);
  return at < 0 || !g ? { level: 'fair', who: 'He sits' } : { level: level((guardQuality(g, STARTER_SLOTS[at]) - 58) / 10), who: `${nameOf(g)} takes him` };
}
/** The same for an attack. */
export function attackFit(five: Lineup, a: AttackFocus, star: string): Fit {
  const own = menOf(five), f = focusFits(own);
  if (a === 'inside') return { level: level(f.inside), who: both(best(own, (p) => whereFrom(p).rim * offenseRating(p), 2)) };
  if (a === 'threes') return { level: level(f.threes), who: both(best(own, (p) => gameThree(p).pct * Math.min(1, gameThree(p).rate / 0.35), 2)) };
  if (a === 'fast') return { level: level(f.fast), who: both(best(own, paceOf, 2)) };
  const p = own.find((x) => x.id === star) ?? best(own, offenseRating)[0];
  return { level: level((offenseRating(p) - 88) / 8), who: nameOf(p) };
}
/** What they do, once you can see it. */
export function defenseSeen(p: Plan, men: Men): string {
  return { paint: 'They pack the paint', threes: 'They guard the three-point line', star: `They double ${nameOf(men.get(p.stop)!)}`, breaks: 'They get back before you can run' }[p.defense];
}
export function attackSeen(p: Plan, men: Men): string {
  return { inside: 'They go inside every time', threes: 'They let it fly from three', star: `Everything goes through ${nameOf(men.get(p.star)!)}`, fast: 'They run whenever they can' }[p.attack];
}
/** Your own choices as you would say them: "you stop the paint", "you play through Curry". */
export const stopsWhat = (p: Plan, men: Men) => ({ paint: 'the paint', threes: 'threes', star: nameOf(men.get(p.stop)!), breaks: 'fast breaks' })[p.defense];
export const playsHow = (p: Plan, men: Men) => ({ inside: 'inside', threes: 'for threes', star: `through ${nameOf(men.get(p.star)!)}`, fast: 'fast' })[p.attack];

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
const threes = (x: BoxLineStats): Shot => ({ fgm: x.tpm, fga: x.tpa }), all = (x: BoxLineStats): Shot => ({ fgm: x.fgm, fga: x.fga });
/** Points for a side over the usual of as many minutes, seen from your bench. */
const toned = (side: Side, over: number, enough: number, minutes: number): Row['tone'] => (minutes < 6 || Math.abs(over) < enough * Math.sqrt(minutes / 24) ? undefined : over > 0 === !side ? 'up' : 'dn');
export interface Report {
  /** What your defense and your attack do, two lines each: what you wanted, and what it costs. */
  defense: Row[];
  attack: Row[];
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
  const inner = best(base[1], (p) => whereFrom(p).rim * u.lines[1][p.id].fga)[0].id, some = (...l: (Row | null)[]) => l.filter((x): x is Row => !!x);
  return {
    defense: { paint: () => some(man(1, inner), team(1, 'Their threes', threes, 3, 4)), threes: () => some(team(1, 'Their threes', threes, 3, 4), man(1, inner)), star: () => some(man(1, plan.stop), team(1, 'The other four', all, 2.2, 4, plan.stop)), breaks: () => some(breaks(1), points(1)) }[plan.defense](),
    attack: { inside: () => some(team(0, 'Your twos', (x) => ({ fgm: x.fgm - x.tpm, fga: x.fga - x.tpa }), 2, 4), lost(0)), threes: () => some(team(0, 'Your threes', threes, 3, 4), points(0)), star: () => some(man(0, plan.star), team(0, 'The other four', all, 2.2, 4, plan.star)), fast: () => some(breaks(0), lost(0)) }[plan.attack](),
  };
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

/* ------------------------------ what one sees from the bench ------------------------------ */
export interface Signal {
  i: number;
  text: string;
  tone?: 'up' | 'dn';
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
export const whenOf = (c: Clock) => (c.quarter === 0 && c.left === 2880 ? 'Tip-off' : `${quarterName(c.quarter)} ${clockOf(c)}`);
