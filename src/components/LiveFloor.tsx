import { useEffect, useMemo, useRef, useState } from 'react';
import { headshotUrl } from '../data/headshots';
import type { Clock, Plan, Side, State } from '../engine/planGame';
import { cx } from '../night/ui';
import { FLOOR, place, tripOf, type Pt, type Trip } from './planFloor';
import { Faces } from './floorFaces';
import { isWho, Sim, type Mark } from './planMoves';
import { aimOf, SAID, ZONES } from './PlanMap';
import { usIn, type Rival } from './PlanPieces';
import { shotsOf, type Shot, type Zone } from './planShots';
import { nameOf, timeOf } from './planWords';

type Live = NonNullable<State['live']>;
/** The scoreboard's clock and the trip it is on. It runs by itself, so nothing else is drawn again every second. */
export interface Board {
  c: Clock;
  say?: (text: string) => void;
  /** `from` and `to`: what the clock says when the trip begins and ends. `fresh`: everybody is somewhere new, after a time-out or a break. */
  trip?: { i: number; live: Live; parts: State['parts']; from: number; to: number; fresh: boolean };
  /** So many ms the men need for that trip: a few seconds on the clock with a whole play in them went by like lightning. The clock waits for it, once. */
  takes?: number;
}
/** From above, ten men with their faces, the ball, and a dot for every shot so far: full for a basket, empty for a miss. */
const EDGE = 1.6, CREAM = '#ECE6D7', GOLD = '#E5C06A', DARK = '#1A1714', RED = '#E0525A';
/** Faster than this nobody could follow them: only the dots stay. */
const SEEN = 24;
/**
 * At more than this they don't run faster still, they play a shorter trip: up the floor, one play, the shot (2026-12-27, the user:
 * "brakuje tego że gra przechodzi z jednej połowy na drugą"). Before, the beginning of the trip was left out, and with it the run.
 */
