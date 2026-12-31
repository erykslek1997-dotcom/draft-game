import { happened, rate } from '../broadcast/highlights';
import type { PlayerSpan } from '../data/schema';
import type { LiveGameResult } from '../engine/liveGame';
import { DRAW, elapsed, menOf, outsLeft, runAt, starOf, TROUBLE, type Match, type State, type Stop, type Usual } from '../engine/planGame';
import { primeOf } from '../engine/prime';
import { spentOf } from './planAhead';
import { nameOf } from './planNames';
import { planLog, signalsOf } from './planWords';

/**
 * A game in its key moments (2026-12-31, the user: "jak sprawić żeby symulowanie spotkań miało lepszy UX", and yes to this): the clock runs
 * fast, the plays worth seeing are played at a pace one can follow, and the game stops by itself where a coach would. Then it asks one thing.
 * Nothing here changes the game: a stop is an ordinary time-out, yours, theirs or the automatic one.
 */
export type Why =
  | { kind: 'last' }
  | { kind: 'close'; lead: number }
  | { kind: 'fouls'; p: PlayerSpan; n: number }
  | { kind: 'run'; points: number; p?: PlayerSpan }
  | { kind: 'hot'; p: PlayerSpan; points: number; usually: number; held: boolean }
  | { kind: 'cold'; p: PlayerSpan; points: number; usually: number; shots: string }
  | { kind: 'rest' };
/** What was asked before in this game: after how many plays, and about what. */
export interface Asked {
  at: number;
  key: string;
}
export const keyOf = (w: Why): string => (w.kind === 'fouls' || w.kind === 'hot' || w.kind === 'cold' ? `${w.kind}:${w.p.id}` : w.kind);

/** Minutes since the last question, points, fouls: from here on somebody asks. `most`: so many before the end of the game. */
const ASK = { most: 2, close: { from: 150, till: 45, by: 6 }, last: 38, fouls: 2.5, run: { points: 8, after: 3 }, hot: { over: 7, points: 10, after: 5 }, held: { over: 4, for: 6 }, cold: { under: 5, for: 6.5 }, again: 5.5, rest: 11 };
type Live = LiveGameResult;
const minute = (l: Live['moments'], upTo: number) => (upTo ? elapsed({ quarter: l[upTo - 1].quarter, left: l[upTo - 1].left }) / 60 : 0);

