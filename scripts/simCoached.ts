/**
 * How much the coach decides in the match you coach: win rates over even teams, for a coach who changes nothing, one who only rests his men,
 * one who weighs a few ideas at every stop, and one who picks the worst of them. Usage: npx tsx scripts/simCoached.ts [nights] [from]
 */
import { answer, linesOf, PLAIN, restedFive, STOPS, tableOf, type Call } from '../src/engine/courtside';
import { dealNight } from '../src/engine/courtsideDeal';

const nights = Number(process.argv[2] ?? 30), from = Number(process.argv[3] ?? 0);
for (const who of ['nothing', 'subs only', 'good calls', 'bad calls'] as const) {
  let won = 0, margin = 0, points = 0;
  const tops: number[] = [];
  for (let i = from; i < from + nights; i++) {
    const n = dealNight(`sim-${i}`, 1);
    let calls: Call[] = [], t = tableOf(n, calls);
    while (t.at < STOPS) {
      const five = n.clubs[0].five, call: Call = !t.at || who === 'nothing' ? { five, tactics: PLAIN } : who === 'subs only' ? { five: restedFive(n.clubs[0], t, 0, calls[calls.length - 1].five), tactics: PLAIN } : answer(n, t, 0, who === 'good calls' ? 8 : 4, who === 'bad calls');
      calls = [...calls, call];
      t = tableOf(n, calls);
    }
    if (t.score[0] > t.score[1]) won++;
    margin += t.score[0] - t.score[1];
    points += t.score[0] + t.score[1];
    for (const l of linesOf(t.live)) tops.push(Math.max(...Object.values(l).map((x) => x.pts)));
  }
  tops.sort((a, b) => a - b);
  console.log(`${who.padEnd(11)} won ${Math.round((100 * won) / nights)}%, by ${(margin / nights).toFixed(1)}; ${Math.round(points / nights / 2)} points a team, top scorer ${tops[tops.length >> 1]} (most ${tops[tops.length - 1]})`);
}
