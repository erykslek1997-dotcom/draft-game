import type { Position } from '../src/data/schema';
import { dailyDraftDay, MINI_ONE_FROM } from '../src/dailyDraftDay';
import { dailyRuleBlocks } from '../src/engine/dailyDraft';
import { STARTER_SLOTS, totalFga } from '../src/engine/positions';
import { primeOf } from '../src/engine/prime';
import {
  availablePlayers, createQuickDraft, createQuickMultiplayerDraft, currentTeamIndex, finalizeQuickRotation, fiveSoFar, isQuickPickLegal, makeQuickPick, onePerPosition,
  quickPickBlockReason, quickPickBudget, resolveQuickAutoPick, type QuickDraftState,
} from '../src/engine/quickDraft';

/**
 * 2026-12-30 (the user: "tak, dodaj limit w Mini Draft"): one player at a position in the Mini Draft, its daily (from
 * `MINI_ONE_FROM`) and its rooms; the Duel keeps its free five. The player here picks in ways that lead into corners:
 * centers first, the dearest first, the cheapest first, at random. `testMiniOnePerPosition.ts [days]`.
 */
let failed = 0;
const check = (ok: unknown, message: string) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}: ${message}`); };
const at = (roster: { primaryPosition: string }[], pos: Position) => roster.filter((p) => p.primaryPosition === pos).length;
const HANDS = ['bigs', 'dear', 'cheap', 'random'] as const;

function play(start: QuickDraftState, hand: (typeof HANDS)[number], onPick?: (s: QuickDraftState, legal: ReturnType<typeof availablePlayers>) => void): QuickDraftState | null {
  let s = start, r = (start.seed % 9973) + 1;
  while (!s.complete) {
    const team = s.teams[currentTeamIndex(s)];
    if (!team.isHuman) { const next = resolveQuickAutoPick(s); if (!next || next === s) return null; s = next; continue; }
    const legal = availablePlayers(s).filter((p) => isQuickPickLegal(s, p.id));
    if (!legal.length) return null;
    onPick?.(s, legal);
    const by = (f: (p: (typeof legal)[number]) => number) => legal.reduce((a, b) => (f(b) > f(a) ? b : a));
    r = (r * 48271) % 2147483647;
    s = makeQuickPick(s, (hand === 'bigs' ? by((p) => (p.primaryPosition === 'C' ? 1000 : 0) + primeOf(p)) : hand === 'dear' ? by((p) => p.fga) : hand === 'cheap' ? by((p) => -p.fga) : legal[r % legal.length]).id);
  }
  return s;
}
const you = (s: QuickDraftState) => s.teams.find((t) => t.isHuman)!;
const oneEach = (roster: { primaryPosition: string }[]) => STARTER_SLOTS.every((pos) => at(roster, pos) === 1);

// The regular Mini Draft and a room of 16.
for (const [name, make] of [['Mini Draft', (n: number) => createQuickDraft(undefined, 7000 + n)], ['a room of 16', (n: number) => createQuickMultiplayerDraft(8000 + n, n % 16)]] as const) {
  let bad = 0, n = 0, over = 0, moved = 0, tooDear = 0;
  for (let i = 0; i < 5; i++) for (const hand of HANDS) {
    const s = play(make(i), hand, (st, legal) => { const max = quickPickBudget(st).maxThisPick; if (Math.max(...legal.map((p) => p.fga)) > max + 0.11) tooDear++; });
    n++;
    if (!s || !s.teams.every((t) => oneEach(t.roster))) { bad++; continue; }
    if (s.teams.some((t) => totalFga(t.roster.map((p) => p.fga)) > s.capLimit + 1e-9)) over++;
    for (const t of s.teams) for (const pos of STARTER_SLOTS) if (t.roster.find((p) => p.id === finalizeQuickRotation(t).rotation!.slots[pos][0]?.playerId)?.primaryPosition !== pos) moved++;
  }
  check(!bad && !over, `${name}: ${n} drafts, every five has one at a position and fits the cap (${bad} uneven, ${over} over)`);
  check(!tooDear, `${name}: nobody can be drafted over the price the bar shows (${tooDear})`);
  // The best-five search may still swap two who play each other's spot better: rare, and the five stays whole.
  check(moved <= n * 16 * 5 * 0.01, `${name}: everybody plays his own position (${moved} of ${n * 80} moved)`);
}

// The second center is refused, and says why.
{
  let s = createQuickDraft(undefined, 7001);
  s = { ...s, teams: s.teams.map((t, i) => ({ ...t, isHuman: i === currentTeamIndex(s) })) };
  const [a, b] = availablePlayers(s).filter((p) => p.primaryPosition === 'C' && p.fga < 12);
  const team = { ...s, teams: s.teams.map((t) => (t.isHuman ? { ...t, roster: [a] } : t)) };
  check(!isQuickPickLegal(team, b.id) && quickPickBlockReason(team, b.id) === 'position', 'with one center a second is refused for his position');
}

// The Duel and the dailies before the date keep their rules.
check(!onePerPosition(createQuickMultiplayerDraft(5, 0, 2)), 'the Duel keeps its free five');
check(!onePerPosition(createQuickDraft(undefined, 1, dailyDraftDay('mini', '2026-12-30'))) && onePerPosition(createQuickDraft(undefined, 1, dailyDraftDay('mini', MINI_ONE_FROM))), `the Mini daily has it from ${MINI_ONE_FROM}`);

// Dailies: the draft always finishes, and a second at a position comes only when nobody is left for the open ones.
{
  const days = Number(process.argv[2] ?? 60);
  let n = 0, stuck = 0, over = 0, early = 0, cpu = 0, rule = 0;
  const doubled = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const d = new Date(2026, 11, 31 + i), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, day = dailyDraftDay('mini', key);
    const hand = HANDS[i % 4];
    const s = play(createQuickDraft(undefined, day.seed, day), hand, (st, legal) => {
      const held = legal.map((p) => at(you(st).roster, p.primaryPosition));
      if (Math.max(...held) > 0 && Math.min(...held) < Math.max(...held)) early++;
    });
    n++;
    if (!s) { stuck++; console.log('stuck', key, day.title, hand); continue; }
    if (totalFga(you(s).roster.map((p) => p.fga)) > day.cap + 1e-9) { over++; console.log('over', key, day.title, hand); }
    if (!s.teams.filter((t) => !t.isHuman).every((t) => oneEach(t.roster))) cpu++;
    if (!you(s).roster.every((p, k) => !dailyRuleBlocks(day.rule, p, you(s).roster.slice(0, k)))) rule++;
    if (!oneEach(you(s).roster)) doubled.set(day.title, (doubled.get(day.title) ?? 0) + 1);
    if (Object.keys(fiveSoFar(you(s).roster)).length !== 5) early += 100;
  }
  check(!stuck && !over && !rule, `${n} Mini dailies: every draft finishes under the cap and by the day's rule (${stuck} stuck, ${over} over, ${rule} against the rule)`);
  check(!cpu, `the CPU has one at a position in every one of them (${cpu} not)`);
  check(!early, `a second at a position comes only when nobody is left for the open spots (${early} early)`);
  console.log('days with a second at a position:', [...doubled].map(([t, k]) => `${t} ${k}`).join(', ') || 'none');
}
if (failed) process.exit(1);
console.log('\nMini, one at a position: all passed.');
