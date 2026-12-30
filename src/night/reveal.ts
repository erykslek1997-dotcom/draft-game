import { deckSfx } from '../components/deckSounds';
import { buzz } from './frame';

/**
 * The card reveal (2026-12-23, the user: "brakuje jakiegoś momentu gdzie odkrywamy te karty"; the tempo sits
 * between the mock-up's two, "z zwolnieniem lepsze", then "troszkę szybciej"): the hand lands face down, turns over from the weakest
 * to the best. A PRIME 95+ glows gold before it turns, slower, the rest dimmed, and only his number is
 * stamped on ("te wskakujące cyferki nie wiem czy są przesadą": on every card it was too much).
 * Plain Web Animations on the hand's own elements, so nothing is mounted twice and the cards stay put.
 */
const MS = {
  fly: 560,
  flyStep: 130,
  settle: 360,
  flip: 640,
  flipStep: 430,
  beforeBest: 450,
  bestPause: 250,
  bestFlip: 760,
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
 * main thread is busy; only the sounds and two class switches wait on timers. A card is tossed in
 * lifted, with its shadow, and drops into its slot; it rises a little as it turns, and the face
 * darkens towards edge-on, so the turn reads as a card and not a flat squash.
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
      [
        { opacity: 1, transform: `translate(${x}px, ${y}px) scale(0.3) rotate(-10deg)`, easing: 'cubic-bezier(0.2, 0.75, 0.35, 1)' },
        { opacity: 1, transform: 'translate(0, -14px) scale(1.04) rotate(1.5deg)', offset: 0.7, easing: 'cubic-bezier(0.45, 0, 0.6, 1)' },
        { opacity: 1, transform: 'none' },
      ],
      MS.fly,
      t,
      { easing: 'linear' },
    );
    // its empty slot goes as it lands
    play(c.el.parentElement, [{ opacity: 1 }, { opacity: 0 }], 160, t + MS.fly - 120, { pseudoElement: '::before' });
    play(part(c, '.rv-lift'), [{ opacity: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], MS.fly, t, { easing: 'linear' });
    play(deck, [{ transform: 'none' }, { transform: 'translate(2px, -4px) rotate(-2deg)', offset: 0.35 }, { transform: 'none' }], 260, t, { fill: 'none' });
  });

  // Half a turn to edge-on, the back goes, the other half: no 3D layers to keep on a phone.
  const flip = (c: RevealCard, t: number, ms: number, scale = 1) => {
    at(t, deckSfx.flip);
    const tf = (deg: number, y: number, s: number) => `perspective(1000px) translateY(${y}px) scale(${s}) rotateY(${deg}deg)`;
    const up = scale * 1.04;
    play(part(c, '.rv-back'), [{ opacity: 1 }, { opacity: 1, offset: 0.42 }, { opacity: 0, offset: 0.421 }, { opacity: 0 }], ms, t, { easing: 'linear' });
    play(part(c, '.rv-shade'), [{ opacity: 0, easing: 'ease-in' }, { opacity: 0.55, offset: 0.42 }, { opacity: 0.55, offset: 0.421, easing: 'ease-out' }, { opacity: 0, offset: 0.8 }, { opacity: 0 }], ms, t, { easing: 'linear' });
    play(
      c.el,
      [
        { transform: tf(0, 0, scale), easing: 'ease-in' },
        { transform: tf(90, -12, up), offset: 0.42 },
        { transform: tf(-90, -12, up), offset: 0.421, easing: 'ease-out' },
        { transform: tf(7, -2, scale), offset: 0.85, easing: 'ease-in-out' },
        { transform: tf(0, 0, scale) },
      ],
      ms,
      t,
      { easing: 'linear' },
    );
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
const YOURS = { up: 380, upStep: 38, hold: 150, out: 520, outStep: 88, flip: 640, flipStep: 240, hush: 520, gold: 1250, stamp: 420, after: 700 };

/**
 * The cards out of a pack (2026-12-30, the user: "kontrolujemy kiedy się otwiera", then "animację tych kart można poprawić"): they jump out
 * of its mouth as a fan, hang there a moment, and each is thrown to its place, where it hits the table and gives a little. They lie face
 * down until you turn them; a PRIME 95+ still gets his moment, whenever you come to him. `onUp` says how many still lie face down.
 * `auto`: nobody turns the Machine's, they turn by themselves and quicker.
 */
export function openHand(cards: RevealCard[], pack: DOMRect, onUp: (left: number) => void, onDone: () => void, auto = false): OpenHand {
  let over = false, landed = false, busy = 0;
  const anims: Animation[] = [], timers: number[] = [], state = cards.map((): 'down' | 'up' => 'down'), pace = auto ? 0.8 : 1;
  const part = (c: RevealCard, sel: string) => c.el.querySelector<HTMLElement>(sel), star = (c: RevealCard) => (c.prime ?? 0) >= 95;
  const at = (ms: number, f: () => void) => void timers.push(window.setTimeout(() => !over && f(), ms));
  const play = (el: Element | null, frames: Keyframe[], ms: number, delay: number, opts: KeyframeAnimationOptions = {}) => {
    if (el) anims.push(el.animate(frames, { duration: ms, delay, easing: 'ease-out', fill: 'forwards', ...opts }));
  };
  const stop = () => {
    for (const a of anims) a.cancel();
    anims.length = 0;
  };
  for (const c of cards) {
    c.el.classList.add('down');
    const n = part(c, '.pc-lab-r b');
    if (n && star(c)) n.style.opacity = '0';
  }
  const hand = cards[0]?.el.closest('.hand');
  hand?.classList.add('out');
  const n = cards.length, half = (n - 1) / 2, up = YOURS.up * pace, hang = (n - 1) * YOURS.upStep * pace + up + YOURS.hold * pace, out = YOURS.out * pace;
  const places = cards.map((c) => c.el.getBoundingClientRect());
  cards.forEach((c, i) => {
    const o = i - half, to = places[i], k = Math.min((pack.width * 0.72) / to.width, (pack.height * 0.74) / to.height);
    const x = pack.left + pack.width / 2 - (to.left + to.width / 2), y = pack.top + pack.height / 2 - (to.top + to.height / 2);
    // the middle of the fan stands highest, and it opens from its foot
    const fx = x + o * pack.width * 0.27, fy = y - pack.height * 0.5 + Math.abs(o) ** 1.6 * 11, lean = o * 11;
    const rise = i * YOURS.upStep * pace, leave = hang + i * YOURS.outStep * pace, end = leave + out, ms = end - rise, f = (t: number) => Math.min(1, Math.max(0, (t - rise) / ms));
    const side = Math.sign(fx) || 1;
    at(rise + 40, deckSfx.deal);
    at(leave + out * 0.78, deckSfx.land);
    // a hand is laid down from left to right, so the last thrown lies on top while it flies
    c.el.style.zIndex = String(i + 1);
    play(
      c.el,
      [
        { transform: `translate(${x}px, ${y + pack.height * 0.12}px) scale(${k * 0.94}) rotate(0deg)`, easing: 'cubic-bezier(0.15, 0.75, 0.3, 1)' },
        { transform: `translate(${fx}px, ${fy - 16}px) scale(${k}) rotate(${lean * 1.12}deg)`, offset: f(rise + up * 0.72), easing: 'ease-in-out' },
        { transform: `translate(${fx}px, ${fy}px) scale(${k}) rotate(${lean}deg)`, offset: f(rise + up), easing: 'linear' },
        { transform: `translate(${fx}px, ${fy - 5}px) scale(${k}) rotate(${lean}deg)`, offset: f(leave), easing: 'cubic-bezier(0.5, 0, 0.55, 0.9)' },
        { transform: `translate(${fx * 0.34}px, ${fy * 0.42 - 26}px) scale(${1 + (k - 1) * 0.4 + 0.06}) rotate(${-side * 5 + lean * 0.3}deg)`, offset: f(leave + out * 0.5), easing: 'cubic-bezier(0.3, 0.1, 0.7, 1)' },
        { transform: 'translate(0, 0) scale(0.975) rotate(0deg)', offset: f(leave + out * 0.8), easing: 'ease-out' },
        { transform: `translate(0, -5px) scale(1.012) rotate(${side * 0.7}deg)`, offset: f(leave + out * 0.9), easing: 'ease-in' },
        { transform: 'none' },
      ],
      ms,
      rise,
      { easing: 'linear', fill: 'both' },
    );
    play(part(c, '.rv-lift'), [{ opacity: 0.35 }, { opacity: 1, offset: f(leave + out * 0.5) }, { opacity: 0.1, offset: f(leave + out * 0.8) }, { opacity: 0 }], ms, rise, { easing: 'linear', fill: 'both' });
    // the light runs over its back as it comes down
    play(part(c, '.rv-gleam i'), [{ transform: 'translateX(-130%)' }, { transform: 'translateX(130%)' }], 620, leave + out * 0.55, { easing: 'ease-in-out' });
  });
  at(hang + (n - 1) * YOURS.outStep * pace + out, () => {
    landed = true;
    stop();
    hand?.classList.remove('out');
    hand?.classList.add('lie');
    for (const c of cards) c.el.style.zIndex = '';
    onUp(cards.length);
    if (auto) all();
  });
  const clean = () => {
    for (const id of timers) window.clearTimeout(id);
    stop();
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
    if (busy || state.includes('down')) return;
    over = true;
    clean();
    onDone();
  };
  /** Up off the table, over with its edge at you, and down again with a small knock. `spins`: whole turns before that. */
  const flip = (c: RevealCard, t: number, ms: number, scale: number, dir: number, spins = 0) => {
    const tf = (deg: number, y: number, s: number, z = 0) => `perspective(900px) translateY(${y}px) scale(${s * scale}) rotateY(${(deg * dir).toFixed(1)}deg) rotateZ(${(z * dir).toFixed(1)}deg)`;
    const card: Keyframe[] = [{ transform: tf(0, 0, 1), easing: 'cubic-bezier(0.3, 0, 0.5, 1)' }, { transform: tf(-14, -12, 1.04), offset: 0.17, easing: 'cubic-bezier(0.55, 0, 0.9, 0.6)' }];
    const back: Keyframe[] = [{ opacity: 1 }], shade: Keyframe[] = [{ opacity: 0 }, { opacity: 0, offset: 0.17 }];
    // the times it stands edge-on; between two of them it shows one side
    const edges = Array.from({ length: spins * 2 + 1 }, (_, i) => 0.17 + (0.27 * (i + 1)) / (spins * 2 + 1) + spins * 0.045 * i);
    edges.forEach((e, i) => {
      card.push({ transform: tf(90, -26, 1.1, -2), offset: e }, { transform: tf(-90, -26, 1.1, 2), offset: e + 0.0005, easing: i === edges.length - 1 ? 'cubic-bezier(0.15, 0.6, 0.35, 1)' : 'linear' });
      back.push({ opacity: i % 2 ? 0 : 1, offset: e }, { opacity: i % 2 ? 1 : 0, offset: e + 0.0005 });
      shade.push({ opacity: 0.6, offset: e }, { opacity: 0.1, offset: Math.min(0.98, e + (i === edges.length - 1 ? 0.2 : 0.05)) });
      at(t + e * ms - 40, deckSfx.flip);
    });
    const last = edges[edges.length - 1], rest = 1 - last;
    card.push({ transform: tf(13, -15, 1.06), offset: last + rest * 0.48, easing: 'ease-in-out' }, { transform: tf(-3, 1, 0.985), offset: last + rest * 0.8, easing: 'ease-out' }, { transform: tf(0, 0, 1) });
    play(c.el, card, ms, t, { easing: 'linear' });
    play(part(c, '.rv-back'), [...back, { opacity: 0 }], ms, t, { easing: 'linear' });
    play(part(c, '.rv-shade'), [...shade, { opacity: 0 }], ms, t, { easing: 'linear' });
    play(part(c, '.rv-lift'), [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1, offset: last }, { opacity: 0, offset: last + rest * 0.8 }, { opacity: 0 }], ms, t, { easing: 'linear' });
    return t + (last + rest * 0.72) * ms;
  };
  const turn = (i: number, dir = 1): boolean => {
    const c = cards[i];
    if (!landed || over || !c || state[i] === 'up') return false;
    state[i] = 'up';
    busy++;
    c.el.classList.add('turned');
    c.el.style.zIndex = '3';
    onUp(state.filter((s) => s === 'down').length);
    if (!star(c)) {
      if (!auto) buzz(8);
      const down = flip(c, 0, YOURS.flip * pace, 1, dir);
      at(down, deckSfx.land);
      play(part(c, '.rv-ring'), [{ opacity: 0.55, transform: 'none' }, { opacity: 0, transform: 'scale(1.09)' }], 420, down);
      play(part(c, '.rv-shine i'), [{ transform: 'translateX(-120%)', opacity: 0.5 }, { transform: 'translateX(120%)', opacity: 0.5 }], 620, down - 60, { easing: 'ease-in-out' });
      at(YOURS.flip * pace, () => (c.el.style.zIndex = ''));
      at(YOURS.flip * pace, finish);
      return true;
    }
    // he shakes under a gold light before he turns, the others go dark, and his number is stamped on
    const rest = cards.filter((x) => x !== c);
    let t = YOURS.hush * pace;
    if (!auto) buzz(12);
    c.el.classList.add('rv-hot');
    for (const x of rest) play(x.el, [{ opacity: 1 }, { opacity: 0.3 }], 350, 0);
    play(c.el, [{ transform: 'none' }, ...Array.from({ length: 6 }, (_, k) => ({ transform: `translateY(${-k}px) scale(${1.01 + k * 0.01}) rotate(${(k % 2 ? 1 : -1) * (0.4 + k * 0.16)}deg)`, offset: 0.3 + k * 0.11 })), { transform: 'perspective(900px) translateY(0) scale(1.06)' }], t, 0, { easing: 'linear' });
    const ms = YOURS.gold * pace, down = flip(c, t, ms, 1.06, dir, 1);
    at(down, deckSfx.land);
    t += ms;
    at(t, () => (c.el.classList.remove('rv-hot'), deckSfx.stamp()));
    play(part(c, '.pc-lab-r b'), [{ opacity: 0, transform: 'scale(1.9)' }, { opacity: 1, transform: 'scale(0.96)', offset: 0.75 }, { opacity: 1, transform: 'none' }], YOURS.stamp, t, { easing: 'cubic-bezier(0.3, 0, 0.6, 1)' });
    t += YOURS.stamp;
    at(t, () => (deckSfx.jackpot(), !auto && buzz([20, 40, 60])));
    play(part(c, '.rv-flash'), [{ opacity: 0.95 }, { opacity: 0 }], 840, t);
    play(part(c, '.rv-ring'), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.28)' }], 1200, t);
    play(part(c, '.rv-shine i'), [{ transform: 'translateX(-120%)' }, { transform: 'translateX(120%)' }], 1500, t);
    play(c.el.parentElement, [{ transform: 'none' }, { transform: 'translate(-4px, 2px)' }, { transform: 'translate(4px, -2px)' }, { transform: 'translate(-2px, 1px)' }, { transform: 'none' }], 320, t, { fill: 'none' });
    t += YOURS.after * pace;
    for (const x of rest) play(x.el, [{ opacity: 0.3 }, { opacity: 1 }], 400, t);
    play(c.el, [{ transform: 'scale(1.06)' }, { transform: 'none' }], 400, t);
    at(t + 400, () => (c.el.style.zIndex = ''));
    at(t + 400, finish);
    return true;
  };
  function all() {
    if (!landed) return;
    const left = revealOrder(cards.map((c) => c.prime)).filter((i) => state[i] === 'down');
    left.forEach((i, n) => at(n * YOURS.flipStep * pace + (n && n === left.length - 1 ? 180 : 0), () => turn(i)));
  }
  return {
    turn,
    all,
    cancel: () => {
      over = true;
      clean();
    },
  };
}
