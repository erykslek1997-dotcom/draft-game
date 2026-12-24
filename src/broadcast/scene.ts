import { isBombMasked, maskName } from '../components/bombMask';
import { headshotUrl } from '../data/headshots';
import { getBodyWeightLbs, getHeightInches } from '../data/heightLookup';
import type { LiveGameResult } from '../engine/liveGame';
import { callOf } from './calls';
import { castOf, silhouette } from './cast';
import { floors, type Floor } from './floor';
import { planHighlights, type Kind } from './highlights';
import type { Lab } from './stage';

/** What the highlights on the page and the film of the best play have in common. */
const YOURS = '#C94473';
const THEIRS = '#A32B22';
/** The user's shirts are the pink ones in every mode. */
export const coloursFor = (you: 0 | 1) => (you === 1 ? { a: THEIRS, b: YOURS } : { a: YOURS, b: THEIRS });

/** How the hall takes a play, 1 for a dunk. */
export const LOUDNESS: Record<Kind, number> = { dunk: 1, lob: 1.1, three: 0.8, corner: 0.8, block: 0.9, steal: 0.7, putback: 0.8, floater: 0.6, hook: 0.6, mid: 0.6, layup: 0.6, ft: 0.4, miss3: 0.4, miss2: 0.4 };
/** The last two minutes of a close game. */
export function clutch(game: LiveGameResult, i: number): boolean {
  const m = game.moments[i];
  return m.quarter >= 3 && m.left <= 120 && Math.abs(m.score[0] - m.score[1]) <= 6;
}

export function castFor(game: LiveGameResult) {
  const plain = silhouette();
  const photo = (name: string) => (!isBombMasked(name) && headshotUrl(name)) || plain;
  const cast = castOf(game, { height: getHeightInches, weight: getBodyWeightLbs, mask: maskName, photo });
  const tip: Floor = floors(game).find((f) => f) ?? [[0, 1, 2, 3, 4], [0, 1, 2, 3, 4]];
  return { cast, tip, plain };
}

export const planFor = (game: LiveGameResult, lab: Lab, cast: ReturnType<typeof castOf>, short: [string, string]) =>
  planHighlights(game, lab, { heights: cast.heights, men: cast.men, words: (i) => callOf(game, i, short, cast.names) });
