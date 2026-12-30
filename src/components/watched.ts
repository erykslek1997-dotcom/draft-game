import { floors } from '../broadcast/floor';
import type { GameMoment, LiveGameResult } from '../engine/liveGame';
import type { Lineup } from '../engine/bestFive';
import { clocked, linesOf, menOf, seated, type Clock, type Match, type Move, type Part, type Plan, type Side, type State } from '../engine/planGame';
import { planOn } from '../engine/planTargets';
import { STARTER_SLOTS } from '../engine/positions';

/**
 * A game that is already decided (another team's, an online one, one of yours you play again), as the match with a plan shows its own
 * (2026-12-28, the user: one match screen in every mode). Nobody has a plan in it and nobody stops it; it is cut where men come in.
 */
export interface Told {
  match: Match;
  /** As `stateOf`: the game after so many of its parts. */
  stateOf: (moves: Move[]) => State;
  /** All of it, and the moves that lead there. */
  whole: Move[];
}
const turn = <T,>([a, b]: [T, T]): [T, T] => [b, a];
const other = (s: 0 | 1) => (1 - s) as 0 | 1;
/** The same game with the other team on the left. */
export function turned(g: LiveGameResult): LiveGameResult {
  const moments = g.moments.map((m): GameMoment => ({ ...m, score: turn(m.score), lines: turn(m.lines), play: m.play && { ...m.play, side: other(m.play.side) }, ...(m.off === undefined ? {} : { off: other(m.off) }) }));
  return { ...g, moments, final: turn(g.final), quarters: turn(g.quarters), box: turn(g.box), players: turn(g.players), labels: turn(g.labels), expectedMargin: -g.expectedMargin };
}
/** Whose trip it was and the misses they got back: the match with a plan writes them down, for another game the lines say so. */
function told(moments: GameMoment[], seed: string): GameMoment[] {
  if (moments.some((m) => m.off !== undefined)) return moments;
  return clocked(moments, seed).map((m, i, l) => {
    const was = l[i - 1]?.lines, more = (s: Side, key: 'fga' | 'fta' | 'tov' | 'reb') => m.lines[s].reduce((v, x, k) => v + x[key] - (was?.[s][k][key] ?? 0), 0);
    const has = ([0, 1] as const).filter((s) => more(s, 'fga') || more(s, 'tov') || more(s, 'fta')), off = has.length === 1 ? has[0] : m.play?.side;
    return off === undefined ? m : { ...m, off, second: more(off, 'reb') };
  });
}
const none: Plan = { defense: 'man', attack: 'move', stop: '', star: '', hunt: '' };
const clock = (m: GameMoment): Clock => ({ quarter: m.quarter, left: m.left });

export function toldOf(game: LiveGameResult, seed: string, codes: [string, string]): Told {
  const live: LiveGameResult = { ...game, moments: told(game.moments, seed) }, l = live.moments, on = floors(live), first = on.find(Boolean) ?? [[0, 1, 2, 3, 4], [0, 1, 2, 3, 4]];
  const five = (s: Side, k: number[]): Lineup => seated(Object.fromEntries(STARTER_SLOTS.map((slot, i) => [slot, live.players[s][k[i]]])) as Lineup);
  const parts: Part[] = [], key = (i: number) => JSON.stringify((on[i] ?? first).map((x) => [...x].sort((a, b) => a - b)));
  for (let from = 0; from < l.length; ) {
    let to = from + 1;
    while (to < l.length && (!on[to] || key(to) === key(from))) to++;
    const [a, b] = on[from] ?? first, fives: [Lineup, Lineup] = [five(0, a), five(1, b)];
    parts.push({ plans: [planOn(none, fives[0], fives[1]), planOn(none, fives[1], fives[0])], fives, energy: [{}, {}], from, to, began: from ? clock(l[from - 1]) : { quarter: 0, left: 2880 }, ended: clock(l[to - 1]) });
    from = to;
  }
  const match: Match = { seed, skill: 0, teams: ([0, 1] as const).map((s) => ({ code: codes[s], kind: 'star' as const, five: parts[0].fives[s], men: [...menOf(parts[0].fives[s]), ...live.players[s].filter((p) => !menOf(parts[0].fives[s]).includes(p))] })) as Match['teams'] };
  const states = parts.map((p, k): State => ({
    phase: k === parts.length - 1 ? 'over' : 'on', clock: p.ended, trip: 0, spot: 0, ball: 0, live, score: l[p.to - 1].score, parts: parts.slice(0, k + 1), plans: p.plans, wanted: [], closing: [], away: [], stops: [], energy: [{}, {}], lines: linesOf(live, p.to), stretches: [], before: null,
  }));
  return { match, stateOf: (moves) => states[Math.min(Math.max(1, moves.length), states.length) - 1], whole: states.map(() => ({ kind: 'on' as const })) };
}
