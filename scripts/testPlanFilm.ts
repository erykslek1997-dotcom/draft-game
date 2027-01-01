/**
 * The trip with your plan, step by step: everybody stays on the floor and nobody stands on anybody, every line is a whole sentence that
 * fits, and the place where a plan turns is one that real games end up on both sides of.
 * `npx tsx scripts/testPlanFilm.ts [matches] [from]`
 */
import { betsOf } from '../src/components/planBet';
import { spentOf } from '../src/components/planAhead';
import type { Who } from '../src/components/planFilm';
import type { Lineup } from '../src/engine/bestFive';
import { menOf, nextAlone, stateOf, usualOf, type Move, type Plan } from '../src/engine/planGame';
import { dealMatch } from '../src/engine/planDeal';
import { coachOf } from '../src/engine/planCoach';
import { aimOf } from '../src/engine/planTargets';

const n = Number(process.argv[2] ?? 12), from = Number(process.argv[3] ?? 0), shown = new Set<string>(), paid: Record<string, [number, number]> = {};
let bad = 0, checks = 0;
const ok = (what: string, v: boolean, more = '') => {
  checks++;
  if (!v && bad++ < 20) console.error(`✗ ${what} ${more}`);
};
const line = (where: string, x: string, most: number) => {
  ok(`fits: ${where}`, x.length <= most, `${x.length} ${x}`);
  ok(`reads well: ${where}`, /^[\p{Lu}0-9].*\.$/u.test(x) && !/undefined|NaN|null|\{|\[object| {2}|\.\./.test(x), x);
};
for (let g = from; g < from + n; g++) {
  const m = dealMatch(`film-${g}`), fives = m.teams.map((t) => t.five) as [Lineup, Lineup], foes = menOf(fives[1]), coach = coachOf(m), u = usualOf(m, 2);
  const plans: Partial<Plan>[] = [...foes.map((p) => ({ defense: 'trap' as const, stop: p.id })), ...(['zone23', 'zone32', 'zone131'] as const).map((defense) => ({ defense, ...aimOf(defense, foes) })), { attack: 'inside' }];
  for (const c of plans) {
    const plan = { defense: 'man', attack: 'move', stop: foes[0].id, star: menOf(fives[0])[0].id, hunt: foes[0].id, ...c } as Plan, side = c.defense ? 0 : 1, bet = betsOf(m, fives, { ...plan, theirs: coach as unknown as Plan })[side], f = bet.film, what = `${g} ${c.defense ?? c.attack}`;
    ok('there is a film', !!f, what);
    if (!f) continue;
    ok('three steps', f.steps.length === 3, what);
    ok('ten men', new Set(Object.values(f.men).map((p) => p.id)).size === 10, what);
    for (const [k, at] of [f.start, ...f.steps.map((s) => s.at)].entries()) {
      const l = Object.entries(at) as [Who, [number, number]][];
      ok('all ten are there', l.length === 10 && l.every(([, p]) => p?.length === 2 && p.every(Number.isFinite)), `${what} ${k}`);
      ok('on the floor', l.every(([, [x, y]]) => Math.abs(x) <= 22.5 && y >= -1.5 && y <= 24.6), `${what} ${k}`);
      for (let a = 0; a < 10; a++) for (let b = a + 1; b < 10; b++) ok('nobody on anybody', Math.hypot(l[a][1][0] - l[b][1][0], l[a][1][1] - l[b][1][1]) >= 4.2, `${what} step ${k}: ${l[a]} ${l[b]}`);
    }
    for (const s of f.steps) {
      line('what happens', s.say, 92);
      line('the number', s.fact, 104);
      ok('few names', s.names.length >= 1 && s.names.length <= 4 && new Set(s.names).size === s.names.length, what);
    }
    line('where it turns', f.turns[0], 60);
    line('what it means', f.turns[1], 48);
    const [k, of] = (f.turns[0].match(/\d+/g) ?? []).map(Number);
    ok('it can go either way', of ? k / of > 0.12 && k / of < 0.85 : k >= 1 && k <= 25, `${what}: ${f.turns[0]}`);
    shown.add(f.steps.map((s) => s.say).join(' '));
    // one whole game of it
    if (c.defense === 'trap' && c.stop !== foes[g % 5].id) continue;
    const moves: Move[] = [{ kind: 'plan', plan, alone: true }];
    let t = stateOf(m, moves);
    for (let i = 0; i < 90 && t.phase !== 'over'; i++) t = stateOf(m, (moves.push(nextAlone(m, t)), moves));
    ok('the game ends', t.phase === 'over', what);
    const came = f.came(spentOf(t, u, 0, t.live!.moments.length));
    line('how it went', came.facts, 84);
    const p = (paid[c.defense ?? c.attack!] ??= [0, 0]);
    if (came.tone) p[came.tone === 'up' ? 0 : 1]++;
  }
}
console.log(`${checks} checks, ${bad} failed. ${shown.size} films. Paid and not: ${Object.entries(paid).map(([k, [a, b]]) => `${k} ${a}:${b}`).join(', ')}`);
process.exit(bad ? 1 : 0);
