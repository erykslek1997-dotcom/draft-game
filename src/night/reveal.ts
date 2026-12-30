import { deckSfx } from '../components/deckSounds';
import { buzz } from './frame';

/* ---- one movement, drawn point by point ---- */

/** A frame of a 60 Hz screen: every path below is laid out as one point a frame, so a card never brakes where two halves of it meet. */
const TICK = 1000 / 60;
/** The CSS curve, as a function of time. */
export function bezier(x1: number, y1: number, x2: number, y2: number): (u: number) => number {
  const on = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (u) => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 18; i++) {
      const m = (lo + hi) / 2;
      if (on(x1, x2, m) < u) lo = m;
      else hi = m;
    }
    return on(y1, y2, (lo + hi) / 2);
  };
}
/** Off the mark at once, soft at the end. */
const RISE = bezier(0.2, 0.8, 0.25, 1);
/** A hair back, away, and a long slide to a stop, the way a card runs on a table. */
const THROW = bezier(0.5, -0.05, 0.14, 1);
/** Pushed over by a finger: from rest, past the end by two per cent and back. */
const push = (u: number) => {
  const w = 8.6, z = 0.78, d = w * Math.sqrt(1 - z * z);
  return u >= 1 ? 1 : 1 - Math.exp(-z * w * u) * (Math.cos(d * u) + ((z * w) / d) * Math.sin(d * u));
};
/** Up and down again, from rest to rest, within `of` of the time. */
const hop = (u: number, of: number) => (u >= of ? 0 : Math.sin((Math.PI * u) / of) ** 2);
/** `f(0)` to `f(1)`, a point a frame. */
export const along = (ms: number, f: (u: number) => Keyframe): Keyframe[] => {
  const n = Math.max(2, Math.ceil(ms / TICK));
  return Array.from({ length: n + 1 }, (_, i) => ({ ...f(i / n), offset: i / n }));
};

/**
 * A card turning over, as frames for the card, its back and the shade on it: up off the table, over with its edge at you, down again.
 * `spins`: whole turns before that. Half a turn at a time shows one side, so a phone keeps no 3D layers.
 */
function turnOver(ms: number, dir: number, size: number, spins = 0): { card: Keyframe[]; back: Keyframe[]; shade: Keyframe[]; lift: Keyframe[]; edges: number[] } {
  const whole = 180 + 360 * spins, n = Math.ceil(ms / TICK), up = 0.62;
  const card: Keyframe[] = [], back: Keyframe[] = [], edges: number[] = [];
  const pose = (u: number, deg: number, side: number) => {
    const h = hop(u, up);
    return `perspective(900px) translateY(${(-24 * h).toFixed(2)}px) scale(${(size * (1 + 0.07 * h)).toFixed(4)}) rotateY(${((deg - 180 * side) * dir).toFixed(2)}deg) rotateZ(${(-2 * h * dir).toFixed(2)}deg)`;
  };
  let was = 0;
  for (let i = 0; i <= n; i++) {
    const u = i / n, deg = whole * push(u), side = Math.round(deg / 180);
    if (side !== was) {
      // between these two frames it stood edge-on: one side ends there and the other begins
      const edge = 180 * Math.min(side, was) + 90;
      let lo = (i - 1) / n, hi = u;
      for (let k = 0; k < 12; k++) {
        const m = (lo + hi) / 2;
        if (whole * push(m) < edge) lo = m;
        else hi = m;
      }
      card.push({ transform: pose(lo, edge, was), offset: lo }, { transform: pose(lo, edge, side), offset: lo + 1e-4 });
      back.push({ opacity: was % 2 ? 0 : 1, offset: lo }, { opacity: side % 2 ? 0 : 1, offset: lo + 1e-4 });
      edges.push(lo);
      was = side;
    }
    if (u > (edges[edges.length - 1] ?? -1) + 1e-4) card.push({ transform: pose(u, deg, side), offset: u });
  }
  return {
    card,
    back: [{ opacity: 1, offset: 0 }, ...back, { opacity: 0, offset: 1 }],
    shade: along(ms, (u) => ({ opacity: 0.6 * Math.sin((whole * push(u) * Math.PI) / 180) ** 2 })),
    lift: along(ms, (u) => ({ opacity: hop(u, up) })),
    edges,
  };
}

