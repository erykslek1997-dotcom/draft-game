/**
 * How your team plays in the season ("How we play"), and the season games you play yourself: only your own games change, and only from the
 * night you said so; what you played counts; a replay gives the same game; what suits your men wins more. `npx tsx scripts/testSeasonStyle.ts [seed]`
 */
import { draftPool } from '../src/data/draftPool';
import { stretchesOf } from '../src/components/styleTalk';
import { styleAttacks, styleDefends, styleNames, styleRuns } from '../src/components/styleTalk';
import { scoutOf, seasonSoFar } from '../src/components/planScout';
import { keepGame, keepStyle, practiceOf, replayOf, seasonHome, seasonPart, setOf, styleOnNight, yourGames, type Fixture } from '../src/components/playedGames';
import type { PlayerSpan } from '../src/data/schema';
import type { Lineup } from '../src/engine/bestFive';
import { prepareStyledPairing } from '../src/engine/liveGame';
import { playLiveSeasonGame, seasonMargin, seasonSeed, simulateLiveSeason, type LiveSeasonGame, type LiveSeasonResult } from '../src/engine/liveSeason';
import { ATTACKS, beforeOf, coachOf, nextAlone, stateOf, suitsOf, type Match, type Move } from '../src/engine/planGame';
import { countedAs, packed } from '../src/engine/planSeries';
import { focusOf } from '../src/engine/planTargets';
import { HOME_IN, PRACTICE, SUITS } from '../src/engine/practice';
import { offenseRating } from '../src/engine/ratingScale';
import { hashSeed, mulberry32 } from '../src/engine/rng';
import { autoAssignRotation, primaryStarters } from '../src/engine/rotation';
import { parOf, READ, replyOf, STYLE, STYLE_DEFENSES, styleOn, wayOf, type Style, type StyleFrom } from '../src/engine/seasonStyle';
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

/* the league gets ready for what you always do */
const rivals = teams.filter((t) => t.id !== you.id), one1 = (attack: Style['attack']) => [{ from: 0, style: { defense: 'man', attack } as Style }], ready = (l: StyleFrom[], attack: Style['attack'], night: number, level?: number) => rivals.filter((t) => replyOf(l, attack, night, t.id, { seed: key, level })).length;
const nights = [0, 20, 40, 60, 80, 120, 160], grows = nights.map((n) => ready(one1('threes'), 'threes', n, 5));
ok('nobody is ready in the first weeks, then more and more', grows[0] === 0 && grows[1] === 0 && grows.every((v, i) => !i || v >= grows[i - 1]) && grows[6] > 3 && grows[6] < 13, grows.join());
ok('nobody is ready for what you do not play', ATTACKS.filter((a) => a !== 'threes').every((a) => ready(one1('threes'), a, 160, 10) === 0));
const turned: StyleFrom[] = [...one1('threes'), { from: 80, style: { defense: 'man', attack: 'pick' } }];
ok('they forget it when you play something else', ready(turned, 'threes', 160, 5) < ready(turned, 'threes', 80, 5) && ready(turned, 'pick', 90, 5) === 0 && ready(turned, 'pick', 160, 5) > 0);
let [low, high] = [0, 0];
for (let i = 0; i < 40; i++) for (const t of rivals) for (const level of [1, 10]) if (replyOf(one1('inside'), 'inside', 160, t.id, { seed: `s${i}`, level })) level === 1 ? low++ : high++;
ok('more of them in the last league than in the first', Math.abs(low / 600 - READ.most[0]) < 0.06 && Math.abs(high / 600 - READ.most[1]) < 0.06, `${low} ${high} of 600`);
{
  const way = wayOf(one1('threes'), { seed: key, level: 10 })!, foe = rivals.find((t) => way(160, t.id)!.reply)!, w = way(160, foe.id)!, [x, y] = [five(you), five(foe)], alone = prepareStyledPairing(you, foe, 0, [w.focus(x, y), {}], w.weigh).worth;
  const both = prepareStyledPairing(you, foe, 0, [w.focus(x, y), w.reply!.focus(x, y)], (raw) => w.reply!.weigh(alone, raw)).worth;
  ok('a team that is ready takes something off, and not everything', alone - both >= READ.cost[0] - 1e-9 && alone - both <= READ.cost[1] + 1e-9, `${alone.toFixed(1)} ${both.toFixed(1)}`);
  ok('in the first week he is not', way(5, foe.id)!.reply === undefined);
  const said = stretchesOf(two, you.id, yourGames(key).styles, two.dates.length, 0, (a, r, f) => replyOf(yourGames(key).styles, a, r, f, { seed: key }));
  ok('the record against teams that were ready', said.some((s) => s.ready[0] + s.ready[1] > 0) && said.every((s) => s.ready[0] <= s.won && s.ready[1] <= s.lost), JSON.stringify(said.map((s) => s.ready)));
}

