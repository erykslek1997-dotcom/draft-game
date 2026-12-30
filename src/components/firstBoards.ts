/**
 * Draw Five for somebody who has never played (2026-12-29, the first-game audit): on 66 of 80 random boards one of the first four cards had no
 * photo. These are ordinary boards with four photos in the first hand and a man everybody knows among them, PRIME 90 or better.
 * `scripts/testFirstBoards.ts` keeps them that way when the players change.
 */
export const FIRST_BOARDS = ['first-2396', 'first-2968', 'first-150', 'first-1068', 'first-715', 'first-1192', 'first-3230', 'first-878', 'first-36', 'first-38', 'first-68', 'first-254', 'first-574', 'first-2286', 'first-2347', 'first-3434', 'first-3278', 'first-2649', 'first-3448', 'first-2323'];
export const firstSeed = (): string => FIRST_BOARDS[Math.floor(Math.random() * FIRST_BOARDS.length)];
