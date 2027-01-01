/**
 * Draw Five for somebody who has never played (2026-12-29, the first-game audit): on 66 of 80 random boards one of the first four cards had no
 * photo. These are ordinary boards with four photos in the first pack and a star among them, PRIME 95 or better, so that the first pack he
 * ever opens has the gold light in it (2026-12-30): Curry, Magic or Gilgeous-Alexander, with room under the cap for four good men after him.
 * `scripts/testFirstBoards.ts` keeps them that way when the players change.
 */
export const FIRST_BOARDS = ['first-60108', 'first-61019', 'first-70105', 'first-50056', 'first-50148', 'first-50207', 'first-50216', 'first-50351', 'first-50369', 'first-51005', 'first-51386', 'first-60075', 'first-60203', 'first-60270', 'first-50004', 'first-50017', 'first-50050', 'first-50091', 'first-50096', 'first-50133', 'first-50171', 'first-50183', 'first-50285', 'first-50286'];
export const firstSeed = (): string => FIRST_BOARDS[Math.floor(Math.random() * FIRST_BOARDS.length)];
