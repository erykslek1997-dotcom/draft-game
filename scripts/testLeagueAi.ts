/**
 * The leagues (2026-12-25): every franchise has a GM, the rivals draft legal tens, the top league drafts far better than
 * the first, the page's sliced search makes the same picks as the worker's, the fast rating still follows the real one, and
 * only your own first try at a board counts on the ladder. The Mini Draft's and the Duel's fives the same. Run: `npx tsx scripts/testLeagueAi.ts` (~30 s).
 */
import assert from 'node:assert/strict';
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
const { createDraft, currentTeamIndex, leaguePickSteps, resolveAiPickIfNeeded, resolveAutoPick } = await import('../src/engine/draft');
const { aiRotation, finalizeAiRoster } = await import('../src/engine/finalizeAiRoster');
const { forgetLeaguePlans, fullRating, quickRating } = await import('../src/engine/leagueAi');
const { LEAGUES } = await import('../src/engine/leagues');
const { scoreTeam } = await import('../src/engine/scoring');
const { createQuickDraft, createQuickMultiplayerDraft, finalizeQuickRotation, inQuickLeague, quickLeaguePickSteps, resolveQuickAiPickIfNeeded, resolveQuickAutoPick } = await import('../src/engine/quickDraft');
const { fullFiveRating, quickFiveRating } = await import('../src/engine/leagueAi');
const { FRANCHISES } = await import('../src/data/franchises');
const { GMS, LEAN_TEXT } = await import('../src/data/gms');
const { myStand, recordDraft, careerResults, ladderResults } = await import('../src/online/career');
const { moveOf, TO_GO_UP } = await import('../src/online/ladder');
const { openFiles, scoutFiles } = await import('../src/online/scouting');

for (const f of FRANCHISES) {
  const gm = GMS[f.code];
  assert.ok(gm?.alias && gm.says, `${f.code} has a GM`);
  assert.ok(gm.leans.length === 2 && gm.leans[0][1] >= gm.leans[1][1] && gm.leans.every(([l]) => LEAN_TEXT[l]), `${f.code}'s leans, biggest first`);
}
assert.equal(new Set(FRANCHISES.map((f) => GMS[f.code].alias)).size, FRANCHISES.length, 'no two GMs share a name');
assert.equal(LEAGUES.length, TO_GO_UP.length + 1);
LEAGUES.forEach((l, i) => i && assert.ok(l.byName < LEAGUES[i - 1].byName && l.steps > LEAGUES[i - 1].steps, `${l.name} is harder than ${LEAGUES[i - 1].name}`));

assert.equal(createDraft(false, undefined, undefined, 5, undefined, { day: '2026-12-25', cap: 120, rule: { kind: 'open' } as never }, 10).league, undefined, 'a daily never has a league');

const cap = 135;
function run(league: number, seed: number) {
  let s = createDraft(false, undefined, undefined, seed, undefined, undefined, league);
  while (!s.complete) {
    const next = s.teams[currentTeamIndex(s)].isHuman ? resolveAutoPick(s) : resolveAiPickIfNeeded(s);
    assert.ok(next && next !== s, `league ${league}: pick ${s.history.length + 1} was made`);
    s = next;
  }
  const rivals = s.teams.filter((t) => !t.isHuman);
  for (const t of rivals) {
    assert.equal(t.roster.length, 10);
    assert.ok(t.roster.reduce((a, p) => a + p.fga, 0) <= cap + 1e-6, `${t.name} is under the cap`);
    for (const p of t.roster) assert.equal(t.roster.filter((x) => x.primaryPosition === p.primaryPosition).length, 2, `${t.name}: two at every position`);
  }
  assert.equal(new Set(s.teams.flatMap((t) => t.roster.map((p) => p.playerName))).size, 160, 'nobody is drafted twice');
  const ratings = rivals.map((t) => { const roster = finalizeAiRoster(t, cap); return scoreTeam({ ...t, roster, rotation: aiRotation(roster) }).overallExact; }).sort((a, b) => a - b);
  return { s, rivals, median: ratings[7], low: ratings[0] };
}
const first = run(1, 31), top = run(10, 31);
console.log(`rivals' median: ${first.median.toFixed(1)} in ${LEAGUES[0].name}, ${top.median.toFixed(1)} in ${LEAGUES[9].name} (weakest ${top.low.toFixed(1)})`);
assert.ok(top.median > first.median + 3 && top.low > first.low + 3, 'the top league drafts far better than the first');
assert.ok(top.median >= 84 && top.low >= 74, 'nobody is easy in the top league');

