/**
 * The Collection (2027-01-01, the user: "Wszystkie karty w grze... po wydraftowaniu w dowolnym trybie gracz trafia do kolekcji"):
 * whom you have drafted, in any mode, and what he did for you. Kept in this browser, by his name, since the cards themselves change
 * with every new season of data. No player data here, so the menu can count without waiting for it; what makes a special card is
 * `collectionCards.ts`.
 */
/** An award he won in a season of yours: MVP, Finals MVP, best defender, All-NBA, All-Defense, All-Star. */
export type Honor = 'mvp' | 'fmvp' | 'dpoy' | 'nba' | 'def' | 'star';
/** His best game for you: points, rebounds, assists, steals, blocks, and what it was worth (game score). */
export type BestNight = [pts: number, reb: number, ast: number, stl: number, blk: number, worth: number, day: string];
export interface Mine {
  /** The day you first drafted him. */
  d: string;
  /** Drafted so many times, won so many of those, and with so many titles. */
  n: number;
  w?: number;
  t?: number;
  b?: BestNight;
  h?: Honor[];
  /** His special cards: which, and since when. */
  x?: Record<string, string>;
}
interface Draft {
  /** In the collection since this draft. */
  fresh: string[];
  /** Everybody it has counted for so far (a run signs men on its way). */
  had?: string[];
  /** Special cards it brought: whose, and which. */
  cards?: [string, string][];
  won?: 1;
  title?: 1;
  /** Its season has been looked through. */
  season?: 1;
  /** Hunted cards it brought, and how close it came to the others. */
  caught?: [string, string][];
  near?: Near[];
}
/** A card you are after: whose, which, and the closest you have come since. */
export interface Hunt {
  who: string;
  key: string;
  best?: number;
}
export type Near = [who: string, key: string, got: number];
interface Saved {
  men: Record<string, Mine>;
  drafts: Record<string, Draft>;
  hunts?: Hunt[];
}
const KEY = 'draftverse.collection.v1', /** Drafts remembered, so that none counts twice. */ KEEP = 60;
let kept: Saved | null = null;
const heard = new Set<() => void>();
const day = () => new Date().toLocaleDateString('sv-SE');

export function collection(): Saved {
  if (kept) return kept;
  try {
    const x = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Saved | null;
    if (x?.men && x.drafts) return (kept = x);
  } catch {
    // a new one, then
  }
  return (kept = { men: {}, drafts: {} });
}
function keep(s: Saved): void {
  const l = Object.entries(s.drafts);
  kept = l.length > KEEP ? { ...s, drafts: Object.fromEntries(l.slice(-KEEP)) } : s;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // only until the page is closed
  }
  heard.forEach((f) => f());
}
/** One man kept on two devices: the higher of each count, the better night, all of his cards (`collection_man` in schema.sql does the same). */
export function joined(a: Mine, b: Mine | undefined): Mine {
  if (!b) return a;
  const x = { ...a.x }, h = [...new Set([...(a.h ?? []), ...(b.h ?? [])])], more = (k: 'w' | 't') => Math.max(a[k] ?? 0, b[k] ?? 0);
  for (const [k, d] of Object.entries(b.x ?? {})) if (!x[k] || d < x[k]) x[k] = d;
  const best = a.b && !((b.b?.[5] ?? 0) > a.b[5]) ? a.b : b.b;
  return { d: a.d < b.d ? a.d : b.d, n: Math.max(a.n, b.n), ...(more('w') ? { w: more('w') } : {}), ...(more('t') ? { t: more('t') } : {}), ...(best ? { b: best } : {}), ...(h.length ? { h } : {}), ...(Object.keys(x).length ? { x } : {}) };
}
/** Men from somewhere else (the account, another browser) join the ones here. */
export function joinCollection(men: Record<string, Mine>): void {
  const s = collection(), here = { ...s.men };
  for (const [name, m] of Object.entries(men)) here[name] = here[name] ? joined(here[name], m) : m;
  keep({ ...s, men: here });
}
/** Signing out takes the account's collection off the screen; it waits in this browser for him to sign in again, whatever the account holds. */
const ASIDE = `${KEY}:`;
export function putAside(owner: string): void {
  const s = collection();
  if (!Object.keys(s.men).length) return;
  try {
    window.localStorage.setItem(ASIDE + owner, JSON.stringify(s));
  } catch {
    return; // no room for it: then it stays where it is
  }
  keep({ men: {}, drafts: {} });
}
export function takeBack(owner: string): void {
  try {
    const x = JSON.parse(window.localStorage.getItem(ASIDE + owner) ?? 'null') as Saved | null;
    if (x?.men) {
      joinCollection(x.men);
      const s = collection();
      keep({ ...s, drafts: { ...x.drafts, ...s.drafts }, hunts: s.hunts?.length ? s.hunts : x.hunts });
    }
    window.localStorage.removeItem(ASIDE + owner);
  } catch {
    // it stays aside
  }
}
/** How many cards wait for somebody to sign in again. */
export function asideCount(): number {
  try {
    return Math.max(0, ...Object.keys(window.localStorage).filter((k) => k.startsWith(ASIDE)).map((k) => Object.keys((JSON.parse(window.localStorage.getItem(k) ?? '{}') as Saved).men ?? {}).length));
  } catch {
    return 0;
  }
}
export const onCollection = (f: () => void): (() => void) => (heard.add(f), () => void heard.delete(f));
export const ownedCount = (): number => Object.keys(collection().men).length;
export const ownedBy = (name: string): Mine | undefined => collection().men[name];
/** What one draft brought: the men who are new, and the special cards. */
export const newsOf = (id: string): Draft | undefined => collection().drafts[id];

