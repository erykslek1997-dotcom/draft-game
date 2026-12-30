import type { Lineup } from '../engine/bestFive';
import { headToHeadMargin } from '../engine/liveGame';
import type { MiniGame } from '../engine/miniTournament';
import { menOf, stateOf, type Match, type Move, type State } from '../engine/planGame';
import { kindOf, matchOf, packed, unpacked, type Kept } from '../engine/planSeries';
import type { Team } from '../engine/types';

/**
 * Games of yours that stand alone, on the match with a plan: Draw Five, a round of the Mini, a Duel against the computer. Kept in this
 * browser by their seed, so that one you left goes on where it was, and one that is over can be seen again.
 */
interface One {
  moves: Kept[];
  /** The final score, you first. */
  over?: [number, number];
}
const KEY = 'draftverse.oneGames.v1', KEEP = 24;
let kept: Record<string, One> | null = null;
function all(): Record<string, One> {
  if (kept) return kept;
  try {
    return (kept = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Record<string, One>);
  } catch {
    return (kept = {});
  }
}
export function keepOne(m: Match, moves: Move[], over?: [number, number]): void {
  const { [m.seed]: _, ...rest } = all(), l = Object.entries(rest).slice(1 - KEEP);
  kept = { ...Object.fromEntries(l), [m.seed]: { moves: packed(moves), ...(over ? { over } : {}) } };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // only until the page is closed
  }
}
export function forgetOne(seed: string): void {
  const { [seed]: _, ...rest } = all();
  kept = rest;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rest));
  } catch {
    // only until the page is closed
  }
}
/** What was played of it. A game kept under older rules that no longer fits begins again. */
export function movesOf(m: Match): Move[] {
  const x = all()[m.seed];
  if (!x) return [];
  try {
    const moves = unpacked(x.moves, m), t = stateOf(m, moves), last = moves[moves.length - 1];
    return (last?.kind === 'timeout' && t.phase !== 'stop') || (x.over && t.phase !== 'over') ? [] : moves;
  } catch {
    return [];
  }
}
/** Its final score, if you finished it, and whether you have begun. */
export const scoreOf = (seed: string): [number, number] | null => all()[seed]?.over ?? null;
export const begun = (seed: string): boolean => !!all()[seed]?.moves.length;
/** The game you finished, or nothing yet. */
export function finished(m: Match): State | null {
  if (!all()[m.seed]?.over) return null;
  const l = movesOf(m);
  return l.length ? stateOf(m, l) : null;
}
/** Five men against five. `margin`: what the game expects of it, from your side; without it what the two fives say. */
export function fivesMatch(seed: string, you: Lineup, them: Lineup, code: string, skill: number, margin?: number): Match {
  const side = (code: string, five: Lineup) => ({ code, five, kind: kindOf(five), men: menOf(five) });
  return { seed, teams: [side('YOU', you), side(code, them)], skill, ...(margin === undefined ? {} : { edge: margin - headToHeadMargin(you, them) }) };
}
/** Your game of a bracket, or the Duel's one. */
export function miniMatch(g: MiniGame, you: Team, opp: Team, code: string): Match | null {
  return matchOf(you, opp, g.teamAId === you.id ? g.margin : -g.margin, g.seed, ['YOU', code], g.round);
}
