import type { PlayerSpan } from '../data/schema';
import type { Lineup } from './bestFive';
import { headToHeadMargin, playStretches, type GamePlans, type LiveGameResult, type Stretch } from './liveGame';
import { positionFitMultiplier, STARTER_SLOTS } from './positions';
import { primeOf } from './prime';
import { defenseRating, offenseRating, ratingGrade } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';
import { HE_ADJUSTS, list } from './run';
import { BURN, callPlan, callStands, COUNTER, DICE, half, hisBook, playPlan, PLAYS, playStands, type CallId, type PlayId, type Stands } from './runPlays';
import { edgesOf, has, legsAfter, planKey, starOf, tiredBy, TIMEOUT, type RunState } from './runState';
import { CLUTCH_TRAIT, hasTrait } from './traits';

/**
 * One game of The Run, a call at a time (the plays are in `runPlays.ts`, the possessions in `liveGame.ts`). Everything follows
 * from the run and what was called so far, so a reload finds the same game, and what was played never changes.
 */
export interface HisCall extends Stands {
  id: CallId;
  /** Not in his book tonight: he answers what you did in the first half. */
  adjusted?: boolean;
}
/** One of the calls he can still make, and how likely it is once you have looked at him. */
export interface Maybe {
  his: HisCall;
  odds: number;
}
export interface MyPlay extends Stands {
  id: PlayId;
  /** His call begs for it (1), kills it (-1) or neither. */
  fit: -1 | 0 | 1;
  /** Everything counted, in points of the quarter. */
  total: number;
  /** The quarter it was used in, or why it can't be called. */
  used?: number;
  no?: 'house' | 'first';
}
/** A play before you know: what the quarter gets out of it against each of his calls, in the order of `Night.maybe`. */
export interface Bet extends MyPlay {
  vs: { fit: -1 | 0 | 1; net: number }[];
}
export interface Called {
  quarter: number;
  his: HisCall;
  mine: MyPlay;
  /** What the two calls came to, in points of the quarter; doubled when you went all in. */
  net: number;
  all?: boolean;
  /** Points in the quarter, and what the dice said. */
  score: [number, number];
  dice?: boolean;
  /** Index of its first moment in the game. */
  from: number;
}
export interface Finisher {
  span: PlayerSpan;
  points: number;
  grades: [string, string];
  clutch: boolean;
  /** The chance that he sends two men at him, what that leaves of his worth, and whether he did. */
  odds: number;
  doubled: boolean;
  worth: number;
}
export interface Night {
  /** 0-3: that quarter waits for a call; 4: the last two minutes do; 5: over. */
  at: number;
  live: LiveGameResult | null;
  score: [number, number];
  called: Called[];
  book: CallId[];
  /** What he may call in the quarter that waits, what it looks like and how often such a look is right, and your plays against it all. */
  maybe: Maybe[];
  tell?: CallId;
  trust: number;
  plays: Bet[];
  /** You went all in already. */
  spent: boolean;
  /** Energy now, by player name. */
  legs: Record<string, number>;
  /** Six fouls. */
  out: string[];
  finishers: Finisher[];
}
const lineOf = (g: LiveGameResult, side: 0 | 1, id: string) => g.box[side][g.labels[side][g.players[side].findIndex((p) => p.id === id)]];

