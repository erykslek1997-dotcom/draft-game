import { spanById, type Lineup } from '../engine/bestFive';
import type { PlayerSpan, Position } from '../data/schema';
import type { RunRival, Twist } from '../engine/run';

/** The Run on this device: the run being played, so a reload loses nothing, and the longest one so far. */
type Ids = Partial<Record<Position, string>>;
export interface RunGame {
  team: string;
  twist?: Twist;
  you: number;
  them: number;
  won: boolean;
  /** What your plan was worth. */
  plan: number;
  /** What you took after it. */
  took?: string;
}
export interface RunSave {
  seed: string;
  /** The cap the run began with, and yours now. */
  start: number;
  cap: number;
  redraws: number;
  /** Losses the run still survives. */
  lives: number;
  /** `ready`: the next rival waits for your plan. `reward`: a win to spend. `road`: choose who is next. `over`: lost, or all ten beaten. */
  phase: 'ready' | 'reward' | 'road' | 'over';
  five: Lineup;
  next?: RunRival;
  /** The plan you tipped off with: the game is on, and a reload finds it still on. */
  plan?: number;
  /** The five you just played. */
  last?: RunRival;
  /** Who waits after it, once they have drafted. */
  roads?: RunRival[];
  /** The reward you opened: which of the three, how many draws, the position (or man) you chose first, men already taken, the draw already turned over. */
  hand?: { i: number; n: number; slot?: Position; taken?: number; seen?: number };
  games: RunGame[];
  /** This run is the longest so far. */
  best?: boolean;
}
const KEY = 'primeball.run2', BEST = 'primeball.run.best';
export const winsOf = (r: Pick<RunSave, 'games'>): number => r.games.filter((g) => g.won).length;

const ids = (five: Lineup): Ids => Object.fromEntries(Object.entries(five).map(([k, p]) => [k, (p as PlayerSpan).id]));
const spans = (five: Ids): Lineup => Object.fromEntries(Object.entries(five).map(([k, id]) => {
  const p = spanById(id as string);
  if (!p) throw new Error('unknown player');
  return [k, p];
}));

export function saveRun(run: RunSave | null): void {
  try {
    if (!run) return localStorage.removeItem(KEY);
    const rival = (r?: RunRival) => r && { ...r, five: ids(r.five) };
    localStorage.setItem(KEY, JSON.stringify({ ...run, five: ids(run.five), last: rival(run.last), next: rival(run.next), roads: run.roads?.map(rival) }));
  } catch {
    /* private window: the run lives until the page closes */
  }
}
export function savedRun(): RunSave | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!r) return null;
    const rival = (x?: RunRival) => x && { ...x, five: spans(x.five as unknown as Ids) };
    return { ...r, five: spans(r.five), last: rival(r.last), next: rival(r.next), roads: r.roads?.map(rival) } as RunSave;
  } catch {
    return null;
  }
}
export function bestRun(): number {
  try {
    return Number(localStorage.getItem(BEST)) || 0;
  } catch {
    return 0;
  }
}
/** True when it beats the longest so far. */
export function keepBest(wins: number): boolean {
  if (wins <= bestRun()) return false;
  try {
    localStorage.setItem(BEST, String(wins));
  } catch {
    /* nothing to keep it in */
  }
  return true;
}
