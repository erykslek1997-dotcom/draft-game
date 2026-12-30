/**
 * Whole matches with a plan, with four kinds of coach on your bench. `npx tsx scripts/simPlan.ts [matches] [from] [who,who]`
 *   pairs  the good one, and he sets who guards whom as well
 *   good   reads the report, stops the game when it goes wrong and answers what he sees
 *   still  reads the report, and then lets it run
 *   plain  a sensible plan before the tip, and no time-outs
 *   blind  any plan, and time-outs with any change
 *   bad    the worst plan, and no time-outs
 */
import { dealMatch } from '../src/engine/planDeal';
import { attacksFor, defensesFor, TEMPOS } from '../src/engine/planCoach';
import { coachOf, drawsUp, edgeOf, endsOf, fiveNow, menOf, outsLeft, runAt, samePlan, scorerOf, seenOf, stateOf, type Match, type Move, type Plan, type State } from '../src/engine/planGame';
import { aimOf, guardsFor } from '../src/engine/planTargets';
import { hashSeed, mulberry32 } from '../src/engine/rng';

export type Who = 'pairs' | 'good' | 'still' | 'plain' | 'blind' | 'bad';
export function playMatch(m: Match, he: Who, look?: (t: State) => void, first?: Plan): { moves: Move[]; t: State } {
  const who = he === 'pairs' ? 'good' : he;
  const rng = mulberry32(hashSeed(`${m.seed}:${who}`)), [a, b] = m.teams, moves: Move[] = [];
  let t = stateOf(m, moves), stopped = 0, answered: Plan | null = null;
  const his0 = (): Plan => ({ defense: coachOf(m).opens, ...aimOf(coachOf(m).opens, menOf(a.five)), ...attacksFor(b.five, a.five).find((x) => x.attack === coachOf(m).plays)!, tempo: coachOf(m).tempo });
  const every = (t: State): Plan[] => {
    const mine = t.parts.length ? fiveNow(m, t, 0) : a.five, his = t.parts.length ? t.parts[t.parts.length - 1].fives[1] : b.five;
    return defensesFor(his).flatMap((d) => attacksFor(mine, his, t.plans?.[1]).map((x): Plan => ({ ...x, ...d })));
  };
  const ranked = (t: State, his: Plan[]) => {
    const fives = [t.parts.length ? fiveNow(m, t, 0) : a.five, t.parts.length ? t.parts[t.parts.length - 1].fives[1] : b.five] as [typeof a.five, typeof b.five];
    return every(t).map((p) => ({ p, v: his.reduce((v, h) => v + edgeOf(t, fives, [p, h], m), 0) })).sort((x, y) => y.v - x.v);
  };
  /** The best tempo for a plan against his, or the worst: running costs legs, and walking saves some. */
  const paced = (t: State, plan: Plan, his: Plan, way: 1 | -1 = 1): Plan => {
    if (process.env.TEMPO === '0') return plan;
    const fives = [t.parts.length ? fiveNow(m, t, 0) : a.five, t.parts.length ? t.parts[t.parts.length - 1].fives[1] : b.five] as [typeof a.five, typeof b.five], l = TEMPOS.map((tempo) => ({ p: { ...plan, tempo }, v: way * (edgeOf(t, fives, [{ ...plan, tempo }, his], m) - (tempo === 'push' ? 1.2 : tempo ? -0.6 : 0)) + (tempo === plan.tempo ? 0.8 : 0) }));
    return l.reduce((x, y) => (y.v > x.v ? y : x)).p;
  };
  while (t.phase !== 'over' && moves.length < 90) {
    look?.(t);
    if (t.phase === 'on') {
      moves.push({ kind: 'on' });
      const was = t;
      t = stateOf(m, moves);
      // he watches: a run or a bad stretch, and he stops it
      if (who === 'good' || who === 'blind') {
        const l = t.live!.moments, from = Math.max(stopped, was.live!.moments.length);
        for (let i = from; i < l.length - 1; i++) {
          const run = runAt(t.live!, i, stopped), e = endsOf(t.live!, stopped, i + 1), at = { quarter: l[i].quarter, left: l[i].left };
          const last = at.quarter >= 3 && at.left <= 30 && at.left >= 4 && Math.abs(l[i].score[0] - l[i].score[1]) <= 3;
          if (l[i].trip === l[i + 1].trip || outsLeft(was.stops, 0, at) < 1) continue;
          const now = t.parts.find((p) => i < p.to)!, seen = who === 'good' && seenOf(t, i + 1), told = seen && seen.attack !== undefined && seen.defense !== undefined;
          // the good one has seen what the other does, and has something better against it
          if (who === 'good' && !last) {
            if (!told || (answered && samePlan(answered, now.plans[1]))) continue;
            answered = now.plans[1];
            const l = ranked(was, [now.plans[1]]), mine = l.find((x) => samePlan(x.p, now.plans[0]))?.v ?? -9;
            if (l[0].v - mine < 2) continue;
          } else if (!last && !(run.side === 1 && run.points >= 8) && !(e.trips[0] + e.trips[1] >= 16 && e.points[1] - e.points[0] >= 7)) continue;
          moves.push({ kind: 'timeout', trip: l[i].trip! + 1 });
          t = stateOf(m, moves);
          stopped = t.live!.moments.length;
          break;
        }
      }
      continue;
    }
    if (t.live) stopped = t.live.moments.length;
    let plan: Plan;
    const any = who === 'blind' ? every(t) : [];
    if (who === 'blind') plan = { ...any[Math.floor(rng() * any.length)], tempo: TEMPOS[Math.floor(rng() * 3)] };
    else if (t.phase === 'tip') {
      // the report says how he opens
      const l = ranked(t, [his0()]);
      plan = (who === 'bad' ? l[l.length - 1] : l[who === 'good' || who === 'still' ? 0 : Math.floor(rng() * 5)]).p;
      if (who !== 'plain') plan = paced(t, plan, his0(), who === 'bad' ? -1 : 1);
      if (first) plan = first;
    } else {
      const l = who === 'good' ? ranked(t, [t.plans![1]]) : [];
      plan = l.length && l[0].v - (l.find((x) => samePlan(x.p, t.plans![0]))?.v ?? -9) > 1.5 ? { ...l[0].p, tempo: t.plans![0].tempo } : t.plans![0];
      if (who === 'good') plan = paced(t, plan, t.plans![1]);
    }
    if (he === 'pairs') {
      const f = [t.parts.length ? fiveNow(m, t, 0) : a.five, t.parts.length ? t.parts[t.parts.length - 1].fives[1] : b.five] as [typeof a.five, typeof b.five], his = t.plans?.[1] ?? his0(), v = (p: Plan) => edgeOf(t, f, [p, his], m), bare = { ...plan };
      delete bare.guard;
      const best = guardsFor(menOf(f[1]), menOf(f[0]), 8).map((guard): Plan => ({ ...bare, guard })).reduce((x, y) => (v(y) > v(x) ? y : x));
      plan = v(best) > v(bare) + 0.5 ? best : bare;
    }
    const draw = drawsUp(t) ? (t.ball ? scorerOf(t, 1, menOf(t.parts[t.parts.length - 1].fives[1])) : menOf(fiveNow(m, t, 0))[Math.floor(rng() * 5)]).id : undefined;
    moves.push({ kind: 'plan', plan, ...(draw && who !== 'bad' ? { last: draw } : {}) });
    t = stateOf(m, moves);
  }
  return { moves, t };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('simPlan')) {
  const n = Number(process.argv[2] ?? 20), from = Number(process.argv[3] ?? 0), whos = (process.argv[4] ?? 'good,plain,blind,bad').split(',') as Who[];
  for (const who of whos) {
    let won = 0, outs = 0, his = 0, pts = 0, hisPts = 0, ot = 0, drawn = 0, changes = 0, by = 0;
    const began = Date.now(), margins: number[] = [], log: Record<string, number> = {};
    for (let i = from; i < from + n; i++) {
      const { t } = playMatch(dealMatch(`sim-${i}`), who);
      for (const p of t.parts) for (const k of [`his D ${p.plans[1].defense}`, `his A ${p.plans[1].attack}`]) log[k] = (log[k] ?? 0) + 1;
      won += t.score[0] > t.score[1] ? 1 : 0;
      by += t.score[0] - t.score[1];
      outs += t.stops.filter((s) => !s.side).length;
      his += t.stops.filter((s) => s.side).length;
      pts += t.score[0];
      hisPts += t.score[1];
      ot += t.live!.quarters[0].length > 4 ? 1 : 0;
      drawn += t.parts.filter((p) => p.last).length;
      changes += t.parts.filter((p, k) => k && JSON.stringify(p.plans[1]) !== JSON.stringify(t.parts[k - 1].plans[1])).length;
      margins.push(Math.abs(t.score[0] - t.score[1]));
    }
    if (process.env.LOG) console.log(Object.entries(log).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(', '));
    console.log(`${who}: won ${won} of ${n} (${Math.round((100 * won) / n)}%), ${(pts / n).toFixed(0)}:${(hisPts / n).toFixed(0)}, ${(by / n).toFixed(1)} a game, time-outs ${(outs / n).toFixed(1)} and his ${(his / n).toFixed(1)}, he changed ${(changes / n).toFixed(1)} times, drawn up ${(drawn / n).toFixed(2)}, overtimes ${ot}, usually by ${margins.sort((x, y) => x - y)[n >> 1]}; ${((Date.now() - began) / n).toFixed(0)} ms a match`);
  }
}