export const bookOf = (r: RunState): CallId[] => hisBook(r.next!.five, r.next!.stop, planKey(r), r.next!.rule === 'nothree' ? ['rain'] : []);
/** Points in one half that make a careful rival think of two men on your scorer. */
const HOT = 14;
const hotOf = (g: LiveGameResult, five: Lineup) => list(five).map((p) => ({ p, pts: lineOf(g, 0, p.id)?.pts ?? 0 })).reduce((a, b) => (b.pts > a.pts ? b : a));
/** How often his look gives him away: the first rivals lie less, the last ones more often than not. */
const trustOf = (r: RunState): number => (has(r, 'scout') ? 0.9 : r.next!.rule === 'read' ? 0 : r.next!.stop <= 3 ? 0.6 : r.next!.stop <= 6 ? 0.5 : 0.4);
/** What he calls for quarter `q`, with `g` the game so far, and everything he could have called. */
function hisCalls(r: RunState, q: number, book: CallId[], g: LiveGameResult | null, five: Lineup, called: Called[]): { his: HisCall; maybe: Maybe[]; tell?: CallId } {
  const rival = r.next!, rng = mulberry32(hashSeed(`${planKey(r)}:look:${q}`)), left = [...book];
  for (const c of called) if (!c.his.adjusted) left.splice(left.indexOf(c.his.id), 1);
  const hot = g && q === 2 && rival.stop >= HE_ADJUSTS && !left.includes('double') ? hotOf(g, five) : null, may = Boolean(hot && hot.pts >= HOT);
  const make = (id: CallId, adjusted?: boolean): HisCall => ({ id, ...callStands(id, rival.five, five, rival.stop, adjusted ? hot!.p : undefined), adjusted });
  const his = may && rng() < 0.5 ? make('double', true) : make(book[q]);
  const all = [...new Set(left)].sort().map((id) => ({ his: make(id), odds: left.filter((x) => x === id).length }));
  if (may) all.push({ his: make('double', true), odds: left.length });
  const trust = trustOf(r), others = all.filter((m) => m.his.id !== his.id);
  if (!others.length) return { his, maybe: [{ his, odds: 1 }] };
  const tell = !trust ? undefined : rng() < trust ? his.id : others[Math.floor(rng() * others.length)].his.id;
  const seen = all.map((m) => ({ ...m, odds: m.odds * (!tell ? 1 : m.his.id === tell ? trust : (1 - trust) / others.length) })), sum = seen.reduce((v, m) => v + m.odds, 0);
  return { his, tell, maybe: seen.map((m) => ({ ...m, odds: m.odds / sum })).sort((a, b) => b.odds - a.odds) };
}
/** What a play and a call come to together. A timeout takes his call off the board. */
const netOf = (mine: MyPlay, his: HisCall, all?: boolean): number => Math.round(mine.total - (mine.id === 'time' ? 0 : his.points)) * (all ? 2 : 1);
/** One of your plays against his call. */
function myPlay(r: RunState, id: PlayId, q: number, five: Lineup, his: HisCall, g: LiveGameResult | null, calls: { play: PlayId; five: Lineup }[]): MyPlay {
  const rival = r.next!, before = calls[q - 1]?.play, asIf = id === 'again' && before ? before : id;
  const points = new Map(list(five).map((p) => [p.id, g ? (lineOf(g, 0, p.id)?.pts ?? 0) : 0]));
  const s = playStands(id, five, rival.five, { points, started: list(calls[0]?.five ?? five), before }, his);
  const fit = PLAYS[asIf].strong.includes(his.id) ? 1 : PLAYS[asIf].weak.includes(his.id) ? -1 : 0;
  const base = s.points + (fit > 0 ? COUNTER + (has(r, 'analyst') ? 1 : 0) : fit < 0 ? -BURN : 0) + (r.drilled ?? []).filter((x) => x === id).length;
  const when = has(r, 'late') && base > 0 ? (q === 0 ? 0.5 : q === 3 ? 2 : 1) : 1;
  const uses = calls.slice(0, q).flatMap((c, i) => (c.play === id ? [i] : []));
  const no = id === 'threes' && rival.rule === 'nothree' ? 'house' : id === 'again' && (!before || before === 'again' || before === 'time') ? 'first' : id === 'hot' && !g ? 'first' : undefined;
  return { ...s, id, fit, points: half(s.points), total: half(base * when), used: uses.length >= (has(r, 'twice') ? 2 : 1) ? uses[uses.length - 1] : undefined, no };
}
const diceOf = (r: RunState, q: number): boolean => mulberry32(hashSeed(`${planKey(r)}:dice:${q}`))() < 0.5;
/** The whole game would end by this much, were every quarter like this one. */
function marginOf(r: RunState, five: Lineup, rest: number): number {
  const all = headToHeadMargin(five, r.next!.five) + edgesOf({ ...r, five }).reduce((v, e) => v + e.points, 0);
  return all * (36 / 48) + rest * 4;
}
function plansOf(r: RunState, five: Lineup, mine: Stretch['plans'][0], his: Stretch['plans'][1], doubled?: string): GamePlans {
  const house = { noThrees: r.next!.rule === 'nothree' };
  return [{ ...mine!, ...house, threeWorth: has(r, 'four') ? 4 : undefined, doubled: r.next!.rule === 'double' ? starOf(five).id : doubled }, { ...his!, ...house }];
}

