import { floors } from '../broadcast/floor';
import { onWhom } from '../engine/liveGame';
import { menOf, type Plan, type Side, type State } from '../engine/planGame';
import { hashSeed, mulberry32 } from '../engine/rng';
import type { Shot, Zone } from './planShots';

/**
 * The floor from above while the clock runs (2026-12-27, the user: "brakuje mi podglądu co się dzieje na boisku jak leci timer"). The
 * game knows how every trip ended: who shot and from where, who passed, who blocked or stole it, who got the rebound. This plays the
 * seconds before it: the ball comes up, goes round and gets to that man at that spot when the clock says so. Your plan is what they
 * really do: five men in the paint, or everybody out on the shooters, or two men on their star.
 */
type Live = NonNullable<State['live']>;
export type Pt = [number, number];
export const FLOOR = { long: 94, wide: 50, rim: 5.25 };
/** A place on a side's attacking half (to the right of the basket, out from it) on the whole floor. You go to the left. */
export const place = (side: Side, x: number, y: number): Pt => (side === 0 ? [FLOOR.rim + y, 25 + x] : [FLOOR.long - FLOOR.rim - y, 25 - x]);

interface Try {
  seat: number;
  zone: Zone;
  made: boolean;
  x: number;
  y: number;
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
  /** Seats: the man the defense stops, and the one the ball goes through. */
  stop: number;
  star: number;
  /** His last shot is what the trip ends with, unless he is fouled or the ball is lost. */
  shots: Try[];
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
  const plan = part.plans[def], foes = men[off].map((k) => live.players[off][k]), own = men[def].map((k) => live.players[def][k]), on = onWhom(foes, own, { defense: plan.defense, stop: plan.stop }), line = who(off, 'fta'), lost = who(off, 'tov'), reb = who(def, 'reb') >= 0 ? { side: def, seat: who(def, 'reb') } : who(off, 'reb') >= 0 ? { side: off, seat: who(off, 'reb') } : null;
  return {
    i,
    off,
    men,
    guard: on.map((x) => own.indexOf(x.by)),
    defense: plan.defense,
    attack: part.plans[off].attack,
    stop: foes.findIndex((p) => p.id === plan.stop),
    star: foes.findIndex((p) => p.id === part.plans[off].star),
    shots: tries.slice(-2),
    line: line >= 0 ? { seat: line, of: more(off, men[off][line], 'fta'), made: more(off, men[off][line], 'ftm') } : null,
    pass: one(off, 'ast'),
    block: one(def, 'blk'),
    steal: one(def, 'stl'),
    lost: lost < 0 ? null : lost,
    away: /bad pass|out of bounds|lost ball/.test(text),
    reb,
    brk: /on the break/.test(text),
  };
}

