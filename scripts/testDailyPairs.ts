import { dailyDraftDay, PAIRS_FROM, type DailyDraftMode } from '../src/dailyDraftDay';
import { autoFinishDraft, availablePlayers, createDraft, currentTeamIndex, draftBombSpan, isBombTurn, isPickLegal, makeBombPick, makePick, pickBlockReason, positionFull, resolveAiPickIfNeeded, type DraftState } from '../src/engine/draft';
import { dailyRuleBlocks } from '../src/engine/dailyDraft';
import { pairsAt } from '../src/engine/rotation';
import { STARTER_SLOTS, totalFga } from '../src/engine/positions';
import type { PlayerSpan } from '../src/data/schema';
import { primeOf } from '../src/engine/prime';

/**
 * 2026-12-30 (a player: "in the daily you can take 4 centers"): from `PAIRS_FROM` on the All-Time dailies hold two at a
 * position like the regular draft. The player here goes for centers whenever one is allowed. A day whose rule leaves
 * nobody for a spot (Villains: no shooting guard) lets a third in, and the Bomb can be the third at his own position.
 */
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`PASS: ${message}`);
}
const count = (roster: { primaryPosition: string }[]) => STARTER_SLOTS.map((pos) => roster.filter((p) => p.primaryPosition === pos).length);

/** The whole draft (or `rounds` of it) with a player who wants centers. */
function bigsOnly(mode: DailyDraftMode, day: string, rounds = 10, onPick?: (before: DraftState, legal: PlayerSpan[]) => void): DraftState {
  const d = dailyDraftDay(mode, day);
  let s = createDraft(false, undefined, undefined, d.seed, undefined, d);
  while (!s.complete && s.round < rounds) {
    if (!s.teams[currentTeamIndex(s)].isHuman) {
      const next = resolveAiPickIfNeeded(s);
      if (!next || next === s) throw new Error(`FAIL: ${day}: the CPU has nobody to pick, pick ${s.history.length + 1}`);
      s = next;
    } else if (isBombTurn(s)) s = makeBombPick(s);
    else {
      const legal = availablePlayers(s).filter((p) => isPickLegal(s, p.id)).sort((a, b) => primeOf(b) - primeOf(a));
      if (!legal.length) throw new Error(`FAIL: ${day}: nobody to pick in round ${s.round + 1}`);
      onPick?.(s, legal);
      s = makePick(s, (legal.find((p) => p.primaryPosition === 'C') ?? legal[0]).id);
    }
  }
  return s;
}

const you = (s: DraftState) => s.teams.find((t) => t.isHuman)!.roster;
const under = (s: DraftState, cap: number) => totalFga(you(s).map((p) => p.fga)) <= cap + 1e-9;

// The rule starts on a date, so a day already played keeps its result and the leaderboard check agrees with it.
{
  const before = dailyDraftDay('alltime', '2026-12-30'), from = dailyDraftDay('alltime', PAIRS_FROM);
  const at = (d: typeof before) => {
    const s = createDraft(false, undefined, undefined, d.seed, undefined, d);
    const bigs = availablePlayers(s).filter((p) => p.primaryPosition === 'C').slice(0, 3);
    const teams = s.teams.map((t) => (t.isHuman ? { ...t, roster: bigs.slice(0, 2) } : t));
    return positionFull(teams.find((t) => t.isHuman)!.roster, bigs[2], { ...s, teams });
  };
  check(!at(before) && at(from), `two centers are the most from ${PAIRS_FROM}, the days before keep their rules`);
}

// An open day, start to finish: two at every position, for you and for the CPU.
{
  const day = '2027-01-03', d = dailyDraftDay('alltime', day), s = bigsOnly('alltime', day);
  check(d.rule.kind === 'open' && s.teams.every((t) => count(t.roster).every((n) => n === 2)), `${day} (${d.title}): every team has two at a position`);
  check(under(s, d.cap), `${day}: your ten fit under ${d.cap} caps`);
}

// A day with a rule: the third center is refused, and says why.
{
  const day = PAIRS_FROM, d = dailyDraftDay('alltime', day), s = bigsOnly('alltime', day, 2);
  const mine = { ...s, teams: s.teams.map((t, i) => ({ ...t, isHuman: i === currentTeamIndex(s), roster: i === currentTeamIndex(s) ? you(s) : t.isHuman ? [] : t.roster })) };
  const third = availablePlayers(mine).find((p) => p.primaryPosition === 'C' && !dailyRuleBlocks(d.rule, p, you(mine)) && p.fga < 9)!;
  check(count(you(mine))[4] === 2 && pickBlockReason(mine, third.id) === 'position', `${day} (${d.title}): with two centers, ${third.playerName} is refused for his position`);
}

// Villains has no shooting guard and two point guards: a spot nobody is left for goes to a third at a position, and to a
// fourth only when nobody would be a third.
{
  const day = '2027-01-29', d = dailyDraftDay('alltime', day);
  let early = 0;
  const s = bigsOnly('alltime', day, 10, (before, legal) => {
    const n = count(you(before)), most = Math.max(...legal.map((p) => n[STARTER_SLOTS.indexOf(p.primaryPosition)])), least = Math.min(...legal.map((p) => n[STARTER_SLOTS.indexOf(p.primaryPosition)]));
    if (most >= 2 && least < most) early++;
  });
  check(d.title === 'Villains' && s.complete && you(s).length === 10 && under(s, d.cap), `${day} (${d.title}): the draft still finishes under ${d.cap} caps (${count(you(s)).join('-')})`);
  check(early === 0, `${day}: nobody is a third while a second is there, or a fourth while a third is there`);
  check(s.teams.filter((t) => !t.isHuman).every((t) => count(t.roster).every((n) => n === 2)), `${day}: the CPU, free of the rule, has two at every position`);
  check(STARTER_SLOTS.every((pos) => pairsAt(you(s))[pos].length === 2), `${day}: the third plays an open spot, so all ten have one`);
}

// The Bomb: his position stays a secret, so your own two never stop at one because of him.
{
  const day = '2026-12-31', d = dailyDraftDay('bomb', day), s = bigsOnly('bomb', day), bomb = draftBombSpan(s)!;
  const own = you(s).filter((p) => p.id !== bomb.id);
  check(s.complete && under(s, d.cap) && Math.max(...count(own)) === 2, `${day} (The Bomb, ${bomb.playerName}, ${bomb.primaryPosition}): two of your own at a position at most (${count(own).join('-')})`);
}
console.log('\nDaily pairs: all passed.');
