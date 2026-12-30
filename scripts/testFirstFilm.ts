import { FILM_CAP, FILM_FIVE, FILM_GAME, FILM_SHAQ } from '../src/components/firstFilmCards';
import photos from '../src/data/headshotIds.json';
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
for (const c of [...FILM_FIVE, FILM_SHAQ]) {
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
}
const sum = (list: { caps: number }[]) => Math.round(10 * list.reduce((s, c) => s + c.caps, 0)) / 10;
check(sum(FILM_FIVE) <= FILM_CAP, `the five cost ${sum(FILM_FIVE)} of ${FILM_CAP}`);
check(sum([...FILM_FIVE.slice(0, 4), FILM_SHAQ]) > FILM_CAP, `with Shaq it is ${sum([...FILM_FIVE.slice(0, 4), FILM_SHAQ])}`);
check(FILM_FIVE.reduce((s, c) => s + c.pts, 0) === FILM_GAME.at(-1)![0], 'their points add up to the score');
if (bad) process.exit(1);
