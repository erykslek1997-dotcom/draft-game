import type { DailyDraftMode } from '../dailyDraftDay';
import { dailyPoints } from '../online/points';
import { dailyDraftResult, ordinal } from './dailyDraftProgress';

/**
 * 2027-01-01, a league with friends: what its table says (supabase/schema.sql `crew_mine`, the calls are in `online/crews.ts`). The three
 * dailies count, up to 100 points each and nothing for a streak: a friend who joins today can win the week.
 */
export type CrewMode = 'five' | DailyDraftMode;
export const CREW_MODES: { mode: CrewMode; name: string }[] = [
  { mode: 'five', name: 'Draw Five' },
  { mode: 'mini', name: 'Mini' },
  { mode: 'alltime', name: 'All-Time' },
];
export interface CrewMan {
  id: number;
  name: string;
  me: boolean;
  /** Today's points, daily by daily; the ones he hasn't played are not there. */
  day: Partial<Record<CrewMode, number>>;
  week: number;
  /** He won the week before. */
  crown: boolean;
  /** Weeks won. */
  titles: number;
}
export interface Crew {
  code: string;
  name: string;
  /** You look after it: you can take somebody off. */
  host: boolean;
  last: { points: number; names: string[] } | null;
  men: CrewMan[];
}

export const todayOf = (m: CrewMan): number => Object.values(m.day).reduce((a, x) => a + (x ?? 0), 0);
export const pointsOf = (m: CrewMan, by: 'day' | 'week'): number => Math.round(by === 'day' ? todayOf(m) : m.week);
/** Most points first; level, who has been here longer. */
export const tableOf = (c: Crew, by: 'day' | 'week'): CrewMan[] => [...c.men].sort((a, b) => pointsOf(b, by) - pointsOf(a, by) || a.id - b.id);
/** His place: level on points is the same place. */
export const placeOf = (rows: CrewMan[], m: CrewMan, by: 'day' | 'week'): number => 1 + rows.filter((x) => pointsOf(x, by) > pointsOf(m, by)).length;

const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
/** Your week in a line, for the menu: "2nd of 5, 8 points behind Kuba". */
export function standing(c: Crew): string {
  const rows = tableOf(c, 'week'), me = rows.find((m) => m.me);
  if (!me || rows.length < 2) return 'Only you so far';
  const mine = pointsOf(me, 'week'), at = placeOf(rows, me, 'week'), others = rows.filter((m) => m !== me);
  if (pointsOf(rows[0], 'week') === 0) return me.crown ? 'You won last week' : 'New week, nobody has played';
  const level = others.filter((m) => pointsOf(m, 'week') === mine);
  if (at === 1) return level.length ? `Level with ${level[0].name} at the top` : `1st of ${rows.length}, ${points(mine - pointsOf(others[0], 'week'))} ahead of ${others[0].name}`;
  const next = others.filter((m) => pointsOf(m, 'week') > mine).at(-1)!;
  return `${ordinal(at)} of ${rows.length}, ${points(pointsOf(next, 'week') - mine)} behind ${next.name}`;
}

/** Draw Five's daily: up to 50 for the five (3 a point under the best one the cards had) and up to 50 for the game (30 for a win and its margin, at most 20 for a close loss). */
const BY_GRADE = { eagle: 50, birdie: 44, par: 36, bogey: 24, 'double-bogey': 12 } as const;
export function fivePoints(e: { grade: keyof typeof BY_GRADE; composite: number; best?: number; game?: { you: number; them: number } }): { draft: number; later: number } {
  const draft = e.best === undefined ? BY_GRADE[e.grade] : Math.max(10, Math.min(50, 50 - 3 * Math.max(0, e.best - e.composite)));
  const by = e.game ? e.game.you - e.game.them : 0;
  return { draft: Math.round(draft * 10) / 10, later: !e.game ? 0 : by > 0 ? 30 + Math.min(20, by) : Math.max(0, 20 + by) };
}

/** What goes to the server: [{day, mode, place, field, draft, later}] for the dailies of these days played in this browser. */
export interface CrewRow {
  day: string;
  mode: CrewMode;
  place?: number;
  field?: number;
  draft: number;
  later: number;
}
export function dailiesOf(days: string[], dailyEntry: (day: string) => Parameters<typeof fivePoints>[0] | null): CrewRow[] {
  return days.flatMap((day): CrewRow[] => {
    const five = dailyEntry(day);
    return [
      ...(five ? [{ day, mode: 'five' as const, ...fivePoints(five) }] : []),
      ...(['mini', 'alltime'] as const).flatMap((mode) => {
        const r = dailyDraftResult(mode, day);
        if (!r) return [];
        const p = dailyPoints({ mode, ...r, streak: 0 });
        return [{ day, mode, place: r.place, field: r.field, draft: p.draft, later: p.season }];
      }),
    ];
  });
}
