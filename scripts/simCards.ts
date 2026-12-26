/** The card game: how often each kind of player wins. `npx tsx scripts/simCards.ts <games> [layman,clicker,fan,expert,deep] [rivals 0123]` */
import { ANSWERS, answer, canPlay, defend, foolChance, isTrick, lean, leaves, newGame, next, opened, play, quarterOf, readRisk, SECONDS, shoot, slipRisk, stopWorth, worth, type Act, type Card, type Game, type Setup } from '../src/engine/possession';
import { RIVALS, setupOf, SQUADS } from '../src/engine/possessionNight';
import { mulberry32 } from '../src/engine/rng';

const N = Number(process.argv[2] ?? 200);
type Who = 'layman' | 'clicker' | 'fan' | 'expert' | 'deep';
const WHO = (process.argv[3] ?? 'layman,clicker,fan,expert').split(',') as Who[];
const spread = [0, 0, 0, 0], only = process.argv[4] ?? '0123';
const bestShot = (g: Game) => g.shots.reduce((a, s, i) => (worth(s) > worth(g.shots[a]) ? i : a), 0);
/** What a card is worth before he answers it: his likely answers, what each opens, and what may go wrong. */
function hope(g: Game, c: Card, deep: boolean): number {
  const now = worth(g.shots[bestShot(g)]);
  if (isTrick(c.card)) return foolChance(g, c.card) * (0.2 + 0.5) * 2 * 0.98 + (1 - foolChance(g, c.card)) * 0.62;
  const v = { off: g.setup.you, def: g.setup.him, on: g.on, bent: g.bent, hot: g.hot[0], tired: g.tired[0], clock: g.clock - SECONDS[c.card] };
  const k = { ball: g.holder === c.man ? 0 : g.holder, target: [0, 1, 2, 3, 4].filter((i) => i !== c.man && i !== g.holder).sort((a, b) => g.setup.you[a].three - g.setup.you[b].three)[0], screener: 4 };
  if (k.ball === c.man) k.ball = c.man ? 0 : 1;
  const e = lean(g, c).reduce((a, x) => a + x.p * Math.max(...opened(v, c.card as Act, x.answer, c.man, k).shots.map(worth)), 0);
  const read = readRisk(g, c.card), lost = slipRisk(g) + read * 0.3;
  return (1 - lost) * ((1 - read) * e + read * 0.68) - (deep ? (g.heat[c.card as Act] >= 1 ? 0.03 : 0) : 0) + 0 * now;
}
const copy = (g: Game, seed: number): Game => ({ ...structuredClone({ ...g, rng: 0, setup: 0, log: g.log.slice(-1), endings: [], names: new Set(), moves: [] } as unknown as Game), setup: g.setup, rng: mulberry32(seed) });
/** Plays the possession out `n` times from here, taking what looks good on the way. */
function tried(g: Game, first: (x: Game) => unknown, n: number): number {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x = copy(g, i * 91 + 17), before = x.score[0] - x.score[1];
    first(x);
    while (x.phase === 'attack') {
      const b = bestShot(x), now = worth(x.shots[b]), h = x.hand.filter((c) => canPlay(x, c)).map((c) => ({ c, h: hope(x, c, false) })).sort((a, c) => c.h - a.h)[0];
      if (h && h.h > now + 0.02) play(x, h.c.id); else shoot(x, b);
    }
    sum += x.score[0] - x.score[1] - before;
  }
  return sum / n;
}
const ways: Record<string, number> = {}, dealtOut: Record<string, number> = {};
const RISKY = [0.02, 0.06, 0.12];
function run(setup: Setup, who: Who, seed: number) {
  const g = newGame(setup), r = mulberry32(seed), st = { cards: 0, att: 0, ppp: 0, opp: 0, def: 0, sensible: 0, hands: 0, tricks: 0, fooled: 0, lost: 0, read: 0 };
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 400) {
    if (g.phase === 'end') { const e = g.endings[g.endings.length - 1]; if (e.side) { st.opp += e.end.pts; st.def++; } else { st.ppp += e.end.pts; st.att++; if (e.end.steal !== undefined) st.lost++; } next(g); continue; }
    if (g.phase === 'attack') {
      const can = g.hand.filter((c) => canPlay(g, c)), i = bestShot(g), now = worth(g.shots[i]);
      const hopes = can.map((c) => ({ c, h: hope(g, c, who === 'expert') })).sort((a, b) => b.h - a.h);
      if (who === 'expert') { st.hands++; const all = [now, ...hopes.map((x) => x.h)], m = Math.max(...all); if (all.filter((x) => x > m - 0.07).length >= 2) st.sensible++; }
      let c: Card | undefined;
      const gift = g.shots.some((s) => s.gift);
      if (who === 'layman') c = !gift || r() < 0.3 ? can[Math.floor(r() * can.length)] : undefined;
      // takes the first thing that glows, plays whatever card says the biggest thing first
      else if (who === 'clicker') c = !gift ? can.filter((x) => !isTrick(x.card))[0] ?? can[0] : undefined;
      else if (who === 'fan') c = !gift ? hopes.filter(() => r() < 0.75)[0]?.c ?? hopes[0]?.c : now < 0.98 && hopes[0] && hopes[0].h > now + 0.05 ? hopes[0].c : undefined;
      else if (who === 'deep') {
        const v = [{ c: undefined as Card | undefined, t: tried(g, (x) => shoot(x, i), 60) }, ...can.map((x) => ({ c: x as Card | undefined, t: tried(g, (y) => play(y, x.id), 60) }))].sort((a, b) => b.t - a.t);
        c = v[0].c;
        st.hands++;
        if (v[1] && v[1].t > v[0].t - 0.75) st.sensible++;
        if (v[0].c && !v[0].c.card.startsWith('x')) ways[v[0].c.card] = (ways[v[0].c.card] ?? 0) + 1; else ways.shoot = (ways.shoot ?? 0) + 1;
        for (const x of can) dealtOut[x.card] = (dealtOut[x.card] ?? 0) + 1;
      } else c = hopes[0] && hopes[0].h > now + RISKY[Math.min(2, g.bent)] * 0.5 ? hopes[0].c : undefined;
      if (c) { st.cards++; if (isTrick(c.card)) st.tricks++; const e = play(g, c.id); if (e.type === 'step') { if (e.fooled) st.fooled++; if (e.read) st.read++; } continue; }
      const d = g.score[0] - g.score[1], late = g.at === g.plays.length - 1, s = g.shots[who === 'layman' ? Math.floor(r() * g.shots.length) : i];
      const j = (who === 'expert' || who === 'deep') && late && d === -3 && !g.andOne ? Math.max(0, g.shots.findIndex((x) => x.pts === 3)) : g.shots.indexOf(s);
      const and = g.andOne && (who === 'layman' ? r() < 0.2 : who === 'clicker' ? true : who === 'fan' ? quarterOf(g) >= 3 && g.setup.you[s.man].ft > 0.7 && s.chance > 0.5 : quarterOf(g) >= 3 && ((late && d === -s.pts) || (s.chance > 0.55 && g.setup.you[s.man].ft > 0.75)));
      shoot(g, j, and);
    } else if (g.phase === 'answer') {
      const l = leaves(g), sp = l.map((x) => worth(x.shot)).sort((a, b) => a - b);
      spread[0]++; sp.forEach((x, n) => (spread[n + 1] += x));
      // the layman does not know the men; the clicker always does the same; the fan knows them roughly
      const k = who === 'layman' ? Math.floor(r() * 3) : who === 'clicker' ? 0 : l.map((x, n) => ({ n, w: worth(x.shot) + (x.again ? 0.1 : 0) + (who === 'fan' ? (r() - 0.5) * 0.3 : (r() - 0.5) * 0.08) })).sort((a, b) => a.w - b.w)[0].n;
      answer(g, ANSWERS[g.his!.act][k] && l[k].answer);
    } else {
      const s = g.shots[0], can = g.stops.map((c) => ({ c, w: stopWorth(g, c) })).filter((x) => x.w), left = g.plays.slice(g.at).filter((p) => p.side).length, have = g.stops.filter((c) => !c.used).length;
      const val = (x: (typeof can)[number]) => (x.w!.cut + x.w!.take * (s.chance)) * s.pts;
      const b = can.sort((a, c) => val(c) - val(a))[0];
      const use = b && (who === 'layman' ? r() < 0.4 : who === 'clicker' ? true : who === 'fan' ? have >= left - 1 || val(b) > 0.2 : quarterOf(g) >= 3 ? val(b) > 0.12 || have > left : val(b) > 0.24 && have > 2);
      defend(g, use ? (who === 'layman' ? can[Math.floor(r() * can.length)].c.man : b.c.man) : null);
    }
  }
  return { g, st };
}
const out: string[] = [];
for (const [ri, riv] of RIVALS.entries()) if (only.includes(String(ri))) for (const who of WHO) {
  const t = { n: 0, w: 0, close: 0, m3: 0, sum: {} as Record<string, number> };
  SQUADS.forEach((team, ti) => { const setup = setupOf(team, riv, ''); for (let i = 0; i < N; i++) {
    const { g, st } = run({ ...setup, seed: `${ri}-${ti}-${i}` }, who, i * 7 + ti);
    t.n++; if (g.score[0] > g.score[1]) t.w++; const q = g.quarters[2]; if (Math.abs(q[0] - q[1]) <= 7) t.close++; t.m3 += q[0] - q[1];
    for (const [k, v] of Object.entries(st)) t.sum[k] = (t.sum[k] ?? 0) + v;
  } });
  const s = t.sum;
  out.push(`${riv.code.padEnd(5)} ${who.padEnd(8)} wins ${(100 * t.w / t.n).toFixed(0).padStart(3)}%  after 3: ${(t.m3 / t.n).toFixed(1).padStart(5)}  within 7: ${(100 * t.close / t.n).toFixed(0)}%  pts/att ${(s.ppp / s.att).toFixed(2)}  his ${(s.opp / s.def).toFixed(2)}  cards/att ${(s.cards / s.att).toFixed(2)}  lost ${(100 * s.lost / s.att).toFixed(0)}% read ${(100 * s.read / s.cards).toFixed(0)}% tricks ${(s.tricks / t.n).toFixed(1)}/${(s.fooled / t.n).toFixed(1)}${s.hands ? `  two good ways ${(100 * s.sensible / s.hands).toFixed(0)}%` : ''}`);
}
console.log(out.join('\n'));
console.log('what the three answers leave him, best to worst:', spread.slice(1).map((x) => (x / spread[0]).toFixed(2)).join(' '));
if (WHO.includes('deep')) console.log('best way on, by card (chosen / in hand):', Object.entries(ways).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}${dealtOut[k] ? `/${dealtOut[k]}` : ''}`).join(', '));
