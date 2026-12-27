import { useMemo, useState, type ReactNode } from 'react';
import { seasonSeed, type LiveSeasonResult } from '../engine/liveSeason';
import { stateOf, type Match, type Move, type State } from '../engine/planGame';
import { countedAs, packed, unpacked } from '../engine/planSeries';
import { theTeam } from '../engine/teamNames';
import type { Team } from '../engine/types';
import PlanGame, { type Counted } from './PlanGame';
import { rivalNamed } from './PlanPieces';
import { scoutOf, topOf } from './planScout';
import { attackSeen, defenseSeen, everybody, planLog, type Spell } from './planWords';
import { keepGame, keepMoves, setOf, yourGames, type Fixture } from './playedGames';

/** What he did longest on each end. */
function longest(match: Match, t: State): string[] {
  const men = everybody(match), log = planLog(t, 1), most = (f: (x: Spell) => string) => {
    const n = new Map<string, number>();
    for (const x of log) n.set(f(x), (n.get(f(x)) ?? 0) + x.to - x.from);
    return [...n].reduce((x, y) => (y[1] > x[1] ? y : x))[0];
  };
  return [most((x) => defenseSeen(x.plan, men)), most((x) => attackSeen(x.plan, men))];
}
/** One of your playoff games on the match with a plan: it counts, and the bracket goes on from it. */
export default function SeasonMatch({
  teams,
  season,
  fixture,
  title,
  status,
  after,
  back,
  counted,
  onPlayed,
  onBack,
  fallback,
}: {
  teams: Team[];
  season: LiveSeasonResult;
  fixture: Fixture;
  title: string;
  status: string;
  /** What the result means, once it is there. */
  after: (won: boolean) => string;
  back: string;
  /** The bracket already has the result. */
  counted: boolean;
  onPlayed: () => void;
  onBack: () => void;
  /** A roster without five starters can't play this one. */
  fallback: ReactNode;
}) {
  const league = useMemo(() => seasonSeed(teams), [teams]), [won, setWon] = useState<boolean | null>(null);
  // as it was when the game was opened: the bracket behind it changes when it ends
  const [game] = useState(() => {
    const s = setOf(fixture, league);
    if (!s) return null;
    const { match, at, kept } = s, opp = at ? fixture.a : fixture.b, now = yourGames(league).now;
    let moves: Move[] = [];
    if (now?.game === fixture.seed)
      try {
        moves = unpacked(now.moves, match);
        // the rules have changed since: a time-out that is none any more, and the game begins again
        if (moves[moves.length - 1]?.kind === 'timeout' && stateOf(match, moves).phase !== 'stop') moves = [];
        stateOf(match, moves);
      } catch {
        moves = [];
      }
    const before = fixture.before.map((g, i) => ({ us: g.final[at], them: g.final[at ? 0 : 1], top: topOf(g.lines[at ? 0 : 1], opp.roster), his: kept[i]?.his }));
    return { match, at, moves, rival: rivalNamed(opp.name, match.teams[1].code), scout: scoutOf(season, fixture.youId, opp.id, title, status, before, fixture.before.map((g, i) => ({ game: i + 1, lines: g.lines.flat() })), (id) => theTeam(teams.find((x) => x.id === id)!.name)) };
  });
  if (!game) return <>{fallback}</>;
  const { match, at } = game;
  const counts: Counted = {
    ...game,
    onMoves: (l) => keepMoves(league, fixture.seed, packed(l)),
    onOver: (l, t) => {
      keepGame(league, fixture.seed, { ...countedAs(t, at), moves: packed(l), his: longest(match, t) });
      setWon(t.score[0] > t.score[1]);
      onPlayed();
    },
    onBack,
    back,
    after: won === null ? '' : after(won),
    ready: counted,
  };
  return <PlanGame game={counts} />;
}
