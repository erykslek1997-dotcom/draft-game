import type { Pt } from './planFloor';

/** One of the ten faces on the live floor, in pixels. `front`: he has it, or his team has. */
export interface Face {
  key: string;
  at: Pt;
}
/** So long (ms) a face takes to give way to another one, and the ball to change hands on the screen. */
const GIVES = 85, HANDS = 26;
/**
 * Faces that don't cover each other. Each gives way over some frames, and a ball goes from hand to hand (2026-12-30, the user: "czasem są
 * dziwne przeskoki w animacji"): before, two that crossed changed sides in one frame, some 2,000 times a game.
 */
export class Faces {
  private aside = new Map<string, Pt>();
  private ball: Pt | null = null;
  /** Everybody is somewhere else now. */
  reset() {
    this.aside.clear();
    this.ball = null;
  }
  /** Moves them apart, `r` being how big a face is; the first five give way to the others. */
  place(l: Face[], r: number, ms: number) {
    const raw = l.map((p) => p.at), want = l.map((p): Pt => {
      const o = this.aside.get(p.key) ?? [0, 0];
      return [p.at[0] + o[0] * 0.5, p.at[1] + o[1] * 0.5];
    });
    for (let n = 0; n < 3; n++)
      for (let a = 0; a < l.length; a++)
        for (let b = a + 1; b < l.length; b++) {
          const p = want[a], q = want[b], dx = p[0] - q[0] || 0.01, dy = p[1] - q[1], d = Math.hypot(dx, dy), gap = 1.86 * r - d;
          if (gap <= 0) continue;
          const k = a < 5 && b >= 5 ? 1 : 0.5;
          want[a] = [p[0] + (dx / d) * gap * k, p[1] + (dy / d) * gap * k];
          want[b] = [q[0] - (dx / d) * gap * (1 - k), q[1] - (dy / d) * gap * (1 - k)];
        }
    const u = 1 - Math.exp(-ms / GIVES), had = this.aside.size > 0;
    l.forEach((p, i) => {
      const o = this.aside.get(p.key), w: Pt = [want[i][0] - raw[i][0], want[i][1] - raw[i][1]], now: Pt = !had ? w : o ? [o[0] + (w[0] - o[0]) * u, o[1] + (w[1] - o[1]) * u] : [w[0] * u, w[1] * u];
      this.aside.set(p.key, now);
      p.at = [raw[i][0] + now[0], raw[i][1] + now[1]];
    });
  }
  /** Where the ball is drawn: in his hand towards the basket, or on its way. */
  hold(to: Pt, ms: number): Pt {
    const u = 1 - Math.exp(-ms / HANDS);
    return (this.ball = this.ball ? [this.ball[0] + (to[0] - this.ball[0]) * u, this.ball[1] + (to[1] - this.ball[1]) * u] : to);
  }
  /** At his side, towards the basket: it goes round him, never through him. */
  static hand(him: Pt, rim: Pt, r: number): Pt {
    const dx = rim[0] - him[0], dy = rim[1] - him[1], d = Math.max(r * 1.5, Math.hypot(dx, dy));
    return [him[0] + (dx / d) * r * 0.95, him[1] + (dy / d) * r * 0.75 + r * 0.3];
  }
}
