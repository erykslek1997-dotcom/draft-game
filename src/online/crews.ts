import { dailyEntry, localDayKey } from '../components/dailyProgress';
import { dailiesOf, type Crew } from '../components/crewTable';
import { LEAGUES_FOR_PREVIEW } from '../components/testingFlags';
import { crewDemo } from './crewDemo';
import { signInWithGoogle } from './account';
import { guestSession } from './multiplayer';
import { supabase } from './supabase';

/**
 * 2027-01-01, a league with friends (the user's plan: a name and a link, the table of the day and the week). The league lives on the
 * server (supabase/schema.sql, `crew_…`); who has no account plays as a guest of it. Until the database has leagues, or without one,
 * `crews()` is null and the menu shows nothing of them.
 */
const KEY = 'primeball.crews.v1';
interface Kept {
  /** Which results this player has on the server already. */
  sent: Record<string, string>;
  /** Who sent them. */
  by?: string;
  /** A guest's secret: signing in takes his place along. */
  key?: string;
  name?: string;
  /** The league he looked at last. */
  last?: string;
  /** What the server said last: the menu has its line at once, without a jump when the answer comes. */
  list?: Crew[];
  day?: string;
}
function kept(): Kept {
  try {
    return { sent: {}, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Kept>) };
  } catch {
    return { sent: {} };
  }
}
function keep(x: Partial<Kept>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...kept(), ...x }));
  } catch {
    // this visit only
  }
}

const was = kept();
let list: Crew[] | null = (supabase || LEAGUES_FOR_PREVIEW) && was.day === localDayKey() ? (was.list ?? null) : null, guest = false, read = 0, busy: Promise<void> | null = null, closed = false;
const heard = new Set<() => void>();
export const onCrews = (f: () => void): (() => void) => (heard.add(f), () => void heard.delete(f));
/** Your leagues, or null where there can be none. */
export const crews = (): Crew[] | null => list;
export const crewGuest = (): boolean => guest;
export const crewName = (): string => kept().name ?? '';
export const lastCrew = (): string | undefined => kept().last;
export const lookedAt = (code: string): void => keep({ last: code });
function tell(next: Crew[]): void {
  list = next;
  // a browser that was never in a league has nothing written down: its menu is still a newcomer's (`newcomer()`)
  if (next.length || kept().list) keep({ list, day: localDayKey() });
  heard.forEach((f) => f());
}

export type CrewError = 'not_found' | 'full' | 'taken' | 'name' | 'league' | 'many' | 'guests' | 'rate' | 'error';
export const CREW_ERROR: Record<CrewError, string> = {
  not_found: 'There is no league behind this link. Ask your friend for a new one.',
  full: 'This league is full. Twenty players is the most.',
  taken: 'Somebody in this league has that name. Try another.',
  name: 'Your name needs 2 to 24 letters.',
  league: 'The league’s name needs 2 to 24 letters.',
  many: 'You are in five leagues already. Leave one first.',
  guests: 'Sign in to play in a league.',
  rate: 'Too many tries in a short time. Come back later.',
  error: 'That didn’t go through. Try again in a moment.',
};
const errorOf = (m = ''): CrewError => (/not_found/.test(m) ? 'not_found' : /too_many/.test(m) ? 'many' : /full/.test(m) ? 'full' : /taken/.test(m) ? 'taken' : /bad_name/.test(m) ? 'name' : /bad_league/.test(m) ? 'league' : /rate limit/.test(m) ? 'rate' : 'error');

interface Answer {
  data: unknown;
  error: { code?: string; message: string } | null;
}
async function call(fn: string, args: Record<string, unknown>): Promise<Answer> {
  if (LEAGUES_FOR_PREVIEW) return crewDemo(fn, args);
  if (!supabase) return { data: null, error: { message: 'offline' } };
  return supabase.rpc(fn, args).then(
    (r) => r as Answer,
    () => ({ data: null, error: { message: 'no connection' } }),
  );
}
/** The database has no leagues yet (schema.sql not run since): nothing more is asked in this visit. */
const missing = (e: Answer['error']) => ['PGRST202', 'PGRST205', '42883'].includes(e?.code ?? '');

async function who(): Promise<{ id: string; guest: boolean } | null> {
  if (LEAGUES_FOR_PREVIEW) return { id: 'preview', guest: true };
  const u = (await supabase?.auth.getSession())?.data.session?.user;
  return u ? { id: u.id, guest: !!u.is_anonymous } : null;
}

