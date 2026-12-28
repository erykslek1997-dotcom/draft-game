import { floors } from '../broadcast/floor';
import { chasedBy, onWhom } from '../engine/liveGame';
import { menOf, type Plan, type Side, type State } from '../engine/planGame';
import { planOn } from '../engine/planTargets';
import { hashSeed, mulberry32 } from '../engine/rng';
import type { Shot, Zone } from './planShots';

/**
 * The floor from above while the clock runs (2026-12-27, the user: "brakuje mi podglądu co się dzieje na boisku jak leci timer"). The
 * game knows how every trip ended: who shot and from where, who passed, who blocked or stole it, who got the rebound. This plays the
 * seconds before it: the ball comes up, goes round and gets to that man at that spot when the clock says so. Your plan is what they
 * really do: five men in the paint, or everybody out on the shooters, or two men on their star. How they run is in `planMoves`.
 */
type Live = NonNullable<State['live']>;
export type Pt = [number, number];
export const FLOOR = { long: 94, wide: 50, rim: 5.25 };
/** A place on a side's attacking half (to the right of the basket, out from it) on the whole floor. You go to the left. */
export const place = (side: Side, x: number, y: number): Pt => (side === 0 ? [FLOOR.rim + y, 25 + x] : [FLOOR.long - FLOOR.rim - y, 25 - x]);

