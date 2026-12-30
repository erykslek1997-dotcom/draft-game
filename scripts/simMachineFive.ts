/** Draw Five: how each league's Machine does against three players. `npx tsx scripts/simMachineFive.ts 0,1,5,10 50000` (0 = the Machine before the leagues) */
import { DEAL_SIZE, dailyBoard, dealFor, lineupShots, scoreLineup, slotFloor, type Lineup } from '../src/engine/bestFive';
import { effectiveTalent } from '../src/engine/grades';
import { headToHeadMargin, simulateLiveGame } from '../src/engine/liveGame';
import { machineHand, machinePick } from '../src/engine/machineFive';
import { STARTER_SLOTS } from '../src/engine/positions';
import type { PlayerSpan, Position } from '../src/data/schema';
const leagues = process.argv[2].split(',').map(Number), end = Date.now() + Number(process.argv[3] ?? 50000);
const tally = new Map<string, { n: number; won: number; m: number; mine: number; its: number; up: number }>();
let ms = 0, slow = 0, picks = 0, over = 0;
function old(pool: ReturnType<typeof dailyBoard>['pool'], cap: number, slot: Position, hand: PlayerSpan[], ai: Lineup) {
  const used = lineupShots(ai), open = STARTER_SLOTS.filter((s) => s !== slot && !ai[s]);
  const reserve = open.reduce((v, s) => v + pool.bySlot[s].map((c) => c.fga).sort((a, b) => a - b)[4], 0);
  const fits = hand.filter((c) => used + c.fga + reserve <= cap);
  return fits.length ? fits.reduce((a, b) => (scoreLineup({ ...ai, [slot]: b }).composite > scoreLineup({ ...ai, [slot]: a }).composite ? b : a)) : [...hand].sort((a, b) => a.fga - b.fga)[0];
}
let seed = 0;
while (Date.now() < end) {
  seed++;
  const { pool, cap } = dailyBoard(`sim-${seed}`);
  for (const who of ['layman', 'fan', 'expert']) {
    const mine: Lineup = {}, hands: Record<string, PlayerSpan[]> = {};
    STARTER_SLOTS.forEach((slot, i) => {
      const hand = dealFor(pool, slot, mine, cap), open = STARTER_SLOTS.slice(i + 1);
      const room = cap - lineupShots(mine) - open.reduce((v, s) => v + slotFloor(s), 0);
      const can = hand.filter((c) => c.fga <= room + 1e-9);
      hands[slot] = pool.bySlot[slot].filter((c) => !hand.includes(c));
      const talent = (l: PlayerSpan[]) => l.reduce((a, b) => (effectiveTalent(b) > effectiveTalent(a) ? b : a));
      // The layman takes the biggest name he can pay for; the fan spends evenly on whoever helps his five; the expert plans like the top Machine.
      const even = can.filter((c) => c.fga <= (cap - lineupShots(mine)) / (open.length + 1) * 1.35);
      mine[slot] = who === 'layman' ? talent(can) : who === 'expert' ? machinePick({ pool, cap, slot, hand: can, five: mine, open, league: 10 })
        : (even.length ? even : can).reduce((a, b) => (scoreLineup({ ...mine, [slot]: b }).composite > scoreLineup({ ...mine, [slot]: a }).composite ? b : a));
    });
    for (const league of leagues) {
      const ai: Lineup = {};
      STARTER_SLOTS.forEach((slot, i) => {
        const t = performance.now();
        ai[slot] = league ? machinePick({ pool, cap, slot, hand: machineHand(pool, slot, ai, cap, mine[slot]!), five: ai, open: STARTER_SLOTS.slice(i + 1), league }) : old(pool, cap, slot, hands[slot], ai);
        const d = performance.now() - t;
        if (seed > 1) { ms += d; slow = Math.max(slow, d); picks++; }
      });
      if (lineupShots(ai) > cap + 0.01) over++;
      const key = `${who} L${league}`, r = tally.get(key) ?? { n: 0, won: 0, m: 0, mine: 0, its: 0, up: 0 };
      const margin = headToHeadMargin(mine, ai), game = simulateLiveGame(mine, ai, margin, `${seed}${who}`);
      const a = scoreLineup(mine).composite, b = scoreLineup(ai).composite;
      tally.set(key, { n: r.n + 1, won: r.won + (game.final[0] > game.final[1] ? 1 : 0), m: r.m + margin, mine: r.mine + a, its: r.its + b, up: r.up + (a > b ? 1 : 0) });
    }
  }
}
for (const [k, r] of [...tally].sort()) console.log(`${k.padEnd(11)} n ${r.n}: wins ${Math.round((100 * r.won) / r.n)}%, better five ${Math.round((100 * r.up) / r.n)}%, ${(r.mine / r.n).toFixed(1)} to ${(r.its / r.n).toFixed(1)}, margin ${(r.m / r.n).toFixed(1)}`);
console.log(`a pick ${(ms / picks).toFixed(1)} ms, slowest ${slow.toFixed(0)} ms, over the cap ${over}`);
