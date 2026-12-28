/** The Run's rules: fair rivals and hands, a map you can always walk, a squad that can always field five, the same run every time. */
import { lineupShots, spanById, type Lineup } from '../src/engine/bestFive';
import { STARTER_SLOTS } from '../src/engine/positions';
import { beaten, COVER, legendOf, MACHINE, list, namesOf, type Rule, type RunRival } from '../src/engine/run';
import { isGame, mapAt, reachable, rivalOf, ROUNDS, STEPS, type Place } from '../src/engine/runMap';
import { menOf, nextAlone, overCap, stateOf, type Lesson, type Match, type Move, type Plan, type State } from '../src/engine/planGame';
import { coachOf, freshOf, rumorOf } from '../src/engine/planCoach';
import { aimOf } from '../src/engine/planTargets';
import { bookTonight, nightAfter, nightMatch } from '../src/engine/runNight';
import { FIRST_BOOK, LESSONS } from '../src/engine/runBook';
import { duosOf, mates, matesOf } from '../src/engine/runMates';
import { CHAIRS, CHANGERS, COACHES } from '../src/engine/runStaff';
import {
  afterGame, atDoor, averagesOf, boardAt, canPay, capTonight, cheapest, coachesFor, dealt, eventOf, FEE, goTo, handOf, hire, knock, learn, drill, mayGoFor, nameTaken, newRun, onward, paid, place, placeOf, lessonsFor, strongest, rested, roomFor, RUN_CAP,
  SALARY, shelfOf, SQUAD, takePerk, trade, yearsOf, type RunState,
} from '../src/engine/runState';
import { hashSeed, mulberry32 } from '../src/engine/rng';

let failed = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) (failed++, console.log(`FAIL: ${what}`));
};
const draft = (seed: string, p: Place, start: number, gone: string[]): RunRival => {
  const it = rivalOf(seed, p, start, gone);
  for (;;) {
    const x = it.next();
    if (x.done) return x.value;
  }
};
const legal = (r: RunState, when: string) => {
  const five = list(r.five);
  check(five.length === 5 && new Set(namesOf(r.five)).size === 5 && five.every((p) => r.men.some((m) => m.span === p)), `${when}: five of your own men on the floor`);
  check(r.men.length === SQUAD && new Set(nameTaken(r)).size === SQUAD, `${when}: eight different men (${r.men.length})`);
  check(cheapest(r.men) <= r.cap + 1e-6, `${when}: the squad can always field five under the cap`);
  check(cheapest(r.men) <= capTonight(r) + 1e-6, `${when}: also on the night a boss takes caps away`);
  check(r.staff.length <= CHAIRS && new Set(r.staff).size === r.staff.length, `${when}: a chair for every coach`);
};

/* The maps: every place can be reached, and every road ends at the boss. */
for (let k = 0; k < 60; k++) for (let round = 1; round <= ROUNDS; round++) {
  const map = mapAt(`map${k}`, round), seen = new Set<Place>();
  let front: Place[] = reachable(map, -1, 1);
  while (front.length) {
    front.forEach((p) => seen.add(p));
    front = [...new Set(front.flatMap((p) => reachable(map, p.step, p.lane)))];
  }
  check(seen.size === map.length, `round ${round}: every place can be reached (${seen.size} of ${map.length})`);
  check(map.filter((p) => p.kind === 'boss').length === 1 && map.find((p) => p.kind === 'boss')!.step === STEPS - 1, 'one boss, at the end');
  check(JSON.stringify(map) === JSON.stringify(mapAt(`map${k}`, round)), 'the same map every time');
}

