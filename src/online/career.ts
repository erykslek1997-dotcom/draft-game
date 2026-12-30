import { trackEvent } from './telemetry';
import { supabase } from './supabase';
import { draftPoints, draftXp } from './careerPoints';
import { standAfter, type LadderResult, type Stand } from './ladder';

export { draftPoints, draftXp, levelOf } from './careerPoints';

/**
 * 2026-11-12, the career: every finished draft, the dailies too. It feeds the account's counters
 * (drafts per mode, wins, titles, records), XP and level, and, for free drafts, a few points on the
 * week's table: plus for the top half of the field, minus for the bottom half, so grinding weak
 * drafts costs instead of paying (the user: "bezsensowny grind karany").
 */
import type { CareerMode } from './careerPoints';

export type { CareerMode };

export interface CareerResult {
  /** One per draft, so a result is only counted once (here and on the server). */
  id: string;
  mode: CareerMode;
  daily: boolean;
  place: number;
  field: number;
  overall: number;
  /** Draw Five: beat the opponent. */
  won: boolean;
  /** All-Time / Bomb: won the season. */
  title: boolean;
  points: number;
  xp: number;
  at: string;
  /** The league it was played in (All-Time and Mini); none for a daily, a room, a friend's board or a draft from before the leagues. */
  league?: number;
}

const KEY = 'draftverse.career.v1';

function readAll(): CareerResult[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as CareerResult[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeAll(list: CareerResult[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-3000)));
  } catch {
    // Private window or full storage: the career just isn't kept here.
  }
}

/** 2026-11-12: forgets the career here (signing out of the account it belongs to). */
export function clearCareer(): void {
  writeAll([]);
}

export function careerResults(): CareerResult[] {
  return readAll();
}

