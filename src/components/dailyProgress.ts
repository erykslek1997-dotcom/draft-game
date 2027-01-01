import type { PlayerSpan, Position } from '../data/schema';
import type { DailyPool, GolfGrade, Lineup } from '../engine/bestFive';
import { AS_NEW_FOR_TESTING } from './testingFlags';

/**
 * 2026-09-28, the user: "okej, teraz daily … na ten moment tylko slot machine". The Daily Slot
 * Machine: one board a day, the same for everyone, one attempt, and a streak of days played —
 * kept in this browser's localStorage (there is no backend). Brought back from the old
 * `bestFiveProgress.ts` (removed 2026-09-27 with the daily puzzle), keyed by the player's LOCAL
 * date so the board turns over at their midnight, not UTC's.
 */
const STORAGE_KEY = 'draftverse.dailySlot.v1';
/** Kept local (not engine/positions) so the menu can read the streak without loading the engine. */
const STARTER_SLOTS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];

/** 2026-09-28, Daily Slot Machine 2.0: the game against the opponent of the day and the Joker,
 * kept so the menu can show the score and, the next day, whether the Joker was worth it. */
export interface DailyGameRecord {
  you: number;
  them: number;
  opponent: string;
}
/** 2026-09-30: a daily Joker as it turned out — shown on the menu the next day. */
export interface DailyJokerRecord {
  name: string;
  legend: boolean;
  slot: Position;
}

interface DailyEntry {
  lineupIds: Partial<Record<Position, string>>;
  grade: GolfGrade;
  composite: number;
  /** The best five the day's cards had: a league's points go by how close he came (`crewTable.ts`). */
  best?: number;
  game?: DailyGameRecord;
  jokers?: DailyJokerRecord[];
}

export interface Streak {
  current: number;
  best: number;
  lastDay: string | null;
}

interface Progress {
  daily: Record<string, DailyEntry>;
  streak: Streak;
}

const EMPTY: Progress = { daily: {}, streak: { current: 0, best: 0, lastDay: null } };

function read(): Progress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Progress;
    return parsed?.daily && parsed.streak ? parsed : EMPTY;
  } catch {
    return EMPTY;
  }
}

function write(progress: Progress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Blocked storage — the result still shows, it just isn't remembered.
  }
}

/** Today's date in the player's own time zone, YYYY-MM-DD. */
export function localDayKey(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The board seed for a day — its own namespace, so no random board ever equals a daily one. */
export function dailySeed(day: string): string {
  return `daily:${day}`;
}

function previousDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDayKey(new Date(y, m - 1, d - 1));
}

/** The streak as it stands on `today` — a streak whose last play was before yesterday is over. */
export function currentStreak(today: string): Streak {
  const { streak } = read();
  const alive = streak.lastDay === today || streak.lastDay === previousDay(today);
  return alive ? streak : { ...streak, current: 0 };
}

/** Today's result, if already played. */
export function dailyEntry(today: string): { grade: GolfGrade; composite: number; best?: number; game?: DailyGameRecord } | null {
  const entry = read().daily[today];
  return entry ? { grade: entry.grade, composite: entry.composite, best: entry.best, game: entry.game } : null;
}

/** Yesterday's Jokers, if yesterday's board was played — shown on the menu the day after, so
 * today's result never gives away who today's Jokers are. */
export function yesterdayJokers(today: string): DailyJokerRecord[] {
  return read().daily[previousDay(today)]?.jokers ?? [];
}

/** Today's already-submitted lineup, rebuilt from the day's pool, or null if not played yet. */
export function savedDailyLineup(today: string, pool: DailyPool, resolve?: (id: string) => PlayerSpan | undefined): Lineup | null {
  const entry = read().daily[today];
  if (!entry) return null;
  const lineup: Lineup = {};
  for (const slot of STARTER_SLOTS) {
    // A pick can also be a cheap player the deal topped up with from outside the board.
    const id = entry.lineupIds[slot];
    const span = pool.bySlot[slot].find((s) => s.id === id) ?? (id ? resolve?.(id) : undefined);
    if (!span) return null;
    lineup[slot] = span;
  }
  return lineup;
}

/** Records today's submission (once) and advances the streak. Returns the updated streak. */
export function recordDailyResult(
  today: string,
  lineup: Lineup,
  grade: GolfGrade,
  composite: number,
  extra: { best?: number; game?: DailyGameRecord; jokers?: DailyJokerRecord[] } = {},
): Streak {
  const progress = read();
  if (progress.daily[today]) return currentStreak(today);
  const lineupIds: Partial<Record<Position, string>> = {};
  for (const slot of STARTER_SLOTS) lineupIds[slot] = lineup[slot]?.id;
  const prev = progress.streak;
  const current = prev.lastDay === previousDay(today) ? prev.current + 1 : 1;
  const streak: Streak = { current, best: Math.max(prev.best, current), lastDay: today };
  // Only the last month of boards is kept; older days can't be replayed anyway.
  const recentDays = Object.keys(progress.daily).sort().slice(-30);
  const daily: Record<string, DailyEntry> = {};
  for (const day of recentDays) daily[day] = progress.daily[day];
  daily[today] = { lineupIds, grade, composite, ...extra };
  write({ daily, streak });
  return streak;
}

/** The game of the day is played after the five is in: its score goes with that day's result, once. */
export function recordDailyGame(today: string, game: DailyGameRecord): void {
  const progress = read(), entry = progress.daily[today];
  if (entry && !entry.game) write({ ...progress, daily: { ...progress.daily, [today]: { ...entry, game } } });
}

/**
 * 2026-09-28, the user (Daily Slot Machine 2.0): streak rewards — cosmetic only, earned by the best
 * streak so they stay once earned.
 */
export const STREAK_TIERS: { days: number; reward: string }[] = [
  { days: 3, reward: 'Flame on the daily strip' },
  { days: 7, reward: 'Gold draw button' },
  { days: 14, reward: 'Gold card frames' },
  { days: 30, reward: 'Retro card backs' },
  { days: 100, reward: 'Hall of Fame plaque' },
];

/**
 * 2026-09-28, the user: "na czas testów odblokuj mi możliwość wielokrotnego daily". While this is
 * true the daily result offers "Play today again", which forgets today's result and undoes the day it
 * added to the streak. 2026-12-30: with the testing tools on (`?test=1`) and in the preview; a player has one try a day.
 */
export const DAILY_REPLAY_FOR_TESTING = AS_NEW_FOR_TESTING;

/** Forgets today's result and takes back the streak day it added (testing only). */
export function clearDailyResult(today: string): Streak {
  const progress = read();
  if (!progress.daily[today]) return currentStreak(today);
  const daily = { ...progress.daily };
  delete daily[today];
  let streak = progress.streak;
  if (streak.lastDay === today) {
    const current = streak.current - 1;
    streak = { current, best: streak.best, lastDay: current > 0 ? previousDay(today) : null };
  }
  write({ daily, streak });
  return currentStreak(today);
}

/** Tomorrow's key, by the calendar (a day is 23 or 25 hours twice a year). */
export const tomorrowKey = (now: Date = new Date()): string => localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

/** Time until the next local midnight, e.g. "5h 12m". */
export function untilTomorrow(now: Date = new Date()): string {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const mins = Math.max(0, Math.round((next.getTime() - now.getTime()) / 60000));
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}
