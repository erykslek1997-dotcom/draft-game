/** The card game's rules hold: every game ends, the same moves give the same game, nobody is ever left without a way on. `npx tsx scripts/testCards.ts` */
import assert from 'node:assert/strict';
import { ANSWERS, answer, canPlay, deckOf, defend, HAND, leaves, lean, isTrick, newGame, next, play, replay, shoot, STOPS, stopWorth, type Game } from '../src/engine/possession';
import { RIVALS, setupOf, SQUADS } from '../src/engine/possessionNight';
import { mulberry32 } from '../src/engine/rng';

const say = (s: string) => console.log(`✓ ${s}`);
let games = 0, over = 0, maxCards = 0;
const plays = new Set<string>();
const finals: Game[] = [];
for (const [ri, rival] of RIVALS.entries()) for (const [si, squad] of SQUADS.entries()) {
  const setup = setupOf(squad, rival, 'x');
  const deck = deckOf(setup.you);
  assert.equal(deck.length, 13, 'ten cards and three tricks');
  assert.equal(new Set(deck.map((c) => c.id)).size, 13, 'no two cards share an id');
  for (let i = 0; i < 60; i++) {
    const g = newGame({ ...setup, seed: `t${ri}${si}${i}` }), r = mulberry32(i * 31 + ri * 7 + si);
    let guard = 0, cards = 0;
    while (g.phase !== 'over') {
      assert.ok(guard++ < 300, 'a game ends');
      assert.ok(g.clock > 0, 'the clock never runs out under a card');
      if (g.phase === 'end') { maxCards = Math.max(maxCards, cards); cards = 0; }
      if (g.phase === 'attack') {
        assert.equal(g.shots.length > 0, true, 'a shot is always there');
        assert.ok(g.hand.length <= HAND);
        for (const s of g.shots) assert.ok(s.chance >= 0.05 && s.chance <= 0.93, `chance ${s.chance}`);
        for (const c of g.hand) if (!isTrick(c.card)) { const l = lean(g, c); assert.equal(l.length, 3); assert.ok(Math.abs(l.reduce((a, x) => a + x.p, 0) - 1) < 1e-9); }
        assert.equal(new Set(g.on).size, 5, 'every man has a man');
        const can = g.hand.filter((c) => canPlay(g, c));
        if (can.length && r() < 0.6) { play(g, can[Math.floor(r() * can.length)].id); cards++; } else { shoot(g, Math.floor(r() * g.shots.length), g.andOne && r() < 0.1); }
      } else if (g.phase === 'answer') {
        const l = leaves(g);
        assert.deepEqual(l.map((x) => x.answer), ANSWERS[g.his!.act]);
        answer(g, l[Math.floor(r() * 3)].answer);
      } else if (g.phase === 'stop') {
        const can = g.stops.filter((c) => stopWorth(g, c));
        defend(g, can.length && r() < 0.5 ? can[0].man : null);
      } else next(g);
    }
    games++;
    if (g.plays.length > 12) over++;
    assert.notEqual(g.score[0], g.score[1], 'somebody wins');
    assert.ok(g.quarters.length >= 3 && g.stops.length === STOPS);
    g.names.forEach((n) => plays.add(n));
    if (i < 6) finals.push(g);
  }
}
say(`${games} games end with a winner, ${over} of them in overtime, up to ${maxCards} cards in one possession`);
for (const g of finals) {
  const again = replay(g.setup, g.moves);
  assert.deepEqual(again.score, g.score);
  assert.deepEqual(again.moves, g.moves);
  assert.deepEqual(again.log, g.log);
}
say(`${finals.length} games replayed from their moves, the same to the last shot`);
say(`${plays.size} named plays seen: ${[...plays].sort().join(', ')}`);