/** What there is to ask about after so many plays, or nothing. `natural`: the game has stopped anyway. */
export function whyAt(t: State, upTo: number, u: Usual | null, asked: Asked[], natural = false): Why | null {
  const live = t.live!, l = live.moments, x = l[upTo - 1], q = Math.min(3, x.quarter), left = x.left, lead = x.score[0] - x.score[1], now = minute(l, upTo), last = asked[asked.length - 1], since = now - (last ? minute(l, last.at) : 0);
  const here = asked.filter((a) => a.at && l[a.at - 1].quarter === x.quarter);
  if (x.quarter >= 3 && left <= ASK.last && left >= 3 && Math.abs(lead) <= DRAW.by) return natural || !here.some((a) => a.key === 'last') ? { kind: 'last' } : null;
  if (x.quarter >= 3 && left <= ASK.close.from) return left >= ASK.close.till && Math.abs(lead) <= ASK.close.by && since >= 1 && !here.some((a) => a.key === 'close') ? { kind: 'close', lead } : null;
  if (asked.filter((a) => a.key !== 'last' && a.key !== 'close').length >= ASK.most || !u) return null;
  const k = t.parts.findIndex((p) => upTo <= p.to), part = t.parts[k], on = menOf(part.fives[0]), star = starOf(on), best = [...on].sort((a, b) => primeOf(b) - primeOf(a)).slice(0, 2);
  // one of your best men is a foul away from trouble that a coach can't ignore: at that whistle, not a minute later
  if (since >= ASK.fouls)
    for (const p of new Set([star, ...best])) {
      const i = live.players[0].indexOf(p), n = x.lines[0][i].pf, was = (l[upTo - 2] ?? x).lines[0][i].pf, from = upTo > 6 ? l[upTo - 6].lines[0][i].pf : 0;
      if (n >= Math.max(3, TROUBLE[q]) && n < 6 && (n > was || (natural && n > from)) && !asked.some((a) => a.key === `fouls:${p.id}` && a.at >= upTo - 40)) return { kind: 'fouls', p, n };
    }
  const base = Math.max(0, ...t.stops.map((s) => s.moment).filter((v) => v < upTo), last?.at ?? 0), run = runAt(live, upTo - 1, base);
  if (run.side === 1 && run.points >= ASK.run.points && since >= ASK.run.after) {
    let i = upTo - 1;
    while (i > base && l[i - 1].score[0] === x.score[0] && x.score[1] - l[i - 1].score[1] <= run.points) i--;
    const from = l[i].lines[1], got = menOf(part.fives[1]).map((p) => { const j = live.players[1].indexOf(p); return { p, v: x.lines[1][j].pts - from[j].pts }; }).sort((a, b) => b.v - a.v)[0];
    return { kind: 'run', points: run.points, p: got.v >= 4 ? got.p : undefined };
  }
  if (now >= 7 && since >= ASK.hot.after) {
    const s = spentOf(t, u, 0, upTo), spell = planLog({ parts: t.parts.slice(0, k + 1) }, 0).pop()!, mine = spentOf(t, u, spell.from, upTo), d = spell.plan.defense, holds = d && ['threes', 'paint', 'trap', 'box'].includes(d) ? spell.plan.stop : undefined;
    const theirs = menOf(part.fives[1]).filter((p) => (u.lines[1][p.id]?.pts ?? 0) > 0).map((p) => ({ p, points: s.line(1, p.id)?.pts ?? 0, usually: s.usual(1, 'pts', p.id) })).sort((a, b) => b.points - b.usually - (a.points - a.usually));
    // the man you wanted to stop scores all the same
    const held = theirs.find((y) => y.p.id === holds);
    if (held && mine.minutes >= ASK.held.for && (mine.line(1, held.p.id)?.pts ?? 0) - mine.usual(1, 'pts', held.p.id) >= ASK.held.over && !asked.some((a) => a.key === `hot:${held.p.id}`)) return { kind: 'hot', ...held, usually: Math.round(held.usually), held: true };
    const hot = theirs[0];
    if (hot && hot.points >= ASK.hot.points && hot.points - hot.usually >= ASK.hot.over && !asked.some((a) => a.key === `hot:${hot.p.id}`)) return { kind: 'hot', ...hot, usually: Math.round(hot.usually), held: hot.p.id === holds };
    // the man who was to score for you does not
    const goes = spell.plan.attack === 'iso' || spell.plan.attack === 'inside' || spell.plan.attack === 'pick' ? on.find((p) => p.id === spell.plan.star) : undefined, line = goes && mine.line(0, goes.id), usually = goes ? mine.usual(0, 'pts', goes.id) : 0;
    if (goes && line && line.fga >= 4 && now >= 10 && mine.minutes >= ASK.cold.for && usually - line.pts >= ASK.cold.under && !asked.some((a) => a.key === `cold:${goes.id}`)) return { kind: 'cold', p: goes, points: line.pts, usually: Math.round(usually), shots: `${line.fgm} of ${line.fga}` };
  }
  return natural && since >= ASK.rest ? { kind: 'rest' } : null;
}
/** The first play of a part after which you should call a time-out, and why: only at a whistle, while you have one left. */
export function stopIn(t: State, k: number, from: number, u: Usual | null, asked: Asked[]): { i: number; why: Why } | null {
  const p = t.parts[k], l = t.live!.moments, stops: Stop[] = t.stops.filter((s) => s.moment <= p.from);
  if (p.last) return null;
  for (let i = Math.max(from, p.from); i < p.to; i++) {
    const at = { quarter: l[i].quarter, left: l[i].left }, next = l[i + 1];
    // the last play of a part: the next one is not known yet, so its own whistle does
    if (next ? next.trip === l[i].trip || next.quarter !== l[i].quarter : t.clock.quarter !== l[i].quarter || t.phase !== 'on') continue;
    if (outsLeft(stops, 0, at) < 1) continue;
    const why = whyAt(t, i + 1, u, asked);
    if (why) return { i, why };
  }
  return null;
}

