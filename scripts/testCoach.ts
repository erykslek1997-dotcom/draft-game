/** The rules of the two coaches: npx tsx scripts/testCoach.ts (a few seconds; made-up men, no player tables). */
import assert from 'node:assert/strict';
import { after, bestSet, edge, expected, guardNumber, HALF, matchups, minutesOf, MINUTES, moves, newGame, OPEN, openNumber, pairOf, play, replayGame, scoreOf, teamsAt, teamsNow, type CoachMan, type CoachMind, type Skill, type Step } from '../src/engine/coachDuel';
import { mulberry32 } from '../src/engine/rng';

const TWENTY = Array.from({ length: 20 }, (_, i) => i + 1);
const luck = mulberry32(9), between = (a: number, b: number) => a + Math.floor(luck() * (b - a + 1));
const team = (): CoachMan[] => [74, 77, 79, 81, 84].map((h, i) => ({ id: `${i}`, name: `m${i}`, full: `m${i}`, season: '1990-91', off: between(50, 99), def: between(40, 99), height: h + between(-2, 2), can: (['shooter', 'passer', 'rim'] as Skill[]).filter(() => luck() < 0.3) }));
const MINDS: CoachMind[] = ['late', 'trap', 'answer', 'ahead'], five = (l: number[]) => assert.deepEqual([...l].sort(), [0, 1, 2, 3, 4], 'everybody guards somebody');
const did: Record<CoachMind, Record<string, number>> = { late: {}, trap: {}, answer: {}, ahead: {} };
const thrown: number[] = [], by: number[][] = [], mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
let games = 0, overtime = 0, points = 0, twice = 0, helped = 0;
for (let i = 0; i < 400; i++) {
  const setup = { seed: `t${i}`, you: team(), him: team(), mind: MINDS[i % 4] }, picks: Step[] = [];
  let g = newGame(setup);
  assert.ok(moves(g.board).every((m) => m.kind === 'go'), 'the tip is about who gets the ball');
  assert.ok(g.free && g.board.his.go === null, 'he waits for your matchups');
  while (!g.over) {
    assert.equal(g.free, g.played.length === 0 || g.played.length === HALF, 'the matchups are free before the tip and at half time');
    let on: number[] | undefined;
    if (g.free) {
      if (g.played.length) {
        five(g.board.yours.on);
        assert.ok(g.legs.flat().every((n) => n === 0) && !g.board.yours.double, 'fresh legs at half time');
      }
      if (luck() < 0.7) on = [0, 1, 2, 3, 4].sort(() => luck() - 0.5);
      g = matchups(g, on ?? g.board.his.on);
      assert.ok(!g.free && g.board.his.go !== null && !g.board.his.double, 'now he picks his man');
    }
    assert.equal(matchups(g, [4, 3, 2, 1, 0]), g, 'and then they cost a move');
    const l = moves(g.board), m = l[Math.floor(luck() * l.length)], was = g, again = luck() < 0.3;
    g = play(g, m, again);
    picks.push({ on, move: m, again });
    const s = g.played[g.played.length - 1], old = scoreOf(was), t = teamsAt(setup, s.legs);
    assert.deepEqual(s.legs, was.legs);
    assert.equal(s.first !== undefined, again && was.again, 'one second roll a game');
    if (s.first) {
      twice++;
      assert.ok(!g.again);
      assert.equal(play(was, m).played[g.played.length - 1].rolls[0].kept, s.first);
      assert.deepEqual(play(was, m).played[g.played.length - 1].him, s.him, 'your timeout does not touch his night');
    }
    if (m.kind === 'double') {
      helped++;
      assert.deepEqual(s.board.his.double, { man: was.board.his.go, from: m.from }, 'help goes to the man with the ball');
    }
    if (m.kind === 'home') assert.equal(s.board.his.double, null);
    const y = s.board.yours.go!, tired = g.legs[0][y];
    if (g.played.length !== HALF && !g.over) assert.ok(tired > was.legs[0][y], 'the man with the ball gets tired');
    five(s.board.yours.on);
    five(s.board.his.on);
    if (m.kind === 'go') assert.equal(s.board.yours.go, m.man);
    if (m.kind === 'guard') assert.ok(s.board.his.on[m.man] === m.by && s.board.his.on[was.board.his.on.indexOf(m.by)] === was.board.his.on[m.man], 'the two change places');
    assert.deepEqual(s.score, [old[0] + s.you.reduce((a, b) => a + b, 0), old[1] + s.him.reduce((a, b) => a + b, 0)], 'the points add up');
    assert.equal(s.minutes, minutesOf(g.played.length - 1));
    s.rolls.forEach((r, k) => {
      const state = k ? pairOf(s.board.his, t.him, t.you, s.board.his.go!).state : pairOf(s.board.yours, t.you, t.him, y).state;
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
        const n = teamsNow(g);
        assert.equal(pairOf(g.board.yours, n.you, n.him, open).def, openNumber(n.you[open], n.him[d.from]), 'whoever helps leaves a man open');
        assert.ok(pairOf(g.board.yours, n.you, n.him, d.man).def >= guardNumber(n.you[d.man], n.him[g.board.yours.on[d.man]]).def, 'two guard better than one');
      }
    }
  }
  const [a, b] = scoreOf(g);
  assert.ok(a !== b && a > 40 && b > 40 && g.played.length >= MINUTES.length);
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
const y = team().map((m) => ({ ...m, can: [] as Skill[] })), h = team().map((m) => ({ ...m, can: [] as Skill[] })), end = { on: [0, 1, 2, 3, 4], go: 0, double: null };
assert.ok(expected(end, y, h.map((m, i) => (i ? m : { ...m, def: 30 })), 12)[0] > expected(end, y, h.map((m, i) => (i ? m : { ...m, def: 90 })), 12)[0]);
assert.ok(expected(end, y, h, 12)[0] > expected({ ...end, go: 1 }, y, h, 12)[0]);
// what a helper leaves: worst behind a shooter, best when the helper is a big man; and a passer finds him
const plain = y[0], shooter: CoachMan = { ...plain, can: ['shooter'] }, big: CoachMan = { ...h[0], can: ['rim'] };
assert.ok(openNumber(shooter, h[0]) < OPEN && openNumber(plain, h[0]) === OPEN && openNumber(plain, big) > OPEN);
const two = { on: [0, 1, 2, 3, 4], go: 0, double: { man: 0, from: 1 } }, passer = y.map((m, i): CoachMan => (i ? m : { ...m, can: ['passer'] }));
assert.ok(expected(two, passer, h, 12)[1] > expected(two, y, h, 12)[1] && expected(two, passer, h, 12)[0] < expected(two, y, h, 12)[0], 'he passes out of it');
assert.ok(expected(two, y, h, 12)[1] > expected({ ...two, double: null }, y, h, 12)[1], 'the open man gets the ball');
// the best matchups are the best ones, and tired men are worth less
const set = bestSet(y, h, 12), most = (on: number[]) => Math.max(...[0, 1, 2, 3, 4].map((go) => edge({ you: y, him: h }, { yours: { on, go, double: null }, his: { on: [0, 1, 2, 3, 4], go: 0, double: null } }, 12)));
for (let i = 0; i < 40; i++) assert.ok(most(set) <= most([0, 1, 2, 3, 4].sort(() => luck() - 0.5)) + 1e-9);
assert.ok(twice > 50 && helped > 50);
console.log(`✓ ${twice} second rolls, ${helped} times help, matchups set before the tip and at half time`);
console.log(`✓ ${games} games, 48 minutes each, ${overtime} into overtime, ${(points / games).toFixed(0)} points a team, replayed the same`);
assert.ok(Math.abs(mean(thrown) - 10.5) < 0.4, `a fair die: ${mean(thrown)}`);
assert.ok(TWENTY.every((n) => thrown.includes(n)), 'every side comes up');
assert.ok(mean(by[20]) > mean(by[14]) && mean(by[14]) > mean(by[7]) && mean(by[7]) > mean(by[1]), 'a better roll is more points');
console.log(`✓ ${thrown.length} dice, ${mean(thrown).toFixed(1)} on average; a quarter at 1, 10 and 20: ${[1, 10, 20].map((n) => Math.round(12 * mean(by[n]))).join(', ')} points`);
console.log('✓ what they do:', MINDS.map((m) => `${m} ${Object.entries(did[m]).map(([k, n]) => `${k} ${n}`).join(', ')}`).join(' | '));
