/**
 * How your team plays in the season ("How we play"), and the season games you play yourself: only your own games change, and only from the
 * night you said so; what you played counts; a replay gives the same game; what suits your men wins more. `npx tsx scripts/testSeasonStyle.ts [seed]`
 */
import { draftPool } from '../src/data/draftPool';
import { stretchesOf } from '../src/components/styleTalk';
import { styleAttacks, styleDefends, styleNames, styleRuns } from '../src/components/styleTalk';
import { scoutOf, seasonSoFar } from '../src/components/planScout';
import { keepGame, keepStyle, replayOf, seasonHome, seasonPart, setOf, styleOnNight, yourGames, type Fixture } from '../src/components/playedGames';
import type { PlayerSpan } from '../src/data/schema';
import type { Lineup } from '../src/engine/bestFive';
import { prepareStyledPairing } from '../src/engine/liveGame';
import { playLiveSeasonGame, seasonMargin, seasonSeed, simulateLiveSeason, type LiveSeasonGame, type LiveSeasonResult } from '../src/engine/liveSeason';
import { ATTACKS, beforeOf, nextAlone, stateOf, type Move } from '../src/engine/planGame';
import { countedAs, packed } from '../src/engine/planSeries';
import { focusOf } from '../src/engine/planTargets';
import { offenseRating } from '../src/engine/ratingScale';
import { hashSeed, mulberry32 } from '../src/engine/rng';
import { autoAssignRotation, primaryStarters } from '../src/engine/rotation';
import { parOf, STYLE_DEFENSES, styleOn, type Style } from '../src/engine/seasonStyle';
import type { Team } from '../src/engine/types';

let bad = 0, checks = 0;
const ok = (what: string, v: boolean, more = '') => {
  checks++;
  if (!v && bad++ < 12) console.error(`✗ ${what} ${more}`);
};
/** Sixteen teams of ten good players, two a position. */
function league(seed: string): Team[] {
  const rng = mulberry32(hashSeed(seed)), out = new Set<string>(), good = [...draftPool].sort((a, b) => offenseRating(b) - offenseRating(a)).slice(0, 1400), at = (['PG', 'SG', 'SF', 'PF', 'C'] as const).map((pos) => good.filter((p) => p.primaryPosition === pos));
  const pick = (l: PlayerSpan[]): PlayerSpan => {
    const free = l.filter((p) => !out.has(p.playerName)), p = free[Math.floor(rng() * Math.min(60, free.length))];
    out.add(p.playerName);
    return p;
  };
  return Array.from({ length: 16 }, (_, i): Team => {
    const roster = [...at, ...at].map(pick);
    return { id: `t${i}`, name: `Team ${i}`, draftSlot: i + 1, isHuman: false, roster, rotation: autoAssignRotation(roster) };
  });
}

const seed = process.argv[2] ?? 'one', teams = league(`style-${seed}`), you = teams[3], key = seasonSeed(teams), five = (t: Team) => Object.fromEntries(primaryStarters(t).map((x) => [x.slot, x.player])) as Lineup, same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const own = (g: Pick<LiveSeasonGame, 'aId' | 'bId'>) => g.aId === you.id || g.bId === you.id, season = () => simulateLiveSeason(teams, key, undefined, seasonPart(key, you.id));

/* nothing said, nothing changed */
const plain = simulateLiveSeason(teams, key);
ok('a season of yours without a style is the usual one', same(season(), plain));
ok('nothing to be ready for', seasonHome(plain, key, you.id) === null);

/* another way to play from a night on */
const first: Style = { defense: 'zone23', attack: 'pick', tempo: 'push' }, then: Style = { defense: 'man', attack: 'inside', tempo: 'slow' }, at = [30, 70];
const compare = (a: LiveSeasonResult, b: LiveSeasonResult, from: number, what: string) => {
  let other = 0, changed = 0, after = 0;
  a.games.forEach((g, i) => {
    const h = b.games[i], is = same([g.final, g.lines], [h.final, h.lines]);
    if (!own(g) || g.round < from) other += is ? 0 : 1;
    else (after++, (changed += is ? 0 : 1));
  });
  ok(`${what}: only your games from that night on`, other === 0, `${other} others changed`);
  ok(`${what}: they are other games now`, after > 0 && changed / after > 0.95, `${changed} of ${after}`);
};
keepStyle(key, at[0], first);
const one = season();
compare(plain, one, at[0], 'the first style');
keepStyle(key, at[1], then);
const two = season();
compare(one, two, at[1], 'the second style');
ok('the way of a night', styleOnNight(key, 10) === null && same(styleOnNight(key, at[0]), first) && same(styleOnNight(key, 160), then));
keepStyle(key, at[0], then);
ok('a new choice for an earlier night takes the later ones away', yourGames(key).styles!.length === 1);
keepStyle(key, at[0], first);
keepStyle(key, at[1], then);
ok('the same again', same(season(), two));

