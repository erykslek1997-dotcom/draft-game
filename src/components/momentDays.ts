/** What the menu knows of a famous night: its card, whose, what, and the year. */
export type NightOfDay = [id: string, who: string, big: string, year: number];
/** By month and day, the greatest first. */
export function momentDays(list: { id: string; who: string; big: string; date: string; prime: number }[]): Record<string, NightOfDay[]> {
  const out: Record<string, NightOfDay[]> = {};
  for (const m of [...list].sort((a, b) => a.date.slice(5).localeCompare(b.date.slice(5)) || b.prime - a.prime)) (out[m.date.slice(5)] ??= []).push([m.id, m.who, m.big, +m.date.slice(0, 4)]);
  return out;
}
