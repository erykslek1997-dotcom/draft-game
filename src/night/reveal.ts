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

/** Runs the reveal; `skip` turns everything over at once, `cancel` stops it (the hand is gone). */
export function revealHand(cards: RevealCard[], from: () => DOMRect, onDone: () => void): { skip: () => void; cancel: () => void } {
  let skipped = false;
  let dead = false;
  let live: { finish: () => void }[] = [];
  const part = (c: RevealCard, sel: string) => c.el.querySelector<HTMLElement>(sel);
  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      if (skipped || dead) return resolve();
      const t = window.setTimeout(resolve, ms);
      live.push({ finish: () => (window.clearTimeout(t), resolve()) });
    });
  const order = revealOrder(cards.map((c) => c.prime)).map((i) => cards[i]);
  const best = order[order.length - 1];
  const gold = (best.prime ?? 0) >= 95;
  const all: Animation[] = [];
  const play = (el: Element | null, frames: Keyframe[], ms: number, opts: KeyframeAnimationOptions = {}) => {
    if (!el || dead) return Promise.resolve();
    const a = el.animate(frames, { duration: skipped ? 1 : ms, easing: 'ease-out', fill: 'forwards', ...opts });
    all.push(a);
    live.push(a);
    return a.finished.then(() => undefined, () => undefined);
  };
  const sound = (f: () => void) => {
    if (!skipped && !dead) f();
  };
  for (const c of cards) {
    c.el.style.opacity = '0';
    const n = part(c, '.pc-lab-r b');
    if (n && gold && c === best) n.style.opacity = '0';
  }
  const fly = (c: RevealCard) => {
    const to = c.el.getBoundingClientRect();
    const deck = from();
    const x = deck.left + deck.width / 2 - (to.left + to.width / 2);
    const y = deck.top + deck.height / 2 - (to.top + to.height / 2);
    sound(deckSfx.deal);
    return play(c.el, [{ opacity: 1, transform: `translate(${x}px, ${y}px) scale(0.3) rotate(-10deg)` }, { opacity: 1, transform: 'none' }], MS.fly, { easing: 'cubic-bezier(0.2, 0.8, 0.25, 1)' });
  };
  // Half a turn to edge-on, the back goes, the other half: no 3D layers to keep on a phone.
  const flip = (c: RevealCard, ms: number, scale = 1) => {
    sound(deckSfx.flip);
    const t = (deg: number) => `perspective(1000px) scale(${scale}) rotateY(${deg}deg)`;
    void play(part(c, '.rv-back'), [{ opacity: 1 }, { opacity: 1, offset: 0.42 }, { opacity: 0, offset: 0.421 }, { opacity: 0 }], ms, { easing: 'linear' });
    return play(c.el, [{ transform: t(0), easing: 'ease-in' }, { transform: t(90), offset: 0.42 }, { transform: t(-90), offset: 0.421, easing: 'ease-out' }, { transform: t(7), offset: 0.85, easing: 'ease-in-out' }, { transform: t(0) }], ms, { easing: 'linear' });
  };
  const stamp = (c: RevealCard) => {
    sound(deckSfx.stamp);
    return play(part(c, '.pc-lab-r b'), [{ opacity: 0, transform: 'scale(1.9)' }, { opacity: 1, transform: 'scale(0.96)', offset: 0.75 }, { opacity: 1, transform: 'none' }], MS.goldStamp, { easing: 'cubic-bezier(0.3, 0, 0.6, 1)' });
  };
  const clean = () => {
    for (const a of all) a.cancel();
    for (const c of cards) {
      c.el.style.opacity = '';
      c.el.style.zIndex = '';
      c.el.classList.remove('rv-hot');
      const n = part(c, '.pc-lab-r b');
      if (n) n.style.opacity = '';
    }
  };
  void (async () => {
    await Promise.all(cards.map((c, i) => wait(i * MS.flyStep).then(() => fly(c))));
    await wait(MS.settle);
    if (gold && !dead) best.el.classList.add('rv-hot');
    for (const c of order.slice(0, -1)) {
      void flip(c, MS.flip);
      await wait(MS.flipStep);
    }
    await wait(MS.beforeBest);
    if (!gold) {
      await wait(MS.bestPause);
      await flip(best, MS.bestFlip);
    } else {
      const rest = cards.filter((c) => c !== best);
      best.el.style.zIndex = '3';
      for (const c of rest) void play(c.el, [{ opacity: 1 }, { opacity: 0.3 }], 500);
      void play(best.el, [{ transform: 'none' }, { transform: 'scale(1.06)' }], 900);
      await wait(MS.goldPause);
      await flip(best, MS.goldFlip, 1.06);
      best.el.classList.remove('rv-hot');
      await stamp(best);
      sound(deckSfx.jackpot);
      sound(() => buzz([20, 40, 60]));
      void play(part(best, '.rv-flash'), [{ opacity: 0.95 }, { opacity: 0 }], 840);
      void play(part(best, '.rv-ring'), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.28)' }], 1200);
      void play(part(best, '.rv-shine i'), [{ transform: 'translateX(-120%)' }, { transform: 'translateX(120%)' }], 1500);
      void play(best.el.parentElement, [{ transform: 'none' }, { transform: 'translate(-4px, 2px)' }, { transform: 'translate(4px, -2px)' }, { transform: 'translate(-2px, 1px)' }, { transform: 'none' }], 320, { fill: 'none' });
      await wait(MS.goldAfter);
      for (const c of rest) void play(c.el, [{ opacity: 0.3 }, { opacity: 1 }], 500);
      await play(best.el, [{ transform: 'scale(1.06)' }, { transform: 'none' }], 500);
    }
    if (dead) return;
    clean();
    onDone();
  })();
  const finish = () => {
    const now = live;
    live = [];
    for (const a of now) a.finish();
  };
  return {
    skip: () => {
      if (skipped) return;
      skipped = true;
      finish();
    },
    cancel: () => {
      dead = true;
      finish();
      clean();
    },
  };
}
