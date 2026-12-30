/**
 * The match with a plan in numbers. `npx tsx scripts/simFocus.ts <what> [from] [to] [patch of FOCUS as JSON]`:
 *   level  how real a usual night looks (points, shooting, the best scorers), two even teams, nobody told anything
 *   case   named star teams under each plan of the defense and of the attack, against the same game without one;
 *          [n] is how often one single game with the plan is above one single game without it (50 is luck)
 *   worth  every plan against every other one, in points a hundred trips, over many pairs of fives
 *   wins   how often even teams win with the best plan for the pair, a random one, the worst one (the other side plays a random one)
 *   seen   what one night shows of going at one defender and of going after the second shots, against a usual night
 *   fits   what the fives have for each focus, for FIT_REF
 */
import type { Lineup } from '../src/engine/bestFive';
import { dealMatch } from '../src/engine/planDeal';
import { ATTACKS, breakPoints, DEFENSES, secondsOf, shotsOver, weakOf } from '../src/engine/planGame';
import { aimOf, pairOf } from '../src/engine/planTargets';
import { computeOffensiveTalent } from '../src/engine/talent';
import { floorEdge, FOCUS, focusFits, NO_FOCUS, playCoached, rawFits, tripsOf, type AttackFocus, type DefenseFocus, type Focus } from '../src/engine/liveGame';
import { STARTER_SLOTS } from '../src/engine/positions';
import { primeOf } from '../src/engine/prime';
import { draftPool } from '../src/data/draftPool';
import type { PlayerSpan } from '../src/data/schema';

const [, , what = 'level', a = '0', b = '40', patch] = process.argv, from = Number(a), to = Number(b);
for (const [k, v] of Object.entries(patch ? (JSON.parse(patch) as Record<string, unknown>) : {})) {
  const all = FOCUS as unknown as Record<string, unknown>;
  if (typeof v === 'object') Object.assign(all[k] as object, v);
  else all[k] = v;
}
type Line = ReturnType<typeof playCoached>['moments'][number]['lines'][0][number];
const KEYS = ['pts', 'fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm', 'ast', 'tov', 'reb', 'stl', 'blk'] as const;
type Sum = Record<(typeof KEYS)[number], number>;
const none = (): Sum => Object.fromEntries(KEYS.map((k) => [k, 0])) as Sum, add = (o: Sum, l: Line | Sum) => (KEYS.forEach((k) => (o[k] += l[k])), o);
const avg = (l: number[]) => l.reduce((x, y) => x + y, 0) / Math.max(1, l.length), sd = (l: number[]) => Math.sqrt(Math.max(0, avg(l.map((x) => x * x)) - avg(l) ** 2)), pc = (x: number, y: number) => (100 * x) / Math.max(1, y);
const men = (l: Lineup) => STARTER_SLOTS.map((s) => l[s]!), starOf = (l: Lineup) => men(l).reduce((x, p) => (computeOffensiveTalent(p) > computeOffensiveTalent(x) ? p : x));
const best = (name: string) => draftPool.filter((p) => p.playerName === name).reduce((x, p) => (primeOf(p) > primeOf(x) ? p : x));
const five = (l: string[]) => Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, best(l[i])])) as Lineup;
function play(x: Lineup, y: Lineup, f: [Focus, Focus], seed: string) {
  const g = playCoached([men(x), men(y)], [{ fives: [x, y], orders: [{ ...NO_FOCUS, focus: f[0] }, { ...NO_FOCUS, focus: f[1] }], until: 'end' }], tripsOf([x, y]), seed);
  return { lines: g.moments[g.moments.length - 1].lines, players: g.players, breaks: ([0, 1] as const).map((s) => g.moments.filter((m) => m.play?.side === s && m.play.text.includes('on the break')).length) };
}

