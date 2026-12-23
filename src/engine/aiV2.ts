// 2026-12-17 (`AI_V2`, the user: "proste i logiczne AI" — start over, keep what is worth keeping): one rule. Every legal
// candidate is valued by the team score of a FULL nine — the roster, the candidate, and neutral role players filling the
// open spots by position — so a pair is never judged by a half-empty roster. The best value is the pick. No plans, no
// overrides after the fact: when a pick is wrong, the valuation is what gets fixed.
import { envVar } from './env';
import type { PlayerSpan, Position } from '../data/schema';
import { draftPool } from '../data/draftPool';
import { normalizePlayerName } from '../data/schema';
// 2026-12-22 (LEGACY): AI widzi talent + LEGACY_T × LEGACY (tylko decyzje draftu; symulacja liczy zwykły talent).
import { aiTalent as effectiveTalent } from './legacy';
import { spanEndYears } from './era';
import { scoreV2Ai } from './scoringV2';
import { positionCompetenceScore } from './positionCompetence';
import { computeSpacing } from './spacing';
import { computeDefensiveTalent } from './defensiveTalent';
import { usageForSpan } from './usageLookup';
import { structuredRotation } from './structuredRoster';

// Role players at ~75 TAL at every position (the first fillers were 83-85 at PG but 65-66 at PF and C, so a big looked
// like a far bigger upgrade than a guard).
const FILLER_NAMES: [string, Position][] = [
  // ~O 66 / D 60 at every position, so no star replaces a stronger or weaker stand-in than another (Curry swapped out
  // Terry Porter's O 85, Durant Mikal Bridges' O 58).
  ['Darrell Armstrong', 'PG'], ['Hersey Hawkins', 'SG'], ['Clifford Robinson', 'SF'], ['Toni Kukoč', 'PF'], ['Jack Sikma', 'C'],
  ['Terrell Brandon', 'PG'], ['Dan Majerle', 'SG'], ['Otto Porter Jr.', 'SF'], ['Paul Millsap', 'PF'], ['Arvydas Sabonis', 'C'],
];
const best = (n: string) => draftPool.filter((p) => p.playerName === n).sort((a, b) => effectiveTalent(b) - effectiveTalent(a))[0];
let fillers: PlayerSpan[] | null = null;
const getFillers = () => (fillers ??= FILLER_NAMES.map(([n]) => best(n)).filter(Boolean));
const TARGET: Record<Position, number> = { PG: 2, SG: 2, SF: 2, PF: 1.5, C: 1.5 };

/** The roster made nine with neutral role players, each at the position the team is thinnest at. */
export function fillToNine(team: PlayerSpan[], size = 9): PlayerSpan[] {
  const out = [...team];
  const names = new Set(out.map((p) => normalizePlayerName(p.playerName)));
  const pool = getFillers().filter((f) => !names.has(normalizePlayerName(f.playerName)));
  while (out.length < size && pool.length) {
    const count = (pos: Position) => out.filter((p) => p.primaryPosition === pos).length / TARGET[pos];
    pool.sort((a, b) => count(a.primaryPosition) - count(b.primaryPosition));
    out.push(pool.shift()!);
  }
  return out;
}

/** 2026-12-17 (the ideal fives: every team's first five picks were a five): how many of the five starting spots
 * these players can fill (competence 0.6+), as a maximum matching. */
const SLOTS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
export function coveredSlots(players: PlayerSpan[]): number {
  const fit = players.map((p) => SLOTS.map((sl) => positionCompetenceScore(p, sl) >= 0.6));
  let best = 0;
  const go = (i: number, used: number, n: number) => {
    if (n + (players.length - i) <= best) return;
    if (i === players.length) { best = Math.max(best, n); return; }
    go(i + 1, used, n);
    for (let sl = 0; sl < 5; sl++) if (fit[i][sl] && !(used & (1 << sl))) go(i + 1, used | (1 << sl), n + 1);
  };
  go(0, 0, 0);
  return best;
}
const AI_V2_FIVE = (envVar('AI_V2_FIVE') ?? '1') === '1';
/**
 * 2026-12-17 (`AI_V2_ROLES`, the user's 16 ideal fives as the rule book — not a template, only the combinations none of them
 * has): the starters (the first five picks) may not hold two perimeter creators (PG/SG at 0.28+ usage), a third player at
 * 0.29+, three non-shooters (spacing under 40), two perimeter non-shooters, a non-shooting big beside a perimeter non-shooter
 * and no shooter to spare, or two perimeter defenders under 40; the fifth must leave the five an anchor (a big at D 70+).
 */
