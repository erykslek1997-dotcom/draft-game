/** The Run's rules (engine/run.ts): fair hands, no man in two fives, the same run every time. */
import { lineupShots } from '../src/engine/bestFive';
import { STARTER_SLOTS } from '../src/engine/positions';
import { beaten, COVER, dealt, legendOf, MACHINE, namesOf, plansFor, rewardHand, roadsAt, roomAt, RUN_STOPS, runMargin, runTeams, shelfAt, type RunRival } from '../src/engine/run';

let failed = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) failed++;
  if (!ok) console.log(`FAIL: ${what}`);
};
const seen = new Set<string>();
for (let k = 0; k < 6; k++) {
  const seed = `test${k}`, cap = 70, stop = 2 + k;
  const mine = roadsAt(`${seed}:me`, 1, 3, cap, [])[0].five, gone = namesOf(mine);
  const roads = roadsAt(seed, stop - 1, stop, cap, gone);
  check(roads.length === 2 && !roads[0].twist && Boolean(roads[1].twist), 'a straight road and a hard one');
  check(JSON.stringify(roads) === JSON.stringify(roadsAt(seed, stop - 1, stop, cap, gone)), 'the same rivals every time');
  for (const r of roads) {
    const names = namesOf(r.five);
    check(names.length === 5 && new Set(names).size === 5 && !names.some((n) => gone.includes(n)), `${r.team}: five men, none of them yours`);
    check(lineupShots(r.five) <= r.cap + 1e-6, `${r.team}: under his cap`);
    check(r.twist !== 'legends' || Boolean(legendOf(r)), 'an all-time five has its name');
    const plans = plansFor(mine, r.five, seed);
    check(plans.length === 3 && plans.every((p) => p.points >= -2 && p.points <= 4), 'three plans, -2 to +4');
    const plain: RunRival = { ...r, twist: undefined };
    check(runMargin(mine, { ...r, twist: 'road' }, plans[0], null) < runMargin(mine, plain, plans[0], null), 'his floor costs you');
  }
  const taken = [...gone, ...roads.flatMap((r) => namesOf(r.five))];
  for (let game = 1; game <= 12; game++) for (const hard of [false, true]) {
    const shelf = shelfAt(seed, game, hard, 0);
    check(shelf.length === 3 && new Set(shelf.map((r) => JSON.stringify(r))).size === 3, 'three different rewards');
    check(!shelfAt(seed, game, true, 1).some((r) => r.kind === 'life'), 'one second chance at a time');
    for (const r of shelf) {
      seen.add(r.kind);
      if (!dealt(r) || game > 4) continue;
      const slot = r.kind === 'open' || r.kind === 'year' ? STARTER_SLOTS[game % 5] : undefined;
      const hand = rewardHand(r, seed, 0, mine, cap, taken, slot), names = hand.map(([, p]) => p.playerName);
      if (r.kind === 'year') check(hand.every(([s, p]) => s === slot && p.playerName === mine[s]!.playerName && p.id !== mine[s]!.id), 'another year of the same man');
      else {
        check(hand.length === (r.kind === 'open' ? 6 : 4) && new Set(names).size === names.length, `${JSON.stringify(r)}: a full hand (${hand.length})`);
        check(!names.some((n) => taken.includes(n)), `${r.kind}: nobody who plays elsewhere`);
        if (r.kind !== 'stars') check(hand.some(([s, p]) => p.fga <= roomAt(mine, s, cap) + 1e-9), `${JSON.stringify(r)}: at least one you can pay`);
      }
    }
  }
  const teams = runTeams(seed);
  check(new Set(teams).size === teams.length && teams.length >= 2 * (RUN_STOPS + 1) + 1, 'enough different GMs');
}
check(seen.size === 13, `every reward turns up (${seen.size})`);
const last = roadsAt('test', 9, RUN_STOPS, 70, []);
check(last.length === 1 && last[0].team === MACHINE, 'the Machine comes last and alone');
check(!beaten({ twist: 'cover' }, 100, 100 - COVER + 1) && beaten({ twist: 'cover' }, 100, 100 - COVER) && beaten({}, 100, 99), 'winning by enough');
console.log(failed ? `${failed} failed` : 'All run checks passed.');
process.exit(failed ? 1 : 0);
