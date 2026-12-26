/**
 * The match with a plan: what was played never changes, a time-out stops the game where it was called, nobody takes more of them than the
 * league allows, five different men are always on the floor, the minutes add up, and no line of text has a hole in it.
 * `npx tsx scripts/testPlanGame.ts [matches]`
 */
import { happened } from '../src/broadcast/highlights';
import { attackFit, attackSeen, changes, defenseFit, defenseSeen, everybody, hurtsLine, looseFact, looseIn, planLog, playLine, playsHow, reportOf, signalsOf, stopsWhat, stretchLine, teamNumbers, theirMen, whenOf, wherePhrase } from '../src/components/planWords';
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
for (let g = Number(process.argv[3] ?? 0); g < n + Number(process.argv[3] ?? 0); g++) {
  const m = dealMatch(`test-${g}`), rng = mulberry32(hashSeed(`test-moves-${g}`)), any = <T,>(l: readonly T[]) => l[Math.floor(rng() * l.length)], men = everybody(m), u = usualOf(m, 2), moves: Move[] = [];
  ok('sixteen different men', men.size === 16);
  for (const t of m.teams) {
    menOf(t.five).forEach((p) => ok('where he scores from adds up', Math.abs(Object.values(whereFrom(p)).reduce((a, b) => a + b, 0) - 1) < 1e-9 && Object.values(whereFrom(p)).every((v) => v >= 0)));
    word('report', menOf(t.five).map(wherePhrase));
  }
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
    // the one sentence under the floor: about every play, and about any minutes nobody watched
    const says = (where: string, x: { text: string; more?: string }) => (word(where, [x.text, ...(x.more === undefined ? [] : [x.more])]), ok(`fits: ${where}`, x.text.length <= 72 && (x.more ?? '').length <= 72, `${x.text} / ${x.more}`), x.text.length > longest.length && (longest = x.text));
    for (let i = p.from; i < p.to; i++) {
      const w = happened(now.live!, i);
      if (w) says('a play', playLine(now.live!, w, p.plans, men, looseIn(p)));
    }
    const mid = Math.floor((p.from + p.to) / 2), news = signalsOf(m, now, now.parts.length - 1, 'XYZ');
    says('a stretch', stretchLine(now.live!, p.from - 1, mid, [], reportOf(m, now, p.plans[0], u, p.from, mid + 1), new Set()));
    says('a stretch', stretchLine(now.live!, p.from - 1, p.to - 1, news, null, new Set()));
    word('a weak man on a shooter', looseIn(p).map((x) => x && looseFact(x)));
    if (looseIn(p)[1]) loose++;
    says('who hurts you', hurtsLine(m, now, u));
    DEFENSES.forEach((d) => word('fit', [defenseFit(p.fives[0], p.fives[1], d, p.plans[0].stop).who]));
    ATTACKS.forEach((a) => word('fit', [attackFit(p.fives[0], p.fives[1], a, p.plans[0].star, p.plans[0].hunt).who]));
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
if (bad) throw new Error(`${bad} of ${checks} checks failed`);
console.log(`✓ ${n} matches with a plan: ${checks} checks, ${stops} time-outs, ${drawn} last shots drawn up; a weak man on one of their shooters in ${Math.round((100 * loose) / looks)}% of the parts; the longest sentence: "${longest}"`);
