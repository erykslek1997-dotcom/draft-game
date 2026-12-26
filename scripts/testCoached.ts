/** The match you coach (engine/courtside.ts): the rules hold over whole games, and a stretch that was played never changes. Usage: npx tsx scripts/testCoached.ts [nights] */
import { answer, hisCall, isOut, linesOf, menOf, PLAIN, SCHEMES, STOPS, STYLES, tableOf, restedFive, worthOf, type Call } from '../src/engine/courtside';
import { dealNight } from '../src/engine/courtsideDeal';
import { headToHeadMargin } from '../src/engine/liveGame';

const nights = Number(process.argv[2] ?? 8);
let bad = 0;
const check = (ok: boolean, what: string) => {
  if (ok) return;
  bad++;
  console.log('✗', what);
};
for (let i = 0; i < nights; i++) {
  const n = dealNight(`test-${i}`, 1), at = (k: number) => `night ${i}, stop ${k}`;
  check(Math.abs(headToHeadMargin(n.clubs[0].five, n.clubs[1].five)) <= 1.5, `night ${i}: the teams are not even`);
  check(new Set(n.clubs.flatMap((c) => c.men.map((p) => p.playerName))).size === 16, `night ${i}: somebody plays twice`);
  let calls: Call[] = [], t = tableOf(n, calls);
  const seen: string[] = [];
  while (t.at < STOPS) {
    const five = restedFive(n.clubs[0], t, 0, n.clubs[0].five), his = menOf(hisCall(n, t).five);
    check(new Set(menOf(five).map((p) => p.id)).size === 5 && new Set(his.map((p) => p.id)).size === 5, `${at(t.at)}: not five men`);
    check(!menOf(five).some((p) => isOut(t, 0, p.id)) && !his.some((p) => isOut(t, 1, p.id)), `${at(t.at)}: a man with six fouls plays`);
    const wild = { five, tactics: { ...PLAIN, style: STYLES[(i + t.at) % 5], scheme: SCHEMES[(i + t.at) % 3], go: menOf(five)[t.at % 5].id, double: his[(t.at + i) % 5].id } };
    calls = [...calls, i % 2 ? answer(n, t, 0, 1) : wild];
    t = tableOf(n, calls);
    // what was played before is still there, moment for moment
    const before = t.played.slice(0, -1).map((p) => p.score.join('–')).join(' ');
    check(before === seen.join(' '), `${at(t.at)}: an old stretch changed`);
    seen.push(t.played[t.at - 1].score.join('–'));
    check([0, 1].every((s) => Object.values(t.energy[s]).every((e) => e >= 0 && e <= 100)), `${at(t.at)}: energy out of 0–100`);
  }
  const quarters = t.live!.quarters[0].length, want = 240 + 25 * (quarters - 4), lines = linesOf(t.live);
  for (const s of [0, 1]) {
    const l = Object.values(lines[s]);
    check(Math.abs(l.reduce((v, x) => v + x.min, 0) - want) < 2, `night ${i}: the minutes do not add up to ${want}`);
    check(l.reduce((v, x) => v + x.pts, 0) === t.score[s], `night ${i}: the box score and the score differ`);
    check(l.every((x) => x.pf <= 6 && Object.values(x).every(Number.isFinite)), `night ${i}: a broken line in the box score`);
  }
  check(t.score[0] !== t.score[1], `night ${i}: a draw`);
  check(worthOf(n, t).every((x) => Number.isFinite(x.points) && Math.abs(x.points) < 40), `night ${i}: a call worth nonsense`);
}
{
  // sitting gives legs back, standing takes them
  const n = dealNight('test-legs', 1), t = tableOf(n, [{ five: n.clubs[0].five, tactics: PLAIN }]), sat = n.clubs[0].men[7].id, stood = menOf(n.clubs[0].five)[0].id;
  check(t.energy[0][stood] < 100 && t.energy[0][sat] === 100, 'legs: four minutes cost nothing');
}
console.log(bad ? `${bad} problems` : `✓ the match you coach: ${nights} nights, ${nights * STOPS} stretches`);
process.exit(bad ? 1 : 0);
