// Prototype "hell": every rival searches for the best whole team he can still get (same cap, same rules, same information as you). usage: seed msPerPick bot
import { aiProfileForTeam, createDraft, resolveAutoPick, makePick, isPickLegal, availablePlayers, currentTeamIndex } from '../../../src/engine/draft';
import { finalizeAiRoster, aiRotation } from '../../../src/engine/finalizeAiRoster'; import { effectiveTalent as tal } from '../../../src/engine/grades'; import { mulberry32 } from '../../../src/engine/rng';
import { playerAutoRotation } from '../../../src/engine/rotationSearch'; import { powerRanking } from '../../../src/engine/powerRanking'; import { scoreTeam } from '../../../src/engine/scoring'; import { projectedNetRating } from '../../../src/engine/netRatingProjection';
import { computeFinishing } from '../../../src/engine/finishing'; import { computeSpacing } from '../../../src/engine/spacing'; import { computeDefensiveTalent } from '../../../src/engine/defensiveTalent';
const [seedS, msS, bot] = process.argv.slice(2); const seed = +seedS, MS = +msS; const rng = mulberry32(seed * 77 + 5); let n0 = 0;
let s: any = createDraft(false, undefined, undefined, seed); const t0 = Date.now(); const plans = new Map<string, any[]>(); let id = 0;
const cost = (r: any[]) => r.reduce((a, p) => a + p.fga, 0); const POS = ['PG', 'SG', 'SF', 'PF', 'C'];
const value = (roster: any[]) => { n0++; const t: any = { id: 'h' + id++, name: '', draftSlot: 1, isHuman: false, roster, rotation: aiRotation(roster) }; return 1.105 * scoreTeam(t).overallExact + 0.15 * projectedNetRating(t).net; };
const TASTE = Number(process.env.TASTE ?? 0), MIX = Number(process.env.MIX ?? 0), WIDE = Number(process.env.WIDE ?? 6);
const c01 = (v: number) => Math.max(0, Math.min(1, v)); const era = (p: any) => Number(p.spanLabel.slice(0, 4));
const STY: any = { 'defense-first': (p: any) => c01((computeDefensiveTalent(p) - 50) / 45), 'pace-and-space': (p: any) => c01((computeSpacing(p) - 25) / 60), 'paint-beasts': (p: any) => (p.primaryPosition === 'PF' || p.primaryPosition === 'C' ? 0.5 : 0) + 0.5 * c01((computeFinishing(p) - 50) / 45), 'old-school': (p: any) => c01((2004 - era(p)) / 14) };
const styleOf = (t: any) => (t.isHuman ? 'balanced' : aiProfileForTeam(seed, t)); const lean = (t: any, r: any[]) => { const f = STY[styleOf(t)]; return TASTE && f ? (TASTE * r.reduce((a, p) => a + f(p), 0)) / r.length : 0; };
const pickNo = () => s.round * 16 + s.pickInRound; const market = (p: any) => tal(p) - 0.35 * p.fga;
function hell(team: any) {
  const have = team.roster, avail = availablePlayers(s); const rank = new Map<string, number>(); [...avail].sort((a: any, b: any) => market(b) - market(a)).forEach((p: any, i: number) => rank.set(p.id, i));
  const now = pickNo(); const turns: number[] = []; for (let n = now; n < 160; n++) { const r = Math.floor(n / 16), k = n % 16; if (s.teams[r % 2 ? 15 - k : k] === team) turns.push(n - now); }
  const need = POS.flatMap((p) => Array(2 - have.filter((x: any) => x.primaryPosition === p).length).fill(p)); const room = 135 - cost(have);
  const cand: any = {}; for (const p of new Set(need)) { const l = avail.filter((x: any) => x.primaryPosition === p); cand[p as string] = [...new Set([...[...l].sort((a: any, b: any) => tal(b) - tal(a)).slice(0, 30), ...[...l].sort((a: any, b: any) => tal(b) - 1.5 * b.fga - tal(a) + 1.5 * a.fga).slice(0, 30), ...[...l].sort((a: any, b: any) => tal(b) - 4 * b.fga - tal(a) + 4 * a.fga).slice(0, 15)])]; }
  // the k-th man of the plan has to last until my k-th turn: about 80% of the picks before it follow the market
  const ok = (pl: any[]) => cost(pl) <= room + 1e-9 && pl.map((p) => rank.get(p.id)!).sort((a, b) => a - b).every((r, i) => r >= 0.8 * turns[i]);
  let plan: any[] = []; const left = new Map(avail.map((p: any) => [p.id, p])); const old = (plans.get(team.id) ?? []).filter((p) => left.has(p.id));
  for (const p of need) { const o = old.findIndex((x) => x.primaryPosition === p); plan.push(o >= 0 ? old.splice(o, 1)[0] : null); }
  plan = plan.map((x, i) => { if (x) return x; const c = [...cand[need[i]]].filter((p: any) => !plan.includes(p)).sort((a: any, b: any) => a.fga - b.fga); const pick = c.find((p: any) => !plan.includes(p) && rank.get(p.id)! >= 0.8 * turns[turns.length - 1]) ?? c[0]; plan[i] = pick; return pick; });
  const bad = (pl: any[]) => { const r = pl.map((p) => rank.get(p.id)!).sort((a, b) => a - b); return Math.max(0, cost(pl) - room) + r.reduce((a, x, i) => a + Math.max(0, 0.8 * turns[i] - x) / 8, 0); };
  let cur = plan, cv = lean(team, [...have, ...cur]) + value([...have, ...cur]) - 5 * bad(cur), best = cur, bv = cv; const st = Date.now(); const span = have.length ? MS : MS * 3;
  while (Date.now() - st < span) { const T = 1.0 * (1 - (Date.now() - st) / span) + 0.02; const nx = [...cur]; for (let m = rng() < 0.55 ? 1 : 2; m > 0; m--) { const i = Math.floor(rng() * nx.length); nx[i] = cand[need[i]][Math.floor(rng() * cand[need[i]].length)]; }
    if (new Set(nx).size < nx.length) continue; const b = bad(nx); if (b > 6) continue; const v = lean(team, [...have, ...nx]) + value([...have, ...nx]) - 5 * b; if (v > cv || rng() < Math.exp((v - cv) / T)) { cur = nx; cv = v; if (v > bv) { best = nx; bv = v; } } }
  plans.set(team.id, best); return [...best].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!).find((p) => isPickLegal(s, p.id));
}
const board = (team: any, reserve: number, want = 40) => { const c: any = {}; team.roster.forEach((p: any) => (c[p.primaryPosition] = (c[p.primaryPosition] ?? 0) + 1)); const left = 10 - team.roster.length, room = 135 - cost(team.roster);
  const list = availablePlayers(s).filter((p: any) => (c[p.primaryPosition] ?? 0) < 2 && p.fga <= room - (left - 1) * reserve).sort((a: any, b: any) => tal(b) - tal(a)); const got: any[] = []; for (const p of list) { if (got.length >= want) break; if (isPickLegal(s, p.id)) got.push(p); } return got; };