// The page without a worker: the same picks in slices.
let a = createDraft(false, undefined, undefined, 12, undefined, undefined, 5);
const picks = (sliced: boolean) => {
  a = createDraft(false, undefined, undefined, 12, undefined, undefined, 5);
  forgetLeaguePlans();
  for (let k = 0; k < 24; k++) {
    if (a.teams[currentTeamIndex(a)].isHuman || !sliced) { a = (a.teams[currentTeamIndex(a)].isHuman ? resolveAutoPick(a) : resolveAiPickIfNeeded(a))!; continue; }
    const steps = leaguePickSteps(a);
    let r = steps.next();
    while (!r.done) r = steps.next();
    assert.ok(r.value);
    a = r.value;
    assert.equal(a.league, 5);
  }
  return a.history.map((h) => h.playerId).join();
};
assert.equal(picks(true), picks(false), 'sliced and straight searches agree');

// The linear stand-in the search leans on: it must still order rosters the way the rating does.
const tens = [...first.rivals, ...top.rivals].map((t) => t.roster);
const q = tens.map(quickRating), f = tens.map(fullRating);
const mean = (x: number[]) => x.reduce((p, c) => p + c, 0) / x.length;
const mq = mean(q), mf = mean(f);
const r2 = q.reduce((s, x, i) => s + (x - mq) * (f[i] - mf), 0) ** 2 / (q.reduce((s, x) => s + (x - mq) ** 2, 0) * f.reduce((s, x) => s + (x - mf) ** 2, 0));
console.log(`fast rating against the real one: R² ${r2.toFixed(2)}`);
assert.ok(r2 > 0.85, 'the fast rating has drifted: refit with scripts/fitLeagueAi.ts');

