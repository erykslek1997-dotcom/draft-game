import { useEffect, useRef } from 'react';

/**
 * The phone's Back button closes what is on top (2026-12-28, the phone audit: Back in a match went straight to the menu of the game).
 * Whatever opens over something else says how it closes, and as many steps lie in the history as there are things open. A step is added
 * right after the tap that opened the thing: browsers skip the ones nobody tapped for.
 */
interface Layer {
  /** Counted while rendering, where what is outside comes before what is inside; effects run the other way round. */
  id: number;
  close: () => void;
}
const layers: Layer[] = [];
let count = 0, timer = 0, moving = 0;
const depth = () => (window.history.state as { pbDeep?: number } | null)?.pbDeep ?? 0;

/** As many steps in the history as things open. */
function level() {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (moving) return;
    const have = depth(), want = layers.length;
    for (let d = have + 1; d <= want; d++) window.history.pushState({ ...(window.history.state ?? {}), pbDeep: d }, '');
    if (want < have) {
      // our own way back, not a tap on Back; if it never arrives, the next Back counts again
      moving = window.setTimeout(() => (moving = 0), 1000);
      window.history.go(want - have);
    }
  });
}
function onPop() {
  if (moving) {
    window.clearTimeout(moving);
    moving = 0;
  } else for (const x of layers.slice(depth()).reverse()) x.close();
  // one that did not close, but asked first, gets its step back
  level();
}
/** Once, for the whole game. */
export function useBackButton() {
  useEffect(() => {
    window.addEventListener('popstate', onPop);
    level();
    return () => window.removeEventListener('popstate', onPop);
  }, []);
}
/** `close`: what Back does here. Nothing: there is nothing to close. */
export function useBack(close: (() => void) | null | undefined | false) {
  const now = useRef(close), id = useRef(0), on = !!close;
  now.current = close;
  if (!on) id.current = 0;
  else if (!id.current) id.current = ++count;
  useEffect(() => {
    if (!on) return;
    const layer: Layer = { id: id.current, close: () => now.current && now.current() };
    layers.push(layer);
    layers.sort((a, b) => a.id - b.id);
    level();
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      level();
    };
  }, [on]);
}
