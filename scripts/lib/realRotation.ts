import type { PlayerSpan, Position } from '../../src/data/schema';
import { positionFitMultiplier } from '../../src/engine/positions';
import type { Rotation } from '../../src/engine/types';

/**
 * 2026-12-11 (the user: "testy powinny być na realnych minutach drużyn, skoro silnik daje 12 minut Kukočowi na PG"): a real team's
 * rotation for the judges from its players' real season minutes — each player's share of the eight's minutes, times 240 —
 * laid on the floor at his primary position first, the rest where he can really play (position fit, then the nearest
 * position), every slot 48. Each slot is listed by minutes, so its biggest share is the starter.
 */
const ORDER: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
export function realRotation(spans: PlayerSpan[], seasonMinutes: number[], teamMinutes?: number, po?: { power: number; cap: number }): Rotation {
  // Each player's real share of his team's minutes (the whole roster's), as minutes a game; the minutes of the players past
  // the eight go to the eight by how far each is from 40 (the bench, not the stars, absorbs them).
  const total = teamMinutes ?? seasonMinutes.reduce((a, b) => a + b, 0);
  const left = spans.map((_, i) => (240 * seasonMinutes[i]) / total);
  const rest = 240 - left.reduce((a, b) => a + b, 0);
  const head = left.map((m) => Math.max(0, 40 - m));
  const headSum = head.reduce((a, b) => a + b, 0) || 1;
  for (let i = 0; i < left.length; i++) left[i] += (rest * head[i]) / headSum;
  // 2026-12-12 (`PO_TIGHT`, measurement; the user approved playoff tightening): playoff rotations shorten — minutes
  // ∝ minutes^PO_TIGHT, back to 240, nobody past `PO_CAP` (the excess to the rest by the same weights).
  // 2026-12-16: the series judge passes the game's own playoff shortening (`po`); `PO_TIGHT` still overrides for a measurement.
  const PO_TIGHT = Number(process.env.PO_TIGHT ?? po?.power ?? '1');
  const PO_CAP = Number(process.env.PO_CAP ?? po?.cap ?? '42');
  if (PO_TIGHT !== 1) {
    const w = left.map((m) => Math.pow(Math.max(0, m), PO_TIGHT));
    const capped = new Set<number>();
    for (let it = 0; it < 8; it++) {
      const free = 240 - capped.size * PO_CAP;
      const ws = w.reduce((a, x, i) => a + (capped.has(i) ? 0 : x), 0) || 1;
      let changed = false;
      for (let i = 0; i < left.length; i++) {
        if (capped.has(i)) { left[i] = PO_CAP; continue; }
        left[i] = (free * w[i]) / ws;
        if (left[i] > PO_CAP) { capped.add(i); changed = true; }
      }
      if (!changed) break;
    }
  }
  const room: Record<Position, number> = { PG: 48, SG: 48, SF: 48, PF: 48, C: 48 };
  const slots: Record<Position, { playerId: string; minutes: number }[]> = { PG: [], SG: [], SF: [], PF: [], C: [] };
  const put = (i: number, slot: Position, m: number) => {
    const take = Math.min(m, room[slot]);
    if (take <= 0) return 0;
    room[slot] -= take; left[i] -= take;
    const row = slots[slot].find((x) => x.playerId === spans[i].id);
    if (row) row.minutes += take; else slots[slot].push({ playerId: spans[i].id, minutes: take });
    return take;
  };
  const byMinutes = spans.map((_, i) => i).sort((a, b) => left[b] - left[a]);
  for (const i of byMinutes) put(i, spans[i].primaryPosition as Position, left[i]);
  const dist = (p: PlayerSpan, s: Position) => Math.abs(ORDER.indexOf(p.primaryPosition as Position) - ORDER.indexOf(s));
  for (let pass = 0; pass < 3; pass++) for (const i of byMinutes) {
    if (left[i] <= 0.01) continue;
    const order = [...ORDER].filter((s) => room[s] > 0).sort((a, b) => (positionFitMultiplier(spans[i], b) - positionFitMultiplier(spans[i], a)) || dist(spans[i], a) - dist(spans[i], b));
    for (const s of order) { if (left[i] <= 0.01) break; put(i, s, left[i]); }
  }
  for (const s of ORDER) {
    // Whole minutes, the slot still 48.
    const list = slots[s].sort((a, b) => b.minutes - a.minutes);
    let acc = 0; for (const x of list) { x.minutes = Math.round(x.minutes); acc += x.minutes; }
    if (list[0]) list[0].minutes += 48 - acc;
    slots[s] = list.filter((x) => x.minutes > 0);
  }
  return { slots } as unknown as Rotation;
}
