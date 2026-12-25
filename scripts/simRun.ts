/** The Run: how far three players get. `npx tsx scripts/simRun.ts <first seed> 50000` */
import { dailyBoard, dealFor, lineupShots, slotFloor, type Lineup } from '../src/engine/bestFive';
import { effectiveTalent } from '../src/engine/grades';
import { fullFiveRating, tasteOf } from '../src/engine/leagueAi';
import { headToHeadMargin, simulateLiveGame } from '../src/engine/liveGame';
import { machineHand, machinePick } from '../src/engine/machineFive';
import { STARTER_SLOTS } from '../src/engine/positions';
import { beaten, BIG_CAPS, hisPlan, plansFor, rewardHand, ROAD, rivalCap, roadsAt, roomAt, runMargin, runTeams, RUN_CAPS, RUN_STOPS, shelfAt, type RunRival } from '../src/engine/run';
import { hashSeed, mulberry32 } from '../src/engine/rng';
import type { PlayerSpan, Position } from '../src/data/schema';
const end = Date.now() + Number(process.argv[3] ?? 50000);
const five = (l: Lineup) => STARTER_SLOTS.map((s) => l[s]!);
const wins: Record<string, number[]> = { layman: [], fan: [], expert: [] };
const at: Record<string, { n: number; w: number; m: number; mine: number; his: number }[]> = {};
const twists: Record<string, { n: number; w: number }> = {}, took: Record<string, number> = {};
let ms = 0, slow = 0, n = 0;
for (let seed = Number(process.argv[2] ?? 1); Date.now() < end; seed++) {
  const key = `run-${seed}`, { pool, cap: start } = dailyBoard(key);
  for (const who of Object.keys(wins)) {
    let mine: Lineup = {}, cap = start;
    const rng = mulberry32(hashSeed(key + who));
    const first: Lineup = {}, short = rivalCap(1, start), taste = tasteOf({ name: runTeams(key)[0] });
    const tal = (l: PlayerSpan[]) => l.reduce((a, b) => (effectiveTalent(b) > effectiveTalent(a) ? b : a));
    STARTER_SLOTS.forEach((slot, i) => {
      const open = STARTER_SLOTS.slice(i + 1), left = cap - lineupShots(mine);
      const can = dealFor(pool, slot, mine, cap).filter((c) => c.fga <= left - open.reduce((v, s) => v + slotFloor(s), 0) + 1e-9);
      const even = can.filter((c) => c.fga <= (left / (open.length + 1)) * 1.35);
      mine[slot] = who === 'layman' ? tal(can) : machinePick({ pool, cap, slot, hand: who === 'fan' && even.length ? even : can, five: mine, open, league: who === 'fan' ? 4 : 10 });
      first[slot] = machinePick({ pool, cap: short, slot, hand: machineHand(pool, slot, first, short, mine[slot]!), five: first, open, league: 1, taste });
    });
    // The run itself, to its end, the way he would play it.
    let lives = 0, redraws = 0, won = 0, rival: RunRival = { stop: 1, team: '', five: first, cap: short };
    for (let game = 1; ; game++) {
      const stop = won + 1, plans = plansFor(mine, rival.five, `${key}:${game}`), top = plans.reduce((a, b) => (b.points > a.points ? b : a));
      const knows = who === 'expert' || (who === 'fan' && rng() < 0.6), plan = knows && rival.twist !== 'hidden' ? top : plans[Math.floor(rng() * 3)];
      const margin = runMargin(mine, rival, plan, hisPlan(mine, rival, `${key}:${game}`)), g = simulateLiveGame(mine, rival.five, margin, `${key}${who}${game}`), ok = beaten(rival, g.final[0], g.final[1]);
      const r = ((at[who] ??= [])[stop] ??= { n: 0, w: 0, m: 0, mine: 0, his: 0 });
      r.n++; r.w += ok ? 1 : 0; r.m += margin; r.mine += fullFiveRating(five(mine)); r.his += fullFiveRating(five(rival.five));
      const t = (twists[rival.twist ?? 'straight'] ??= { n: 0, w: 0 }); if (game > 1 && stop < 10) { t.n++; t.w += ok ? 1 : 0; }
      if (ok) won++; else if (lives) lives--; else break;
      if (won === RUN_STOPS) break;
      const t0 = performance.now(), names = (l: Lineup) => five(l).map((p) => p.playerName), roads = roadsAt(key, game, won + 1, start, [...names(mine), ...names(rival.five)]);
      const d = performance.now() - t0; ms += d; n++; slow = Math.max(slow, d);
      if (ok) {
        const worth = (l: Lineup) => (who === 'layman' ? five(l).reduce((v, p) => v + effectiveTalent(p), 0) / 5 : fullFiveRating(five(l)) * (who === 'fan' ? 1 : 0.6) + (who === 'fan' ? 0 : 0.7 * headToHeadMargin(l, roads[0].five)));
        const gone = [...names(rival.five), ...roads.flatMap((x) => names(x.five))], now = worth(mine);
        const best = (cards: [Position, PlayerSpan][], from = mine) => cards.filter(([s, p]) => p.fga <= roomAt(from, s, cap) + 1e-9 && !five(from).some((q) => q.playerName === p.playerName && q !== from[s])).map(([s, p]) => ({ ...from, [s]: p })).reduce((a, b) => (worth(b) > worth(a) ? b : a), from);
        const his = STARTER_SLOTS.map((s): [Position, PlayerSpan] => [s, rival.five[s]!]), weak = STARTER_SLOTS.reduce((a, b) => (effectiveTalent(mine[b]!) < effectiveTalent(mine[a]!) ? b : a));
        // What he can see before he chooses: the beaten five, the plain perks; a face-down hand is worth a guess.
        const guess: Record<string, number> = { draw: 1.5, decade: 1.3, club: 1.3, bargain: 1.2, year: 0.8, stars: 2.2, open: 2.6, caps: who === 'layman' ? 0.6 : cap - lineupShots(mine) < 2 ? 2 : 0.7, caps7: 3, redraw: 0.7, life: 5 };
        const shelf = shelfAt(key, game, Boolean(rival.twist), lives).map((x) => ({ x, v: x.kind === 'raid' || x.kind === 'raid2' ? worth(best(his)) - now + (x.kind === 'raid2' ? 1 : 0) : guess[x.kind] }));
        const { x } = shelf.reduce((a, b) => (b.v > a.v ? b : a)); took[x.kind] = (took[x.kind] ?? 0) + 1;
        if (x.kind === 'raid') mine = best(his);
        else if (x.kind === 'raid2') mine = best(his, best(his));
        else if (x.kind === 'caps') cap += RUN_CAPS; else if (x.kind === 'caps7') cap += BIG_CAPS;
        else if (x.kind === 'redraw') redraws++; else if (x.kind === 'life') lives++;
        else {
          let got = best(rewardHand(x, `${key}:${game}`, 0, mine, cap, gone, weak));
          if (redraws && worth(got) - now < 0.5) { redraws--; got = best(rewardHand(x, `${key}:${game}`, 1, mine, cap, gone, weak)); }
          mine = got;
        }
      }
      // The road: a layman plays it straight, a fan gambles now and then, an expert when he is well ahead.
      const cost: Record<string, number> = { road: ROAD, cover: 3.5, hidden: 1.5, loaded: 0, legends: 0 }, hard = roads[1];
      const dare = hard && (who === 'fan' ? rng() < 0.4 : who === 'expert' && (hard.twist === 'hidden' ? 3 : headToHeadMargin(mine, hard.five)) - cost[hard.twist!] > 2);
      rival = dare ? hard : roads[0];
    }
    wins[who].push(won);
  }
}
for (const [who, l] of Object.entries(wins)) {
  const share = (k: number) => Math.round((100 * l.filter((x) => x >= k).length) / l.length) + '%';
  console.log(`${who}: ${l.length} runs, wins on average ${(l.reduce((a, b) => a + b, 0) / l.length).toFixed(1)}, at least 1/3/5/7: ${[1, 3, 5, 7].map(share).join(' ')}, all ten ${share(10)}`);
  console.log('  ' + at[who].map((r, i) => `${i}: ${Math.round((100 * r.w) / r.n)}% of ${r.n}, ${(r.m / r.n).toFixed(0)} (${(r.mine / r.n).toFixed(0)}-${(r.his / r.n).toFixed(0)})`).filter(Boolean).join(' · '));
}
console.log('roads', Object.entries(twists).map(([k, t]) => `${k} ${Math.round((100 * t.w) / t.n)}% of ${t.n}`).join(' · '));
console.log('took', Object.entries(took).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · '));
console.log(`two roads ${(ms / n).toFixed(0)} ms, slowest ${slow.toFixed(0)}`);
