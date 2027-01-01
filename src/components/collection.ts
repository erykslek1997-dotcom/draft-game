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
}
interface Saved {
  men: Record<string, Mine>;
  drafts: Record<string, Draft>;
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
  keep({ men, drafts: { ...s.drafts, [id]: { ...(old ?? { fresh: names.filter((n) => !s.men[n]) }), ...(won ? { won: 1 as const } : {}), ...(title ? { title: 1 as const } : {}) } } });
}
/** One man signed on the way (The Run): in the collection as part of that draft. */
export function collectOne(id: string, name: string): void {
  const s = collection(), draft = s.drafts[id] ?? { fresh: [] }, m = s.men[name], had = draft.had ?? [];
  if (had.includes(name)) return;
  keep({ men: { ...s.men, [name]: m ? { ...m, n: m.n + 1 } : { d: day(), n: 1 } }, drafts: { ...s.drafts, [id]: { ...draft, fresh: m ? draft.fresh : [...draft.fresh, name], had: [...had, name] } } });
}

export interface Change {
  name: string;
  best?: BestNight;
  honors?: Honor[];
  cards?: string[];
}
/** What `collectionCards.ts` found in the games of a draft. */
export function collectChanges(id: string, changes: Change[], season?: boolean): void {
  const s = collection(), men = { ...s.men }, draft: Draft = s.drafts[id] ?? { fresh: [] }, cards = [...(draft.cards ?? [])];
  for (const c of changes) {
    const m = men[c.name];
    if (!m) continue;
    const fresh = (c.cards ?? []).filter((k) => !m.x?.[k]);
    men[c.name] = { ...m, ...(c.best ? { b: c.best } : {}), ...(c.honors?.length ? { h: [...new Set([...(m.h ?? []), ...c.honors])] } : {}), ...(fresh.length ? { x: { ...m.x, ...Object.fromEntries(fresh.map((k) => [k, day()])) } } : {}) };
    for (const k of fresh) cards.push([c.name, k]);
  }
  keep({ men, drafts: { ...s.drafts, [id]: { ...draft, ...(cards.length ? { cards } : {}), ...(season ? { season: 1 as const } : {}) } } });
}

/** Opens The Collection over whatever is on the screen; on a man's page with his name. */
export const openCollection = (name?: string): void => void window.dispatchEvent(new CustomEvent('primeball:collection', { detail: name ?? '' }));

/** All cards of the game (`collectionPool`), for the menu that has no player data yet; `scripts/testCollection.ts` keeps it true. */
export const COLLECTION_SIZE = 1668;
/** "NEW" on a man you don't have: once there are enough of them that it says something. */
export const isNewTo = (name: string): boolean => ownedCount() >= 10 && !ownedBy(name);
