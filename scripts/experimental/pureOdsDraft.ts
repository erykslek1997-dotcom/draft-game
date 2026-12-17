// Pure experiment: engine O and D only (no named lifts, tiers, caps), team = offense + defense, snake draft of starting fives.
import { draftPool } from '/home/user/draft-game/src/data/draftPool';
import { computeUncappedOffensiveTalentBase } from '/home/user/draft-game/src/engine/talent';
import { computeDefensiveTalentBase } from '/home/user/draft-game/src/engine/defensiveTalent';
import { computeSpacing } from '/home/user/draft-game/src/engine/spacing';
import { usageForSpan } from '/home/user/draft-game/src/engine/usageLookup';
import { positionCompetenceScore } from '/home/user/draft-game/src/engine/positionCompetence';
const SL = ['PG','SG','SF','PF','C'] as const;
const OW = (process.env.OW ?? '0.35,0.25,0.2,0.12,0.08').split(',').map(Number); // one ball: the best scorer counts most
const REP = { o: Number(process.env.REP_O ?? '60'), d: Number(process.env.REP_D ?? '55'), s: Number(process.env.REP_S ?? '55') }; // an empty spot
type P = { id: string; name: string; w: string; pos: string; o: number; d: number; s: number; u: number; fit: boolean[] };
const all: P[] = draftPool.map((p) => ({ id: p.id, name: p.playerName, w: p.spanLabel, pos: p.primaryPosition, o: computeUncappedOffensiveTalentBase(p), d: computeDefensiveTalentBase(p), s: computeSpacing(p), u: usageForSpan(p)?.usgPct ?? 0.1 + 0.01 * p.fga, fit: SL.map((s) => positionCompetenceScore(p, s as any) >= Number(process.env.FIT ?? '0.85')) }));
const covers = (ps: P[]) => { let best = 0; const go = (i: number, used: number, n: number) => { if (n + ps.length - i <= best) return; if (i === ps.length) { best = Math.max(best, n); return; } go(i + 1, used, n); for (let s = 0; s < 5; s++) if (ps[i].fit[s] && !(used & (1 << s))) go(i + 1, used | (1 << s), n + 1); }; go(0, 0, 0); return best; };
const score = (ps: P[]) => { // One ball: the possessions (usage, 1.0 for the five) go to the busiest first; a player's O counts for the share he gets —
  // a third ball-dominant scorer gets what is left. Open spots: replacement players at 0.18 usage.
  const us = [...ps.map((p) => ({ o: p.o, u: p.u })), ...Array(5 - ps.length).fill({ o: REP.o, u: 0.18 })].sort((a, b) => b.u - a.u);
  let left = 1, ov = 0; for (const x of us) { const a = Math.min(x.u, left); ov += x.o * a; left -= a; }
  const o = (ov + REP.o * Math.max(0, left)) / 1; const W = (xs: number[]) => [...xs].sort((a, b) => b - a).reduce((s, x, i) => s + x * OW[i], 0) / OW.reduce((a, b) => a + b, 0);
  const d = [...ps.map((p) => p.d), ...Array(5 - ps.length).fill(REP.d)].reduce((a, b) => a + b, 0) / 5; const sp = W([...ps.map((p) => p.s), ...Array(5 - ps.length).fill(REP.s)]); return { o, d, sp, t: o + d + sp }; };