const AI_V2_ROLES = (envVar('AI_V2_ROLES') ?? '1') === '1';
const usgOf = (p: PlayerSpan) => usageForSpan(p)?.usgPct ?? 0.1 + 0.01 * p.fga;
const isBigP = (p: PlayerSpan) => p.primaryPosition === 'PF' || p.primaryPosition === 'C';
const isGuard = (p: PlayerSpan) => p.primaryPosition === 'PG' || p.primaryPosition === 'SG';
export function startersBroken(five: PlayerSpan[]): boolean {
  if (five.filter((p) => isGuard(p) && usgOf(p) >= 0.28).length >= 2) return true;
  if ([...five].map(usgOf).sort((a, b) => b - a)[2] >= 0.29) return true;
  const ns = five.filter((p) => computeSpacing(p) < 40);
  if (ns.length >= 3) return true;
  if (ns.filter((p) => !isBigP(p)).length >= 2) return true;
  if (five.filter((p) => !isBigP(p) && computeDefensiveTalent(p) < 40).length >= 2) return true;
  if (five.length === 5 && Math.max(0, ...five.filter(isBigP).map(computeDefensiveTalent)) < 70) return true;
  return false;
}
const AI_V2_POOL = Number(envVar('AI_V2_POOL') ?? '40');
const AI_V2_PLAN = (envVar('AI_V2_PLAN') ?? '1') === '1';
const PLAN_TOP = 6, OTHERS_POOL = 25;
// 2026-12-17 (seed 55: Jordan at #18, Bird at #29 — every team put the star off for a rarer piece): a pick may be put off for
// the plan only when the candidate taken instead is within `AI_V2_DEFER` of the best value now.
const DEFER = Number(envVar('AI_V2_DEFER') ?? '0.4');
/**
 * 2026-12-17 (the ideal-fives draft with the user): one value — the nine's score — and three habits the user drafted by.
 *  - Every window of a candidate is weighed, not just his highest-TAL one (Jrue 2020-22 over 2017-19, George 2018-20,
 *    Horford 2021-23: the role in the five, not the card, decides).
 *  - `between` (the rosters picking before this team's next turn, in order): their picks are forecast with the same value,
 *    and the pick is the one whose PAIR with the best player still there next turn is worth most — take now what will be
 *    gone (a shooting big, an anchor), leave what nobody ahead needs (D15: Horford now, the point guard later).
 */
export function pickV2(
  roster: PlayerSpan[], available: PlayerSpan[], legal: (p: PlayerSpan) => boolean, scorer: (r: PlayerSpan[]) => number,
  between?: PlayerSpan[][],
  seed = 0,
): PlayerSpan | null {
  const old = (p: PlayerSpan) => Math.max(...spanEndYears(p.spanLabel)) < 1976;
  const key = (p: PlayerSpan) => normalizePlayerName(p.playerName);
  // `AI_V2_JITTER` (measurement only): a fixed per-seed, per-player nudge so different seeds give different drafts.
  const J = Number(envVar('AI_V2_JITTER') ?? '0');
  const jit = (p: PlayerSpan) => { if (!J) return 0; let h = seed >>> 0; for (const c of p.id) h = Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0; return ((h % 1000) / 1000 - 0.5) * J; };
  const value0 = envVar('SCORE_V2') === '1' ? (r: PlayerSpan[]) => scoreV2Ai({ id: 'ai-v2', name: '', draftSlot: 0, isHuman: false, roster: r, rotation: structuredRotation(r) } as never) : scorer;
  const value = (r: PlayerSpan[]) => value0(r) + (J ? r.reduce((a, p) => a + jit(p), 0) : 0);
  const byTal = [...available].sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
  const okFor = (r: PlayerSpan[]) => { const hasOld = r.some(old); return (p: PlayerSpan) => !(old(p) && hasOld); };
  // The pool's names: the best `AI_V2_POOL` legal names by their best window; every legal window of each.
  const mine = okFor(roster);
  const names: string[] = [];
  for (const p of byTal) { if (names.length >= AI_V2_POOL) break; if (legal(p) && mine(p) && !names.includes(key(p))) names.push(key(p)); }
  const nameSet = new Set(names);
  // The first five picks must still be able to make a five: after this pick, the open starting spots fit in the picks left.
  const fiveOk = (p: PlayerSpan) => !AI_V2_FIVE || roster.length >= 5 || 5 - coveredSlots([...roster, p]) <= 5 - (roster.length + 1);
  const cands0 = byTal.filter((p) => nameSet.has(key(p)) && legal(p) && mine(p));
  const cands1 = cands0.some(fiveOk) ? cands0.filter(fiveOk) : cands0;
  const rolesOk = (p: PlayerSpan) => !AI_V2_ROLES || roster.length >= 5 || !startersBroken([...roster, p]);
  const cands = cands1.some(rolesOk) ? cands1.filter(rolesOk) : cands1;
  const scored = cands.map((p) => ({ p, v: value(fillToNine([...roster, p])) })).sort((a, b) => b.v - a.v);
  if (!scored.length) return null;
  let top = scored[0].p, topV = scored[0].v;
  if (AI_V2_PLAN && between && between.length && roster.length < 8) {
    // Forecast the picks ahead: each team takes its best by the same value from the board's top names.
    const gone = new Set<string>();
    for (const r of between) {
      const ok = okFor(r);
      let best: PlayerSpan | null = null, bv = -Infinity, seen = new Set<string>();
      for (const p of byTal) {
        if (seen.size >= OTHERS_POOL) break;
        if (gone.has(key(p)) || seen.has(key(p)) || !ok(p)) continue;
        seen.add(key(p));
        const v = value(fillToNine([...r, p]));
        if (v > bv) { bv = v; best = p; }
      }
      if (best) gone.add(key(best));
    }
    // My best pair: a candidate now and the best survivor next turn.
    const firsts = scored.filter((x, i, a) => a.findIndex((y) => key(y.p) === key(x.p)) === i).filter((x) => x.v >= scored[0].v - DEFER).slice(0, PLAN_TOP);
    let bestPair = -Infinity;
    for (const { p } of firsts) {
      const r1 = [...roster, p];
      const ok = okFor(r1);
      let b2 = -Infinity, seen = new Set<string>();
      for (const q of cands) {
        if (seen.size >= OTHERS_POOL) break;
        if (key(q) === key(p) || gone.has(key(q)) || !ok(q)) continue;
        seen.add(key(q) + q.spanLabel);
        b2 = Math.max(b2, value(fillToNine([...r1, q])));
      }
      if (b2 > bestPair) { bestPair = b2; top = p; topV = b2; }
    }
  }
  if (envVar('AI_V2_DBG')) console.log(`[v2] ${roster.map((p) => p.playerName).join(', ')} -> ${top?.playerName} ${top?.spanLabel} ${topV.toFixed(2)}`);
  return top;
}