/** A new id for a draft that has none of its own. */
export function newDraftId(prefix: string): string {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}:${rnd}`;
}

let userId: string | null = null;

/** The signed-in player (AccountBar sets it); results are sent while it is set. */
export function setCareerUser(id: string | null): void {
  userId = id;
}

/** The drafts that count on the ladder, oldest first. */
export function ladderResults(list = readAll()): LadderResult[] {
  return list.filter((r) => r.league).sort((a, b) => a.at.localeCompare(b.at)).map((r) => ({ id: r.id, league: r.league!, place: r.place, field: r.field, title: r.title, ...(r.mode === 'mini' ? { mini: true } : {}) }));
}
export function myStand(): Stand {
  return standAfter(ladderResults());
}

/** The results on their way up; the leaderboards wait for them and read again after each. */
let sending: Promise<unknown> = Promise.resolve();
let sends = 0;
export const careerSent = (): Promise<number> => sending.then(() => sends);

function toRow(r: CareerResult, uid: string) {
  return { id: r.id, user_id: uid, mode: r.mode, daily: r.daily, place: r.place, field: r.field, overall: Math.round(r.overall * 100) / 100, won: r.won, title: r.title, points: r.points, xp: r.xp, ...(r.league ? { league: r.league } : {}) };
}

/** Sends results; a database without the leagues yet (schema.sql not run) still gets them, without the league. */
async function send(rows: ReturnType<typeof toRow>[]): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('draft_results').upsert(rows, { onConflict: 'user_id,id' });
  // Only for that column: after any other error the league would be lost for good.
  if (error && /league/.test(error.message) && rows.some((r) => 'league' in r)) await supabase.from('draft_results').upsert(rows.map(({ league: _league, ...r }) => r), { onConflict: 'user_id,id' });
}

/**
 * Records a finished draft (or updates it: the season's title comes later). Kept here; sent to the
 * account when signed in. The same id twice changes nothing unless the title is new.
 */
export function recordDraft(input: Omit<CareerResult, 'points' | 'xp' | 'at' | 'won' | 'title'> & { won?: boolean; title?: boolean }, picks?: string[]): void {
  // anonymous: the mode, the result and the picks, never the draft's id or the player
  trackEvent('draft_end', input.mode, { daily: input.daily, place: input.place, field: input.field, overall: Math.round(input.overall * 10) / 10, won: input.won, title: input.title, picks }, `${input.id}:${input.title ?? ''}`);
  const list = readAll();
  const old = list.find((r) => r.id === input.id);
  // A rematch of a board that counted on the ladder leaves its result alone.
  if (old?.league && !input.league) return;
  const won = input.won ?? old?.won ?? false;
  const title = input.title ?? old?.title ?? false;
  if (old && old.won === won && old.title === title) return;
  // The place stands as first recorded; the title comes later.
  const base = { ...input, ...(old?.league ? { place: old.place, overall: old.overall, league: old.league } : {}), won, title };
  const r: CareerResult = { ...base, points: draftPoints(base), xp: draftXp(base), at: old?.at ?? new Date().toISOString() };
  writeAll(old ? list.map((x) => (x.id === r.id ? r : x)) : [...list, r]);
  if (supabase && userId) {
    sending = send([toRow(r, userId)]).catch(() => {});
    sends++;
  }
}

/** On sign-in: the account's drafts join this browser's, and this browser's unsent recent ones go up. */
const synced = new Set<string>();

export async function syncCareer(uid: string): Promise<boolean> {
  if (!supabase || synced.has(uid)) return false;
  synced.add(uid);
  const { data, error } = await supabase.from('draft_results').select('*').eq('user_id', uid).limit(3000);
  if (error || !data) return false;
  const mine = readAll();
  const known = new Set(mine.map((r) => r.id));
  const server = new Set(data.map((r) => r.id as string));
  const added: CareerResult[] = data
    .filter((r) => !known.has(r.id as string))
    .map((r) => ({ id: r.id as string, mode: r.mode as CareerMode, daily: !!r.daily, place: r.place as number, field: r.field as number, overall: Number(r.overall), won: !!r.won, title: !!r.title, points: Number(r.points), xp: r.xp as number, at: r.created_at as string, ...(r.league ? { league: r.league as number } : {}) }));
  if (added.length) writeAll([...mine, ...added].sort((a, b) => a.at.localeCompare(b.at)));
  // Only the last hour's can still be posted (the server's rule).
  const hourAgo = Date.now() - 3600_000;
  const unsent = mine.filter((r) => !server.has(r.id) && Date.parse(r.at) > hourAgo);
  // One at a time, oldest first: the ladder is counted in the order they arrive.
  for (const r of unsent.sort((x, y) => x.at.localeCompare(y.at))) await send([toRow(r, uid)]);
  return added.length > 0;
}

export interface CareerStats {
  played: Record<CareerMode, number>;
  total: number;
  drawFiveWins: number;
  titles: number;
  wins: number;
  xp: number;
  bestOverall: Partial<Record<CareerMode, number>>;
  bestWeekPoints: number;
}

export function careerStats(list = readAll()): CareerStats {
  const played: Record<CareerMode, number> = { drawfive: 0, mini: 0, alltime: 0, bomb: 0 };
  const bestOverall: Partial<Record<CareerMode, number>> = {};
  let drawFiveWins = 0;
  let titles = 0;
  let wins = 0;
  let xp = 0;
  const weeks = new Map<string, number>();
  for (const r of list) {
    played[r.mode] = (played[r.mode] ?? 0) + 1;
    if (r.mode === 'drawfive' && r.won) drawFiveWins++;
    if (r.title) titles++;
    if (r.mode !== 'drawfive' && r.place === 1) wins++;
    xp += r.xp;
    if (r.mode !== 'drawfive') bestOverall[r.mode] = Math.max(bestOverall[r.mode] ?? 0, r.overall);
    if (!r.daily) {
      const d = new Date(r.at);
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      const wk = d.toISOString().slice(0, 10);
      weeks.set(wk, (weeks.get(wk) ?? 0) + r.points);
    }
  }
  return { played, total: list.length, drawFiveWins, titles, wins, xp, bestOverall, bestWeekPoints: Math.max(0, ...weeks.values()) };
}
