import type { LiveGameResult } from '../engine/liveGame';
import type { Lineup } from '../engine/bestFive';
import type { LivePlayoffGame, LiveSeasonResult, PlayedGames, YourSeason } from '../engine/liveSeason';
import { BEST_AI } from '../engine/leagues';
import { leftAlone, longestOf, stateOf, type Before, type Match, type Plan } from '../engine/planGame';
import { kindOf, matchOf, unpacked, type Kept } from '../engine/planSeries';
import { STARTER_SLOTS } from '../engine/positions';
import type { Practice } from '../engine/practice';
import { primaryStarters } from '../engine/rotation';
import type { AttackFocus, DefenseFocus } from '../engine/liveGame';
import { replyOf, styleAt, styleKey, wayOf, type Style, type StyleFrom } from '../engine/seasonStyle';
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
  /** The plan you ended your last playoff game with. */
  plan?: Plan;
  /** How your team plays in the season, and from which night on ("How we play"). */
  styles?: StyleFrom[];
  /** The ladder's league it is played in: how many teams get ready for you. */
  level?: number;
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
export function keepGame(seed: string, game: string, played: YourGame, playoffs = true): void {
  const s = yourGames(seed), mine = played.before?.plans[0];
  keep({ ...s, games: { ...s.games, [game]: played }, now: null, ...(mine?.length && playoffs ? { plan: mine[mine.length - 1].plan } : {}) });
}

export const lastPlan = (seed: string): Plan | undefined => yourGames(seed).plan;

/** From this night on your team plays like this; what was played before stays. Without a style it plays as it comes. */
export function keepStyle(seed: string, from: number, style: Style): void {
  const s = yourGames(seed);
  keep({ ...s, styles: [...(s.styles ?? []).filter((x) => x.from < from), { from, style }] });
}
/** Your part of the season for the engine: the games you played yourself, and how your team plays the others. */
export function seasonPart(seed: string, teamId: string, level = yourGames(seed).level): YourSeason {
  const s = yourGames(seed);
  if (level !== s.level) kept = { ...s, level };
  return { teamId, played: s.games, way: wayOf(s.styles, { seed, level }) };
}
/** What this team has ready for you on that night, if you attack like this. */
export const readyFor = (seed: string, attack: AttackFocus, round: number, foe: string): DefenseFocus | undefined => replyOf(yourGames(seed).styles, attack, round, foe, { seed, level: yourGames(seed).level });
/** What your team plays on this night, if you have set it. */
export const styleOnNight = (seed: string, round: number): Style | null => styleAt(yourGames(seed).styles, round);
/** What your team played most in the season: it knows it best, and everybody has seen it. */
export function seasonHome(season: LiveSeasonResult, seed: string, teamId: string): Style | null {
  const l = yourGames(seed).styles, by = new Map<string, { style: Style; n: number }>();
  if (!l?.length) return null;
  for (const g of season.games) {
    const style = g.aId === teamId || g.bId === teamId ? styleAt(l, g.round) : null;
    if (style) by.set(styleKey(style), { style, n: (by.get(styleKey(style))?.n ?? 0) + 1 });
  }
  return [...by.values()].reduce<{ style: Style; n: number } | null>((x, y) => (y.n > (x?.n ?? 0) ? y : x), null)?.style ?? null;
}
/** What your team knows before this night: how many games of each defense and attack. In a game you played yourself it is what you did longest. */
export function practiceOf(season: LiveSeasonResult, seed: string, you: Team, round = Infinity): { practice: Practice; games: number } {
  const { styles, games } = yourGames(seed), five = Object.fromEntries(primaryStarters(you).map((x) => [x.slot, x.player])) as Lineup, usual = STARTER_SLOTS.every((s) => five[s]) ? leftAlone(kindOf(five)) : null, out: { practice: Practice; games: number } = { practice: { defense: {}, attack: {} }, games: 0 };
  for (const g of season.games) {
    if (g.round >= round || (g.aId !== you.id && g.bId !== you.id)) continue;
    out.games++;
    const mine = (games[g.seed] as YourGame | undefined)?.before?.plans[0], x = mine?.length ? longestOf(mine) : (styleAt(styles, g.round) ?? usual), { defense, attack } = out.practice;
    if (x) (defense[x.defense] = (defense[x.defense] ?? 0) + 1), (attack[x.attack] = (attack[x.attack] ?? 0) + 1);
  }
  return out;
}

/** One of your games, as the calendar or the bracket has it. */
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
  /** How your team plays, or played all season (`Match.home`). */
  home?: Match['home'];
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
  const match = matchOf(you, opp, at ? -f.margin : f.margin, f.seed, codes, f.round, kept.flatMap((g) => g?.before ?? []), f.home);
  return match && { match: yourGames(league).level === BEST_AI ? { ...match, skill: 1 } : match, at, kept };
}
/** The game you played, play by play again: you first. */
export function replayOf(f: Fixture, league: string): LiveGameResult | null {
  const s = setOf(f, league), g = yourGames(league).games[f.seed] as YourGame | undefined;
  return s && g ? stateOf(s.match, unpacked(g.moves, s.match)).live : null;
}
