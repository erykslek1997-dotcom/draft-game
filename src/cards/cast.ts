import type { DuelMind, FiveMan } from '../engine/fiveDuel';

/** Everybody in the card game, ready to draw: the men with their numbers and colours, the squads, the rivals. */
export interface CardMan extends FiveMan {
  /** His team's colour. */
  band: string;
  /** For the floor: inches, pounds, and whether he is a shooter. */
  height: number;
  weight: number;
  shoots: boolean;
}
export interface CardCast {
  squads: { id: string; name: string; line: string; men: CardMan[] }[];
  rivals: { code: string; team: string; name: string; says: string; scout: string; bg: string; fg: string; mind: DuelMind; boss?: true; men: CardMan[] }[];
}