// The Mini Draft: legal fives with every position filled, the top league far better, the same picks sliced or straight, the
// dailies' and rooms' rivals as they were; the Duel plays from its own small board.
const POS = 'PG SG SF PF C'.split(' ');
function five(league: number | undefined, seed: number, duel = false, sliced = false) {
  let s = inQuickLeague(duel ? createQuickMultiplayerDraft(seed, 0, 2, 70) : createQuickDraft(undefined, seed), league);
  while (!s.complete) {
    const mine = s.teams[s.round % 2 === 0 ? s.pickInRound : s.teams.length - 1 - s.pickInRound].isHuman;
    let next = mine ? resolveQuickAutoPick(s) : resolveQuickAiPickIfNeeded(s);
    if (sliced && !mine) { forgetLeaguePlans(); const it = quickLeaguePickSteps(s); let r = it.next(); while (!r.done) r = it.next(); next = r.value; }
    if (sliced && mine) forgetLeaguePlans();
    assert.ok(next && next !== s, `Mini league ${league}: pick ${s.history.length + 1} was made`);
    s = next;
  }
  const rivals = s.teams.filter((t) => !t.isHuman);
  for (const t of league ? rivals : []) {
    assert.deepEqual(t.roster.map((p) => p.primaryPosition).sort(), [...POS].sort(), `${t.name}: one at every position`);
    assert.ok(t.roster.reduce((c, p) => c + p.fga, 0) <= 70.001 && new Set(t.roster.map((p) => p.playerName)).size === 5, `${t.name}: under the cap`);
    if (duel) assert.ok(t.roster.every((p) => s.pool!.has(p.id)), 'from the Duel’s board');
  }
  return { s, rivals: rivals.map((t) => finalizeQuickRotation(t).roster) };
}
const mid = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
const low5 = [1, 2].flatMap((x) => five(1, x).rivals), top5 = [1, 2].flatMap((x) => five(10, x).rivals);
console.log(`Mini rivals' median: ${mid(low5.map(fullFiveRating)).toFixed(1)} in High School, ${mid(top5.map(fullFiveRating)).toFixed(1)} in Hall of Fame`);
assert.ok(mid(top5.map(fullFiveRating)) > mid(low5.map(fullFiveRating)) + 3, 'the top league drafts far better fives');
const fq = [...low5, ...top5].map(quickFiveRating), ff = [...low5, ...top5].map(fullFiveRating);
const err = Math.sqrt(fq.reduce((a, x, i) => a + (x - ff[i]) ** 2, 0) / fq.length);
console.log(`fast five against the real one: off by ${err.toFixed(1)}`);
assert.ok(err < 2.5, 'the fast five has drifted: refit with scripts/fitLeagueAi.ts --five');
const pair = (l: number) => mid(Array.from({ length: 30 }, (_, x) => fullFiveRating(five(l, x + 1, true).rivals[0])));
const [weak, strong] = [pair(1), pair(10)];
console.log(`the Machine: ${weak.toFixed(1)} in High School, ${strong.toFixed(1)} in Hall of Fame`);
assert.ok(strong > weak + 8, 'the Machine is far better in the top league');
const plain = five(undefined, 3).s, was = (() => { let s = createQuickDraft(undefined, 3); while (!s.complete) s = resolveQuickAutoPick(s)!; return s; })();
assert.deepEqual(plain.history, was.history, 'no league, the same rivals as ever');
assert.deepEqual(five(6, 4, true, true).s.history, five(6, 4, true, true).s.history, 'the same board drafts the same way');

// The ladder in this browser: the first result of a board counts, a rematch or a friend's board doesn't.
const base = { mode: 'alltime' as const, daily: false, field: 16, overall: 88 };
recordDraft({ id: 'x:1', place: 2, league: 1, ...base });
assert.deepEqual([myStand().league, myStand().points], [1, 32]);
recordDraft({ id: 'x:1', place: 1, title: true, ...base });
assert.equal(careerResults().length, 1);
assert.equal(myStand().points, 32, 'a rematch changes nothing');
recordDraft({ id: 'x:2', place: 1, ...base });
assert.equal(myStand().points, 32, 'a friend’s board changes nothing');
recordDraft({ id: 'x:1', place: 2, title: true, league: 1, ...base });
assert.deepEqual([myStand().league, myStand().points], [1, 57], 'the ring adds to the draft it was won with');
recordDraft({ id: 'x:3', place: 6, league: 1, ...base });
assert.equal(myStand().league, 2);
assert.equal(moveOf(ladderResults(), 'x:3')!.gain, 10);

recordDraft({ ...base, id: 'm:1', mode: 'mini', place: 1, league: 2 });
assert.equal(moveOf(ladderResults(), 'm:1')!.gain, 20, 'a Mini Draft moves you half as far');
recordDraft({ ...base, id: 'm:2', mode: 'mini', daily: true, place: 1 });
assert.equal(ladderResults().length, 3, 'a daily changes nothing');

assert.equal(openFiles('d1', [{ code: 'SCR', above: true }, { code: 'BOI', above: false }]), 2);
assert.equal(openFiles('d1', [{ code: 'SCR', above: true }]), 0, 'a draft opens files once');
assert.equal(openFiles('d2', [{ code: 'SCR', above: false }]), 0);
assert.deepEqual(scoutFiles().SCR, [2, 1]);
console.log('PASS: leagues, GMs, ladder and scouting files');
