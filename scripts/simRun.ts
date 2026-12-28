/** The Run: how far three players get. `npx tsx scripts/simRun.ts <first seed> 50000 [layman|fan|expert]` */
import { lineupShots, type Lineup } from '../src/engine/bestFive';
import { headToHeadMargin } from '../src/engine/liveGame';
import { STARTER_SLOTS } from '../src/engine/positions';
import { primeOf } from '../src/engine/prime';
import { drain, list, namesOf } from '../src/engine/run';
import { isGame, mapAt, reachable, rivalOf, type Place } from '../src/engine/runMap';
import { bookTonight, nightAfter, nightMatch } from '../src/engine/runNight';
import { coachOf, menOf, nextAlone, stateOf, suitsOf, type Match, type Move, type Plan, type State } from '../src/engine/planGame';
import { attacksFor, defensesFor } from '../src/engine/planCoach';
import { aimOf, edgeWith } from '../src/engine/planTargets';
import { afterGame, boardAt, canPay, canPlay, capTonight, coachesFor, dealt, edgesOf, eventOf, FEE, goTo, handOf, hire, mayGo, nameTaken, newRun, onward, paid, placeOf, rested, RUN_CAP, shelfOf, learn, lessonsFor, sign, takePerk, trade, winsOf, type Reward, type RunState } from '../src/engine/runState';
import { CHAIRS, coach } from '../src/engine/runStaff';
import { fullFiveRating } from '../src/engine/leagueAi';
import { hashSeed, mulberry32 } from '../src/engine/rng';
import type { PlayerSpan } from '../src/data/schema';
const end = Date.now() + Number(process.argv[3] ?? 50000), only = process.argv[4];
const WHO = (only ? [only] : ['layman', 'fan', 'expert']) as ('layman' | 'fan' | 'expert')[];
const res: Record<string, RunState[]> = {}, at: Record<string, Record<string, { n: number; w: number; m: number; e: number }>> = {}, took: Record<string, number> = {}, hired: Record<string, number> = {}, squads: Record<string, number[]> = {};
const start: Record<string, number[]> = {};
const called: Record<string, number> = {}, legs = { n: 0, start: 0, end: 0 };
let slow = 0, draftMs = 0, drafts = 0;

