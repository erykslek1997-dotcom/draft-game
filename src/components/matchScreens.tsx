import { lazy, Suspense, type ComponentProps } from 'react';

/**
 * 2027-01-01 (a lighter first visit): the match is the heaviest screen of the game and nobody needs it before his five is there.
 * The modes that start with cards load it while you choose (`readyMatch`), not before the first card.
 */
const one = () => import('./OneMatch'), watch = () => import('./WatchGame');
const One = lazy(one), Watch = lazy(watch);
/** An effect: a moment after the first cards, so that they come on without a stop. */
export function readyMatch(): () => void {
  const t = setTimeout(() => void Promise.all([one(), watch()]).catch(() => {}), 2500);
  return () => clearTimeout(t);
}
export const OneMatch = (props: ComponentProps<typeof One>) => (
  <Suspense fallback={null}>
    <One {...props} />
  </Suspense>
);
export const WatchGame = (props: ComponentProps<typeof Watch>) => (
  <Suspense fallback={null}>
    <Watch {...props} />
  </Suspense>
);
