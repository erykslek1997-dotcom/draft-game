/** The Run: how far three players get. `npx tsx scripts/simRun.ts <first seed> 50000` */
import { lineupShots, type Lineup } from '../src/engine/bestFive';
import { headToHeadMargin } from '../src/engine/liveGame';
import { STARTER_SLOTS } from '../src/engine/positions';
import { primeOf } from '../src/engine/prime';
import { drain, list, namesOf } from '../src/engine/run';
import { isGame, mapAt, reachable, rivalOf, type Place } from '../src/engine/runMap';
import { bestCall, nightOf, standing, type Bet } from '../src/engine/runNight';
import { PLAYS, type PlayId } from '../src/engine/runPlays';
import { afterGame, boardAt, canPay, canPlay, capTonight, coachesFor, dealt, edgesOf, eventOf, FEE, goTo, handOf, hire, mayGo, nameTaken, newRun, onward, paid, placeOf, rested, RUN_CAP, shelfOf, learn, playsFor, sign, takePerk, tiredBy, trade, winsOf, type Reward, type RunState } from '../src/engine/runState';
import { CHAIRS, coach } from '../src/engine/runStaff';
import { fullFiveRating } from '../src/engine/leagueAi';
import { hashSeed, mulberry32 } from '../src/engine/rng';
import type { PlayerSpan } from '../src/data/schema';
const end = Date.now() + Number(process.argv[3] ?? 50000), only = process.argv[4];
const WHO = (only ? [only] : ['layman', 'fan', 'expert']) as ('layman' | 'fan' | 'expert')[];
const res: Record<string, RunState[]> = {}, at: Record<string, Record<string, { n: number; w: number; m: number; e: number }>> = {}, took: Record<string, number> = {}, hired: Record<string, number> = {}, squads: Record<string, number[]> = {};
const start: Record<string, number[]> = {};
const called: Record<string, number> = {};
const looks = { n: 0, best: 0, free: 0, burned: 0, odds: 0 };
let slow = 0, draftMs = 0, drafts = 0;