/* the numbers of each way */
const l = stretchesOf(two, you.id, yourGames(key).styles, two.dates.length), row = two.standings.find((r) => r.teamId === you.id)!;
ok('three stretches add up to the record', l.length === 3 && l.reduce((v, x) => v + x.won, 0) === row.wins && l.reduce((v, x) => v + x.lost, 0) === row.losses, JSON.stringify(l.map((x) => [x.won, x.lost])));
ok('a fast team scores more than a slow one', l[1].points[0] + l[1].points[1] > l[2].points[0] + l[2].points[1] + 6, l.map((x) => (x.points[0] + x.points[1]).toFixed(0)).join());
ok('everybody has seen what you played most', same(seasonHome(two, key, you.id), l.slice(1).reduce((x, y) => (y.won + y.lost > x.won + x.lost ? y : x)).style), JSON.stringify(l.map((x) => [x.won, x.lost])));

/* the season on the way is the season at its end */
const end = seasonSoFar(two, two.dates.length);
ok('standings', same(end.standings.map((r) => [r.teamId, r.wins, r.losses]).sort(), two.standings.map((r) => [r.teamId, r.wins, r.losses]).sort()));
ok('teams', two.teamSeasons.every((t) => { const x = end.teamSeasons.find((y) => y.teamId === t.teamId)!; return x.games === t.games && Math.abs(x.for.pts - t.for.pts) < 0.5 && Math.abs(x.against.tpa - t.against.tpa) < 0.5; }));
const opp = teams[5], early = scoutOf(seasonSoFar(two, 25), you.id, opp.id, [], [], (id) => id);
ok('the scouts know the season so far', early.wins + early.losses > 5 && early.wins + early.losses < 30 && !/NaN|undefined|null/.test(JSON.stringify(early)), JSON.stringify(early).slice(0, 200));

/* a game of yours on the match with a plan */
const g = two.games.find((x) => own(x) && x.round > at[1] + 5)!, style = styleOnNight(key, g.round)!, side = g.aId === you.id ? 0 : 1, team = (id: string) => teams.find((t) => t.id === id)!;
const fixture: Fixture = { seed: g.seed, round: 0, a: team(g.aId), b: team(g.bId), codes: ['AAA', 'BBB'], margin: seasonMargin(teams, g), youId: you.id, before: [], home: { style } }, { match } = setOf(fixture, key)!, moves: Move[] = [{ kind: 'plan', plan: styleOn(style, match.teams[0].five, match.teams[1].five), alone: true }];
let t = stateOf(match, moves);
while (t.phase !== 'over') t = stateOf(match, (moves.push(nextAlone(match, t)), moves));
keepGame(key, g.seed, { ...countedAs(t, side), moves: packed(moves), before: beforeOf(t) }, false);
const three = season(), h = three.games.find((x) => x.seed === g.seed)!;
ok('the game you played counts', h.yours === true && same(h.final, countedAs(t, side).final) && h.final[side] === t.score[0]);
ok('and no other one changed', three.games.every((x, i) => x.seed === g.seed || same(x, two.games[i])));
ok('a season game is not your last playoff plan', yourGames(key).plan === undefined);
ok('its replay', same(replayOf(fixture, key)!.final, t.score));
const w = two.games.find((x) => own(x) && x.round > at[0] && x.round < at[1])!, again = playLiveSeasonGame(teams, w, seasonPart(key, you.id))!;
ok('the replay of a game with a style', same(again.final, w.final), `${again.final} ${w.final}`);

/* every way for every five: whole orders, whole sentences */
for (const team of teams) {
  const own5 = five(team);
  for (const d of STYLE_DEFENSES) ok('a line on a defense', /^[A-Z].{8,110}\.$/.test(styleDefends(own5, d)) && !/undefined|NaN|\bnull/.test(styleDefends(own5, d)), styleDefends(own5, d));
  for (const a of ATTACKS) ok('a line on an attack', /^[A-Z].{8,110}\.$/.test(styleAttacks(own5, a)) && !/undefined|NaN|\bnull/.test(styleAttacks(own5, a)), styleAttacks(own5, a));
  ok('a line on the legs', /^[A-Z].{8,110}\.$/.test(styleRuns(own5)), styleRuns(own5));
}
for (const defense of STYLE_DEFENSES) for (const attack of ATTACKS) { const p = styleOn({ defense, attack }, five(you), five(opp)); ok('orders', p.defense === defense && p.attack === attack && !!p.star && !!p.stop && Object.values(styleNames({ defense, attack })).every(Boolean), JSON.stringify(p)); }

/* what suits your men is worth something, and what does not costs */
const foes = [teams[6], teams[9]], worth = (s: Style) => foes.reduce((v, b) => v + prepareStyledPairing(you, b, seasonMargin(teams, { aId: you.id, bId: b.id }), [focusOf(styleOn(s, five(you), five(b)), five(you), five(b)), {}], (raw) => raw).raw - parOf(s), 0) / foes.length;
const all = [...STYLE_DEFENSES.map((defense) => worth({ defense, attack: 'pick' })), ...ATTACKS.map((attack) => worth({ defense: 'man', attack }))];
ok('some ways suit you and some do not', Math.max(...all) > 0.5 && Math.min(...all) < -0.5 && Math.max(...all) - Math.min(...all) < 40, all.map((x) => x.toFixed(1)).join(' '));

console.log(bad ? `✗ ${bad} of ${checks} checks` : `✓ season style: ${checks} checks, ${l.map((x) => `${x.won}-${x.lost}`).join(', ')}`);
process.exit(bad ? 1 : 0);
