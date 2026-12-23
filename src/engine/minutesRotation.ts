import type { PlayerSpan, Position } from '../data/schema';
import { positionFitMultiplier } from './positions';
import type { Rotation } from './types';

/**
 * 2026-12-12 (the user: "zamiast depth chartu użytkownik każdemu graczowi przypisuje z tabeli zakładaną liczbę minut i ma
 * podgląd ile jest na danej pozycji"): a rotation from each player's minutes a game. The minutes are laid on the floor the way
 * the judges lay real teams (scripts/lib/realRotation.ts): his primary position first, the rest where he can really play
 * (position fit, then the nearest position), every slot 48 at most. Each slot is listed by minutes, so its biggest share is
 * the starter. Minutes that find no slot with room are returned as `unplaced` (the table shows them).
 */
const ORDER: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
export function minutesRotation(
  roster: PlayerSpan[],
  minutes: Record<string, number>,
  locks: Record<string, Position> = {},
): { rotation: Rotation; unplaced: number } {
  const left = roster.map((p) => Math.max(0, minutes[p.id] ?? 0));
  const room: Record<Position, number> = { PG: 48, SG: 48, SF: 48, PF: 48, C: 48 };
  const slots: Record<Position, { playerId: string; minutes: number }[]> = { PG: [], SG: [], SF: [], PF: [], C: [] };
  const put = (i: number, slot: Position, m: number) => {
    const take = Math.min(m, room[slot]);
    if (take <= 0) return;
    room[slot] -= take;
    left[i] -= take;
    const row = slots[slot].find((x) => x.playerId === roster[i].id);
    if (row) row.minutes += take;
    else slots[slot].push({ playerId: roster[i].id, minutes: take });
  };
  // A player the user pinned to one position plays only there, and goes on the floor first (the user's word beats the rule).
  const locked = (i: number) => locks[roster[i].id];
  const byMinutes = roster.map((_, i) => i).sort((a, b) => Number(!!locked(b)) - Number(!!locked(a)) || left[b] - left[a]);
  for (const i of byMinutes) put(i, locked(i) ?? (roster[i].primaryPosition as Position), left[i]);
  const dist = (p: PlayerSpan, s: Position) => Math.abs(ORDER.indexOf(p.primaryPosition as Position) - ORDER.indexOf(s));
  for (let pass = 0; pass < 3; pass++) {
    for (const i of byMinutes) {
      if (left[i] <= 0 || locked(i)) continue;
      const order = [...ORDER]
        .filter((s) => room[s] > 0)
        .sort((a, b) => positionFitMultiplier(roster[i], b) - positionFitMultiplier(roster[i], a) || dist(roster[i], a) - dist(roster[i], b));
      for (const s of order) {
        if (left[i] <= 0) break;
        put(i, s, left[i]);
      }
    }
  }
  // 2026-12-16 (the user: the automat put Cheeks at PF): a player laid where he cannot play (fit 0) swaps those minutes with one
  // placed elsewhere who can take the slot, when he can play that other slot (Hawkins at PF, Hauser at SF -> Hauser PF, Hawkins SF).
  const fit = (i: number, s: Position) => s === roster[i].primaryPosition || positionFitMultiplier(roster[i], s) > 0;
  const idx = new Map(roster.map((p, i) => [p.id, i]));
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const s of ORDER) {
      for (const x of slots[s]) {
        const xi = idx.get(x.playerId)!;
        if (x.minutes <= 0 || fit(xi, s)) continue;
        for (const t of ORDER) {
          if (t === s || !fit(xi, t) || x.minutes <= 0) continue;
          for (const y of slots[t]) {
            const yi = idx.get(y.playerId)!;
            if (y.playerId === x.playerId || y.minutes <= 0 || !fit(yi, s)) continue;
            const a = Math.min(x.minutes, y.minutes);
            x.minutes -= a; y.minutes -= a;
            const xt = slots[t].find((e) => e.playerId === x.playerId);
            if (xt) xt.minutes += a; else slots[t].push({ playerId: x.playerId, minutes: a });
            const ys = slots[s].find((e) => e.playerId === y.playerId);
            if (ys) ys.minutes += a; else slots[s].push({ playerId: y.playerId, minutes: a });
            moved = true;
            if (x.minutes <= 0) break;
          }
        }
      }
    }
    if (!moved) break;
  }
  for (const s of ORDER) slots[s] = slots[s].filter((x) => x.minutes > 0).sort((a, b) => b.minutes - a.minutes);
  return { rotation: { slots } as unknown as Rotation, unplaced: left.reduce((a, b) => a + b, 0) };
}

/** The minutes a game each player plays across the slots of a rotation. */
export function minutesOf(rotation: Rotation | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const list of Object.values(rotation?.slots ?? {})) for (const x of list ?? []) out[x.playerId] = (out[x.playerId] ?? 0) + x.minutes;
  return out;
}