/**
 * The card reveal (2026-12-23, the user: "brakuje jakiegoś momentu gdzie odkrywamy te karty"; the tempo sits
 * between the mock-up's two, "z zwolnieniem lepsze", then "troszkę szybciej"): the hand lands face down, turns over from the weakest
 * to the best. A PRIME 95+ glows gold before it turns, slower, the rest dimmed, and only his number is
 * stamped on ("te wskakujące cyferki nie wiem czy są przesadą": on every card it was too much).
 * Plain Web Animations on the hand's own elements, so nothing is mounted twice and the cards stay put.
 */
const MS = {
  fly: 720,
  flyStep: 130,
  settle: 360,
  flip: 760,
  flipStep: 430,
  beforeBest: 450,
  bestPause: 250,
  bestFlip: 860,
  goldPause: 900,
  goldFlip: 1150,
  goldStamp: 450,
  goldAfter: 800,
};

export interface RevealCard {
  /** The card's cell in the hand (`.hand-c`). */
  el: HTMLElement;
  /** His PRIME; null for the face-down Joker, who turns next to last whatever he hides. */
  prime: number | null;
}

/** The turning order: weakest first, the best last, the Joker just before him. */
export function revealOrder(primes: (number | null)[]): number[] {
  const known = primes.map((p, i) => [p, i] as const).filter((x): x is readonly [number, number] => x[0] !== null).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  const jokers = primes.flatMap((p, i) => (p === null ? [i] : []));
  return [...known.slice(0, -1), ...jokers, ...known.slice(-1)];
}

/**
 * Runs the reveal; `skip` turns everything over at once, `cancel` stops it (the hand is gone).
 *
 * 2026-12-23 (the user on Android Chrome: "przycina / szarpie", "wygląda tanio"): the whole reveal
 * is laid out up front as delayed Web Animations, so the compositor keeps its rhythm even when the
 * main thread is busy; only the sounds and two class switches wait on timers.
 */
