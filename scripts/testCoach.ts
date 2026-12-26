/** The rules of the two coaches: npx tsx scripts/testCoach.ts (a few seconds; made-up men, no player tables). */
import assert from 'node:assert/strict';
import { after, expected, guardNumber, minutesOf, MINUTES, moves, newGame, OPEN, pairOf, play, replayGame, scoreOf, type CoachMan, type CoachMind, type Move } from '../src/engine/coachDuel';
import { mulberry32 } from '../src/engine/rng';

const TWENTY = Array.from({ length: 20 }, (_, i) => i + 1);
const luck = mulberry32(9), between = (a: number, b: number) => a + Math.floor(luck() * (b - a + 1));
const team = (): CoachMan[] => [74, 77, 79, 81, 84].map((h, i) => ({ id: `${i}`, name: `m${i}`, full: `m${i}`, season: '1990-91', off: between(50, 99), def: between(40, 99), height: h + between(-2, 2) }));
const MINDS: CoachMind[] = ['late', 'trap', 'answer', 'ahead'], five = (l: number[]) => assert.deepEqual([...l].sort(), [0, 1, 2, 3, 4], 'everybody guards somebody');
const did: Record<CoachMind, Record<string, number>> = { late: {}, trap: {}, answer: {}, ahead: {} };
const thrown: number[] = [], by: number[][] = [], mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
let games = 0, overtime = 0, points = 0;
for (let i = 0; i < 400; i++) {
  const setup = { seed: `t${i}`, you: team(), him: team(), mind: MINDS[i % 4] }, picks: Move[] = [];
  let g = newGame(setup);
  assert.ok(moves(g.board).every((m) => m.kind === 'go'), 'the tip is about who gets the ball');
  while (!g.over) {
    const l = moves(g.board), m = l[Math.floor(luck() * l.length)], was = g;
    g = play(g, m);
    picks.push(m);
    const s = g.played[g.played.length - 1], old = scoreOf(was);
    five(s.board.yours.on);
    five(s.board.his.on);
    if (m.kind === 'go') assert.equal(s.board.yours.go, m.man);
    if (m.kind === 'guard') assert.ok(s.board.his.on[m.man] === m.by && s.board.his.on[was.board.his.on.indexOf(m.by)] === was.board.his.on[m.man], 'the two change places');
    assert.deepEqual(s.score, [old[0] + s.you.reduce((a, b) => a + b, 0), old[1] + s.him.reduce((a, b) => a + b, 0)], 'the points add up');
    assert.equal(s.minutes, minutesOf(g.played.length - 1));
    s.rolls.forEach((r, k) => {
      const state = k ? null : pairOf(s.board.yours, setup.you, setup.him, s.board.yours.go!).state;
      assert.ok(r.dice.length === (state ? 2 : 1) && r.dice.every((n) => n >= 1 && n <= 20 && n % 1 === 0), 'one die, two at an open man or into two');
      assert.equal(r.kept, state === 'open' ? Math.max(...r.dice) : state === 'double' ? Math.min(...r.dice) : r.dice[0]);
      thrown.push(r.dice[0]);
      (by[r.kept] ??= []).push((k ? s.him : s.you).reduce((a, b) => a + b, 0) / s.minutes);
    });
    const his = g.his[g.his.length - 1], before = g.his[g.his.length - 2];
    if (g.over) assert.equal(g.his.length, g.played.length - 1, 'no move after the horn');
    else {
      did[setup.mind][his.kind] = (did[setup.mind][his.kind] ?? 0) + 1;
      if (setup.mind !== 'late' && before?.kind === 'go') assert.notEqual(his.kind, 'go', 'one end of the floor at a time');
      const d = g.board.yours.double;
      if (d) {
        const open = g.board.yours.on.indexOf(d.from);
        assert.equal(pairOf(g.board.yours, setup.you, setup.him, open).def, OPEN, 'whoever helps leaves a man open');
        assert.ok(pairOf(g.board.yours, setup.you, setup.him, d.man).def >= guardNumber(setup.you[d.man], setup.him[g.board.yours.on[d.man]]).def, 'two guard better than one');
      }
    }
  }
  const [a, b] = scoreOf(g);
  assert.ok(a !== b && g.played.length >= MINUTES.length);
  if (g.played.length > MINUTES.length) overtime++;
  points += (a + b) / 2;
  assert.deepEqual(replayGame(setup, picks), g, 'the same moves, the same game');
  assert.equal(play(g, { kind: 'go', man: 0 }), g, 'nothing after the horn');
  games++;
}
assert.equal(MINUTES.reduce((a, b) => a + b, 0), 48);
// the scouts tell the truth
assert.ok(!did.late.go && !did.late.double && did.late.stay > (did.late.guard ?? 0), 'the Beach Bum mostly watches');
assert.ok(did.trap.double > 0 && !did.trap.guard, 'the Trapper only knows two on the ball');
assert.ok(!did.answer.double && did.answer.guard > 0, 'the Professor finds the right man');
// a bigger gap is more points, and so is the ball in his hands
const y = team(), h = team(), end = { on: [0, 1, 2, 3, 4], go: 0, double: null };
assert.ok(expected(end, y, h.map((m, i) => (i ? m : { ...m, def: 30 })), 12)[0] > expected(end, y, h.map((m, i) => (i ? m : { ...m, def: 90 })), 12)[0]);
assert.ok(expected(end, y, h, 12)[0] > expected({ ...end, go: 1 }, y, h, 12)[0]);
console.log(`✓ ${games} games, 48 minutes each, ${overtime} into overtime, ${(points / games).toFixed(0)} points a team, replayed the same`);
assert.ok(Math.abs(mean(thrown) - 10.5) < 0.4, `a fair die: ${mean(thrown)}`);
assert.ok(TWENTY.every((n) => thrown.includes(n)), 'every side comes up');
assert.ok(mean(by[20]) > mean(by[14]) && mean(by[14]) > mean(by[7]) && mean(by[7]) > mean(by[1]), 'a better roll is more points');
console.log(`✓ ${thrown.length} dice, ${mean(thrown).toFixed(1)} on average; a quarter at 1, 10 and 20: ${[1, 10, 20].map((n) => Math.round(12 * mean(by[n]))).join(', ')} points`);
console.log('✓ what they do:', MINDS.map((m) => `${m} ${Object.entries(did[m]).map(([k, n]) => `${k} ${n}`).join(', ')}`).join(' | '));
