import type { Plan, Side } from '../engine/planGame';
import { hashSeed, mulberry32 } from '../engine/rng';
import { FLOOR, place, type How, type Pt, type Trip, type Try } from './planFloor';
import type { Zone } from './planShots';

/**
 * How the ten of them run (2026-12-27, the user: "animacja wymaga poprawy realizmu"). A man needs time to get going and to stop; up the
 * floor each has a lane of his own; a shot comes out of a play that fits what the words say about it: a drive, a post-up, a screen and a
 * roll, a pass out to the corner. The defense sees it a moment later, helps in the paint, gets back out to the shooter and boxes out.
 */
export type Who = [side: Side, seat: number];
/** What the ball does from `t` on: somebody has it, it flies to somebody, at the basket, or it rolls. */
type Cue = { t: number } & ({ do: 'held'; by: Who } | { do: 'pass'; till: number; by: Who; to: Who; high?: number } | { do: 'shot'; till: number; by: Who; at: Pt; made: boolean } | { do: 'loose'; till: number; from: Pt | null; to: Who | Pt });
export const isWho = (x: Who | Pt, sides = 2): x is Who => Number.isInteger(x[0]) && x[0] < sides && Number.isInteger(x[1]) && x[1] < 5;
/** What a coach would draw of the play: somebody runs, with the ball or without it, a pass, a screen, the shot. */
export interface Mark {
  kind: 'ball' | 'cut' | 'pass' | 'screen' | 'shot';
  by: Who;
  /** From when on, and when it has happened. */
  from: number;
  till: number;
  /** Where to: a place, or whoever gets it. */
  to: Pt | Who;
  via?: Pt;
}
/** Something he has to do for a while. With `by` he is there at that second, over `via` if there is one, and `stop`s there or runs on. */
interface Order {
  from: number;
  till: number;
  to: Pt | (() => Pt);
  fast: number;
  by?: number;
  via?: Pt;
  stop?: boolean;
  start?: Pt;
}
/** Where a man wants to be, and how fast he goes there; `sure` when he has to be there on the second. */
interface Want {
  to: Pt;
  fast: number;
  sure?: boolean;
}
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
/** Where they stand when the ball is up, the first free one for each: from the middle to the right, and out from the basket. */
const TOP: Pt = [0, 25.5], WING: Pt = [19, 16.5], CORNER: Pt = [22, 0.5], ELBOW: Pt = [8, 14], BLOCK: Pt = [9.5, 2.5], HIGH: Pt = [10, 24], LINE: Pt = [0, 13.75];
const over = ([x, y]: Pt): Pt => [-x, y];
const SPOTS: Record<'five' | 'four' | 'two', Pt[][]> = {
  // all of them outside; one big man; two near the basket
  five: [[TOP], [WING, CORNER], [over(WING), over(CORNER)], [over(CORNER), CORNER], [HIGH, over(HIGH), ELBOW]],
  four: [[TOP], [WING, CORNER], [over(WING), over(CORNER)], [over(CORNER), CORNER], [BLOCK, over(BLOCK), ELBOW]],
  two: [[TOP], [WING, CORNER], [over(WING), over(CORNER)], [over(BLOCK), over(ELBOW)], [BLOCK, ELBOW]],
};
const ANY: Pt[] = [TOP, WING, over(WING), CORNER, over(CORNER), BLOCK, over(BLOCK), HIGH, over(HIGH), ELBOW, over(ELBOW)];
const far = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mix = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
/** From `a` so many feet towards `b`. */
const toward = (a: Pt, b: Pt, ft: number): Pt => mix(a, b, ft / Math.max(0.5, far(a, b)));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Feet a second, and feet a second every second: how fast he gets going and how fast he stops. */
const RUN = { walk: 6, jog: 11, up: 16, sprint: 22, top: 26 }, GO = 20, BRAKE = 27, SHARP = 46;
/** How long a shot is in the air. */
const AIR: Record<Zone, number> = { rim: 0.4, mid: 0.75, three: 1 };
/** How long before the shot its play begins. */
const LEAD: Record<How, number> = { drive: 3, post: 3.5, pull: 2.8, step: 3, catch: 2.6, kick: 2.9, cut: 2, roll: 3.5, lob: 2.1 };
/** How far a defender drops off a man without the ball, how far towards the ball, and how close he is to the man who has it. */
const SAG: Record<Plan['defense'], { rim: number; ball: number; gap: number }> = {
  man: { rim: 0.16, ball: 0.03, gap: 3.4 },
  paint: { rim: 0.5, ball: 0.1, gap: 5.4 },
  threes: { rim: 0.12, ball: 0.04, gap: 3.4 },
  breaks: { rim: 0.28, ball: 0.08, gap: 4.4 },
  switch: { rim: 0.16, ball: 0.04, gap: 3.2 },
  drop: { rim: 0.2, ball: 0.05, gap: 3.6 },
  zone23: { rim: 0.3, ball: 0.1, gap: 5 },
  zone32: { rim: 0.2, ball: 0.1, gap: 4 },
  zone131: { rim: 0.2, ball: 0.16, gap: 3.4 },
  trap: { rim: 0.32, ball: 0.14, gap: 3 },
  scramble: { rim: 0.3, ball: 0.2, gap: 3 },
  box: { rim: 0.26, ball: 0.08, gap: 4.6 },
  triangle: { rim: 0.26, ball: 0.08, gap: 4.6 },
  leave: { rim: 0.24, ball: 0.07, gap: 4 },
  hack: { rim: 0.24, ball: 0.07, gap: 3.6 },
};
/** Where the men of a zone stand, guards first: all five, four of them in a box, or three in a triangle. */
const ZONE: Partial<Record<Plan['defense'], Pt[]>> = {
  zone23: [[-7, 19], [7, 19], [-13.5, 6.5], [13.5, 6.5], [0, 4.5]],
  zone32: [[0, 22.5], [-13.5, 17], [13.5, 17], [-6.5, 5.5], [6.5, 5.5]],
  zone131: [[0, 24.5], [-13, 14.5], [13, 14.5], [0, 13], [0, 3.5]],
  box: [[-7.5, 16], [7.5, 16], [-7, 5], [7, 5]], triangle: [[0, 16.5], [-7.5, 6], [7.5, 6]],
};

/** The ten and the ball. `start` a trip with the seconds it has, then `step` to a second of it. */
/** A pick and roll takes so long before whatever comes of it: the ball to the one who runs it, the screen, round it. */
const OPENS = 1.6;
/** They play the pick and roll, and there is time to set it up. */
const screened = (trip: Trip) => trip.attack === 'pick' && !trip.brk && trip.star >= 0 && trip.roll >= 0;
export class Sim {
  men: [Man[], Man[]];
  trip: Trip | null = null;
  /** Seconds since the trip began, and how many it has. */
  t = 0;
  long = 14;
  /** Nobody could run from where they were to where this trip needs them: they are somewhere new. */
  cut = false;
  private seed: string;
  private cues: Cue[] = [];
  private orders: [Order[][], Order[][]] = [[], []];
  /** Where each of the five waits, from when on. */
  private base: [number, Pt][][] = [];
  /** When everybody is up the floor. */
  private up = 0;
  /** Up the floor each has his own lane, and starts and runs in his own time. */
  private lane: number[] = [];
  private late: [number[], number[]] = [[], []];
  private pace: number[] = [];
  private wander: number[] = [];
  private picks: { seat: number; from: number; till: number }[] = [];
  private shots: { t: number; end: number; seat: number; at: Pt; zone: Zone; made: boolean; land: Pt; get: Who | null }[] = [];
  private whistle = Infinity;
  /** The play of this trip, for whoever draws it. */
  marks: Mark[] = [];
  private met: { trip: Trip; after: Trip; ball: Pt } | null = null;
  /** Where the ball comes down after the last miss. */
  private land: Pt = [47, 25];
  private near = false;
  private now: { ball: Pt; by: Who | null } = { ball: [47, 25], by: null };
  constructor(seed: string) {
    this.seed = seed;
    this.men = [0, 1].map((s) => Array.from({ length: 5 }, (_, k): Man => ({ at: place((1 - s) as Side, (k - 2) * 6, 38 + (k % 2) * 4), v: [0, 0] }))) as [Man[], Man[]];
  }

