import { surnameOf } from '../data/nicknames';
import type { PlayerSpan } from '../data/schema';
import type { BoxLineStats } from '../engine/liveGame';
import type { LiveSeasonResult, SeasonGameTop } from '../engine/liveSeason';
import { teamFacts, type TeamFact } from '../engine/teamFacts';

/** What there is to know about a playoff rival of the all-time draft from the season and from the series: facts for the scouting report. */
export interface Average extends BoxLineStats {
  games: number;
}
/** One game of the series so far. */
export interface SeriesGame {
  us: number;
  them: number;
  /** Their best scorer that night. */
  top: { name: string; pts: number } | null;
  /** What they did, if you were on the bench: one line a plan. */
  his?: string[];
}
export interface Scout {
  /** "Semifinals · Game 3", and how it stands. */
  title: string;
  status: string;
  seed: number;
  wins: number;
  losses: number;
  scores: { v: number; rank: number };
  allows: { v: number; rank: number };
  /** Season averages by player, of both teams. */
  lines: Record<string, Average>;
  /** Where they stand in the league, if among its first ten. */
  ranks: Record<string, Partial<Record<Ranked, number>>>;
  /** The season's games between the two: yours, then theirs. */
  met: [number, number][];
  games: SeriesGame[];
  /** What everybody did in the games of the series so far. */
  nights: { game: number; lines: SeasonGameTop[] }[];
  /** What they stood out with this season, and what you did. */
  facts: [yours: TeamFact[], theirs: TeamFact[]];
}
export const RANKED = ['pts', 'reb', 'ast', 'stl', 'blk'] as const;
export type Ranked = (typeof RANKED)[number];
function ranksOf(season: LiveSeasonResult): Scout['ranks'] {
  const out: Scout['ranks'] = {}, most = Math.max(...season.players.map((l) => l.games)), l = season.players.filter((x) => x.games >= most / 2);
  for (const k of RANKED) [...l].sort((a, b) => b.totals[k] / b.games - a.totals[k] / a.games).slice(0, 10).forEach((x, i) => ((out[x.span.id] ??= {})[k] = i + 1));
  return out;
}
export function scoutOf(season: LiveSeasonResult, youId: string, oppId: string, title: string, status: string, games: SeriesGame[], nights: Scout['nights'], called: (id: string) => string): Scout {
  const at = season.standings.findIndex((r) => r.teamId === oppId), row = season.standings[at];
  const all = season.teamSeasons.map((t) => ({ id: t.teamId, scores: t.for.pts / Math.max(1, t.games), allows: t.against.pts / Math.max(1, t.games) })), own = all.find((t) => t.id === oppId)!;
  return {
    title,
    status,
    seed: at + 1,
    wins: row.wins,
    losses: row.losses,
    scores: { v: own.scores, rank: 1 + all.filter((t) => t.scores > own.scores).length },
    allows: { v: own.allows, rank: 1 + all.filter((t) => t.allows < own.allows).length },
    lines: Object.fromEntries(season.players.filter((l) => (l.teamId === oppId || l.teamId === youId) && l.games).map((l) => [l.span.id, { ...(Object.fromEntries(Object.entries(l.totals).map(([k, v]) => [k, v / l.games])) as unknown as BoxLineStats), games: l.games }])),
    ranks: ranksOf(season),
    met: season.games.flatMap((g): [number, number][] => (g.aId === youId && g.bId === oppId ? [[g.final[0], g.final[1]]] : g.aId === oppId && g.bId === youId ? [[g.final[1], g.final[0]]] : [])),
    games,
    nights,
    facts: [teamFacts(season, youId, called), teamFacts(season, oppId, called)],
  };
}
/** Who scored most of a side's men in one game. */
export function topOf(lines: SeasonGameTop[], men: PlayerSpan[]): SeriesGame['top'] {
  const best = lines.reduce<SeasonGameTop | null>((x, l) => (!x || l.line.pts > x.line.pts ? l : x), null), p = best && men.find((m) => m.id === best.spanId);
  return p && best ? { name: surnameOf(p.playerName), pts: best.line.pts } : null;
}
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
