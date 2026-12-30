import { writeFileSync } from 'node:fs';
import { FLOOR, tripOf } from '../src/components/planFloor';
import { Sim } from '../src/components/planMoves';
import { shotsOf } from '../src/components/planShots';
import { FILM_FIVE } from '../src/components/firstFilmCards';
import { players } from '../src/data/players';
import { spanById, type Lineup } from '../src/engine/bestFive';
import { tripsOf, usualGame } from '../src/engine/liveGame';
import { menOf, type State } from '../src/engine/planGame';

/**
 * The game at the end of the film for a first visit (`night/FirstFilm.tsx`): the engine plays it, the floor of the live game runs its last
 * trip, and `src/night/filmPlay.json` keeps where everybody was ten times a second, so that the film needs neither: the ball (feet from the left, feet
 * from the baseline, how high, whose it is) and then ten men, ours first. To take another game, change the seed, run `npx tsx scripts/recordFirstFilm.ts` and copy the score and the points it prints into `firstFilmCards.ts`.
 */
const SEED = process.argv[2] ?? 'last8711', OUT = process.argv[3] ?? 'src/night/filmPlay.json', LAST = Number(process.argv[4] ?? 3.6), HZ = 10;
const pick = (name: string, years: string) => players.find((p) => p.playerName === name && p.spanLabel === years)!;
const [PG, SG, SF, PF, C] = FILM_FIVE.map((c) => spanById(c.id)!);
const ours = { PG, SG, SF, PF, C } as Lineup, theirs = { PG: pick('Steve Nash', '2004-06'), SG: pick('Kobe Bryant', '2007-09'), SF: pick('Kawhi Leonard', '2015-17'), PF: pick('Dirk Nowitzki', '2005-07'), C: pick('Bill Russell', '1964-66') } as Lineup;
const g = usualGame([ours, theirs], tripsOf([ours, theirs]), SEED), n = g.moments.length, sum = (l: number[], k: number) => l.slice(0, k).reduce((a, b) => a + b, 0);
const live = { ...g, players: [ours, theirs].map((f) => menOf(f)) } as unknown as NonNullable<State['live']>;
console.log(`${g.final.join('-')}, after the quarters ${[0, 1, 2, 3, 4].map((k) => `[${sum(g.quarters[0], k)}, ${sum(g.quarters[1], k)}]`).join(', ')}`);
console.log(Object.entries(g.box[0]).map(([name, l]) => `${name} ${l.pts}`).join(', '));
const plan = { defense: 'man', attack: 'motion' }, parts = [{ from: 0, to: n, plans: [plan, plan], fives: [ours, theirs] }] as unknown as State['parts'];
const trip = tripOf(live, parts, shotsOf(live, SEED), n - 1)!, long = g.moments[n - 2].left - g.moments[n - 1].left, sim = new Sim(SEED);
console.log(`${long.toFixed(1)} seconds left at ${g.moments[n - 2].score.join('-')}: ${g.moments[n - 1].play!.text}`, trip.how, trip.shots);
sim.start(trip, long, null);
type Pt = [number, number];
/** Only the end of it is in the film. The faces are drawn this large, and nobody stands on anybody's. */
const FROM = Math.max(1, long - LAST), APART = 4.6, r = (v: number) => Math.round(v * 10) / 10, at = ([x, y]: Pt): Pt => [trip.off ? FLOOR.wide - y : y, trip.off ? FLOOR.long - x : x], frames: number[][] = [];
for (let k = 0, n = Math.ceil((long - FROM) * HZ - 1e-6); k <= n; k++) {
  const t = Math.min(long, FROM + k / HZ);
  sim.step(t);
  const b = sim.ball(), men = [...sim.men[trip.off], ...sim.men[1 - trip.off]].map((m) => at(m.at)), by = b.by?.[0] === trip.off ? b.by[1] : -1, ball = at(b.at), hand: Pt = by < 0 ? [0, 0] : [ball[0] - men[by][0], ball[1] - men[by][1]];
  for (let again = 0; again < 6; again++)
    men.forEach((p, i) => men.forEach((q, j) => {
      const dx = p[0] - q[0], dy = p[1] - q[1], d = Math.hypot(dx, dy) || 0.01, gap = APART - d;
      // our man stays where he is, the other one gives way
      if (j > i && gap > 0) [men[i], men[j]] = i < 5 && j > 4 ? [p, [q[0] - (dx / d) * gap, q[1] - (dy / d) * gap]] : [[p[0] + (dx / d) * gap * 0.5, p[1] + (dy / d) * gap * 0.5], [q[0] - (dx / d) * gap * 0.5, q[1] - (dy / d) * gap * 0.5]];
    }));
  frames.push([...(by < 0 ? ball : [men[by][0] + hand[0], men[by][1] + hand[1]]).map(r), r(b.high), by, ...men.flat().map(r)]);
}
// it is through the rim
frames[frames.length - 1][2] = 0;
writeFileSync(OUT, `${JSON.stringify({ ms: Math.round((long - FROM) * 1000), shooter: trip.shots[0].seat, foes: menOf(theirs).map((p) => p.playerName), frames })}\n`);