  /**
   * The same men as in the trip before, whatever their places are now: after a substitution he who stays may play somewhere else, and he
   * was drawn there at once. Whoever comes in starts where the one he is in for stood.
   */
  private meet(trip: Trip, after: Trip): Trip {
    if (this.met?.trip === trip) return this.met.after;
    const ball = this.ball().at, from = ([0, 1] as const).map((s) => {
      const old = after.men[s], gone = [0, 1, 2, 3, 4].filter((k) => !trip.men[s].includes(old[k]));
      return trip.men[s].map((m) => (old.includes(m) ? old.indexOf(m) : gone.shift()!));
    }), seat = (s: Side, k: number) => from[s].indexOf(k);
    this.men = from.map((l, s) => l.map((k) => this.men[s as Side][k])) as [Man[], Man[]];
    this.met = { trip, ball, after: { ...after, steal: after.steal === null ? null : seat((1 - after.off) as Side, after.steal), reb: after.reb && { side: after.reb.side, seat: seat(after.reb.side, after.reb.seat) } } };
    return this.met.after;
  }

  /* ------------------------------ what will happen in it ------------------------------ */
  /** So many seconds a trip needs to be seen from one end to the other: they run up the floor, the play, the shot, the whistle. */
  least(trip: Trip, before: Trip | null): number {
    if (!before) return 2.4;
    const after = this.meet(trip, before), off = trip.off, rim = place(off, 0, 0), got = this.first(after, off), way = Math.max(0, far(got ? this.men[off][got.seat].at : this.met!.ball, rim) - 26), line = trip.line ? (trip.line.of - 1) * 1.5 + 2.2 : 0, two = trip.shots.length > 1 ? 1.8 : 0;
    // whoever ends it has to get there himself
    const his = trip.shots[0]?.seat ?? trip.line?.seat ?? trip.lost ?? 0, runs = far(this.men[off][his].at, rim) / 17 + 1.6;
    if (after.off === off) return Math.max(2.6, runs) + line + two;
    return (screened(trip) ? OPENS - 0.3 : 0) + line + two + Math.max(runs, trip.brk ? 2 + way / 20 : (got ? 0.6 : 1.4) + way / 17.5 + 3);
  }
  /** `before` is the trip before it, when everybody is still where it left them. */
  start(trip: Trip, long: number, before: Trip | null) {
    const after = before && this.meet(trip, before), rng = mulberry32(hashSeed(`${this.seed}:floor:${trip.i}`)), off = trip.off, def = (1 - off) as Side, D = Math.max(1.2, long), cues: Cue[] = [], G = (p: Pt) => place(off, p[0], p[1]), own = (x: number, y: number) => place(def, x, y);
    const last = trip.shots[trip.shots.length - 1], ended = trip.line ? 'line' : trip.lost !== null ? 'lost' : last ? 'shot' : 'none', ball = after ? this.met!.ball : this.ball().at, rim = G([0, 0]), any = (l: number[]) => l[Math.floor(rng() * l.length)], coin = () => (rng() < 0.5 ? -1 : 1);
    // the same basket again: they are all here
    const near = (this.near = !!after && after.off === off), got = after && this.first(after, off), quick = trip.brk && D < 10.5;
    this.cut = !after || D < 2;
    const placed = (this.cut && (!!after || D < 11)) || D < 2;
    if (!after) this.stand(off);
    this.trip = trip;
    this.t = 0;
    this.long = D;
    this.whistle = Infinity;
    this.wander = Array.from({ length: 10 }, () => rng() * 6.283);
    this.pace = Array.from({ length: 5 }, (_, k) => 0.92 + rng() * 0.18 - (k > 2 ? 0.06 : 0));
    this.late = [0, 1].map((s) => Array.from({ length: 5 }, (_, k) => (after ? (k > 2 ? 0.35 : 0.1) + rng() * (s === off ? 0.4 : 0.55) + (quick && s === def && k > 0 ? 0.5 + rng() * 0.6 : 0) : rng() * 0.3))) as [number[], number[]];
    this.orders = [0, 1].map(() => Array.from({ length: 5 }, (): Order[] => [])) as [Order[][], Order[][]];
    this.picks = [];
    this.shots = [];
    this.cues = cues;
    /** He goes there and is there when `by` says so; or he goes there for a while. */
    const path = (side: Side, seat: number, from: number, by: number, to: Pt, more: { via?: Pt; stop?: boolean; till?: number } = {}) => this.orders[side][seat].push({ from, by: Math.max(from + 0.05, by), till: more.till ?? by + 0.15, to, fast: RUN.top + 3, via: more.via, stop: more.stop });
    const go = (side: Side, seat: number, from: number, till: number, to: Pt | (() => Pt), fast: number = RUN.up) => this.orders[side][seat].push({ from, till, to, fast });

    /* where the ball starts */
    let has = 0, since = 0;
    const closest = (p: Pt, from: number) => [0, 1, 2, 3, 4].filter((k) => k >= from).sort((a, b) => far(this.men[off][a].at, p) - far(this.men[off][b].at, p))[0];
    const pass = (from: number, till: number, to: number, high?: number) => {
      if (to === has) return;
      const a = Math.max(cues[cues.length - 1].t + 0.06, from), b = Math.max(a + 0.18, till);
      cues.push({ t: a, do: 'pass', till: b, by: [off, has], to: [off, to], high }, { t: b, do: 'held', by: [off, to] });
      has = to;
    };
    // on the break he who finishes it or passes to him brings it up; else the guard
    const main = ended === 'shot' ? trip.shots[0].seat : ended === 'line' ? trip.line!.seat : (trip.lost ?? 0), second = ended === 'shot' && trip.shots.length > 1 ? trip.shots[1].seat : -1, helper = trip.pass ?? any([0, 0, 1, 2].filter((k) => k !== main && k !== second));
    let brings = quick ? (trip.pass ?? main) : main === 0 || rng() < 0.78 ? 0 : 1;
    // whoever runs the pick and roll has it from the start, unless he is a big man
    if (screened(trip) && !quick && trip.star < 3) brings = trip.star;
    if (placed) {
      has = brings;
      cues.push({ t: 0, do: 'held', by: [off, has] });
    } else if (got) {
      has = got.seat;
      since = got.soon ? 0 : 0.5;
      if (!got.soon) {
        cues.push({ t: 0, do: 'loose', till: since, from: ball, to: [off, has] });
        path(off, has, 0, since, this.land, { stop: true, till: since + 0.35 });
      }
      cues.push({ t: since, do: 'held', by: [off, has] });
      if (near) brings = has;
      else if (has < 3 || got.soon) brings = has;
      else if (brings === has) brings = 0;
      else {
        // the guard comes to get it
        const t = since + 0.75, side = this.men[off][brings].at[1] > 25 ? 1 : -1, spot = own((def ? -side : side) * 14, 15);
        go(off, brings, 0.1, t + 0.1, spot);
        pass(t - 0.05, t + 0.35, brings);
      }
    } else if (after && after.off === def && (after.line ? after.line.made > 0 : after.shots.length && after.lost === null)) {
      // it went in: a big man takes it out from under the basket
      const k = Math.min(1, D / 9), side = coin();
      has = closest(own(0, 0), 2);
      if (brings === has) brings = has === 0 ? 1 : 0;
      cues.push({ t: 0, do: 'loose', till: 0.6 * k, from: own(0, 0), to: [off, has] }, { t: 0.6 * k, do: 'held', by: [off, has] });
      path(off, has, 0, 0.6 * k, own(side * 1.5, 0.5));
      path(off, has, 0.6 * k, 1.15 * k, own(side * 4.5, -6), { stop: true, till: 1.6 * k });
      go(off, brings, 0.15, 1.6 * k, own(side * 9, 8.5));
      pass(1.2 * k, 1.65 * k, brings);
    } else {
      // it went out, or somebody has to put it in play
      const at: Pt = [clamp(ball[0], 6, 88), clamp(ball[1], 4, 46)];
      has = brings = closest(at, 0) > 1 ? brings : closest(at, 0);
      since = after ? (near ? 0.7 : 1) : 0;
      if (after) (cues.push({ t: 0, do: 'loose', till: since, from: ball, to: [off, has] }), go(off, has, 0, since, at));
      cues.push({ t: since, do: 'held', by: [off, has] });
    }
    since = cues[cues.length - 1].t;
    /** So long he needs to get up the floor. */
    const way = far(this.men[off][brings].at, rim) - 26, need = since + 0.5 + Math.max(0, way) / (quick || trip.tempo === 'push' ? 20 : 17.5);
    const up = (this.up = placed ? 0.4 : near ? Math.min(since + 0.6, D * 0.3) : quick ? Math.min(need, D - 1.5) : Math.min(D - 1.6, Math.max(need, Math.min(6.2, D * 0.42) * (trip.tempo ? { push: 0.75, slow: 1.2 }[trip.tempo] : 1))));
    const set = Math.max(since + 0.1, up + 0.1);

    /* how it ends: from the last second of it back to where its play begins */
    const fixed: (Pt | undefined)[] = [], arc = (x: number, y: number, by: number, r: number): Pt => {
      const at = Math.atan2(y, x), a = clamp((at < -1.6 ? at + 2 * Math.PI : at) + by, -0.15, Math.PI + 0.15);
      return [clamp(r * Math.cos(a), -23, 23), Math.max(-3.5, r * Math.sin(a))];
    };
    const bigs = [...(trip.roll >= 0 ? [trip.roll] : []), 4, 3].filter((k) => k !== main && k !== trip.pass), guardOf = (k: number) => trip.guard[k], helps = [4, 3, 2].map((k) => trip.guard[k]).find((k) => k !== guardOf(main) && k !== guardOf(trip.pass ?? -1)) ?? guardOf(4);
    /** A big man stands in the way of whoever guards the ball. */
    const pick = (seat: number, from: number, till: number, by: Pt, to: Pt, on?: number) => {
      const a = toward(by, [0, 0], 3), d = Math.max(1, far(by, to)), way: Pt = [((to[0] - by[0]) / d) * 2.6, ((to[1] - by[1]) / d) * 1.4], spot = G([a[0] + way[0], a[1] + way[1]]), z = G([0, 0]), w = G(way), side: Pt = [w[0] - z[0], w[1] - z[1]];
      // up to the man he screens, wherever that one is by now
      if (on !== undefined) go(off, seat, from - 1.5, till, () => (this.t < from - 0.8 ? spot : ((g): Pt => [g[0] + side[0], g[1] + side[1]])(this.men[def][trip.guard[on]].at)), RUN.sprint);
      else go(off, seat, from - 0.9, till, spot, RUN.up);
      this.picks.push({ seat, from, till });
    };
    /**
     * The pick and roll they came for (2026-12-30, the user: "TH się ustawiał do picka, który nie przychodził"): it was only there when the
     * shot itself came off a screen. Now it comes first, and then what the trip ends with, unless that is the two of them anyway.
     */
    const two = trip.how === 'roll' ? [trip.pass ?? helper, main] : trip.how === 'drive' || trip.how === 'pull' ? [main, trip.pass === trip.roll && trip.shots.length > 1 ? -1 : trip.roll] : [], theirs = ended === 'shot' && trip.shots.length < 2 && two[0] === trip.star && two[1] === trip.roll;
    const opens = screened(trip) && !quick && !near && !placed && D - set > 2.6 && !theirs ? OPENS : 0;
    /** The two of the pick and roll, when it is them. */
    const ours = (seat: number, on: number) => (trip.attack === 'pick' && seat === trip.roll ? on : undefined);
    /** Round the horn until `to` has it when the play begins. */
    let start = set;
    const begin = (end: number, lead: number) => Math.max(set + Math.min(opens, (end - set) * 0.5), end - lead);
    const plays: (() => void)[] = [];
    /** The play that ends with this shot at `at` (or with the whistle), let go at `off`. */
    const play = (s: Try, how: How, let_: number, by: number | null) => {
      const lead = LEAD[how], P = (start = begin(let_, lead)), q = clamp((let_ - P) / lead, 0.12, 1), T = (x: number) => let_ - x * q, k = s.seat, at: Pt = [s.x, s.y], side = Math.abs(s.x) > 1.5 ? Math.sign(s.x) : coin(), helped = by ?? helper, runs = (from: Pt, to: Pt) => Math.min(lead - 0.5, far(from, to) / 15.5 + 0.35);
      const big = bigs.find((b) => b !== k && b !== helped), screens = !quick && big !== undefined && q > (trip.attack === 'pick' ? 0.55 : 0.7), away = (n: number): Pt => arc(side, 1, n, 25.6);
      if (q < 0.7 && by === null && !near) {
        // no time to set anything up: he goes straight there
        plays.push(() => path(off, k, Math.max(since, let_ - 3), let_ - 0.08, G(at), { stop: s.zone !== 'rim' }));
        return k;
      }
      if (how === 'drive') {
        const from = s.zone === 'rim' || far(at, [0, 0]) < 13 ? arc(s.x || side, Math.max(4, s.y) + 6, coin() * (0.25 + rng() * 0.6), 25.5) : arc(s.x, s.y, 0.3 * coin(), 26), x = runs(from, at), bend = coin() * 3.5, m = mix(from, at, 0.5), d = Math.max(1, far(from, at)), via: Pt = [m[0] - ((at[1] - from[1]) / d) * bend, m[1] + ((at[0] - from[0]) / d) * bend];
        fixed[k] = from;
        plays.push(() => {
          if (screens && rng() < (trip.attack === 'pick' ? 1 : trip.attack === 'iso' ? 0 : 0.55)) pick(big!, T(2.3), T(x - 0.45), from, via, ours(big!, k));
          path(off, k, T(x), let_, G(at), { via: G(via), stop: s.zone !== 'rim' });
          // the nearest big man leaves his own and meets him at the rim
          go(def, helps, T(x * 0.62), let_ + 0.3, () => mix(rim, this.men[off][k].at, s.made ? 0.3 : 0.5), RUN.up);
        });
        return k;
      }
      if (how === 'post') {
        const from: Pt = s.zone === 'rim' ? [side * Math.max(7.5, Math.abs(s.x) + 2.5), clamp(s.y + 3, 2, 9)] : [at[0] * 1.12 + side * 1.5, at[1] * 1.1 + 1.5], turn = mix(from, at, s.zone === 'rim' ? 0.55 : 0.45);
        fixed[k] = from;
        fixed[helped] = Math.abs(from[0]) > 14 ? [0, 25.5] : [side * 20, 15.5];
        plays.push(() => {
          pass(T(3.2), T(2.75), k);
          path(off, k, T(2.5), T(0.7), G(turn), { stop: true, till: T(0.6) });
          path(off, k, T(0.6), let_, G(at), { stop: true });
          // he who gave it to him clears out
          const free: Pt = [-side * 21, 5];
          if (!fixed.some((p, n) => p && n !== helped && far(p, free) < 9)) this.base[helped].push([T(2.3), Math.abs(from[0]) > 14 ? [side * -8, 25] : [side * 12, 24.5]]);
        });
        return helped;
      }
      if (how === 'pull' || how === 'step') {
        const from = arc(s.x, Math.max(1, s.y), coin() * (how === 'pull' ? 0.42 : 0.12), how === 'pull' ? 27 : Math.max(26, Math.hypot(s.x, s.y) + 1.5));
        fixed[k] = from;
        plays.push(() => {
          if (how === 'pull') {
            const x = Math.min(1.9, runs(from, at) + 0.25), via = arc((from[0] + at[0]) / 2, (from[1] + at[1]) / 2, 0, Math.max(Math.hypot(from[0], from[1]), Math.hypot(s.x, s.y)) + 1);
            if (screens && trip.attack !== 'iso') pick(big!, T(2.3), T(x - 0.6), from, at, ours(big!, k));
            path(off, k, T(x), T(0.2), G(at), { via: G(via), stop: true, till: let_ + 0.2 });
          } else {
            // he goes at him, and jumps back
            const in_ = toward(at, [0, 0], Math.min(4.8, far(at, [0, 0]) * 0.45));
            path(off, k, T(Math.max(2, Math.min(2.9, 0.95 + runs(from, in_)))), T(0.85), G(in_), { stop: true, till: T(0.8) });
            path(off, k, T(0.8), T(0.12), G(at), { stop: true, till: let_ + 0.2 });
          }
        });
        return k;
      }
      if (how === 'catch') {
        // off a screen away from the ball, up from the baseline or along the line
        const from: Pt = s.zone === 'mid' && k > 2 ? [side * 9, 21] : rng() < 0.5 ? [s.x * 0.45, 5] : arc(s.x, Math.max(1, s.y), coin() * 0.6, Math.max(20, Math.hypot(s.x, s.y))), wide = Math.abs(s.x) > 12;
        fixed[k] = from;
        fixed[helped] = wide ? [side * 4, 26] : [-side * 17, 19];
        plays.push(() => {
          const x = Math.min(2, runs(from, at) + 0.7), m = mix(from, at, 0.5), spot = toward(m, [0, 0], 2.5);
          if (screens) (go(off, big!, T(2.8), T(x - 0.75), G(spot), RUN.up), this.picks.push({ seat: big!, from: T(x), till: T(x - 0.75) }));
          path(off, k, T(x), T(0.5), G(at), { via: G(arc(m[0], Math.max(1, m[1]), 0, Math.hypot(m[0], m[1]) + 3)), stop: true, till: let_ + 0.2 });
          pass(T(0.95), T(0.5), k);
        });
        return helped;
      }
      if (how === 'kick') {
        // he drives, two of them come to him, and the man he passes to stands there alone
        const from = Math.abs(s.x) > 14 ? arc(-side, 2.2, 0, 25.5) : arc(-side, 1, 0, 25.5), goal: Pt = [side * (Math.abs(s.x) > 14 ? 1 : -4), 9.5];
        fixed[k] = arc(s.x, s.y, side * (Math.abs(s.x) > 21.5 ? 0.1 : -0.12), Math.max(23.5, Math.hypot(s.x, s.y)));
        fixed[helped] = from;
        plays.push(() => {
          if (screens && rng() < 0.4) pick(big!, T(2.7), T(1.9), from, goal);
          path(off, helped, T(2.2), T(1), G(goal), { stop: true, till: T(0.7) });
          go(off, helped, T(0.7), let_, G([goal[0] * 0.8, 6]), RUN.jog);
          go(def, guardOf(k), T(1.75), T(0.85), () => mix(this.men[off][helped].at, G([at[0] * 0.6, at[1] * 0.6]), 0.34), RUN.up);
          path(off, k, T(1.3), T(0.45), G(at), { stop: true, till: let_ + 0.2 });
          pass(T(0.95), T(0.45), k);
        });
        return helped;
      }
      if (how === 'roll') {
        const from = away(0.35 + rng() * 0.3), goal: Pt = [from[0] * 0.55 - side * 5, 15];
        fixed[helped] = from;
        plays.push(() => {
          pick(k, T(2.8), T(1.65), from, goal, ours(k, helped));
          path(off, helped, T(2.35), T(1), G(goal), { via: G([(from[0] + goal[0]) / 2 - side * 2, 23]), stop: true, till: T(0.4) });
          path(off, k, T(1.65), let_, G(at));
          // both of them go to the ball
          go(def, guardOf(k), T(2.5), T(0.6), () => toward(this.men[off][helped].at, rim, 5), RUN.up);
          go(def, helps === guardOf(k) ? guardOf([2, 1].find((n) => n !== k && n !== helped) ?? 2) : helps, T(0.7), let_ + 0.3, () => mix(rim, this.men[off][k].at, s.made ? 0.2 : 0.5), RUN.up);
          pass(T(0.85), T(0.35), k);
        });
        return helped;
      }
      // he cuts behind the back of a man who looks at the ball
      const from: Pt = how === 'lob' && k > 2 ? [side * 11, 2] : rng() < 0.5 ? [side * 20, 15] : [side * 21.5, 1.5];
      fixed[k] = from;
      fixed[helped] = from[1] > 10 ? [-side * 9, 24] : [side * 3, 25];
      plays.push(() => {
        path(off, k, T(Math.min(1.85, runs(from, at) + 0.25)), let_, G(at), { via: G([side * 9, how === 'lob' ? 10 : 6]) });
        if (how === 'lob') pass(T(0.8), let_ - 0.06, k, 0.9);
        else pass(T(0.72), T(0.3), k);
      });
      return helped;
    };
    /** Where a miss comes down: mostly on the other side of the basket, the farther the longer the shot. */
    const falls = (s: Try): Pt => {
      const a = Math.atan2(Math.max(0.5, s.y), s.x), b = clamp((rng() < 0.66 ? Math.PI - a : a) + (rng() - 0.5) * 0.9, 0.05, Math.PI - 0.05), r = s.zone === 'three' ? 6.5 + rng() * 6 : s.zone === 'mid' ? 5 + rng() * 5 : 3.5 + rng() * 3.5;
      return G([r * Math.cos(b), r * Math.sin(b) - 1]);
    };
    /** He lets it go. */
    const shoot = (s: Try, t: number, end: number, get: Who | null) => {
      const land = falls(s);
      this.shots.push({ t, end, seat: s.seat, at: G([s.x, s.y]), zone: s.zone, made: s.made, land, get });
      cues.push({ t, do: 'shot', till: end, by: [off, s.seat], at: rim, made: s.made });
      return land;
    };
    const air = (z: Zone) => Math.min(AIR[z], D * 0.3), ends: (() => void)[] = [];
    let first = brings;
    if (quick && ended !== 'lost') {
      // three lanes: the ball in the middle, a man on each side of it
      const s: Try = ended === 'shot' ? trip.shots[0] : { seat: main, zone: 'rim', made: true, x: coin() * 3, y: 4 }, t = ended === 'line' ? D - (trip.line!.of - 1) * 1.5 - 2.6 : D - air(s.zone), side = Math.sign(s.x) || 1, k = s.seat;
      first = brings;
      start = since;
      fixed[k] = [s.x, s.y];
      plays.push(() => {
        const t0 = Math.max(since, up - 0.4);
        if (trip.pass !== null && trip.pass !== k) {
          go(off, k, 0, t0, () => [this.men[off][trip.pass!].at[0] + (off ? 7 : -7), G([side * 17, 0])[1]], RUN.sprint);
          path(off, k, Math.max(t0, t - 1.7), t, G([s.x, s.y]), { via: G([side * 10, 10]) });
          go(off, trip.pass, 0, t - 0.75, G([-side * 3, 16]), RUN.sprint);
          pass(t - 0.75, t - 0.3, k);
        } else {
          const x = Math.max(since, t - 1.6);
          go(off, k, 0, x, G([side * 7, 18]), RUN.sprint);
          path(off, k, x, t, G([s.x, s.y]), { stop: s.zone !== 'rim' });
        }
        // the last man back
        go(def, closestTo(def, rim), t - 1.6, t + 0.3, () => mix(rim, this.now.ball, s.made ? 0.16 : 0.32), RUN.sprint);
      });
      ends.push(() => (ended === 'shot' ? (this.land = shoot(s, t, D, trip.reb ? [trip.reb.side, trip.reb.seat] : null)) : foul(t, [s.x, s.y])));
    } else if (ended === 'shot') {
      if (trip.shots.length > 1 && D > 4) {
        // the first one missed, and they got it back
        const [one, two] = trip.shots, back = two.zone === 'rim' ? 1.35 + (one.seat === two.seat ? far([one.x, one.y], [two.x, two.y]) / 11 : 0) : Math.min(4.2, D * 0.35), m = D - back, get = two.zone === 'rim' || trip.reb?.side !== off ? two.seat : trip.reb.seat, t1 = m - air(one.zone), t2 = D - air(two.zone);
        if (two.seat !== one.seat) fixed[two.seat] = two.zone === 'rim' ? [Math.sign(two.x || 1) * 8, 6] : [two.x * 1.03, two.y + 0.5];
        first = play(one, trip.how, t1, null);
        ends.push(() => {
          // near where the second one goes up, when it is his own
          const land = two.zone === 'rim' ? G([two.x * 1.3, two.y + 1]) : get === two.seat ? mix(G([two.x, two.y]), rim, 0.4) : falls(one);
          shoot(one, t1, m, [off, get]);
          this.shots[0].land = land;
          cues.push({ t: m, do: 'loose', till: m + 0.45, from: rim, to: [off, get] }, { t: m + 0.45, do: 'held', by: [off, get] });
          has = get;
          // somebody else than the shooter goes for it before the shot is up: he may be on the far side of the lane
          path(off, get, get === one.seat ? t1 + 0.1 : t1 - 0.6, m + 0.45, land, { stop: true, till: m + 0.55 });
          if (get !== two.seat) {
            pass(t2 - 0.95, t2 - 0.45, two.seat);
            path(off, two.seat, m, t2 - 0.45, G([two.x, two.y]), { stop: true, till: t2 + 0.2 });
          } else if (two.zone !== 'rim') go(off, get, m + 0.5, t2, land, RUN.walk);
          // under the rim he goes straight back up, before the crowd pushes him out
          if (get === two.seat) path(off, get, Math.max(m + 0.5, t2 - (two.zone === 'rim' ? 9 : 1.4)), t2, G([two.x, two.y]), { stop: true });
          this.land = shoot(two, t2, D, trip.reb && two.zone !== 'rim' && trip.reb.side === off ? null : trip.reb ? [trip.reb.side, trip.reb.seat] : null);
        });
      } else {
        const t = D - air(last.zone);
        first = play(last, trip.how, t, trip.pass);
        ends.push(() => (this.land = shoot(last, t, D, trip.reb ? [trip.reb.side, trip.reb.seat] : null)));
      }
      ends.push(() => {
        if (trip.block === null) return;
        // it never gets there
        const c = cues[cues.length - 1], s = this.shots[this.shots.length - 1];
        if (c.do === 'shot') c.at = mix(s.at, rim, s.zone === 'rim' ? 0.35 : 0.2);
        path(def, trip.block, s.t - 0.9, s.t + 0.08, toward(s.at, rim, 2.6), { stop: true, till: s.t + 0.5 });
      });
    } else if (ended === 'line') {
      const { seat, of } = trip.line!, t = Math.max(0.6, D - (of - 1) * 1.5 - 2.6), post = seat > 2 && rng() < 0.5;
      first = play({ seat, zone: 'rim', made: true, x: coin() * (1.5 + rng() * 4), y: 3 + rng() * 3 }, post ? 'post' : 'drive', t, null);
      ends.push(() => foul(t));
    } else if (ended === 'lost') {
      const k = trip.lost!, goes = !trip.away && rng() < 0.6, at: Pt = [coin() * 6, 13];
      start = begin(D, 2.2);
      first = k;
      fixed[k] = k > 2 ? [coin() * 8, 13] : arc(coin(), 1.4, 0, 25.5);
      if (goes) plays.push(() => path(off, k, D - 1.4, D - 0.15, G(at), { stop: true }));
      ends.push(() => {
        if (trip.steal !== null) {
          const mine = trip.guard.indexOf(trip.steal) === k;
          // out of his hands, or out of the air on its way to the man the thief guards
          if (mine) cues.push({ t: D - 0.3, do: 'loose', till: D, from: null, to: [def, trip.steal] });
          else {
            const to = trip.guard.indexOf(trip.steal);
            cues.push({ t: D - 0.5, do: 'pass', till: D, by: [off, k], to: [def, trip.steal] });
            go(def, trip.steal, D - 0.85, D, () => mix(this.men[off][to].at, this.men[off][k].at, 0.38), RUN.top);
          }
          if (mine) go(def, trip.steal, D - 0.7, D, () => toward(this.men[off][k].at, rim, 2), RUN.sprint);
        } else if (trip.away) {
          const c = fixed[k]!, out: Pt = [Math.sign(c[0] || 1) * 27, clamp(c[1] - 6, 2, 30)];
          cues.push({ t: D - 0.75, do: 'loose', till: D, from: null, to: G(out) });
        } else this.whistle = D - 0.15;
      });
    }
    const foul = (t: number, _at?: Pt) => {
      const { seat, of, made } = trip.line!;
      this.whistle = t;
      for (let j = 0; j < of; j++) {
        const end = D - (of - 1 - j) * 1.5;
        cues.push({ t: end - 0.65, do: 'shot', till: end, by: [off, seat], at: rim, made: trip.reb ? j >= of - made - 1 && j < of - 1 : j < made });
        if (j < of - 1) cues.push({ t: end, do: 'loose', till: end + 0.6, from: rim, to: [off, seat] }, { t: end + 0.6, do: 'held', by: [off, seat] });
      }
      this.land = G([coin() * 6, 5]);
    };
    const closestTo = (side: Side, p: Pt) => this.men[side].reduce((b, m, k) => (far(m.at, p) < far(this.men[side][b].at, p) ? k : b), 0);

    /* where the others wait */
    const inside = trip.attack === 'inside' || trip.attack === 'glass', style = SPOTS[trip.attack === 'threes' || trip.attack === 'iso' || trip.attack === 'move' ? 'five' : inside ? 'two' : 'four'], flip = coin(), taken = fixed.filter((p): p is Pt => !!p), slots: Pt[] = [];
    // the shooter needs room where he shoots
    if (last && ended === 'shot') taken.push([last.x, last.y]);
    for (const k of [0, 1, 2, 3, 4]) {
      if (fixed[k]) slots[k] = fixed[k]!;
      else {
        const l = [...style[k].map((p): Pt => [p[0] * flip, p[1]]), ...(k > 2 ? [BLOCK, over(BLOCK), ELBOW] : []), ...ANY], room = (p: Pt) => Math.min(99, ...taken.map((q) => far(p, q)));
        slots[k] = l.find((p) => room(p) > 11.5) ?? [...l].sort((a, b) => room(b) - room(a))[0];
        taken.push(slots[k]);
      }
    }
    this.base = slots.map((p) => [[-1, p]]);
    // no two in one lane: from left to right as they will stand
    const line = [0, 1, 2, 3, 4].filter((k) => k !== brings).sort((a, b) => slots[a][0] - slots[b][0]);
    this.lane = [0, 0, 0, 0, 0];
    line.forEach((k, n) => (this.lane[k] = [-20, -10, 10, 20][n]));
    this.lane[brings] = clamp(slots[brings][0] * 0.3, -4, 4);
    if (slots[brings][0] > 14) this.lane[brings] = 3;
    /* the pick and roll first: he has the ball, the other one comes up to screen for him and rolls */
    const a = start - Math.min(opens, start - set), open = opens > 0 && start - a > 0.6, runs = open ? trip.star : first;
    if (open) {
      const { star, roll } = trip, T = (x: number) => a + ((start - a) * x) / OPENS, f = fixed[star], lean = f ? Math.PI / 2 - Math.atan2(Math.max(1, f[1]), f[0]) : 0, side = f ? Math.sign(f[0]) || 1 : coin();
      // near the place he shoots from later, when the ball comes back to him
      const from = f ? arc(f[0], Math.max(1, f[1]), Math.sign(lean) * Math.min(0.75, Math.abs(lean)), 25.5) : arc(side, 3, 0, 25.5), goal: Pt = f && first === star ? f : f ? arc(f[0], Math.max(1, f[1]), Math.sign(lean) * Math.min(0.35, Math.abs(lean)), 21) : [-from[0] * 0.5, 18.5];
      this.base[star] = [[-1, from], [start, slots[star]]];
      if (brings === star) this.lane[star] = clamp(from[0] * 0.3, -4, 4);
      pick(roll, T(0.6), T(1), from, goal, star);
      // he waits a few steps away from where he will screen
      this.base[roll] = [[-1, [from[0] + (goal[0] > from[0] ? 9 : -9), Math.max(17, from[1] - 6)]], [start, slots[roll]]];
      path(off, star, T(0.65), T(1.4), G(goal), { via: G(mix(mix(from, goal, 0.5), TOP, 0.25)), stop: true, till: start });
      go(off, roll, T(1), Math.max(start, T(1) + 0.9), G(fixed[roll] ?? [Math.sign(goal[0] || side) * 3, 6]), RUN.up);
    }
    /* before the play: nobody waits for the ball standing still */
    const room = (open ? a - 0.4 : start) - set, moving = [0, 1, 2, 3, 4].filter((k) => !fixed[k] && k !== brings && !(open && (k === trip.star || k === trip.roll))).sort(() => rng() - 0.5);
    if (!quick && moving.length > 1 && room > 1.6) {
      // one cuts through the lane to where the other was, who comes up to his place
      const [a, b] = moving, t = up - 0.2 + rng() * Math.min(2.5, room - 1.4), A = slots[a], B = slots[b];
      this.base[a] = [[-1, B], [t, A]];
      this.base[b] = [[-1, A], [t + 0.45, B]];
      if (Math.sign(A[0]) !== Math.sign(B[0])) go(off, a, t, t + 0.75, G([B[0] * 0.3, 6]), RUN.up);
    }
    if (!quick && moving.length && room > 3.4) {
      // and one goes to the basket and back out
      const k = moving[moving.length - 1], t = up + 2.3 + rng() * (room - 3);
      if (Math.hypot(...slots[k]) > 14) go(off, k, t, t + 0.85, G([slots[k][0] * 0.3, 7]), RUN.up);
    }
    /* the ball goes round until the play begins */
    const at = (k: number, t: number) => this.slot(k, t), n = quick ? 0 : clamp(Math.floor(Math.max(0, room) / (trip.attack === 'move' ? 1.4 : 2.3)), 0, trip.attack === 'move' ? 6 : trip.attack === 'iso' ? 1 : 3);
    for (let j = 0; j < n; j++) {
      const t = set + (room * (j + 0.55 + rng() * 0.35)) / (n + 1), l = [0, 1, 2, 3, 4].filter((k) => k !== has && (j < n - 1 || k !== runs) && far(at(k, t), at(has, t)) < 32 && Math.hypot(...at(k, t)) > 11), to = any(l);
      if (to !== undefined && !this.orders[off][to].some((o) => t > o.from - 0.5 && t < o.till)) pass(t - 0.2 - far(at(to, t), at(has, t)) / 60, t, to);
    }
    if (open) pass(a - 0.4, a, trip.star);
    if (!quick) pass(start - 0.45, start, first);
    const had = this.orders[off].map((l) => l.length);
    for (const f of [...plays, ...ends]) f();
    this.marks = quick || D > 3 ? this.drawn(open ? a - 0.45 : start - 0.5, had) : [];
    if (open) this.marks.push({ kind: 'cut', by: [off, trip.roll], from: a + ((start - a) * 1.05) / OPENS, till: Math.max(start, a + 1.4), to: G(fixed[trip.roll] ?? [Math.sign(slots[trip.roll][0] || 1) * 3, 6]) });
    this.now = { ball: this.ball().at, by: this.holder() };
    if (placed)
      for (const s of [off, def])
        this.men[s].forEach((m, k) => {
          m.at = s === off ? G(D < 3 && last?.seat === k && ended === 'shot' ? [last.x, last.y] : slots[k]) : toward(this.men[off][Math.max(0, trip.guard.indexOf(k))].at, rim, 5);
          m.v = [0, 0];
        });
  }
  /** What of the orders and of the ball's way a coach would draw, from there on; the orders after the first `had` of each are the play itself. */
  private drawn(since: number, had: number[]): Mark[] {
    const { off, line } = this.trip!, out: Mark[] = [];
    this.orders[off].forEach((l, k) => l.forEach((o, n) => {
      // he is under way already when the play begins, or picks a ball up: nothing to draw
      if (o.by === undefined || (n < had[k] && o.from < since) || typeof o.to === 'function' || (line && o.from > this.whistle)) return;
      const has = this.holder((o.from + o.by) / 2);
      out.push({ kind: has?.[0] === off && has[1] === k ? 'ball' : 'cut', by: [off, k], from: o.from, till: o.by, to: o.to, via: o.via });
    }));
    for (const c of this.cues) {
      if (c.t < since || c.do === 'held' || c.do === 'loose') continue;
      if (c.do === 'pass') out.push({ kind: 'pass', by: c.by, from: c.t, till: c.till, to: c.to });
      else if (!line) out.push({ kind: 'shot', by: c.by, from: c.t, till: c.till, to: c.at });
    }
    for (const p of this.picks) if (p.from >= since) out.push({ kind: 'screen', by: [off, p.seat], from: p.from, till: p.till, to: place(off, 0, 0) });
    return out;
  }
  /** Who has the ball after that trip, when it is still in play. */
  private first(after: Trip, off: Side): { seat: number; soon?: boolean } | null {
    if (after.steal !== null && after.off !== off) return { seat: after.steal, soon: true };
    if (after.reb && after.reb.side === off) return { seat: after.reb.seat };
    return null;
  }
  /** Out of nowhere: after a time-out, a break, or a part of the game nobody watched. */
  private stand(off: Side) {
    const x = [0, 15, -15, 8, -8], back = [66, 57, 55, 50, 47];
    for (const s of [0, 1] as const) this.men[s].forEach((m, k) => ((m.at = place(off, x[k], s === off ? back[k] : back[k] - 16)), (m.v = [0, 0])));
  }

