import type { Need } from './momentWords';

/** What the menu knows of a famous night: its card, whose, what, and the year; then what the card shows (`night/DayCard.tsx`). */
export type NightOfDay = [id: string, who: string, big: string, year: number, prime: number, color: string, about: string, need: Need, po?: 1];
interface Night {
  id: string;
  who: string;
  big: string;
  date: string;
  prime: number;
  about: string;
  need: Need;
  po?: 1;
}
/** By month and day, the greatest first. `card`: the PRIME on the card and the colour of his team. */
export function momentDays<T extends Night>(list: T[], card: (m: T) => { prime: number; color: string }): Record<string, NightOfDay[]> {
  const out: Record<string, NightOfDay[]> = {};
  for (const m of [...list].sort((a, b) => a.date.slice(5).localeCompare(b.date.slice(5)) || b.prime - a.prime)) {
    const { prime, color } = card(m);
    (out[m.date.slice(5)] ??= []).push([m.id, m.who, m.big, +m.date.slice(0, 4), prime, color, m.about, m.need, ...(m.po ? [1 as const] : [])] as NightOfDay);
  }
  return out;
}
