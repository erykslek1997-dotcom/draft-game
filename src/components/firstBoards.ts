/**
 * Draw Five for somebody who has never played (2026-12-29, the first-game audit): on 66 of 80 random boards one of the first four cards had no
 * photo. These are ordinary boards with four photos in the first pack and a star among them, PRIME 95 or better, so that the first pack he
 * ever opens has the gold light in it (2026-12-30): Curry, Magic or Gilgeous-Alexander, with room under the cap for four good men after him.
 * `scripts/testFirstBoards.ts` keeps them that way when the players change.
 */
export const FIRST_BOARDS = ['first-10012', 'first-10013', 'first-10053', 'first-10118', 'first-14230', 'first-18002', 'first-18069', 'first-10100', 'first-10170', 'first-14234', 'first-10028', 'first-10040', 'first-10102', 'first-10111', 'first-10117', 'first-10197', 'first-10235', 'first-14150', 'first-18143', 'first-10046', 'first-18213', 'first-10124', 'first-18231', 'first-18010'];
export const firstSeed = (): string => FIRST_BOARDS[Math.floor(Math.random() * FIRST_BOARDS.length)];
