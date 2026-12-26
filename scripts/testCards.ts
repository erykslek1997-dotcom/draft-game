/** The card game's rules hold: every game ends, the same moves give the same game, nobody is ever left without a way on. `npx tsx scripts/testCards.ts` */
import assert from 'node:assert/strict';
import { ACTS, ANSWERS, answer, bestShot, callTimeout, canPlay, deckOf, defend, HAND, leaves, lean, isTrick, newGame, next, pick, PLANS, play, quarterOf, replay, shoot, short, stopWorth, type Game, type Setup } from '../src/engine/possession';
import { RIVALS, setupOf, SQUADS } from '../src/engine/possessionNight';
import { mulberry32 } from '../src/engine/rng';

const say = (s: string) => console.log(`✓ ${s}`);
let games = 0, over = 0, maxCards = 0, quarters = 0;
const plays = new Set<string>(), prizes = new Set<string>(), plans = new Set<string>();
const finals: [Setup, Game][] = [];
for (const plan of Object.values(PLANS)) for (const act of ACTS) assert.ok(ANSWERS[act].includes(plan[act]), 'a plan is made of his own answers');
for (const [ri, rival] of RIVALS.entries()) for (const [si, squad] of SQUADS.entries()) {
  const setup = setupOf(squad, rival, 'x');
  const deck = deckOf(setup.you);
  assert.equal(deck.length, 13, 'ten cards and three tricks');
  assert.equal(new Set(deck.map((c) => c.id)).size, 13, 'no two cards share an id');
  for (let i = 0; i < 60; i++) {
    const first = { ...setup, seed: `t${ri}${si}${i}` }, g = newGame(first), r = mulberry32(i * 31 + ri * 7 + si);
    let guard = 0, cards = 0, before: [number, number] = [0, 0];
    while (g.phase !== 'over') {
      assert.ok(guard++ < 200, 'a game ends');
      assert.ok(g.clock > 0, 'the clock never runs out under a card');
      if (g.phase === 'end') {
        const e = g.endings[g.endings.length - 1].end;
        if (short(g)) {
          quarters++;
          assert.ok(cards <= 1, 'a quarter is one card');
          const q = [g.score[0] - before[0], g.score[1] - before[1]], w = g.won[quarterOf(g)];
          assert.deepEqual(q, e.run);
          assert.equal(q[0] > q[1], w.side === 0, 'whoever has more points has the quarter');
          assert.equal(Boolean(e.gain), w.side === 1, 'he takes something from a quarter he wins');
          assert.ok(Math.abs(q[0] - q[1]) <= 2, 'the last minutes are still a game');
        } else maxCards = Math.max(maxCards, cards);
        cards = 0;
        before = [...g.score];
        next(g);
      } else if (g.phase === 'pick') {
        assert.equal(g.stake!.yours.length, 2, 'two prizes to choose from');
        const p = g.stake!.yours[Math.floor(r() * 2)];
        prizes.add(p.id);
        pick(g, g.stake!.yours.indexOf(p));
      } else if (g.phase === 'attack') {
        assert.ok(g.shots.length > 0, 'a shot is always there');
        assert.ok(g.hand.length <= HAND);
        for (const s of g.shots) assert.ok(s.chance >= 0.05 && s.chance <= 0.93, `chance ${s.chance}`);
        for (const c of g.hand) if (!isTrick(c.card)) { const l = lean(g, c); assert.equal(l.length, 3); assert.ok(Math.abs(l.reduce((a, x) => a + x.p, 0) - 1) < 1e-9); }
        assert.equal(new Set(g.on).size, 5, 'every man has a man');
        const can = g.hand.filter((c) => canPlay(g, c));
        if (g.plan && !g.bent) plans.add(g.plan.id);
        if (short(g)) {
          if (cards) { assert.equal(can.length, 0, 'no second card in a quarter'); shoot(g, bestShot(g)); continue; }
          assert.equal(can.length, HAND, 'four cards to choose from');
        } else if (g.timeout && r() < 0.3) { callTimeout(g); assert.equal(g.timeout, false); assert.equal(g.hand.length, HAND); continue; }
        if (can.length && (short(g) || r() < 0.6)) { play(g, can[Math.floor(r() * can.length)].id); cards++; } else shoot(g, Math.floor(r() * g.shots.length), g.andOne && r() < 0.3);
      } else if (g.phase === 'answer') {
        const l = leaves(g);
        assert.deepEqual(l.map((x) => x.answer), ANSWERS[g.his!.act]);
        answer(g, l[Math.floor(r() * 3)].answer);
      } else {
        const can = g.stops.filter((c) => stopWorth(g, c));
        defend(g, !short(g) && can.length && r() < 0.5 ? can[0].man : null);
      }
    }
    games++;
    if (g.plays.length > 3 + (setup.finish ?? 4)) over++;
    assert.notEqual(g.score[0], g.score[1], 'somebody wins');
    assert.equal(g.won.length, 3);
    assert.ok(g.quarters.length >= 4, 'a score for every quarter');
    assert.deepEqual(g.quarters[g.quarters.length - 1], g.score);
    g.names.forEach((n) => plays.add(n));
    if (i < 6) finals.push([first, g]);
  }
}
assert.equal(prizes.size, 7, 'every prize is offered');
assert.equal(plans.size, 4, 'every plan is shown');
say(`${quarters} quarters: one card each, a prize for whoever takes it`);
say(`${games} games end with a winner, ${over} of them in overtime, up to ${maxCards} cards in one possession`);
for (const [from, g] of finals) {
  const again = replay(from, g.moves);
  assert.deepEqual(again.score, g.score);
  assert.deepEqual(again.moves, g.moves);
  assert.deepEqual(again.log, g.log);
}
say(`${finals.length} games replayed from their moves, the same to the last shot`);
say(`${plays.size} named plays seen: ${[...plays].sort().join(', ')}`);