/* ------------------------------ what they do in a trip ------------------------------ */
type Who = [side: Side, seat: number];
/** What the ball does from `t` on: somebody has it, it flies to somebody, at the basket, or it rolls. */
type Cue = { t: number } & ({ do: 'held'; by: Who } | { do: 'pass'; till: number; by: Who; to: Who } | { do: 'shot'; till: number; by: Who; at: Pt; made: boolean } | { do: 'loose'; till: number; from: Pt | null; to: Who | Pt });
const isWho = (x: Who | Pt, sides = 2): x is Who => Number.isInteger(x[0]) && x[0] < sides && Number.isInteger(x[1]) && x[1] < 5;
/** Where they stand when the ball is up, the first free one for each: from the middle to the right, and out from the basket. */
const TOP: Pt = [0, 25.5], WING: Pt = [18, 17], CORNER: Pt = [22, 1], ELBOW: Pt = [8, 13.5], BLOCK: Pt = [8, 3.5], HIGH: Pt = [9, 24], LINE: Pt = [0, 13.75];
const over = ([x, y]: Pt): Pt => [-x, y];
const SPOTS: Record<'five' | 'four' | 'two', Pt[][]> = {
  // all of them outside; one big man; two near the basket
  five: [[TOP], [WING, CORNER], [over(WING), over(CORNER)], [over(CORNER), CORNER], [HIGH, over(HIGH), ELBOW]],
  four: [[TOP], [WING, CORNER], [over(WING), over(CORNER)], [over(CORNER), CORNER], [BLOCK, over(BLOCK), ELBOW]],
  two: [[TOP], [WING, CORNER], [over(WING), over(CORNER)], [over(BLOCK), over(ELBOW)], [BLOCK, ELBOW]],
};
const ANY: Pt[] = [TOP, WING, over(WING), CORNER, over(CORNER), ELBOW, over(ELBOW), BLOCK, over(BLOCK), HIGH, over(HIGH)];
const far = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mix = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
/** How fast they run, in feet a second. */
const RUN = { jog: 11, up: 17, sprint: 23 };
/** How long a shot is in the air. */
const AIR: Record<Zone, number> = { rim: 0.4, mid: 0.75, three: 1 };
/** How far a defender drops off his man towards the basket when his man has no ball. */
const SAG: Record<Plan['defense'], number> = { paint: 0.5, threes: 0.1, star: 0.24, breaks: 0.26 };

