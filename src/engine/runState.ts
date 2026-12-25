import type { PlayerSpan, Position } from '../data/schema';
import { draftPool } from '../data/draftPool';
import { bestSpanByPlayer, DEAL_SIZE, lineupShots, type Lineup } from './bestFive';
import { fullFiveRating } from './leagueAi';
import { headToHeadMargin, type GamePlan, type GamePlans, type LiveGameResult } from './liveGame';
import { positionFitMultiplier, STARTER_SLOTS } from './positions';
import { primeOf } from './prime';
import { defenseRating, offenseRating, playmakingRating, reboundingRating } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';
import { beaten, list, plansFor, ROAD, type Plan, type Rule, type RunRival, type Twist } from './run';
import { isGame, mapAt, ROUNDS, type Place } from './runMap';
import { atLeast, CHAIRS, coach, COACHES, decadeOf, LETTERS, shoots } from './runStaff';
import { teamsForSpan } from './spanTeams';

/** The Run itself: eight men, three chairs, a cap that is also your money, and everything that can happen to them. Pure and seeded. */
export const RUN_CAP = 70;
export const SQUAD = 8;
export interface Man {
  span: PlayerSpan;
  /** Games he has played in a row. */
  worn: number;
}
export interface RunGame {
  team: string;
  round: number;
  twist?: Twist;
  rule?: Rule;
  you: number;
  them: number;
  won: boolean;
  /** What came of your plan. */
  note: string;
  took?: string;
}
export interface RunState {
  seed: string;
  /** What the five on the floor may cost. Coaches, signings and favors are paid out of it. */
  cap: number;
  men: Man[];
  five: Lineup;
  staff: string[];
  /** Losses the run still survives, and hands you may throw back. */
  lives: number;
  redraws: number;
  round: number;
  /** Where you stand on this round's map; -1 before its first step. */
  step: number;
  lane: number;
  /** The places you stood at this round (`step:lane`). */
  walked?: string[];
  phase: 'map' | 'ready' | 'reward' | 'market' | 'camp' | 'event' | 'over';
  next?: RunRival;
  last?: RunRival;
  /** The plan you tipped off with: the game is on, and a reload finds it still on. */
  plan?: number;
  /** The owner's bet rides on the next game. */
  bet?: boolean;
  /** The reward you opened (`i`), which draw it is, the position or man chosen first, men already taken, the draw already turned over. */
  hand?: { i: number; n: number; slot?: Position; man?: string; taken: number; seen?: number };
  /** What this market (or this reward) has on offer, by id, and what you already took from it. */
  stock?: { coaches: string[]; men: PlayerSpan[] };
  sold?: string[];
  /** Men at the door while eight are already in: someone goes, or they do. */
  door?: { span: PlayerSpan; from: 'win' | 'market' | 'event' }[];
  games: RunGame[];
  won?: boolean;
  best?: boolean;
}
export const winsOf = (r: Pick<RunState, 'games'>): number => r.games.filter((g) => g.won).length;
export const placeKey = (r: RunState): string => `${r.seed}:${r.round}:${r.step}:${r.lane}`;
export const placeOf = (r: RunState): Place | undefined => mapAt(r.seed, r.round).find((p) => p.step === r.step && p.lane === r.lane);
const mixed = <T,>(l: T[], rng: () => number): T[] => l.map((x) => ({ x, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.x);
const spans = (men: Man[]) => men.map((m) => m.span);
export const has = (r: RunState, id: string): boolean => r.staff.includes(id);

/* ------------------------------ the five ------------------------------ */
export const canPlay = (p: PlayerSpan, slot: Position): boolean => positionFitMultiplier(p, slot) >= 0.8;
/** Every way to field five of these men, cheapest or best first; null when they cannot cover the positions within `cap`. */
function field(men: PlayerSpan[], cap: number, worth: (p: PlayerSpan, slot: Position) => number): Lineup | null {
  let best: Lineup | null = null, top = -Infinity;
  const go = (i: number, five: Lineup, cost: number, v: number) => {
    if (cost > cap + 1e-9) return;
    if (i === 5) {
      if (v > top) {
        top = v;
        best = { ...five };
      }
      return;
    }
    const slot = STARTER_SLOTS[i];
    for (const p of men) if (!Object.values(five).includes(p) && canPlay(p, slot)) go(i + 1, { ...five, [slot]: p }, cost + p.fga, v + worth(p, slot));
  };
  go(0, {}, 0, 0);
  return best;
}
export const cheapest = (men: Man[]): number => {
  const l = field(spans(men), Infinity, (p) => -p.fga);
  return l ? lineupShots(l) : Infinity;
};
export const strongest = (men: Man[], cap: number): Lineup | null => field(spans(men), cap, (p, s) => primeOf(p) * positionFitMultiplier(p, s));
export const mayGo = (r: RunState, name: string): boolean => cheapest(r.men.filter((m) => m.span.playerName !== name)) <= r.cap + 1e-9;
export const canPay = (r: RunState, caps: number): boolean => r.cap - caps >= cheapest(r.men) - 1e-9;
const lower = (r: RunState, caps: number): RunState => ({ ...r, cap: Math.max(r.cap - caps, cheapest(r.men)) });
/** The cap for this game: one boss takes some of it away. */
export const SALARY = 8;
export const capTonight = (r: RunState): number => (r.next?.rule === 'salary' ? Math.max(r.cap - SALARY, cheapest(r.men)) : r.cap);
/** Your five after the squad changed: whoever left is replaced by the best the bench has. */
function settle(r: RunState): RunState {
  const names = new Set(r.men.map((m) => m.span.playerName)), now = new Map(r.men.map((m) => [m.span.playerName, m.span]));
  const five: Lineup = {};
  for (const s of STARTER_SLOTS) {
    const p = r.five[s];
    if (p && names.has(p.playerName) && canPlay(now.get(p.playerName)!, s)) five[s] = now.get(p.playerName)!;
  }
  if (list(five).length === 5) return { ...r, five };
  for (const s of STARTER_SLOTS) {
    if (five[s]) continue;
    const spare = spans(r.men).filter((p) => !Object.values(five).includes(p) && canPlay(p, s)).sort((a, b) => primeOf(b) - primeOf(a))[0];
    if (spare) five[s] = spare;
  }
  return { ...r, five: list(five).length === 5 ? five : (strongest(r.men, r.cap) ?? strongest(r.men, Infinity)!) };
}
/** Put a man of the squad at a slot; whoever stood there takes his place, if he can, or sits down. Null when it cannot be done. */
export function place(r: RunState, name: string, slot: Position): RunState | null {
  const p = r.men.find((m) => m.span.playerName === name)!.span, was = STARTER_SLOTS.find((s) => r.five[s]?.playerName === name), out = r.five[slot];
  if (!canPlay(p, slot) || was === slot || (was && out && !canPlay(out, was))) return null;
  return { ...r, five: { ...r.five, ...(was ? { [was]: out } : {}), [slot]: p } };
}

/* ------------------------------ the night ------------------------------ */
/** Points a man loses the team after `worn` games in a row. */
export const tiredBy = (r: Pick<RunState, 'staff'>, worn: number): number => Math.min(3, Math.max(0, worn - 1 - (r.staff.includes('trainer') ? 1 : 0)));
export interface Edge {
  label: string;
  points: number;
}
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
const tenth = (v: number) => Math.round(v * 10) / 10;
export const starOf = (five: Lineup): PlayerSpan => list(five).reduce((a, b) => (offenseRating(b) > offenseRating(a) ? b : a));
/** Everything that counts tonight besides the ten men: your coaches, tired legs, the house. */
export function edgesOf(r: RunState): Edge[] {
  const rival = r.next!, bench = spans(r.men).filter((p) => !list(r.five).includes(p)), out: Edge[] = [];
  for (const id of r.staff) {
    const c = coach(id), points = c.points?.({ five: r.five, bench, cap: r.cap, rival }) ?? 0;
    if (points) out.push({ label: c.name, points });
  }
  const tired = r.men.filter((m) => list(r.five).includes(m.span)).reduce((v, m) => v + tiredBy(r, m.worn), 0) * (rival.rule === 'legs' ? 2 : 1);
  if (tired) out.push({ label: 'Tired men', points: -tired });
  if (rival.twist === 'road') out.push({ label: 'His crowd', points: -ROAD });
  if (rival.rule === 'nothree') out.push({ label: 'No threes', points: tenth(Math.max(-6, Math.min(6, (mean(list(rival.five).map(shoots)) - mean(list(r.five).map(shoots))) * 1.5))) });
  if (rival.rule === 'double') out.push({ label: 'Two men on your star', points: tenth(-6 + Math.max(0, Math.min(5, (mean(list(r.five).filter((p) => p !== starOf(r.five)).map(playmakingRating)) - 50) / 6))) });
  return out;
}
/** Your three plans for it, his answer counted in; a boss who has read you leaves two. */
export function plansTonight(r: RunState): Plan[] {
  const key = `${placeKey(r)}:${r.games.length}`, plans = plansFor(r.five, r.next!.five, key);
  const worth = plans.map((p) => (has(r, 'analyst') && p.points > 0 ? { ...p, points: tenth(p.points * 1.5) } : p));
  if (r.next!.rule !== 'read') return worth;
  const top = worth.reduce((a, b) => (b.points > a.points ? b : a));
  return worth.filter((p) => p !== top);
}
export const planKey = (r: RunState): string => `${placeKey(r)}:${r.games.length}`;
export const marginOf = (r: RunState, plan: Plan, his: Plan | null): number =>
  headToHeadMargin(r.five, r.next!.five) + plan.points - (his?.points ?? 0) + edgesOf(r).reduce((v, e) => v + e.points, 0);
/** The plans the way the game plays them: who guards whom, who shoots, what the house forbids. */
export function gamePlans(r: RunState, plan: Plan, his: Plan | null): GamePlans {
  const told = (p: Plan | null): GamePlan => ({ kind: p?.kind ?? 'none', you: p?.you?.id, him: p?.him?.id, points: Math.min(4, p?.points ?? 0), noThrees: r.next!.rule === 'nothree' });
  return [{ ...told(plan), doubled: r.next!.rule === 'double' ? starOf(r.five).id : undefined }, told(his)];
}
const last = (p: PlayerSpan) => p.playerName.replace(/ (Jr\.?|Sr\.?|II|III|IV)$/, '').split(' ').slice(1).join(' ') || p.playerName;
/** What came of the plan, in the box score's own numbers. */
export function noteOf(plan: Plan, game: LiveGameResult): string {
  const line = (side: 0 | 1, p: PlayerSpan) => game.box[side][game.labels[side][game.players[side].findIndex((q) => q.id === p.id)]];
  const sum = (side: 0 | 1, f: (l: { reb: number; tpm: number; ast: number }) => number) => Object.values(game.box[side]).reduce((v, l) => v + f(l), 0);
  if (plan.kind === 'attack') return `${last(plan.you!)}: ${line(0, plan.you!).pts} points`;
  if (plan.kind === 'lock') return `${last(plan.him!)} on ${last(plan.you!)}: ${line(1, plan.him!).pts} points`;
  const f = { glass: (l: { reb: number }) => l.reb, threes: (l: { tpm: number }) => l.tpm, pass: (l: { ast: number }) => l.ast }[plan.kind];
  return `${{ glass: 'Rebounds', threes: 'Threes', pass: 'Assists' }[plan.kind]} ${sum(0, f as never)}–${sum(1, f as never)}`;
}

export const BET = { by: 10, win: 6, lose: 3 };
export const incomeOf = (r: RunState, p: Place | undefined): number => (p?.kind === 'boss' ? 3 : p?.kind === 'hard' ? 2 : 1) + (has(r, 'agent') ? 1 : 0);
export function afterGame(r: RunState, you: number, them: number, note: string): RunState {
  const rival = r.next!, at = placeOf(r), won = beaten(rival, you, them), starts = list(r.five);
  const men = r.men.map((m) => ({ ...m, worn: starts.includes(m.span) ? m.worn + 1 : 0 }));
  let out: RunState = { ...r, men, plan: undefined, bet: undefined, games: [...r.games, { team: rival.team, round: r.round, twist: rival.twist, rule: rival.rule, you, them, won, note }] };
  if (r.bet) out = you - them >= BET.by ? { ...out, cap: out.cap + BET.win } : lower(out, BET.lose);
  if (!won) return r.lives ? { ...out, lives: r.lives - 1 } : { ...out, phase: 'over' };
  out = { ...out, cap: out.cap + incomeOf(r, at), last: rival, next: undefined, hand: undefined, phase: 'reward' };
  if (at?.kind !== 'boss') return out;
  // A round is over: everybody goes home for a night.
  out.men = out.men.map((m) => ({ ...m, worn: 0 }));
  return r.round === ROUNDS ? { ...out, phase: 'over', won: true } : out;
}

/* ------------------------------ the road ------------------------------ */
const moved = (r: RunState, p: Place, rival?: RunRival): RunState => ({
  ...r, step: p.step, lane: p.lane, walked: [...(r.walked ?? []), `${p.step}:${p.lane}`], next: rival, last: undefined, hand: undefined, sold: undefined, stock: undefined, plan: undefined,
  phase: isGame(p) ? 'ready' : (p.kind as 'market' | 'camp' | 'event'),
});
export const goTo = (r: RunState, p: Place, rival?: RunRival): RunState => {
  const out = moved(r, p, rival);
  return p.kind === 'market' ? { ...out, stock: { coaches: coachesFor(out), men: marketMen(out) }, sold: [] } : out;
};
/** Done here: back to the map, or on to the next round's. */
export function onward(r: RunState): RunState {
  const boss = placeOf(r)?.kind === 'boss';
  return { ...r, hand: undefined, last: undefined, sold: undefined, stock: undefined, phase: 'map', ...(boss ? { round: r.round + 1, step: -1, lane: 1, walked: [] } : {}) };
}

/* ------------------------------ the squad ------------------------------ */
export const nameTaken = (r: RunState): string[] => r.men.map((m) => m.span.playerName);
/** A man joins; with eight already here someone goes. */
export const mayGoFor = (r: RunState, p: PlayerSpan, name: string): boolean => mayGo({ ...r, men: [...r.men, { span: p, worn: 0 }] }, name);
/** He comes in if there is room; with eight he waits at the door until someone goes. */
export const knock = (r: RunState, span: PlayerSpan, from: 'win' | 'market' | 'event'): RunState =>
  r.men.length < SQUAD ? answered(sign(r, span), span, from) : { ...r, door: [...(r.door ?? []), { span, from }] };
const answered = (r: RunState, p: PlayerSpan, from: 'win' | 'market' | 'event'): RunState =>
  from === 'market' ? { ...lower(r, FEE), sold: [...(r.sold ?? []), p.id] } : from === 'win' ? wrote(r, p.playerName) : r;
/** The man at the door gets in for `out`, or walks away. */
export function atDoor(r: RunState, out: string | null): RunState {
  const [d, ...rest] = r.door!, next = { ...r, door: rest.length ? rest : undefined };
  return out === null ? next : answered(sign(next, d.span, out), d.span, d.from);
}
export function sign(r: RunState, p: PlayerSpan, out?: string): RunState {
  const men = r.men.filter((m) => m.span.playerName !== out);
  return settle({ ...r, men: [...men, { span: p, worn: 0 }] });
}
export const trade = (r: RunState, name: string, p: PlayerSpan): RunState => settle({ ...r, men: r.men.map((m) => (m.span.playerName === name ? { ...m, span: p } : m)) });
export const hire = (r: RunState, id: string, out?: string): RunState => ({ ...r, staff: [...r.staff.filter((c) => c !== out), id].slice(-CHAIRS) });
export const rested = (r: RunState): RunState => ({ ...r, men: r.men.map((m) => ({ ...m, worn: 0 })) });
export const paid = lower;

const talented = (() => {
  let memo: PlayerSpan[] | null = null;
  return () => (memo ??= [...bestSpanByPlayer().values()].filter((p) => primeOf(p) >= 74));
})();
/** `size` men of a kind nobody here has, different positions first; the first of them at a price that leaves room for four more. */
function menLike(key: string, ok: (p: PlayerSpan) => boolean, gone: string[], size = DEAL_SIZE): PlayerSpan[] {
  const all = mixed(talented().filter((p) => !gone.includes(p.playerName) && ok(p)), mulberry32(hashSeed(key))), out = all.filter((p) => p.fga <= 14).slice(0, 1);
  for (const spread of [true, false]) for (const p of all) if (out.length < size && !out.includes(p) && (!spread || !out.some((q) => q.primaryPosition === p.primaryPosition))) out.push(p);
  return out.sort((a, b) => STARTER_SLOTS.indexOf(a.primaryPosition) - STARTER_SLOTS.indexOf(b.primaryPosition));
}
/** His other seasons, spread over his career. */
export function yearsOf(p: PlayerSpan): PlayerSpan[] {
  const all = draftPool.filter((q) => q.playerName === p.playerName && q.id !== p.id).sort((a, b) => a.spanLabel.localeCompare(b.spanLabel));
  if (all.length <= DEAL_SIZE) return all;
  return Array.from({ length: DEAL_SIZE }, (_, i) => all[Math.round((i * (all.length - 1)) / (DEAL_SIZE - 1))]);
}

/* ------------------------------ the rewards ------------------------------ */
export type Reward =
  | { kind: 'raid' | 'caps' | 'redraw' | 'year' | 'bargain' | 'raid2' | 'caps7' | 'life' | 'stars' | 'open' | 'coach' }
  | { kind: 'draw'; slot: Position }
  | { kind: 'decade'; decade: number }
  | { kind: 'club'; club: string };
export const SMALL_CAPS = 3;
export const BIG_CAPS = 7;
export const BARGAIN = 8;
/** Clubs with enough good players to fill a hand (team code: the city a card says). */
export const CLUBS: Record<string, string> = {
  ATL: 'Atlanta', BOS: 'Boston', CHI: 'Chicago', CLE: 'Cleveland', DAL: 'Dallas', DEN: 'Denver', DET: 'Detroit', GSW: 'Golden State', HOU: 'Houston', IND: 'Indiana',
  LAL: 'Los Angeles', MIA: 'Miami', MIL: 'Milwaukee', MIN: 'Minnesota', NYK: 'New York', ORL: 'Orlando', PHI: 'Philadelphia', PHX: 'Phoenix', POR: 'Portland', SAC: 'Sacramento',
  SAS: 'San Antonio', TOR: 'Toronto', UTA: 'Utah', WAS: 'Washington',
};
/** What you choose from after a win: three rewards (four with a scout). Behind a hard game or a boss they come from the top shelf. */
export function shelfOf(r: RunState): Reward[] {
  const rng = mulberry32(hashSeed(`${placeKey(r)}:shelf`)), at = placeOf(r), mix = <T,>(l: T[]) => mixed(l, rng);
  const any = <T,>(l: readonly T[]): T => l[Math.floor(rng() * l.length)];
  const draw: Reward = { kind: 'draw', slot: any(STARTER_SLOTS) };
  const themed = mix<Reward>([{ kind: 'decade', decade: any([1970, 1980, 1990, 2000, 2010]) }, { kind: 'club', club: any(Object.keys(CLUBS)) }, { kind: 'bargain' }, { kind: 'year' }]);
  const perk: Reward = rng() < 0.65 ? { kind: 'caps' } : { kind: 'redraw' };
  const top = mix<Reward>([{ kind: 'raid2' }, { kind: 'caps7' }, { kind: 'stars' }, { kind: 'open' }, ...(r.lives ? [] : [{ kind: 'life' } as Reward])]);
  const more = has(r, 'scout') ? 1 : 0;
  if (at?.kind === 'boss') return [{ kind: 'coach' }, ...top.slice(0, 2 + more)];
  if (at?.kind === 'hard') return [...top.slice(0, 2), ...mix<Reward>([themed[0], { kind: 'raid' }, { kind: 'coach' }]).slice(0, 1 + more)];
  const first = mix<Reward>([{ kind: 'raid' }, draw]);
  return [first[0], themed[0], ...mix<Reward>([first[1], themed[1], perk, perk, { kind: 'coach' }]).slice(0, 1 + more)];
}
/** Rewards that are cards to choose from. */
export const dealt = (r: Reward): boolean => !['caps', 'caps7', 'redraw', 'life', 'coach'].includes(r.kind);
export function handOf(r: RunState, x: Reward): PlayerSpan[] {
  const h = r.hand!, k = `${placeKey(r)}:${x.kind}:${h.n}`, gone = nameTaken(r);
  switch (x.kind) {
    case 'raid': case 'raid2': return list(r.last!.five).filter((p) => !gone.includes(p.playerName));
    case 'draw': return menLike(k, (p) => p.primaryPosition === x.slot, gone);
    case 'open': return h.slot ? menLike(k, (p) => p.primaryPosition === h.slot, gone, 6) : [];
    case 'year': return h.man ? yearsOf(r.men.find((m) => m.span.playerName === h.man)!.span) : [];
    case 'decade': return menLike(k, (p) => decadeOf(p) === x.decade, gone);
    case 'club': return menLike(k, (p) => teamsForSpan(p)[0]?.code === x.club, gone);
    case 'bargain': return menLike(k, (p) => p.fga <= BARGAIN && primeOf(p) >= 77, gone);
    case 'stars': return menLike(k, (p) => primeOf(p) >= 90, gone);
    default: return [];
  }
}
/** The plain ones, taken at once. */
export function takePerk(r: RunState, x: Reward): RunState {
  if (x.kind === 'caps') return { ...r, cap: r.cap + SMALL_CAPS };
  if (x.kind === 'caps7') return { ...r, cap: r.cap + BIG_CAPS };
  if (x.kind === 'redraw') return { ...r, redraws: r.redraws + 1 };
  if (x.kind === 'life') return { ...r, lives: r.lives + 1 };
  return r;
}
export const wrote = (r: RunState, took: string): RunState => ({ ...r, games: r.games.map((g, i) => (i === r.games.length - 1 ? { ...g, took: g.took ? `${g.took}, ${took}` : took } : g)) });
/** Three coaches who are looking for work. */
export const coachesFor = (r: RunState, key = ''): string[] => mixed(COACHES.filter((c) => !r.staff.includes(c.id)), mulberry32(hashSeed(`${placeKey(r)}:coaches${key}`))).slice(0, 3).map((c) => c.id);

/* ------------------------------ the stops ------------------------------ */
/** A signing's fee at the market. */
export const FEE = 1;
export const CAMP_CAPS = 2;
export const marketMen = (r: RunState): PlayerSpan[] => menLike(`${placeKey(r)}:market`, (p) => primeOf(p) >= 78, nameTaken(r), 4);
export interface RunEvent {
  id: string;
  title: string;
  line: string;
  /** What saying yes is called; the other button always walks on. */
  yes: string;
  /** Someone to look at before you decide. */
  men?: PlayerSpan[];
  can: boolean;
  /** Men who join (with eight here someone must go), or the run as it is after a yes. */
  go: (r: RunState) => RunState;
  joins?: PlayerSpan[];
}
export function eventOf(r: RunState): RunEvent {
  const key = placeKey(r), rng = mulberry32(hashSeed(`${key}:event`)), gone = nameTaken(r), five = list(r.five);
  const star = spans(r.men).reduce((a, b) => (primeOf(b) > primeOf(a) ? b : a)), legend = menLike(`${key}:legend`, (p) => primeOf(p) >= 93, gone, 1)[0], box = menLike(`${key}:box`, (p) => primeOf(p) >= 80, gone, 1)[0];
  const two = menLike(`${key}:two`, (p) => primeOf(p) >= 84 && primeOf(p) <= 89 && p.fga <= 16, gone, 2), walk = menLike(`${key}:walk`, (p) => primeOf(p) >= 82 && primeOf(p) <= 87, gone, 1)[0];
  const old = r.staff[Math.floor(rng() * r.staff.length)], fresh = coachesFor(r, ':event')[0];
  const tired = r.men.filter((m) => m.worn > 0).length;
  const all: (RunEvent & { when: boolean })[] = [
    { id: 'bet', when: true, title: 'The owner’s bet', line: `Win the next game by ${BET.by} or more and he gives you ${BET.win} caps. Don’t, and he takes ${BET.lose}.`, yes: 'Take the bet', can: true, go: (x) => ({ ...x, bet: true }) },
    { id: 'two', when: true, title: 'Two for one', line: `They want ${star.playerName}. They give you two.`, yes: 'Make the trade', men: two, can: mayGo({ ...r, men: [...r.men, ...two.map((span) => ({ span, worn: 0 }))] }, star.playerName), go: (x) => sign({ ...x, men: x.men.filter((m) => m.span !== star), five: x.five }, two[0]), joins: [two[1]] },
    { id: 'legend', when: Boolean(legend), title: 'A phone call', line: `${legend?.playerName} wants to play for you. It costs 5 caps.`, yes: 'Pay 5 caps', men: legend && [legend], can: canPay(r, 5), go: (x) => lower(x, 5), joins: legend && [legend] },
    { id: 'gym', when: tired < 6, title: 'The old gym', line: 'Your starters play all night against the locals. The best of them wants to come along, and your five wake up tired.', yes: 'Take him', men: walk && [walk], can: Boolean(walk), go: (x) => ({ ...x, men: x.men.map((m) => (five.includes(m.span) ? { ...m, worn: Math.max(m.worn, 1) + 1 } : m)) }), joins: walk && [walk] },
    { id: 'swap', when: Boolean(old), title: 'Staff meeting', line: old ? `${coach(old).name} wants out. ${coach(fresh).name} wants in: ${coach(fresh).line}` : '', yes: 'Shake hands', can: true, go: (x) => hire(x, fresh, old) },
    { id: 'box', when: Boolean(box), title: 'The sealed envelope', line: 'One name inside, PRIME 80 or better. You read it after you pay 2 caps.', yes: 'Open it for 2 caps', can: canPay(r, 2), go: (x) => lower(x, 2), joins: box && [box] },
    { id: 'off', when: tired >= 3, title: 'A night off', line: 'The hotel has a pool. Two caps, and everybody wakes up fresh.', yes: 'Pay 2 caps', can: canPay(r, 2), go: (x) => rested(lower(x, 2)) },
    { id: 'favor', when: !r.lives, title: 'A favor', line: 'The commissioner can make one loss disappear. It costs 5 caps.', yes: 'Pay 5 caps', can: canPay(r, 5), go: (x) => ({ ...lower(x, 5), lives: x.lives + 1 }) },
  ];
  const can = all.filter((e) => e.when);
  // The same one never waits twice in a run.
  const order = mixed(all.map((e) => e.id), mulberry32(hashSeed(`${r.seed}:events`))), at = (r.round - 1) * 2 + (r.step > 1 ? 1 : 0);
  for (let i = 0; i < order.length; i++) {
    const e = can.find((x) => x.id === order[(at + i) % order.length]);
    if (e) return e;
  }
  return can[0];
}

/* ------------------------------ the start ------------------------------ */
export interface Squad {
  name: string;
  line: string;
  coach: string;
  men: PlayerSpan[];
  five: Lineup;
}
const era = (d: number, name: string): Theme => ({ name, line: `Everybody from the ${d === 2000 ? '2000s' : `${d}s`}.`, coach: `d${d}`, ok: (p) => decadeOf(p) === d });
interface Theme {
  name: string;
  line: string;
  coach: string;
  ok: (p: PlayerSpan) => boolean;
  /** One man of the five must be this good. */
  star?: number;
}
const THEMES: Theme[][] = [
  [era(1980, 'Class of the Eighties'), era(1990, 'Class of the Nineties'), era(2000, 'Class of the 2000s'), era(2010, 'Class of the 2010s')],
  [
    { name: 'The Gunners', line: 'Five shooters and all the room in the world.', coach: 'shot', ok: (p) => shoots(p) >= LETTERS.indexOf('B') },
    { name: 'The Wall', line: 'Nobody scores easily on them.', coach: 'brick', ok: (p) => atLeast(defenseRating(p), 'B') },
    { name: 'The Passers', line: 'Everybody can run the show.', coach: 'passer', ok: (p) => atLeast(playmakingRating(p), p.primaryPosition === 'C' ? 'C' : 'B-') },
    { name: 'The Glass Eaters', line: 'Every miss is theirs.', coach: 'board', ok: (p) => atLeast(reboundingRating(p), ['PF', 'C'].includes(p.primaryPosition) ? 'B+' : 'C') },
  ],
  [
    { name: 'One Star', line: 'A great one and four who help him.', coach: 'star', ok: (p) => primeOf(p) >= 93 || primeOf(p) <= 82, star: 93 },
    { name: 'No Stars', line: 'Nobody famous, nobody weak.', coach: 'union', ok: (p) => primeOf(p) <= 86 && primeOf(p) >= 78 },
    { name: 'The Bargains', line: 'They cost nothing. Spend the rest.', coach: 'thrift', ok: (p) => p.fga < 10.5 },
  ],
];
/** How strong a squad to start with is (the full-five rating), and what its bench is worth. */
const START_RATING = 72;
/** Three squads to begin with, one of an era, one of a skill, one of a budget: as strong as one another, each with a coach who fits. */
export function squadsAt(seed: string): Squad[] {
  return THEMES.map((group, g) => {
    const rng = mulberry32(hashSeed(`${seed}:squad:${g}`)), t = group[Math.floor(rng() * group.length)], c = coach(t.coach);
    const pool = talented().filter((p) => primeOf(p) >= 75 && t.ok(p)), at = STARTER_SLOTS.map((s) => pool.filter((p) => p.primaryPosition === s && (!t.star || primeOf(p) < t.star)));
    const stars = pool.filter((p) => t.star && primeOf(p) >= t.star);
    let five: Lineup = {}, off = Infinity;
    for (let k = 0, tries = 0; k < 40 && tries < 4000; tries++) {
      const l: Lineup = {};
      STARTER_SLOTS.forEach((s, i) => (l[s] = at[i][Math.floor(rng() * at[i].length)]));
      if (t.star) {
        const p = stars[Math.floor(rng() * stars.length)];
        l[p.primaryPosition] = p;
      }
      const cost = lineupShots(l);
      if (list(l).length < 5 || cost > RUN_CAP || (cost < RUN_CAP - 8 && t.coach !== 'thrift')) continue;
      k++;
      const d = Math.abs(fullFiveRating(list(l)) - START_RATING) + ((c.points?.({ five: l, bench: [], cap: RUN_CAP }) ?? 0) >= 3 ? 0 : 4);
      if (d < off) {
        off = d;
        five = l;
      }
    }
    // The bench: a guard, a wing and a big who can step in without breaking the cap.
    const names = list(five).map((p) => p.playerName), bench = [['PG', 'SG'], ['SG', 'SF'], ['PF', 'C']].map((ps) => {
      const l = talented().filter((p) => !names.includes(p.playerName) && ps.includes(p.primaryPosition) && p.fga <= 11 && primeOf(p) >= 76 && primeOf(p) <= 81), p = l[Math.floor(rng() * l.length)];
      names.push(p.playerName);
      return p;
    });
    return { name: t.name, line: t.line, coach: t.coach, men: [...list(five), ...bench], five };
  });
}
export const newRun = (seed: string, s: Squad): RunState => ({
  seed, cap: RUN_CAP, men: s.men.map((span) => ({ span, worn: 0 })), five: s.five, staff: [s.coach], lives: 1, redraws: 0, round: 1, step: -1, lane: 1, phase: 'map', games: [],
});
