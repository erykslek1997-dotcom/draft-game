// 2026-12-17 (`AI_V2`, the user: "proste i logiczne AI" — start over, keep what is worth keeping): one rule. Every legal
// candidate is valued by the team score of a FULL nine — the roster, the candidate, and neutral role players filling the
// open spots by position — so a pair is never judged by a half-empty roster. The best value is the pick. No plans, no
// overrides after the fact: when a pick is wrong, the valuation is what gets fixed.
import { envVar } from './env';
import type { PlayerSpan, Position } from '../data/schema';
import { draftPool } from '../data/draftPool';
import { normalizePlayerName } from '../data/schema';
import { effectiveTalent } from './grades';
import { spanEndYears } from './era';
import { scoreV2Ai } from './scoringV2';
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

const AI_V2_POOL = 40;
export function pickV2(
  roster: PlayerSpan[], available: PlayerSpan[], legal: (p: PlayerSpan) => boolean, scorer: (r: PlayerSpan[]) => number,
): PlayerSpan | null {
  const old = (p: PlayerSpan) => Math.max(...spanEndYears(p.spanLabel)) < 1976;
  const hasOld = roster.some(old);
  const seen = new Set<string>();
  const cands = [...available].sort((a, b) => effectiveTalent(b) - effectiveTalent(a))
    .filter((p) => legal(p) && !(old(p) && hasOld))
    .filter((p) => { const k = normalizePlayerName(p.playerName); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, AI_V2_POOL);
  let top: PlayerSpan | null = null, topV = -Infinity;
  // With the new team score on (`SCORE_V2`), the AI values a nine on its own weights (`V2_AI_WEIGHTS`), not the table's.
  const value = envVar('SCORE_V2') === '1' ? (r: PlayerSpan[]) => scoreV2Ai({ id: 'ai-v2', name: '', draftSlot: 0, isHuman: false, roster: r, rotation: structuredRotation(r) } as never) : scorer;
  for (const p of cands) { const v = value(fillToNine([...roster, p])); if (v > topV) { topV = v; top = p; } }
  if (envVar('AI_V2_DBG')) console.log(`[v2] ${roster.map((p) => p.playerName).join(', ')} -> ${top?.playerName} ${topV.toFixed(2)}`);
  return top;
}