/* a game of yours on the match with a plan */
const g = two.games.find((x) => own(x) && x.round > at[1] + 5)!, style = styleOnNight(key, g.round)!, side = g.aId === you.id ? 0 : 1, team = (id: string) => teams.find((t) => t.id === id)!;
const fixture: Fixture = { seed: g.seed, round: 0, a: team(g.aId), b: team(g.bId), codes: ['AAA', 'BBB'], margin: seasonMargin(teams, g), youId: you.id, before: [], home: { style } }, { match } = setOf(fixture, key)!, moves: Move[] = [{ kind: 'plan', plan: styleOn(style, match.teams[0].five, match.teams[1].five), alone: true }];
for (const ready of ['zone32', 'trap'] as const) {
  const m = setOf({ ...fixture, home: { style, ready } }, key)!.match;
  ok('whoever is ready for you opens with it', coachOf(m).opens === ready && stateOf(m, moves).plans![1].defense === ready && coachOf(match).plays === coachOf(m).plays);
}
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
  for (const d of STYLE_DEFENSES) ok('a line on a defense', /^\p{Lu}.{8,110}\.$/u.test(styleDefends(own5, d)) && !/undefined|NaN|\bnull/.test(styleDefends(own5, d)), styleDefends(own5, d));
  for (const a of ATTACKS) ok('a line on an attack', /^\p{Lu}.{8,110}\.$/u.test(styleAttacks(own5, a)) && !/undefined|NaN|\bnull/.test(styleAttacks(own5, a)), styleAttacks(own5, a));
  ok('a line on the legs', /^\p{Lu}.{8,110}\.$/u.test(styleRuns(own5)), styleRuns(own5));
}
for (const defense of STYLE_DEFENSES) for (const attack of ATTACKS) { const p = styleOn({ defense, attack }, five(you), five(opp)); ok('orders', p.defense === defense && p.attack === attack && !!p.star && !!p.stop && Object.values(styleNames({ defense, attack })).every(Boolean), JSON.stringify(p)); }

/* what suits your men is worth something, and what does not costs */
const foes = [teams[6], teams[9]], worth = (s: Style) => foes.reduce((v, b) => v + prepareStyledPairing(you, b, seasonMargin(teams, { aId: you.id, bId: b.id }), [focusOf(styleOn(s, five(you), five(b)), five(you), five(b)), {}], (raw) => raw).raw - parOf(s), 0) / foes.length;
const all = [...STYLE_DEFENSES.map((defense) => worth({ defense, attack: 'pick' })), ...ATTACKS.map((attack) => worth({ defense: 'man', attack }))];
ok('some ways suit you and some do not', Math.max(...all) > 0.5 && Math.min(...all) < -0.5 && Math.max(...all) - Math.min(...all) < 40, all.map((x) => x.toFixed(1)).join(' '));

/* what they have played they know, and every way is at home where its numbers say so */
const sum = (o: object) => Object.values(o).reduce((x: number, y) => x + (y as number), 0), all82 = two.games.filter(own).length, known82 = practiceOf(two, key, you), before1 = practiceOf(two, key, you, g.round);
ok('every game is practice', known82.games === all82 && sum(known82.practice.defense) === all82 && sum(known82.practice.attack) === all82, JSON.stringify(known82));
ok('and only the ones before', before1.games === two.games.filter((x) => own(x) && x.round < g.round).length && sum(before1.practice.attack) === before1.games);
const may: Match = { ...match, home: { known: true, games: 82, practice: { defense: { switch: 20 }, attack: { iso: 82 } } } }, his = coachOf(may), extra = (side: 0 | 1, p: Parameters<typeof suitsOf>[2]) => suitsOf(may, side, p);
ok('forty games are enough, twenty are half of it', Math.abs(extra(0, { attack: 'iso' })[0] - PRACTICE.worth - SUITS.playoffs.iso!) < 1e-9 && Math.abs(extra(0, { defense: 'switch' })[1] - PRACTICE.worth / 2) < 1e-9);
ok('they know their own way too', Math.abs(extra(1, { attack: his.plays })[0] - PRACTICE.worth - SUITS.playoffs[his.plays]!) < 1e-9 && extra(1, { defense: his.knows })[1] === PRACTICE.worth);
ok('without a season nobody knows anything', suitsOf({ ...match, home: undefined }, 0, { attack: 'iso', defense: 'man' }).every((x) => x === 0));
const gap = (a: (typeof ATTACKS)[number]) => STYLE.par.attack[a] + SUITS.playoffs[a]!, mid = ATTACKS.reduce((v, a) => v + gap(a), 0) / ATTACKS.length;
ok('the season ones are better in the season', ATTACKS.every((a) => (HOME_IN[a] === 'season' ? gap(a) < mid : HOME_IN[a] === 'playoffs' ? gap(a) > mid : Math.abs(gap(a) - mid) < 1)), ATTACKS.map((a) => `${a} ${(gap(a) - mid).toFixed(1)}`).join(' '));
ok('and so it is in the games you play', ATTACKS.every((a) => { const d = SUITS.playoffs[a]! - (SUITS.season[a] ?? 0); return HOME_IN[a] === 'season' ? d < 0 : HOME_IN[a] !== 'playoffs' || d > 0; }));

// last, because it starts another season
ok('a team left alone plays man to man', practiceOf(two, 'nothing kept', you).practice.defense.man === all82);

console.log(bad ? `✗ ${bad} of ${checks} checks` : `✓ season style: ${checks} checks, ${l.map((x) => `${x.won}-${x.lost}`).join(', ')}`);
process.exit(bad ? 1 : 0);
