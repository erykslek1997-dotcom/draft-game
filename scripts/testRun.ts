/** The Run's rules: fair rivals and hands, a map you can always walk, a squad that can always field five, the same run every time. */
import { lineupShots, type Lineup } from '../src/engine/bestFive';
import { STARTER_SLOTS } from '../src/engine/positions';
import { beaten, COVER, legendOf, MACHINE, list, namesOf, type RunRival } from '../src/engine/run';
import { isGame, mapAt, reachable, rivalOf, ROUNDS, STEPS, type Place } from '../src/engine/runMap';
import { nightOf, standing } from '../src/engine/runNight';
import { duosOf, FIRST_BOOK, LEARNED, mates, matesOf, PLAYS, CALLS } from '../src/engine/runPlays';
import { CHAIRS, CHANGERS, COACHES } from '../src/engine/runStaff';
import {
  afterGame, atDoor, averagesOf, boardAt, canPay, capTonight, cheapest, coachesFor, dealt, eventOf, FEE, goTo, handOf, hire, knock, learn, drill, mayGoFor, nameTaken, newRun, onward, paid, place, placeOf, playsFor, rested, roomFor, RUN_CAP,
  SALARY, shelfOf, SQUAD, takePerk, tiredBy, trade, yearsOf, type RunState,
} from '../src/engine/runState';
import { hashSeed, mulberry32 } from '../src/engine/rng';
const looks = { n: 0, p: 0, o: 0 };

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
let runs = 0, closers = 0;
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
      if (moved && lineupShots(moved.five) <= capTonight(r)) r = moved;
      // The night, call by call: what was played stays, a used play is spent, a man with six fouls sits.
      r = { ...r, tonight: [] };
      let played = '';
      for (let q = 0; q < 6; q++) {
        const n = nightOf(r);
        check(n.book.length === 5 && n.book.every((c) => CALLS.includes(c)), 'five calls in his book');
        if (n.live) {
          const m = JSON.stringify(n.live.moments);
          check(m.startsWith(played.slice(0, -1)), 'what was played does not change');
          played = m;
          check(n.live.box[0][n.live.labels[0][0]] !== undefined && Object.values(n.live.box[0]).reduce((v, l) => v + l.pts, 0) === n.live.final[0], 'the box adds up to the score');
        }
        if (n.at === 5) {
          check(!n.live!.stopped && n.live!.final[0] !== n.live!.final[1], 'somebody won');
          closers += r.closer ? 1 : 0;
          break;
        }
        if (n.at === 4) {
          check(n.live!.stopped === true && Math.abs(n.score[0] - n.score[1]) <= 8 && n.finishers.length === 5, 'a last call only when it is close');
          r = { ...r, closer: any(n.finishers).span.id };
          continue;
        }
        const ran = r.tonight!.map((c) => c.play), can = n.plays.filter((p) => p.used === undefined && !p.no);
        check(can.length > 0 && can.every((p) => !ran.includes(p.id) || r.staff.includes('twice')), 'every play once a game');
        check(n.plays.every((p) => Number.isFinite(p.total) && p.total >= -9 && p.total <= 18 && p.vs.length === n.maybe.length && p.vs.every((x) => Number.isInteger(x.net))), 'a play is worth a number against every call');
        check(n.maybe.length > 0 && Math.abs(n.maybe.reduce((v, m) => v + m.odds, 0) - 1) < 1e-9 && n.maybe.every((m) => m.odds > 0) && (!n.tell || n.maybe.some((m) => m.his.id === n.tell)), 'the chances add up to one');
        const before5 = r.five, five = n.out.length ? standing(r, r.five, n.out) : r.five;
        check(!namesOf(five).some((x) => n.out.includes(x)) && new Set(namesOf(five)).size === 5, 'nobody plays with six fouls');
        const pick = any(can), all = !n.spent && rng() < 0.3;
        r = { ...r, five, tonight: [...r.tonight!, { play: pick.id, five, all }] };
        // What the table said against the call he made is what the quarter was played with.
        const c = nightOf(r).called[q], cell = n.maybe.findIndex((m) => m.his.id === c.his.id);
        check(cell >= 0, 'he only calls what the table shows');
        looks.n++; looks.p += n.tell ? Number(n.tell === c.his.id) - n.trust : 0; looks.o += Number(n.maybe[0].his.id === c.his.id) - n.maybe[0].odds;
        if (five === before5 && pick.id !== 'dice') check(c.net === pick.vs[cell].net * (all ? 2 : 1), 'the points on the table are the points in the game');
      }
      check(JSON.stringify(nightOf(r).live!.final) === JSON.stringify(nightOf(JSON.parse(JSON.stringify(r)) as RunState).live!.final), 'the same night after a reload');
      check(r.next!.rule !== 'salary' || capTonight(r) >= r.cap - SALARY, 'the boss takes no more caps than he says');
      const wins = rng() < 0.85, before = r;
      r = afterGame(r, wins ? 100 + COVER : 80, 90, 'x');
      check(r.games.length === before.games.length + 1 && r.games[r.games.length - 1].won === wins, 'the game counts once');
      if (!wins) check(before.lives ? r.lives === before.lives - 1 && r.phase === 'ready' : r.phase === 'over', 'a loss costs the second chance, then the run');
      else if (placeOf(before)!.kind !== 'boss') check(r.men.every((m) => m.legs >= 0 && m.legs <= 100) && JSON.stringify(r.five) === JSON.stringify(before.tonight![0].five), 'energy from 0 to 100, and your starters are back');
    } else if (r.phase === 'reward') {
      const shelf = shelfOf(r), i = Math.floor(rng() * shelf.length), x = shelf[i];
      check(shelf.length === (r.staff.includes('recruit') ? 4 : 3) && new Set(shelf.map((y) => JSON.stringify(y))).size === shelf.length, 'different rewards on the shelf');
      kinds.add(x.kind);
      if (x.kind === 'coach') {
        const one = coachesFor(r)[0];
        r = hire(r, one, r.staff.length === CHAIRS ? r.staff[0] : undefined);
        check(r.staff.includes(one), 'the coach got his chair');
      } else if (x.kind === 'play') {
        const l = playsFor(r);
        check(l.length > 0 && l.every((p) => !r.book.includes(p)), 'a play you do not have');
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
check(tiredBy(100) === 0 && tiredBy(50) === 0 && tiredBy(49) === 0.5 && tiredBy(10) === 1, 'tired under 50, more under 25');
check(CALLS.every((c) => FIRST_BOOK.some((p) => PLAYS[p].strong.includes(c))), 'the first book answers every call');
check(LEARNED.length === 9 && closers > 0, `last calls were made (${closers})`);
const r: RunRival = { stop: 5, team: 'x', five: {}, cap: 70 };
check(!beaten(r, 90, 90) && beaten(r, 91, 90) && !beaten({ ...r, twist: 'cover' }, 90 + COVER - 1, 90) && beaten({ ...r, twist: 'cover' }, 90 + COVER, 90), 'who won');

const avg = averagesOf({ games: [[['A', 10, 4, 2], ['B', 30, 1, 1]], [['A', 20, 6, 4]]].map((lines) => ({ lines }) as never) });
check(avg[0].name === 'B' && avg[0].games === 1 && avg[1].pts === 15 && avg[1].reb === 5 && avg[1].ast === 3, 'averages a game, best scorer first');
check(Math.abs(looks.p / looks.n) < 0.1 && Math.abs(looks.o / looks.n) < 0.1, `his looks and the chances tell the truth (${looks.n}: ${(looks.p / looks.n).toFixed(3)}, ${(looks.o / looks.n).toFixed(3)})`);
console.log(`${runs} runs · rewards ${[...kinds].join(' ')} · events ${[...events].join(' ')}`);
console.log(failed ? `${failed} checks failed` : 'All run checks passed');
process.exit(failed ? 1 : 0);