/** The same in a few words, while the whistle still goes. */
export function sayWhy(w: Why): string | undefined {
  if (w.kind === 'last') return 'The last shot.';
  if (w.kind === 'close') return 'Two minutes left, and it is close.';
  if (w.kind === 'fouls') return `${w.n} fouls on ${nameOf(w.p)}.`;
  if (w.kind === 'run') return `They scored ${w.points} in a row.`;
  if (w.kind === 'hot') return `${nameOf(w.p)} has ${w.points} already.`;
  return w.kind === 'cold' ? `${nameOf(w.p)} has ${w.points} on ${w.shots}.` : undefined;
}

/* ------------------------------ what is worth seeing ------------------------------ */
const SHOW = { every: 5, big: 5.2, apart: 25, word: 100, crunch: { left: 75, by: 6 } };
/** The end of a close game: nothing of it is left out. */
export const crunch = (l: Live['moments'], i: number) => l[i].quarter >= 3 && l[i].left <= SHOW.crunch.left && Math.abs((l[i - 1] ?? l[i]).score[0] - (l[i - 1] ?? l[i]).score[1]) <= SHOW.crunch.by;
/** Which plays of a part are played on the floor: the biggest ones, one in about five minutes, and what one talks about on the bench. */
export function shownIn(m: Match, t: State, k: number, code: string): number[] {
  const p = t.parts[k], live = t.live!, l = live.moments, said = new Set(signalsOf(m, t, k, code).filter((s) => !s.text.endsWith('.')).map((s) => s.i)), out: number[] = [];
  const all: { i: number; v: number }[] = [];
  for (let i = p.from; i < p.to; i++) {
    const w = happened(live, i);
    if (p.last || crunch(l, i)) out.push(i);
    else if (w) all.push({ i, v: rate(live, w) + (said.has(i) ? 1.2 : 0) });
  }
  const minutes = (elapsed(p.ended) - elapsed(p.began)) / 60, n = Math.max(minutes >= 2.5 ? 1 : 0, Math.round(minutes / SHOW.every));
  for (const x of all.sort((a, b) => b.v - a.v)) {
    if (out.length >= n && x.v < SHOW.big + 1.6) break;
    if (out.length > n || out.some((i) => l[i].quarter === l[x.i].quarter && Math.abs(l[i].left - l[x.i].left) < SHOW.apart)) continue;
    out.push(x.i);
  }
  return out.sort((a, b) => a - b);
}
const long = (s: number) => (s < 75 ? 'a minute' : s < 105 ? 'a minute and a half' : `${['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][Math.min(10, Math.max(0, Math.round(s / 60) - 2))]} minutes`);
/** What nobody saw, in a line: "7:4 for you in two minutes", and who scored. A short stretch says nothing. */
export function sumUp(live: Live, from: number, to: number, codes: [string, string]): { text: string; more?: string; tone?: 'up' | 'dn' } | null {
  if (to - from < 3) return null;
  const l = live.moments, a = from >= 0 ? l[from] : null, b = l[to], secs = elapsed({ quarter: b.quarter, left: b.left }) - (a ? elapsed({ quarter: a.quarter, left: a.left }) : 0), us = b.score[0] - (a?.score[0] ?? 0), them = b.score[1] - (a?.score[1] ?? 0);
  if (secs < SHOW.word) return null;
  const top = ([0, 1] as const).map((s) => live.players[s].map((p, k) => ({ p, v: b.lines[s][k].pts - (a?.lines[s][k].pts ?? 0) })).sort((x, y) => y.v - x.v)[0]), who = top.filter((x) => x.v >= 2).sort((x, y) => y.v - x.v), name = codes[0] === 'You' ? 'you' : codes[0];
  return { text: us + them === 0 ? `Nobody scores for ${long(secs)}` : us === them ? `${us}:${us} in ${long(secs)}` : us > them ? `${us}:${them} for ${name} in ${long(secs)}` : `${them}:${us} for ${codes[1]} in ${long(secs)}`, more: who.length ? `${who.map((x) => `${nameOf(x.p)} ${x.v}`).join(', ')}.` : undefined, tone: us - them >= 3 ? 'up' : them - us >= 3 ? 'dn' : undefined };
}
