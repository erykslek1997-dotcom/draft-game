/**
 * The leagues (2026-12-25): every franchise has a GM, the rivals draft legal tens, the top league drafts far better than
 * the first, the page's sliced search makes the same picks as the worker's, the fast rating still follows the real one, and
 * only your own first try at a board counts on the ladder. Run: `npx tsx scripts/testLeagueAi.ts` (~30 s).
 */
import assert from 'node:assert/strict';
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
const { createDraft, currentTeamIndex, leaguePickSteps, resolveAiPickIfNeeded, resolveAutoPick } = await import('../src/engine/draft');
const { aiRotation, finalizeAiRoster } = await import('../src/engine/finalizeAiRoster');
const { forgetLeaguePlans, fullRating, quickRating } = await import('../src/engine/leagueAi');
const { LEAGUES } = await import('../src/engine/leagues');
const { scoreTeam } = await import('../src/engine/scoring');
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
assert.ok(top.median > first.median + 5, 'the top league drafts far better than the first');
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

assert.equal(openFiles('d1', [{ code: 'SCR', above: true }, { code: 'BOI', above: false }]), 2);
assert.equal(openFiles('d1', [{ code: 'SCR', above: true }]), 0, 'a draft opens files once');
assert.equal(openFiles('d2', [{ code: 'SCR', above: false }]), 0);
assert.deepEqual(scoutFiles().SCR, [2, 1]);
console.log('PASS: leagues, GMs, ladder and scouting files');