const fan = (team: any) => { const n = team.roster.length, l = board(team, n < 3 ? 7.5 : 8.5 - n * 0.4); const have = new Set(team.roster.map((p: any) => p.primaryPosition));
  return l.map((p: any) => ({ p, v: tal(p) - (n < 2 ? 0.25 : 0.7) * p.fga + (have.has(p.primaryPosition) && n < 5 ? -6 : 0) + 0.06 * computeSpacing(p) + 0.06 * computeDefensiveTalent(p) + rng() * 5 })).sort((a: any, b: any) => b.v - a.v)[0]?.p; };
while (!s.complete) { const team = s.teams[currentTeamIndex(s)]; const p = team.isHuman && bot === 'fan' ? fan(team) : rng() < MIX ? board(team, 3, WIDE).sort(() => rng() - 0.5)[0] : hell(team); let next: any = p ? makePick(s, p.id) : null; if (!next || next === s) next = resolveAutoPick(s); if (!next) break; s = next; }
const teams = s.teams.map((t: any) => { const roster = t.isHuman ? t.roster : finalizeAiRoster(t, 135); return { ...t, roster, rotation: t.isHuman ? playerAutoRotation(roster) : aiRotation(roster) }; });
const pr = powerRanking(teams); const me = pr.find((r) => r.team.isHuman)!; const ovs = teams.filter((t: any) => !t.isHuman).map((t: any) => scoreTeam(t).overallExact).sort((a: number, b: number) => a - b);
console.log(`${bot} seed ${seed} level hell-t${TASTE}-m${MIX}: place ${me.place}, overall ${scoreTeam(me.team).overallExact.toFixed(1)}, caps ${cost(me.team.roster).toFixed(0)} | rivals ${ovs[0].toFixed(0)} / ${ovs[7].toFixed(0)} / ${ovs[14].toFixed(0)} | ${Math.round((Date.now() - t0) / 1000)}s, evals ${n0}`);
for (const r of pr.slice(0, 3)) console.log('   ', r.place, scoreTeam(r.team).overallExact.toFixed(1), r.team.roster.map((p) => `${p.playerName} ${p.primaryPosition} ${Math.round(tal(p))}/${p.fga}`).join(', '));

const by: any = {}; for (const t of teams) if (!t.isHuman) (by[styleOf(t)] ??= []).push(t); const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
for (const [k, l] of Object.entries(by) as any) { const m = (f: any) => mean(l.map((t: any) => mean(t.roster.map(f)))).toFixed(0); console.log('  STYLE', k.padEnd(15), l.length, 'overall', mean(l.map((t: any) => scoreTeam(t).overallExact)).toFixed(1), 'defense', m(computeDefensiveTalent), 'shooting', m(computeSpacing), 'rim', m(computeFinishing), 'year', m(era)); }