/* Whole runs, played by nobody in particular: whatever they choose, the squad stays legal. */
const kinds = new Set<string>(), events = new Set<string>();
let runs = 0, games = 0;
const planOf = (m: Match, book: Lesson[], rng: () => number): Plan => {
  const pick = (end: string) => { const l = book.filter((x) => x.startsWith(end) && x !== 'd-hack' && x !== 'd-box'); return l[Math.floor(rng() * l.length)].slice(2); }, defense = pick('d-') as Plan['defense'], own = menOf(m.teams[0].five), foes = menOf(m.teams[1].five);
  return { defense, attack: pick('a-') as Plan['attack'], star: own[0].id, roll: own[4].id, hunt: foes[0].id, ...aimOf(defense, foes) };
};
/** As the browser keeps it: players by id (`runSave.ts`). */
const reload = (r: RunState): RunState => JSON.parse(JSON.stringify(r, (_, v) => (v && typeof v === 'object' && 'spanLabel' in v && 'playerName' in v ? { $p: v.id } : v)), (_, v) => (v && typeof v === 'object' && '$p' in v ? spanById(v.$p as string) : v)) as RunState;
/** A game to its end, nobody at the bench. */
const simmed = (m: Match, plan: Plan, look?: (t: State) => void): State => {
  const moves: Move[] = [{ kind: 'plan', plan, alone: true }];
  let t = stateOf(m, moves);
  for (let i = 0; i < 80 && t.phase !== 'over'; i++) (look?.(t), moves.push(nextAlone(m, t)), (t = stateOf(m, moves)));
  return t;
};
for (let k = 0; k < 8; k++, runs++) {
  const seed = `test${k}`, rng = mulberry32(hashSeed(seed)), any = <T,>(l: T[]): T => l[Math.floor(rng() * l.length)], mixed = <T,>(l: T[]): T[] => [...l].sort(() => rng() - 0.5);
  const board = boardAt(seed), all = [...STARTER_SLOTS.flatMap((s) => board.at[s]), ...board.bench];
  check(new Set(all.map((p) => p.playerName)).size === 31 && STARTER_SLOTS.every((s) => board.at[s].length === 5 && board.at[s].every((p) => p.primaryPosition === s)), 'five at every position, six for the bench, nobody twice');
  check(new Set(board.coaches).size === 3 && CHANGERS.includes(board.coaches[2]), `three coaches, one who changes the rules (${board.coaches})`);
  check(duosOf(all).length >= 1 && duosOf(all).every(([a, b]) => mates(b, a)), 'old teammates on the board');
  check(JSON.stringify(board) === JSON.stringify(boardAt(seed)), 'the same board every time');
  // Whatever he picks first, somebody he can pay is left at every position.
  let five: Lineup = {};
  for (const s of [...STARTER_SLOTS].sort(() => rng() - 0.5)) {
    const can = board.at[s].filter((p) => p.fga <= roomFor(board, five, s) + 1e-9);
    check(can.length > 0, `${s}: somebody fits`);
    five = { ...five, [s]: can.reduce((a, b) => (b.fga > a.fga ? b : a)) };
  }
  check(lineupShots(five) <= RUN_CAP + 1e-9, 'the five fits the cap');
  let r = newRun(seed, { coach: any(board.coaches), five, bench: mixed(board.bench).slice(0, 3) });
  legal(r, 'the squad you built');
  const settleDoor = () => {
    while (r.door?.length) {
      const p = r.door[0].span, may = nameTaken(r).filter((n) => mayGoFor(r, p, n));
      r = atDoor(r, may.length && rng() < 0.8 ? any(may) : null);
      legal(r, 'after the door');
    }
  };
  for (let guard = 0; guard < 60 && r.phase !== 'over'; guard++) {
    if (r.phase === 'map') {
      const p = any(reachable(mapAt(seed, r.round), r.step, r.lane)), rival = isGame(p) ? draft(seed, p, 70, nameTaken(r)) : undefined;
      if (rival) {
        const names = namesOf(rival.five);
        check(names.length === 5 && new Set(names).size === 5 && !names.some((n) => nameTaken(r).includes(n)), `${rival.team}: five men, none of them yours`);
        check(rival.team === MACHINE || rival.twist === 'legends' || lineupShots(rival.five) <= rival.cap + 1e-6, `${rival.team}: under his cap`);
        check(rival.twist !== 'legends' || Boolean(legendOf(rival)), 'an all-time five has its name');
        if (guard < 2) check(JSON.stringify(rival) === JSON.stringify(draft(seed, p, 70, nameTaken(r))), 'the same rival every time');
      }
      r = goTo(r, p, rival);
    } else if (r.phase === 'ready') {
      const bench = r.men.filter((m) => !list(r.five).includes(m.span)).map((m) => m.span.playerName), moved = place(r, any(bench), any([...STARTER_SLOTS]));
      if (moved && lineupShots(moved.five) <= capTonight(moved)) r = moved;
      // paid for a coach, or a boss took caps away: another five, before anybody can play
      if (lineupShots(r.five) > capTonight(r) + 1e-9) r = { ...r, five: strongest(r.men, r.next!.rule === 'salary' ? Math.max(r.cap - SALARY, cheapest(r.men)) : r.cap)! };
      // The game: only what they know, never over the cap, tired men stay tired, and the same game after a reload.
      const m = nightMatch(r, 'OPP'), book = bookTonight(r), plan = planOf(m, book, rng), cap = m.teams[0].cap!;
      check(book.length >= 5 && book.some((x) => x.startsWith('a-')) && book.some((x) => x.startsWith('d-')) && book.every((x) => r.book.includes(x)), 'something to play, and only what you learned');
      check(m.teams[0].men.length === (r.staff.includes('iron') ? 5 : SQUAD) && Number.isFinite(m.edge) && Math.abs(m.edge!) < 40, `everybody is here (${m.edge})`);
      if (games++ % 3 === 0) {
        let over = 0;
        const t = simmed(m, plan, (x) => (over = Math.max(over, ...x.parts.map((p) => overCap(m, menOf(p.fives[0]))))));
        check(t.phase === 'over' && t.score[0] !== t.score[1], 'somebody won');
        check(over === 0 || t.live!.box[0][t.live!.labels[0][0]] !== undefined, 'the five on the floor fits the cap');
        check(over <= 1e-9 || m.teams[0].men.some((p) => (t.lines[0][p.id]?.pf ?? 0) >= 6), `over the cap only when men have fouled out (${over} of ${cap})`);
        const night = nightAfter(m, t), again = nightAfter(nightMatch(reload(r), 'OPP'), simmed(nightMatch(reload(r), 'OPP'), plan));
        check(night.lines.reduce((v, l) => v + l[1], 0) === night.you, 'the box adds up to the score');
        check(JSON.stringify(night) === JSON.stringify(again), 'the same night after a reload');
        check(Object.values(night.legs).every((v) => v >= 0 && v <= 100) && (r.staff.includes('iron') || list(r.five).some((p) => night.legs[p.playerName] < 100)), 'a game takes energy');
        check(!r.staff.includes('iron') || Object.values(night.legs).every((v) => v === 100), 'the Iron Man’s five never get tired');
      }
      check(r.next!.rule !== 'salary' || capTonight(r) >= r.cap - SALARY, 'the boss takes no more caps than he says');
      const wins = rng() < 0.85, before = r;
      r = afterGame(r, { you: wins ? 100 + COVER : 80, them: 90, lines: [[r.men[0].span.playerName, 20, 5, 4]], legs: Object.fromEntries(r.men.map((x) => [x.span.playerName, 40])) });
      check(r.games.length === before.games.length + 1 && r.games[r.games.length - 1].won === wins, 'the game counts once');
      if (!wins) check(before.lives ? r.lives === before.lives - 1 && r.phase === 'ready' : r.phase === 'over', 'a loss costs the second chance, then the run');
      else if (placeOf(before)!.kind !== 'boss') check(r.men.every((x) => x.legs === 70) && r.five === before.five && r.games[r.games.length - 1].note.endsWith('20 points'), 'a night gives 30 back, and your starters stay');
    } else if (r.phase === 'reward') {
      const shelf = shelfOf(r), i = Math.floor(rng() * shelf.length), x = shelf[i];
      check(shelf.length === (r.staff.includes('recruit') ? 4 : 3) && new Set(shelf.map((y) => JSON.stringify(y))).size === shelf.length, 'different rewards on the shelf');
      kinds.add(x.kind);
      if (x.kind === 'coach') {
        const one = coachesFor(r)[0];
        r = hire(r, one, r.staff.length === CHAIRS ? r.staff[0] : undefined);
        check(r.staff.includes(one), 'the coach got his chair');
      } else if (x.kind === 'lesson') {
        const l = lessonsFor(r);
        check(l.length > 0 && l.length <= 3 && new Set(l).size === l.length && l.every((p) => !r.book.includes(p)), 'something you do not know yet');
        check(l.length < 3 || (l.some((p) => p.startsWith('a-')) && l.some((p) => p.startsWith('d-'))) || ['a-', 'd-'].some((end) => LESSONS.filter((p) => p.startsWith(end)).every((p) => r.book.includes(p))), 'an attack and a defense to choose from');
        r = learn(r, l[0]);
      } else if (!dealt(x)) r = takePerk(r, x);
      else if (x.kind === 'mate') {
        const men = r.men.filter((m) => matesOf(m.span).filter((p) => !nameTaken(r).includes(p.playerName)).length);
        if (men.length) {
          const m = any(men), hand = handOf({ ...r, hand: { i, n: 0, taken: 0, man: m.span.playerName } }, x);
          check(hand.length > 0 && hand.every((p) => mates(p, m.span)), 'men who really played with him');
          r = knock(r, any(hand), 'win');
          settleDoor();
        }
      }
      else if (x.kind === 'year') {
        const men = r.men.filter((m) => yearsOf(m.span).some((p) => p.fga <= m.span.fga));
        if (men.length) {
          const m = any(men), p = any(yearsOf(m.span).filter((q) => q.fga <= m.span.fga));
          check(p.playerName === m.span.playerName && p.id !== m.span.id, 'another year of the same man');
          r = trade(r, p.playerName, p);
        }
      } else {
        const h = { i, n: 0, taken: 0, slot: x.kind === 'open' ? any([...STARTER_SLOTS]) : undefined }, hand = handOf({ ...r, hand: h }, x);
        check(hand.length >= (x.kind === 'open' ? 6 : x.kind.startsWith('raid') ? 1 : 4) && !hand.some((p) => nameTaken(r).includes(p.playerName)), `${JSON.stringify(x)}: a full hand of new men (${hand.length})`);
        check(x.kind.startsWith('raid') || JSON.stringify(hand) !== JSON.stringify(handOf({ ...r, hand: { ...h, n: 1 } }, x)), 'an extra draw deals others');
        r = knock(r, any(hand), 'win');
        settleDoor();
      }
      r = onward(r);
    } else if (r.phase === 'market') {
      check(r.stock!.coaches.length === 3 && r.stock!.men.length === 4, 'a full market');
      if (canPay(r, FEE)) r = knock(r, any(r.stock!.men), 'market');
      settleDoor();
      const c = COACHES.find((y) => y.id === r.stock!.coaches[0])!;
      if (canPay(r, c.cost) && r.staff.length < CHAIRS) r = paid(hire(r, c.id), c.cost);
      r = onward(r);
    } else if (r.phase === 'camp') r = onward(rng() < 0.5 ? rested(r) : drill(r, any(r.book)));
    else if (r.phase === 'event') {
      const e = eventOf(r);
      events.add(e.id);
      check(Boolean(e.title && e.line && e.yes), 'the event says what it is');
      if (e.can) {
        r = e.go(r);
        for (const p of e.joins ?? []) r = knock(r, p, 'event');
        settleDoor();
      }
      r = onward(r);
    }
    if (r.phase !== 'over') legal(r, `run ${k}, ${r.phase}`);
  }
  check(r.phase === 'over', 'every run ends');
}
check(new Set([...FIRST_BOOK, ...LESSONS]).size === FIRST_BOOK.length + LESSONS.length, 'what you know at the start is not a reward');

