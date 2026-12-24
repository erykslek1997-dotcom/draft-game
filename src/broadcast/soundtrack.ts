import type { BuiltPlay, Lab } from './stage';

/** One sound of a drawn play, at the moment the picture makes it. */
export interface Cue {
  t: number;
  k: 'bounce' | 'catch' | 'swish' | 'rim' | 'slam' | 'block' | 'steal' | 'squeak';
  /** How loud, 1 the usual. */
  v: number;
}

/** The ball meets the floor this far into one bounce of a dribble (`beat` in dribbles.js). */
const FLOOR = 0.46;
const ON_FLOOR = 7;

/** Every sound of a play, read off what is drawn: where the ball is and how the men move. */
export function soundtrack(play: BuiltPlay, lab: Pick<Lab, 'dropAt'>): Cue[] {
  const out: Cue[] = [];
  const add = (t: number, k: Cue['k'], v = 1) => out.push({ t, k, v });
  const blocked = (t: number) => play.ev.some((e) => e[1].t === 'BLOCK' && Math.abs(e[0] - t) < 0.12);
  play.ball.forEach((s, i) => {
    const [k, a, b, from, to] = s as [string, number, number, unknown, unknown];
    const next = play.ball[i + 1]?.[0];
    if (k === 'bt' && typeof from === 'string') {
      const man = play.men[from as keyof BuiltPlay['men']];
      const step = 0.06;
      let was = -1;
      for (let t = Math.max(0, a); t < Math.min(b, play.T); t += step) {
        const u = man.pose(t).beat?.u ?? -1;
        if (was >= 0 && was < FLOOR && u >= FLOOR) add(t - (step * (u - FLOOR)) / (u - was), 'bounce');
        was = u;
      }
    } else if (k === 'pass' || k === 'in') {
      if (Array.isArray(to)) {
        if (to[2] <= ON_FLOOR) add(b, 'bounce', 1.1);
      } else if (!blocked(b)) add(b, 'catch', k === 'in' ? 1.2 : 1);
    } else if (k === 'shot' && next !== 'net' && !blocked(b)) add(b, 'rim');
    else if (k === 'net') {
      const dunk = play.ev.some((e) => e[1].t === 'SLAM' && Math.abs(e[0] - a) < 0.12);
      add(a, dunk ? 'slam' : 'swish', play.ball[i - 1]?.[0] === 'shot' ? 1 : 0.7);
      // it drops through and bounces until somebody has it or the play is over
      let up = false;
      let z0 = lab.dropAt(0);
      for (let x = 0.02, n = 0; x < Math.min(b, play.out + 0.6) - a && n < 4; x += 0.02) {
        const z = lab.dropAt(x);
        if (z > z0 && !up) add(a + x, 'bounce', 0.8 / ++n);
        up = z > z0;
        z0 = z;
      }
    }
  });
  for (const [t, e] of play.ev) if (e.t === 'BLOCK') add(t, e.stl ? 'steal' : 'block');
  // shoes: somebody running stops or turns sharply. The sharpest ones, never two at once
  const turns: Cue[] = [];
  for (const man of Object.values(play.men)) {
    let p = man.spot(0.12);
    let q = man.spot(0.24);
    for (let t = 0.24; t < play.out; t += 0.12) {
      const r = man.spot(t + 0.12);
      const v0 = [(q[0] - p[0]) / 0.12, (q[1] - p[1]) / 0.12];
      const v1 = [(r[0] - q[0]) / 0.12, (r[1] - q[1]) / 0.12];
      const sharp = Math.hypot(v1[0] - v0[0], v1[1] - v0[1]);
      if (Math.hypot(v0[0], v0[1]) > 80 && sharp > 85) turns.push({ t, k: 'squeak', v: Math.min(1.3, sharp / 130) });
      p = q;
      q = r;
    }
  }
  const kept: Cue[] = [];
  for (const c of turns.sort((x, y) => y.v - x.v || x.t - y.t)) if (kept.length < play.out * 0.6 && kept.every((o) => Math.abs(o.t - c.t) > 0.6)) kept.push(c);
  return [...out, ...kept].filter((c) => c.t >= 0 && c.t <= play.T + 0.9).sort((x, y) => x.t - y.t);
}
