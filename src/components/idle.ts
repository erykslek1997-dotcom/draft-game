// 2026-09-14, user-reported live: real work deferred until the browser is actually idle, so it never competes with a screen's own first paint.
// `requestIdleCallback` isn't in Safari; a short `setTimeout` is a reasonable stand-in (still yields to the current paint/interaction, just
// without the "only when truly idle" guarantee). A second at most: with the ground moving (2026-12-28) a slow machine is never idle, and the
// season never started.
export function scheduleIdle(fn: () => void): number {
  const w = window as typeof window & { requestIdleCallback?: (cb: () => void, o: { timeout: number }) => number };
  return w.requestIdleCallback ? w.requestIdleCallback(fn, { timeout: 1000 }) : window.setTimeout(fn, 300);
}
export function cancelIdle(handle: number): void {
  const w = window as typeof window & { cancelIdleCallback?: (handle: number) => void };
  if (w.cancelIdleCallback) w.cancelIdleCallback(handle);
  else window.clearTimeout(handle);
}

/** Small pieces of work, one per idle moment, so none of them is felt. Returns the way to stop. */
export function oneByOne(work: readonly (() => void)[]): () => void {
  let i = 0, handle = 0;
  const next = () => {
    if (i >= work.length) return;
    work[i++]();
    handle = scheduleIdle(next);
  };
  handle = scheduleIdle(next);
  return () => cancelIdle(handle);
}
