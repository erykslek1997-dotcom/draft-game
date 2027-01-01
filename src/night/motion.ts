import { useLayoutEffect, useRef, type RefObject } from 'react';
import { reducedMotion } from '../settings';

/**
 * One way of moving for every screen (2026-12-29, the user: "poprawa jakości i płynności animacji"). Screens, windows and lists used to
 * change between two frames. Now a screen comes up out of the dark, a window rises and goes the way it came, and a list closes the gap
 * a player leaves. The entrances are in `motion.css`; here is what the styles can't do alone. Only transform and opacity, a quarter of a
 * second at most, nothing with reduced motion, and nobody waits for any of it: a tap works from the first frame.
 */
const EASE = 'cubic-bezier(0.2, 0.8, 0.25, 1)', OUT = 150;
const still = () => reducedMotion() || typeof document.body.animate !== 'function';

/** What is in there changed as a whole: another filter, another order. */
function freshen(el: Element | null | undefined): void {
  if (el && !still()) el.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
}

type Places = Map<string, [number, number]>;
/** The slide a row is on. */
const sliding = new WeakMap<Element, Animation>();
/** Stops it, and says how far from its place the row was. */
function stopSlide(el: Element): [number, number] {
  const now = sliding.get(el);
  if (!now || now.playState !== 'running') return [0, 0];
  const { m41, m42 } = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  now.cancel();
  return [m41, m42];
}

/**
 * The rows that stay slide to their new places when some of them go, come or trade places; a list that is mostly somebody else is only
 * faded in. Places are kept from the list's own corner, so scrolling in between changes nothing. Your pick changes the list twice before
 * the browser draws it (he is gone, and the filter with him): the rows go from what was last seen, not by way of what never was.
 */
export function useSlide(list: RefObject<HTMLElement | null>, keys: string[]): void {
  const was = useRef<{ wide: number; at: Places; before?: Places; frame: unknown } | null>(null);
  useLayoutEffect(() => {
    const box = list.current, old = was.current, frame = document.timeline?.currentTime;
    if (!box) return;
    const rows = [...box.children] as HTMLElement[], at: Places = new Map(rows.map((el, i) => [keys[i], [el.offsetLeft, el.offsetTop]]));
    const unseen = old?.frame === frame, seen = unseen ? old?.before : old?.at;
    was.current = { wide: box.clientWidth, at, before: seen, frame };
    if (!seen?.size || !box.clientWidth || old?.wide !== box.clientWidth || still()) return;
    if (keys.filter((k) => seen.has(k)).length < 0.6 * Math.min(keys.length, seen.size)) {
      rows.forEach(stopSlide);
      return freshen(box);
    }
    const top = box.getBoundingClientRect().top - box.offsetTop, high = window.innerHeight, near = (v: number) => top + v > -200 && top + v < high + 100;
    rows.forEach((el, i) => {
      const from = seen.get(keys[i]), [x, y] = at.get(keys[i])!, rest = stopSlide(el), [ox, oy] = unseen ? [0, 0] : rest;
      if (!near(y) && !(from && near(from[1]))) return;
      if (!from) return void el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
      const dx = from[0] + ox - x, dy = from[1] + oy - y, far = Math.hypot(dx, dy);
      if (!far) return;
      // from across the page, or from the other column, he comes the last part of the way
      const k = Math.min(1, 220 / far, dx ? 40 / Math.abs(dx) : 1), late = k < 1;
      sliding.set(el, el.animate([{ transform: `translate(${dx * k}px, ${dy * k}px)`, ...(late ? { opacity: 0.3 } : null) }, { transform: 'translate(0, 0)', ...(late ? { opacity: 1 } : null) }], { duration: 280, easing: EASE }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys.join('|')]);
}

/**
 * Windows fade out as well. React takes a closed one off the page at once; it is put back for a blink, as a picture nobody can touch,
 * before the browser has drawn anything in between.
 */
const WINDOWS = '.drawer-dim, .dlg, .modal, .pg-sheet, .jr, .jr-dim, .caps-info-overlay';
export function letWindowsGo(): void {
  const ghosts = new WeakSet<Node>(), scrolled = new WeakMap<Element, number>();
  document.addEventListener('scroll', (e) => e.target instanceof Element && scrolled.set(e.target, e.target.scrollTop), { capture: true, passive: true });
  new MutationObserver((list) => {
    // one window opening in place of another (a form and what it leads to) is enough to look at
    const next = list.some((m) => [...m.addedNodes].some((n) => n instanceof HTMLElement && n.matches('.dlg') && !ghosts.has(n)));
    for (const { removedNodes, target } of list)
      for (const el of removedNodes) {
        if (!(el instanceof HTMLElement) || !el.matches(WINDOWS) || ghosts.has(el) || el.isConnected || !target.isConnected || still() || (next && el.matches('.dlg'))) continue;
        ghosts.add(el);
        el.inert = true;
        el.setAttribute('aria-hidden', 'true');
        el.classList.add('goes');
        target.appendChild(el);
        for (const x of [el, ...el.querySelectorAll('*')]) if (scrolled.has(x)) x.scrollTop = scrolled.get(x)!;
        const gone = () => el.remove(), panel = !/dim/.test(el.className);
        el.animate(panel ? [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '0 10px' }] : [{ opacity: 1 }, { opacity: 0 }], { duration: OUT, easing: 'ease-in', fill: 'forwards' }).onfinish = gone;
        window.setTimeout(gone, OUT * 3);
      }
  }).observe(document.body, { childList: true, subtree: true });
}
