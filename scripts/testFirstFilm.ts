import { cardsOf, collectionPool } from '../src/components/collectionCards';
import { FILM_BEFORE, FILM_FIVE, FILM_GAME, FILM_OWN, FILM_STAR, FILM_WALL } from '../src/components/firstFilmCards';
import flat from '../src/data/flatPhotos.json';
import photos from '../src/data/headshotIds.json';
import play from '../src/night/filmPlay.json';
import { players } from '../src/data/players';
import { teamColors } from '../src/data/teamColors';
import { spanById } from '../src/engine/bestFive';
import { primeOf } from '../src/engine/prime';
import { defenseRatingGrade, offenseRatingGrade, playmakingRatingGrade, reboundingRatingGrade, shootingGrade } from '../src/engine/ratingScale';
import { teamsForSpan } from '../src/engine/spanTeams';

/** The film a new player sees is written down by hand: the cards in it are the cards of the game, and the sums are right. */
let bad = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
};
for (const c of FILM_FIVE) {
  const p = spanById(c.id);
  if (!p) {
    check(false, `${c.name}: there is no ${c.id}`);
    continue;
  }
  const team = teamsForSpan(p)[0], letters = [offenseRatingGrade, defenseRatingGrade, shootingGrade, reboundingRatingGrade, playmakingRatingGrade].map((g) => g(p));
  const want = [p.playerName, p.spanLabel, team.code, teamColors(team.code, team.seasonEnd).primary, p.primaryPosition, primeOf(p), p.fga, ...letters].join(' ');
  const has = [c.name, c.years, c.team, c.colour, c.pos, c.prime, c.caps, ...c.letters].join(' ');
  check(want === has, `${has}${want === has ? '' : `, the game has ${want}`}`);
  check(c.name in photos, `${c.name} has a photo`);
  if (c.climb) {
    const all = players.filter((x) => x.playerName === c.name).map((x) => [x.spanLabel, primeOf(x)] as const).sort((a, b) => a[0].localeCompare(b[0])), upTo = all.slice(0, all.findIndex((x) => x[0] === c.years) + 1);
    check(JSON.stringify(upTo) === JSON.stringify(c.climb), `${c.name} from ${c.climb[0].join(': ')} to ${c.climb.at(-1)!.join(': ')}${JSON.stringify(upTo) === JSON.stringify(c.climb) ? '' : `, the game has ${JSON.stringify(upTo)}`}`);
    check(all.every((x) => x[1] <= c.prime), `${c.years} are his best years`);
  }
}
// the page of The Collection
for (const [name, prime, colour] of FILM_WALL) {
  const p = collectionPool.find((x) => x.playerName === name), t = p && teamsForSpan(p)[0], id = (photos as Record<string, string>)[name], want = p && t ? [primeOf(p), teamColors(t.code, t.seasonEnd).primary].join(' ') : 'nobody';
  check(want === [prime, colour].join(' ') && Boolean(id) && !(flat as string[]).includes(id), `${name} in The Collection: ${prime} ${colour}${want === [prime, colour].join(' ') ? '' : `, the game has ${want}`}`);
}
const own = FILM_OWN.flat(), [star] = FILM_WALL[FILM_STAR.at];
check(new Set(own).size === own.length && own.every((i) => i in FILM_WALL) && !own.includes(FILM_STAR.at) && FILM_OWN[0].map((i) => FILM_WALL[i][0]).join() === FILM_FIVE.map((c) => c.name).join(), 'each of them comes in once, the five of the game first');
const night = cardsOf(collectionPool.find((x) => x.playerName === star)!).find((c) => c.big === FILM_STAR.big);
check(night?.prime === FILM_STAR.prime && night.sub === FILM_STAR.sub && (night.usual ?? night.how) === `Bryant scores ${FILM_STAR.need} for you in a game.`, `${star}, ${FILM_STAR.big}: ${night?.prime}, ${night?.sub}. ${night?.usual ?? night?.how}`);
check(FILM_FIVE.reduce((s, c) => s + c.pts, 0) === FILM_GAME.at(-1)![0], 'their points add up to the score');
// their last trip, and the shot that turns the game
const [last] = play.frames.slice(-1), shot = play.frames.findIndex((f, k) => k > 0 && f[3] < 0 && play.frames.slice(k).every((x) => x[3] < 0)), name = FILM_FIVE[play.shooter].name;
check(FILM_BEFORE[0] < FILM_BEFORE[1] && FILM_GAME[4][0] - FILM_BEFORE[0] === 3 && FILM_GAME[4][1] === FILM_BEFORE[1], `it is ${FILM_BEFORE.join('-')} before the last shot and ${FILM_GAME[4].join('-')} after it`);
check(play.frames.every((f) => f.length === 24) && play.frames.length === Math.ceil(play.ms / 100) + 1, `${play.frames.length} frames of ten men and a ball`);
check(shot > 0 && play.frames[shot - 1][3] === play.shooter, `${name} has the ball before the shot`);
check(Math.hypot(last[0] - 25, last[1] - 5.25) < 0.2 && last[2] === 0, 'the ball ends in the basket');
check(play.foes.every((x) => x in photos), `${play.foes.join(', ')} have photos`);
if (bad) process.exit(1);
