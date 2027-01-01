/** A famous night in words, for The Collection and for the menu, which has no player data yet. */
type Stat = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'tpm';
export type Need = [Stat, number] | ['one'] | ['close'];
/** What a card takes: `po`, in the playoffs. */
export interface Takes {
  need: Need;
  po?: 1;
}
const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
export const num = (n: number) => NUM[n] ?? String(n);
export const dated = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
/** What people call him: the last name, or what stands for it. */
export const shortName = (p: string) => p.replace(/ \([^)]*\)$/, '').replace(/ (Jr\.|Sr\.|II|III|IV)$/, '').replace(/^\S+ (?=\S)/, '');

/** On its anniversary (2027-01-01) a card takes a fifth less, and no playoffs. Everyone can still earn it on any other day. */
export const onItsDay = <T extends Takes>(m: T): T => ({ ...m, po: undefined, need: m.need[0] === 'one' || m.need[0] === 'close' ? m.need : [m.need[0], Math.ceil(m.need[1]! * 0.8)] });
/** By how much a close one is won; on its day a little more will do. */
export const margin = (m: Takes, today: boolean) => (m.need[0] === 'one' ? 1 : 2) + (today ? 3 : 0);
export const needWords = (m: Takes, who: string, within = margin(m, false)): string => {
  const in_ = m.po ? ' in a playoff game' : ' in a game';
  if (m.need[0] === 'one' || m.need[0] === 'close') return `You win a ${m.po ? 'playoff ' : ''}game by ${within === 1 ? 'one point' : `${num(within).toLowerCase()} points or less`} with ${who} on the floor.`;
  // two minutes, one shot: Joe Johnson's night in Boston
  if (m.need[0] === 'pts' && m.need[1]! <= 2) return `${who} makes one shot for you${in_}. One is enough.`;
  const n = m.need[1], what: Record<Stat, string> = { pts: `scores ${n}`, tpm: `makes ${n} threes`, reb: `takes ${n} rebounds`, ast: `has ${n} assists`, stl: `has ${n} steals`, blk: `blocks ${n} shots` };
  return `${who} ${what[m.need[0]]} for you${in_}.`;
};
/** What a famous night's card takes today, and on any other day. */
export const todayWords = (m: Takes, who: string) => ({ how: needWords(onItsDay(m), who, margin(m, true)), usual: needWords(m, who) });
