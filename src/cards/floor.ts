import type { ManId, PlaySpec, StageFinish } from '../broadcast/stage';
import type { Ending, Man, Shot, Step } from '../engine/possession';

/**
 * The card game on the drawn floor (`broadcast/stage.js`): every card, answer and shot becomes one short movement that grows
 * out of where the ten men stand. Places are the sheets' own: x 0 to 500 across, y from the baseline, the hoop at [250, 48].
 */
type P = [number, number];
export const YOURS: ManId[] = ['lil', 'dre', 'pie', 'hor', 'dun'];
export const HIS: ManId[] = ['par', 'car', 'mar', 'mob', 'sha'];
const HOOP: P = [250, 48];
const ARC: P[] = [[24, 78], [476, 78], [58, 216], [442, 216], [146, 296], [354, 296], [250, 328]];
const INSIDE: P[] = [[158, 76], [342, 76], [170, 178], [330, 178]];
export interface Floor {
  side: 0 | 1;
  /** Where the five with the ball stand, who has it, who guards whom. */
  at: P[];
  holder: number;
  on: number[];
}
const START: P[] = [[250, 330], [60, 214], [440, 214], [338, 168], [164, 82]];
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ids = (side: 0 | 1) => (side ? HIS : YOURS);
const shooter = (m: Man) => m.three * 3 >= m.mid * 2 - 0.04;
const isBig = (m: Man) => m.pos === 'PF' || m.pos === 'C';

/** Everybody who has no part in it finds himself a place: shooters round the arc, the others inside, nobody on top of anybody. */
function places(f: Floor, men: Man[], fixed: Record<number, P>, clear?: P): P[] {
  const out: P[] = f.at.map((p, i) => fixed[i] ?? p), taken = Object.values(fixed);
  for (const i of [0, 1, 2, 3, 4].filter((x) => !fixed[x])) {
    const cost = (s: P) => {
      const near = Math.min(...taken.map((t) => dist(t, s)));
      return dist(f.at[i], s) * 0.8 + (near < 84 ? 900 : near < 118 ? 90 : 0) + (ARC.includes(s) !== shooter(men[i]) ? 150 : 0) + (clear && dist(clear, s) < 150 ? 240 : 0);
    };
    const s = [...ARC, ...INSIDE].reduce((a, b) => (cost(b) < cost(a) ? b : a));
    out[i] = [...s];
    taken.push(s);
  }
  return out;
}
type Mark = [number, P[], number, string, Record<number, P>?, number?];
interface Dir { cut: number; fin: StageFinish; open?: 1; screens?: number[][]; hand?: number; mv?: string; to?: P; rp?: P; post?: 1 }
let n = 0;
const spec = (f: Floor, k: Mark[], dir: Dir, x: Partial<PlaySpec> & { sh?: number; blk?: number; reb?: number; stl?: number; to?: number } = {}, on = f.on): PlaySpec => ({
  n: `card${++n % 40}`, s: f.side ? 'b' : 'a', at: ids(f.side), df: on.map((i) => ids(f.side ? 0 : 1)[i]), quick: 1, big: '', w: '', log: '', pts: 0, sheet: { sh: x.sh ?? 0, k }, dir, ...x,
} as PlaySpec);

/** Ten men come out: the ball at the top. */
export function setUp(side: 0 | 1, men: Man[], holder: number): { f: Floor; q: PlaySpec } {
  const at = START.map((p) => [...p] as P);
  if (holder !== 0) [at[0], at[holder]] = [at[holder], at[0]];
  const f0: Floor = { side, at, holder, on: [0, 1, 2, 3, 4] };
  const f = { ...f0, at: places(f0, men, { [holder]: at[holder] }) };
  return { f, q: spec(f, [[0, f.at, holder, ''], [1, f.at, holder, '']], { cut: 0, fin: 'hold' }) };
}

