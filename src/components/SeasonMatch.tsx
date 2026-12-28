import { useMemo, useState, type ReactNode } from 'react';
import { seasonSeed, type LiveSeasonResult } from '../engine/liveSeason';
import { beforeOf, houseStyle, nextAlone, stateOf, type Move, type State } from '../engine/planGame';
import { countedAs, packed, unpacked } from '../engine/planSeries';
import { planOn } from '../engine/planTargets';
import { theTeam } from '../engine/teamNames';
import type { Team } from '../engine/types';
import PlanGame, { type Counted } from './PlanGame';
import { rivalNamed } from './PlanPieces';
import { scoutOf, topOf } from './planScout';
import { keepGame, keepMoves, lastPlan, setOf, yourGames, type Fixture, type YourGame } from './playedGames';

const playedIn = (at: 0 | 1, l: Move[], t: State): YourGame => ({ ...countedAs(t, at), moves: packed(l), before: beforeOf(t) });
/**
 * One of your games without you (2026-12-28, the user: "każdy mecz bym dał Play albo SIM"): with the plan you had last, or with what suits
 * your five when you have not had one yet. A part at a time, so that the page stays alive. False when a team has no five starters.
 */
export async function simYours(fixture: Fixture, league: string): Promise<boolean> {
  const s = setOf(fixture, league);
  if (!s) return false;
  const { match, at } = s, last = lastPlan(league), moves: Move[] = [{ kind: 'plan', plan: last ? planOn(last, match.teams[0].five, match.teams[1].five) : houseStyle(match), alone: true }];
  let t = stateOf(match, moves);
  while (t.phase !== 'over') {
    await new Promise((r) => window.setTimeout(r, 0));
    moves.push(nextAlone(match, t));
    t = stateOf(match, moves);
  }
  keepGame(league, fixture.seed, playedIn(at, moves, t));
  return true;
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
    const { match, at } = s, opp = at ? fixture.a : fixture.b, now = yourGames(league).now;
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
    const before = fixture.before.map((g) => ({ us: g.final[at], them: g.final[at ? 0 : 1], top: topOf(g.lines[at ? 0 : 1], opp.roster) }));
    return { match, at, moves, rival: rivalNamed(opp.name, match.teams[1].code), scout: scoutOf(season, fixture.youId, opp.id, title, status, before, fixture.before.map((g, i) => ({ game: i + 1, lines: g.lines.flat() })), (id) => theTeam(teams.find((x) => x.id === id)!.name)) };
  });
  if (!game) return <>{fallback}</>;
  const { at } = game;
  const counts: Counted = {
    ...game,
    onMoves: (l) => keepMoves(league, fixture.seed, packed(l)),
    onOver: (l, t) => {
      keepGame(league, fixture.seed, playedIn(at, l, t));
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
