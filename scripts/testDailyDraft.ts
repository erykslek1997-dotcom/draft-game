import { ROSTER_SIZE } from '../src/engine/rosterConstants';
import { dailyDraftDay, type DailyRule } from '../src/dailyDraftDay';
import { dailyRuleBlocks, isMvpTier, windowYears } from '../src/engine/dailyDraft';

const windowEnd = (label: string) => windowYears(label)[1];
import { peakDraftPool } from '../src/engine/peakDraftPool';
import { autoFinishQuickDraft, createQuickDraft, finalizeQuickRotation, isQuickPickLegal, quickDailyAlternative, quickPickBlockReason } from '../src/engine/quickDraft';
import { bestPrimaryAssignment } from '../src/engine/rotation';
import { totalFga } from '../src/engine/positions';
import { autoFinishDraft, availablePlayers, createDraft, dailyAlternative, draftBombSpan, draftCapLimit, isBombTurn, isPickLegal, makeBombPick, pickBlockReason, pickBudget } from '../src/engine/draft';
import { optimizeSpans } from '../src/engine/spanOptimizer';

/**
 * The daily drafts (2026-10-16, dailyDraftDay.ts / engine/dailyDraft.ts): a day reads the same for
 * everyone; Sunday is open; Mini caps stay in the range the CPU handles (65–80); each rule keeps
 * the right players from you and none from the CPU; and a whole day's draft finishes — every team
 * under the day's cap, your five clean of the rule.
 */
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`PASS: ${message}`);
}