/** A card and its answer: everybody goes where it leaves him, the man with the ball waits there. */
export function moveOf(f: Floor, e: Step, men: Man[]): { f: Floor; q: PlaySpec } {
  const { man: m, ball: h, target: t, screener: sc, answer: a } = e, base = f.at;
  const from = base[m][0], side = Math.abs(from - 250) > 30 ? Math.sign(from - 250) : m % 2 ? -1 : 1;
  const s = side, X = (dx: number, y: number): P => [250 + s * dx, y];
  const df: Record<number, P> = {}, mid: Record<number, P> = {}, marks: Mark[] = [[0, base, f.holder, '']];
  const dir: Dir = { cut: 2, fin: 'hold' };
  const spot = (i: number): P => (shooter(men[i]) ? [250 - s * 226, 78] : [250 - s * 92, 80]);
  let fix: Record<number, P> = {}, first: Record<number, P> = {}, holder1 = f.holder, clear: P | undefined;
  const helper = (p: P) => { df[t] = p; };
  switch (e.card) {
    case 'screen':
    case 'slip': {
      holder1 = h;
      first = { [h]: X(-6, 326), [m]: X(34, 302) };
      dir.screens = [[1, m, h]];
      if (e.card === 'slip') {
        dir.screens = undefined;
        fix = { [h]: X(24, 318), [m]: X(26, e.fooled ? 176 : 214) };
        if (e.fooled) { df[h] = X(-8, 284); df[m] = X(60, 284); }
      } else if (a === 'switch') {
        fix = { [h]: X(74, 300), [m]: X(86, 92) };
        df[m] = X(64, 252); df[h] = X(62, 70);
      } else if (a === 'drop') {
        fix = { [h]: X(72, 300), [m]: X(18, 200) };
        df[m] = X(22, 146); df[h] = X(20, 312);
      } else if (a === 'trap') {
        const pop = shooter(men[m]);
        fix = { [h]: X(84, 312), [m]: pop ? X(-70, 306) : X(6, 196) };
        df[h] = X(52, 282); df[m] = X(112, 278);
      } else fix = { [h]: X(60, 306), [m]: X(22, 224) };
      break;
    }
    case 'drive': {
      holder1 = m;
      clear = X(70, 130);
      if (f.holder !== m) first = { [m]: [...base[m]] };
      if (a === 'help') { fix = { [m]: X(56, 156), [t]: spot(t) }; helper(X(30, 116)); df[m] = X(96, 176); }
      else if (a === 'stay') { fix = { [m]: X(66, 172) }; df[m] = X(40, 134); }
      else if (a === 'wall') {
        const d = [0, 1, 2, 3, 4].filter((i) => i !== m && isBig(men[i])).sort((x, y) => men[y].rim - men[x].rim)[0] ?? t;
        fix = { [m]: X(58, 176), [d]: X(-92, 78) }; df[d] = X(8, 92); df[m] = X(98, 196);
      } else fix = { [m]: X(110, 226) };
      break;
    }
    case 'post': {
      if (a === 'front') { holder1 = f.holder === m ? h : f.holder; fix = { [m]: X(84, 74), [t]: X(-10, 318) }; first = { [m]: X(96, 92) }; df[m] = X(104, 122); }
      else {
        holder1 = f.holder;
        first = { [m]: X(100, 92) };
        fix = { [m]: X(104, 94) };
        if (a === 'double') { fix[t] = spot(t); helper(X(70, 134)); df[m] = X(78, 70); } else df[m] = X(74, 74);
      }
      clear = X(110, 110);
      break;
    }
    case 'off': {
      holder1 = h;
      first = { [h]: [250 - s * 20, 324], [sc]: X(132, 134), [m]: X(196, 86) };
      dir.screens = [[1, sc, m, 1]];
      if (a === 'chase') { fix = { [h]: X(-20, 324), [sc]: X(132, 134), [m]: X(92, 182) }; df[m] = X(140, 178); }
      else if (a === 'under') { fix = { [h]: X(-20, 324), [sc]: X(132, 134), [m]: shooter(men[m]) ? X(182, 230) : X(112, 196) }; df[m] = X(78, 128); }
      else if (a === 'jump') { fix = { [h]: X(-20, 324), [sc]: X(74, 96), [m]: X(188, 226) }; df[sc] = X(150, 196); df[m] = X(148, 116); }
      else fix = { [h]: X(-20, 324), [sc]: X(132, 134), [m]: X(188, 224) };
      break;
    }
    case 'cut': {
      holder1 = h;
      first = { [h]: [...base[h]] };
      if (a === 'asleep') { fix = { [m]: X(104, 158) }; df[m] = X(150, 232); }
      else if (a === 'tag') { fix = { [m]: X(62, 126), [t]: spot(t) }; helper(X(24, 88)); df[m] = X(100, 142); }
      else if (a === 'sag') { fix = { [h]: [...base[h]], [m]: X(-88, 80) }; df[h] = [mixed(base[h][0], 250, 0.5), base[h][1] - 116]; }
      else fix = { [m]: X(84, 100) };
      clear = X(70, 110);
      break;
    }
    case 'hand': {
      holder1 = m;
      first = { [m]: X(70, 258), [h]: X(-24, 306) };
      dir.hand = 2;
      if (a === 'chase') { fix = { [m]: X(70, 258), [h]: X(128, 214) }; df[h] = X(98, 268); df[m] = X(66, 178); }
      else if (a === 'under') { fix = { [m]: X(70, 258), [h]: X(122, 296) }; df[h] = X(92, 200); }
      else if (a === 'switch') { fix = { [m]: X(40, 158), [h]: X(128, 296) }; df[m] = X(110, 248); df[h] = X(56, 206); }
      else fix = { [m]: X(70, 258), [h]: X(122, 296) };
      break;
    }
    case 'iso': {
      holder1 = m;
      clear = X(130, 230);
      const p: P = X(148, 272);
      first = { [m]: p };
      if (a === 'shade') { fix = { [m]: p, [t]: X(-104, 296) }; if (!shooter(men[t])) fix[t] = X(-80, 178); helper(X(74, 236)); df[m] = X(150, 226); }
      else if (a === 'reach') { fix = { [m]: X(118, 226) }; df[m] = X(158, 250); }
      else { fix = { [m]: p }; df[m] = X(132, 232); }
      break;
    }
    case 'fake':
    case 'spin': {
      holder1 = m;
      const p: P = e.card === 'fake' ? spotFor(shooter(men[m]) ? 'three' : 'mid', base[m]) : X(76, 164);
      first = { [m]: p };
      fix = { [m]: e.card === 'spin' && e.fooled ? X(52, 146) : p };
      const v: P = [HOOP[0] - p[0], HOOP[1] - p[1]], l = Math.hypot(...v) || 1;
      df[m] = e.fooled ? (e.card === 'fake' ? [p[0] + (v[1] / l) * 62, p[1] - (v[0] / l) * 62] : X(104, 178)) : [p[0] + (v[0] / l) * 40, p[1] + (v[1] / l) * 40];
      clear = p;
    }
  }
  if (!Object.keys(first).length) first = { [holder1]: fix[holder1] && e.card === 'drive' ? base[holder1] : base[holder1] };
  const end = places(f, men, { ...(fix[e.holder] ? {} : { [e.holder]: first[e.holder] ?? base[e.holder] }), ...fix }, clear);
  // on the way there only those who have a part in it move
  const way = end.map((p, i) => first[i] ?? (fix[i] ? base[i] : mixP(base[i], p, 0.55)));
  marks.push([0.5, way, holder1, '', mid, dir.screens ? m : undefined]);
  marks.push([1, end, e.holder, '', df, dir.screens ? m : undefined]);
  return { f: { ...f, at: end, holder: e.holder, on: e.on }, q: spec(f, marks, dir) };
}
const mixed = (a: number, b: number, t: number) => a + (b - a) * t;
const mixP = (a: P, b: P, t: number): P => [mixed(a[0], b[0], t), mixed(a[1], b[1], t)];
/** Straight back to the line for a three, a step inside it for two. */
function spotFor(kind: Shot['kind'], p: P): P {
  const v: P = [p[0] - HOOP[0], p[1] - HOOP[1]], l = Math.hypot(...v) || 1;
  if (kind === 'three') {
    if (p[1] < 140 && Math.abs(v[0]) > 150) return [250 + Math.sign(v[0]) * 226, Math.max(72, p[1])];
    return l < 246 || l > 292 ? [250 + (v[0] / l) * 258, 48 + (v[1] / l) * 258] : p;
  }
  return l > 186 || l < 96 ? [250 + (v[0] / l) * 158, 48 + (v[1] / l) * 158] : p;
}
/** On the way to a turnover: the pass that never arrives, or the ball knocked out of his hands. */
export function lostOf(f: Floor, e: Step, by: number): PlaySpec {
  const role = f.on.indexOf(by), h = f.holder, to = e.man !== h ? e.man : e.ball !== h ? e.ball : e.target;
  if (to === h) return spec(f, [[0, f.at, h, ''], [1, f.at, h, ''], [2, f.at, h, '']], { cut: 1, fin: 'strip' }, { sh: h, stl: role } as never);
  const stl = role === h ? to : role;
  return spec(f, [[0, f.at, h, ''], [1, f.at, h, ''], [2, f.at, h, '']], { cut: 0, fin: 'pick' }, { sh: h, stl, to } as never);
}
/** The shot as it was: who took it, how, and what became of it. `tense`: slower while the ball is in the air. */
export function shotOf(f: Floor, e: Ending, men: Man[], tense: boolean): PlaySpec {
  const s = e.shot!, h = f.holder, m = s.man, pass = h !== m, outside = s.kind === 'three' || s.kind === 'mid';
  const role = (d: number) => f.on.indexOf(d), at = f.at.map((p) => [...p] as P);
  const x = { sh: m, pts: e.good ? s.pts : 0, tense: tense ? 1 : undefined, ...(e.putback !== undefined ? { orb: men[e.putback].rim > 0.5 ? 1 : 4, orbBy: e.putback, orbPts: 2 } : {}) } as never;
  const still: Mark[] = [[0, f.at, h, ''], [0.4, at, h, ''], [0.8, at, h, ''], [1, at, h, '']];
  if (outside) {
    at[m] = spotFor(s.kind, at[m]);
    if (s.how === 'step' && !pass) return spec(f, still, { cut: 0, fin: 'step', to: [48 - at[m][1] - 4, at[m][0]] }, x);
    if (pass) return spec(f, still, { cut: 1, fin: 'jump', open: s.gift ? 1 : undefined }, x);
    return spec(f, still, { cut: 1, fin: 'pull', open: s.gift ? 1 : undefined }, x);
  }
  const tall = men[m].height, side = at[m][0] < 250 ? -1 : 1;
  const caught: Mark[] = [[0, f.at, h, ''], [0.5, at, m, ''], [0.8, at, m, ''], [1, at, m, '']];
  const go = pass ? caught : still;
  if (e.block !== undefined) {
    const blk = role(e.block), reb = [4, 3, 2, 1, 0].find((i) => i !== blk && i !== m) ?? 0;
    at[m] = [250 + side * Math.max(50, Math.abs(at[m][0] - 250)), Math.max(118, at[m][1])];
    return spec(f, go, { cut: 1, fin: s.kind === 'post' || s.how === 'floater' ? 'floater' : 'drive', rp: [-70, 250 - side * 90] }, { ...(x as object), pts: 0, blk, reb } as never);
  }
  if (s.kind === 'post' && !(e.good && s.how === 'power')) {
    at[m] = [250 + side * 92, 92];
    return spec(f, go, { cut: 1, fin: 'hook', post: 1 }, x);
  }
  if (!e.good || s.how === 'floater') {
    at[m] = [250 + side * Math.min(70, Math.max(44, Math.abs(at[m][0] - 250))), Math.max(150, Math.min(190, at[m][1] + 40))];
    return spec(f, go, { cut: 1, fin: 'floater' }, x);
  }
  if (!pass) return spec(f, still, { cut: 0, fin: 'solo', mv: tall >= 77 ? 'One-hand dunk' : 'Layup' }, x);
  if (s.how === 'lob' && tall >= 78) return spec(f, still, { cut: 0, fin: 'lob' }, x);
  if (s.how === 'power' && tall >= 79) return spec(f, still, { cut: 0, fin: 'power' }, x);
  return spec(f, still, { cut: 0, fin: 'cut', mv: tall >= 79 ? 'One-hand dunk' : 'Layup' }, x);
}
/** The free throw of an and-one. */
export function lineOf(f: Floor, man: number, good: boolean): PlaySpec {
  const o = [0, 1, 2, 3, 4], sh = 4, at = o.map((i) => ids(f.side)[i === sh ? man : i === man ? sh : i]);
  return { n: 'Free throws', s: f.side ? 'b' : 'a', at, df: ids(f.side ? 0 : 1), pts: good ? 1 : 0, big: '', w: '', log: '', quick: 1, sh, next: null } as never;
}