interface Man {
  at: Pt;
  v: Pt;
}
export interface BallAt {
  at: Pt;
  /** How high it is, 0 to 1: from above it is only bigger. */
  high: number;
  by: Who | null;
}
/** The ten and the ball. `start` a trip with the seconds it has, then `step` to a second of it. */
export class Sim {
  men: [Man[], Man[]];
  trip: Trip | null = null;
  /** Seconds since the trip began, and how many it has. */
  t = 0;
  long = 14;
  private cues: Cue[] = [];
  private slots: Pt[] = [];
  private up = 0;
  private flip = 1;
  private seed: string;
  private wander: number[] = [];
  /** When and where the last shot is let go; the first of two. */
  private let: { t: number; seat: number; at: Pt; zone: Zone; pre: Pt; catches: number }[] = [];
  private whistle = Infinity;
  private screen: { seat: number; t: number } | null = null;
  /** Two who change places, and one who runs to the basket and back out. */
  private swap: { a: number; b: number; t: number } | null = null;
  private cut: { seat: number; t: number } | null = null;
  constructor(seed: string) {
    this.seed = seed;
    this.men = [0, 1].map((s) => Array.from({ length: 5 }, (_, k): Man => ({ at: place((1 - s) as Side, (k - 2) * 6, 38 + (k % 2) * 4), v: [0, 0] }))) as [Man[], Man[]];
  }
  /** `after` is the trip before it, when everybody is still where it left them. */
  start(trip: Trip, long: number, after: Trip | null) {
    const rng = mulberry32(hashSeed(`${this.seed}:floor:${trip.i}`)), off = trip.off, def = (1 - off) as Side, D = Math.max(1.2, long), quick = trip.brk || D < 8, cues: Cue[] = [];
    const last = trip.shots[trip.shots.length - 1], ended = trip.line ? 'line' : trip.lost !== null ? 'lost' : last ? 'shot' : 'none';
    // where it was when the last trip ended
    const ball = this.ball().at;
    if (!after) this.stand(off, D);
    this.trip = trip;
    this.t = 0;
    this.long = D;
    this.flip = rng() < 0.5 ? -1 : 1;
    this.wander = Array.from({ length: 10 }, () => rng() * 6.283);
    this.let = [];
    this.whistle = Infinity;
    this.screen = null;
    const rim = place(off, 0, 0), up = (this.up = !after && D < 11 ? 0.6 : quick ? Math.min(3.4, D * 0.45) : Math.max(3, Math.min(6, D * 0.42)) * (trip.attack === 'fast' ? 0.75 : 1));
    /* where the ball starts */
    const got = after && this.first(after, off), dead = after && !got, near = (p: Pt, from = 0) => this.men[off].reduce((b, m, k) => (k >= from && (b < from || far(m.at, p) < far(this.men[off][b].at, p)) ? k : b), from);
    const own = place(def, 0, 0);
    let has: number, since: number;
    if (got) {
      has = got.seat;
      since = got.soon ? 0 : 0.6;
      if (!got.soon) cues.push({ t: 0, do: 'loose', till: 0.6, from: ball, to: [off, has] });
    } else if (dead && after.off === def && (after.line ? after.line.made > 0 : after.shots.length && after.lost === null)) {
      // it went in: a big man takes it out from under the basket
      has = near(own, 2);
      since = 0.9;
      cues.push({ t: 0, do: 'loose', till: 0.9, from: own, to: [off, has] });
    } else {
      has = 0;
      since = after ? 1 : 0;
      if (after) cues.push({ t: 0, do: 'loose', till: 1, from: ball, to: [off, 0] });
    }
    cues.push({ t: since, do: 'held', by: [off, has] });
    const pass = (t: number, to: number) => {
      if (to === has) return;
      const from = Math.max(cues[cues.length - 1].t + 0.12, t - 0.5);
      cues.push({ t: from, do: 'pass', till: Math.max(from + 0.2, t), by: [off, has], to: [off, to] }, { t: Math.max(from + 0.2, t), do: 'held', by: [off, to] });
      has = to;
    };
    /** Round the horn until `to` has it at `till`. */
    const round = (from: number, till: number, to: number, not: number[] = []) => {
      const extra = Math.max(0, Math.min(2, Math.floor((till - from) / 2.5)));
      for (let j = 0; j < extra; j++) {
        const l = [0, 1, 2, 3, 4].filter((k) => k !== has && k !== to && !not.includes(k) && (k < 4 || rng() < 0.4)), k = l[Math.floor(rng() * l.length)];
        if (k !== undefined) pass(from + ((till - from) * (j + 0.7 + rng() * 0.4)) / (extra + 1), k);
      }
      pass(till, to);
    };
    // on the break he who finishes it or passes to him brings it up; else the guard
    const main = ended === 'shot' ? last.seat : ended === 'line' ? trip.line!.seat : (trip.lost ?? 0), brings = quick ? (ended === 'shot' ? (trip.pass ?? main) : main) : has < 3 && got ? has : main === 0 || rng() < 0.75 ? 0 : 1;
    if (D > 2.5) pass(Math.min(since + (has > 2 ? 1.1 : 0.8), D * 0.35), brings);
    /* how it ends */
    const air = (z: Zone) => Math.min(AIR[z], D * 0.3), shoot = (s: Try, end: number, by: number | null, from: number) => {
      const go = end - air(s.zone), at: Pt = [s.x, s.y], a = Math.atan2(s.y, s.x), turn = (rng() < 0.5 ? -1 : 1) * (s.zone === 'three' ? 0.24 : 0.42), r = Math.hypot(s.x, s.y);
      const catches = by !== null && by !== s.seat ? go - (s.zone === 'rim' ? 0.2 : 0.7) : Math.max(from, go - 3.2), pre: Pt = s.zone === 'rim' ? [s.x + (rng() < 0.5 ? -1 : 1) * (8 + rng() * 5), 13 + rng() * 8] : by !== null ? [Math.max(-23.5, Math.min(23.5, r * Math.cos(a + turn))), Math.max(-3, r * Math.sin(a + turn))] : [s.x * 1.1 + turn * 14, Math.min(28, s.y + 7)];
      if (by !== null && by !== s.seat) round(from, Math.max(from, catches - 0.9), by, [s.seat]);
      else round(from, catches, s.seat);
      pass(catches, s.seat);
      this.let.push({ t: go, seat: s.seat, at, zone: s.zone, pre, catches });
      cues.push({ t: go, do: 'shot', till: end, by: [off, s.seat], at: rim, made: s.made });
      return go;
    };
    const set = up + 0.3;
    if (ended === 'shot') {
      if (trip.shots.length > 1 && D > 4) {
        // the first one missed, and they got it back
        const [one, two] = trip.shots, back = two.zone === 'rim' ? 1.3 : Math.min(4.2, D * 0.35), get = two.zone === 'rim' || trip.reb?.side !== off ? two.seat : trip.reb.seat;
        shoot(one, D - back, null, set);
        cues.push({ t: D - back, do: 'loose', till: D - back + 0.5, from: rim, to: [off, get] }, { t: D - back + 0.5, do: 'held', by: [off, get] });
        has = get;
        const go = D - air(two.zone);
        if (get !== two.seat) pass(go - 0.7, two.seat);
        this.let.push({ t: go, seat: two.seat, at: [two.x, two.y], zone: two.zone, pre: two.zone === 'rim' ? [two.x * 1.5, two.y + 3] : [two.x * 1.05, two.y + 2], catches: go - 0.7 });
        cues.push({ t: go, do: 'shot', till: D, by: [off, two.seat], at: rim, made: two.made });
      } else shoot(last, D, trip.pass, set);
      if (trip.block !== null) {
        // it never gets there
        const c = cues[cues.length - 1];
        if (c.do === 'shot') c.at = mix(place(off, last.x, last.y), rim, last.zone === 'rim' ? 0.35 : 0.2);
      }
    } else if (ended === 'line') {
      const { seat, of, made } = trip.line!, first = D - (of - 1) * 1.5, blows = Math.max(0.6, first - 2.6);
      round(set, Math.max(set, blows - 1.6), seat);
      this.whistle = blows;
      this.let.push({ t: blows, seat, at: [(rng() - 0.5) * 9, 4], zone: 'rim', pre: [(rng() - 0.5) * 22, 17], catches: blows - 1.6 });
      for (let j = 0; j < of; j++) {
        const end = first + j * 1.5;
        cues.push({ t: end - 0.65, do: 'shot', till: end, by: [off, seat], at: rim, made: trip.reb ? j >= of - made - 1 && j < of - 1 : j < made }, ...(j < of - 1 ? [{ t: end, do: 'loose' as const, till: end + 0.6, from: rim, to: [off, seat] as Who }, { t: end + 0.6, do: 'held' as const, by: [off, seat] as Who }] : []));
      }
    } else if (ended === 'lost') {
      round(set, Math.max(set, D - 1.2), trip.lost!);
      if (trip.steal !== null) cues.push({ t: D - 0.35, do: 'pass', till: D, by: [off, trip.lost!], to: [def, trip.steal] });
      else if (trip.away) {
        const [x, y] = place(off, this.flip * 17, 16);
        cues.push({ t: D - 0.7, do: 'loose', till: D, from: null, to: [x, y > 25 ? 51.5 : -1.5] });
      } else this.whistle = D - 0.2;
    }
    this.cues = cues;
    /* where the others wait */
    const inside = trip.attack === 'inside' || trip.attack === 'glass', style = SPOTS[trip.attack === 'threes' ? 'five' : inside ? 'two' : 'four'], taken: Pt[] = this.let.length ? [this.let[this.let.length - 1].at] : [], slots: Pt[] = [];
    const seats = [0, 1, 2, 3, 4], shooter = this.let[this.let.length - 1]?.seat;
    for (const k of seats) {
      const l = [...style[k].map((p): Pt => [p[0] * this.flip, p[1]]), ...ANY], free = l.find((p) => taken.every((q) => far(p, q) > 9)) ?? l[0];
      slots[k] = k === shooter && this.let[this.let.length - 1].zone !== 'rim' ? this.let[this.let.length - 1].pre : free;
      if (k !== shooter) taken.push(free);
    }
    this.slots = slots;
    const big = [4, 3].find((k) => k !== shooter && k !== has);
    if (!quick && big !== undefined && D - up > 4) this.screen = { seat: big, t: up + 0.5 + rng() };
    // nobody waits for the ball standing still
    this.swap = this.cut = null;
    const free = [1, 2, 3].filter((k) => k !== shooter && k !== trip.pass && k !== trip.lost).sort(() => rng() - 0.5), room = D - 2.6 - up;
    if (!quick && free.length > 1 && room > 1.5) this.swap = { a: free[0], b: free[1], t: up - 0.4 + rng() * Math.min(2.5, room - 1.2) };
    if (!quick && free.length && room > 3) this.cut = { seat: free[free.length - 1], t: up + 2.4 + rng() * (room - 2.6) };
    if (!after && D < 11) for (const s of [off, def]) this.men[s].forEach((m, k) => ((m.at = this.want(s, k, 0).to), (m.v = [0, 0])));
  }
  /** Who has the ball after that trip, when it is still in play. */
  private first(after: Trip, off: Side): { seat: number; soon?: boolean } | null {
    if (after.steal !== null && after.off !== off) return { seat: after.steal, soon: true };
    if (after.reb && after.reb.side === off) return { seat: after.reb.seat };
    return null;
  }
  /** Out of nowhere: after a time-out, a break, or a part of the game nobody watched. */
  private stand(off: Side, D: number) {
    const x = [0, 15, -15, 7, -7], back = [66, 57, 55, 50, 48];
    for (const s of [0, 1] as const) this.men[s].forEach((m, k) => ((m.at = place(off, x[k], D < 11 ? 22 : s === off ? back[k] : back[k] - 14)), (m.v = [0, 0])));
  }
  /** Straight to that second, as a camera that cuts. */
  jump(t: number) {
    this.t = t;
    // the defense looks at where the others stand, so they come first
    if (this.trip) for (const s of [this.trip.off, (1 - this.trip.off) as Side]) this.men[s].forEach((m, k) => ((m.at = this.want(s, k, t).to), (m.v = [0, 0])));
  }
  step(to: number) {
    const all = to - this.t;
    for (let left = all; left > 1e-6; ) {
      const dt = Math.min(0.05, left);
      left -= dt;
      this.move((this.t += dt), dt);
    }
  }
  private cue(t: number): Cue | null {
    let c: Cue | null = null;
    for (const x of this.cues) if (x.t <= t + 1e-6) c = x;
    return c;
  }
  holder(t = this.t): Who | null {
    const c = this.cue(t);
    return c?.do === 'held' ? c.by : null;
  }
  ball(): BallAt {
    const c = this.cue(this.t), of = (w: Who) => this.men[w[0]][w[1]].at;
    if (!c || !this.trip) return { at: [47, 25], high: 0, by: null };
    // at his side, towards the basket
    const hand = (w: Who): Pt => {
      const p = of(w), r = place(this.trip!.off, 0, 0), d = Math.max(1, far(p, r));
      return [p[0] + ((r[0] - p[0]) / d) * 1.9, p[1] + ((r[1] - p[1]) / d) * 1.9 + 0.8];
    };
    if (c.do === 'held') return { at: hand(c.by), high: 0, by: c.by };
    const k = Math.max(0, Math.min(1, (this.t - c.t) / Math.max(0.01, c.till - c.t)));
    if (c.do === 'pass') return { at: mix(hand(c.by), hand(c.to), k), high: Math.sin(k * Math.PI) * 0.25, by: null };
    if (c.do === 'shot') return { at: mix(hand(c.by), c.at, k), high: Math.sin(k * Math.PI * 0.86), by: null };
    const from = c.from ?? of(this.lastHolder()), end = isWho(c.to) ? hand(c.to) : c.to;
    return { at: mix(from, end, k), high: Math.sin(k * Math.PI) * 0.3, by: null };
  }
  private lastHolder(): Who {
    let w: Who = [this.trip!.off, 0];
    for (const x of this.cues) if (x.t <= this.t && x.do === 'held') w = x.by;
    return w;
  }
  /** Where he wants to be at that second, how fast, and by when he has to be there. */
  private want(side: Side, seat: number, t: number): { to: Pt; fast: number; by?: number } {
    const x = this.trip!, off = x.off, quick = this.up < 3.5 && this.long < 9;
    return side === off ? this.attack(seat, t, quick) : this.defend(seat, t, quick);
  }
  private attack(seat: number, t: number, quick: boolean): { to: Pt; fast: number; by?: number } {
    const x = this.trip!, off = x.off, go = (p: Pt) => place(off, p[0], p[1]), drift: Pt = [Math.sin(t * 0.9 + this.wander[seat]) * 1.3, Math.cos(t * 0.7 + this.wander[seat] * 2) * 1.2], sw = this.swap && t > this.swap.t ? this.swap : null, slot = this.slots[sw?.a === seat ? sw.b : sw?.b === seat ? sw.a : seat] ?? TOP, w = this.holder(t);
    if (t >= this.whistle && x.line) {
      if (seat === x.line.seat) return { to: go(LINE), fast: RUN.jog };
      const l = [0, 1, 2, 3, 4].filter((k) => k !== x.line!.seat).reverse(), n = l.indexOf(seat);
      return { to: go(n < 2 ? [n ? 8 : -8, 5.5] : [n === 2 ? -11 : 11, 25]), fast: RUN.jog };
    }
    const mine = this.let.filter((s) => s.seat === seat && t < s.t + 0.25)[0];
    if (mine && (this.let.length < 2 || mine === this.let[0] || t > this.let[0].t)) {
      const start = mine.t - (mine.zone === 'rim' ? 1.15 : 0.8);
      if (t >= start || t > this.long) return { to: go(mine.at), fast: RUN.sprint, by: mine.t };
      if (t >= mine.catches - 1.2) return { to: go(mine.pre), fast: RUN.up, by: start };
    }
    // out of bounds until he has thrown it in
    if (this.cues[0]?.do === 'loose' && isWho(this.cues[0].to) && this.cues[0].to[1] === seat && t < this.cues[0].till) return { to: this.men[off][seat].at, fast: RUN.jog };
    if (this.screen?.seat === seat && t > this.screen.t && t < this.screen.t + 1.9 && w && w[0] === off && w[1] !== seat) {
      const p = this.men[off][w[1]].at;
      return { to: mix(p, go([0, 0]), 4.2 / Math.max(5, far(p, go([0, 0])))), fast: RUN.up };
    }
    if (this.cut?.seat === seat && w?.[1] !== seat && t > this.cut.t && t < this.cut.t + 1.3) return { to: go([slot[0] * 0.15, 3.5]), fast: RUN.up };
    // a miss is on its way: the big men go after it
    const shot = this.let.find((s) => t > s.t && t < s.t + 1.6);
    if (shot && seat !== shot.seat && (seat > 2 || (x.reb?.side === off && x.reb.seat === seat))) return { to: go([seat === 4 ? 4 : -4, 4]), fast: RUN.up };
    return { to: go([slot[0] + drift[0], slot[1] + drift[1]]), fast: t < this.up ? (quick ? RUN.sprint : RUN.up) : RUN.jog, by: t < this.up && w?.[1] === seat ? this.up + 0.3 : undefined };
  }
  private defend(seat: number, t: number, quick: boolean): { to: Pt; fast: number; by?: number } {
    const x = this.trip!, off = x.off, def = (1 - off) as Side, rim = place(off, 0, 0), his = x.guard.indexOf(seat), a = this.men[off][his < 0 ? seat : his].at, w = this.holder(t), d = Math.max(0.5, far(a, rim)), out = Math.abs(a[0] - rim[0]);
    if (t >= this.whistle && x.line) return { to: place(off, seat === 4 ? 8 : seat === 3 ? -8 : (seat - 1) * 12, seat > 2 ? 1.5 : 28), fast: RUN.jog };
    // still far away: back first, and wait for him there
    if (out > 32) return { to: place(off, (a[1] - 25) * (off ? -0.6 : 0.6), seat > 2 ? 9 : 22), fast: quick || x.defense === 'breaks' ? RUN.sprint : RUN.up };
    const shot = this.let.find((s) => t > s.t - (x.block === seat ? 1.6 : 0.9) && t < s.t + 1);
    if (shot) {
      const at = place(off, shot.at[0], shot.at[1]);
      if (x.block === seat) return { to: mix(at, rim, shot.zone === 'rim' ? 0.55 : 0.22), fast: RUN.sprint, by: shot.t };
      // a big man helps at the rim; then everybody turns to the ball
      if (shot.zone === 'rim' && seat === 4 && his !== shot.seat) return { to: mix(at, rim, 0.6), fast: RUN.up };
      if (t > shot.t && (x.reb?.side === def && x.reb.seat === seat)) return { to: mix(rim, a, 5 / Math.max(6, d)), fast: RUN.sprint };
      if (t > shot.t && seat > 2) return { to: mix(rim, a, 6 / Math.max(8, d)), fast: RUN.up };
    }
    if (x.steal === seat && x.lost !== null && t > this.long - 2) return { to: mix(this.men[off][x.lost].at, rim, 0.16), fast: RUN.sprint, by: this.long };
    const ball = w && w[0] === off ? w[1] : null;
    if (ball === his) return { to: mix(a, rim, Math.min(0.5, 4.4 / d)), fast: RUN.up };
    // two men on the one they stop: the nearest of the others comes too
    if (x.defense === 'star' && x.stop >= 0) {
      if (his === x.stop) return { to: mix(a, ball === null ? rim : this.men[off][ball].at, Math.min(0.5, 3.6 / d)), fast: RUN.up };
      if (ball === x.stop && t > this.up) {
        const s = this.men[off][x.stop].at, l = this.men[def].map((m, k) => (x.guard.indexOf(k) === x.stop ? Infinity : far(m.at, s))), next = l.indexOf(Math.min(...l));
        if (next === seat && l[next] < 26) return { to: [s[0] + (off ? 3 : -3) * -1, s[1] + (s[1] > 25 ? -4 : 4)], fast: RUN.up };
      }
    }
    // against shooters he stays with him, in the paint they stand together
    const k = Math.min(0.72, Math.max(4 / d, SAG[x.defense] * (d > 16 ? 1 : 0.7)));
    return { to: mix(a, rim, k), fast: RUN.up };
  }
  private move(t: number, dt: number) {
    if (!this.trip) return;
    for (const s of [this.trip.off, (1 - this.trip.off) as Side])
      this.men[s].forEach((m, k) => {
        const w = this.want(s, k, t), d = far(m.at, w.to), rest = w.by === undefined ? Infinity : Math.max(0.04, w.by - t), top = rest < 1e9 ? Math.max(w.fast, (d / rest) * 1.15) : w.fast, v = Math.min(top, d / (rest < 0.45 ? rest : 0.4)), want: Pt = d < 0.05 ? [0, 0] : [((w.to[0] - m.at[0]) / d) * v, ((w.to[1] - m.at[1]) / d) * v], e = Math.min(1, dt / (rest < 0.6 ? 0.04 : 0.16));
        m.v = [m.v[0] + (want[0] - m.v[0]) * e, m.v[1] + (want[1] - m.v[1]) * e];
        m.at = [Math.max(-1, Math.min(95, m.at[0] + m.v[0] * dt)), Math.max(0, Math.min(50, m.at[1] + m.v[1] * dt))];
      });
  }
}