export interface Try {
  seat: number;
  zone: Zone;
  made: boolean;
  x: number;
  y: number;
}
/** How he got that shot: what the words of the play say, and where they say nothing what a man in his place would do. */
export type How = 'drive' | 'post' | 'pull' | 'step' | 'catch' | 'kick' | 'cut' | 'roll' | 'lob';
function howOf(text: string, s: Try, pass: boolean, luck: number): How {
  if (s.zone === 'rim') {
    if (/alley-oop/.test(text)) return 'lob';
    if (/cut and/.test(text)) return 'cut';
    if (/hook|Dream|up-and-under/.test(text)) return 'post';
    if (/driving|finger roll|scoop|drive|reverse|traffic/.test(text)) return 'drive';
    if (pass) return s.seat > 2 ? (luck < 0.65 ? 'roll' : 'cut') : luck < 0.6 ? 'cut' : 'drive';
    return s.seat > 2 ? (luck < 0.5 ? 'post' : luck < 0.8 ? 'roll' : 'drive') : luck < 0.85 ? 'drive' : 'cut';
  }
  if (/step-back/.test(text)) return 'step';
  if (/pull-up|late-clock|step-in/.test(text)) return 'pull';
  if (s.zone === 'mid') return /hook|Dream|turnaround|fadeaway/.test(text) ? 'post' : /floater/.test(text) ? 'drive' : pass ? 'catch' : s.seat > 2 ? 'post' : luck < 0.3 ? 'step' : 'pull';
  // nobody says who passed to a man who missed
  return pass || (!s.made && luck < 0.7) ? (luck < 0.4 || Math.abs(s.x) > 21.5 ? 'kick' : 'catch') : luck > 0.9 ? 'step' : 'pull';
}
export interface Trip {
  i: number;
  /** Who has the ball. */
  off: Side;
  /** The five of each side, as places in the roster, PG to C. */
  men: [number[], number[]];
  /** Which of the other five is on each of them. */
  guard: number[];
  defense: Plan['defense'];
  attack: Plan['attack'];
  tempo?: Plan['tempo'];
  /** Seats of the offense: whom one man follows everywhere, whom two men jump at, whom they leave alone. */
  chased: number[];
  trapped: number;
  left: number;
  /** The one the ball goes through, and who screens for him. */
  star: number;
  roll: number;
  /** His last shot is what the trip ends with, unless he is fouled or the ball is lost. */
  shots: Try[];
  how: How;
  line: { seat: number; of: number; made: number } | null;
  pass: number | null;
  block: number | null;
  steal: number | null;
  lost: number | null;
  /** It goes out of bounds; without it the whistle goes. */
  away: boolean;
  reb: { side: Side; seat: number } | null;
  brk: boolean;
}
export function tripOf(live: Live, parts: State['parts'], shots: Shot[], i: number): Trip | null {
  const m = live.moments[i], part = parts.find((p) => i >= p.from && i < p.to);
  if (!m?.play || !part) return null;
  const was = live.moments[i - 1], off = (m.off ?? m.play.side) as Side, def = (1 - off) as Side, fives = part.fives.map(menOf);
  // six fouls send a man off between two time-outs: whoever came in has his place
  const out = floors(live)[i], men = fives.map((five, s) => {
    const l = five.map((p) => live.players[s].findIndex((q) => q.id === p.id)), now = out?.[s], came = now?.filter((k) => !l.includes(k)) ?? [];
    return l.map((k) => (now && !now.includes(k) ? (came.shift() ?? k) : k));
  }) as Trip['men'];
  type Key = 'reb' | 'ast' | 'stl' | 'blk' | 'fta' | 'ftm' | 'tov';
  const more = (s: Side, k: number, key: Key) => m.lines[s][k][key] - (was?.lines[s][k][key] ?? 0), who = (s: Side, key: Key) => men[s].findIndex((k) => more(s, k, key) > 0), one = (s: Side, key: Key) => (who(s, key) < 0 ? null : who(s, key));
  const text = m.play.text, actor = m.play.side === off ? men[off].findIndex((k) => text.startsWith(`${live.labels[off][k]} `)) : -1;
  const tries = shots.filter((s) => s.i === i && s.side === off).map((s): Try => ({ seat: men[off].indexOf(s.k), zone: s.zone, made: s.made, x: s.x, y: s.y })).filter((s) => s.seat >= 0);
  // the one that fell is the last; after that the one the words are about
  tries.sort((a, b) => Number(a.made) - Number(b.made) || Number(a.seat === actor) - Number(b.seat === actor));
  const foes = men[off].map((k) => live.players[off][k]), own = men[def].map((k) => live.players[def][k]), plan = planOn(part.plans[def], part.fives[def], part.fives[off]), his = planOn(part.plans[off], part.fives[off], part.fives[def]), on = onWhom(foes, own, plan), seat = (id?: string) => foes.findIndex((p) => p.id === id), line = who(off, 'fta'), lost = who(off, 'tov'), reb = who(def, 'reb') >= 0 ? { side: def, seat: who(def, 'reb') } : who(off, 'reb') >= 0 ? { side: off, seat: who(off, 'reb') } : null;
  const kept = tries.slice(-2), pass = one(off, 'ast'), luck = mulberry32(hashSeed(`${live.moments.length ? live.labels[0][0] : ''}:how:${i}:${text}`))();
  return {
    i,
    off,
    men,
    guard: on.map((x) => own.indexOf(x.by)),
    defense: plan.defense,
    attack: his.attack,
    tempo: his.tempo,
    chased: chasedBy(plan).map(seat).filter((k) => k >= 0),
    trapped: plan.defense === 'trap' ? seat(plan.stop) : -1,
    left: plan.defense === 'leave' ? seat(plan.stop) : -1,
    star: his.attack === 'iso' || his.attack === 'pick' ? seat(his.star) : -1,
    roll: his.attack === 'pick' ? seat(his.roll) : -1,
    shots: kept,
    how: kept.length ? howOf(kept.length > 1 ? '' : text, kept[0], pass !== null && kept.length < 2, luck) : 'drive',
    line: line >= 0 ? { seat: line, of: more(off, men[off][line], 'fta'), made: more(off, men[off][line], 'ftm') } : null,
    pass,
    block: one(def, 'blk'),
    steal: one(def, 'stl'),
    lost: lost < 0 ? null : lost,
    away: /bad pass|out of bounds|lost ball/.test(text),
    reb,
    brk: /on the break/.test(text),
  };
}