/* What a rule or a coach does to the game. */
{
  const board = boardAt('house'), five = Object.fromEntries(STARTER_SLOTS.map((s) => [s, board.at[s][3]])) as Lineup, base = newRun('house', { coach: 'd1990', five, bench: board.bench.slice(0, 3) });
  const at = { ...base, step: 0, lane: 1 }, rival = draft('house', mapAt('house', 1).find((p) => isGame(p))!, 70, nameTaken(base));
  const night = (rule?: Rule, staff: string[] = [], x: Partial<RunState> = {}): RunState => ({ ...at, ...x, phase: 'ready', staff, next: { ...rival, twist: undefined, rule } });
  const play = (r: RunState, defense: Plan['defense'] = 'man') => { const m = nightMatch(r, 'OPP'), own = menOf(m.teams[0].five), foes = menOf(m.teams[1].five); return { m, t: simmed(m, { defense, attack: 'move', star: own[0].id, hunt: foes[0].id, ...aimOf(defense, foes) }) }; };
  const usual = play(night()), dry = play(night('nothree')), shadow = play(night('double')), heavy = play(night('legs')), iron = play(night(undefined, ['iron'])), four = play(night(undefined, ['four'])), trained = play(night(undefined, ['trainer']));
  const threes = (t: State, s: 0 | 1) => Object.values(t.lines[s]).reduce((v, l) => v + l.tpa, 0), left = ({ m, t }: ReturnType<typeof play>) => m.teams[0].men.reduce((v, p) => v + t.energy[0][p.id], 0);
  check(threes(dry.t, 0) + threes(dry.t, 1) === 0 && threes(usual.t, 0) > 5, 'nobody shoots threes on that night');
  check(!bookTonight(night('nothree', [], { book: [...FIRST_BOOK, 'a-threes'] })).some((x) => x === 'a-threes' || x === 'd-threes'), 'and nobody plays for them');
  check(shadow.t.parts.every((p) => p.plans[1].defense === 'box') && coachOf(shadow.m).opens === 'box', 'one man follows your star all night');
  check(left(heavy) < left(usual) && left(trained) > left(usual), 'heavy legs, and a trainer');
  check(iron.t.parts.every((p) => menOf(p.fives[0]).every((q) => list(five).includes(q))), 'the Iron Man’s bench stays there');
  const made = Object.values(four.t.lines[0]).reduce((v, l) => v + l.tpm, 0), points = Object.values(four.t.lines[0]).reduce((v, l) => v + (l.fgm - l.tpm) * 2 + l.ftm, 0);
  check(four.t.score[0] === points + made * 4, `your threes count four (${four.t.score[0]}, ${points} and ${made})`);
  const magic = nightMatch(night(undefined, ['mystery']), 'OPP'), parts = usual.t.parts.map((p) => ({ ...p, plans: [{ ...p.plans[0], defense: 'zone23' as const }, p.plans[1]] as [Plan, Plan] }));
  check(freshOf(magic, parts, 0, 'zone23') > freshOf(usual.m, parts, 0, 'zone23'), 'the Magician’s defenses stay new');
  const spied = nightMatch(night(undefined, ['scout']), 'OPP'), said = rumorOf(spied, stateOf(spied, [])), opens = stateOf(spied, [{ kind: 'plan', plan: usual.t.parts[0].plans[0] }]).plans![1];
  check(said?.end === 'both' && said.plan.defense === opens.defense && said.plan.attack === opens.attack && rumorOf(usual.m, stateOf(usual.m, [])) === null, 'the Scout tells the truth, without him nobody says anything');
  const tired = play(night(undefined, [], { men: base.men.map((x) => ({ ...x, legs: 30 })) }));
  check(left(tired) < left(usual), 'who comes tired stays tired');
}
const r: RunRival = { stop: 5, team: 'x', five: {}, cap: 70 };
check(!beaten(r, 90, 90) && beaten(r, 91, 90) && !beaten({ ...r, twist: 'cover' }, 90 + COVER - 1, 90) && beaten({ ...r, twist: 'cover' }, 90 + COVER, 90), 'who won');

const avg = averagesOf({ games: [[['A', 10, 4, 2], ['B', 30, 1, 1]], [['A', 20, 6, 4]]].map((lines) => ({ lines }) as never) });
check(avg[0].name === 'B' && avg[0].games === 1 && avg[1].pts === 15 && avg[1].reb === 5 && avg[1].ast === 3, 'averages a game, best scorer first');
console.log(`${runs} runs, ${games} games · rewards ${[...kinds].join(' ')} · events ${[...events].join(' ')}`);
console.log(failed ? `${failed} checks failed` : 'All run checks passed');
process.exit(failed ? 1 : 0);