/** Your results of today and yesterday that the league doesn't have yet go up. True when something did. */
async function post(me: string): Promise<boolean> {
  const k = kept(), sent = k.by === me ? k.sent : {}, now = new Date();
  const days = [localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)), localDayKey(now)];
  const rows = dailiesOf(days, dailyEntry).filter((r) => sent[`${r.day}|${r.mode}`] !== `${r.draft}|${r.later}`);
  if (!rows.length) return false;
  const { data, error } = await call('crew_post', { p_rows: rows });
  if (error || !data) return false;
  keep({ by: me, sent: { ...Object.fromEntries(Object.entries(sent).filter(([x]) => days.includes(x.slice(0, 10)))), ...Object.fromEntries(rows.map((r) => [`${r.day}|${r.mode}`, `${r.draft}|${r.later}`])) } });
  return true;
}

async function load(): Promise<void> {
  if (closed || (!supabase && !LEAGUES_FOR_PREVIEW)) return;
  const me = await who();
  guest = !!me?.guest;
  if (!me) {
    const { error } = await call('crew_look', { p_code: '' });
    closed = missing(error);
    if (!error) tell([]);
    return;
  }
  const { key } = kept();
  if (key && !me.guest && !(await call('crew_claim', { p_key: key })).error) keep({ key: undefined });
  const ask = () => call('crew_mine', { p_day: localDayKey() });
  // who was in a league here last time sends first and reads once
  const before = kept().last !== undefined && (await post(me.id));
  let r = await ask();
  if (!r.error && (r.data as Crew[]).length && !before && (await post(me.id))) r = await ask();
  closed = missing(r.error);
  if (r.error) return;
  read = Date.now();
  tell(r.data as Crew[]);
}
/** Reads your leagues again, unless it was done in the last half a minute. */
export function readCrews(now = false): Promise<void> {
  if (!now && Date.now() - read < 30_000) return Promise.resolve();
  return (busy ??= load().catch(() => {}).finally(() => (busy = null)));
}
/** A daily is over: your friends see it at once. Who is in no league sends nothing. */
export function postDailies(): void {
  if (kept().last === undefined || closed) return;
  void who().then((me) => me && post(me.id)).then((some) => void (some && (read = 0)));
}

/** What a friend's link opens. */
export interface CrewLook {
  code: string;
  name: string;
  players: number;
  host: string;
  mine: boolean;
}
export async function lookAt(code: string): Promise<CrewLook | CrewError> {
  const { data, error } = await call('crew_look', { p_code: code });
  return error ? errorOf(error.message) : ((data as CrewLook | null) ?? 'not_found');
}
async function enter(fn: 'crew_make' | 'crew_join', args: Record<string, string>): Promise<{ code: string } | { error: CrewError }> {
  if (!LEAGUES_FOR_PREVIEW && !(await guestSession())) return { error: 'guests' };
  const { data, error } = await call(fn, args);
  if (error) return { error: errorOf(error.message) };
  const { code, key } = data as { code: string; key: string }, me = await who();
  keep({ last: code, ...(args.p_nick ? { name: args.p_nick } : {}), ...(me?.guest ? { key } : {}) });
  await readCrews(true);
  return { code };
}
export const startCrew = (name: string, nick: string) => enter('crew_make', { p_name: name, p_nick: nick });
export const joinCrew = (code: string, nick: string) => enter('crew_join', { p_code: code, p_nick: nick });
/** You leave, or (the one who looks after it) take `member` off. */
export async function leaveCrew(code: string, member?: number): Promise<boolean> {
  const { error } = await call('crew_leave', { p_code: code, p_member: member ?? null });
  if (error) return false;
  await readCrews(true);
  if (member === undefined) keep({ last: list?.[0]?.code });
  return true;
}

export const crewLink = (code: string): string => `${window.location.origin}${import.meta.env.BASE_URL}?league=${code}`;
const BACK = 'primeball.crews.back';
/** Signing in leaves the page: the league whose link he followed is opened again after it. */
export function signInFor(code?: string): void {
  try {
    if (code) sessionStorage.setItem(BACK, code);
  } catch {
    // he follows the link once more
  }
  void signInWithGoogle();
}
/** The league a friend's link asks for, once: the address is clean after it. */
export function crewFromUrl(): string | null {
  let back: string | null = null;
  try {
    back = sessionStorage.getItem(BACK);
    sessionStorage.removeItem(BACK);
  } catch {
    // no link kept
  }
  const code = new URLSearchParams(window.location.search).get('league');
  if (!code) return back;
  const url = new URL(window.location.href);
  url.searchParams.delete('league');
  window.history.replaceState(window.history.state, '', url);
  return /^[A-Za-z2-9]{6}$/.test(code) ? code.toUpperCase() : null;
}