const best1 = new Map<string, P>(); for (const p of all) { const q = best1.get(p.name); if (!q || p.o * 0.6 + p.d * 0.4 > q.o * 0.6 + q.d * 0.4) best1.set(p.name, p); }
const winByName = new Map<string, P[]>(); for (const p of all) (winByName.get(p.name) ?? winByName.set(p.name, []).get(p.name)!).push(p);
const POOL = [...best1.values()].sort((a, b) => (b.o + b.d + b.s) - (a.o + a.d + a.s)).slice(0, Number(process.env.POOLN ?? '260')).map((p) => p.name);
const legal = (t: P[], p: P) => 5 - covers([...t, p]) <= 5 - (t.length + 1);
const order: number[] = []; for (let r = 0; r < 5; r++) for (let k = 0; k < 16; k++) order.push(r % 2 ? 15 - k : k);
function greedyPick(t: P[], taken: Set<string>): P | null { let best: P | null = null, bv = -1e9; for (const n of POOL) { if (taken.has(n)) continue; for (const p of winByName.get(n)!) { if (!legal(t, p)) continue; const v = score([...t, p]).t; if (v > bv) { bv = v; best = p; } } } return best; }
const LOOK = Number(process.env.LOOK ?? '12');
const teams: P[][] = Array.from({ length: 16 }, () => []);
const taken = new Set<string>();
for (let n = 0; n < order.length; n++) {
  const ti = order[n], t = teams[ti];
  // candidates: the best LOOK by immediate value
  const cands: { p: P; v: number }[] = [];
  for (const nm of POOL) { if (taken.has(nm)) continue; for (const p of winByName.get(nm)!) if (legal(t, p)) cands.push({ p, v: score([...t, p]).t }); }
  cands.sort((a, b) => b.v - a.v);
  const seenN = new Set<string>(); const top = cands.filter((c) => { if (seenN.has(c.p.name)) return false; seenN.add(c.p.name); return true; }).slice(0, LOOK);
  let pick = top[0].p, pv = -1e9;
  if (t.length < 4) for (const { p } of top) {
    // simulate the rest of the draft greedily and read this team's final five
    const sim = teams.map((x) => [...x]); const tk = new Set(taken); sim[ti].push(p); tk.add(p.name);
    for (let m = n + 1; m < order.length; m++) { const tj = order[m]; if (sim[tj].length >= 5) continue; const q = greedyPick(sim[tj], tk); if (q) { sim[tj].push(q); tk.add(q.name); } }
    const v = score(sim[ti]).t; if (v > pv) { pv = v; pick = p; }
  }
  t.push(pick); taken.add(pick.name);
}
const assign = (ps: P[]) => { let out: string[] = []; const go = (i: number, used: number, acc: string[]) => { if (out.length) return; if (i === ps.length) { out = acc; return; } for (let k = 0; k < 5; k++) if (ps[i].fit[k] && !(used & (1 << k))) go(i + 1, used | (1 << k), [...acc, SL[k]]); }; go(0, 0, []); return out; };
teams.forEach((t, i) => { const s = score(t); const a = assign(t); const ord = t.map((p, j) => ({ p, sl: a[j] ?? '?' })).sort((x, y) => SL.indexOf(x.sl as any) - SL.indexOf(y.sl as any)); console.log(`D${i + 1}`.padEnd(4), ord.map(({ p, sl }) => `${sl} ${p.name} ${p.w.slice(2, 4)}`).join(' · '), `| atak ${s.o.toFixed(0)} obrona ${s.d.toFixed(0)} rzut ${s.sp.toFixed(0)}`); });
const IDEAL = process.env.IDEALFILE ? JSON.parse(require('fs').readFileSync(process.env.IDEALFILE, 'utf8')) : null;
if (IDEAL) { const sc = IDEAL.map((t: [string, string?][]) => score(t.map(([n, w]) => { const c = winByName.get(n)!; return w ? c.find((p) => p.w === w)! : c.sort((a, b) => (b.o * 0.6 + b.d * 0.4) - (a.o * 0.6 + a.d * 0.4))[0]; }))); const ai = teams.map(score); const m = (xs: any[]) => (xs.reduce((a, x) => a + x.t, 0) / xs.length).toFixed(1); console.log('średnia ocena: Twoje piątki', m(sc), '| AI', m(ai)); }
if (0) teams.forEach((t, i) => { const s = score(t); console.log(`D${i + 1}`.padEnd(4), t.map((p) => `${p.name} ${p.w.slice(2, 4)} (O${p.o}/D${p.d}/R${p.s.toFixed(0)})`).join(' · '), `| atak ${s.o.toFixed(0)} obrona ${s.d.toFixed(0)} rzut ${s.sp.toFixed(0)}`); });
