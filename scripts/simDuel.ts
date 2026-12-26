/** How much a head is worth in the five-round duel: npx tsx scripts/simDuel.ts [games a pair] (a few seconds). */
import { SQUADS, RIVALS, duelMen } from '../src/engine/duelNight';
import { answer, answers, newDuel, winner, yourNumber, yoursLeft, type Duel, type DuelSetup } from '../src/engine/fiveDuel';
import { mulberry32 } from '../src/engine/rng';

const N = Number(process.argv[2] ?? 200), luck = mulberry32(3);
const num = (d: Duel) => (y: number) => yourNumber(d.setup.you[y], d.balls[d.rounds.length]);
const both = (d: Duel) => (y: number) => d.setup.you[y].off + d.setup.you[y].def;
const least = (l: number[], by: (y: number) => number) => l.reduce((a, b) => (by(b) < by(a) ? b : a));
export const PLAYERS: Record<string, (d: Duel) => number> = {
  any: (d) => yoursLeft(d)[Math.floor(luck() * yoursLeft(d).length)],
  biggest: (d) => least(yoursLeft(d), (y) => -num(d)(y)),
  // the smallest number that still wins, else the man he needs least
  saver: (d) => {
    const ok = answers(d).filter((a) => a.wins).map((a) => a.you);
    return ok.length ? least(ok, num(d)) : least(yoursLeft(d), both(d));
  },
  perfect: (d) => answers(d)[0].you,
};
export function wins(setup: Omit<DuelSetup, 'seed'>, how: (d: Duel) => number, n = N) {
  let w = 0;
  for (let g = 0; g < n; g++) {
    let d = newDuel({ ...setup, seed: `sim${g}` });
    while (d.out !== null) d = answer(d, how(d));
    if (winner(d) === 0) w++;
  }
  return (100 * w) / n;
}
if (process.argv[1]?.includes('simDuel')) {
  const names = Object.keys(PLAYERS), all = names.map(() => 0);
  console.log(' '.repeat(18) + names.map((n) => n.padStart(8)).join(''));
  for (const r of RIVALS) {
    const rows = SQUADS.map((s) => names.map((n) => wins({ you: duelMen(s.ids), him: duelMen(r.ids), mind: r.mind }, PLAYERS[n])));
    const mean = names.map((_, i) => rows.reduce((t, x) => t + x[i], 0) / rows.length);
    mean.forEach((m, i) => (all[i] += m / RIVALS.length));
    rows.forEach((x, i) => console.log(`${r.code} ${SQUADS[i].id}`.padEnd(18) + x.map((v) => v.toFixed(0).padStart(8)).join('')));
    console.log(`${r.code} ${r.mind}, all`.padEnd(18) + mean.map((v) => v.toFixed(0).padStart(8)).join('') + '\n');
  }
  console.log('everybody'.padEnd(18) + all.map((v) => v.toFixed(0).padStart(8)).join(''));
}
