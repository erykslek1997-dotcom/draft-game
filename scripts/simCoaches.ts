/**
 * How much the coach decides in a game between two coaches: win rates over even teams, for one who calls nothing special, one who picks
 * blindly, one who picks what looks right from the bench, and one who picks what looks worst. Usage: npx tsx scripts/simCoaches.ts [nights] [from] [who,who]
 */
import { finishers, hisAttack, lastHabits, lastMan, lastThree, linesOf, fiveNow, tableOf, usualDefense, worth, yourAttacks, yourDefenses, type Attack, type Defense, type Move, type Night, type Table } from '../src/engine/coaches';
import { dealNight, HABIT } from '../src/engine/coachDeal';
import { mulberry32 } from '../src/engine/rng';

export type Who = 'plain' | 'blind' | 'good' | 'bad';
/** One whole game with this man on your bench. */
export function playNight(n: Night, who: Who, seen?: (t: Table) => void): { moves: Move[]; t: Table } {
  const rng = mulberry32(n.seed.length * 7 + n.seed.charCodeAt(n.seed.length - 1) * 131), pick = <T,>(l: T[]) => l[Math.floor(rng() * l.length)];
  let moves: Move[] = [], t = tableOf(n, moves);
  const go = (m: Move) => {
    moves = [...moves, m];
    t = tableOf(n, moves);
  };
  for (let guard = 0; t.phase !== 'over' && guard < 80; guard++) {
    seen?.(t);
    if (t.phase === 'last') {
      const l = lastThree(n, t), h = lastHabits(n.clubs[1].code), f = finishers(n, t), usual = lastMan(t, t.ball, f[t.ball], f[1 - t.ball], t.ball ? h.pick : h.guess);
      if (who === 'good' && t.outs[0] && !t.read) go({ kind: 'read' });
      go({ kind: 'last', id: who === 'good' ? (t.ball ? usual.id : (l.find((p) => p !== usual) ?? l[0]).id) : who === 'bad' ? (t.ball ? l.find((p) => p !== usual)!.id : usual.id) : pick(l).id });
      continue;
    }
    const five = fiveNow(n, t, 0), his = hisAttack(n, t, five), defenses = yourDefenses(n, t, five), attacks = yourAttacks(n, t, five), sign = who === 'bad' ? -1 : 1;
    const best = <T,>(l: T[], v: (x: T) => number) => l.map((x) => [sign * v(x), x] as const).sort((a, b) => b[0] - a[0])[0][1];
    const defense: Defense = who === 'plain' ? { kind: 'man' } : who === 'blind' ? pick(defenses) : best(defenses, (x) => -worth(n, t, 1, [five, his.five], his.attack, x));
    // he has read the scouting report: this is what the other one usually does about it
    const faced = (x: Attack): Defense => usualDefense(n, t, five, x) ?? { kind: 'man' };
    const attack: Attack = who === 'plain' ? { kind: 'usual' } : who === 'blind' ? pick(attacks) : best(attacks, (x) => worth(n, t, 0, [five, his.five], x, faced(x)));
    const was = t.score;
    go({ kind: 'plan', five, defense, attack });
    // he runs away: stop the game
    if (who === 'good' && t.outs[0] > 1 && t.phase === 'plan') {
      const p = t.played[t.played.length - 1], l = t.live!.moments, i = l.findIndex((x, k) => k >= p.from && x.score[1] - was[1] - (x.score[0] - was[0]) >= 7);
      if (i >= 0 && l[l.length - 1].trip! - l[i].trip! >= 8) go({ kind: 'timeout', trip: l[i].trip! + 1 });
    }
  }
  return { moves, t };
}
if (typeof process !== 'undefined' && process.argv[1]?.includes('simCoaches')) {
  const nights = Number(process.argv[2] ?? 20), from = Number(process.argv[3] ?? 0);
  for (const who of (process.argv[4] ?? 'plain,blind,good,bad').split(',') as Who[]) {
    let won = 0, sum = 0, sq = 0, pts = 0, clicks = 0, last = 0, close = 0, outs = 0;
    const tops: number[] = [];
    for (let i = from; i < from + nights; i++) {
      const { moves, t } = playNight(dealNight(`sim-${i}`, Number(process.env.HABIT ?? HABIT.easy)), who), d = t.score[0] - t.score[1];
      if (d > 0) won++;
      sum += d;
      sq += d * d;
      pts += t.score[0] + t.score[1];
      clicks += moves.reduce((v, m) => v + (m.kind === 'plan' ? 2 : 1), 0);
      last += moves.filter((m) => m.kind === 'last').length;
      outs += 3 - t.outs[1];
      if (moves.some((m) => m.kind === 'last')) close++;
      for (const l of linesOf(t.live)) tops.push(Math.max(...Object.values(l).map((x) => x.pts)));
    }
    tops.sort((a, b) => a - b);
    const m = sum / nights;
    console.log(`${who.padEnd(6)} won ${Math.round((100 * won) / nights)}%, by ${m.toFixed(1)} (sd ${Math.sqrt(sq / nights - m * m).toFixed(1)}); ${Math.round(pts / nights / 2)} points, top scorer ${tops[tops.length >> 1]} (most ${tops[tops.length - 1]}); ${(clicks / nights).toFixed(0)} calls, his time-outs ${(outs / nights).toFixed(1)}, close at the end ${Math.round((100 * close) / nights)}% with ${(last / Math.max(1, close)).toFixed(1)} trips`);
  }
}
