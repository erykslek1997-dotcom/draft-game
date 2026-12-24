import type { PlayerSpan } from '../data/schema';
import type { LiveGameResult } from '../engine/liveGame';
import { SIDES } from './highlights';
import type { Man, ManId } from './stage';

/** Usual height and weight at each position, for a man the bio data doesn't know. */
const USUAL: [number, number][] = [[75, 190], [77, 205], [79, 220], [81, 240], [83, 255]];

/** What each of the ten is called on the floor and in the call. The surname; two men with the same one
 * (Reggie against Mike Miller) get their initial too, or the whole name if that is the same as well. */
export function floorNames(game: Pick<LiveGameResult, 'labels' | 'players'>, mask: (name: string) => string = (n) => n): [string[], string[]] {
  const ten = ([0, 1] as const).flatMap((side) => game.labels[side].map((label, k) => ({ side, label, full: game.players[side][k].playerName })));
  // the engine writes the whole name when two of one five share a surname: `label` is then all of it
  const last = ten.map((p) => (p.label === p.full ? p.full.replace(/^\S+ /, '') : p.label));
  const first = ten.map((p, i) => (p.full.includes(` ${last[i]}`) ? `${p.full[0]}. ${last[i]}` : p.label));
  const same = (l: string[], i: number) => l.some((x, j) => j !== i && x === l[i] && ten[j].full !== ten[i].full);
  const said = ten.map((p, i) => (mask(p.full) !== p.full ? mask(p.full) : !same(last, i) ? last[i] : !same(first, i) ? first[i] : p.full));
  return [said.slice(0, 5), said.slice(5)];
}

/** The ten men of a five-on-five game in the stage's ten places: name on the floor, height, build. */
export function castOf(
  game: Pick<LiveGameResult, 'labels' | 'players'>,
  bio: { height: (name: string) => number | undefined; weight: (name: string) => number | undefined; mask?: (name: string) => string },
): { men: Record<ManId, Man>; names: [string[], string[]]; heights: number[][]; spans: Record<ManId, PlayerSpan> } {
  const names = floorNames(game, bio.mask);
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
      men[id] = [names[side][k], Math.max(69, Math.min(89, h)), width, ''];
      spans[id] = span;
      return h;
    }),
  );
  return { men, names, heights, spans };
}

/** Somebody without a photo: a plain head, so nobody plays without one. Same frame as the headshots. */
export function silhouette(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="190" viewBox="0 0 160 117"><path d="M34 117q4-30 34-34h24q30 4 34 34z" fill="#7a5236"/><rect x="68" y="66" width="24" height="26" fill="#8a5d3e"/><ellipse cx="80" cy="44" rx="24" ry="31" fill="#96694a"/><path d="M56 40q0-30 24-30t24 30q-6-14-24-14T56 40z" fill="#241a14"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
