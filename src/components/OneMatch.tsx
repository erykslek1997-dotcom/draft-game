import { useState } from 'react';
import type { Match, State } from '../engine/planGame';
import { keepOne, movesOf } from './oneGame';
import PlanGame from './PlanGame';
import type { Rival } from './PlanPieces';

/** One game of yours that stands alone, on the match with a plan: Play it or Sim it, and it counts (`oneGame.ts`). */
export default function OneMatch({ match, rival, head, after = '', back, onBack, onOver }: { match: Match; rival: Rival; head: string; /** What the result means. */ after?: string; back: string; onBack: () => void; onOver: (t: State) => void }) {
  const [game] = useState(() => ({ match, moves: movesOf(match) }));
  return <PlanGame game={{ ...game, rival, head, onMoves: (l) => keepOne(match, l), onOver: (l, t) => (keepOne(match, l, [t.score[0], t.score[1]]), onOver(t)), onBack, back, after, ready: true }} />;
}
