import type { PlayerSpan } from '../data/schema';
import type { LiveGameResult } from '../engine/liveGame';
import { SIDES } from './highlights';
import type { Man, ManId } from './stage';

/** Usual height and weight at each position, for a man the bio data doesn't know. */
const USUAL: [number, number][] = [[75, 190], [77, 205], [79, 220], [81, 240], [83, 255]];

/** The ten men of a five-on-five game in the stage's ten places: name on the floor, height, build. */
export function castOf(
  game: Pick<LiveGameResult, 'labels' | 'players'>,
  bio: { height: (name: string) => number | undefined; weight: (name: string) => number | undefined; mask?: (name: string) => string },
): { men: Record<ManId, Man>; heights: number[][]; spans: Record<ManId, PlayerSpan> } {
  const men = {} as Record<ManId, Man>;
  const spans = {} as Record<ManId, PlayerSpan>;
  const heights = ([0, 1] as const).map((side) =>
    SIDES[side].map((id, k) => {
      const span = game.players[side][k];
      const h = bio.height(span.playerName) ?? USUAL[k][0];
      const w = bio.weight(span.playerName) ?? USUAL[k][1];
      // how broad for his height: Shaq 1.36, most men around 1
      const width = Math.max(0.92, Math.min(1.36, 1 + (w / (h * h) - 0.0345) * 28));
      // no shirt numbers: the game has no data for them
      men[id] = [(bio.mask ?? ((n) => n))(game.labels[side][k]), Math.max(69, Math.min(89, h)), width, ''];
      spans[id] = span;
      return h;
    }),
  );
  return { men, heights, spans };
}

/** Somebody without a photo: a plain head, so nobody plays without one. Same frame as the headshots. */
export function silhouette(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="190" viewBox="0 0 160 117"><path d="M34 117q4-30 34-34h24q30 4 34 34z" fill="#7a5236"/><rect x="68" y="66" width="24" height="26" fill="#8a5d3e"/><ellipse cx="80" cy="44" rx="24" ry="31" fill="#96694a"/><path d="M56 40q0-30 24-30t24 30q-6-14-24-14T56 40z" fill="#241a14"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
