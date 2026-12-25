import { leagueAt } from '../engine/leagues';
import { supabase } from './supabase';
import { weekOf } from './leaderboard';

/** 2026-12-25, the ladder's two tables (supabase/schema.sql): everybody by league and points, and this week inside one league. */
export interface RankRow {
  userId: string;
  nickname: string;
  /** What he is ranked by. */
  value: string;
  tag?: string;
}
const cache = new Map<string, { at: number; rows: RankRow[] }>();
const FRESH_MS = 30_000;
const LIMIT = 200;

async function load(key: string, ask: () => PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>, row: (r: Record<string, unknown>) => RankRow): Promise<RankRow[] | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.rows;
  try {
    const { data, error } = await ask();
    if (error || !data) return null;
    const rows = data.map(row);
    cache.set(key, { at: Date.now(), rows });
    return rows;
  } catch {
    return null;
  }
}
const who = (r: Record<string, unknown>) => ({ userId: r.user_id as string, nickname: r.nickname as string });

/** Null when it can't be read (offline, or the database has no leagues yet). */
export async function fetchLadder(): Promise<RankRow[] | null> {
  const db = supabase;
  if (!db) return null;
  return load(
    'ladder',
    () => db.from('ladder_board').select('user_id, nickname, league, points').order('league', { ascending: false }).order('points', { ascending: false }).order('updated_at', { ascending: true }).limit(LIMIT),
    (r) => ({ ...who(r), value: String(r.points), tag: leagueAt(r.league as number).name }),
  );
}
export async function fetchLeagueWeek(league: number, day: string): Promise<RankRow[] | null> {
  const db = supabase;
  if (!db) return null;
  return load(
    `week|${league}|${weekOf(day)}`,
    () => db.from('league_week').select('user_id, nickname, points, drafts').eq('league', league).eq('week', weekOf(day)).order('points', { ascending: false }).order('drafts', { ascending: true }).limit(LIMIT),
    (r) => ({ ...who(r), value: String(r.points), tag: `${r.drafts} ${r.drafts === 1 ? 'draft' : 'drafts'}` }),
  );
}
/** A new result is on its way up: the next look reads the tables again. */
export function staleLadder(): void {
  cache.clear();
}