if (what === 'level') {
  const all = none(), pts: number[] = [], tops: number[] = [], stars = none(), shots: number[] = [];
  let n = 0, real = 0;
  for (let i = from; i < to; i++) {
    const fives = dealMatch(`lvl-${i}`).teams.map((c) => c.five) as [Lineup, Lineup], g = play(fives[0], fives[1], [{}, {}], `l${i}`);
    for (const s of [0, 1] as const) {
      const t = g.lines[s].reduce((o, l) => add(o, l), none()), star = starOf(fives[s]);
      add(all, t);
      pts.push(t.pts);
      tops.push(Math.max(...g.lines[s].map((l) => l.pts)));
      shots.push(Math.max(...g.lines[s].map((l) => l.fga)));
      add(stars, g.lines[s][g.players[s].findIndex((p) => p.id === star.id)]);
      real += star.box.fgPct ?? 0;
      n++;
    }
  }
  tops.sort((x, y) => x - y);
  console.log(`${n} teams: ${(all.pts / n).toFixed(1)} pts (sd ${sd(pts).toFixed(0)}), FG ${pc(all.fgm, all.fga).toFixed(1)}%, 2P ${pc(all.fgm - all.tpm, all.fga - all.tpa).toFixed(1)}%, 3P ${pc(all.tpm, all.tpa).toFixed(1)}% of ${(all.tpa / n).toFixed(0)}, FTA ${(all.fta / n).toFixed(0)}, ast ${(all.ast / n).toFixed(1)}, tov ${(all.tov / n).toFixed(1)}`);
  console.log(`the star: FG ${pc(stars.fgm, stars.fga).toFixed(1)}% (his own ${(100 * (real / n)).toFixed(1)}%), ${(stars.pts / n).toFixed(1)} pts on ${(stars.fga / n).toFixed(1)} shots | top scorer: usually ${tops[n >> 1]}, one in ten over ${tops[Math.floor(n * 0.9)]}, most ${tops[n - 1]}, shots ${avg(shots).toFixed(0)}`);
}

/** An attack with the men it is about. */
const way = (attack: AttackFocus | undefined, fives: [Lineup, Lineup], star: string): Focus => {
  if (!attack) return {};
  const pair = attack === 'pick' ? pairOf(men(fives[0]), men(fives[1])).map((p) => p.id) : null;
  return { attack, star: pair?.[0] ?? star, roll: pair?.[1], hunt: weakOf(fives[1]).id };
};
if (what === 'case') {
  const GOBERT = ['Jason Kidd', 'Klay Thompson', 'Scottie Pippen', 'Draymond Green', 'Rudy Gobert'], WEAK = ['Stephen Curry', 'Ray Allen', 'Carmelo Anthony', 'Dirk Nowitzki', 'Nikola Jokic'];
  const BIG = ['Steve Nash', 'Michael Jordan', 'Kevin Durant', 'Rashard Lewis', "Shaquille O'Neal"], DEEP = ['Stephen Curry', 'Ray Allen', 'Kevin Durant', 'Dirk Nowitzki', 'Brook Lopez'];
  const CASES: Record<string, [string[], string[], string]> = { gobert: [GOBERT, BIG, "Shaquille O'Neal"], weak: [WEAK, BIG, "Shaquille O'Neal"], deep: [['Gary Payton', 'Klay Thompson', 'Scottie Pippen', 'Kevin Garnett', 'Alonzo Mourning'], DEEP, 'Stephen Curry'] };
  CASES.rim = [GOBERT, ['Tony Parker', 'Michael Jordan', 'Giannis Antetokounmpo', 'Tim Duncan', "Shaquille O'Neal"], "Shaquille O'Neal"];
  const only = (process.env.CASE ?? 'gobert,deep').split(','), plans = (process.env.PLANS ?? 'usual,man,paint,threes,box,trap,leave').split(',');
  for (const name of only) {
    const [x, y, who] = CASES[name], mine = five(x), them = five(y), stop = best(who).id, usual: Record<string, number[]> = {};
    console.log(`\n${name}: ${x.join(', ')} defend ${y.join(', ')} (${who}); fits paint ${focusFits(men(mine)).paint.toFixed(1)}, arc ${focusFits(men(mine)).arc.toFixed(1)}, back ${focusFits(men(mine)).back.toFixed(1)}`);
    for (const plan of plans) {
      const [d, atk] = plan.split('+'), f: [Focus, Focus] = [d === 'usual' ? {} : { defense: d as DefenseFocus, stop }, atk ? { attack: atk as AttackFocus, star: stop, hunt: weakOf(mine).id } : {}];
      const him: Line[] = [], team: Sum[] = [], each: Record<string, Sum> = {}, breaks: number[] = [], own: number[] = [];
      for (let i = from; i < to; i++) {
        const g = play(mine, them, f, `${name}${i}`);
        team.push(g.lines[1].reduce((o, l) => add(o, l), none()));
        own.push(g.lines[0].reduce((v, l) => v + l.pts, 0));
        breaks.push(g.breaks[1]);
        g.players[1].forEach((p, k) => {
          if (p.id === stop) him.push(g.lines[1][k]);
          add((each[p.playerName] ??= none()), g.lines[1][k]);
        });
      }
      const v: Record<string, number[]> = { PTS: him.map((l) => l.pts), shots: him.map((l) => l.fga), 'FG%': him.map((l) => pc(l.fgm, l.fga)), ast: him.map((l) => l.ast), tov: him.map((l) => l.tov), '| team 3PA': team.map((l) => l.tpa), '3P%': team.map((l) => pc(l.tpm, l.tpa)), '2P%': team.map((l) => pc(l.fgm - l.tpm, l.fga - l.tpa)), lost: team.map((l) => l.tov), breaks, pts: team.map((l) => l.pts) };
      if (plan === 'usual') Object.assign(usual, v);
      const above = (k: string) => (usual[k] ? pc(v[k].reduce((w, p) => w + usual[k].reduce((q, r) => q + (p > r ? 1 : p === r ? 0.5 : 0), 0), 0), v[k].length * usual[k].length) : 50);
      console.log(`${plan.padEnd(12)}${Object.keys(v).map((k) => `${k} ${avg(v[k]).toFixed(1)}${plan === 'usual' ? '' : ` [${above(k).toFixed(0)}]`}`).join('  ')}  own ${avg(own).toFixed(1)}`);
      const n = to - from;
      console.log(`            ${Object.entries(each).map(([k, o]) => `${k.split(' ').pop()} ${(o.pts / n).toFixed(0)}p ${(o.fga / n).toFixed(0)}fga ${pc(o.fgm, o.fga).toFixed(0)}% ${(o.ast / n).toFixed(1)}a ${(o.tov / n).toFixed(1)}to`).join(' | ')}`);
    }
  }
}

