import type { Coach, Man } from '../engine/possession';

/** Everybody in the card game, ready to draw: the men with their PRIME and colours, the squads, the rivals. */
export interface CardMan extends Man {
  prime: number;
  /** His team's colour and the ink on it. */
  band: string;
  ink: string;
}
export interface CardCast {
  squads: { id: string; name: string; line: string; men: CardMan[] }[];
  rivals: { code: string; team: string; name: string; says: string; scout: string; bg: string; fg: string; coach: Coach; boss?: true; men: CardMan[] }[];
  /** What the engine expects of each squad against each rival. */
  edge: number[][];
}
