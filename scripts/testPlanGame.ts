/**
 * The match with a plan: what was played never changes, a time-out stops the game where it was called, nobody takes more of them than the
 * league allows, five different men are always on the floor, the minutes add up, and no line of text has a hole in it.
 * `npx tsx scripts/testPlanGame.ts [matches]`
 */
import { happened } from '../src/broadcast/highlights';
import { actorOf, attackSeen, changes, defenseSeen, everybody, factOf, hurtsLine, looseFact, looseIn, planLog, playLine, attacksHow, quarterLine, reportOf, signalsOf, defendsHow, teamNumbers, tell, theirMen, whenOf } from '../src/components/planWords';
import { aheadOf, copes, menUnder, spentOf, threat, type Call } from '../src/components/planAhead';
import { place, tripOf } from '../src/components/planFloor';
import { Sim } from '../src/components/planMoves';
import { shotsOf } from '../src/components/planShots';
import { talkAttack, talkDefense } from '../src/components/planTalk';
import type { Lineup } from '../src/engine/bestFive';
import { dealMatch } from '../src/engine/planDeal';
import { ATTACKS, AUTO, coachOf, DEFENSES, drawsUp, edgeOf, freshOf, closes, fiveNow, isOut, menOf, OUTS, outsLeft, seated, stateOf, usualOf, tripsIn, TROUBLE, weakOf, whereFrom, type Match, type Move, type Plan, type State } from '../src/engine/planGame';
import { attacksFor, defensesFor, hisFirst, TEMPOS } from '../src/engine/planCoach';
import { canDefend, defenseKey, guardsFor, hackOf, planOn, surprises } from '../src/engine/planTargets';
import { chasedBy, onWhom, OPEN, RIM } from '../src/engine/liveGame';
import { ATTACK_NAME, COACH, DEFENSE_NAME, setOf, TAKES_NAME, TEMPO_NAME, ZONE_NAME } from '../src/components/planNames';
import { STARTER_SLOTS } from '../src/engine/positions';
import { offenseRating } from '../src/engine/ratingScale';
import { hashSeed, mulberry32 } from '../src/engine/rng';