export function revealHand(cards: RevealCard[], from: () => DOMRect, deck: HTMLElement | null, onDone: () => void): { skip: () => void; cancel: () => void } {
  let over = false;
  const anims: Animation[] = [];
  const timers: number[] = [];
  const part = (c: RevealCard, sel: string) => c.el.querySelector<HTMLElement>(sel);
  const order = revealOrder(cards.map((c) => c.prime)).map((i) => cards[i]);
  const best = order[order.length - 1];
  const gold = (best.prime ?? 0) >= 95;
  const at = (ms: number, f: () => void) => {
    timers.push(window.setTimeout(() => !over && f(), ms));
  };
  const play = (el: Element | null, frames: Keyframe[], ms: number, delay: number, opts: KeyframeAnimationOptions = {}) => {
    if (!el) return;
    anims.push(el.animate(frames, { duration: ms, delay, easing: 'ease-out', fill: 'forwards', ...opts }));
  };
  for (const c of cards) {
    c.el.style.opacity = '0';
    const n = part(c, '.pc-lab-r b');
    if (n && gold && c === best) n.style.opacity = '0';
  }

  // The deal: each card leaves the deck small and turned, lands a touch high and drops into place.
  const deckBox = from();
  cards.forEach((c, i) => {
    const t = i * MS.flyStep;
    const to = c.el.getBoundingClientRect();
    const x = deckBox.left + deckBox.width / 2 - (to.left + to.width / 2);
    const y = deckBox.top + deckBox.height / 2 - (to.top + to.height / 2);
    at(t, deckSfx.deal);
    play(
      c.el,
      along(MS.fly, (u) => {
        const e = THROW(u), air = Math.sin(Math.PI * Math.min(1, Math.max(0, e)));
        return { opacity: 1, transform: `translate(${(x * (1 - e)).toFixed(2)}px, ${(y * (1 - e) - 18 * air).toFixed(2)}px) scale(${(0.3 + 0.7 * e + 0.05 * air).toFixed(4)}) rotate(${(-10 * (1 - e) + 3 * air).toFixed(2)}deg)` };
      }),
      MS.fly,
      t,
      { easing: 'linear' },
    );
    // its empty slot goes as it lands
    play(c.el.parentElement, [{ opacity: 1 }, { opacity: 0 }], 160, t + MS.fly - 200, { pseudoElement: '::before' });
    play(part(c, '.rv-lift'), along(MS.fly, (u) => ({ opacity: Math.sin(Math.PI * Math.min(1, Math.max(0, THROW(u)))) })), MS.fly, t, { easing: 'linear' });
    play(deck, [{ transform: 'none' }, { transform: 'translate(2px, -4px) rotate(-2deg)', offset: 0.35 }, { transform: 'none' }], 260, t, { fill: 'none' });
  });

  const flip = (c: RevealCard, t: number, ms: number, scale = 1) => {
    const f = turnOver(ms, 1, scale);
    at(t + f.edges[0] * ms - 30, deckSfx.flip);
    play(c.el, f.card, ms, t, { easing: 'linear' });
    play(part(c, '.rv-back'), f.back, ms, t, { easing: 'linear' });
    play(part(c, '.rv-shade'), f.shade, ms, t, { easing: 'linear' });
    play(part(c, '.rv-lift'), f.lift, ms, t, { easing: 'linear' });
  };

  let t = (cards.length - 1) * MS.flyStep + MS.fly + MS.settle;
  if (gold) at(t, () => best.el.classList.add('rv-hot'));
  for (const c of order.slice(0, -1)) {
    flip(c, t, MS.flip);
    t += MS.flipStep;
  }
  t += MS.beforeBest;
  if (!gold) {
    t += MS.bestPause;
    flip(best, t, MS.bestFlip);
    t += MS.bestFlip;
  } else {
    const rest = cards.filter((c) => c !== best);
    at(t, () => (best.el.style.zIndex = '3'));
    for (const c of rest) play(c.el, [{ opacity: 1 }, { opacity: 0.3 }], 500, t);
    play(best.el, [{ transform: 'none' }, { transform: 'scale(1.06)' }], 900, t);
    t += MS.goldPause;
    flip(best, t, MS.goldFlip, 1.06);
    t += MS.goldFlip;
    at(t, () => best.el.classList.remove('rv-hot'));
    at(t, deckSfx.stamp);
    play(part(best, '.pc-lab-r b'), [{ opacity: 0, transform: 'scale(1.9)' }, { opacity: 1, transform: 'scale(0.96)', offset: 0.75 }, { opacity: 1, transform: 'none' }], MS.goldStamp, t, { easing: 'cubic-bezier(0.3, 0, 0.6, 1)' });
    t += MS.goldStamp;
    at(t, deckSfx.jackpot);
    at(t, () => buzz([20, 40, 60]));
    play(part(best, '.rv-flash'), [{ opacity: 0.95 }, { opacity: 0 }], 840, t);
    play(part(best, '.rv-ring'), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.28)' }], 1200, t);
    play(part(best, '.rv-shine i'), [{ transform: 'translateX(-120%)' }, { transform: 'translateX(120%)' }], 1500, t);
    play(best.el.parentElement, [{ transform: 'none' }, { transform: 'translate(-4px, 2px)' }, { transform: 'translate(4px, -2px)' }, { transform: 'translate(-2px, 1px)' }, { transform: 'none' }], 320, t, { fill: 'none' });
    t += MS.goldAfter;
    for (const c of rest) play(c.el, [{ opacity: 0.3 }, { opacity: 1 }], 500, t);
    play(best.el, [{ transform: 'scale(1.06)' }, { transform: 'none' }], 500, t);
    t += 500;
  }

  const clean = () => {
    for (const id of timers) window.clearTimeout(id);
    for (const a of anims) a.cancel();
    for (const c of cards) {
      c.el.style.opacity = '';
      c.el.style.zIndex = '';
      c.el.classList.remove('rv-hot');
      const n = part(c, '.pc-lab-r b');
      if (n) n.style.opacity = '';
    }
  };
  const end = () => {
    if (over) return;
    over = true;
    clean();
    onDone();
  };
  timers.push(window.setTimeout(end, t));
  return {
    skip: end,
    cancel: () => {
      over = true;
      clean();
    },
  };
}

