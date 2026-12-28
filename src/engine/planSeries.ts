import type { PlayerSpan } from '../data/schema';
import type { Lineup } from './bestFive';
import { focusFits, headToHeadMargin } from './liveGame';
import type { PlayedGames } from './liveSeason';
import { menOf, type Kind, type Match, type Move, type Plan, type State, type Team as Side } from './planGame';
import { STARTER_SLOTS } from './positions';
import { offenseRating } from './ratingScale';
import { primaryStarters } from './rotation';
import type { Team } from './types';

/**
 * A playoff game of the all-time draft on the match with a plan (2026-12-26, the user: "spróbuj podpiąć to do normalnego spotkania w
 * drafcie all-time"): your drafted team against theirs, both with their own rotation, and apart by as much as the engine says.
 */
/** What a drafted five is built for: what it does best, or one star far above the rest. */
export function kindOf(five: Lineup): Kind {
  const men = menOf(five), f = focusFits(men), [a, b] = men.map(offenseRating).sort((x, y) => y - x);
  const l: [Kind, number][] = [['shooters', f.threes], ['bigs', f.inside], ['runners', f.fast], ['star', (a - b - 4) / 5]];
  return l.reduce((x, y) => (y[1] > x[1] ? y : x))[0];
}
/** A coach in the Finals sees more than one in the first round. */
const SKILL = { first: 0.55, round: 0.1 };
const side = (team: Team, code: string): Side | null => {
  const starters = primaryStarters(team);
  if (starters.length < STARTER_SLOTS.length) return null;
  const five = Object.fromEntries(starters.map((x) => [x.slot, x.player])) as Lineup, minutes = new Map<string, number>();
  for (const l of Object.values(team.rotation!.slots)) for (const { playerId, minutes: m } of l) minutes.set(playerId, (minutes.get(playerId) ?? 0) + m);
  const first = menOf(five), rest = team.roster.filter((p) => !first.includes(p)).sort((a, b) => (minutes.get(b.id) ?? 0) - (minutes.get(a.id) ?? 0));
  return { code, five, kind: kindOf(five), men: [...first, ...rest], deep: rest.filter((p) => !minutes.get(p.id)).map((p) => p.id) };
};
/** `margin`: what the engine expects of a game between the two, from your side. `round`: 0 for the first one and the play-in. */
export function matchOf(you: Team, opp: Team, margin: number, seed: string, codes: [string, string], round = 0, seen?: Plan): Match | null {
  const a = side(you, codes[0]), b = side(opp, codes[1]);
  return a && b && { seed, teams: [a, b], skill: SKILL.first + SKILL.round * round, edge: margin - headToHeadMargin(a.five, b.five), ...(seen ? { seen } : {}) };
}

/* ------------------------------ what is kept of it ------------------------------ */
/** A move without its players' cards: a game is some twenty of them, and the browser keeps every one you played. */
export type Kept = [plan: string, five?: string[], last?: string, close?: string[]] | number | 0;
/** Plans kept before 2026-12-27 were five words in this order. */
const PLAN = ['defense', 'attack', 'stop', 'star', 'hunt'] as const, WAS: Record<string, Partial<Plan>> = { defense: { defense: 'box' }, attack: { attack: 'iso' } };
/** Until 2026-12-28 running was an attack of its own. */
const ran = (p: Plan): Plan => ((p.attack as string) === 'fast' ? { ...p, attack: 'move', tempo: 'push' } : p);
const readPlan = (s: string): Plan => ran(s.startsWith('{') ? (JSON.parse(s) as Plan) : (Object.assign({}, ...s.split('|').map((v, i) => (v === 'star' && WAS[PLAN[i]]) || { [PLAN[i]]: v })) as Plan));
export const packed = (moves: Move[]): Kept[] =>
  moves.map((m): Kept => {
    if (m.kind !== 'plan') return m.kind === 'on' ? 0 : m.trip;
    const l: [string, string[], string, string[]] = [JSON.stringify(m.plan), m.five ? menOf(m.five).map((p) => p.id) : [], m.last ?? '', m.close ?? []];
    return l.slice(0, 1 + l.reduce((k, x, i) => (x.length ? i : k), 0)) as Kept;
  });
export function unpacked(kept: Kept[], m: Match): Move[] {
  const men = new Map<string, PlayerSpan>(m.teams[0].men.map((p) => [p.id, p]));
  return kept.map((x): Move => {
    if (x === 0) return { kind: 'on' };
    if (typeof x === 'number') return { kind: 'timeout', trip: x };
    const [plan, five, last, close] = x;
    return { kind: 'plan', plan: readPlan(plan), ...(five?.length ? { five: Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, men.get(five[i])!])) as Lineup } : {}), ...(last ? { last } : {}), ...(close?.length ? { close } : {}) };
  });
}
/** Its score and lines as the bracket counts them, team A first. */
export function countedAs(t: State, you: 0 | 1): PlayedGames[string] {
  const live = t.live!, end = live.moments[live.moments.length - 1].lines, of = (s: 0 | 1) => live.players[s].flatMap((p, k) => (end[s][k].min > 0 ? [{ spanId: p.id, line: { ...end[s][k] } }] : []));
  return you ? { final: [t.score[1], t.score[0]], lines: [of(1), of(0)] } : { final: [t.score[0], t.score[1]], lines: [of(0), of(1)] };
}
/** How you ended the last of these games you played, if you played any. */
export function lastPlanIn(games: (Kept[] | undefined)[], m: Match): Plan | undefined {
  for (const g of [...games].reverse()) {
    if (!g) continue;
    const plans = unpacked(g, m).flatMap((x) => (x.kind === 'plan' ? [x.plan] : []));
    if (plans.length) return plans[plans.length - 1];
  }
  return undefined;
}