const n = Number(process.argv[2] ?? 6);
let bad = 0, checks = 0, stops = 0, drawn = 0, loose = 0, looks = 0, longest = '';
const ok = (what: string, v: boolean, more = '') => {
  checks++;
  if (!v && bad++ < 12) console.error(`✗ ${what} ${more}`);
};
const word = (where: string, l: (string | null | undefined)[]) => l.forEach((x) => x !== null && ok(`words: ${where}`, !!x && !/undefined|NaN|null|\[object/.test(x), String(x)));
/** A whole sentence, no man twice in it, and short enough for its place. */
const line = (where: string, x: string, most: number) => {
  word(where, [x]);
  ok(`fits: ${where}`, x.length <= most, x);
  ok(`reads well: ${where}`, /^[A-Z0-9].*\.$/.test(x) && !/ {2}|\.\.|\band \.|(\b[A-Z][\w'-]+) and \1\b/.test(x), x);
};
/** What to expect of a plan: two things at each end once it is chosen, about these ten, and each of them can say whether it came true. */
const expected = (where: string, m: Match, fives: [Lineup, Lineup], c: Call, t?: State) => {
  const l = aheadOf(m, fives, c), all = l.flat();
  ok('something to expect at both ends', l.every((x) => x.length >= 1 && x.length <= 4) && (!c.defense || l[0].length === 2) && (!c.attack || l[1].length === (c.tempo ? 4 : 2)), where);
  ok('nothing is said twice', new Set(all.map((x) => x.key)).size === all.length && new Set(all.map((x) => x.text)).size === all.length, `${where}: ${all.map((x) => x.text).join(' ')}`);
  for (const x of all) {
    line('what to expect', x.text, 48);
    line('why', x.why, 84);
    if (!t) continue;
    const { yes, facts } = x.check(spentOf(t, usualOf(m, 1), 0, t.live!.moments.length));
    came.push([x.sure, yes]);
    line('what came of it', facts, 60);
  }
};
const came: [string, boolean][] = [];
const pairsWorth: number[] = [], misses: number[] = [], used = new Set<string>();
for (let g = Number(process.argv[3] ?? 0); g < n + Number(process.argv[3] ?? 0); g++) {
  const m = dealMatch(`test-${g}`), rng = mulberry32(hashSeed(`test-moves-${g}`)), any = <T,>(l: readonly T[]) => l[Math.floor(rng() * l.length)], men = everybody(m), u = usualOf(m, 2), moves: Move[] = [];
  ok('sixteen different men', men.size === 16);
  for (const t of m.teams) {
    menOf(t.five).forEach((p) => ok('where he scores from adds up', Math.abs(Object.values(whereFrom(p)).reduce((a, b) => a + b, 0) - 1) < 1e-9 && Object.values(whereFrom(p)).every((v) => v >= 0)));
  }
  const fives = m.teams.map((t) => t.five) as [Lineup, Lineup], [own, foes] = fives.map(menOf), base: Call = { stop: foes[4].id, star: own[0].id, hunt: foes[0].id }, coach = coachOf(m), theirs: Plan = { defense: coach.opens, attack: 'inside', star: foes[0].id, hunt: own[0].id, ...defensesFor(fives[0]).find((x) => x.defense === coach.opens)! };
  word('his ways', [COACH.defense[coach.opens], COACH.attack[coach.plays], COACH.defense[coach.behind], COACH.temper[coach.temper], ...(coach.tempo ? [COACH.tempo[coach.tempo]] : [])].map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
  ok('the same coach every time', JSON.stringify(coachOf({ ...m })) === JSON.stringify(coach));
  word('names', [...DEFENSES.flatMap((d) => [DEFENSE_NAME[setOf(d)!], ...(setOf(d) === 'man' ? [TAKES_NAME[d as keyof typeof TAKES_NAME]] : setOf(d) === 'zone' ? [ZONE_NAME[d as keyof typeof ZONE_NAME]] : [])]), ...ATTACKS.map((a) => ATTACK_NAME[a]), ...Object.values(TEMPO_NAME)]);
  // whoever has whom, the five are the five, and the board says how each of them copes
  for (const [a, b] of [[0, 1], [1, 4], [2, 3]]) {
    const order = own.map((_, i) => (i === a ? b : i === b ? a : i)), guard = Object.fromEntries(foes.map((p, i) => [p.id, own[order[i]].id])), l = menUnder(200, fives, { ...base, guard })[1];
    ok('the ones you chose have them', l.every((x, i) => x.by === own[order[i]]), `${a}${b}`);
    word('how he copes', [...l.map((x) => copes(x.by, x.p, x).text), ...foes.map((p) => threat(p, foes))]);
    ok('a night is a night', l.every((x) => x.now.pts > 1 && x.now.pts < 90 && x.now.tpa <= x.now.fga + 1e-6));
    expected('your pairs', m, fives, { ...base, guard });
    expected('your pairs and a star', m, fives, { ...base, guard, defense: 'box', attack: 'iso' });
    for (const tempo of ['slow', 'push'] as const) expected(`your pairs and ${tempo}`, m, fives, { ...base, guard, defense: 'paint', attack: 'move', tempo });
  }
  // a weak defender hurts most against a man who can use it: the same one on a scorer and on a man who waits for the ball
  const weak = weakOf(m.teams[0].five), soft = onWhom(foes, own, { guard: Object.fromEntries(foes.map((p, i) => [p.id, own[(i + own.indexOf(weak)) % 5].id])) });
  ok('a weak defender is felt less by a weak scorer', soft.every((x, i) => (x.tough >= 0 ? x.felt === x.tough : Math.abs(x.felt) <= 1.3 * Math.abs(x.tough) + 1e-9 && (offenseRating(foes[i]) >= 78 || x.felt >= x.tough))));
  ok('nothing changes when nothing is chosen', menUnder(200, fives, base).flat().every((x) => Math.abs(x.more) < 1e-9));
  for (const p of foes) ok('a man of his own costs him points', menUnder(200, fives, { ...base, defense: 'box', stop: p.id })[1].find((x) => x.p === p)!.more < 0, p.playerName);
  for (const p of own) ok('he gets more when the ball goes through him', menUnder(200, fives, { ...base, attack: 'iso', star: p.id })[0].find((x) => x.p === p)!.more > 0, p.playerName);
  // who guards whom is worth something: nobody can say in every match how much, but the worst way costs you more than the best one of the assistant's
  const calm: Plan = { defense: 'paint', attack: 'move', ...base }, t0 = stateOf(m, []), worth = (guard?: Record<string, string>, d: Plan['defense'] = 'paint') => edgeOf(t0, fives, [{ ...calm, defense: d, guard }, theirs]), good = guardsFor(foes, own, 6), upside = [4, 3, 2, 1, 0].map((_, i) => Object.fromEntries(foes.map((p, k) => [p.id, own[(k + i + 1) % 5].id])));
  pairsWorth.push(Math.max(worth(), ...good.map((x) => worth(x))) - worth());
  ok('good pairs beat bad ones', Math.max(...good.map((x) => worth(x))) > Math.min(...upside.map((x) => worth(x))) + 3, `match ${g}`);
  ok('in a zone the pairs count for less', Math.abs(worth(upside[1], 'zone23') - worth(undefined, 'zone23')) < Math.abs(worth(upside[1]) - worth()) + 0.5, `match ${g}`);
  ok('while one of them sits the other pairs stay', (() => {
    const guard = good[0], [out] = own, sub = m.teams[0].men.find((p) => !own.includes(p))!, now = planOn({ ...calm, guard }, { ...fives[0], PG: sub }, fives[1]), on = onWhom(foes, menOf({ ...fives[0], PG: sub }), now);
    return foes.every((p, i) => guard[p.id] === out.id || on[i].by.id === guard[p.id]);
  })());
  const ways = attacksFor(...fives, theirs);
  ok('everything can be chosen', new Set(ways.map((x) => x.attack)).size === ATTACKS.length && new Set(defensesFor(fives[1]).map((x) => x.defense)).size === DEFENSES.length - (hackOf(foes) ? 0 : 1));
  // each defense with the men it names itself, and with any other man of theirs
  for (const d of defensesFor(fives[1])) for (const stop of [d.stop, foes[(g + 1) % 5].id]) for (const a of stop === d.stop ? ways : [any(ways)]) {
    const c = { ...base, ...a, ...d, stop, also: d.also === stop ? d.stop : d.also, theirs };
    expected(`${d.defense} and ${a.attack} (${a.hunt})`, m, fives, c);
    line(`the plan ${d.defense}`, talkDefense(...fives, d.defense, c), 76);
    line(`the plan ${a.attack}`, talkAttack(...fives, a.attack, c, theirs), 76);
  }
  // the night they are measured against is what the usual nights look like
  const w = usualOf(m), off = menUnder(tripsIn(m), fives, base).flatMap((l, s) => l.map((x) => x.was.pts - w.lines[s as 0 | 1][x.p.id].pts));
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
    // every foul that makes a man careful is said, on both sides, and nobody else's
    const told = signalsOf(m, now, now.parts.length - 1, 'XYZ').filter((x) => x.text.startsWith('Foul on ')).length;
    let due = 0;
    for (let i = p.from; i < p.to; i++) for (const s of [0, 1] as const) l[i].lines[s].forEach((x, k) => x.pf > (l[i - 1]?.lines[s][k].pf ?? 0) && x.pf >= TROUBLE[Math.min(3, l[i].quarter)] && due++);
    ok('fouls are said', told === due, `${told} of ${due}`);
    const r = reportOf(m, now, p.plans[0], u, 0, l.length), q = reportOf(m, now, p.plans[0], u, p.from, l.length);
    word('the plan at work', [...r.defense, ...r.attack, ...q.defense, ...q.attack].flatMap((x) => [x.what, x.today, x.usually]));
    word('their men', theirMen(m, now, u).map((x) => `${x.line.fgm}/${x.line.fga} ${x.usually ? x.usually.fga : '·'}`));
    word('his plan', [defenseSeen(p.plans[1], men), attackSeen(p.plans[1], men), defendsHow(p.plans[0], men), attacksHow(p.plans[0], men), changes(m.teams[0].five, p.fives[0])]);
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
        // after a miss they got back he may still be on his way, and a lob he meets in the air
        ok('he shoots from where his dot is', Math.hypot(at[0] - dot[0], at[1] - dot[1]) < (x.shots.length > 1 ? 6 : x.how === 'lob' ? 5 : 3.5), `${l[i].play!.text}, ${x.how} in ${long.toFixed(1)} s: ${at.map(Math.round)} and ${dot.map(Math.round)}`);
      }
      sim.step(long);
      ok('everybody stays on the floor', sim.men.flat().every((o) => o.at[0] >= -1 && o.at[0] <= 95 && o.at[1] >= 0 && o.at[1] <= 50) && sim.ball().at.every(Number.isFinite), l[i].play!.text);
      last = x;
    }
    word('a weak man on a shooter', looseIn(p).map((x) => x && looseFact(x)));
    if (looseIn(p)[1]) loose++;
    says('who hurts you', hurtsLine(m, now, u));
    const here = menOf(p.fives[1]), his = planOn(p.plans[1], p.fives[1], p.fives[0]);
    defensesFor(p.fives[1]).forEach((d) => line(`the plan ${d.defense}`, talkDefense(p.fives[0], p.fives[1], d.defense, d), 76));
    attacksFor(p.fives[0], p.fives[1], p.plans[1]).forEach((a) => line(`the plan ${a.attack}`, talkAttack(p.fives[0], p.fives[1], a.attack, a, p.plans[1]), 76));
    // a man they foul may rest later on; he is there when they start with it
    const began = t.parts[t.parts.findIndex((x, i) => t.parts.slice(i, t.parts.indexOf(p) + 1).every((y) => defenseKey(y.plans[1]) === defenseKey(p.plans[1])))];
    ok('he can do what he does', (his.defense !== 'hack' || menOf(began.fives[0]).some((x) => x.id === his.stop)) && canDefend(his.defense, menOf(began.fives[0])) && chasedBy(his).every((id) => menOf(p.fives[0]).some((x) => x.id === id)), his.defense);
    // the one you sent to the line all the time does not stay out there
    if (now.away.length && was.phase !== 'tip') ok('he takes out the man you foul', !here.some((x) => now.away.includes(x.id)) || m.teams[1].men.filter((x) => !isOut(was, 1, x.id)).length <= 5, now.away.join());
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
    const his = t.parts.length ? fiveNow(m, t, 1) : m.teams[1].five, plan: Plan = { ...any(attacksFor(five, his, t.parts[t.parts.length - 1]?.plans[1])), ...any(defensesFor(his)), tempo: any(TEMPOS), ...(rng() < 0.4 ? { guard: Object.fromEntries(menOf(m.teams[1].five).map((p, i, l) => [p.id, menOf(five)[(i + 1) % l.length].id])) } : {}) };
    if (draw) drawn++;
    used.add(plan.defense), used.add(plan.attack === 'hunt' && (plan.hunt === RIM || plan.hunt === OPEN) ? plan.hunt : plan.attack);
    moves.push({ kind: 'plan', plan, ...(draw ? { last: any(menOf(t.ball ? fiveNow(m, t, 1) : five)).id } : {}) });
    t = stateOf(m, moves);
    const had = was.live?.moments.length ?? 0;
    if (had) ok('a new plan does not touch what was played', JSON.stringify(t.live!.moments.slice(0, had)) === JSON.stringify(was.live!.moments));
    look(was, t);
  }
  ok('the game ends', t.phase === 'over', t.phase);
  expected('after the game', m, t.parts[0].fives, t.parts[0].plans[0], t);
  // whom the board shows is whom they guard on the floor
  for (const p of t.parts) if (p.plans[0].guard && menOf(p.fives[0]).every((x) => Object.values(p.plans[0].guard!).includes(x.id)) && menOf(p.fives[1]).every((x) => p.plans[0].guard![x.id])) ok('your pairs hold in the game', menUnder(200, p.fives, p.plans[0])[1].every((x) => x.by.id === p.plans[0].guard![x.p.id]));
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
  // no quarter goes by without a time-out while somebody has one, and nobody stands there all night
  // a new defense is a surprise, and after a few minutes it is not
  t.parts.forEach((p, k) => {
    const d = p.plans[0].defense, now = freshOf(m, t.parts.slice(0, k), 0, d), then = freshOf(m, t.parts.slice(0, k + 1), 0, d), never = !t.parts.slice(0, k).some((x) => x.plans[0].defense === d || x.plans[0].defense.slice(0, 4) === d.slice(0, 4) || ['box', 'triangle'].includes(d));
    ok('what they see they get used to', surprises(d) ? then <= now && now <= 1 && (!never || now >= 0.5) : Math.abs(now) <= 0.3, `${d} ${now} ${then}`);
  });
  const autos = t.stops.filter((x) => x.auto);
  for (const q of [0, 1, 2, 3]) {
    const here = t.stops.filter((x) => x.at.quarter === q);
    ok('every quarter stops', here.length > 0 || outsLeft(t.stops, 0, { quarter: q, left: AUTO.left }) < 1, `match ${g}, Q${q + 1}`);
    ok('it stops by itself once a quarter, when nobody has', here.filter((x) => x.auto).length <= 1 && (!here.some((x) => x.auto) || (here[0].auto === true && here[0].at.left - (3 - q) * 720 <= AUTO.left + 10)), `match ${g}, Q${q + 1}: ${here.map((x) => `${x.auto ? 'auto' : x.side} ${Math.round(x.at.left - (3 - q) * 720)}`).join(', ')}`);
  }
  ok('never by itself in overtime', autos.every((x) => x.at.quarter < 4));
  if (periods === 4) ok('your bench plays', m.teams[0].men.filter((p) => (t.lines[0][p.id]?.min ?? 0) >= 4).length >= 7, m.teams[0].men.map((p) => Math.round(t.lines[0][p.id]?.min ?? 0)).join());
  ok('the same moves, the same game', JSON.stringify(stateOf({ ...m }, moves).score) === JSON.stringify(t.score));
}
// whoever comes in for whomever, all five of them play and no guard ends up at center
for (let g = 0; g < 12; g++) {
  const m = dealMatch(`seat-${g}-${process.argv[3] ?? 0}`), team = m.teams[0], five = menOf(team.five);
  for (const p of team.men.filter((x) => !five.includes(x)))
    for (const s of STARTER_SLOTS) {
      const f = seated({ ...team.five, [s]: p }), men = menOf(f);
      ok('the five you sent out', new Set(men).size === 5 && men.includes(p) && !men.includes(team.five[s]!) && men.every((x) => x === p || five.includes(x)));
      ok('no guard at center', !['PG', 'SG'].includes(f.C!.primaryPosition), `${p.playerName} for the ${s}`);
    }
}
// what the report says their coach always does is what he does
let opened = 0, behind = 0, was = 0, ended = 0;
const COACHES = 60;
for (let g = 0; g < COACHES; g++) {
  const m = dealMatch(`coach-${g}`), first = hisFirst(m, stateOf(m, []));
  opened += +(first.defense === coachOf(m).opens);
}
ok('he opens as they say', opened >= COACHES * 0.65, `${opened} of ${COACHES}`);
for (let g = 0; g < 3 * n; g++) {
  // the bench ends the close games, because you said so, and he is behind at some point in most of them
  const m = dealMatch(`close-${g}-${process.argv[3] ?? 0}`), team = m.teams[0], five = menOf(team.five), out = five.reduce((x, p) => (offenseRating(p) > offenseRating(x) ? p : x)), sub = team.men.find((p) => !five.includes(p))!;
  const close = [...five.filter((x) => x !== out), sub].map((p) => p.id), moves: Move[] = [{ kind: 'plan', plan: { ...defensesFor(m.teams[1].five)[0], ...attacksFor(team.five, m.teams[1].five)[0] }, close }];
  let t = stateOf(m, moves);
  for (let k = 0; t.phase !== 'over' && k < 60; k++) {
    const late = closes(t), able = close.every((id) => !isOut(t, 0, id)), had = t.parts.length;
    moves.push(t.phase === 'on' ? { kind: 'on' } : { kind: 'plan', plan: moves[0].kind === 'plan' ? moves[0].plan : (null as never) });
    t = stateOf(m, moves);
    if (!late || !able || t.parts.length === had) continue;
    ended++;
    ok('your closing five plays the end', menOf(t.parts[t.parts.length - 1].fives[0]).every((p) => close.includes(p.id)), `match ${g}`);
  }
  const c = coachOf(m), down = t.parts.findIndex((p, i) => i > 0 && p.from > 0 && t.live!.moments[p.from - 1].score[0] - t.live!.moments[p.from - 1].score[1] >= 8);
  if (down > 0) was++, (behind += +t.parts.slice(down).some((p) => p.plans[1].defense === c.behind));
}
const miss = misses.reduce((a, b) => a + b, 0) / misses.length;
ok('the usual night is what they score', miss < 3, miss.toFixed(2));
if (bad) throw new Error(`${bad} of ${checks} checks failed`);
console.log(`✓ ${n} matches with a plan: ${checks} checks, a usual night off by ${miss.toFixed(1)}, ${came.filter((x) => x[1]).length} of ${came.length} things came true, ${stops} time-outs, ${drawn} last shots drawn up; a weak man on one of their shooters in ${Math.round((100 * loose) / looks)}% of the parts; ${used.size} different settings played; your own pairs worth up to ${(pairsWorth.reduce((a, b) => a + b, 0) / pairsWorth.length).toFixed(1)} points a hundred trips more than the assistant's; their coach opened as the report says in ${opened} of ${COACHES}, and when behind in ${behind} of ${was}; ${ended} ends with your closing five; the longest sentence: "${longest}"`);