/** A hand you turn over yourself. */
export interface OpenHand {
  /** Turns that card over, towards `dir` (1: its right edge comes at you); false when it is over already, or still on its way. */
  turn: (i: number, dir?: number) => boolean;
  /** Turns over whatever still lies face down, the best one last. */
  all: () => void;
  cancel: () => void;
}
/**
 * Slow enough to follow one card (2026-12-30, the user, after a round of making it quicker: the cards still go far too fast, "zwłaszcza AI").
 * The Machine's are thrown the same, and turn over one after another once all of them lie there.
 */
const PACE = { up: 560, upStep: 80, hold: 60, out: 940, outStep: 170, /** So much of the throw, and he lies there: the rest is less than a pixel. */ lies: 0.88, flip: 900, flipStep: 420, /** The Machine's cards leave time to see each of them. */ itsStep: 560, /** Before the first of the Machine's turns, and before a star. */ wait: 260, hush: 700, gold: 1350, stamp: 420, after: 800, back: 420 };
/** When the empty pack may go to the side: the cards are out of it. */
export const outOfPack = (n: number): number => (n - 1) * PACE.upStep + PACE.up * 0.8;

/**
 * The cards out of a pack (2026-12-30, the user: "kontrolujemy kiedy się otwiera", then "animację tych kart można poprawić", then
 * "płynność, tempo"): they jump out of its mouth as a fan and each slides to its place in one throw. They lie face down until you turn
 * them, the first one while the last is still on its way; a PRIME 95+ gets his moment, whenever you come to him. `onUp` says how many
 * still lie face down. `auto`: the Machine's.
 */
