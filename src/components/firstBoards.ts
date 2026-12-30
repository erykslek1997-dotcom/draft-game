/**
 * Draw Five for somebody who has never played (2026-12-29, the first-game audit): on 66 of 80 random boards one of the first four cards had no
 * photo. These are ordinary boards with four photos in the first pack and a star among them, PRIME 95 or better, so that the first pack he
 * ever opens has the gold light in it (2026-12-30): Curry, Magic or Gilgeous-Alexander, with room under the cap for four good men after him.
 * `scripts/testFirstBoards.ts` keeps them that way when the players change.
 */
export const FIRST_BOARDS = ['first-4559', 'first-6641', 'first-7793', 'first-8465', 'first-4621', 'first-4700', 'first-6344', 'first-6502', 'first-6886', 'first-7182', 'first-7256', 'first-7274', 'first-7398', 'first-8330', 'first-9156', 'first-9330', 'first-9926', 'first-6071', 'first-4035', 'first-4084', 'first-4115', 'first-4516', 'first-4745', 'first-5142'];
export const firstSeed = (): string => FIRST_BOARDS[Math.floor(Math.random() * FIRST_BOARDS.length)];
