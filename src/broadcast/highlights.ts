import type { GameMoment, LiveGameResult } from '../engine/liveGame';
import { floors, sameFloor, type Floor } from './floor';
import type { BuiltPlay, Lab, Man, ManId, PlaySpec } from './stage';

/**
 * 2026-12-24: which plays of a finished game are shown in the drawn broadcast, and how. The game is
 * the engine's: this file only reads its moments. It picks the biggest plays of the first three
 * quarters and of the last five minutes, finds a drawn play that ends the same way (who scores, who
 * passes, who blocks, who gets the ball), and puts the ten men on the floor at that moment in its places. A moment no
 * drawn play can tell truthfully is not shown; the score still moves past it.
 */
export const SIDES: [ManId[], ManId[]] = [
  ['lil', 'dre', 'pie', 'hor', 'dun'],
  ['par', 'car', 'mar', 'mob', 'sha'],
];

export type Kind = 'three' | 'corner' | 'mid' | 'hook' | 'floater' | 'layup' | 'dunk' | 'lob' | 'putback' | 'block' | 'steal' | 'ft' | 'miss3' | 'miss2';
/** What one moment says happened. `side` has the ball; players are their places in the team's roster. */
export interface Happened {
  i: number;
  kind: Kind;
  side: 0 | 1;
  /** Who shoots, or loses the ball. */
  by: number;
  assist: number | null;
  /** Of the other five: who blocks or steals. */
  stop: number | null;
  /** Who ends up with the ball after a miss or a block; `null` when the game doesn't say. */
  reb: { side: 0 | 1; k: number } | null;
  /** Before a putback: whose miss it was. */
  missBy: number | null;
  pts: number;
  brk: boolean;
  late: boolean;
  /** Free throws made. */
  made: number;
}
export interface Highlight {
  /** The moment it shows; the board moves to it when the ball goes in. */
  i: number;
  what: Happened;
  spec: PlaySpec;
  /** It starts where the play before it ended. */
  flow: boolean;
}

const starts = (text: string, labels: string[]) => labels.reduce((b, l, k) => (text.startsWith(`${l} `) && (b < 0 || l.length > labels[b].length) ? k : b), -1);

/** What happened, when the points on the board are the ones the play itself is worth. Free throws away
 * from the ball are sometimes written down with the next play; drawn, that would be a miss worth two. */
export function happened(game: LiveGameResult, i: number): Happened | null {
  const w = read(game, i);
  if (!w) return null;
  const was = game.moments[i - 1]?.score ?? [0, 0];
  const now = game.moments[i].score;
  const text = game.moments[i].play!.text;
  const worth = w.kind === 'ft' ? w.made : w.kind === 'three' || w.kind === 'corner' ? 3 : /^(miss|block|steal)/.test(w.kind) ? 0 : 2;
  const own = worth + (/, and one/.test(text) ? 1 : 0);
  return now[w.side] - was[w.side] === own && now[1 - w.side] === was[1 - w.side] ? w : null;
}

