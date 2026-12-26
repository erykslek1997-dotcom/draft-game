/** The card game: how often each kind of player wins, and what decides it. `npx tsx scripts/simCards.ts <games> [layman,clicker,fan,expert] [rivals 0123] [finish 4|6]`
 *  A player can be two: `fan/layman` reads the first three quarters like a fan and the last minutes like a layman. */
import { ANSWERS, answer, callTimeout, canPlay, defend, foolChance, isTrick, lean, leaves, newGame, next, opened, bestShot, pick, play, quarterOf, readRisk, SECONDS, shoot, short, slipRisk, stopWorth, worth, type Act, type Card, type Game, type PerkId, type Setup } from '../src/engine/possession';
import { RIVALS, setupOf, SQUADS } from '../src/engine/possessionNight';
import { mulberry32 } from '../src/engine/rng';

const N = Number(process.argv[2] ?? 200);
type Who = 'layman' | 'clicker' | 'fan' | 'expert';
const WHO = (process.argv[3] ?? 'layman,clicker,fan,expert').split(','), only = process.argv[4] ?? '0123', finish = (Number(process.argv[5]) || undefined) as 4 | 6 | undefined;
/** What a card is worth before he answers it: his likely answers, what each opens, and what may go wrong. */
function hope(g: Game, c: Card): number {
  if (isTrick(c.card)) return foolChance(g, c.card) * 1.37 + (1 - foolChance(g, c.card)) * 0.62;
  const v = { off: g.setup.you, def: g.setup.him, on: g.on, bent: g.bent, hot: g.hot[0], tired: g.tired[0], clock: g.clock - SECONDS[c.card] };
  const k = { ball: g.holder === c.man ? 0 : g.holder, target: [0, 1, 2, 3, 4].filter((i) => i !== c.man && i !== g.holder).sort((a, b) => g.setup.you[a].three - g.setup.you[b].three)[0], screener: 4 };
  if (k.ball === c.man) k.ball = c.man ? 0 : 1;
  const e = lean(g, c).reduce((a, x) => a + x.p * Math.max(...opened(v, c.card as Act, x.answer, c.man, k).shots.map(worth)), 0);
  const read = readRisk(g, c.card), lost = slipRisk(g) + read * 0.3;
  return (1 - lost) * ((1 - read) * e + read * 0.68);
}
/** The letter on the card: what somebody goes by who only looks for the best one. */
const RANK = ['F', 'D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S'];
function letter(g: Game, c: Card): number {
  const v = { off: g.setup.you, def: g.setup.him, on: g.on, bent: 0, hot: g.hot[0], tired: g.tired[0], clock: 20 };
  if (isTrick(c.card)) return foolChance(g, c.card) * 14;
  const ball = g.holder === c.man ? (c.man ? 0 : 1) : g.holder, target = [0, 1, 2, 3, 4].find((i) => i !== c.man && i !== ball)!;
  const s = opened(v, c.card, lean(g, c)[0].answer, c.man, { ball, target, screener: 4 }).shots.find((x) => x.gift)!, m = g.setup.you[s.man];
  return RANK.indexOf(s.kind === 'three' || s.kind === 'mid' ? m.letters.shot : m.letters.inside);
}
const LIKES: PerkId[] = ['stop', 'and', 'timeout', 'film', 'hot', 'foul', 'forget'];
const taken: Record<string, [n: number, won: number]> = {};
const RISKY = [0.02, 0.06, 0.12];
function run(setup: Setup, mix: string, seed: number, force?: PerkId) {
  const [early, late = early] = mix.split('/') as Who[];
  const g = newGame(setup), r = mulberry32(seed), st = { taps: 0, att: 0, ppp: 0, opp: 0, def: 0, q: 0, lost: 0, tricks: 0, and: 0 };
  const max = <T,>(l: T[], f: (x: T) => number) => l.reduce((a, b) => (f(b) > f(a) ? b : a));
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 200) {
    const who = quarterOf(g) < 3 ? early : late;
    if (g.phase === 'end') {
      const e = g.endings[g.endings.length - 1];
      if (quarterOf(g) < 3) st.q += g.won[g.won.length - 1].side ? 0 : 1;
      else if (e.side) { st.opp += e.end.pts; st.def++; } else { st.ppp += e.end.pts; st.att++; if (e.end.steal !== undefined) st.lost++; }
      next(g);
    } else if (g.phase === 'pick') {
      st.taps++;
      const l = g.stake!.yours, i = force ? l.findIndex((x) => x.id === force) : -1;
      pick(g, i >= 0 ? i : who === 'expert' ? (LIKES.indexOf(l[0].id) < LIKES.indexOf(l[1].id) ? 0 : 1) : Math.floor(r() * 2));
    } else if (g.phase === 'attack') {
      const can = g.hand.filter((c) => canPlay(g, c)), i = bestShot(g), now = worth(g.shots[i]), gift = g.shots.some((s) => s.gift);
      if (!can.length || (short(g) && g.bent)) { if (!short(g)) st.taps++; shoot(g, i); continue; }
      const hopes = can.map((c) => ({ c, h: hope(g, c) })).sort((a, b) => b.h - a.h);
      let c: Card | undefined;
      if (short(g)) c = who === 'layman' ? can[Math.floor(r() * can.length)] : who === 'clicker' ? max(can, (x) => letter(g, x) + r() * 0.1) : who === 'fan' ? max(hopes, (x) => x.h + (r() - 0.5) * 0.25).c : hopes[0].c;
      else if (who === 'layman') c = !gift || r() < 0.25 ? can[Math.floor(r() * can.length)] : undefined;
      else if (who === 'clicker') c = !gift ? max(can, (x) => letter(g, x) + r() * 0.1) : undefined;
      else if (who === 'fan') c = !gift ? max(hopes, (x) => x.h + (r() - 0.5) * 0.25).c : now < 0.98 && hopes[0].h > now + 0.05 ? hopes[0].c : undefined;
      else c = hopes[0].h > now + RISKY[Math.min(2, g.bent)] * 0.5 ? hopes[0].c : undefined;
      if (c && g.timeout && !short(g) && who !== 'layman' && hopes[0].h < 0.95) { st.taps++; callTimeout(g); continue; }
      if (c) { st.taps++; if (isTrick(c.card)) st.tricks++; const e = play(g, c.id); if (short(g) && e.type === 'step') shoot(g, bestShot(g)); continue; }
      const d = g.score[0] - g.score[1], end = g.at === g.plays.length - 1, s = g.shots[who === 'layman' ? Math.floor(r() * g.shots.length) : i];
      const j = who === 'expert' && end && d === -3 && !g.andOne ? Math.max(0, g.shots.findIndex((x) => x.pts === 3)) : g.shots.indexOf(s);
      const and = g.andOne && (who === 'layman' ? r() < 0.4 : who === 'clicker' ? true : (end && d === -s.pts) || (s.chance > 0.5 && g.setup.you[s.man].ft > 0.7) || end);
      if (and) { st.taps++; st.and++; }
      st.taps++;
      shoot(g, j, and);
    } else if (g.phase === 'answer') {
      st.taps++;
      const l = leaves(g), k = who === 'layman' ? Math.floor(r() * 3) : who === 'clicker' ? l.map((x, n) => ({ n, w: RANK.indexOf(x.shot.kind === 'three' || x.shot.kind === 'mid' ? g.setup.him[x.shot.man].letters.shot : g.setup.him[x.shot.man].letters.inside) })).sort((a, b) => a.w - b.w)[0].n : l.map((x, n) => ({ n, w: worth(x.shot) + (x.again ? 0.1 : 0) + (r() - 0.5) * (who === 'fan' ? 0.3 : 0.08) })).sort((a, b) => a.w - b.w)[0].n;
      answer(g, ANSWERS[g.his!.act][k]);
    } else {
      const s = g.shots[0], can = short(g) ? [] : g.stops.map((c) => ({ c, w: stopWorth(g, c) })).filter((x) => x.w);
      if (can.length) st.taps++;
      const left = g.plays.slice(g.at + 1).filter((p) => p.side).length, val = (x: (typeof can)[number]) => (x.w!.cut + x.w!.take * s.chance) * s.pts, b = can.sort((a, c) => val(c) - val(a))[0];
      defend(g, b && (who === 'layman' ? r() < 0.5 : who === 'clicker' ? true : val(b) > 0.2 || !left) ? b.c.man : null);
    }
  }
  return { g, st };
}
const out: string[] = [];
for (const [ri, riv] of RIVALS.entries()) if (only.includes(String(ri))) for (const who of WHO) {
  const t = { n: 0, w: 0, close: 0, m3: 0, by: [0, 0, 0, 0], of: [0, 0, 0, 0], sum: {} as Record<string, number> };
  SQUADS.forEach((team, ti) => { const setup = setupOf(team, riv, ''); for (let i = 0; i < N; i++) {
    const { g, st } = run({ ...setup, finish, seed: `${ri}-${ti}-${i}` }, who, i * 7 + ti);
    const won = g.score[0] > g.score[1] ? 1 : 0, q = g.won.filter((x) => !x.side).length;
    t.n++; t.w += won; t.of[q]++; t.by[q] += won;
    for (const x of g.won) if (!x.side && x.perk) { const y = (taken[x.perk.id] ??= [0, 0]); y[0]++; y[1] += won - [0.12, 0.3, 0.55, 0.8][q]; }
    const d = g.quarters[2][0] - g.quarters[2][1]; if (Math.abs(d) <= 4) t.close++; t.m3 += d;
    for (const [k, v] of Object.entries(st)) t.sum[k] = (t.sum[k] ?? 0) + v;
  } });
  const s = t.sum, p = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
  out.push(`${riv.code} ${who.padEnd(14)} wins ${String(p(t.w, t.n)).padStart(3)}%  quarters ${(s.q / t.n).toFixed(2)} of 3, with 0-3 of them wins ${t.by.map((x, i) => p(x, t.of[i])).join('/')}%  after 3: ${(t.m3 / t.n).toFixed(1).padStart(5)}, within 4: ${p(t.close, t.n)}%  a ball ${(s.ppp / s.att).toFixed(2)}, his ${(s.opp / s.def).toFixed(2)}  lost ${p(s.lost, s.att)}%  taps ${(s.taps / t.n).toFixed(1)}`);
}
console.log(out.join('\n'));
console.log('prizes (taken, and how much better than expected):', Object.entries(taken).map(([k, [n, w]]) => `${k} ${n} ${((100 * w) / n).toFixed(0)}`).join(' · '));
