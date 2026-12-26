/**
 * What a weak defender does to a shooter in the match with a plan: the same two fives, only the man who guards him changes.
 * `npx tsx scripts/simGuard.ts [games] [patch of FOCUS, or of the die as `night`, as JSON]`
 */
import type { Lineup } from '../src/engine/bestFive';
import type { PlayerSpan } from '../src/data/schema';
import { draftPool } from '../src/data/draftPool';
import { guardQuality } from '../src/engine/liveDefense';
import { FOCUS, NO_FOCUS, playCoached, tripsOf } from '../src/engine/liveGame';
import { NIGHT, nightOf } from '../src/engine/planGame';
import { STARTER_SLOTS } from '../src/engine/positions';
import { primeOf } from '../src/engine/prime';
import { hashSeed, mulberry32 } from '../src/engine/rng';

const [, , games = '150', patch] = process.argv, n = Number(games);
for (const [k, v] of Object.entries(patch ? (JSON.parse(patch) as Record<string, object>) : {})) Object.assign(k === 'night' ? NIGHT : (FOCUS as unknown as Record<string, object>)[k], v);
const best = (name: string) => {
  const l = draftPool.filter((p) => p.playerName === name);
  if (!l.length) throw new Error(name);
  return l.reduce((x, p) => (primeOf(p) > primeOf(x) ? p : x));
};
const OWN = ['Chris Paul', 'Klay Thompson', 'Scottie Pippen', 'Tim Duncan', 'David Robinson'], FOES = ['Jason Kidd', 'Manu Ginóbili', 'Paul George', 'Kevin Garnett', 'Alonzo Mourning'];
/** Who, where, what counts as a big night for him in threes and in points, and who guards him, from the weakest to the best. */
const CASES: [string, number, number, number, string[]][] = [
  ['Danny Green', 1, 5, 20, ['Trae Young', 'Jamal Crawford', 'Manu Ginóbili', 'Michael Jordan']],
  ['Shane Battier', 2, 5, 20, ['Carmelo Anthony', 'Paul George', 'Scottie Pippen']],
  ['Rajon Rondo', 0, 5, 20, ['Trae Young', 'Gary Payton']],
  ['Stephen Curry', 0, 8, 40, ['Trae Young', 'Chris Paul', 'Gary Payton']],
];
const five = (l: string[]) => Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, best(l[i])])) as Lineup, men = (l: Lineup): PlayerSpan[] => STARTER_SLOTS.map((s) => l[s]!);
for (const [who, at, big, many, by] of CASES) {
  console.log(who);
  for (const d of by) {
    const own = OWN.map((x, i) => (i === at ? who : x)), foes = FOES.map((x, i) => (i === at ? d : x));
    const x = five(own), y = five(foes), t = { fga: 0, tpa: 0, tpm: 0, pts: 0, all: 0, big: 0, many: 0 }, pts: number[] = [];
    for (let g = 0; g < n; g++) {
      const rng = mulberry32(hashSeed(`night-${g}`)), form = Object.fromEntries([...men(x), ...men(y)].map((p) => [p.id, nightOf(1 + Math.floor(rng() * 20))])), o = { ...NO_FOCUS, form, focus: {} };
      const r = playCoached([men(x), men(y)], [{ fives: [x, y], orders: [o, o], until: 'end' }], tripsOf([x, y]), `g${g}`), l = r.moments[r.moments.length - 1].lines[0], m = l[r.players[0].findIndex((p) => p.playerName === who)];
      t.fga += m.fga;
      t.tpa += m.tpa;
      t.tpm += m.tpm;
      t.pts += m.pts;
      t.big += Number(m.tpm >= big);
      t.many += Number(m.pts >= many);
      pts.push(m.pts);
      t.all += l.reduce((v, q) => v + q.pts, 0);
    }
    pts.sort((a, b) => a - b);
    console.log(`  ${d.padEnd(16)} ${((guardQuality(best(d), STARTER_SLOTS[at]) - 50) / 10).toFixed(1).padStart(5)}  shots ${(t.fga / n).toFixed(1)}, threes ${(t.tpa / n).toFixed(1)} (${((100 * t.tpm) / Math.max(1, t.tpa)).toFixed(0)}%), ${(t.pts / n).toFixed(1)} pts, from ${pts[Math.floor(n / 10)]} to ${pts[Math.floor(n * 0.9)]}, most ${pts[n - 1]} | ${big}+ threes ${((100 * t.big) / n).toFixed(0)}%, ${many}+ pts ${((100 * t.many) / n).toFixed(0)}% | team ${(t.all / n).toFixed(1)}`);
  }
}
