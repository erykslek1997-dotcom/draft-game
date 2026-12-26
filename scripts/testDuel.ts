/** The rules of the five-round duel: npx tsx scripts/testDuel.ts (a second; made-up men, no player tables). */
import assert from 'node:assert/strict';
import { answer, answers, hisLeft, hisNumber, newDuel, replayDuel, ROUNDS, score, TO_WIN, winner, yourNumber, yoursLeft, type DuelMind, type FiveMan } from '../src/engine/fiveDuel';
import { mulberry32 } from '../src/engine/rng';

const luck = mulberry32(9), between = (a: number, b: number) => a + Math.floor(luck() * (b - a + 1));
const team = (): FiveMan[] => Array.from({ length: 5 }, (_, i) => ({ id: `${i}`, name: `m${i}`, full: `m${i}`, season: '1990-91', off: between(50, 99), def: between(50, 99) }));
const MINDS: DuelMind[] = ['any', 'best', 'pest', 'plan'];
let games = 0, first = 0, best = 0, tries = 0;
const promised: number[] = [], kept: number[] = [];
for (let i = 0; i < 1200; i++) {
  const setup = { seed: `t${i}`, you: team(), him: team(), mind: MINDS[i % 4] }, picks: number[] = [];
  let d = newDuel(setup);
  if (d.balls[0]) first++;
  assert.ok(d.balls.every((b, r) => r === 0 || b !== d.balls[r - 1]), 'the ball changes hands every round');
  // the best answer keeps what it promises when he sends his men out in any order
  const promise = setup.mind === 'any' && answers(d)[0].chance;
  while (d.out !== null) {
    const yours = yoursLeft(d), his = hisLeft(d), round = d.rounds.length, ball = d.balls[round];
    assert.equal(yours.length, ROUNDS - round);
    assert.ok(his.includes(d.out), 'he sends out somebody who has not played');
    if (setup.mind === 'best' && d.out === his.reduce((a, b) => (hisNumber(setup.him[b], ball) > hisNumber(setup.him[a], ball) ? b : a))) best++;
    if (setup.mind === 'best') tries++;
    const all = answers(d), you = promise === false ? yours[Math.floor(luck() * yours.length)] : all[0].you, was = d;
    assert.equal(all.length, yours.length);
    d = answer(d, you);
    const r = d.rounds[round];
    assert.deepEqual(r.numbers, [yourNumber(setup.you[you], ball), hisNumber(setup.him[was.out!], ball)]);
    assert.equal(r.won, r.numbers[0] >= r.numbers[1], 'the higher number wins, a tie is yours');
    assert.equal(answer(d, you), d, 'a man who has played stays down');
    picks.push(you);
  }
  const w = winner(d);
  assert.ok(w !== null && score(d)[w] === TO_WIN && d.rounds.length <= ROUNDS);
  assert.deepEqual(replayDuel(setup, picks), d, 'the same picks, the same game');
  if (promise !== false) (promised.push(promise), kept.push(w === 0 ? 1 : 0));
  games++;
}
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
assert.ok(first / games > 0.44 && first / games < 0.56, 'the first ball is a coin');
assert.ok(best / tries > 0.85, 'the Trapper does what the scout says');
assert.ok(Math.abs(mean(promised) - mean(kept)) < 0.07, `promised ${mean(promised)}, kept ${mean(kept)}`);
console.log(`✓ ${games} games: five men each, once each, first to ${TO_WIN}, a tie is yours, replayed the same`);
console.log(`✓ first ball his in ${Math.round((100 * first) / games)}%, biggest number first ${Math.round((100 * best) / tries)}%, the best answer promised ${Math.round(100 * mean(promised))}% and won ${Math.round(100 * mean(kept))}%`);
