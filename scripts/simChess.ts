/**
 * Series of the match with a plan, a game after a game, with the other coach answering what he saw. `node simChess.mjs [series] [from] [who,who]`
 *   stay    reads the report before the first game, and plays that all series long
 *   answer  before every game the best plan against what he did last time
 *   rumor   the same, but against what was heard from their practice
 *   blind   any plan
 *   house   what suits your five, as when you never made a plan
 *   know    the best plan against what he really does, which nobody can know
 * Both plans stay all game, as in a game you Sim. With PLAY=1 you sit on the bench: the time-outs of the good coach in simPlan.ts, and he changes too.
 * `at the tip`: what the two plans are worth against each other before anybody changes anything, in points a hundred trips.
 */
import { attacksFor, defensesFor, hisFirst, TEMPOS } from '../src/engine/planCoach';
import { dealMatch } from '../src/engine/planDeal';
import { attackKey, beforeOf, coachOf, defenseKey, edgeOf, houseStyle, longestOf, menOf, nextAlone, rumorOf, stateOf, type Before, type Match, type Move, type Plan } from '../src/engine/planGame';
import { aimOf } from '../src/engine/planTargets';
import { playMatch } from './simPlan';
import { hashSeed, mulberry32 } from '../src/engine/rng';

const GAMES = 5, n = Number(process.argv[2] ?? 10), from = Number(process.argv[3] ?? 0), mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
for (const who of (process.argv[4] ?? 'stay,answer,rumor,blind').split(',')) {
  const by: number[][] = Array.from({ length: GAMES }, () => []), worth: number[][] = Array.from({ length: GAMES }, () => []), changed = { won: [0, 0, 0], lost: [0, 0, 0] }, plans = new Set<string>();
  let told = 0, rumors = 0;
  for (let i = from; i < from + n; i++) {
    const deal = dealMatch(`series-${i}`), [a, b] = deal.teams, f = [a.five, b.five] as [typeof a.five, typeof b.five], rng = mulberry32(hashSeed(`${who}${i}`)), before: Before[] = [], c = coachOf(deal);
    const habit: Plan = { defense: c.opens, ...aimOf(c.opens, menOf(a.five)), ...attacksFor(b.five, a.five).find((x) => x.attack === c.plays)!, tempo: c.tempo };
    let first: Plan | undefined;
    for (let g = 0; g < GAMES; g++) {
      const m: Match = { ...deal, seed: `${deal.seed}:${g}`, ...(before.length ? { before: [...before] } : {}) }, t0 = stateOf(m, []);
      const best = (his: Plan): Plan => {
        const l = defensesFor(b.five).flatMap((d) => attacksFor(a.five, b.five, his).map((x): Plan => ({ ...x, ...d }))).map((p) => ({ p, v: edgeOf(t0, f, [p, his], m) })).reduce((x, y) => (y.v > x.v ? y : x)).p;
        return TEMPOS.map((tempo) => ({ p: { ...l, tempo }, v: edgeOf(t0, f, [{ ...l, tempo }, his], m) - (tempo === 'push' ? 1.2 : 0) })).reduce((x, y) => (y.v > x.v ? y : x)).p;
      };
      const all = () => { const d = defensesFor(b.five), x = attacksFor(a.five, b.five); return { ...x[Math.floor(rng() * x.length)], ...d[Math.floor(rng() * d.length)] }; };
      const last = before.length ? longestOf(before[g - 1].plans[1]) : habit, r = rumorOf(m, t0);
      const plan = who === 'house' ? houseStyle(m) : who === 'know' ? best(hisFirst(m, t0)) : who === 'blind' ? all() : who === 'stay' ? (first ??= best(habit)) : who === 'rumor' && r ? best(r.end === 'defense' ? { ...last, defense: r.plan.defense, stop: r.plan.stop, also: r.plan.also } : { ...last, attack: r.plan.attack, star: r.plan.star, roll: r.plan.roll, hunt: r.plan.hunt }) : best(last);
      const moves: Move[] = [{ kind: 'plan', plan, ...(process.env.PLAY ? {} : { alone: true as const }) }];
      let t = stateOf(m, moves);
      if (process.env.PLAY) t = playMatch(m, 'good', undefined, plan).t;
      while (t.phase !== 'over') (moves.push(nextAlone(m, t)), (t = stateOf(m, moves)));
      by[g].push(t.score[0] - t.score[1]);
      const his = t.parts[0].plans[1];
      worth[g].push(edgeOf(t0, f, [plan, his], m));
      plans.add(his.defense);
      if (r) (rumors++, (told += (r.end === 'defense' ? defenseKey(r.plan) === defenseKey(his) : attackKey(r.plan) === attackKey(his)) ? 1 : 0));
      if (g) { const k = changed[before[g - 1].margin > 0 ? 'lost' : 'won']; k[0]++; k[1] += defenseKey(his) !== defenseKey(last) ? 1 : 0; k[2] += attackKey(his) !== attackKey(last) ? 1 : 0; }
      before.push(beforeOf(t));
    }
  }
  const pct = (l: number[]) => `${l[0]}: defense ${Math.round((100 * l[1]) / Math.max(1, l[0]))}%, attack ${Math.round((100 * l[2]) / Math.max(1, l[0]))}%`;
  console.log(`${who}: ${by.map((l, g) => `G${g + 1} ${l.filter((x) => x > 0).length}/${l.length} ${mean(l).toFixed(1)}`).join('  ')} | at the tip ${worth.map((l) => mean(l).toFixed(1)).join(' ')} | he changed after a loss of ${pct(changed.lost)}, after a win of ${pct(changed.won)} | rumors true ${told}/${rumors} | defenses he began with ${plans.size}`);
}
