/**
 * Draw Five for somebody who has never played (2026-12-29, the first-game audit): on 66 of 80 random boards one of the first four cards had no
 * photo. These are ordinary boards with four photos in the first pack and a star among them, PRIME 95 or better, so that the first pack he
 * ever opens has the gold light in it (2026-12-30): Curry, Magic or Gilgeous-Alexander, with room under the cap for four good men after him.
 * `scripts/testFirstBoards.ts` keeps them that way when the players change.
 */
export const FIRST_BOARDS = ['first-10245', 'first-10216', 'first-10273', 'first-10023', 'first-14164', 'first-10221', 'first-14320', 'first-10167', 'first-18188', 'first-18051', 'first-18325', 'first-10243', 'first-14015', 'first-14185', 'first-14307', 'first-14310', 'first-14315', 'first-18037', 'first-18143', 'first-18146', 'first-18238', 'first-18239', 'first-18371', 'first-18376'];
export const firstSeed = (): string => FIRST_BOARDS[Math.floor(Math.random() * FIRST_BOARDS.length)];