/** The five he sends out: legal, under the cap, by what he looks at. */
function lineup(r: RunState, who: string, energy?: Record<string, number>, out: string[] = []): Lineup {
  const cap = capTonight(r), men = r.men, top: { l: Lineup; v: number }[] = [];
  const legs = (p: PlayerSpan) => energy?.[p.playerName] ?? men.find((m) => m.span === p)!.legs;
  const worth = (p: PlayerSpan) => primeOf(p) - (who === 'layman' ? 0 : 1) * (Math.max(0, 80 - legs(p)) / (who === 'expert' ? 6 : 9));
  const go = (i: number, l: Lineup, cost: number, v: number) => {
    if (cost > cap + 1e-9) return;
    if (i === 5) return void top.push({ l, v });
    for (const { span: p } of men) if (!out.includes(p.playerName) && !Object.values(l).includes(p) && canPlay(p, STARTER_SLOTS[i])) go(i + 1, { ...l, [STARTER_SLOTS[i]]: p }, cost + p.fga, v + worth(p) - (p.primaryPosition === STARTER_SLOTS[i] ? 0 : 2));
  };
  go(0, {}, 0, 0);
  top.sort((a, b) => b.v - a.v);
  if (who === 'layman' || !top.length) return top[0]?.l ?? r.five;
  const edge = (l: Lineup) => edgesOf({ ...r, five: l }).reduce((v, e) => v + e.points, 0);
  if (who === 'fan') return top.slice(0, 30).map(({ l, v }) => ({ l, v: v / 5 + edge(l) })).reduce((a, b) => (b.v > a.v ? b : a)).l;
  return top.map(({ l, v }) => ({ l, v: v / 5 + edge(l) })).sort((a, b) => b.v - a.v).slice(0, 12).map(({ l, v }) => ({ l, v: r.next!.twist === 'hidden' ? 0 : v + headToHeadMargin(l, r.next!.five) / 2 })).reduce((a, b) => (b.v > a.v ? b : a)).l;
}
/** The best of what he knows against `his`, or anything at all. */
function planFor(r: RunState, m: Match, who: string, his: Plan | null, energy: State['energy'] | null, rng: () => number, fives?: [Lineup, Lineup]): Plan {
  const [a, b] = fives ?? [m.teams[0].five, m.teams[1].five], book = bookTonight(r), own = attacksFor(a, b, his ?? undefined).filter((x) => book.includes(`a-${x.attack}`)), all = defensesFor(b).filter((x) => book.includes(`d-${x.defense === 'triangle' ? 'box' : x.defense}`));
  if (who === 'layman') return { ...own[Math.floor(rng() * own.length)], ...all[Math.floor(rng() * all.length)] };
  const c = coachOf(m), they = his ?? { ...attacksFor(b, a).find((x) => x.attack === c.plays)!, defense: c.opens, ...aimOf(c.opens, menOf(a)) }, e = energy ?? (m.teams.map((t) => Object.fromEntries(t.men.map((p) => [p.id, 100]))) as State['energy']);
  const v = (p: Plan) => edgeWith(e, [a, b], [p, they]) + suitsOf(m, 0, p).reduce((x, y) => x + y), top = <T,>(l: T[], f: (x: T) => Plan) => l.map((x) => ({ p: f(x), v: v(f(x)) })).reduce((x, y) => (y.v > x.v ? y : x)).p;
  const att = top(own, (x) => ({ ...x, ...all[0] }));
  return top(all, (x) => { const { also: _, ...rest } = att; return { ...rest, ...x }; });
}
for (let seed = Number(process.argv[2] ?? 1); Date.now() < end; seed++) for (const who of WHO) {
  const key = `run-${seed}`, rng = mulberry32(hashSeed(key + who)), any = <T,>(l: T[]) => l[Math.floor(rng() * l.length)];
  const board = boardAt(key), fives: { l: Lineup; v: number }[] = [];
  const build = (i: number, l: Lineup, v: number) => {
    if (i === 5) return void (lineupShots(l) <= RUN_CAP && fives.push({ l, v }));
    for (const p of board.at[STARTER_SLOTS[i]]) build(i + 1, { ...l, [STARTER_SLOTS[i]]: p }, v + primeOf(p));
  };
  build(0, {}, 0);
  fives.sort((a, b) => b.v - a.v);
  const likes = (l: Lineup, id: string) => coach(id).points?.({ five: l, bench: board.bench, cap: RUN_CAP }) ?? 1.5;
  // The layman takes a star he knows and fills in; a fan adds up PRIME; an expert also reads the five.
  const mine = any(board.coaches), first = who === 'layman' ? fives[Math.floor(rng() * fives.length * 0.4)] : who === 'fan' ? any(fives.slice(0, 15)) : fives.slice(0, 40).map((x) => ({ l: x.l, v: fullFiveRating(list(x.l)) + Math.max(...board.coaches.map((id) => likes(x.l, id))) })).reduce((a, b) => (b.v > a.v ? b : a));
  const boss = who === 'layman' ? mine : board.coaches.reduce((a, b) => (likes(first.l, b) > likes(first.l, a) ? b : a));
  const chosen = { coach: boss, five: first.l, bench: who === 'layman' ? board.bench.slice(0, 3) : [...board.bench].sort((a, b) => primeOf(b) - primeOf(a)).slice(0, 3) };
  let r = newRun(key, chosen);
  (start[who] ??= []).push(fullFiveRating(list(first.l)));
  const prime = (r: RunState) => { const l = lineup({ ...r, next: undefined as never, men: r.men.map((m) => ({ ...m, legs: 100 })) }, 'layman'); return list(l).reduce((v, p) => v + primeOf(p), 0) / 5; };
  /** The best thing to do with a man he may take: whom to drop, or null when he does not help. */
  const join = (r: RunState, p: PlayerSpan): RunState | null => {
    const now = prime(r) + r.men.reduce((v, m) => v + primeOf(m.span), 0) / 40;
    const outs = r.men.length < 8 ? [undefined] : r.men.map((m) => m.span.playerName).filter((n) => mayGo({ ...r, men: [...r.men, { span: p, legs: 100 }] }, n));
    const all = outs.map((o) => sign(r, p, o)).map((x) => ({ x, v: prime(x) + x.men.reduce((v, m) => v + primeOf(m.span), 0) / 40 }));
    const top = all.length ? all.reduce((a, b) => (b.v > a.v ? b : a)) : null;
    return top && top.v > now + 0.05 ? top.x : null;
  };
  const staffWorth = (r: RunState, id: string) => (coach(id).points ? coach(id).points!({ five: r.five, bench: r.men.map((m) => m.span).filter((p) => !list(r.five).includes(p)), cap: r.cap }) : 1.5);
  const maybeHire = (r: RunState, ids: string[], price: boolean): RunState => {
    const best = ids.filter((id) => !price || canPay(r, coach(id).cost + (who === 'expert' ? 1 : 3))).map((id) => ({ id, v: who === 'layman' ? rng() * 3 : staffWorth(r, id) })).sort((a, b) => b.v - a.v)[0];
    if (!best || (price && best.v < 2.5)) return r;
    const worst = r.staff.length < CHAIRS ? undefined : r.staff.map((id) => ({ id, v: staffWorth(r, id) })).sort((a, b) => a.v - b.v)[0];
    if (worst && worst.v >= best.v) return r;
    hired[best.id] = (hired[best.id] ?? 0) + 1;
    return hire(price ? paid(r, coach(best.id).cost) : r, best.id, worst?.id);
  };
  for (let guard = 0; guard < 60 && r.phase !== 'over'; guard++) {
    if (r.phase === 'map') {
      const next = reachable(mapAt(key, r.round), r.step, r.lane), worn = r.men.filter((m) => m.legs < 75).length;
      const like: Record<string, number> = { game: 2, hard: who === 'layman' ? 1.5 : who === 'fan' ? 2 : 3, market: who === 'layman' ? 1.5 : 2.5, camp: worn + 1, event: 1.8, boss: 9 };
      const p = next.map((p: Place) => ({ p, v: like[p.kind] + rng() * (who === 'expert' ? 1 : 2) })).reduce((a, b) => (b.v > a.v ? b : a)).p;
      const t0 = performance.now(), rival = isGame(p) ? drain(rivalOf(key, p, RUN_CAP, nameTaken(r))) : undefined;
      if (rival) { const d = performance.now() - t0; draftMs += d; drafts++; slow = Math.max(slow, d); }
      r = goTo(r, p, rival);
    } else if (r.phase === 'ready') {
      r = { ...r, five: lineup(r, who) };
      const m = nightMatch(r, 'OPP'), first = planFor(r, m, who, null, null, rng);
      // Nobody but the expert says a word once the game is on.
      const moves: Move[] = [{ kind: 'plan', plan: first, ...(who === 'expert' ? {} : { alone: true }) }];
      let t = stateOf(m, moves);
      for (let k = 0; k < 60 && t.phase !== 'over'; k++) {
        const next = nextAlone(m, t);
        moves.push(who === 'expert' && next.kind === 'plan' && !next.last ? { kind: 'plan', plan: planFor(r, m, who, t.plans![1], t.energy, rng, t.parts[t.parts.length - 1].fives) } : next);
        t = stateOf(m, moves);
      }
      if (t.phase !== 'over') throw new Error('the game never ends');
      called[first.defense] = (called[first.defense] ?? 0) + 1; called[`${first.attack} `] = (called[`${first.attack} `] ?? 0) + 1;
      const night = nightAfter(m, t), five = list(r.five).map((p) => p.playerName), p = placeOf(r)!, ok = night.you > night.them;
      legs.n++; legs.start += five.reduce((v, x) => v + r.men.find((q) => q.span.playerName === x)!.legs, 0) / 5; legs.end += five.reduce((v, x) => v + night.legs[x], 0) / 5;
      const b = ((at[who] ??= {})[`${p.round}.${p.step + 1} ${p.kind}`] ??= { n: 0, w: 0, m: 0, e: 0 });
      b.m += headToHeadMargin(r.five, r.next!.five) + m.edge!;
      r = afterGame(r, night);
      b.n++; b.w += r.games.at(-1)!.won ? 1 : 0; b.e += ok ? 1 : 0;
    } else if (r.phase === 'reward') {
      const guess: Record<string, number> = { raid: 1.5, draw: 1.5, decade: 1.3, club: 1.3, bargain: 1.2, year: 0.7, stars: 2.2, open: 2.4, raid2: 2.2, caps: 1.2, caps7: 3, redraw: 0.4, life: 5, lesson: who === 'expert' ? 2 : 1.5, mate: 1.2, coach: r.staff.length < 3 ? 2.6 : 1 };
      const x: Reward = shelfOf(r).map((x) => ({ x, v: guess[x.kind] + rng() * (who === 'expert' ? 0.3 : who === 'fan' ? 1 : 3) })).reduce((a, b) => (b.v > a.v ? b : a)).x;
      took[x.kind] = (took[x.kind] ?? 0) + 1;
      if (x.kind === 'coach') r = maybeHire(r, coachesFor(r), false);
      else if (x.kind === 'lesson') r = learn(r, any(lessonsFor(r)));
      else if (!dealt(x)) r = takePerk(r, x);
      else for (let k = 0; k < (x.kind === 'raid2' ? 2 : 1); k++) {
        const weak = list(r.five).reduce((a, b) => (primeOf(b) < primeOf(a) ? b : a));
        r = { ...r, hand: { i: 0, n: 0, taken: k, slot: weak.primaryPosition, man: weak.playerName } };
        const cards = handOf(r, x), opts = x.kind === 'year' ? cards.map((p) => trade(r, weak.playerName, p)).filter((y) => prime(y) > prime(r)) : cards.map((p) => join(r, p)).filter((y): y is RunState => Boolean(y));
        if (opts.length) r = who === 'layman' && rng() < 0.4 ? any(opts) : opts.reduce((a, b) => (prime(b) > prime(a) ? b : a));
      }
      r = onward(r);
    } else {
      if (r.phase === 'market') {
        r = maybeHire(r, r.stock!.coaches, true);
        for (const p of r.stock!.men) { const y = canPay(r, FEE + 1) && join(paid(r, FEE), p); if (y && prime(y) > prime(r) + 0.6) r = y; }
      } else if (r.phase === 'camp') r = rested(r);
      else {
        const e = eventOf(r);
        const yes = e.can && (['favor', 'off', 'swap', 'box', 'gym'].includes(e.id) || (e.id === 'legend' && rng() < 0.5) || (e.id === 'bet' && r.round === 1) || (e.id === 'two' && who === 'layman'));
        if (yes) { r = e.go(r); for (const p of e.joins ?? []) r = join(r, p) ?? r; }
      }
      if (process.argv[5]) for (const l of [r.five]) if (namesOf(l).length !== 5 || lineupShots(l) > 200) throw new Error('five');
      r = onward(r);
    }
  }
  (res[who] ??= []).push(r);
  (squads[coach(chosen.coach).name] ??= []).push(winsOf(r));
}
for (const [who, l] of Object.entries(res)) {
  const wins = l.map(winsOf), pct = (f: (r: RunState) => boolean) => Math.round((100 * l.filter(f).length) / l.length) + '%';
  console.log(`${who}: ${l.length} runs, ${(wins.reduce((a, b) => a + b, 0) / l.length).toFixed(1)} wins; round one done ${pct((r) => r.round > 1)}, two ${pct((r) => r.round > 2)}, all of it ${pct((r) => Boolean(r.won))}; starts at ${(start[who].reduce((a, b) => a + b, 0) / l.length).toFixed(0)}; games ${(l.reduce((v, r) => v + r.games.length, 0) / l.length).toFixed(1)}`);
  console.log('  ' + Object.entries(at[who]).sort().map(([k, b]) => `${k} ${Math.round((100 * b.w) / b.n)}%/${b.n} (${(b.m / b.n).toFixed(0)})`).join(' · '));
}
if (!only) {
  console.log('took', Object.entries(took).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · '));
  console.log('hired', Object.entries(hired).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · '));
}
console.log(`energy of the five: ${(legs.start / legs.n).toFixed(0)} before a game, ${(legs.end / legs.n).toFixed(0)} after it`);
console.log('called', Object.entries(called).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · '));
console.log('squads', Object.entries(squads).map(([k, v]) => `${k} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}/${v.length}`).join(' · '));
console.log(`a rival ${(draftMs / drafts).toFixed(0)} ms, slowest ${slow.toFixed(0)}`);
