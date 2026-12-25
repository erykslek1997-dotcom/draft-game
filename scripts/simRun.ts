/** The Run: how far three players get. `npx tsx scripts/simRun.ts <first seed> 50000` */
import { dailyBoard, dealFor, lineupShots, slotFloor, type Lineup } from '../src/engine/bestFive';
import { effectiveTalent } from '../src/engine/grades';
import { fullFiveRating, tasteOf } from '../src/engine/leagueAi';
import { headToHeadMargin, simulateLiveGame } from '../src/engine/liveGame';
import { machineHand, machinePick } from '../src/engine/machineFive';
import { STARTER_SLOTS } from '../src/engine/positions';
import { offerAt, rivalAt, rivalCap, roomAt, runTeams, runHand, RUN_CAPS, RUN_STOPS } from '../src/engine/run';
import type { PlayerSpan, Position } from '../src/data/schema';
const end = Date.now() + Number(process.argv[3] ?? 50000);
const five = (l: Lineup) => STARTER_SLOTS.map((s) => l[s]!);
const wins: Record<string, number[]> = { layman: [], fan: [], expert: [] };
const at: Record<string, { n: number; w: number; m: number; mine: number; his: number }[]> = {};
let ms = 0, slow = 0, n = 0;
for (let seed = Number(process.argv[2] ?? 1); Date.now() < end; seed++) {
  const key = `run-${seed}`, { pool, cap: start } = dailyBoard(key);
  for (const who of Object.keys(wins)) {
    let mine: Lineup = {}, cap = start;
    const first: Lineup = {}, short = rivalCap(1, start), taste = tasteOf({ name: runTeams(key)[0] });
    const tal = (l: PlayerSpan[]) => l.reduce((a, b) => (effectiveTalent(b) > effectiveTalent(a) ? b : a));
    STARTER_SLOTS.forEach((slot, i) => {
      const open = STARTER_SLOTS.slice(i + 1), left = cap - lineupShots(mine);
      const can = dealFor(pool, slot, mine, cap).filter((c) => c.fga <= left - open.reduce((v, s) => v + slotFloor(s), 0) + 1e-9);
      const even = can.filter((c) => c.fga <= (left / (open.length + 1)) * 1.35);
      mine[slot] = who === 'layman' ? tal(can) : machinePick({ pool, cap, slot, hand: who === 'fan' && even.length ? even : can, five: mine, open, league: who === 'fan' ? 4 : 10 });
      first[slot] = machinePick({ pool, cap: short, slot, hand: machineHand(pool, slot, first, short, mine[slot]!), five: first, open, league: 1, taste });
    });
    let stop = 1;
    for (; ; stop++) {
      const t = performance.now(), rival = stop === 1 ? { five: first } : rivalAt(key, stop, start, five(mine).map((p) => p.playerName)), d = performance.now() - t;
      if (n++) { ms += d; slow = Math.max(slow, d); }
      const margin = headToHeadMargin(mine, rival.five), g = simulateLiveGame(mine, rival.five, margin, `${key}${who}${stop}`), won = g.final[0] > g.final[1];
      const r = ((at[who] ??= [])[stop] ??= { n: 0, w: 0, m: 0, mine: 0, his: 0 });
      r.n++; r.w += won ? 1 : 0; r.m += margin; r.mine += fullFiveRating(five(mine)); r.his += fullFiveRating(five(rival.five));
      if (stop === RUN_STOPS) { wins[who].push(1); break; }
      // The reward: the best man of the beaten five if he helps, else the draw, else the caps.
      const offer = offerAt(key, stop), next = rivalAt(key, stop + 1, start, [...five(mine), ...five(rival.five)].map((p) => p.playerName));
      const worth = (l: Lineup) => (who === 'layman' ? five(l).reduce((v, p) => v + effectiveTalent(p), 0) / 5 : who === 'fan' ? fullFiveRating(five(l)) : fullFiveRating(five(l)) * 0.5 + headToHeadMargin(l, next.five));
      const swaps = (cards: [Position, PlayerSpan][]) => cards.filter(([s, p]) => p.fga <= roomAt(mine, s, cap) + 1e-9 && !five(mine).some((q) => q.playerName === p.playerName)).map(([s, p]) => ({ ...mine, [s]: p }));
      const best = (l: Lineup[]) => l.reduce((a, b) => (worth(b) > worth(a) ? b : a), mine);
      const raid = best(swaps(STARTER_SLOTS.map((s) => [s, rival.five[s]!]))), gain = worth(raid) - worth(mine);
      if (gain > 1.2) mine = raid;
      else if (offer.perk === 'caps' && cap - lineupShots(mine) < 1.5 && who !== 'layman' && stop < 8) cap += RUN_CAPS;
      else { const drawn = best(swaps(runHand(`${key}:draw:${stop}`, offer.draw, mine, cap, five(next.five).map((p) => p.playerName)).map((p) => [offer.draw, p]))); mine = worth(drawn) - worth(mine) > gain ? drawn : raid; }
    }
  }
}
// Every board is played to the tenth stop, so each stop is measured on all of them; the runs follow from the odds.
for (const [who, l] of Object.entries(wins)) {
  const p = at[who].slice(1).map((r) => r.w / r.n), reach = p.map((_, i) => p.slice(0, i + 1).reduce((a, b) => a * b, 1));
  console.log(`${who}: ${l.length} boards, wins on average ${reach.reduce((a, b) => a + b, 0).toFixed(1)}, at least 1/3/5: ${[0, 2, 4].map((i) => Math.round(100 * reach[i]) + '%').join(' ')}, all ten ${(100 * reach[9]).toFixed(1)}%`);
  console.log('  ' + at[who].map((r, i) => `${i}: ${Math.round((100 * r.w) / r.n)}% ${(r.m / r.n).toFixed(0)} (${(r.mine / r.n).toFixed(0)}-${(r.his / r.n).toFixed(0)})`).filter(Boolean).join(' · '));
}
console.log(`a rival ${(ms / n).toFixed(0)} ms, slowest ${slow.toFixed(0)}`);
