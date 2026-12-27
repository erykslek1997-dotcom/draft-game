/**
 * Playoff games you play yourself: the result counts for the right team, the other series don't change, the bracket goes on from it, and
 * the browser's copy of a game gives the same game again. `npx tsx scripts/testPlanSeries.ts [leagues]`
 */
import { draftPool } from '../src/data/draftPool';
import type { PlayerSpan } from '../src/data/schema';
import { keepGame, keepMoves, replayOf, setOf, yourGames, type Fixture } from '../src/components/playedGames';
import { simulateLivePlayoffs, type LivePlayInGame, type LivePlayoffSeries, type LiveStandingsRow, type PlayedGames } from '../src/engine/liveSeason';
import { attacksFor, defensesFor } from '../src/engine/planCoach';
import { menOf, stateOf, type Match, type Move, type State } from '../src/engine/planGame';
import { countedAs, lastPlanIn, packed, unpacked } from '../src/engine/planSeries';
import { offenseRating } from '../src/engine/ratingScale';
import { hashSeed, mulberry32 } from '../src/engine/rng';
import { autoAssignRotation } from '../src/engine/rotation';
import type { Team } from '../src/engine/types';

let bad = 0, checks = 0, games = 0, titles = 0;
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
/** A game with some time-outs, as somebody would play it. */
function played(m: Match, seed: string): { moves: Move[]; t: State } {
  const rng = mulberry32(hashSeed(seed)), any = <T,>(l: readonly T[]) => l[Math.floor(rng() * l.length)], moves: Move[] = [];
  const plan = (): Move => ({ kind: 'plan', plan: { ...any(defensesFor(m.teams[1].five)), ...any(attacksFor(m.teams[0].five, m.teams[1].five)) }, ...(rng() < 0.3 ? { close: menOf(m.teams[0].five).map((p) => p.id) } : {}) });
  moves.push(plan());
  for (;;) {
    const t = stateOf(m, moves);
    if (t.phase === 'over') return { moves, t };
    if (t.phase === 'stop') moves.push(plan());
    else {
      const p = t.parts[t.parts.length - 1], out: Move = { kind: 'timeout', trip: t.live!.moments[p.from + Math.floor((p.to - p.from) / 2)].trip };
      moves.push(rng() < 0.2 && stateOf(m, [...moves, out]).phase === 'stop' ? out : { kind: 'on' });
    }
  }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
for (let k = 0; k < Number(process.argv[2] ?? 2); k++) {
  const seed = `plan-series-${k}`, teams = league(seed), byId = new Map(teams.map((t) => [t.id, t])), standings = teams.map((t, i) => ({ teamId: t.id, wins: 60 - 2 * i, losses: 22 + 2 * i })) as unknown as LiveStandingsRow[];
  // in the play-in once, high in the table the other time
  const you = k % 2 ? 't1' : 't7';
  const run = () => simulateLivePlayoffs(teams, standings, seed, yourGames(seed).games as PlayedGames)!;
  const first = run(), fixture = (g: Pick<LivePlayInGame, 'teamAId' | 'teamBId' | 'margin' | 'seed'>, round: number, before: Fixture['before']): Fixture => ({ seed: g.seed, round, a: byId.get(g.teamAId)!, b: byId.get(g.teamBId)!, codes: ['AAA', 'BBB'], margin: g.margin, youId: you, before });
  const play = (f: Fixture) => {
    const s = setOf(f, seed)!, { moves, t } = played(s.match, f.seed), kept = JSON.parse(JSON.stringify(packed(moves))), counted = countedAs(t, s.at);
    keepMoves(seed, f.seed, kept.slice(0, 2));
    ok('the open game is kept', yourGames(seed).now?.game === f.seed);
    keepGame(seed, f.seed, { ...counted, moves: kept, his: [] });
    ok('no open game after it', yourGames(seed).now === null);
    ok('the same game from the browser', same(stateOf(s.match, unpacked(kept, s.match)).score, t.score) && same(replayOf(f, seed)?.final, t.score));
    ok('your points are yours', counted.final[s.at] === t.score[0] && counted.final[s.at ? 0 : 1] === t.score[1]);
    counted.lines.forEach((l, i) => {
      const men = new Set((i ? f.b : f.a).roster.map((p) => p.id));
      ok('lines of the right team', l.every((x) => men.has(x.spanId)) && l.reduce((v, x) => v + x.line.pts, 0) === counted.final[i], `${f.seed} ${i}`);
    });
    // a game kept before there were more ways to play
    const [old] = unpacked([['star|star|a|b|c']], s.match), [older] = unpacked([['paint|hunt|a|b|c']], s.match);
    ok('plans kept earlier still open', old.kind === 'plan' && old.plan.defense === 'box' && old.plan.attack === 'iso' && old.plan.stop === 'a' && old.plan.star === 'b' && older.kind === 'plan' && older.plan.defense === 'paint' && older.plan.attack === 'hunt' && older.plan.hunt === 'c');
    ok('the last plan is known', same(lastPlanIn([kept], s.match), [...moves].reverse().flatMap((x) => (x.kind === 'plan' ? [x.plan] : []))[0]));
    games++;
    return counted;
  };
  let po = first;
  for (let g = po.playIn.find((x) => !x.yours && [x.teamAId, x.teamBId].includes(you)); g; g = po.playIn.find((x) => !x.yours && [x.teamAId, x.teamBId].includes(you))) {
    const c = play(fixture(g, 0, [])), was = g;
    po = run();
    const now = po.playIn.find((x) => x.kind === was.kind)!;
    ok('the play-in has it', now.yours === true && same(now.final, c.final) && now.winnerId === (c.final[0] > c.final[1] ? was.teamAId : was.teamBId));
  }
  for (;;) {
    const s: LivePlayoffSeries | undefined = po.rounds.flat().find((x) => [x.teamAId, x.teamBId].includes(you) && x.games.some((g) => !g.yours)), i = s ? s.games.findIndex((g) => !g.yours) : -1;
    if (!s) break;
    const was = po, c = play(fixture({ ...s, seed: s.games[i].seed }, s.round - 1, s.games.slice(0, i)));
    po = run();
    const now = po.rounds[s.round - 1].find((x) => x.teamAId === s.teamAId && x.teamBId === s.teamBId)!;
    ok('the series has it', now.games[i].yours === true && same(now.games[i].final, c.final) && same(now.games.slice(0, i), s.games.slice(0, i)));
    const w = now.games.filter((g) => g.final[0] > g.final[1]).length;
    ok('the series ends at four', Math.max(w, now.games.length - w) === 4 && now.winnerId === (w === 4 ? s.teamAId : s.teamBId) && now.gamesWonA === w);
    ok('the other series stay', same(po.rounds[s.round - 1].filter((x) => x !== now), was.rounds[s.round - 1].filter((x) => x !== s)));
  }
  const mine = po.rounds.flat().filter((x) => [x.teamAId, x.teamBId].includes(you));
  ok('out, or champions', mine.every((x, i) => x.winnerId === you || i === mine.length - 1) && (po.championId === you) === (mine.length === 3 && mine[2].winnerId === you));
  const l = po.players.find((x) => x.teamId === you && x.games > 0);
  ok('your men have their playoff lines', !mine.length || l !== undefined);
  if (po.championId === you) titles++;
}
if (bad) {
  console.error(`✗ ${bad} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`✓ ${games} playoff games played, ${titles} titles: ${checks} checks`);