const FASTEST = 5;
/** So many of their seconds in one of yours is the most anybody can follow. */
const most = (speed: number) => (speed <= 6 ? 6 : speed <= 12 ? 8 : 14);
/** A drawn line comes in and goes away in so many ms: at a high speed the whole play is still there when the shot has gone up. */
const INK = { in: 100, stays: 250, out: 650 };
interface Ink {
  m: Mark;
  /** Where he was when it began, and where it goes. */
  a: Pt;
  b: Pt;
  born: number;
  done?: number;
}
interface Fx {
  at: Pt;
  born: number;
  text: string;
  colour: string;
  ring: boolean;
}
/** A dark team in a lighter shade: its rings have to be seen on a dark floor. */
function lit(hex: string): string {
  let c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  if (c.some(Number.isNaN)) return hex;
  for (let n = 0; n < 12 && 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] < 105; n++) c = c.map((v) => v + (255 - v) * 0.12 + 3);
  return `rgb(${c.map((v) => Math.min(255, Math.round(v))).join(', ')})`;
}
/** Many old players have only the plain grey head the league shows for a missing photo. Then his initials say more. */
function blank(im: HTMLImageElement): boolean {
  try {
    const c = document.createElement('canvas'), d = c.getContext('2d', { willReadFrequently: true })!;
    c.width = c.height = 10;
    d.drawImage(im, im.naturalWidth * 0.38, im.naturalHeight * 0.2, im.naturalWidth * 0.24, im.naturalHeight * 0.42, 0, 0, 10, 10);
    const p = d.getImageData(0, 0, 10, 10).data, l = Array.from({ length: 100 }, (_, i) => p[4 * i + 1]), mean = l.reduce((a, b) => a + b, 0) / 100;
    return Array.from({ length: 100 }, (_, i) => Math.abs(p[4 * i] - p[4 * i + 2])).every((v) => v < 24) && l.reduce((a, b) => a + (b - mean) ** 2, 0) / 100 < 60;
  } catch {
    // a photo from another site can't be looked into
    return false;
  }
}
/** What everybody should notice when a trip ends. */
function endOf(x: Trip): Omit<Fx, 'born'> | null {
  const rim = place(x.off, 0, 0), last = x.shots[x.shots.length - 1], colour = (s: Side) => (s ? RED : '#7FD69E');
  if (x.line) return { at: rim, text: `${x.line.made}/${x.line.of}`, colour: x.line.made ? colour(x.off) : CREAM, ring: x.line.made > 0 };
  if (x.lost !== null) return { at: place(x.off, 0, 14), text: x.steal !== null ? 'Steal' : 'Turnover', colour: colour((1 - x.off) as Side), ring: false };
  if (!last) return null;
  if (x.block !== null) return { at: rim, text: 'Block', colour: colour((1 - x.off) as Side), ring: false };
  return last.made ? { at: rim, text: last.zone === 'three' ? '+3' : '+2', colour: colour(x.off), ring: true } : null;
}
export default function LiveFloor({ board, live, shots, upTo, rival, plan, seed, speed, still, arrows = true, bare }: { board: Board; live: Live; shots: Shot[]; upTo: number; rival: Rival; plan?: Plan; seed: string; speed: number; /** Nobody moves: only the shots. */ still?: boolean; /** The play is drawn while it runs. */ arrows?: boolean; /** Without the numbers under it. */ bare?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), [on, setOn] = useState<Shot | null>(null), seen = useMemo(() => shots.filter((s) => s.i < upTo), [shots, upTo]), look = useRef({ seen, speed, still, arrows, plan, upTo, on, stale: true });
  Object.assign(look.current, { seen, speed, still, arrows, plan, upTo, on, stale: true });
  useEffect(() => {
    const cv = canvas.current!, g = cv.getContext('2d')!, sim = new Sim(seed), back = document.createElement('canvas'), faces = new Map<string, HTMLImageElement>(), heads = new Map<string, HTMLCanvasElement>(), fx: Fx[] = [], spots = new Faces();
    let ink: Ink[] = [], drawn = new Set<Mark>(), last = 0;
    let raf = 0, w = 0, dpr = 1, now: Board['trip'], trip: Trip | null = null, left = -1, shown = 0, told = -1, dirty = true, here = false, all: { live?: Live; shots: Shot[] } = { shots: [] };
    const size = () => {
      const width = cv.clientWidth, r = Math.min(3, window.devicePixelRatio || 1);
      if (width === w && r === dpr) return;
      [w, dpr] = [width, r];
      cv.width = back.width = Math.round(w * r);
      cv.height = back.height = Math.round(((w * (FLOOR.wide + 2 * EDGE)) / (FLOOR.long + 2 * EDGE)) * r);
      heads.clear();
      look.current.stale = true;
    };
    const watch = new ResizeObserver(size);
    watch.observe(cv);
    size();
    const px = (ft: number) => (ft * w) / (FLOOR.long + 2 * EDGE), to = ([x, y]: Pt): Pt => [px(x + EDGE), px(y + EDGE)], big = () => Math.max(10, Math.min(18, w * 0.0275));
    /** The floor, the part of it your plan is about, and the shots. */
    const under = () => {
      const c = back.getContext('2d')!, l = look.current;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = DARK;
      c.fillRect(0, 0, w, back.height / dpr);
      for (const side of [0, 1] as const) {
        const aim = aimOf(l.plan, side), p = (x: number, y: number) => to(place(side, x, y)), path = (pts: Pt[]) => pts.forEach(([x, y], i) => (i ? c.lineTo(...p(x, y)) : c.moveTo(...p(x, y)))), b = -FLOOR.rim, arc = (from: number, till: number, r: number, y = 0): Pt[] => Array.from({ length: 33 }, (_, i) => ((a) => [r * Math.cos(a), y + r * Math.sin(a)] as Pt)(((from + ((till - from) * i) / 32) * Math.PI) / 180));
        const three: Pt[] = [[22, b], ...arc(22.1, 157.9, 23.75), [-22, b]];
        c.fillStyle = 'rgba(229, 192, 106, 0.12)';
        if (aim === 'rim') (c.beginPath(), path([[-8, b], [-8, 13.75], [8, 13.75], [8, b]]), c.fill());
        if (aim === 'three') (c.beginPath(), path([[25, b], ...arc(33.6, 146.4, 30), [-25, b]]), c.closePath(), path(three), c.closePath(), c.fill('evenodd'));
        c.strokeStyle = 'rgba(236, 230, 215, 0.26)';
        c.lineWidth = 1.2;
        for (const l1 of [three, [[-8, b], [-8, 13.75], [8, 13.75], [8, b]] as Pt[], arc(0, 180, 6, 13.75), [[-25, b], [25, b], [25, 41.75], [-25, 41.75], [-25, b]] as Pt[]]) (c.beginPath(), path(l1), c.stroke());
        c.strokeStyle = CREAM;
        c.lineWidth = 1.6;
        (c.beginPath(), path([[-3, -1.25], [3, -1.25]]), c.stroke(), c.beginPath(), c.arc(...p(0, 0), px(0.75), 0, 7), c.stroke());
      }
      c.strokeStyle = 'rgba(236, 230, 215, 0.26)';
      c.lineWidth = 1.2;
      (c.beginPath(), c.arc(...to([47, 25]), px(6), 0, 7), c.stroke());
      const r = Math.max(2.2, Math.min(3.6, w * 0.0056));
      for (const made of [false, true])
        for (const s of l.seen) {
          if (s.made !== made) continue;
          (c.beginPath(), c.arc(...to(place(s.side, s.x, s.y)), r, 0, 7));
          if (made) ((c.fillStyle = CREAM), c.fill());
          else ((c.strokeStyle = 'rgba(236, 230, 215, 0.45)'), (c.lineWidth = 1.2), c.stroke());
          if (s === l.on || s.i === l.upTo - 1) (c.beginPath(), c.arc(...to(place(s.side, s.x, s.y)), r + 3, 0, 7), (c.strokeStyle = GOLD), (c.lineWidth = 1.8), c.stroke());
        }
      l.stale = false;
    };
    /** His face in a ring of his team. */
    const head = (side: Side, k: number): HTMLCanvasElement => {
      const name = live.players[side][k].playerName, key = `${side}${name}`, src = headshotUrl(name);
      let im = src ? faces.get(src) : undefined;
      if (src && !im) {
        faces.set(src, (im = new Image()));
        im.onload = () => (heads.delete(key), (dirty = true));
        im.src = src;
      }
      const had = heads.get(key);
      if (had) return had;
      const r = big(), c = document.createElement('canvas'), d = c.getContext('2d')!, ring = side ? lit(rival.bg) : CREAM;
      c.width = c.height = Math.ceil((2 * r + 4) * dpr);
      d.setTransform(dpr, 0, 0, dpr, 0, 0);
      d.translate(r + 2, r + 2);
      (d.beginPath(), d.arc(0, 0, r + 1.4, 0, 7), (d.fillStyle = 'rgba(11, 13, 17, 0.75)'), d.fill());
      (d.beginPath(), d.arc(0, 0, r, 0, 7), (d.fillStyle = ring), d.fill());
      (d.save(), d.beginPath(), d.arc(0, 0, r - 2.2, 0, 7), d.clip(), (d.fillStyle = side ? rival.bg : '#8C8677'), d.fillRect(-r, -r, 2 * r, 2 * r));
      if (im?.complete && im.naturalWidth && !blank(im)) {
        // the head is in the middle of the picture, near the top
        const s = im.naturalHeight * 0.8, x = (im.naturalWidth - s) / 2;
        d.drawImage(im, x, im.naturalHeight * 0.02, s, s, -r + 1, -r + 1, 2 * r - 2, 2 * r - 2);
      } else if (!src || im?.complete) {
        d.font = `800 ${Math.round(r * 0.95)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
        d.textAlign = 'center';
        d.fillStyle = side ? rival.fg : DARK;
        d.fillText(name.split(' ').map((x) => x[0]).join('').slice(0, 2), 0, r * 0.34);
      }
      d.restore();
      heads.set(key, c);
      return c;
    };
    const draw = (t: number, men: boolean) => {
      const r = big();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(back, 0, 0);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (men && trip) {
        const by = sim.holder(), ball = sim.ball(), pts = ([(1 - trip.off) as Side, trip.off] as Side[]).flatMap((s) => sim.men[s].map((m, k) => ({ s, k, key: `${s}${trip!.men[s][k]}`, at: to(m.at) }))), ms = Math.min(100, t - last);
        last = t;
        // faces that don't cover each other: the defender gives way
        spots.place(pts, r, ms);
        if (look.current.arrows) lines(t, r);
        g.globalAlpha = Math.min(1, (t - shown) / 140);
        const top = pts.findIndex((p) => by && p.s === by[0] && p.k === by[1]);
        if (top >= 0) pts.push(...pts.splice(top, 1));
        for (const p of pts) {
          const c = head(p.s, trip.men[p.s][p.k]), [x, y] = [Math.max(r, Math.min(w - r, p.at[0])), Math.max(r, Math.min(cv.height / dpr - r, p.at[1]))];
          p.at = [x, y];
          g.drawImage(c, x - r - 2, y - r - 2, c.width / dpr, c.height / dpr);
        }
        const him = by && pts[pts.length - 1];
        if (him) {
          (g.beginPath(), g.arc(...him.at, r + 1.5, 0, 7), (g.strokeStyle = GOLD), (g.lineWidth = 2.4), g.stroke());
          // on the side where nobody guards him
          const name = nameOf(live.players[him.s][trip.men[him.s][him.k]]), high = cv.height / dpr, near = pts.filter((p) => p !== him && Math.abs(p.at[0] - him.at[0]) < 3 * r && Math.abs(p.at[1] - him.at[1]) < 3.4 * r), under = near.filter((p) => p.at[1] > him.at[1]).length, below = him.at[1] < r + 20 || (under <= near.length - under && him.at[1] + r + 17 < high);
          say(name, him.at[0], him.at[1] + (below ? r + 13 : -r - 6), '700 14px "Barlow Condensed", "Arial Narrow", sans-serif', CREAM);
        }
        const [bx, by0] = to(ball.at), hand = spots.hold(him ? Faces.hand(him.at, to(place(trip.off, 0, 0)), r) : [bx, by0], ms), size1 = Math.max(4, r * 0.4) * (1 + ball.high * 0.75);
        if (ball.high > 0.05) (g.beginPath(), g.ellipse(hand[0], hand[1] + ball.high * r * 1.1, size1 * 0.9, size1 * 0.5, 0, 0, 7), (g.fillStyle = 'rgba(0, 0, 0, 0.35)'), g.fill());
        (g.beginPath(), g.arc(hand[0], hand[1] - ball.high * r * 0.7, size1, 0, 7), (g.fillStyle = '#E8833A'), g.fill(), (g.strokeStyle = '#2A1405'), (g.lineWidth = 1.2), g.stroke());
        g.globalAlpha = 1;
      }
      for (let n = fx.length - 1; n >= 0; n--) {
        const f = fx[n], a = (t - f.born) / 1300, [x, y] = to(f.at);
        if (a >= 1) {
          fx.splice(n, 1);
          continue;
        }
        g.globalAlpha = Math.min(1, (1 - a) * 2.2);
        if (f.ring) (g.beginPath(), g.arc(x, y, px(1.2) + a * r * 2.4, 0, 7), (g.strokeStyle = f.colour), (g.lineWidth = 3 * (1 - a) + 0.5), g.stroke());
        const wide = f.text.length > 3, tx = Math.max(wide ? 36 : 24, Math.min(w - (wide ? 36 : 24), x));
        say(f.text, tx, y - r - 8 - a * 10, `400 ${wide ? 18 : 24}px Anton, Impact, sans-serif`, f.colour);
        g.globalAlpha = 1;
      }
    };
    /** The play as a coach draws it: gold with the ball, his team's colour without it, a pass in dashes, a bar for a screen, dots for the shot. */
    const lines = (t: number, r: number) => {
      for (const m of sim.marks) {
        if (drawn.has(m) || m.from > sim.t) continue;
        // a screen is drawn when he stands, not while he runs there
        if (m.kind === 'screen' && Math.hypot(...sim.men[m.by[0]][m.by[1]].v) > 9) {
          if (sim.t > m.till) drawn.add(m);
          continue;
        }
        drawn.add(m);
        const a = m.kind === 'shot' || m.kind === 'pass' ? sim.ball().at : sim.men[m.by[0]][m.by[1]].at;
        ink.push({ m, a: [...a], b: isWho(m.to) ? [...sim.men[m.to[0]][m.to[1]].at] : m.to, born: t });
      }
      ink = ink.filter((x) => {
        const mine = drawn.has(x.m), open = mine && sim.t < x.m.till;
        if (!open) x.done ??= t;
        else if (isWho(x.m.to)) x.b = [...sim.men[x.m.to[0]][x.m.to[1]].at];
        else if (x.m.kind === 'screen') x.a = [...sim.men[x.m.by[0]][x.m.by[1]].at];
        return x.done === undefined || t - x.done < INK.stays + INK.out;
      });
      for (const { m, a, b, born, done } of ink) {
        const p = to(a), q = to(b), long = Math.hypot(q[0] - p[0], q[1] - p[1]), team = m.by[0] ? lit(rival.bg) : CREAM, ways = m.kind === 'ball' || m.kind === 'cut', stolen = isWho(m.to) && m.to[0] !== m.by[0];
        // a step or two is not worth a line
        if (m.kind !== 'screen' && long < 2.6 * r) continue;
        const u = Math.min(1, (t - born) / INK.in), v = m.via ? to(m.via) : ([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as Pt), at = (k: number): Pt => [(1 - k) ** 2 * p[0] + 2 * k * (1 - k) * v[0] + k * k * q[0], (1 - k) ** 2 * p[1] + 2 * k * (1 - k) * v[1] + k * k * q[1]];
        g.globalAlpha = (done === undefined ? 1 : Math.min(1, 1 - (t - done - INK.stays) / INK.out)) * (ways ? 0.95 : 0.9);
        g.lineCap = 'round';
        g.lineJoin = 'round';
        const colour = stolen ? RED : m.kind === 'ball' ? GOLD : m.kind === 'cut' ? team : m.kind === 'screen' ? team : '#E8833A', wide = Math.max(2, r * 0.2);
        g.beginPath();
        if (m.kind === 'screen') {
          // across the way to the basket, behind him
          const d = Math.max(1, long), x = (q[0] - p[0]) / d, y = (q[1] - p[1]) / d, half = r * 1.35 * u, c: Pt = [p[0] - x * r * 1.35, p[1] - y * r * 1.35];
          g.moveTo(c[0] - y * half, c[1] + x * half);
          g.lineTo(c[0] + y * half, c[1] - x * half);
        } else {
          // a pass stops at the face of whoever gets it, a run at its place
          const n = 24, from = Math.min(0.4, (r * 1.1) / long), till = u * (m.kind === 'pass' ? 1 - Math.min(0.4, (r * 1.25) / long) : m.kind === 'shot' ? 1 - Math.min(0.3, (r * 0.8) / long) : 1);
          if (till <= from) continue;
          for (let k = 0; k <= n; k++) {
            const [x, y] = at(from + ((till - from) * k) / n);
            if (k) g.lineTo(x, y);
            else g.moveTo(x, y);
          }
          if (m.kind !== 'shot') {
            const [x, y] = at(till), [x0, y0] = at(Math.max(from, till - 0.08)), w = Math.atan2(y - y0, x - x0), size = r * 0.72;
            g.moveTo(x - size * Math.cos(w - 0.55), y - size * Math.sin(w - 0.55));
            g.lineTo(x, y);
            g.lineTo(x - size * Math.cos(w + 0.55), y - size * Math.sin(w + 0.55));
          }
        }
        g.strokeStyle = 'rgba(11, 13, 17, 0.6)';
        g.lineWidth = wide + 2.4;
        g.setLineDash([]);
        if (m.kind !== 'pass' && m.kind !== 'shot') g.stroke();
        g.strokeStyle = colour;
        g.lineWidth = m.kind === 'screen' ? wide * 1.6 : m.kind === 'shot' ? wide * 0.8 : wide;
        g.setLineDash(m.kind === 'pass' ? [r * 0.55, r * 0.5] : m.kind === 'shot' ? [0.1, r * 0.45] : []);
        g.stroke();
        g.setLineDash([]);
      }
      g.globalAlpha = 1;
    };
    const say = (text: string, x: number, y: number, font: string, colour: string) => {
      g.font = font;
      g.textAlign = 'center';
      g.lineJoin = 'round';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(11, 13, 17, 0.85)';
      g.strokeText(text, x, y);
      g.fillStyle = colour;
      g.fillText(text, x, y);
    };
    /** The trip is over: the last of it, and what everybody should notice. */
    const over = (t: number) => {
      if (!trip || told === trip.i) return;
      sim.step(sim.long);
      told = trip.i;
      const e = endOf(trip);
      if (e) fx.push({ ...e, born: t });
    };
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (!w) return;
      const l = look.current, men = !l.still && l.speed <= SEEN;
      if (l.stale) (under(), (dirty = true));
      if (men !== here) ((here = men), (dirty = true), (now = undefined));
      if (men && board.trip && board.trip !== now) {
        now = board.trip;
        // the trip may be from the next minutes, that the list doesn't know yet
        if (all.live !== now.live) all = { live: now.live, shots: shotsOf(now.live, seed) };
        const next = tripOf(now.live, now.parts, all.shots, now.i), goes = !now.fresh && trip?.i === now.i - 1;
        // the clock is on to the next trip already
        if (goes) over(t);
        if (next) {
          const long = now.from - now.to, had = goes ? trip : null;
          sim.start(next, Math.max(sim.least(next, had), Math.min(long, (long * FASTEST) / l.speed)), had);
          board.takes = (sim.long * 1000) / most(l.speed);
          // what was drawn before goes away by itself, on the other half
          drawn = new Set();
          if (!goes || sim.cut) {
            shown = t;
            spots.reset();
            ink = [];
          }
          trip = next;
          left = -1;
        }
      }
      if (men && now && trip && trip.i === now.i) {
        const clock = Math.max(now.to, Math.min(now.from, board.c.left)), long = now.from - now.to;
        const k = long > 0 ? (now.from - clock) / long : 1, to = sim.long * k;
        if (clock !== left || sim.t < to) {
          // a slow phone, or a page that was away: they are there without the way
          if (to - sim.t > 3 || to < sim.t) (sim.jump(to), (shown = t));
          // one frame that took longer is made up for in the next few, not in one leap
          else sim.step(Math.min(to, sim.t + (most(l.speed) * 1.25 * Math.min(100, Math.max(16, t - last))) / 1000), l.speed > 6 ? 0.08 : 0.05);
          left = clock;
          dirty = true;
          if (k >= 1 && sim.t >= to) over(t);
        }
      }
      if (dirty || fx.length || ink.length || t - shown < 200) draw(t, men);
      dirty = false;
    };
    raf = requestAnimationFrame(frame);
    void document.fonts?.ready.then(() => (dirty = true));
    return () => (cancelAnimationFrame(raf), watch.disconnect());
    // the look is read every frame; the game itself is one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, seed]);
  const find = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect(), k = (FLOOR.long + 2 * EDGE) / r.width, x = (e.clientX - r.left) * k - EDGE, y = (e.clientY - r.top) * k - EDGE;
    let best: Shot | null = null, near = 2.6;
    for (const s of seen) {
      const p = place(s.side, s.x, s.y), d = Math.hypot(p[0] - x, p[1] - y);
      if (d < near) [best, near] = [s, d];
    }
    setOn(best);
  };
  const of = (side: Side, z: Zone) => {
    const l = seen.filter((s) => s.side === side && s.zone === z);
    return `${l.filter((s) => s.made).length}/${l.length}`;
  };
  const m = on && live.moments[on.i], label = ([0, 1] as const).map((s) => `${s ? rival.team : usIn(rival).team}: ${ZONES.map(([z, name]) => `${name} ${of(s, z)}`).join(', ')}`).join('. ');
  return (
    <figure className={cx('pg-floor', bare && 'bare')}>
      {!bare && (
        <figcaption>
          <b>{rival.us ? `${rival.us.code} shots` : 'Your shots'}</b>
          <span>{m && `${nameOf(live.players[on.side][on.k])} ${SAID[on.zone][on.made ? 0 : 1]}, ${timeOf(m)}`}</span>
          <b>{rival.code} shots</b>
        </figcaption>
      )}
      <canvas ref={canvas} role="img" aria-label={`The floor from above. ${label}`} onPointerDown={bare ? undefined : find} onPointerMove={(e) => !bare && (e.pointerType === 'mouse' || e.buttons) && find(e)} onPointerLeave={() => setOn(null)} />
      {!bare && (
        <div>
          {([0, 1] as const).map((s) => (
            <dl key={s}>
              {ZONES.map(([z, name]) => (
                <div key={z} className={cx(z === aimOf(plan, s) && 'aim')}>
                  <dt>{name}</dt>
                  <dd>{of(s, z)}</dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
      )}
    </figure>
  );
}