function read(game: LiveGameResult, i: number): Happened | null {
  const m = game.moments[i];
  const p = m?.play;
  if (!p || p.quiet) return null;
  const prev: GameMoment | undefined = game.moments[i - 1];
  const me = starts(p.text, game.labels[p.side]);
  if (me < 0) return null;
  const rest = p.text.slice(game.labels[p.side][me].length + 1);
  const other = (1 - p.side) as 0 | 1;
  const more = (side: 0 | 1, k: number, key: 'reb' | 'fga' | 'pts' | 'fgm') => m.lines[side][k][key] - (prev?.lines[side][k][key] ?? 0);
  const who = (side: 0 | 1, key: 'reb' | 'fga') => game.labels[side].flatMap((_, k) => (more(side, k, key) > 0 ? [k] : []));
  const pts = m.score[p.side] - (prev?.score[p.side] ?? 0);
  const base = { i, side: p.side, by: me, assist: null, stop: null, reb: null, missBy: null, pts, brk: /on the break/.test(rest), late: /beats the (buzzer|shot clock)|at the buzzer/.test(rest), made: 0 };
  const them = (word: string) => (rest.startsWith(word) ? starts(`${rest.slice(word.length)} `, game.labels[other]) : -1);
  const blocked = them('blocks ');
  if (blocked >= 0) {
    const got = ([0, 1] as const).flatMap((side) => who(side, 'reb').map((k) => ({ side, k })));
    return { ...base, kind: 'block', side: other, by: blocked, stop: me, reb: got.length === 1 ? got[0] : null, pts: 0 };
  }
  const robbed = them('steals it from ');
  if (robbed >= 0) return { ...base, kind: 'steal', side: other, by: robbed, stop: me, pts: 0 };
  const ft = /^(\d)\/(\d) (at the line|in the bonus|— fouled on purpose)/.exec(rest);
  if (ft) return ft[2] === '2' ? { ...base, kind: 'ft', made: Number(ft[1]) } : null;
  const miss = /^misses (a three|a jumper|a late-clock jumper).* — (.+) rebound/.exec(rest);
  if (miss) {
    const k = ([other, p.side] as const).flatMap((side) => game.labels[side].flatMap((l, j) => (l === miss[2] && more(side, j, 'reb') > 0 ? [{ side, k: j }] : [])));
    return { ...base, kind: miss[1] === 'a three' ? 'miss3' : 'miss2', reb: k.length === 1 ? k[0] : null };
  }
  if (pts < 2) return null;
  const by = /\((.+) assist\)/.exec(rest);
  const assist = by ? game.labels[p.side].indexOf(by[1]) : null;
  if (assist === me || (assist !== null && assist < 0)) return null;
  const words = rest.replace(/^on the break — |^beats the shot clock — /, '');
  const kind: Kind | null = /^putback/.test(words)
    ? 'putback'
    : /^alley-oop/.test(words)
      ? 'lob'
      : /dunk/.test(words)
        ? 'dunk'
        : /corner three/.test(words)
          ? 'corner'
          : /three/.test(words)
            ? 'three'
            : /hook/.test(words)
              ? 'hook'
              : /floater/.test(words)
                ? 'floater'
                : /jumper|fadeaway|long two|bank shot/.test(words)
                  ? 'mid'
                  : /layup|finger roll|rim|up-and-under/.test(words)
                    ? 'layup'
                    : null;
  if (!kind) return null;
  if (kind === 'putback') {
    // whose miss: only when the game's own numbers name one other man
    const shots = who(p.side, 'fga').filter((k) => k !== me);
    return { ...base, kind, missBy: shots.length === 1 && more(p.side, me, 'fga') === 1 ? shots[0] : null };
  }
  return { ...base, kind, assist };
}

/** The drawn plays that can end this way. */
const PLAYS: Record<Kind, { pass?: string[]; own?: string[]; brkPass?: string[]; brkOwn?: string[] }> = {
  three: { pass: ['Pick and pop', 'Spain', 'Inside out', 'Off screens', 'Spot up', 'Hand-off', 'Swing it', 'Kick to the corner'], own: ['Pull-up three'], brkPass: ['Trailer three', 'Corner on the break'], brkOwn: ['Pull-up three'] },
  corner: { pass: ['Kick to the corner', 'Swing it', 'Point forward', 'All five'], own: [], brkPass: ['Corner on the break'], brkOwn: [] },
  mid: { pass: ['Elbow jumper'], own: ['Pull-up jumper', 'Isolation'] },
  hook: { pass: ['Post up'], own: ['Post up'] },
  floater: { pass: [], own: ['Floater'] },
  layup: { pass: ['Give and go', 'Back-door cut'], own: ['Drive', 'Off the screen', 'Jab and go'], brkPass: ['Three on two'], brkOwn: ['Breakaway'] },
  dunk: { pass: ['Roll to the rim', 'Switch', 'High-low', 'Back-door cut', 'Give and go'], own: ['Drive', 'Off the screen', 'Jab and go'], brkPass: ['Three on two', 'Lob on the break'], brkOwn: ['Breakaway'] },
  lob: { pass: ['Roll to the rim', 'Lob on the break', 'Under the basket'], own: [], brkPass: ['Lob on the break'], brkOwn: [] },
  putback: { own: ['Spot up', 'Pick and pop', 'Pull-up three', 'Kick to the corner', 'Inside out', 'Swing it'] },
  block: { own: ['Block at the rim', 'Good defense', 'Chase-down'] },
  steal: { own: ['Jumped the pass', 'Stripped in the post'] },
  ft: { own: ['Free throws'] },
  miss3: { own: ['Pull-up three', 'Spot up', 'Pick and pop'] },
  miss2: { own: ['Pull-up jumper', 'Isolation', 'Elbow jumper'] },
};
/** Finishes only a big man is drawn for: he is thrown the ball right under the rim. */
const BIG = new Set(['Switch', 'High-low', 'Post up']);

