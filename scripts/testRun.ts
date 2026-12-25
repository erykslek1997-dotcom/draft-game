/** The Run's rules: fair rivals and hands, a map you can always walk, a squad that can always field five, the same run every time. */
import { lineupShots, type Lineup } from '../src/engine/bestFive';
import { STARTER_SLOTS } from '../src/engine/positions';
import { beaten, COVER, hisPlan, legendOf, MACHINE, list, namesOf, type RunRival } from '../src/engine/run';
import { isGame, mapAt, reachable, rivalOf, ROUNDS, STEPS, type Place } from '../src/engine/runMap';
import { CHAIRS, COACHES } from '../src/engine/runStaff';
import {
  afterGame, atDoor, averagesOf, boardAt, canPay, capTonight, cheapest, coachesFor, dealt, eventOf, FEE, goTo, handOf, hire, knock, marginOf, mayGoFor, nameTaken, newRun, onward, paid, place, placeOf, planKey, plansTonight, rested, roomFor, RUN_CAP,
  SALARY, shelfOf, SQUAD, takePerk, tiredBy, trade, yearsOf, type RunState,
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
let runs = 0;
for (let k = 0; k < 8; k++, runs++) {
  const seed = `test${k}`, rng = mulberry32(hashSeed(seed)), any = <T,>(l: T[]): T => l[Math.floor(rng() * l.length)], mixed = <T,>(l: T[]): T[] => [...l].sort(() => rng() - 0.5);
  const board = boardAt(seed), all = [...STARTER_SLOTS.flatMap((s) => board.at[s]), ...board.bench];
  check(new Set(all.map((p) => p.playerName)).size === 31 && STARTER_SLOTS.every((s) => board.at[s].length === 5 && board.at[s].every((p) => p.primaryPosition === s)), 'five at every position, six for the bench, nobody twice');
  check(new Set(board.coaches).size === 3, `three coaches (${board.coaches.length})`);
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
      if (moved && lineupShots(moved.five) <= capTonight(r)) r = moved;
      const plans = plansTonight(r);
      check(plans.length === (r.next!.rule === 'read' ? 2 : 3) && plans.every((p) => p.points >= -2 && p.points <= 6), 'your plans, -2 to +6');
      check(Number.isFinite(marginOf(r, plans[0], hisPlan(r.five, r.next!, planKey(r)))), 'a margin that is a number');
      check(r.next!.rule !== 'salary' || capTonight(r) >= r.cap - SALARY, 'the boss takes no more caps than he says');
      const wins = rng() < 0.85, before = r;
      r = afterGame(r, wins ? 100 + COVER : 80, 90, 'x');
      check(r.games.length === before.games.length + 1 && r.games[r.games.length - 1].won === wins, 'the game counts once');
      if (!wins) check(before.lives ? r.lives === before.lives - 1 && r.phase === 'ready' : r.phase === 'over', 'a loss costs the second chance, then the run');
      else if (placeOf(before)!.kind !== 'boss') check(before.men.every((m) => r.men.find((x) => x.span === m.span)!.worn === (list(before.five).includes(m.span) ? m.worn + 1 : 0)), 'who starts gets tired, who sits rests');
    } else if (r.phase === 'reward') {
      const shelf = shelfOf(r), i = Math.floor(rng() * shelf.length), x = shelf[i];
      check(shelf.length === (r.staff.includes('scout') ? 4 : 3) && new Set(shelf.map((y) => JSON.stringify(y))).size === shelf.length, 'different rewards on the shelf');
      kinds.add(x.kind);
      if (x.kind === 'coach') {
        const one = coachesFor(r)[0];
        r = hire(r, one, r.staff.length === CHAIRS ? r.staff[0] : undefined);
        check(r.staff.includes(one), 'the coach got his chair');
      } else if (!dealt(x)) r = takePerk(r, x);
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
    } else if (r.phase === 'camp') r = onward(rested(r));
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
check(tiredBy({ staff: [] }, 1) === 0 && tiredBy({ staff: [] }, 2) === 1 && tiredBy({ staff: ['trainer'] }, 2) === 0 && tiredBy({ staff: [] }, 9) === 3, 'tired from the second game in a row, three at most');
const r: RunRival = { stop: 5, team: 'x', five: {}, cap: 70 };
check(!beaten(r, 90, 90) && beaten(r, 91, 90) && !beaten({ ...r, twist: 'cover' }, 90 + COVER - 1, 90) && beaten({ ...r, twist: 'cover' }, 90 + COVER, 90), 'who won');

const avg = averagesOf({ games: [[['A', 10, 4, 2], ['B', 30, 1, 1]], [['A', 20, 6, 4]]].map((lines) => ({ lines }) as never) });
check(avg[0].name === 'B' && avg[0].games === 1 && avg[1].pts === 15 && avg[1].reb === 5 && avg[1].ast === 3, 'averages a game, best scorer first');
console.log(`${runs} runs · rewards ${[...kinds].join(' ')} · events ${[...events].join(' ')}`);
console.log(failed ? `${failed} checks failed` : 'All run checks passed');
process.exit(failed ? 1 : 0);