const dayKey = (i: number) => {
  const d = new Date(2026, 9, 1 + i);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// The day itself.
check(JSON.stringify(dailyDraftDay('mini', '2026-10-16')) === JSON.stringify(dailyDraftDay('mini', '2026-10-16')), 'the same day reads the same');
check(dailyDraftDay('mini', '2026-10-16').seed !== dailyDraftDay('alltime', '2026-10-16').seed, 'Mini and All-Time have their own draft that day');
const year = Array.from({ length: 364 }, (_, i) => dailyDraftDay('mini', dayKey(i)));
check(year.filter((d) => new Date(d.day + 'T12:00').getDay() === 0).every((d) => d.rule.kind === 'open'), 'every Sunday is an open day');
check(year.every((d) => d.cap >= 65 && d.cap <= 80), 'Mini caps stay within 65–80');
const kinds = (k: DailyRule['kind']) => year.filter((d) => d.rule.kind === k).length;
console.log(`a year of Mini days: team ${kinds('team')}, era ${kinds('era')}, stars ${kinds('stars')}, theme ${kinds('theme')}, mates ${kinds('mates')}, open ${kinds('open')}`);
// 2026-12-02: from 2026-12-03 themes and "teammates of" days join the mix, so the old rules are rarer.
check(kinds('team') > 50 && kinds('era') > 25 && kinds('stars') > 25 && kinds('theme') > 40 && kinds('mates') > 15, 'every rule shows up through the year');
check(dailyDraftDay('mini', '2026-12-02').rule.kind !== 'theme' && dailyDraftDay('mini', '2026-12-02').rule.kind !== 'mates', 'days before 2026-12-03 keep the old rules');

// The rules.
const span = (name: string, label: string) => ({ ...peakDraftPool.find((s) => s.playerName === name)!, spanLabel: label });
const kobe = span('Kobe Bryant', '2007-09');
const jordan = span('Michael Jordan', '1990-92');
const duncan = span('Tim Duncan', '2001-03');
check(dailyRuleBlocks({ kind: 'team', code: 'LAL', name: 'Lakers' }, kobe, []), 'a Lakers day keeps Kobe from you');
check(!dailyRuleBlocks({ kind: 'team', code: 'LAL', name: 'Lakers' }, duncan, []), '... and not Duncan');
// The era rule reads the career (2026-11-12): Duncan's 2001-03 is out on a no-90s day (he played
// from 1997-98), Curry's never.
const curry = span('Stephen Curry', '2015-17');
check(dailyRuleBlocks({ kind: 'era', decade: 1990 }, jordan, []) && dailyRuleBlocks({ kind: 'era', decade: 1990 }, duncan, []) && !dailyRuleBlocks({ kind: 'era', decade: 1990 }, curry, []), 'a no-90s day keeps Jordan and Duncan 2001-03 from you, not Curry');
check(dailyRuleBlocks({ kind: 'era', decade: 2000 }, kobe, []) && dailyRuleBlocks({ kind: 'era', decade: 2000 }, span('Kobe Bryant', '2011-13'), []), 'a no-2000s day keeps every Kobe window from you');
check(isMvpTier(kobe) && isMvpTier(duncan), 'Kobe and Duncan are MVP-tier');
check(!dailyRuleBlocks({ kind: 'stars', max: 1 }, kobe, []) && dailyRuleBlocks({ kind: 'stars', max: 1 }, kobe, [duncan]), 'one MVP-tier is fine, a second is not');

// The draft: the rule binds you, not the CPU.
const lakersDay = { cap: 70, rule: { kind: 'team', code: 'LAL', name: 'Lakers' } as DailyRule };
let state = createQuickDraft(undefined, 4242, lakersDay);
const kobePeak = peakDraftPool.find((s) => s.playerName === 'Kobe Bryant')!;
check(state.capLimit === 70, "the draft takes the day's cap");
// The first pick belongs to team 0 — make that the human for this check.
state = { ...state, teams: state.teams.map((t, i) => ({ ...t, isHuman: i === 0 })) };
check(!isQuickPickLegal(state, kobePeak.id) && quickPickBlockReason(state, kobePeak.id) === 'rule', 'on your pick, Kobe is blocked by the rule');
const cpuOnClock = { ...state, teams: state.teams.map((t) => ({ ...t, isHuman: false })) };
check(isQuickPickLegal(cpuOnClock, kobePeak.id), 'a CPU team may still take him');
check(quickDailyAlternative(state, kobePeak.id) === null, 'a franchise block covers his whole career: no other years');

// A rule that rules out his best years leaves you his others (the user, 2026-10-16).
const duncanPeak = peakDraftPool.find((s) => s.playerName === 'Tim Duncan')!;
let stars = createQuickDraft(undefined, 4242, { cap: 80, rule: { kind: 'stars', max: 1 } });
stars = { ...stars, teams: stars.teams.map((t, i) => ({ ...t, isHuman: i === 0, roster: i === 0 ? [duncanPeak] : t.roster })) };
const kobeOther = quickDailyAlternative(stars, kobePeak.id);
check(kobeOther !== null && !isMvpTier(kobeOther) && kobeOther.playerName === 'Kobe Bryant', `with Duncan on the team, Kobe is there in years below MVP tier (${kobeOther?.spanLabel})`);
check(isQuickPickLegal(stars, kobeOther!.id), '... and you can draft him in them');
const hakeemPeak = peakDraftPool.find((s) => s.playerName === 'Hakeem Olajuwon')!;
const no90s = { ...createQuickDraft(undefined, 4242, { cap: 80, rule: { kind: 'era', decade: 1990 } }) };
const hakeemOther = quickDailyAlternative({ ...no90s, teams: no90s.teams.map((t, i) => ({ ...t, isHuman: i === 0 })) }, hakeemPeak.id);
// A decade rule keeps the whole career out (2026-11-12): no 80s Olajuwon on a no-90s day.
check(hakeemOther === null, `on a no-90s day, Olajuwon is out in every window (${hakeemOther?.spanLabel})`);

// Whole days, every kind of rule: complete, under the cap, your five clean.
let teams = 0;
let holes = 0;
for (let i = 0; i < 14; i++) {
  const day = dailyDraftDay('mini', dayKey(i));
  const done = autoFinishQuickDraft(createQuickDraft(undefined, day.seed, day));
  check(done.complete, `${day.day} (${day.cap} caps, ${day.title}): the draft finishes`);
  check(done.teams.every((t) => t.roster.length === 5 && totalFga(t.roster.map((p) => p.fga)) <= day.cap + 1e-9), `${day.day}: every team has five under ${day.cap} caps`);
  const you = done.teams.find((t) => t.isHuman)!;
  check(you.roster.every((p, k) => !dailyRuleBlocks(day.rule, p, you.roster.slice(0, k))), `${day.day}: your five keeps to the rule`);
  for (const t of done.teams.map(finalizeQuickRotation)) {
    teams++;
    if (Object.keys(bestPrimaryAssignment(t.roster).assignment).length < 5) holes++;
  }
}
console.log(`fives that cannot cover all five positions: ${holes} of ${teams}`);
check(holes / teams <= 0.06, 'at most a few fives leave a position open (the CPU at caps 65+)');

// The All-Time daily: the same engine rules on the nine-man draft.
const allTimeYear = Array.from({ length: 364 }, (_, i) => dailyDraftDay('alltime', dayKey(i)));
check(allTimeYear.every((d) => d.cap >= 105 && d.cap <= 125), 'All-Time caps stay within 105–125 (+15 with the ten-man roster)');
// 2026-11-26: the regular cap is 110 since #373 (120 since 2026-12-03, 135 since 2026-12-04); the day's cap is checked at 105 so the two differ.
const atLakers = createDraft(false, undefined, undefined, 4242, undefined, { day: '2026-10-03', cap: 105, rule: { kind: 'team', code: 'LAL', name: 'Lakers' } });
check(draftCapLimit(atLakers) === 105 && draftCapLimit(createDraft(false, undefined, undefined, 4242)) === 135, "the All-Time draft takes the day's cap; a regular one keeps 135");
const humanFirst = { ...atLakers, teams: atLakers.teams.map((t, i) => ({ ...t, isHuman: i === 0 })) };
check(!isPickLegal(humanFirst, kobePeak.id) && pickBlockReason(humanFirst, kobePeak.id) === 'rule', 'All-Time: on your pick, Kobe is blocked on a Lakers day');
check(isPickLegal({ ...humanFirst, teams: humanFirst.teams.map((t) => ({ ...t, isHuman: false })) }, kobePeak.id), '... and a CPU team may still take him');
check(dailyAlternative(humanFirst, kobePeak.id) === null, '... in no other years either');
const atNo90s = createDraft(false, undefined, undefined, 4242, undefined, { day: '2026-10-05', cap: 90, rule: { kind: 'era', decade: 1990 } });
const hakeemAt = dailyAlternative({ ...atNo90s, teams: atNo90s.teams.map((t, i) => ({ ...t, isHuman: i === 0 })) }, hakeemPeak.id);
check(hakeemAt === null, `All-Time: on a no-90s day, Olajuwon is out in every window (${hakeemAt?.spanLabel})`);

// Whole All-Time days, one of each rule: complete, every team under the cap (the CPU's spans
// re-fitted as the game does after the draft), your ten clean of the rule.
for (const key of ['2026-10-02', '2026-10-05', '2026-10-08', '2026-10-11']) {
  const day = dailyDraftDay('alltime', key);
  const started = Date.now();
  const done = autoFinishDraft(createDraft(false, undefined, undefined, day.seed, undefined, day));
  check(done.complete, `${day.day} (${day.cap} caps, ${day.title}): the All-Time draft finishes (${((Date.now() - started) / 1000).toFixed(0)}s)`);
  const over = done.teams.filter((t) => totalFga((t.isHuman ? t.roster : optimizeSpans(t.roster, day.cap)).map((p) => p.fga)) > day.cap + 1e-9);
  check(over.length === 0, `${day.day}: every team fits under ${day.cap} caps`);
  const you = done.teams.find((t) => t.isHuman)!;
  check(you.roster.length === ROSTER_SIZE && you.roster.every((p, k) => !dailyRuleBlocks(day.rule, p, you.roster.slice(0, k))), `${day.day}: your ten keep to the rule`);
}

// The Bomb daily (2026-10-16, the user: "osobne daily"): a hidden player joins you in rounds 5-8,
// his caps and slot set aside from the first pick; the CPU never gets him.
const bombYear = Array.from({ length: 364 }, (_, i) => dailyDraftDay('bomb', dayKey(i)));
check(bombYear.every((d) => d.bomb && d.bomb.round >= 5 && d.bomb.round <= 8 && d.cap >= 105 && d.cap <= 125), 'Bomb days: rounds 5-8, All-Time caps');
const gemShare = bombYear.filter((d) => d.bomb!.gem).length / bombYear.length;
check(gemShare > 0.1 && gemShare < 0.3, `a gem about one day in five (${(gemShare * 100).toFixed(0)}%)`);
check(dailyDraftDay('bomb', '2026-10-16').seed !== dailyDraftDay('alltime', '2026-10-16').seed, 'the Bomb daily is its own draft');
for (const key of ['2026-10-16', '2026-10-17']) {
  const day = dailyDraftDay('bomb', key);
  const start = createDraft(false, undefined, undefined, day.seed, undefined, day);
  const bomb = draftBombSpan(start)!;
  check(!availablePlayers(start).some((p) => p.playerName === bomb.playerName), `${key}: the Bomb (${day.bomb!.gem ? 'gem' : 'role player'}) is off the board from the start`);
  const human = start.teams.find((t) => t.isHuman)!;
  const budget = pickBudget(start, human);
  check(Math.abs(budget.capLeft - (day.cap - bomb.fga)) < 0.06 && budget.slotsLeft === ROSTER_SIZE - 1, `${key}: his ${bomb.fga} caps and his slot are set aside (${budget.capLeft} left, ${budget.slotsLeft} picks)`);
  const done = autoFinishDraft(start);
  const you = done.teams.find((t) => t.isHuman)!;
  check(done.complete && you.roster.length === ROSTER_SIZE && you.roster[day.bomb!.round - 1]?.id === bomb.id, `${key}: he joins you in round ${day.bomb!.round}`);
  check(done.teams.filter((t) => !t.isHuman).every((t) => !t.roster.some((p) => p.playerName === bomb.playerName)), `${key}: no CPU team has him`);
  check(totalFga(you.roster.map((p) => p.fga)) <= day.cap + 1e-9, `${key}: your ten, the Bomb included, fit under ${day.cap} caps`);
}
// On your Bomb turn the pick is his, nothing else.
{
  const day = dailyDraftDay('bomb', '2026-10-16');
  let s = createDraft(false, undefined, undefined, day.seed, undefined, day);
  while (!isBombTurn(s)) s = autoFinishDraft(s, 1);
  check(availablePlayers(s).every((p) => !isPickLegal(s, p.id)), 'on the Bomb turn no one else can be drafted');
  const after = makeBombPick(s);
  check(after.teams.find((t) => t.isHuman)!.roster.some((p) => p.id === draftBombSpan(s)!.id) && !isBombTurn(after), '... and makeBombPick puts him on your team');
}
