import type { PlayerSpan } from '../data/schema';
import careerData from '../data/cardCareerMetadata.json';
import extraData from '../data/spanTeamsExtra.json';
import { spanEndYears } from './era';

const career = careerData as Record<string, { seasons: { seasonEnd: number; team: string }[] }>;
// The players and the seasons the career file lacks, from the season-by-season clubs (scripts/buildSpanTeamsExtra.ts).
const extra = extraData as unknown as Record<string, [number, string][]>;

export interface SpanTeam {
  code: string;
  /** First and last season (end years) of the window the player spent with this team. */
  seasonStart: number;
  seasonEnd: number;
}

/** The teams a player's window was spent with, in order, for the team chips on player stats. */
export function teamsForSpan(span: Pick<PlayerSpan, 'playerName' | 'spanLabel'>): SpanTeam[] {
  const years = new Set(spanEndYears(span.spanLabel));
  const known = (career[span.playerName]?.seasons ?? []).filter((s) => years.has(s.seasonEnd));
  const seasons = (known.length ? known : (extra[span.playerName] ?? []).map(([seasonEnd, team]) => ({ seasonEnd, team })).filter((s) => years.has(s.seasonEnd))).sort((a, b) => a.seasonEnd - b.seasonEnd);
  const out: SpanTeam[] = [];
  for (const s of seasons) {
    const last = out[out.length - 1];
    if (last?.code === s.team) last.seasonEnd = s.seasonEnd;
    else out.push({ code: s.team, seasonStart: s.seasonEnd, seasonEnd: s.seasonEnd });
  }
  return out;
}
