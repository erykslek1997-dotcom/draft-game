import { supabase } from './supabase';
import { getSettings } from '../settings';

/**
 * 2026-12-02: anonymous game data (TODO "Primeball — plan", analytics variant A). What modes are
 * opened, which drafts get finished and who was picked — for the engine's calibration and the
 * channel ("70% take Jordan in round 1"), and since 2026-12-24 the error that stopped a screen (CrashScreen.tsx). No user id, no device id, nothing kept in the browser for
 * it: one row per event in `game_events`, which players can write but not read. Off with the
 * "Share anonymous game data" setting; only the production build sends.
 */
export type GameEventKind = 'mode_open' | 'draft_end' | 'crash';

const sent = new Set<string>();

export function trackEvent(kind: GameEventKind, mode: string, data: Record<string, unknown> = {}, onceKey?: string): void {
  if (!supabase || !import.meta.env.PROD || getSettings().shareData === 'off') return;
  if (onceKey) {
    if (sent.has(onceKey)) return;
    sent.add(onceKey);
  }
  void supabase
    .from('game_events')
    .insert({ kind, mode, data })
    .then(
      () => undefined,
      () => undefined,
    );
}
