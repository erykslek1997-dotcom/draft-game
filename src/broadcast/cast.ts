import type { LiveGameResult } from '../engine/liveGame';
import type { Floor } from './floor';
import { SIDES } from './highlights';
import type { Man, ManId } from './stage';

/** Usual height and weight at each position, for a man the bio data doesn't know. */
const USUAL: [number, number][] = [[75, 190], [77, 205], [79, 220], [81, 240], [83, 255]];

/** The places of `USUAL`. */
const SLOTS = ['PG', 'SG', 'SF', 'PF', 'C'];

/** What each man is called on the floor and in the call. The surname; two men with the same one
 * (Reggie against Mike Miller) get their initial too, or the whole name if that is the same as well. */
export function floorNames(game: Pick<LiveGameResult, 'labels' | 'players'>, mask: (name: string) => string = (n) => n): [string[], string[]] {
  const all = ([0, 1] as const).flatMap((side) => game.labels[side].map((label, k) => ({ side, label, full: game.players[side][k].playerName })));
  // the engine writes the whole name when two of one five share a surname: `label` is then all of it
  const last = all.map((p) => (p.label === p.full ? p.full.replace(/^\S+ /, '') : p.label));
  const first = all.map((p, i) => (p.full.includes(` ${last[i]}`) ? `${p.full[0]}. ${last[i]}` : p.label));
  const same = (l: string[], i: number) => l.some((x, j) => j !== i && x === l[i] && all[j].full !== all[i].full);
  const said = all.map((p, i) => (mask(p.full) !== p.full ? mask(p.full) : !same(last, i) ? last[i] : !same(first, i) ? first[i] : p.full));
  return [said.slice(0, game.labels[0].length), said.slice(game.labels[0].length)];
}

/** Everybody in the two rosters as the stage draws him, and who of them stands in its ten places. */
export function castOf(
  game: Pick<LiveGameResult, 'labels' | 'players'>,
  bio: { height: (name: string) => number | undefined; weight: (name: string) => number | undefined; mask?: (name: string) => string; photo?: (name: string) => string },
): { names: [string[], string[]]; heights: number[][]; rosters: Man[][]; men: (floor: Floor) => Record<ManId, Man> } {
  const names = floorNames(game, bio.mask);
  const heights: number[][] = [];
  const rosters = ([0, 1] as const).map((side) => {
    const team = game.players[side];
    heights.push([]);
    return team.map((span, k): Man => {
      // five men play their places in order; a longer roster is known by its positions
      const usual = USUAL[team.length === 5 ? k : SLOTS.indexOf(span.primaryPosition)] ?? USUAL[2];
      const h = bio.height(span.playerName) ?? usual[0];
      const w = bio.weight(span.playerName) ?? usual[1];
      heights[side].push(h);
      // how broad for his height: Shaq 1.36, most men around 1
      const width = Math.max(0.92, Math.min(1.36, 1 + (w / (h * h) - 0.0345) * 28));
      // no shirt numbers: the game has no data for them
      return [names[side][k], Math.max(69, Math.min(89, h)), width, '', bio.photo?.(span.playerName)];
    });
  });
  const men = (floor: Floor) => Object.fromEntries(floor.flatMap((five, side) => SIDES[side].map((id, j) => [id, rosters[side][five[j]]]))) as Record<ManId, Man>;
  return { names, heights, rosters, men };
}

/** Somebody without a photo: a plain head, so nobody plays without one. Same frame as the headshots. */
export function silhouette(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="190" viewBox="0 0 160 117"><path d="M34 117q4-30 34-34h24q30 4 34 34z" fill="#7a5236"/><rect x="68" y="66" width="24" height="26" fill="#8a5d3e"/><ellipse cx="80" cy="44" rx="24" ry="31" fill="#96694a"/><path d="M56 40q0-30 24-30t24 30q-6-14-24-14T56 40z" fill="#241a14"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
