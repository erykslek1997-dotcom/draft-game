import type { LiveGameResult } from '../engine/liveGame';
import type { LivePlayoffGame, PlayedGames } from '../engine/liveSeason';
import { stateOf, type Before, type Match, type Plan } from '../engine/planGame';
import { matchOf, unpacked, type Kept } from '../engine/planSeries';
import type { Team } from '../engine/types';

/**
 * The playoff games of the all-time draft you played yourself, kept in this browser for the league they were played in: score and lines
 * for the bracket, your moves for the replay, and the one you left in the middle.
 */
export interface YourGame extends Pick<LivePlayoffGame, 'final' | 'lines'> {
  moves: Kept[];
  /** What both benches remember of it. */
  before?: Before;
}
interface Saved {
  seed: string;
  games: Record<string, YourGame> & PlayedGames;
  now: { game: string; moves: Kept[] } | null;
  /** The plan you ended your last game with. */
  plan?: Plan;
}
const KEY = 'draftverse.playedGames.v1';
/** Also when the browser keeps nothing: the games count as long as the page is open. */
let kept: Saved | null = null;
export function yourGames(seed: string): Saved {
  if (kept?.seed === seed) return kept;
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Saved | null;
    if (saved?.seed === seed) return (kept = saved);
  } catch {
    // a new one, then
  }
  return (kept = { seed, games: {}, now: null });
}
function keep(s: Saved): void {
  kept = s;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // only until the page is closed
  }
}
export const keepMoves = (seed: string, game: string, moves: Kept[]): void => keep({ ...yourGames(seed), now: { game, moves } });
export function keepGame(seed: string, game: string, played: YourGame): void {
  const s = yourGames(seed), mine = played.before?.plans[0];
  keep({ ...s, games: { ...s.games, [game]: played }, now: null, ...(mine?.length ? { plan: mine[mine.length - 1].plan } : {}) });
}

export const lastPlan = (seed: string): Plan | undefined => yourGames(seed).plan;

/** One of your playoff games, as the bracket has it. */
export interface Fixture {
  /** The game's seed, and the round for how good their coach is (0: the first one, and the play-in). */
  seed: string;
  round: number;
  /** Team A first, as in the bracket. */
  a: Team;
  b: Team;
  codes: [string, string];
  /** The engine's margin, team A's view. */
  margin: number;
  youId: string;
  /** The games of this series before this one. */
  before: { seed: string; final: [number, number]; lines: LivePlayoffGame['lines'] }[];
}
interface Arranged {
  match: Match;
  /** Which team of the bracket's pair is yours. */
  at: 0 | 1;
  kept: (YourGame | undefined)[];
}
export function setOf(f: Fixture, league: string): Arranged | null {
  const at = f.b.id === f.youId ? 1 : 0, [you, opp] = at ? [f.b, f.a] : [f.a, f.b], codes: [string, string] = at ? [f.codes[1], f.codes[0]] : f.codes, games = yourGames(league).games, kept = f.before.map((g): YourGame | undefined => games[g.seed]);
  const match = matchOf(you, opp, at ? -f.margin : f.margin, f.seed, codes, f.round, kept.flatMap((g) => g?.before ?? []));
  return match && { match, at, kept };
}
/** The game you played, play by play again: you first. */
export function replayOf(f: Fixture, league: string): LiveGameResult | null {
  const s = setOf(f, league), g = yourGames(league).games[f.seed] as YourGame | undefined;
  return s && g ? stateOf(s.match, unpacked(g.moves, s.match)).live : null;
}