/** A draft of yours is over. Called again when its game or its title is known: each counts once. */
export function collectDraft(id: string, names: string[], how: { won?: boolean; title?: boolean } = {}): void {
  const s = collection(), old = s.drafts[id], men = { ...s.men };
  const first = !old, won = !old?.won && !!(how.won || how.title), title = !old?.title && !!how.title;
  if (!first && !won && !title) return;
  for (const name of names) {
    const m = men[name] ?? { d: day(), n: 0 };
    men[name] = { ...m, n: m.n + (first ? 1 : 0), ...(won ? { w: (m.w ?? 0) + 1 } : {}), ...(title ? { t: (m.t ?? 0) + 1 } : {}) };
  }
  const hit = first ? hits(s, names.map((n) => [n, 'regular'])) : null;
  keep({ ...s, ...hit?.left, men, drafts: { ...s.drafts, [id]: { ...(old ?? { fresh: names.filter((n) => !s.men[n]) }), ...hit?.caught, ...(won ? { won: 1 as const } : {}), ...(title ? { title: 1 as const } : {}) } } });
}
/** One man signed on the way (The Run): in the collection as part of that draft. */
export function collectOne(id: string, name: string): void {
  const s = collection(), draft = s.drafts[id] ?? { fresh: [] }, m = s.men[name], had = draft.had ?? [];
  if (had.includes(name)) return;
  const hit = hits(s, [[name, 'regular']], draft);
  keep({ ...s, ...hit.left, men: { ...s.men, [name]: m ? { ...m, n: m.n + 1 } : { d: day(), n: 1 } }, drafts: { ...s.drafts, [id]: { ...draft, ...hit.caught, fresh: m ? draft.fresh : [...draft.fresh, name], had: [...had, name] } } });
}

export interface Change {
  name: string;
  best?: BestNight;
  honors?: Honor[];
  cards?: string[];
}
/** What `collectionCards.ts` found in the games of a draft. */
export function collectChanges(id: string, changes: Change[], season?: boolean, near?: Near[]): void {
  const s = collection(), men = { ...s.men }, draft: Draft = s.drafts[id] ?? { fresh: [] }, cards = [...(draft.cards ?? [])], was = cards.length;
  for (const c of changes) {
    const m = men[c.name];
    if (!m) continue;
    const fresh = (c.cards ?? []).filter((k) => !m.x?.[k]);
    men[c.name] = { ...m, ...(c.best ? { b: c.best } : {}), ...(c.honors?.length ? { h: [...new Set([...(m.h ?? []), ...c.honors])] } : {}), ...(fresh.length ? { x: { ...m.x, ...Object.fromEntries(fresh.map((k) => [k, day()])) } } : {}) };
    for (const k of fresh) cards.push([c.name, k]);
  }
  const hit = hits(s, cards.slice(was), draft), left = (hit.left.hunts ?? s.hunts)?.map((h) => ({ ...h, best: near?.find(([w, k]) => w === h.who && k === h.key)?.[2] ?? h.best }));
  keep({ ...s, ...(left ? { hunts: left } : {}), men, drafts: { ...s.drafts, [id]: { ...draft, ...hit.caught, ...(near?.length ? { near } : {}), ...(cards.length ? { cards } : {}), ...(season ? { season: 1 as const } : {}) } } });
}

/* ------------------------------ the hunt: up to three cards you are after (2027-01-01) ------------------------------ */
export const HUNTS = 3;
export const hunts = (): Hunt[] => collection().hunts ?? [];
export const hunting = (who: string, key: string): boolean => hunts().some((h) => h.who === who && h.key === key);
export function hunt(who: string, key: string, on: boolean): void {
  const s = collection(), l = hunts().filter((h) => h.who !== who || h.key !== key);
  if (!on || l.length < HUNTS) keep({ ...s, hunts: on ? [...l, { who, key }] : l });
}
/** Hunted cards among the ones that just came. */
function hits(s: Saved, came: [string, string][], draft?: Draft): { left: { hunts?: Hunt[] }; caught: { caught?: [string, string][] } } {
  const got = came.filter(([who, key]) => s.hunts?.some((h) => h.who === who && h.key === key));
  return got.length ? { left: { hunts: s.hunts!.filter((h) => !got.some(([who, key]) => who === h.who && key === h.key)) }, caught: { caught: [...(draft?.caught ?? []), ...got] } } : { left: {}, caught: {} };
}
/** Whose famous night has its anniversary today (`collectionCards.ts` knows): his card takes less, so a draft points at him too. */
export const todays = new Map<string, string[]>();
/** The word on a man you are after, in any draft. */
export const sought = (name: string): 'HUNT' | 'TODAY' | null =>
  hunts().some((h) => h.who === name) ? 'HUNT' : todays.get(name)?.some((k) => !ownedBy(name)?.x?.[k]) ? 'TODAY' : null;

/** Opens The Collection over whatever is on the screen; on a man's page with his name. */
export const openCollection = (name?: string): void => void window.dispatchEvent(new CustomEvent('primeball:collection', { detail: name ?? '' }));

/** All cards of the game (`collectionPool`), for the menu that has no player data yet; `scripts/testCollection.ts` keeps it true. */
export const COLLECTION_SIZE = 1668;
/** "NEW" on a man you don't have: once there are enough of them that it says something. */
export const isNewTo = (name: string): boolean => ownedCount() >= 10 && !ownedBy(name);
