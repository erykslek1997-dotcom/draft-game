import { useState } from 'react';
import type { Match, State } from '../engine/planGame';
import { keepOne, movesOf } from './oneGame';
import PlanGame from './PlanGame';
import type { Rival } from './PlanPieces';

/** One game of yours that stands alone, on the match with a plan: Play it or Sim it, and it counts (`oneGame.ts`). */
export default function OneMatch({ match, rival, head, after = '', back, needs, asks, onBegin, onBack, onOver }: { /** Questions in place of the report. */ asks?: number; match: Match; rival: Rival; head: string; /** What the result means. */ after?: string; back: string; needs?: number; /** The ball is up: from now on it counts. */ onBegin?: () => void; onBack: () => void; onOver: (t: State) => void }) {
  const [game] = useState(() => ({ match, moves: movesOf(match) }));
  return <PlanGame game={{ ...game, rival, head, onMoves: (l) => (keepOne(match, l), l.length === 1 && onBegin?.()), onOver: (l, t) => (keepOne(match, l, [t.score[0], t.score[1]]), onOver(t)), onBack, back, after, needs, asks, ready: true }} />;
}
