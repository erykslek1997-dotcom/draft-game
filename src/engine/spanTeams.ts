import type { PlayerSpan } from '../data/schema';
import careerData from '../data/cardCareerMetadata.json';
import extraData from '../data/spanTeamsExtra.json';
import { spanEndYears } from './era';

const career = careerData as Record<string, { seasons: { seasonEnd: number; team: string }[] }>;
// 2026-12-23: the players the career file lacks (936 of the pool), from the season-by-season clubs (scripts/buildSpanTeamsExtra.ts).
const extra = extraData as unknown as Record<string, [number, string][]>;
const seasonsOf = (name: string) => career[name]?.seasons ?? (extra[name] ?? []).map(([seasonEnd, team]) => ({ seasonEnd, team }));

export interface SpanTeam {
  code: string;
  /** First and last season (end years) of the window the player spent with this team. */
  seasonStart: number;
  seasonEnd: number;
}

/** The teams a player's window was spent with, in order, for the team chips on player stats. */
export function teamsForSpan(span: Pick<PlayerSpan, 'playerName' | 'spanLabel'>): SpanTeam[] {
  const years = new Set(spanEndYears(span.spanLabel));
  const seasons = seasonsOf(span.playerName).filter((s) => years.has(s.seasonEnd)).sort((a, b) => a.seasonEnd - b.seasonEnd);
  const out: SpanTeam[] = [];
  for (const s of seasons) {
    const last = out[out.length - 1];
    if (last?.code === s.team) last.seasonEnd = s.seasonEnd;
    else out.push({ code: s.team, seasonStart: s.seasonEnd, seasonEnd: s.seasonEnd });
  }
  return out;
}