const PERM: number[][] = (function all(l: number[]): number[][] {
  return l.length ? l.flatMap((x, i) => all([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [x, ...r])) : [[]];
})([0, 1, 2, 3, 4]);
/** Everybody in the place nearest his own, with the men the game names where the play needs them. */
function places(fixed: Map<number, number>, want: number[]): { order: number[]; cost: number } {
  let best = { order: PERM[0], cost: Infinity };
  for (const p of PERM) {
    let cost = 0;
    for (const [role, k] of fixed) if (p[role] !== k) cost = Infinity;
    if (cost === Infinity) continue;
    p.forEach((k, role) => (cost += Math.abs(k - want[role]) ** 1.5));
    if (cost < best.cost) best = { order: p, cost };
  }
  return best;
}

/** The men the drawn play really shows: who finishes, who passed to him, who gets the ball. */
export function drawn(play: BuiltPlay): { ev: BuiltPlay['ev'][number][1]; by: ManId; passer: ManId | null; stop: ManId | null; reb: ManId | null; missBy: ManId | null; made: number } {
  const real = play.ev.filter((e) => !e[1].clank);
  const [t, ev] = real[real.length - 1] ?? play.ev[play.ev.length - 1];
  const clank = play.ev.find((e) => e[1].clank);
  const by = ev.by;
  const upto = clank && ev !== clank[1] ? clank[0] : t;
  const passes = play.ball.filter((b) => b[0] === 'pass' && typeof b[3] === 'string' && typeof b[4] === 'string' && b[3] !== b[4] && (b[1] as number) < upto);
  const last = passes[passes.length - 1];
  return { ev, by, passer: last ? (last[3] as ManId) : null, stop: ev.t === 'BLOCK' ? (ev.hot ?? null) : null, reb: ev.reb ?? play.got ?? null, missBy: clank ? clank[1].by : null, made: real.filter((e) => e[1].pts).length };
}

/** Does the drawn play tell what the game says? `w` by places on the floor (`onFloor`). */
export function truthful(w: Happened, play: BuiltPlay): string | null {
  const d = drawn(play);
  const off = SIDES[w.side];
  const def = SIDES[1 - w.side];
  const id = (r: { side: 0 | 1; k: number }) => SIDES[r.side][r.k];
  if (play.end !== (w.side === 0 ? 'a' : 'b')) return 'wrong basket';
  if (w.kind === 'steal') return d.by === def[w.stop!] && passedBy(play, off[w.by]) ? null : 'steal';
  if (d.by !== off[w.by]) return `shooter ${d.by}`;
  if (w.kind === 'ft') return d.made === w.made ? null : 'free throws';
  if (w.kind === 'block') return d.stop !== def[w.stop!] ? 'blocker' : !w.reb || d.reb !== id(w.reb) ? 'rebound' : null;
  if (w.kind === 'miss3' || w.kind === 'miss2') return d.ev.clank && w.reb && d.reb === id(w.reb) ? null : 'rebound';
  if (w.kind === 'putback') return d.missBy === off[w.missBy!] && !d.ev.clank ? null : 'putback';
  if (d.ev.clank || !d.ev.pts) return 'no basket';
  if (w.assist !== null && d.passer !== off[w.assist]) return `passer ${d.passer}`;
  return null;
}
/** The man who loses it: the last one with the ball before the steal. */
function passedBy(play: BuiltPlay, id: ManId): boolean {
  const hit = play.ev[0][0];
  const held = play.ball.filter((b) => (b[1] as number) < hit && typeof b[3] === 'string');
  return held[held.length - 1]?.[3] === id;
}

/** The ways to draw it, the best fit first. */
function specs(w: Happened, lab: Lab, used: Map<string, number>, words: string, heights: number[][]): PlaySpec[] {
  const l = PLAYS[w.kind];
  const own = w.assist === null;
  const names = [...new Set([...((w.brk ? (own ? l.brkOwn : l.brkPass) : undefined) ?? []), ...((own ? l.own : l.pass) ?? [])])];
  const h = (w.i * 2654435761) >>> 0;
  const out: { spec: PlaySpec; cost: number }[] = [];
  names.forEach((n, order) => {
    const q = lab.Q.find((x) => x.n === n)!;
    const D = lab.DIR[n];
    const sh = q.sh ?? 4;
    // the last man to have the ball before the shooter
    let from = -1;
    for (let i = D.cut; i >= 0 && from < 0; i--) if (q.k[i][2] !== sh) from = q.k[i][2];
    const tries: { at: Map<number, number>; df: Map<number, number>; x: Partial<PlaySpec> }[] = [];
    if (w.kind === 'steal') {
      if (q.stl === undefined) return;
      const loser = n === 'Jumped the pass' ? q.k[D.cut][2] : sh;
      tries.push({ at: new Map([[loser, w.by]]), df: new Map([[q.stl, w.stop!]]), x: { next: null } });
    } else if (w.kind === 'block') {
      if (!w.reb || w.reb.side === w.side || w.reb.k === w.stop || q.blk == null || q.reb == null) return;
      tries.push({ at: new Map([[sh, w.by]]), df: new Map([[q.blk, w.stop!], [q.reb, w.reb.k]]), x: { pts: 0 } });
    } else if (w.kind === 'putback') {
      if (w.missBy === null) return;
      const tall = heights[w.side][w.by];
      for (const j of [4, 3, 2, 1, 0]) if (j !== sh) tries.push({ at: new Map([[sh, w.missBy], [j, w.by]]), df: new Map(), x: { pts: 0, orb: tall < 80 && tall > 74 ? 1 : 4, orbBy: j, orbPts: w.pts } });
    } else if (w.kind === 'miss3' || w.kind === 'miss2') {
      if (!w.reb || w.reb.side === w.side) return;
      for (const j of [4, 3, 2, 1, 0]) if (j !== sh) tries.push({ at: new Map([[sh, w.by]]), df: new Map([[j, w.reb.k]]), x: { pts: 0, getBy: j } });
    } else if (w.kind === 'ft') {
      tries.push({ at: new Map([[sh, w.by]]), df: new Map(), x: { pts: w.made === 2 ? 1 : 0, next: { pts: w.made > 0 ? 1 : 0, big: words } } });
    } else {
      const at = new Map([[sh, w.by]]);
      if (w.assist !== null) {
        if (from < 0) return;
        at.set(from, w.assist);
      }
      tries.push({ at, df: new Map(), x: { pts: w.pts, ...(w.kind === 'layup' ? { mv: 'Layup' } : w.kind === 'dunk' ? { mv: 'One-hand dunk' } : {}) } });
    }
    for (const t of tries) {
      const at = places(t.at, [0, 1, 2, 3, 4]);
      const df = places(t.df, at.order);
      const small = BIG.has(n) && heights[w.side][w.by] < 79 ? 14 : 0;
      const spec: PlaySpec = {
        n,
        s: w.side === 0 ? 'a' : 'b',
        at: at.order.map((k) => SIDES[w.side][k]),
        df: df.order.map((k) => SIDES[1 - w.side][k]),
        fd: w.kind === 'ft' ? 0 : (h >>> 9) & 1,
        r: 1 + ((h >>> 12) % 97),
        big: words,
        log: words,
        ...t.x,
      };
      if (w.kind === 'ft') spec.big = w.made === 2 ? 'The first one is good.' : w.made === 1 ? 'He misses the first.' : 'No good.';
      if (w.kind.startsWith('miss')) spec.miss = words;
      out.push({ spec, cost: at.cost + df.cost * 0.6 + small + (used.get(n) ?? 0) * 7 + order * 0.2 + ((h >>> (order % 8)) % 5) * 0.8 });
    }
  });
  return out.sort((a, b) => a.cost - b.cost).map((x) => x.spec);
}

const RATE: Record<Kind, number> = { lob: 5, dunk: 4, block: 3.6, putback: 3, corner: 2.6, three: 2.4, floater: 2, hook: 2, mid: 1.7, layup: 1.6, steal: 1.5, ft: 0.2, miss3: 0, miss2: 0 };
/** How big a moment is: the kind of play, what it does to the score, and how late it is. */
export function rate(game: LiveGameResult, w: Happened): number {
  const m = game.moments[w.i];
  const b = game.moments[w.i - 1]?.score ?? [0, 0];
  const before = b[w.side] - b[1 - w.side];
  const after = m.score[w.side] - m.score[1 - w.side];
  const close = Math.min(Math.abs(before), Math.abs(after));
  let r = RATE[w.kind];
  if (w.pts >= 2) r += (w.kind !== 'three' && w.kind !== 'corner' && w.pts > 2 ? 0.8 : 0) + (before <= 0 && after > 0 ? 1.6 : after === 0 ? 1.2 : 0) + (w.brk ? 0.5 : 0) + (w.late ? 1 : 0);
  if (m.quarter >= 3) {
    r += Math.max(0, 2.5 - close * 0.25);
    const left = m.quarter >= 4 ? m.left : m.left;
    if (left <= 60 && close <= 4) r += 3;
    if (left <= 12 && close <= 3) r += 4;
  }
  return r;
}

const PER_QUARTER = 3;
const LAST = { seconds: 300, plays: 6 };
const OVERTIME = 3;

/** The same moment with the men by their place on the floor (0–4, PG–C): what the drawing works with.
 * `null` when somebody it names was not out there. */
export function onFloor(w: Happened, floor: Floor): Happened | null {
  const at = (side: 0 | 1, k: number | null) => (k === null ? null : floor[side].indexOf(k));
  const other = (1 - w.side) as 0 | 1;
  const reb = w.reb && { side: w.reb.side, k: at(w.reb.side, w.reb.k)! };
  const x = { ...w, by: at(w.side, w.by)!, assist: at(w.side, w.assist), stop: at(other, w.stop), reb, missBy: at(w.side, w.missBy) };
  return x.by < 0 || (x.assist ?? 0) < 0 || (x.stop ?? 0) < 0 || (reb?.k ?? 0) < 0 || (x.missBy ?? 0) < 0 ? null : x;
}

export function planHighlights(
  game: LiveGameResult,
  lab: Lab,
  /** `heights` by the place in the roster; `men` puts a five each in the stage's ten places. */
  o: { heights: number[][]; words: (i: number) => string; men: (floor: Floor) => Record<ManId, Man>; /** Only these moments, the best `n` of them; `seats` puts the men of a floor in the order they stand, PG to C; `like` says how much more this one is worth showing. */ part?: { from: number; to: number; n: number; seats?: (floor: Floor) => Floor; like?: (w: Happened) => number; /** The drawings that were shown before: they come back last. */ used?: Map<string, number> } },
): Highlight[] {
  const part = o.part, floor = part?.seats ? floors(game).map((f) => f && part.seats!(f)) : floors(game);
  const all = game.moments.flatMap((_, i) => {
    if (part && (i < part.from || i >= part.to)) return [];
    const w = happened(game, i);
    const five = floor[i];
    const seat = w && five && onFloor(w, five);
    return seat ? [{ w, seat, r: rate(game, w) + (part?.like?.(w) ?? 0) }] : [];
  });
  const used = part?.used ?? new Map<string, number>();
  const groups: { of: typeof all; n: number }[] = [];
  const at = (w: Happened) => game.moments[w.i];
  if (part) groups.push({ of: all, n: part.n });
  else {
    for (const q of [0, 1, 2]) groups.push({ of: all.filter((x) => at(x.w).quarter === q), n: PER_QUARTER });
    groups.push({ of: all.filter((x) => at(x.w).quarter === 3 && at(x.w).left <= LAST.seconds), n: LAST.plays });
    for (let q = 4; q < game.quarters[0].length; q++) groups.push({ of: all.filter((x) => at(x.w).quarter === q), n: OVERTIME });
  }
  const out: { w: Happened; spec: PlaySpec }[] = [];
  for (const g of groups) {
    const picked: { w: Happened; spec: PlaySpec }[] = [];
    const rest = [...g.of];
    while (picked.length < g.n && rest.length) {
      // not the same thing three times in a row, and a few seconds apart
      const worth = (x: (typeof all)[number]) => x.r - picked.reduce((s, p) => s + (p.w.kind === x.w.kind ? 1.2 : 0) + (p.w.kind !== 'steal' && x.w.kind !== 'steal' && p.w.by === x.w.by && p.w.side === x.w.side ? 0.5 : 0), 0);
      let b = 0;
      rest.forEach((x, k) => {
        if (worth(x) > worth(rest[b])) b = k;
      });
      const [x] = rest.splice(b, 1);
      if (x.r <= 0) break;
      const five = floor[x.w.i]!;
      const men = o.men(five);
      const heights = five.map((l, side) => l.map((k) => o.heights[side][k]));
      const found = specs(x.seat, lab, used, o.words(x.w.i), heights).find((s) => !truthful(x.seat, lab.build({ ...s, men, quick: 1 })));
      if (!found) continue;
      const spec = { ...found, men };
      used.set(spec.n, (used.get(spec.n) ?? 0) + 1);
      picked.push({ w: x.w, spec });
    }
    out.push(...picked);
  }
  out.sort((a, b) => a.w.i - b.w.i);
  return out.map(({ w, spec }, k) => {
    const p = out[k - 1]?.w;
    // the ball changed hands and nothing happened in between: the next play can grow out of this one
    const lost = p && (p.kind === 'block' || p.kind === 'steal' || (p.kind.startsWith('miss') && p.reb?.side !== p.side) || p.pts > 0);
    return { i: w.i, what: w, spec, flow: Boolean(p && sameFloor(floor[p.i], floor[w.i]) && w.i === p.i + 1 && w.side !== p.side && lost && w.kind !== 'ft' && game.moments[w.i].quarter === game.moments[p.i].quarter) };
  });
}
