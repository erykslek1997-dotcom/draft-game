import { fivesMatch } from '../src/components/oneGame';
import { FIRST_BOARDS } from '../src/components/firstBoards';
import { askStop, firstPlan, goAsk, stopAsk, type Answer } from '../src/components/planAsk';
import { menUnder } from '../src/components/planAhead';
import { dailyBoard, dealFor, lineupShots, slotFloor, type Lineup } from '../src/engine/bestFive';
import { rivalPick } from '../src/engine/drawFiveRival';
import { stateOf, tripsIn, type Match, type Move, type Plan } from '../src/engine/planGame';
import { STARTER_SLOTS } from '../src/engine/positions';
import { mulberry32 } from '../src/engine/rng';

/**
 * The questions in place of the report (`components/planAsk.ts`): two or three answers to each, no two of them the same plan, every one a
 * whole sentence with something it costs, and a man you stop scores less for it. `npx tsx scripts/testPlanAsk.ts [boards]`
 */
let bad = 0, n = 0;
const fail = (what: string) => (bad++, console.log(`FAIL ${what}`));
function fives(seed: string, k: number): Match {
  const { pool, cap } = dailyBoard(seed), rng = mulberry32(k * 31 + 7);
  let you: Lineup = {}, ai: Lineup = {};
  STARTER_SLOTS.forEach((slot, i) => {
    const deal = dealFor(pool, slot, you, cap), rest = STARTER_SLOTS.slice(i + 1).reduce((s, x) => s + slotFloor(x), 0), can = deal.filter((c) => lineupShots(you) + c.fga + rest <= cap + 1e-9);
    const mine = can[Math.floor(rng() * can.length)] ?? [...deal].sort((a, b) => a.fga - b.fga)[0], his = rivalPick({ pool, cap, slot, yours: new Set(deal.map((c) => c.id)), five: ai, level: k % 2 ? 'pro' : 'rookie' })!;
    you = { ...you, [slot]: mine };
    ai = { ...ai, [slot]: his.card };
  });
  return fivesMatch(`${seed}:${k}`, you, ai, 'MCH', 0.6);
}
const whole = (s: string) => /^[A-ZÀ-Ž0-9].*[.]$/.test(s) && !/undefined|NaN|null| {2}|\.\./.test(s);
function check(where: string, of: Answer[], most: number) {
  n++;
  if (of.length < 2 || of.length > most) fail(`${where}: ${of.length} answers`);
  if (new Set(of.map((a) => a.man.id)).size !== of.length) fail(`${where}: the same man twice`);
  if (new Set(of.map((a) => JSON.stringify([a.plan.defense, a.plan.defense === 'threes' || a.plan.defense === 'paint' ? '' : a.plan.stop, a.plan.attack, a.plan.star, a.plan.hunt]))).size !== of.length) fail(`${where}: two answers are one plan`);
  for (const a of of) for (const s of [a.says, a.price]) if (!whole(s)) fail(`${where}: "${s}"`);
}
const from = Number(process.argv[3] ?? 0);
for (let k = from; k < from + Number(process.argv[2] ?? 12); k++) {
  const m = fives(FIRST_BOARDS[k % FIRST_BOARDS.length], k), base = firstPlan(m), both = m.teams.map((t) => t.five) as [Lineup, Lineup], stop = stopAsk(m, base, 3), first = stopAsk(m, base, 2);
  check(`board ${k}, stop`, stop.of, 3);
  check(`board ${k}, first game`, first.of, 2);
  for (const a of stop.of) {
    const x = menUnder(tripsIn(m), both, { ...base, ...a.plan })[1].find((y) => y.p === a.man)!;
    if (x.now.pts > x.was.pts - 1) fail(`board ${k}: ${a.man.playerName} is not stopped by ${a.plan.defense}, ${x.was.pts.toFixed(1)} to ${x.now.pts.toFixed(1)}`);
  }
  const plan: Plan = { ...base, ...stop.of[0].plan };
  check(`board ${k}, go`, goAsk(m, plan, 3).of, 3);
  // a time-out in the second quarter: with somebody who hurts you, and with nobody
  const moves: Move[] = [{ kind: 'plan', plan }, { kind: 'timeout', trip: 60 }], t = stateOf(m, moves), p = stop.of[1].man;
  if (t.phase !== 'stop') { fail(`board ${k}: no time-out, ${t.phase}`); continue; }
  for (const hot of [undefined, { p, points: 14, usually: 8 }]) {
    const q = askStop(m, t, both, hot);
    n++;
    if (q.of.length < 2 || q.of.length > 3 || q.of[q.of.length - 1].key !== 'keep') fail(`board ${k}, time-out: ${q.of.map((r) => r.key).join()}`);
    for (const r of q.of) if (!whole(r.says) || !r.name || /undefined/.test(r.name)) fail(`board ${k}, time-out: "${r.name}", "${r.says}"`);
  }
}
console.log(`${n} questions, ${bad ? `${bad} wrong` : 'all fine'}`);
if (bad) process.exit(1);
