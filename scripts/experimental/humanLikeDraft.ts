// Quick test: TAL first (the user's cards), fit only as a tie-break within TIE points, plus a few sanity vetoes.
import { draftPool } from '/home/user/draft-game/src/data/draftPool';
import { effectiveTalent } from '/home/user/draft-game/src/engine/grades';
import { computeDefensiveTalent } from '/home/user/draft-game/src/engine/defensiveTalent';
import { computeSpacing } from '/home/user/draft-game/src/engine/spacing';
import { usageForSpan } from '/home/user/draft-game/src/engine/usageLookup';
import { positionCompetenceScore } from '/home/user/draft-game/src/engine/positionCompetence';
import { spanEndYears } from '/home/user/draft-game/src/engine/era';
const SL = ['PG','SG','SF','PF','C'];
const TIE = Number(process.env.TIE ?? '3');
type P = { name: string; w: string; t: number; d: number; s: number; big: boolean; hand: boolean; scorer: boolean; old: boolean; fit: boolean[] };
const all: P[] = draftPool.map((p) => { const u = usageForSpan(p)?.usgPct ?? 0.1 + 0.01 * p.fga; return { name: p.playerName, w: p.spanLabel, t: effectiveTalent(p), d: computeDefensiveTalent(p), s: computeSpacing(p), big: p.primaryPosition === 'PF' || p.primaryPosition === 'C', hand: p.box.apg >= 6, scorer: u >= 0.28 || p.box.ppg >= 24, old: Math.max(...spanEndYears(p.spanLabel)) < 1976, fit: SL.map((s) => positionCompetenceScore(p, s as any) >= 0.85) }; }).filter((p) => p.t >= 70);
const covers = (ps: P[]) => { let b = 0; const go = (i: number, u: number, n: number) => { if (n + ps.length - i <= b) return; if (i === ps.length) { b = Math.max(b, n); return; } go(i + 1, u, n); for (let s = 0; s < 5; s++) if (ps[i].fit[s] && !(u & (1 << s))) go(i + 1, u | (1 << s), n + 1); }; go(0, 0, 0); return b; };
function veto(t: P[]): boolean {
  if (5 - covers(t) > 5 - t.length) return true;                       // must still make a five
  if (t.filter((p) => p.hand && !p.big).length > 1) return true;        // one perimeter creator (a passing big is fine)
  if (t.filter((p) => p.scorer || (p.hand && !p.big)).length > 3) return true; // at most three who need the ball
  if (t.filter((p) => !p.big && (p.scorer || p.hand)).length > 2) return true; // at most two of them on the perimeter
  if (t.filter((p) => p.old).length > 1) return true;                    // one pre-1976 window
  const ns = t.filter((p) => p.s < 40);
  if (ns.length > 2 || ns.filter((p) => !p.big).length > 1) return true; // shooting around the non-shooters
  if (t.filter((p) => !p.big && p.d < 40).length > 1) return true;      // one hidden defender at most
  if (t.length === 5 && Math.max(0, ...t.filter((p) => p.big).map((p) => p.d)) < 70) return true; // an anchor
  return false;
}
// fit for the tie-break: how balanced the five is (the weakest of defense / shooting averages)
// tie-break: the missing role first — an anchor, a 3&D wing, a stretch big — over another scorer
const roles = (t: P[]) => ({ anchor: t.some((p) => p.big && p.d >= 80), threeD: t.filter((p) => !p.big && p.d >= 65 && p.s >= 60 && !p.scorer).length, stretch: t.some((p) => p.big && p.s >= 60) });
const fitScore = (t: P[]) => { const r = roles(t); return (r.anchor ? 2 : 0) + Math.min(2, r.threeD) + (r.stretch ? 1 : 0) - t.filter((p) => p.scorer || p.hand).length * 0.5; };
const teams: P[][] = Array.from({ length: 16 }, () => []); const taken = new Set<string>(); const pickNo = new Map<string, number>();
let n = 0;
for (let r = 0; r < 5; r++) for (let k = 0; k < 16; k++) {
  const t = teams[r % 2 ? 15 - k : k]; n++;
  const ok = all.filter((p) => !taken.has(p.name) && !veto([...t, p])).sort((a, b) => b.t - a.t);
  const top = ok[0].t; const near = ok.filter((p) => p.t >= top - TIE);
  const pick = near.sort((a, b) => fitScore([...t, b]) - fitScore([...t, a]) || b.t - a.t)[0];
  t.push(pick); taken.add(pick.name); pickNo.set(pick.name, n);
}
teams.forEach((t, i) => console.log(`D${i + 1}`.padEnd(4), t.map((p) => `${p.name} ${p.w.slice(2, 4)}`).join(' · ')));
// compare with the user's draft order: Spearman on the players both drafted
const ideal: string[] = JSON.parse(require('fs').readFileSync(process.env.ORDER!, 'utf8'));
const both = ideal.filter((x) => pickNo.has(x));
const rk = (xs: number[]) => { const s = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]); const r = Array(xs.length); s.forEach(([, i], j) => (r[i] = j)); return r; };
const a = rk(both.map((x) => ideal.indexOf(x))), b = rk(both.map((x) => pickNo.get(x)!));
const m = (a.length - 1) / 2; let num = 0, da = 0, db = 0; for (let i = 0; i < a.length; i++) { num += (a[i] - m) * (b[i] - m); da += (a[i] - m) ** 2; db += (b[i] - m) ** 2; }
console.log(`wspólnych graczy z Twoim draftem: ${both.length}/80, zgodność kolejności (Spearman): ${(num / Math.sqrt(da * db)).toFixed(2)}`);
