import { FIRST_BOARDS } from '../src/components/firstBoards';
import photos from '../src/data/headshotIds.json';
import { dailyBoard, dealFor, slotFloor } from '../src/engine/bestFive';
import { STARTER_SLOTS } from '../src/engine/positions';
import { primeOf } from '../src/engine/prime';

/** Somebody's first four cards: everybody has his photo, one of them is a star with the gold light, and there is money left for the other four spots after him. */
let bad = 0;
for (const seed of FIRST_BOARDS) {
  const { pool, cap } = dailyBoard(seed), hand = dealFor(pool, 'PG', {}, cap), star = [...hand].sort((a, b) => primeOf(b) - primeOf(a))[0];
  const bare = hand.filter((c) => !(c.playerName in photos)).map((c) => c.playerName), rest = STARTER_SLOTS.slice(1).reduce((s, x) => s + slotFloor(x), 0);
  const wrong = [bare.length && `no photo: ${bare.join(', ')}`, primeOf(star) < 95 && `best is ${star.playerName}, PRIME ${primeOf(star)}`, star.fga + rest > cap && `${star.playerName} doesn't fit`].filter(Boolean);
  if (wrong.length) bad++;
  console.log(`${wrong.length ? 'FAIL' : 'PASS'} ${seed}: ${star.playerName} ${primeOf(star)}${wrong.length ? `. ${wrong.join('. ')}` : ''}`);
}
if (bad) process.exit(1);
