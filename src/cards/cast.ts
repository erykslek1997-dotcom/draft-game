import type { CoachMan, CoachMind } from '../engine/coachDuel';

/** Everybody in the card game, ready to draw: the men with their numbers and colours, the squads, the rivals. */
export interface CardMan extends CoachMan {
  /** His team's colour. */
  band: string;
  /** For the floor: pounds, and whether he is a shooter. */
  weight: number;
  shoots: boolean;
}
export interface CardCast {
  squads: { id: string; name: string; line: string; men: CardMan[] }[];
  rivals: { code: string; team: string; name: string; says: string; scout: string; bg: string; fg: string; mind: CoachMind; boss?: true; men: CardMan[] }[];
}