/** The five he sends out: legal, under the cap, by what he looks at. */
function lineup(r: RunState, who: string, energy?: Record<string, number>, out: string[] = []): Lineup {
  const cap = capTonight(r), men = r.men, top: { l: Lineup; v: number }[] = [];
  const legs = (p: PlayerSpan) => energy?.[p.playerName] ?? men.find((m) => m.span === p)!.legs;
  const worth = (p: PlayerSpan) => primeOf(p) - (who === 'layman' ? 0 : 1) * (12 * tiredBy(legs(p)) + (who === 'expert' ? Math.max(0, 70 - legs(p)) / 12 : 0));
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
      const next = reachable(mapAt(key, r.round), r.step, r.lane), worn = r.men.reduce((v, m) => v + tiredBy(m.legs - 40), 0);
      const like: Record<string, number> = { game: 2, hard: who === 'layman' ? 1.5 : who === 'fan' ? 2 : 3, market: who === 'layman' ? 1.5 : 2.5, camp: worn + 1, event: 1.8, boss: 9 };
      const p = next.map((p: Place) => ({ p, v: like[p.kind] + rng() * (who === 'expert' ? 1 : 2) })).reduce((a, b) => (b.v > a.v ? b : a)).p;
      const t0 = performance.now(), rival = isGame(p) ? drain(rivalOf(key, p, RUN_CAP, nameTaken(r))) : undefined;
      if (rival) { const d = performance.now() - t0; draftMs += d; drafts++; slow = Math.max(slow, d); }
      r = goTo(r, p, rival);
    } else if (r.phase === 'ready') {
      r = { ...r, five: lineup(r, who) };
      r = { ...r, tonight: [] };
      for (;;) {
        let n = nightOf(r);
        if (n.at === 5) break;
        if (n.at === 4) {
          r = { ...r, closer: (who === 'layman' ? any(n.finishers) : n.finishers.reduce((a, b) => (b.worth - b.odds * (who === 'expert' ? 3 : 1) > a.worth - a.odds * (who === 'expert' ? 3 : 1) ? b : a))).span.id };
          continue;
        }
        if (n.at && who !== 'layman' && !r.staff.includes('iron')) r = { ...r, five: lineup(r, who, n.legs, n.out) };
        r = { ...r, five: standing(r, r.five, n.out) };
        n = nightOf(r);
        const can = n.plays.filter((p) => p.used === undefined && !p.no), left = n.book.length - n.at;
        // A layman goes by the name; a fan bets on what is most likely; an expert weighs it all and keeps what will be worth more later.
        const mean = (p: Bet) => p.vs.reduce((v, x, i) => v + x.net * n.maybe[i].odds, 0);
        const later = (p: PlayId) => 0.8 * n.book.filter((c) => PLAYS[p].strong.includes(c)).length / left;
        const by = (f: (p: Bet) => number) => can.reduce((a, b) => (f(b) > f(a) ? b : a));
        const p = who === 'layman' && rng() < 0.6 ? any(can) : who === 'expert' ? by((p) => mean(p) - (n.at < 3 ? later(p.id) : 0)) : by((p) => p.vs[0].net + (who === 'fan' ? mean(p) * 0.3 : 0));
        const all = !n.spent && (who === 'expert' ? mean(p) >= (n.at === 3 ? 0.5 : 3) : who === 'fan' ? n.at === 3 || (n.maybe[0].odds > 0.7 && p.vs[0].net >= 4) : rng() < 0.25);
        // Is there a play that is best whatever he does? One that can't lose while the likely call pays?
        looks.n++; looks.best += can.some((p) => can.every((o) => o === p || o.vs.every((x, i) => x.net <= p.vs[i].net))) ? 1 : 0; looks.free += can.some((p) => p.vs.every((x) => x.net >= 0) && p.vs[0].net >= 3) ? 1 : 0;
        looks.odds += n.maybe[0].odds; looks.burned += (p.vs[n.maybe.findIndex((m) => m.his.id === nightOf({ ...r, tonight: [...r.tonight!, { play: p.id, five: r.five, all }] }).called.at(-1)!.his.id)]?.net ?? 0) < 0 ? 1 : 0;
        called[p.id] = (called[p.id] ?? 0) + 1;
        r = { ...r, tonight: [...r.tonight!, { play: p.id, five: r.five, all }] };
      }
      const n = nightOf(r), g = n.live!, m = n.called.slice(0, 4).reduce((v, c) => v + c.net, 0), p = placeOf(r)!, ok = g.final[0] > g.final[1];
      const b = ((at[who] ??= {})[`${p.round}.${p.step + 1} ${p.kind}`] ??= { n: 0, w: 0, m: 0, e: 0 });
      bestCall(n);
      r = afterGame(r, g.final[0], g.final[1], '');
      b.n++; b.w += r.games.at(-1)!.won ? 1 : 0; b.m += m; b.e += ok ? 1 : 0;
    } else if (r.phase === 'reward') {
      const guess: Record<string, number> = { raid: 1.5, draw: 1.5, decade: 1.3, club: 1.3, bargain: 1.2, year: 0.7, stars: 2.2, open: 2.4, raid2: 2.2, caps: 1.2, caps7: 3, redraw: 0.4, life: 5, play: who === 'expert' ? 2 : 1.5, mate: 1.2, coach: r.staff.length < 3 ? 2.6 : 1 };
      const x: Reward = shelfOf(r).map((x) => ({ x, v: guess[x.kind] + rng() * (who === 'expert' ? 0.3 : who === 'fan' ? 1 : 3) })).reduce((a, b) => (b.v > a.v ? b : a)).x;
      took[x.kind] = (took[x.kind] ?? 0) + 1;
      if (x.kind === 'coach') r = maybeHire(r, coachesFor(r), false);
      else if (x.kind === 'play') r = learn(r, any(playsFor(r)));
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
console.log(`quarters: ${looks.n}, a play best against everything ${Math.round((100 * looks.best) / looks.n)}%, a free lunch ${Math.round((100 * looks.free) / looks.n)}%, burned ${Math.round((100 * looks.burned) / looks.n)}%, likeliest call ${Math.round((100 * looks.odds) / looks.n)}%`);
console.log('called', Object.entries(called).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · '));
console.log('squads', Object.entries(squads).map(([k, v]) => `${k} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}/${v.length}`).join(' · '));
console.log(`a rival ${(draftMs / drafts).toFixed(0)} ms, slowest ${slow.toFixed(0)}`);
