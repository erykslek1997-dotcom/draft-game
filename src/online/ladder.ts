import { LEAGUES } from '../engine/leagues';

/**
 * 2026-12-25, the ladder (the user: "liga automatycznie"): your league follows from your All-Time results and nothing else.
 * Every All-Time and Mini draft moves you by its Power Ranking place (a Mini half as far), a ring adds more; enough points and you go up, three finishes in the
 * bottom four with nothing left and you go down one, so the rivals stay your size. Pure: supabase/schema.sql
 * (`ladder_stand`) counts the same way, and scripts/testDatabase.sh compares the two.
 */
export interface LadderResult {
  id: string;
  league: number;
  place: number;
  field: number;
  title: boolean;
  /** A Mini Draft: half as long, half the points. */
  mini?: boolean;
}

/** Points by place, first to last of sixteen (other fields are stretched onto it). */
const BY_PLACE = [40, 32, 26, 20, 14, 10, 6, 3, 0, -4, -7, -10, -12, -14, -16, -18];
export const TITLE_POINTS = 25;
/** Points that take you up from each league; the last has no ceiling. */
export const TO_GO_UP = [60, 70, 80, 90, 100, 110, 120, 130, 140];
const TOP = LEAGUES.length;
const COLD_LIMIT = 3;
/** A guest who signs in keeps the league he played in, up to this one. */
const GUEST_LIMIT = 5;

export function leaguePoints(r: Pick<LadderResult, 'place' | 'field' | 'title' | 'mini'>): number {
  const at = r.field > 1 ? Math.floor(((r.place - 1) * 15) / (r.field - 1) + 0.5) : 0;
  const all = BY_PLACE[Math.max(0, Math.min(15, at))] + (r.title ? TITLE_POINTS : 0);
  return r.mini ? Math.floor(all / 2 + 0.5) : all;
}

export interface Stand {
  league: number;
  points: number;
  /** Bottom-four finishes in a row with no points left. */
  cold: number;
  best: number;
}
export const START: Stand = { league: 1, points: 0, cold: 0, best: 1 };
export const needOf = (league: number): number | null => TO_GO_UP[league - 1] ?? null;

export function afterDraft(s: Stand, r: Omit<LadderResult, 'id'>): Stand {
  let { league, points, cold } = s;
  if (Math.min(r.league, GUEST_LIMIT) > league) {
    league = Math.min(r.league, GUEST_LIMIT);
    points = 0;
    cold = 0;
  }
  // A draft from a league you have left since (finished late) moves nothing.
  if (r.league < league) return { ...s, league, points, cold, best: Math.max(s.best, league) };
  const gain = leaguePoints(r);
  points = Math.max(0, points + gain);
  cold = points === 0 && gain <= (r.mini ? -6 : -12) ? cold + 1 : 0;
  const need = needOf(league);
  if (need !== null && points >= need) {
    league++;
    points = 0;
  } else if (cold >= COLD_LIMIT && league > 1) {
    league--;
    points = Math.round(needOf(league)! / 2);
    cold = 0;
  }
  return { league, points, cold, best: Math.max(s.best, league) };
}

export const standAfter = (results: readonly Omit<LadderResult, 'id'>[]): Stand => results.reduce(afterDraft, START);

/** What one draft did: where you stood before and after it. */
export function moveOf(results: readonly LadderResult[], id: string): { before: Stand; after: Stand; gain: number } | null {
  const i = results.findIndex((r) => r.id === id);
  if (i < 0) return null;
  const before = standAfter(results.slice(0, i));
  return { before, after: afterDraft(before, results[i]), gain: leaguePoints(results[i]) };
}

export const isTop = (league: number): boolean => league >= TOP;
