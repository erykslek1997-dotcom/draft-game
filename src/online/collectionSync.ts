import { collection, joinCollection, onCollection, type Mine } from '../components/collection';
import { supabase } from './supabase';

/**
 * 2027-01-01, The Collection on the account (`collections` and `collection_add` in supabase/schema.sql): on sign-in the account's men
 * join the ones in this browser, and every man that changes goes up a moment later. Both sides only ever add, so a lost connection,
 * a second device or a database without the table yet costs nobody a card: this browser keeps them all, and sends again next time.
 */
/** `guest`: nobody is signed in. `saved`: the account has everything that is here. `waiting`: signed in, and it doesn't yet. */
export type Kept = 'guest' | 'saved' | 'waiting';
let kept: Kept | null = null, user: string | null = null, /** What the account holds, man by man. */ there: Record<string, Mine> = {};
let timer = 0, busy = false;
/** The database has no place for it (schema.sql not run): no more asking in this visit. */
let closed = false;
const heard = new Set<() => void>();
export const collectionKept = (): Kept | null => kept;
export const onCollectionKept = (f: () => void): (() => void) => (heard.add(f), () => void heard.delete(f));
function say(k: Kept): void {
  if (k === kept) return;
  kept = k;
  heard.forEach((f) => f());
}

/** The same man, whatever the order of what is kept about him. */
const text = (m: Mine): string => JSON.stringify([m.d, m.n, m.w ?? 0, m.t ?? 0, m.b ?? 0, [...(m.h ?? [])].sort(), Object.entries(m.x ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))]);
const unsent = () => Object.entries(collection().men).filter(([name, m]) => there[name] !== m && (!there[name] || text(there[name]) !== text(m)));
const missing = (e: { code?: string; message: string }) => ['PGRST202', 'PGRST205', '42P01', '42883'].includes(e.code ?? '');

async function send(): Promise<void> {
  window.clearTimeout(timer);
  timer = 0;
  const uid = user, men = unsent();
  if (!supabase || !uid || closed || busy) return;
  if (!men.length) return say('saved');
  say('waiting');
  busy = true;
  const { error } = await supabase.rpc('collection_add', { p_men: Object.fromEntries(men) }).then((r) => r, () => ({ error: { message: 'no connection', code: '' } }));
  busy = false;
  if (uid !== user) return;
  if (error) {
    closed = missing(error);
    if (!closed) later(60_000);
    return;
  }
  there = { ...there, ...Object.fromEntries(men) };
  if (unsent().length) later(3000);
  else say('saved');
}
function later(ms: number): void {
  if (!timer) timer = window.setTimeout(() => void send(), ms);
}

/** Who is signed in (`AccountBar`): his collection comes down, and what is only here goes up. */
export async function syncCollection(id: string | null): Promise<void> {
  if (!supabase || (id === user && kept)) return;
  user = id;
  there = {};
  window.clearTimeout(timer);
  timer = 0;
  if (!id) return say('guest');
  say('waiting');
  const { data, error } = await supabase.from('collections').select('men').eq('user_id', id).maybeSingle().then((r) => r, () => ({ data: null, error: { message: 'no connection', code: '' } }));
  if (id !== user) return;
  if (error) {
    closed = missing(error);
    // asked again with the next visit, or by the next man who changes: sending only adds
    return;
  }
  const men = (data?.men ?? {}) as Record<string, Mine>;
  there = men;
  const here = collection().men;
  if (Object.entries(men).some(([name, m]) => !here[name] || text(here[name]) !== text(m))) joinCollection(men);
  await send();
}
onCollection(() => {
  if (user && !closed && unsent().length) (say('waiting'), later(3000));
});
// a phone that goes into a pocket right after the game
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && timer && void send());