if (what === 'worth') {
  const D: (DefenseFocus | undefined)[] = [undefined, ...DEFENSES.filter((d) => d !== 'hack')], A: (AttackFocus | undefined)[] = [undefined, ...ATTACKS], sums = A.map(() => D.map(() => [] as number[]));
  let bestD: number[] = [], bestA: number[] = [];
  const won: Record<string, number> = {};
  for (let i = from; i < to; i++) {
    const fives = dealMatch(`worth-${i}`).teams.map((c) => c.five) as [Lineup, Lineup], star = starOf(fives[0]).id;
    const at = A.map((atk) => D.map((d) => floorEdge(fives[0], fives[1], [{ ...NO_FOCUS, focus: way(atk, fives, star) }, { ...NO_FOCUS, focus: d ? { defense: d, ...aimOf(d, men(fives[0])) } : {} }])));
    at.forEach((row, x) => row.forEach((v, y) => sums[x][y].push(v)));
    const ds = D.slice(1).map((_, y) => -avg(A.slice(1).map((__, x) => at[x + 1][y + 1]))), as = A.slice(1).map((_, x) => avg(D.slice(1).map((__, y) => at[x + 1][y + 1])));
    bestD = [...bestD, Math.max(...ds) - avg(ds)];
    bestA = [...bestA, Math.max(...as) - avg(as)];
    for (const k of [`D ${D[1 + ds.indexOf(Math.max(...ds))]}`, `A ${A[1 + as.indexOf(Math.max(...as))]}`]) won[k] = (won[k] ?? 0) + 1;
  }
  console.log(`points a hundred trips for the attack (sd over the pairs), ${to - from} pairs\n${''.padEnd(9)}${D.map((d) => (d ?? 'usual').padStart(13)).join('')}`);
  A.forEach((atk, x) => console.log(`${(atk ?? 'usual').padEnd(9)}${sums[x].map((l) => `${avg(l).toFixed(1)} (${sd(l).toFixed(1)})`.padStart(13)).join('')}`));
  console.log(`the best plan is worth over a random one: defense ${avg(bestD).toFixed(1)}, attack ${avg(bestA).toFixed(1)}. Best how often: ${Object.entries(won).sort().map(([k, v]) => `${k} ${Math.round(pc(v, to - from))}%`).join(', ')}`);
}