export function openHand(cards: RevealCard[], pack: DOMRect, onUp: (left: number) => void, onDone: () => void, auto = false): OpenHand {
  let over = false, busy = 0, asked = false;
  const anims: Animation[] = [], timers: number[] = [], state = cards.map((): 'air' | 'down' | 'up' => 'air');
  const part = (c: RevealCard, sel: string) => c.el.querySelector<HTMLElement>(sel), star = (c: RevealCard) => (c.prime ?? 0) >= 95;
  const at = (ms: number, f: () => void) => void timers.push(window.setTimeout(() => !over && f(), ms));
  const play = (el: Element | null, frames: Keyframe[], ms: number, delay: number, opts: KeyframeAnimationOptions = {}) => {
    if (el) anims.push(el.animate(frames, { duration: ms, delay, easing: 'linear', fill: 'forwards', ...opts }));
  };
  // everything is measured first and changed after: one layout and not two
  const places = cards.map((c) => c.el.getBoundingClientRect()), hand = cards[0]?.el.closest('.hand');
  hand?.classList.add('out');
  for (const c of cards) {
    c.el.classList.add('down');
    const n = part(c, '.pc-lab-r b');
    if (n && star(c)) n.style.opacity = '0';
  }
  const n = cards.length, half = (n - 1) / 2, up = PACE.up, out = PACE.out, hang = (n - 1) * PACE.upStep + up + PACE.hold;
  const lies = (i: number) => hang + i * PACE.outStep + out * PACE.lies;
  cards.forEach((c, i) => {
    const o = i - half, to = places[i], k = Math.min((pack.width * 0.72) / to.width, (pack.height * 0.74) / to.height);
    const x = pack.left + pack.width / 2 - (to.left + to.width / 2), y = pack.top + pack.height / 2 - (to.top + to.height / 2), y0 = y + pack.height * 0.12;
    // the middle of the fan stands highest, and it opens from its foot
    const fx = x + o * pack.width * 0.27, fy = y - pack.height * 0.5 + Math.abs(o) ** 1.6 * 11, lean = o * 11;
    const rise = i * PACE.upStep, leave = hang + i * PACE.outStep, ms = leave + out - rise, side = Math.sign(fx) || 1, arc = Math.min(46, Math.hypot(fx, fy) * 0.11);
    const when = (u: number): [number, number] => [RISE((u * ms) / up), THROW((u * ms - (leave - rise)) / out)];
    at(rise + 30, deckSfx.deal);
    at(leave + out * 0.62, deckSfx.land);
    // a hand is laid down from left to right, so the last thrown lies on top while it flies
    c.el.style.zIndex = String(i + 1);
    play(
      c.el,
      along(ms, (u) => {
        const [a, b] = when(u), air = Math.sin(Math.PI * Math.min(1, Math.max(0, b))), px = (x + (fx - x) * a) * (1 - b), py = (y0 + (fy - y0) * a) * (1 - b) - arc * air, size = k * (0.94 + 0.06 * a);
        return { transform: `translate(${px.toFixed(2)}px, ${py.toFixed(2)}px) scale(${(size + (1 - size) * b + 0.05 * air).toFixed(4)}) rotate(${(lean * a * (1 - b) - side * 5 * air).toFixed(2)}deg)` };
      }),
      ms,
      rise,
      { fill: 'both' },
    );
    play(
      part(c, '.rv-lift'),
      along(ms, (u) => {
        const b = Math.min(1, Math.max(0, when(u)[1]));
        return { opacity: 0.4 * (1 - b) + 0.6 * Math.sin(Math.PI * b) };
      }),
      ms,
      rise,
      { fill: 'both' },
    );
    // the light runs over its back as it slides
    play(part(c, '.rv-gleam i'), [{ transform: 'translateX(-130%)' }, { transform: 'translateX(130%)' }], 900, leave + out * 0.35, { easing: 'ease-in-out' });
    at(lies(i), () => {
      state[i] = 'down';
      c.el.style.zIndex = '';
    });
  });
  at(lies(n - 1), () => {
    hand?.classList.remove('out');
    hand?.classList.add('lie');
    if (auto) at(PACE.wait, all);
    else onUp(state.filter((s) => s !== 'up').length);
  });
  const clean = () => {
    for (const id of timers) window.clearTimeout(id);
    for (const a of anims) a.cancel();
    anims.length = 0;
    hand?.classList.remove('out', 'lie');
    for (const c of cards) {
      c.el.style.zIndex = '';
      c.el.classList.remove('down', 'turned', 'rv-hot');
      const n = part(c, '.pc-lab-r b');
      if (n) n.style.opacity = '';
    }
  };
  const finish = () => {
    busy--;
    if (busy || state.some((s) => s !== 'up')) return;
    over = true;
    clean();
    onDone();
  };
  const flip = (c: RevealCard, t: number, ms: number, size: number, dir: number, spins = 0) => {
    const f = turnOver(ms, dir, size, spins);
    for (const e of f.edges) at(t + e * ms - 30, deckSfx.flip);
    play(c.el, f.card, ms, t);
    play(part(c, '.rv-back'), f.back, ms, t);
    play(part(c, '.rv-shade'), f.shade, ms, t);
    play(part(c, '.rv-lift'), f.lift, ms, t);
    return t + ms * 0.56;
  };
  /** Gold flash, ring and shine, for somebody at 95 or more. */
  const shine = (c: RevealCard, t: number) => {
    play(part(c, '.rv-flash'), [{ opacity: 0.95 }, { opacity: 0 }], 700, t, { easing: 'ease-out' });
    play(part(c, '.rv-ring'), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.28)' }], 1000, t, { easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' });
    play(part(c, '.rv-shine i'), [{ transform: 'translateX(-120%)' }, { transform: 'translateX(120%)' }], 1000, t, { easing: 'ease-in-out' });
  };
  function turn(i: number, dir = 1): boolean {
    const c = cards[i];
    if (over || !c || state[i] !== 'down') return false;
    state[i] = 'up';
    busy++;
    c.el.classList.add('turned');
    c.el.style.zIndex = '3';
    if (!auto && hand?.classList.contains('lie')) onUp(state.filter((s) => s !== 'up').length);
    if (!star(c) || auto) {
      if (!auto) buzz(8);
      const ms = PACE.flip, down = flip(c, 0, ms, 1, dir), num = part(c, '.pc-lab-r b');
      if (num) num.style.opacity = '';
      at(down, deckSfx.land);
      if (star(c)) shine(c, down);
      else {
        play(part(c, '.rv-ring'), [{ opacity: 0.5, transform: 'none' }, { opacity: 0, transform: 'scale(1.08)' }], 420, down, { easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' });
        play(part(c, '.rv-shine i'), [{ transform: 'translateX(-120%)', opacity: 0.5 }, { transform: 'translateX(120%)', opacity: 0.5 }], 560, down - 80, { easing: 'ease-in-out' });
      }
      at(ms * 0.9, () => (c.el.style.zIndex = ''));
      at(ms + (star(c) ? 420 : 0), finish);
      return true;
    }
    // he shakes under a gold light before he turns, the others go dark, and his number is stamped on
    const rest = cards.filter((x) => x !== c), hush = PACE.hush;
    let t = hush;
    buzz(12);
    c.el.classList.add('rv-hot');
    for (const x of rest) play(x.el, [{ opacity: 1 }, { opacity: 0.3 }], 300, 0, { easing: 'ease-out' });
    play(c.el, along(hush, (u) => ({ transform: `perspective(900px) translateY(0px) scale(${(1 + 0.06 * u * u * (3 - 2 * u)).toFixed(4)}) rotateY(0deg) rotateZ(${(1.5 * u * (1 - u ** 6) * Math.sin(u * hush * 0.058)).toFixed(2)}deg)` })), hush, 0);
    const down = flip(c, t, PACE.gold, 1.06, dir, 1);
    at(down, deckSfx.land);
    // the stamp comes down while the last of the turn dies away
    t += PACE.gold * 0.62;
    at(t, () => (c.el.classList.remove('rv-hot'), deckSfx.stamp()));
    play(part(c, '.pc-lab-r b'), [{ opacity: 0, transform: 'scale(1.9)' }, { opacity: 1, transform: 'scale(0.96)', offset: 0.75 }, { opacity: 1, transform: 'none' }], PACE.stamp, t, { easing: 'cubic-bezier(0.3, 0, 0.6, 1)' });
    t += PACE.stamp * 0.75;
    at(t, () => (deckSfx.jackpot(), buzz([20, 40, 60])));
    shine(c, t);
    play(c.el.parentElement, [{ transform: 'none' }, { transform: 'translate(-3px, 2px)' }, { transform: 'translate(3px, -2px)' }, { transform: 'translate(-1px, 1px)' }, { transform: 'none' }], 260, t, { fill: 'none' });
    t += PACE.after;
    for (const x of rest) play(x.el, [{ opacity: 0.3 }, { opacity: 1 }], PACE.back, t, { easing: 'ease-out' });
    play(c.el, [{ transform: 'perspective(900px) translateY(0px) scale(1.06) rotateY(0deg) rotateZ(0deg)' }, { transform: 'perspective(900px) translateY(0px) scale(1) rotateY(0deg) rotateZ(0deg)' }], PACE.back, t, { easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
    at(t + PACE.back, () => (c.el.style.zIndex = ''));
    at(t + PACE.back, finish);
    return true;
  }
  const all = () => {
    if (asked || state.includes('air')) return;
    asked = true;
    const left = revealOrder(cards.map((c) => c.prime)).filter((i) => state[i] === 'down'), last = left[left.length - 1];
    // a star waits until the others lie face up
    left.forEach((i, n) => at(n * (auto ? PACE.itsStep : PACE.flipStep) + (n && i === last && star(cards[i]) ? 500 : 0), () => turn(i)));
  };
  return {
    turn,
    all,
    cancel: () => {
      over = true;
      clean();
    },
  };
}
