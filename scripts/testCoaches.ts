/**
 * A game between two coaches (src/engine/coaches.ts): whole games with four kinds of coach on your bench, and what has to hold at every
 * stop. Usage: npx tsx scripts/testCoaches.ts [nights] [from]
 */
import { attackName, changes, defenseName, endsOf, everybody, lastHint, reply, scouting, shout, threat, whyAttack, whyDefense } from '../src/components/coachWords';
import { fiveNow, finishers, hisAttack, hisDefense, hisLast, isOut, lastThree, linesOf, menOf, OUTS, tableOf, worthOf, yourAttacks, yourDefenses, type Night, type Table } from '../src/engine/coaches';
import { dealNight, HABIT } from '../src/engine/coachDeal';
import { headToHeadMargin, LAST } from '../src/engine/liveGame';
import { playNight, type Who } from './simCoaches';

let bad = 0, stops = 0, lasts = 0, outs = 0;
const ok = (v: unknown, what: string) => {
  if (v) return;
  bad++;
  if (bad < 30) console.log(`✗ ${what}`);
};
const sum = (o: Record<string, { pts: number }>) => Object.values(o).reduce((v, l) => v + l.pts, 0);
const odd = /undefined|NaN|null|\[object/;
function look(n: Night, t: Table, at: string) {
  const men = everybody(n);
  ok(t.score[0] === sum(t.lines[0]) && t.score[1] === sum(t.lines[1]), `${at}: the men have as many points as the board`);
  ok(t.outs.every((v) => v >= 0 && v <= OUTS), `${at}: time-outs between 0 and ${OUTS}`);
  for (const s of [0, 1] as const) ok(Object.values(t.energy[s]).every((v) => v >= 0 && v <= 100), `${at}: energy from 0 to 100`);
  if (t.phase === 'plan') {
    stops++;
    const five = fiveNow(n, t, 0), his = hisAttack(n, t, five), d = yourDefenses(n, t, five), a = yourAttacks(n, t, five), able = n.clubs[0].men.filter((p) => !isOut(t, 0, p.id)).length;
    ok(new Set(menOf(five)).size === 5 && new Set(menOf(his.five)).size === 5, `${at}: five different men`);
    ok(able < 5 || !menOf(five).some((p) => isOut(t, 0, p.id)), `${at}: nobody plays with six fouls`);
    for (const l of [d, a]) ok(l.length === 3 && new Set(l.map((x) => JSON.stringify(x))).size === 3, `${at}: three different answers, got ${JSON.stringify(l)}`);
    ok(his.attack.kind !== 'go' || menOf(his.five).some((p) => p.id === his.attack.id), `${at}: his man is on the floor`);
    const words = [shout(his.attack, men), threat(n, t, five), attackName(his.attack, men), changes(n.clubs[0].five, five) ?? ''];
    for (const x of d) words.push(defenseName(x, men), ...Object.values(whyDefense(n, t, five, x)));
    for (const x of a) {
      const h = hisDefense(n, t, five, x);
      ok(JSON.stringify(h) === JSON.stringify(hisDefense(n, t, five, x)), `${at}: he answers the same thing twice`);
      words.push(attackName(x, men), ...Object.values(whyAttack(n, t, five, x)), reply(h, men), defenseName(h, men));
    }
    for (const w of words) ok(!odd.test(w), `${at}: "${w}"`);
  }
  if (t.phase === 'last') {
    lasts++;
    const l = lastThree(n, t), ids = l.map((p) => p.id);
    ok(new Set(ids).size === 3 && ids.includes(hisLast(n, t)), `${at}: three men, and he means one of them`);
    ok(ids.every((id) => menOf(finishers(n, t)[t.ball]).some((p) => p.id === id)), `${at}: the three are on the floor`);
    ok(t.clock.left <= LAST.seconds && Math.abs(t.score[0] - t.score[1]) <= LAST.close, `${at}: trip by trip only at the end of a close game (${t.clock.left} left, ${t.score})`);
    ok(!odd.test(lastHint(n.clubs[1].code, t.ball)), `${at}: the hint`);
  }
}
const nights = Number(process.argv[2] ?? 3), from = Number(process.argv[3] ?? 0);
for (let i = from; i < from + nights; i++) {
  const n = dealNight(`test-${i}`, i % 2 ? HABIT.hard : HABIT.easy), who = (['good', 'blind', 'bad', 'plain'] as Who[])[i % 4], at = `night ${i} (${who})`;
  ok(Math.abs(headToHeadMargin(n.clubs[0].five, n.clubs[1].five)) <= 1.5, `${at}: two even teams`);
  ok(Object.values(scouting(n.clubs[1].code)).every((x) => !odd.test(x)), `${at}: the scouting report`);
  const seen: Table[] = [], { moves, t } = playNight(n, who, (x) => (seen.push(x), look(n, x, `${at}, stop ${seen.length}`)));
  look(n, t, `${at}, the end`);
  ok(t.phase === 'over' && t.score[0] !== t.score[1], `${at}: somebody wins`);
  ok(moves.length >= 8 && moves.length < 45, `${at}: ${moves.length} calls`);
  // the past stays: what was played before a call is the same after it
  for (let k = 1; k < seen.length; k++) {
    const a = seen[k - 1], b = seen[k];
    if (a.live && b.played.length > a.played.length) ok(a.live.moments.every((m, x) => b.live!.moments[x]?.score.join() === m.score.join() && b.live!.moments[x]?.play?.text === m.play?.text), `${at}: the past changed at stop ${k + 1}`);
  }
  let end = 0;
  for (const p of t.played) {
    ok(p.from === end && p.to > p.from, `${at}: the parts follow one another`);
    end = p.to;
    const e = endsOf(t, p);
    ok(e.points[0] === p.score[0] && e.points[1] === p.score[1], `${at}: the points of a part`);
    if (p.kind === 'plan') ok(Math.abs(e.trips[0] - e.trips[1]) <= 3, `${at}: both sides have as many trips (${e.trips})`);
    if (p.kind === 'last') ok(menOf(p.plans[p.ball!].five).some((x) => x.id === p.pick), `${at}: the man of the trip`);
  }
  ok(end === t.live!.moments.length, `${at}: every moment belongs to a part`);
  const minutes = linesOf(t.live).map((l) => Object.values(l).reduce((v, x) => v + x.min, 0)), long = 240 + 25 * (t.live!.quarters[0].length - 4);
  ok(minutes.every((v) => Math.abs(v - long) < 3), `${at}: ${minutes.map((v) => v.toFixed(0))} minutes, should be ${long}`);
  ok(worthOf(n, t).every((x) => Number.isFinite(x.points)), `${at}: what the calls were worth`);
  // a time-out ends the part right there, and what was played stays
  const k = moves.findIndex((m) => m.kind === 'plan'), one = tableOf(n, moves.slice(0, k + 1)), p = one.played[0], cut = one.live!.moments[Math.floor((p.from + p.to) / 2)].trip! + 1, two = tableOf(n, [...moves.slice(0, k + 1), { kind: 'timeout', trip: cut }]);
  if (two !== one && one.why !== 'him') {
    outs++;
    const last = two.live!.moments[two.live!.moments.length - 1];
    ok(two.outs[0] === OUTS - 1 && two.why === 'you' && two.trip === cut && last.trip! < cut, `${at}: a time-out before trip ${cut}, it stopped at ${two.trip}`);
    ok(two.live!.moments.every((m, x) => one.live!.moments[x].score.join() === m.score.join()), `${at}: a time-out changed what had happened`);
  }
}
console.log(bad ? `testCoaches: ${bad} ✗` : `testCoaches: ${nights} nights, ${stops} stops, ${lasts} last trips, ${outs} time-outs, all fine`);
process.exit(bad ? 1 : 0);