  /* ------------------------------ where the ball is ------------------------------ */
  /** To that second as fast as it can be worked out, for a camera that comes later. Back it only goes to a new beginning. */
  jump(t: number) {
    if (t > this.t) this.step(t, 0.08);
    else this.t = t;
  }
  step(to: number, most = 0.05) {
    for (let left = to - this.t; left > 1e-6; ) {
      const dt = Math.min(most, left);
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
    const k = clamp((this.t - c.t) / Math.max(0.01, c.till - c.t), 0, 1);
    if (c.do === 'pass') return { at: mix(hand(c.by), hand(c.to), k), high: Math.sin(k * Math.PI) * (c.high ?? 0.25), by: null };
    if (c.do === 'shot') return { at: mix(hand(c.by), c.at, k), high: Math.sin(k * Math.PI * 0.86), by: null };
    const from = c.from ?? of(this.lastHolder()), end = isWho(c.to) ? hand(c.to) : c.to;
    return { at: mix(from, end, k), high: Math.sin(k * Math.PI) * 0.3, by: null };
  }
  private lastHolder(): Who {
    let w: Who = [this.trip!.off, 0];
    for (const x of this.cues) if (x.t <= this.t && x.do === 'held') w = x.by;
    return w;
  }

  /* ------------------------------ where each of them wants to be ------------------------------ */
  private slot(seat: number, t: number): Pt {
    let p = this.base[seat]?.[0]?.[1] ?? TOP;
    for (const [from, to] of this.base[seat] ?? []) if (from <= t) p = to;
    return p;
  }
  /** What he has to do right now, if there is something. */
  private ordered(side: Side, seat: number, t: number): Want | null {
    let o: Order | null = null;
    for (const x of this.orders[side][seat] ?? []) if (x.from <= t && t < x.till) o = x;
    if (!o) return null;
    const to = typeof o.to === 'function' ? o.to() : o.to;
    if (o.by === undefined) return { to, fast: o.fast };
    const a = (o.start ??= [...this.men[side][seat].at] as Pt), u = clamp((t + 0.12 - o.from) / (o.by - o.from), 0, 1), k = o.stop ? u * u * (3 - 2 * u) : u ** 1.5;
    return { to: o.via ? mix(mix(a, o.via, k), mix(o.via, to, k), k) : mix(a, to, k), fast: o.fast, sure: true };
  }
  /** The last shot that is on its way or just came down. */
  private shot(t: number) {
    return this.shots.find((s) => t >= s.t && t < s.end + 0.5);
  }
  private want(side: Side, seat: number, t: number): Want {
    const off = this.trip!.off;
    // he sees it a moment later than it happens
    if (t < this.late[side][seat] && !this.orders[side][seat].some((o) => o.from <= t)) return { to: mix(this.men[side][seat].at, this.land, 0.12), fast: RUN.walk };
    return side === off ? this.attack(seat, t) : this.defend(seat, t);
  }
  private attack(seat: number, t: number): Want {
    const x = this.trip!, off = x.off, me = this.men[off][seat].at, G = (p: Pt) => place(off, p[0], p[1]), rim = G([0, 0]), out = Math.abs(me[0] - rim[0]), w = this.now.by, mine = !!w && w[0] === off && w[1] === seat;
    if (t >= this.whistle && x.line) {
      if (seat === x.line.seat) return { to: G(LINE), fast: RUN.jog };
      const l = [0, 1, 2, 3, 4].filter((k) => k !== x.line!.seat).reverse(), n = l.indexOf(seat);
      return { to: G(n < 2 ? [n ? 8 : -8, 5.5] : [n === 2 ? -11 : 11, 25]), fast: RUN.jog };
    }
    const o = this.ordered(off, seat, t);
    if (o) return o;
    const shot = this.shot(t);
    if (shot) {
      if (shot.get?.[0] === off && shot.get[1] === seat) return { to: shot.land, fast: RUN.up };
      // the big men go after it, the guards get back
      if (seat > 2 && seat !== shot.seat) return { to: toward(shot.land, me, 3), fast: RUN.up };
      if (seat < 2 && t > shot.t + 0.3) return { to: G([this.lane[seat] * 0.5, Math.max(30, out + 4)]), fast: RUN.jog };
      if (seat === shot.seat) return { to: shot.zone === 'rim' ? toward(me, G([0, -3]), 1) : me, fast: RUN.walk };
    }
    const slot = this.slot(seat, t);
    if (t < this.up + 1.5 && out > 40) {
      // up the floor in his lane, a little to the side of the straight line
      const far0 = out - 24, fast = clamp(far0 / Math.max(0.4, this.up - t), RUN.jog + 1, RUN.sprint) * this.pace[seat];
      return { to: G([this.lane[seat], Math.max(24, out - 16)]), fast: mine ? Math.max(fast, clamp((out - 26) / Math.max(0.3, this.up - t), 10, RUN.sprint)) : fast };
    }
    const p = this.wander[seat], sway: Pt = mine ? [Math.sin(t * 1.5 + p) * 1.6, Math.cos(t * 1.1 + p) * 0.7] : [Math.sin(t * 0.8 + p) * 1.1, Math.cos(t * 0.6 + p * 2) * 0.9];
    return { to: G([slot[0] + sway[0], slot[1] + sway[1]]), fast: t < this.up + 0.6 ? RUN.up * this.pace[seat] : RUN.jog + 2 };
  }
  /** Whose man he is now: his own, or after a screen the other one's when they switch. */
  private onto(seat: number, t: number): number {
    const x = this.trip!, own = Math.max(0, x.guard.indexOf(seat)), pick = x.defense === 'switch' ? this.picks.find((p) => t > p.from + 0.3) : undefined, ball = pick && this.holder(pick.from);
    if (!pick || !ball || ball[0] !== x.off || ball[1] === pick.seat) return own;
    return own === pick.seat ? ball[1] : own === ball[1] ? pick.seat : own;
  }
  private defend(seat: number, t: number): Want {
    const x = this.trip!, off = x.off, def = (1 - off) as Side, rim = place(off, 0, 0), my = this.men[def][seat].at, his = this.onto(seat, t), man = this.men[off][his], w = this.now.by, ball = this.now.ball, plan = SAG[x.defense];
    if (t >= this.whistle && x.line) return { to: place(off, seat === 4 ? 8 : seat === 3 ? -8 : (seat - 1) * 12, seat > 2 ? 1.5 : 28), fast: RUN.jog };
    // where he saw him a moment ago
    const a: Pt = [man.at[0] - man.v[0] * 0.2, man.at[1] - man.v[1] * 0.2], d = Math.max(0.5, far(a, rim)), out = Math.abs(a[0] - rim[0]), mine = Math.abs(my[0] - rim[0]), has = !!w && w[0] === off && w[1] === his;
    const o = this.ordered(def, seat, t);
    if (o) return o;
    // still on the way back: to his own place first, and there he waits for his man
    if (!this.near && t < this.up + 2 && (out > 36 || (Math.abs(ball[0] - rim[0]) > 38 && out > 27))) {
      const deep = Math.min([28, 21, 18, 11, 6.5][his], Math.max(4, out - 5)), hurry = x.defense === 'breaks' || mine > out - 4;
      return { to: place(off, this.lane[his] * (his > 2 ? 0.6 : 0.75), deep), fast: mine > deep + 4 ? (hurry ? RUN.sprint : RUN.up) : RUN.jog };
    }
    const shot = this.shot(t), next = this.shots.find((s) => t < s.t && t > s.t - 0.75);
    if (next && next.seat === his) {
      // a hand in his face, or a step too late
      const gap = next.zone === 'rim' ? (next.made ? 2.8 : 2.2) : next.made ? 4.6 : 2.8;
      return { to: toward(man.at, rim, Math.min(gap, d * 0.6)), fast: next.made ? RUN.up : RUN.sprint };
    }
    if (shot) {
      if (shot.get?.[0] === def && shot.get[1] === seat) return { to: shot.land, fast: RUN.sprint };
      if (shot.seat === his && t < shot.t + 0.35) return { to: toward(man.at, rim, 2.2), fast: RUN.jog };
      // first his man, then the ball: between the two of them, with his back to him
      if (far(man.at, rim) < 24) return { to: toward(man.at, shot.land, Math.min(2.8, far(man.at, shot.land) * 0.5)), fast: RUN.up };
      return { to: toward(my, shot.land, 2), fast: RUN.jog };
    }
    // nobody goes out to him: his man waits in the lane, and comes a step closer only when he has the ball
    if (x.left === his && d > 7) return { to: has ? toward(rim, a, Math.min(d * 0.45, 9)) : mix(toward(rim, a, Math.min(d * 0.25, 5)), ball, 0.12), fast: RUN.up };
    // a zone guards places, and leans to the ball; the nearest of them steps out to it
    const spots = ZONE[x.defense];
    if (spots && !x.chased.includes(his)) {
      const zone = [0, 1, 2, 3, 4].filter((k) => !x.chased.includes(x.guard.indexOf(k))), n = zone.indexOf(seat), at = (i: number): Pt => mix(place(off, (off ? -1 : 1) * spots[i][0], spots[i][1]), ball, 0.2), lead = w?.[0] === off && !x.chased.includes(w[1]) ? spots.map((_, i) => far(at(i), ball)) : [];
      if (n >= 0 && n < spots.length) return lead.length && lead[n] === Math.min(...lead) ? { to: toward(ball, rim, Math.min(5.5, far(ball, rim) * 0.5)), fast: 18 } : { to: at(n), fast: RUN.up };
    }
    if (has) {
      const stuck = this.picks.some((p) => t > p.from && t < p.till + 0.3 && p.seat !== his && far(this.men[off][p.seat].at, my) < 4.2);
      return { to: toward(a, rim, Math.min(d < 13 ? 2.6 : plan.gap, d * 0.5)), fast: stuck ? 7 : 18 };
    }
    // the big man whose own sets the screen waits a step below it
    const pick = this.picks.find((p) => p.seat === his && t > p.from - 0.3 && t < p.till + 0.5);
    if (pick && w) return { to: toward(mix(this.men[w[0]][w[1]].at, a, 0.5), rim, x.defense === 'threes' || x.defense === 'switch' ? 4 : x.defense === 'drop' ? 15 : 8), fast: RUN.up };
    // one man follows him wherever he goes
    if (x.chased.includes(his)) return { to: toward(a, mix(ball, rim, 0.4), Math.min(3, d * 0.5)), fast: 18 };
    // two men at the ball: the nearest of the others comes too; when they scramble, whoever has it
    const two = x.defense === 'scramble' ? (w?.[0] === off ? w[1] : -1) : x.trapped;
    if (two >= 0 && w?.[0] === off && w[1] === two && t > this.up - (x.trapped >= 0 ? 1 : 0)) {
      const s = this.men[off][two].at, l = this.men[def].map((m, k) => (x.guard.indexOf(k) === two ? Infinity : far(m.at, s))), second = l.indexOf(Math.min(...l));
      if (second === seat && l[second] < 26) return { to: toward(s, mix(rim, a, 0.35), 3.4), fast: RUN.up };
    }
    // the ball, his man and he: the farther the ball, the deeper he stands; when it is in the lane he comes a step closer
    const away = far(a, ball), deep = far(ball, rim) < 15 && w?.[0] === off ? (x.defense === 'threes' ? 0.06 : 0.16) : 0, k = Math.min(0.74, Math.max(3.6 / d, plan.rim * (away > 25 ? 1.3 : 0.75) + deep)), p = mix(a, rim, k), near = mix(p, ball, away > 14 ? plan.ball + deep * 0.4 : 0);
    return { to: near, fast: far(my, near) > 7 ? 19 : RUN.up };
  }

  /* ------------------------------ how they get there ------------------------------ */
  /** Away from whoever is too close: a man who has to be somewhere on the second hardly gives way. */
  private room(i: number, t: number, sure: boolean): Pt {
    const off = this.trip!.off, me = this.men[i < 5 ? 0 : 1][i % 5].at, pick = (n: number) => n < 5 === (off === 0) && this.picks.some((p) => p.seat === n % 5 && t > p.from - 0.4 && t < p.till + 0.2);
    let x = 0, y = 0;
    for (let j = 0; j < 10; j++) {
      if (j === i) continue;
      const p = this.men[j < 5 ? 0 : 1][j % 5].at, d = Math.hypot(me[0] - p[0], me[1] - p[1]), gap = i < 5 !== j < 5 ? 3 : pick(i) || pick(j) ? 2.6 : 5.5;
      if (d >= gap) continue;
      const k = ((gap - d) * (sure ? 0.4 : 4.5)) / Math.max(0.3, d);
      x += (me[0] - p[0] || (i - j) * 0.1) * k;
      y += (me[1] - p[1] || (j - i) * 0.1) * k;
    }
    const all = Math.hypot(x, y), most = Math.min(1, 9 / Math.max(0.01, all));
    return [x * most, y * most];
  }
  private move(t: number, dt: number) {
    if (!this.trip) return;
    const off = this.trip.off;
    this.now = { ball: this.ball().at, by: this.holder(t) };
    // the defense looks at where the others are, so they come first
    for (const s of [off, (1 - off) as Side])
      this.men[s].forEach((m, k) => {
        const w = this.want(s, k, t), d = far(m.at, w.to), dx = d < 1e-6 ? 0 : (w.to[0] - m.at[0]) / d, dy = d < 1e-6 ? 0 : (w.to[1] - m.at[1]) / d;
        // no faster than he can still stop there; and nobody runs through anybody
        const v = w.sure ? Math.min(w.fast, d / 0.12) : d < 0.35 ? 0 : Math.min(w.fast, Math.sqrt(2 * BRAKE * 0.7 * (d - 0.3))), [px, py] = this.room(s * 5 + k, t, !!w.sure), cx = dx * v + px - m.v[0], cy = dy * v + py - m.v[1], c = Math.hypot(cx, cy), slows = m.v[0] * cx + m.v[1] * cy < 0, most = (w.sure ? SHARP : slows ? BRAKE : GO) * dt, e = c > most ? most / c : 1;
        m.v = [m.v[0] + cx * e, m.v[1] + cy * e];
        m.at = [m.at[0] + m.v[0] * dt, m.at[1] + m.v[1] * dt];
      });
    for (const m of [...this.men[0], ...this.men[1]]) m.at = [clamp(m.at[0], -1, FLOOR.long + 1), clamp(m.at[1], 0, FLOOR.wide)];
  }
}
