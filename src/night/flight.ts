import { reducedMotion } from '../settings';

/**
 * The card you took goes to your five (2026-12-29, the user on the first game: "brakuje też animacji"): a copy of it leaves the table and
 * shrinks into its slot while the table is already changing underneath. The copy lies on the page and not on the screen, so it still lands
 * where it should when the phone scrolls to the next deal. Only transform and opacity: a phone draws both without the main thread.
 */
export const FLIGHT = 460;
export function flyTo(card: Element | null | undefined, to: Element | null | undefined): void {
  if (reducedMotion() || !card || !to || typeof document.body.animate !== 'function') return;
  const a = card.getBoundingClientRect(), b = to.getBoundingClientRect();
  if (!a.width || !b.width) return;
  const layer = document.createElement('div'), copy = card.cloneNode(true) as HTMLElement;
  layer.className = 'nt pb-fly';
  layer.setAttribute('aria-hidden', 'true');
  layer.inert = true;
  Object.assign(layer.style, { left: `${a.left + window.scrollX}px`, top: `${a.top + window.scrollY}px`, width: `${a.width}px`, height: `${a.height}px` });
  copy.removeAttribute('id');
  layer.append(copy);
  document.body.append(layer);
  const x = b.left + b.width / 2 - (a.left + a.width / 2), y = b.top + b.height / 2 - (a.top + a.height / 2), s = Math.max(0.12, Math.min(b.width / a.width, b.height / a.height));
  const go = layer.animate(
    [
      { opacity: 1, transform: 'none', easing: 'cubic-bezier(0.45, 0, 0.3, 1)' },
      { opacity: 1, transform: `translate(${x * 0.86}px, ${y * 0.86}px) scale(${s + (1 - s) * 0.18}) rotate(-3deg)`, offset: 0.8, easing: 'ease-out' },
      { opacity: 0, transform: `translate(${x}px, ${y}px) scale(${s})` },
    ],
    { duration: FLIGHT, fill: 'forwards' },
  );
  go.onfinish = go.oncancel = () => layer.remove();
  // a page in the background never finishes one
  window.setTimeout(() => layer.remove(), FLIGHT * 3);
}

/** The screen goes on before he is there. */
export const landAll = (): void => document.querySelectorAll('.pb-fly').forEach((x) => x.remove());