/** In the last two minutes two men go to one of your two best scorers of the night: to the best one this often. It costs him so much. */
export const LAST_LOOK = 0.6;
const TWO_ON = 3;
const memo = new Map<string, Night>();
export function nightOf(r: RunState): Night {
  const key = JSON.stringify([planKey(r), r.staff, r.drilled, r.men.map((m) => [m.span.id, m.legs]), r.closer, (r.tonight ?? []).map((c) => [c.play, c.all, list(c.five).map((p) => p.id)])]);
  let n = memo.get(key);
  if (!n) {
    if (memo.size > 60) memo.clear();
    memo.set(key, (n = play(r)));
  }
  if (n.at > 3) return n;
  const { maybe, tell } = hisCalls(r, n.at, n.book, n.live, r.five, n.called), calls = r.tonight ?? [];
  const bet = (id: PlayId): Bet => {
    const each = maybe.map((m) => myPlay(r, id, n.at, r.five, m.his, n.live, calls));
    return { ...each[0], vs: each.map((p, i) => ({ fit: p.fit, net: netOf(p, maybe[i].his) })) };
  };
  return { ...n, maybe, tell, plays: r.book.map(bet) };
}
/** This five once `out` have six fouls: the best of the bench who can stand there. */
export function standing(r: RunState, five: Lineup, out: string[]): Lineup {
  const now: Lineup = { ...five };
  for (const s of STARTER_SLOTS) {
    if (!out.includes(now[s]!.playerName)) continue;
    const free = r.men.map((m) => m.span).filter((p) => !out.includes(p.playerName) && !list(now).some((q) => q.id === p.id));
    now[s] = free.sort((a, b) => positionFitMultiplier(b, s) * primeOf(b) - positionFitMultiplier(a, s) * primeOf(a))[0] ?? now[s];
  }
  return now;
}
function play(r: RunState): Night {
  const rival = r.next!, book = bookOf(r), calls = r.tonight ?? [], squad = r.men.map((m) => m.span), seed = planKey(r);
  const stretches: Stretch[] = [], called: Called[] = [];
  let live: LiveGameResult | null = null, legs = Object.fromEntries(r.men.map((m) => [m.span.playerName, m.legs]));
  for (const [q, c] of calls.entries()) {
    const { his } = hisCalls(r, q, book, live, c.five, called), mine = myPlay(r, c.play, q, c.five, his, live, calls), dice = c.play === 'dice' ? diceOf(r, q) : undefined;
    const timeout = c.play === 'time', on = list(c.five), before = q ? calls[q - 1].five : c.five, ran = r.men.map((m) => m.span.playerName);
    const tired = timeout ? 0 : on.reduce((v, p) => v + tiredBy(legs[p.playerName]), 0);
    const fresh = has(r, 'wave') ? on.filter((p) => !list(before).some((o) => o.id === p.id)).length : 0;
    const net = dice === undefined ? netOf(mine, his, c.all) : (dice ? DICE.win : -DICE.lose) * (c.all ? 2 : 1), swing = net - tired + fresh;
    stretches.push({ five: c.five, margin: marginOf(r, c.five, swing), plans: plansOf(r, c.five, playPlan(c.play, { ...mine, points: mine.total }, calls[q - 1]?.play), callPlan(his.id, his), his.id === 'double' && !timeout ? his.him?.id : undefined) });
    const was: [number, number] = live ? live.final : [0, 0], from = live?.moments.length ?? 0;
    live = playStretches(squad, rival.five, stretches, seed);
    called.push({ quarter: q, his, mine, net, all: c.all, dice, from, score: [live.final[0] - was[0], live.final[1] - was[1]] });
    legs = Object.fromEntries(ran.map((name) => [name, timeout ? Math.min(100, legs[name] + TIMEOUT) : legsAfter(r, legs[name], on.some((p) => p.playerName === name), c.all)]));
  }
  const out = live ? squad.filter((p) => (lineOf(live!, 0, p.id)?.pf ?? 0) >= 6).map((p) => p.playerName) : [];
  let finishers: Finisher[] = [], at = calls.length;
  if (at === 4) {
    if (!live!.stopped) at = 5;
    else {
      const last = live!, five = standing(r, calls[3].five, out), him = rival.five, pair = [...list(five)].sort((a, b) => lineOf(last, 0, b.id).pts - lineOf(last, 0, a.id).pts).slice(0, 2), two = pair[mulberry32(hashSeed(`${seed}:last`))() < LAST_LOOK ? 0 : 1];
      finishers = STARTER_SLOTS.map((s) => {
        const span = five[s]!, g = him[s]!, clutch = hasTrait(span, 'Clutch'), doubled = span === two, points = lineOf(last, 0, span.id).pts;
        const worth = half((offenseRating(span) - defenseRating(g)) / 24 + points / 16 + (clutch ? CLUTCH_TRAIT.make * 20 : 0) - tiredBy(legs[span.playerName]));
        return { span, points, grades: [ratingGrade(offenseRating(span)), ratingGrade(defenseRating(g))], clutch, doubled, odds: span === pair[0] ? LAST_LOOK : span === pair[1] ? 1 - LAST_LOOK : 0, worth };
      });
      const pick = finishers.find((f) => f.span.id === r.closer);
      if (pick) {
        at = 5;
        const s = STARTER_SLOTS.find((x) => five[x] === pick.span)!, worth = pick.worth - (pick.doubled ? TWO_ON : 0);
        const from = last.moments.length;
        // Two minutes of 36: what he is worth has to show in a few trips.
        stretches.push({ five, margin: marginOf(r, five, worth * 2), plans: plansOf(r, five, { kind: 'closer', you: pick.span.id, him: him[s]!.id, points: worth }, { kind: 'none', points: 0 }, pick.doubled ? pick.span.id : undefined) });
        live = playStretches(squad, him, stretches, seed);
        called.push({ ...called[3], quarter: 4, from });
      }
    }
  }
  return {
    at, live, called, book, legs, out, finishers, maybe: [], trust: trustOf(r), spent: calls.some((c) => c.all), score: live ? live.final : [0, 0],
    plays: [],
  };
}
/** Your best call of the night, for the list at the end. */
export function bestCall(n: Night): Called {
  return n.called.filter((c) => c.quarter < 4).reduce((a, b) => (b.score[0] - b.score[1] > a.score[0] - a.score[1] ? b : a));
}
