import type { PlayerSpan, Position } from '../data/schema';
import { spanById } from './bestFive';
import { headToHeadMargin } from './liveGame';
import { STARTER_SLOTS } from './positions';
import type { Coach, Setup } from './possession';
import { manOf } from './possessionMan';

/** The preview's three squads and four rivals (the managers of `data/gms.ts`): what each one does without thinking is what you learn to read. */
export interface CardSquad {
  id: string;
  name: string;
  line: string;
  ids: string[];
}
export interface CardRival {
  code: string;
  ids: string[];
  coach: Coach;
  /** The scouting line: what he always does. */
  scout: string;
  /** A boss: six plays at the end instead of four. */
  boss?: true;
}
export const SQUADS: CardSquad[] = [
  { id: 'arc', name: 'Seven seconds', line: 'Nash and Miller. Get them half a step and it is over.', ids: ['nash-04-06', 'miller-93-95', 'pippen-94-96', 'wallara01-2004-2005', 'waltobi01-1977-1978'] },
  { id: 'paint', name: 'Feed the beast', line: 'Shaq and McHale inside, Isiah and Drexler running at the rim.', ids: ['thomais01-cw-1984-1985', 'drexlcl01-cw-1991-1992', 'gervige01-1978-1979', 'mchalke01-1986-1987', 'shaq-99-01'] },
  { id: 'lock', name: 'Nothing easy', line: 'Five stoppers. Kawhi gets you the points.', ids: ['kidd-01-03', 'dumarjo01-1989-1990', 'kawhi-15-17', 'draymond-15-17', 'wallace-b'] },
];
/** In the order you meet them: each reads better and learns faster than the last. */
export const RIVALS: CardRival[] = [
  {
    code: 'LBC', ids: ['lillada01-2018-2019', 'klay-14-16', 'lewisra02-2008-2009', 'dirk-05-07', 'lopezbr01-2023-2024'], scout: 'Hangs back on screens and ducks under shooters. Too lazy to double anybody.',
    coach: { iq: 0.3, habits: { screen: [1, 6, 1], drive: [1, 5, 2], post: [1, 5, 1], off: [1, 5, 1], cut: [4, 1, 3], hand: [1, 5, 1], iso: [1, 5, 1] } },
  },
  {
    code: 'SFE', ids: ['payton-95-97', 'jonesed02-2000-2001', 'iguodan01-cw-2012-2013', 'kempsh01-cw-1993-1994', 'howardw01-2009-2010'], scout: 'Sends two at everything: traps the screen, doubles the post, jumps the passing lane.',
    coach: { iq: 0.4, habits: { screen: [1, 1, 5], drive: [5, 1, 1], post: [5, 1, 2], off: [2, 1, 5], cut: [2, 4, 1], hand: [3, 1, 3], iso: [4, 1, 3] } },
  },
  {
    code: 'RAL', ids: ['stockton-93-95', 'allen-00-02', 'piercpa01-2002-2003', 'malone-96-98', 'mutomdi01-cw-1997-1998'], scout: 'Switches everything and keeps his big men at the rim. Shows you nothing twice.',
    coach: { iq: 0.85, habits: { screen: [5, 2, 1], drive: [1, 2, 5], post: [2, 4, 2], off: [2, 1, 5], cut: [1, 2, 4], hand: [2, 1, 5], iso: [2, 4, 1] } },
  },
  {
    code: 'RIC', ids: ['cp3-14-16', 'ginobma01-2007-2008', 'kingbe01-1984-1985', 'duncati01-cw-2002-2003', 'olajuha01-cw-1993-1994'], scout: 'No habits to speak of. He takes away what you do best, and he remembers.', boss: true,
    coach: { iq: 1, habits: { screen: [3, 3, 2], drive: [2, 2, 3], post: [2, 3, 2], off: [3, 1, 3], cut: [1, 3, 2], hand: [3, 1, 3], iso: [2, 3, 1] } },
  },
];
export const spansOf = (ids: string[]): PlayerSpan[] => ids.map((id) => spanById(id)!);
const lineup = (l: PlayerSpan[]) => Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, l[i]])) as Record<Position, PlayerSpan>;
export function setupOf(squad: CardSquad, rival: CardRival, seed: string): Setup {
  const you = spansOf(squad.ids), him = spansOf(rival.ids);
  const men = (l: PlayerSpan[]) => l.map((p, i) => ({ ...manOf(p), pos: STARTER_SLOTS[i] }));
  return { seed, you: men(you), him: men(him), coach: rival.coach, edge: headToHeadMargin(lineup(you), lineup(him)), ...(rival.boss ? { finish: 6 as const } : {}) };
}
