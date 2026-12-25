import { spanById } from '../engine/bestFive';
import type { RunState } from '../engine/runState';

/** The Run on this device: the run being played, so a reload loses nothing, and the longest one so far. Players are kept by id. */
const KEY = 'primeball.run4', BEST = 'primeball.run.best';
const isSpan = (v: unknown): v is { id: string } => typeof v === 'object' && v !== null && 'spanLabel' in v && 'playerName' in v;

export function saveRun(run: RunState | null): void {
  try {
    if (!run) return localStorage.removeItem(KEY);
    localStorage.setItem(KEY, JSON.stringify(run, (_, v) => (isSpan(v) ? { $p: v.id } : v)));
  } catch {
    /* private window: the run lives until the page closes */
  }
}
export function savedRun(): RunState | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null', (_, v) => {
      if (!v || typeof v !== 'object' || !('$p' in v)) return v;
      const p = spanById(v.$p as string);
      if (!p) throw new Error('unknown player');
      return p;
    }) as RunState | null;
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