if (what === 'wins') {
  const D = DEFENSES.filter((d) => d !== 'hack'), A = ATTACKS, won: Record<string, number[]> = { best: [], random: [], worst: [] };
  for (let i = from; i < to; i++) {
    const fives = dealMatch(`wins-${i}`).teams.map((c) => c.five) as [Lineup, Lineup], [mine, his] = fives.map((l) => starOf(l).id);
    const him: Focus = { defense: D[i % D.length], ...aimOf(D[i % D.length], men(fives[0])), ...way(A[(i * 5) % A.length], [fives[1], fives[0]], his) };
    const all = D.flatMap((d) => A.map((atk): Focus => ({ defense: d, ...aimOf(d, men(fives[1])), ...way(atk, fives, mine) }))).map((f) => ({ f, v: floorEdge(fives[0], fives[1], [{ ...NO_FOCUS, focus: f }, { ...NO_FOCUS, focus: him }]) })).sort((x, y) => y.v - x.v);
    for (const [k, f] of [['best', all[0].f], ['random', all[(i * 7) % all.length].f], ['worst', all[all.length - 1].f]] as const)
      for (let r = 0; r < 2; r++) {
        const g = play(fives[0], fives[1], [f, him], `w${i}.${r}`), [p, q] = g.lines.map((l) => l.reduce((v, x) => v + x.pts, 0));
        won[k].push(p > q ? 100 : p === q ? 50 : 0);
      }
  }
  console.log(Object.entries(won).map(([k, l]) => `${k} plan wins ${avg(l).toFixed(0)}%`).join(', '), `(${won.best.length} games each)`);
}

if (what === 'seen') {
  const rows: Record<string, { usual: number[]; plan: number[] }> = {}, put = (k: string, usual: number, plan: number) => ((rows[k] ??= { usual: [], plan: [] }).usual.push(usual), rows[k].plan.push(plan));
  for (let i = from; i < to; i++) {
    const m = dealMatch(`seen-${i}`), fives = m.teams.map((c) => c.five) as [Lineup, Lineup], weak = weakOf(fives[1]).id;
    const night = (f: Focus) => playCoached([men(fives[0]), men(fives[1])], [{ fives, orders: [{ ...NO_FOCUS, focus: f }, NO_FOCUS], until: 'end' }], tripsOf(fives), `s${i}`);
    const u = night({}), h = night({ attack: 'hunt', hunt: weak }), g = night({ attack: 'glass' }), at = u.players[1].findIndex((p) => p.id === weak), fouls = (x: typeof u) => x.moments[x.moments.length - 1].lines[1][at].pf;
    const [a, b] = [shotsOver(u, 1, weak), shotsOver(h, 1, weak)];
    put('hunt: shots over him', a.fga, b.fga);
    put('hunt: made over him', a.fgm, b.fgm);
    put('hunt: his fouls', fouls(u), fouls(h));
    put('hunt: your points', u.final[0], h.final[0]);
    put('glass: second shots', secondsOf(u, 0), secondsOf(g, 0));
    put('glass: their breaks', breakPoints(u, 1), breakPoints(g, 1));
    put('glass: your points', u.final[0], g.final[0]);
  }
  for (const [k, v] of Object.entries(rows)) console.log(`${k.padEnd(24)} ${avg(v.usual).toFixed(1)} -> ${avg(v.plan).toFixed(1)}  more than usual in ${pc(v.plan.filter((x) => x > avg(v.usual)).length, v.plan.length).toFixed(0)}% of nights (untold ${pc(v.usual.filter((x) => x > avg(v.usual)).length, v.plan.length).toFixed(0)}%)`);
}

if (what === 'fits') {
  const all: PlayerSpan[][] = [];
  for (let i = from; i < to; i++) for (const c of dealMatch(`fits-${i}`).teams) all.push(men(c.five));
  const raw = all.map(rawFits);
  for (const k of Object.keys(raw[0]) as (keyof (typeof raw)[0])[]) console.log(k, avg(raw.map((r) => r[k])).toFixed(2), sd(raw.map((r) => r[k])).toFixed(2));
}
