/**
 * The match with a plan: what was played never changes, a time-out stops the game where it was called, nobody takes more of them than the
 * league allows, five different men are always on the floor, the minutes add up, and no line of text has a hole in it.
 * `npx tsx scripts/testPlanGame.ts [matches]`
 */
import { happened } from '../src/broadcast/highlights';
import { actorOf, attackSeen, changes, defenseSeen, everybody, factOf, hurtsLine, looseFact, looseIn, planLog, playLine, playsHow, quarterLine, reportOf, signalsOf, stopsWhat, teamNumbers, tell, theirMen, whenOf } from '../src/components/planWords';
import { manOf, shownOf, tableOf, targetsOf, threatsOf, type Call } from '../src/components/planMan';
import { place, tripOf } from '../src/components/planFloor';
import { Sim } from '../src/components/planMoves';
import { shotsOf } from '../src/components/planShots';
import { talkAttack, talkDefense, type Talk } from '../src/components/planTalk';
import { dealMatch } from '../src/engine/planDeal';
import { ATTACKS, DEFENSES, drawsUp, fiveNow, isOut, menOf, OUTS, outsLeft, stateOf, usualOf, whereFrom, type Move, type State } from '../src/engine/planGame';
import { hashSeed, mulberry32 } from '../src/engine/rng';

