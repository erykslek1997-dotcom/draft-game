import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { reducedMotion } from '../settings';

/**
 * A pre-game told part by part (2026-12-30, the user on the All-Time one: "poanimował jakoś żeby nie przytłaczało od razu"). First only
 * the goal and the button stand there. Then come the way to it, the rules, the card and the minutes, each when the one before has been
 * said and when it is on the screen, so on a phone the lower ones wait for the scroll. The button works from the first frame, and a tap
 * anywhere else shows everything at once. It is told once a mode: the next time everything is there. What moves and when is in `story.css`; here is only whose turn it is, and the counting.
 */
const KEY = (mode: string) => `primeball.told.${mode}`;
const told = (mode: string) => {
  try {
    return localStorage.getItem(KEY(mode)) === '1';
  } catch {
    return false;
  }
};
/** Testing, as a new player: everything is told again. */
export function untell(): void {
  try {
    Object.keys(localStorage).forEach((k) => k.startsWith(KEY('')) && localStorage.removeItem(k));
  } catch {
    /* private window */
  }
}
const tell = (mode: string) => {
  try {
    localStorage.setItem(KEY(mode), '1');
  } catch {
    /* private window */
  }
};

export function useStory(root: RefObject<HTMLElement | null>, mode: string): void {
  const end = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || told(mode) || reducedMotion() || typeof el.getAnimations !== 'function') return;
    el.classList.add('story');
    let last: Element | null = null, free = 0;
    const numbers = new Map<Text, string>(), frames = new Set<number>();
    /** Runs a number from `data-from` to what is written there, while its place comes in. */
    const count = (box: HTMLElement, wait: number) => {
      const text = [...box.childNodes].find((n): n is Text => n instanceof Text && /\d/.test(n.data));
      if (!text) return;
      const full = text.data, to = Number(/\d+/.exec(full)![0]), from = Number(box.dataset.from), t0 = performance.now() + wait, ms = 750;
      const write = (v: number) => (text.data = full.replace(/\d+/, String(Math.round(v))));
      numbers.set(text, full);
      write(from);
      let id = 0;
      const step = (now: number) => {
        frames.delete(id);
        const u = Math.min(1, Math.max(0, (now - t0) / ms));
        if (!numbers.has(text)) return;
        write(from + (to - from) * (1 - (1 - u) ** 3));
        if (u < 1) frames.add((id = requestAnimationFrame(step)));
        else numbers.delete(text);
      };
      frames.add((id = requestAnimationFrame(step)));
    };
    const begin = (part: HTMLElement) => {
      part.classList.add('in');
      const moves = part.getAnimations({ subtree: true }).map((a) => a.effect as KeyframeEffect), long = Math.max(0, ...moves.map((m) => Number(m.getComputedTiming().endTime)).filter(Number.isFinite));
      for (const box of part.querySelectorAll<HTMLElement>('[data-from]')) count(box, Math.max(0, ...moves.filter((m) => m.target?.contains(box)).map((m) => m.getTiming().delay ?? 0)));
      last = part;
      free = performance.now() + long - 300;
    };
    /** How much of it can be seen, 0 to 1; on a phone the button lies over the bottom of the page. */
    const go = el.querySelector('.d5i-go'), over = go && getComputedStyle(go).position === 'fixed' ? go : null;
    const seen = (part: Element) => {
      const r = part.getBoundingClientRect(), high = over ? over.getBoundingClientRect().top : window.innerHeight;
      return r.height ? Math.max(0, Math.min(r.bottom, high) - Math.max(r.top, 0)) / Math.min(r.height, high) : 0;
    };
    const next = () => {
      const part = [...el.children].find((x): x is HTMLElement => !x.matches('.d5i-go, .in'));
      if (!part) return void (performance.now() > free && (tell(mode), window.clearInterval(id)));
      // `wait`: the card's place while the players are still on their way
      if (part.matches('.wait')) return;
      if (part.getBoundingClientRect().bottom < 0) return void part.classList.add('in');
      // whoever has scrolled on doesn't wait for what he has left behind
      if (seen(part) > 0.3 && (performance.now() >= free || !last || seen(last) < 0.5)) begin(part);
    };
    const id = window.setInterval(next, 80);
    next();
    const stop = () => {
      window.clearInterval(id);
      frames.forEach(cancelAnimationFrame);
      numbers.forEach((full, text) => (text.data = full));
      numbers.clear();
    };
    const all = (e: Event) => {
      tell(mode);
      if ((e.target as Element).closest('button, a')) return;
      end.current();
    };
    end.current = () => {
      stop();
      el.removeEventListener('click', all);
      el.classList.add('now');
    };
    el.addEventListener('click', all);
    return () => {
      stop();
      el.removeEventListener('click', all);
      el.classList.remove('story', 'now');
      [...el.children].forEach((x) => x.classList.remove('in'));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // a page left in the background comes back with everything there
  useEffect(() => {
    const f = () => document.hidden && end.current();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
}
