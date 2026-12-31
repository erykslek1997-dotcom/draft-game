/**
 * Draw Five for somebody who has never played (2026-12-29, the first-game audit): on 66 of 80 random boards one of the first four cards had no
 * photo. These are ordinary boards with four photos in the first pack and a star among them, PRIME 95 or better, so that the first pack he
 * ever opens has the gold light in it (2026-12-30): Curry, Magic or Gilgeous-Alexander, with room under the cap for four good men after him.
 * `scripts/testFirstBoards.ts` keeps them that way when the players change.
 */
export const FIRST_BOARDS = ['first-20317', 'first-34199', 'first-20127', 'first-20132', 'first-24152', 'first-24155', 'first-24205', 'first-30016', 'first-30288', 'first-30315', 'first-30375', 'first-34026', 'first-34114', 'first-34152', 'first-20003', 'first-20041', 'first-20052', 'first-20061', 'first-20064', 'first-20110', 'first-20128', 'first-20137', 'first-20169', 'first-20203'];
export const firstSeed = (): string => FIRST_BOARDS[Math.floor(Math.random() * FIRST_BOARDS.length)];