const n = Number(process.argv[2] ?? 6);
let bad = 0, checks = 0, stops = 0, drawn = 0, loose = 0, looks = 0, longest = '';
const ok = (what: string, v: boolean, more = '') => {
  checks++;
  if (!v && bad++ < 12) console.error(`✗ ${what} ${more}`);
};
const word = (where: string, l: (string | null | undefined)[]) => l.forEach((x) => x !== null && ok(`words: ${where}`, !!x && !/undefined|NaN|null|\[object/.test(x), String(x)));
/** What a plan gives and costs: whole sentences, no man twice in one of them, short enough for a tile and for two lines under it. */
const talk = (where: string, t: Talk) => {
  word(`the plan ${where}`, [t.own, t.up, t.down]);
  ok(`the plan ${where} fits`, t.own.length <= 76 && t.up.length <= 125 && t.down.length <= 125, `${t.own} / ${t.up} / ${t.down}`);
  ok(`the plan ${where} reads well`, [t.own, t.up, t.down].every((x) => /^[A-Z0-9].*\.$/.test(x) && !/ {2}|\.\.|\band \.|(\b[A-Z][\w'-]+) and \1\b/.test(x)), `${t.own} / ${t.up} / ${t.down}`);
};
const misses: number[] = [];
for (let g = Number(process.argv[3] ?? 0); g < n + Number(process.argv[3] ?? 0); g++) {
  const m = dealMatch(`test-${g}`), rng = mulberry32(hashSeed(`test-moves-${g}`)), any = <T,>(l: readonly T[]) => l[Math.floor(rng() * l.length)], men = everybody(m), u = usualOf(m, 2), moves: Move[] = [];
  ok('sixteen different men', men.size === 16);
  for (const t of m.teams) {
    menOf(t.five).forEach((p) => ok('where he scores from adds up', Math.abs(Object.values(whereFrom(p)).reduce((a, b) => a + b, 0) - 1) < 1e-9 && Object.values(whereFrom(p)).every((v) => v >= 0)));
    // the panel of his page: with any of the five on him and any call it is a whole night, and the numbers go where the choice sends them
    for (const p of t.men) {
      const x = tableOf(m, p)!, s = x.side, who = p.playerName, calls: (Call | null)[] = [null, ...(s ? (['paint', 'threes', 'star', 'breaks'] as const) : (['star', 'inside', 'threes', 'hunt'] as const))];
      const sane = (y: ReturnType<typeof shownOf>, more: string) => {
        const { now: a } = y, l = [a.pts, a.fga, a.tpa, a.rim, a.inRim, a.inMid, a.inThree, ...a.to, ...y.mates.flatMap((k) => [k.from, k.more])];
        ok('the panel has numbers', l.every(Number.isFinite) && a.pts > 1 && a.pts < 75, `${who} ${more} ${l.map((v) => v.toFixed(1))}`);
        ok('his shots add up', a.tpa + a.rim <= a.fga + 1e-6 && a.inRim <= a.rim + 1e-6 && a.inThree <= a.tpa + 1e-6 && a.inMid <= a.fga - a.tpa - a.rim + 1e-6 && a.pts >= 2 * (a.inRim + a.inMid) + 3 * a.inThree - 0.02, `${who} ${more}`);
        ok('four teammates, and no pass to himself', y.mates.length === 4 && y.mates.every((k) => k.p !== p && k.from >= 0) && a.to[x.men[s].indexOf(p)] === 0, `${who} ${more}`);
      };
      for (const c of calls) sane(shownOf(x, p, null, c), String(c));
      for (const d of x.men[1 - s]) {
        const y = shownOf(x, p, d, null);
        sane(y, d.playerName);
        ok('the one you chose has him', y.by === d && (y.left === null) === (shownOf(x, p, null, null).by === d) && y.left?.p !== p, `${who} ${d.playerName}`);
      }
      ok('nothing changes when nothing is chosen', Math.abs(shownOf(x, p, null, null).now.pts - shownOf(x, p, null, null).was.pts) < 1e-9, who);
      ok('two men on him cost him points', !s || shownOf(x, p, null, 'star').now.pts < shownOf(x, p, null, null).now.pts, who);
      ok('he gets more when the ball goes through him', !!s || shownOf(x, p, null, 'star').now.pts > shownOf(x, p, null, null).now.pts, who);
      ok('he guards one of theirs', x.men[1 - s].includes(manOf(x, p)) && shownOf(x, manOf(x, p), p, 'hunt').now.pts > shownOf(x, manOf(x, p), p, null).now.pts, who);
    }
  }
  // what the report says of a man's night is what the usual nights look like, less the minutes he sits
  const w = usualOf(m), off = [...threatsOf(m).map((x, i) => x.pts - 0.92 * w.lines[1][menOf(m.teams[1].five)[i].id].pts), ...targetsOf(m).map((x) => x.pts - 0.92 * w.lines[0][x.p.id].pts)];
  misses.push(...off.map(Math.abs));
  word('numbers', Object.values(teamNumbers(u, 1, menOf(m.teams[1].five))).map(String));
  let t = stateOf(m, moves), tried = 0;
  const look = (was: State, now: State) => {
    looks++;
    const p = now.parts[now.parts.length - 1], l = now.live!.moments;
    now.parts.forEach((x, i) => ok('the parts follow each other', x.from === (i ? now.parts[i - 1].to : 0)));
    ok('the last part ends where the game is', p.to === l.length);
    // an empty part would never let go of the screen
    ok('something is played in every part', p.to > p.from, `match ${g}, ${now.phase} at Q${now.clock.quarter + 1} ${now.clock.left}, trip ${now.trip}`);
    p.fives.forEach((f, s) => {
      ok('five different men', new Set(menOf(f).map((x) => x.id)).size === 5);
      const able = m.teams[s].men.filter((x) => !isOut(was, s as 0 | 1, x.id)).length;
      if (able >= 5) ok('nobody plays on with six fouls', menOf(f).every((x) => !isOut(was, s as 0 | 1, x.id)));
    });
    word('signals', signalsOf(m, now, now.parts.length - 1, 'XYZ').map((s) => s.text));
    const r = reportOf(m, now, p.plans[0], u, 0, l.length), q = reportOf(m, now, p.plans[0], u, p.from, l.length);
    word('the plan at work', [...r.defense, ...r.attack, ...q.defense, ...q.attack].flatMap((x) => [x.what, x.today, x.usually]));
    word('their men', theirMen(m, now, u).map((x) => `${x.line.fgm}/${x.line.fga} ${x.usually ? x.usually.fga : '·'}`));
    word('his plan', [defenseSeen(p.plans[1], men), attackSeen(p.plans[1], men), stopsWhat(p.plans[1], men), playsHow(p.plans[1], men), changes(m.teams[0].five, p.fives[0])]);
    // the sentence on top of the list: about every play, and about every quarter
    const says = (where: string, x: { text: string; more?: string }) => (word(where, [x.text, ...(x.more === undefined ? [] : [x.more])]), ok(`fits: ${where}`, x.text.length <= 72 && (x.more ?? '').length <= 72, `${x.text} / ${x.more}`), x.text.length > longest.length && (longest = x.text));
    for (let i = p.from; i < p.to; i++) {
      const w = happened(now.live!, i);
      if (w) says('a play', playLine(now.live!, w, p.plans, men, looseIn(p)));
    }
    for (let i = p.from; i < p.to; i++) {
      const x = tell(l[i].play!.text), who = actorOf(now.live!, i), f = factOf(now.live!, i);
      ok('every play has its man', who >= 0, l[i].play!.text);
      ok('the list says who and what', !!x.text && !/ — |\(|\)|undefined|NaN/.test(`${x.text} ${x.more ?? ''} ${f}`) && x.text.length <= 72 && f.length <= 60, `${l[i].play!.text} → ${x.text} / ${f}`);
    }
    const q0 = l[l.length - 1].quarter;
    says('a quarter', quarterLine(now.live!, q0, reportOf(m, now, p.plans[0], u, p.from, l.length)));
    says('a quarter', quarterLine(now.live!, 0, null));
    // the dots on the small floor are the box score
    const shots = shotsOf(now.live!, m.seed);
    for (const s of [0, 1] as const) {
      const box = Object.values(now.lines[s]).reduce((v, x) => [v[0] + x.fga, v[1] + x.fgm, v[2] + x.tpa, v[3] + x.tpm], [0, 0, 0, 0]), mine = shots.filter((x) => x.side === s), deep = mine.filter((x) => x.zone === 'three');
      ok('every shot has its dot', box.join() === [mine.length, mine.filter((x) => x.made).length, deep.length, deep.filter((x) => x.made).length].join(), box.join());
    }
    ok('the dots are on the floor, threes behind the line', shots.every((x) => Math.abs(x.x) < 25 && x.y > -5.25 && x.y < 30 && (Math.hypot(x.x, x.y) > 23.75 || (Math.abs(x.x) > 22 && x.y < 9)) === (x.zone === 'three')));
    // the men on the floor: ten different ones, and he who shoots is where his dot will be
    const sim = new Sim(m.seed);
    let last: ReturnType<typeof tripOf> = null;
    for (let i = p.from; i < p.to; i++) {
      const x = tripOf(now.live!, now.parts, shots, i), shot = x?.shots[x.shots.length - 1];
      ok('ten men on the floor', !!x && x.men.every((five) => new Set(five).size === 5 && !five.includes(-1)) && new Set(x.guard).size === 5 && !x.guard.includes(-1), l[i].play!.text);
      if (!x) continue;
      const long = Math.max(3, Math.min(24, i ? l[i - 1].left - l[i].left : 14)), go = long - (shot ? { rim: 0.4, mid: 0.75, three: 1 }[shot.zone] : 0);
      sim.start(x, long, last);
      let quick = 0;
      for (let s = 0.1; s < go; s += 0.1) {
        const was = sim.men.flat().map((o) => [...o.at]);
        sim.step(s);
        sim.men.flat().forEach((o, k) => (quick = Math.max(quick, Math.hypot(o.at[0] - was[k][0], o.at[1] - was[k][1]) / 0.1)));
      }
      sim.step(go);
      ok('nobody runs faster than a man can', quick < 32, `${l[i].play!.text}: ${quick.toFixed(0)} feet a second`);
      if (shot && !x.line && x.lost === null && long > 9) {
        const at = sim.men[x.off][shot.seat].at, dot = place(x.off, shot.x, shot.y);
        // after a miss they got back he may still be on his way
        ok('he shoots from where his dot is', Math.hypot(at[0] - dot[0], at[1] - dot[1]) < (x.shots.length > 1 ? 6 : 3.5), `${l[i].play!.text}, ${x.how} in ${long.toFixed(1)} s: ${at.map(Math.round)} and ${dot.map(Math.round)}`);
      }
      sim.step(long);
      ok('everybody stays on the floor', sim.men.flat().every((o) => o.at[0] >= -1 && o.at[0] <= 95 && o.at[1] >= 0 && o.at[1] <= 50) && sim.ball().at.every(Number.isFinite), l[i].play!.text);
      last = x;
    }
    word('a weak man on a shooter', looseIn(p).map((x) => x && looseFact(x)));
    if (looseIn(p)[1]) loose++;
    says('who hurts you', hurtsLine(m, now, u));
    DEFENSES.forEach((d) => talk(d, talkDefense(p.fives[0], p.fives[1], d, p.plans[0].stop)));
    ATTACKS.forEach((a) => talk(a, talkAttack(p.fives[0], p.fives[1], a, p.plans[0].star, p.plans[0].hunt)));
  };
  for (let guard = 0; t.phase !== 'over' && guard < 120; guard++) {
    const was = t;
    if (t.phase === 'on') {
      moves.push({ kind: 'on' });
      t = stateOf(m, moves);
      look(was, t);
      const p = t.parts[t.parts.length - 1], l = t.live!.moments, close = l.findIndex((x, k) => k >= p.from && k < p.to - 1 && x.quarter >= 3 && x.left <= 38 && Math.abs(x.score[0] - x.score[1]) <= 3), i = close >= 0 ? close : p.from + Math.floor(rng() * (p.to - p.from)), at = { quarter: l[i].quarter, left: l[i].left }, left = outsLeft(was.stops, 0, at);
      if (rng() < 0.3 || (at.quarter >= 3 && at.left < 60)) {
        const before = JSON.stringify(l.slice(0, i + 1)), full = [...moves, { kind: 'timeout', trip: l[i].trip! + 1 } as Move], s = stateOf(m, full);
        tried++;
        if (left < 1) ok('no time-out without one left', s === t);
        else if (s.stops !== t.stops) {
          stops++;
          ok('what was played stays as it was', JSON.stringify(s.live!.moments.slice(0, i + 1)) === before, (() => {
            const k = l.findIndex((x, j) => JSON.stringify(x) !== JSON.stringify(s.live!.moments[j]));
            return `match ${g}, at ${i} of ${p.from}-${p.to}, moment ${k} of trip ${l[k]?.trip}: "${l[k]?.play?.text}" ${l[k]?.score} ${l[k]?.left} became "${s.live!.moments[k]?.play?.text}" ${s.live!.moments[k]?.score} ${s.live!.moments[k]?.left} (${s.live!.moments.length} moments, called after trip ${l[i].trip})`;
          })());
// a foul on purpose needs no coach: the free throws come first
          ok('the game stops where he called it', s.phase === 'stop' && s.live!.moments.every((x) => x.trip! <= l[i].trip! || !x.play || /on purpose|stop the clock/.test(x.play.text)), `${s.phase}, match ${g}, after trip ${l[i].trip}`);
          ok('one time-out fewer', s.stops.filter((x) => !x.side).length === was.stops.filter((x) => !x.side).length + 1);
          moves.push(full[full.length - 1]);
          t = s;
        }
      }
      continue;
    }
    const five = t.parts.length ? fiveNow(m, t, 0) : m.teams[0].five, draw = drawsUp(t);
    const plan = { defense: any(DEFENSES), attack: any(ATTACKS), stop: any(menOf(m.teams[1].five)).id, star: any(menOf(five)).id, hunt: any(menOf(m.teams[1].five)).id };
    if (draw) drawn++;
    moves.push({ kind: 'plan', plan, ...(draw ? { last: any(menOf(t.ball ? fiveNow(m, t, 1) : five)).id } : {}) });
    t = stateOf(m, moves);
    const had = was.live?.moments.length ?? 0;
    if (had) ok('a new plan does not touch what was played', JSON.stringify(t.live!.moments.slice(0, had)) === JSON.stringify(was.live!.moments));
    look(was, t);
  }
  ok('the game ends', t.phase === 'over', t.phase);
  ok('somebody wins', t.score[0] !== t.score[1]);
  const periods = t.live!.quarters[0].length;
  for (const s of [0, 1] as const) {
    const l = Object.values(t.lines[s]), own = t.stops.filter((x) => x.side === s), fourth = own.filter((x) => x.at.quarter === 3);
    ok('the minutes add up', Math.abs(l.reduce((v, x) => v + x.min, 0) - 5 * (48 + 5 * (periods - 4))) < 2, `${l.reduce((v, x) => v + x.min, 0)} in ${periods}`);
    ok('the points add up', l.reduce((v, x) => v + x.pts, 0) === t.score[s]);
    ok('seven time-outs', own.filter((x) => x.at.quarter < 4).length <= OUTS.game && fourth.length <= OUTS.fourth && fourth.filter((x) => x.at.left <= OUTS.lateFrom).length <= OUTS.late);
    const log = planLog(t, s);
    ok('the log covers the game', log[0].from === 0 && log[log.length - 1].to === t.live!.moments.length);
    word('log', log.map((x) => whenOf(x.at)));
  }
  ok('the same moves, the same game', JSON.stringify(stateOf({ ...m }, moves).score) === JSON.stringify(t.score));
}
const miss = misses.reduce((a, b) => a + b, 0) / misses.length;
ok('the report’s points are what they score', miss < 3, miss.toFixed(2));
if (bad) throw new Error(`${bad} of ${checks} checks failed`);
console.log(`✓ ${n} matches with a plan: ${checks} checks, the report’s points off by ${miss.toFixed(1)}, ${stops} time-outs, ${drawn} last shots drawn up; a weak man on one of their shooters in ${Math.round((100 * loose) / looks)}% of the parts; the longest sentence: "${longest}"`);
