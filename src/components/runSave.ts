import { spanById, type Lineup } from '../engine/bestFive';
import type { PlayerSpan, Position } from '../data/schema';
import type { RunRival } from '../engine/run';

/** The Run on this device: the run being played, so a reload loses nothing, and the longest one so far. */
type Ids = Partial<Record<Position, string>>;
export interface RunSave {
  seed: string;
  /** The cap the run began with, and yours now. */
  start: number;
  cap: number;
  redraws: number;
  /** `reward`: a win to spend. `ready`: the next rival waits. `over`: lost, or all ten beaten. */
  phase: 'reward' | 'ready' | 'over';
  five: Lineup;
  /** The five you just beat (or that beat you). */
  last: RunRival;
  next?: RunRival;
  /** The four cards are out: no way back to the other rewards. */
  drawing?: number;
  games: { team: string; you: number; them: number }[];
  /** This run is the longest so far. */
  best?: boolean;
}
const KEY = 'primeball.run', BEST = 'primeball.run.best';
export const winsOf = (r: Pick<RunSave, 'games'>): number => r.games.filter((g) => g.you > g.them).length;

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
    localStorage.setItem(KEY, JSON.stringify({ ...run, five: ids(run.five), last: rival(run.last), next: rival(run.next) }));
  } catch {
    /* private window: the run lives until the page closes */
  }
}
export function savedRun(): RunSave | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!r) return null;
    const rival = (x?: RunRival) => x && { ...x, five: spans(x.five as unknown as Ids) };
    return { ...r, five: spans(r.five), last: rival(r.last), next: rival(r.next) } as RunSave;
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
