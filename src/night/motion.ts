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

/**
 * The rows that stay slide to their new places when some of them go, come or trade places; a list that is mostly somebody else is only
 * faded in. Places are kept from the list's own corner, so scrolling in between changes nothing.
 */
export function useSlide(list: RefObject<HTMLElement | null>, keys: string[]): void {
  const was = useRef<{ wide: number; at: Map<string, [number, number]> } | null>(null);
  useLayoutEffect(() => {
    const box = list.current, old = was.current;
    if (!box) return;
    const rows = [...box.children] as HTMLElement[], at = new Map(rows.map((el, i) => [keys[i], [el.offsetLeft, el.offsetTop] as [number, number]]));
    was.current = { wide: box.clientWidth, at };
    if (!old || !old.at.size || !box.clientWidth || old.wide !== box.clientWidth || still()) return;
    if (keys.filter((k) => old.at.has(k)).length < 0.6 * Math.min(keys.length, old.at.size)) return freshen(box);
    const top = box.getBoundingClientRect().top - box.offsetTop, high = window.innerHeight;
    rows.forEach((el, i) => {
      const from = old.at.get(keys[i]), [x, y] = at.get(keys[i])!, seen = (v: number) => top + v > -200 && top + v < high + 100;
      if (!seen(y) && !(from && seen(from[1]))) return;
      if (!from) return void el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
      const dx = from[0] - x, dy = from[1] - y, far = Math.hypot(dx, dy);
      if (!far) return;
      // from across the page he comes the last part of the way
      const k = Math.min(1, 220 / far), moving = el.getAnimations().length > 0;
      el.animate([{ transform: `translate(${dx * k}px, ${dy * k}px)`, ...(k < 1 && !moving ? { opacity: 0 } : null) }, { transform: 'translate(0, 0)', ...(k < 1 && !moving ? { opacity: 1 } : null) }], { duration: 280, easing: EASE, composite: moving ? 'add' : 'replace' });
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
    for (const { removedNodes, target } of list)
      for (const el of removedNodes) {
        if (!(el instanceof HTMLElement) || !el.matches(WINDOWS) || ghosts.has(el) || el.isConnected || !target.isConnected || still()) continue;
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
