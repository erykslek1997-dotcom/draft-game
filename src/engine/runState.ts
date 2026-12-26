import type { PlayerSpan, Position } from '../data/schema';
import { draftPool } from '../data/draftPool';
import { bestSpanByPlayer, DEAL_SIZE, lineupShots, type Lineup } from './bestFive';
import type { LiveGameResult } from './liveGame';
import { positionFitMultiplier, STARTER_SLOTS } from './positions';
import { primeOf } from './prime';
import { offenseRating, playmakingRating } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';
import { beaten, list, ROAD, type Rule, type RunRival, type Twist } from './run';
import { isGame, mapAt, ROUNDS, type Place } from './runMap';
import { duosOf, FIRST_BOOK, LEARNED, mates, matesOf, type PlayId } from './runPlays';
import { CHAIRS, CHANGERS, coach, COACHES, decadeOf, shoots } from './runStaff';
import { teamsForSpan } from './spanTeams';

/** The Run itself: eight men, three chairs, a cap that is also your money, and everything that can happen to them. Pure and seeded. */
export const RUN_CAP = 70;
export const SQUAD = 8;
export interface Man {
  span: PlayerSpan;
  /** Energy, 0 to 100: a quarter takes some, the bench and the night give some back. */
  legs: number;
}
export type Line = [name: string, pts: number, reb: number, ast: number];
export interface RunGame {
  team: string;
  round: number;
  twist?: Twist;
  rule?: Rule;
  you: number;
  them: number;
  won: boolean;
  /** The best call of the night. */
  note: string;
  /** What your five did: name, points, rebounds, assists. */
  lines?: Line[];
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
  /** Your playbook, and the plays you drilled at camp. */
  book: PlayId[];
  drilled?: PlayId[];
  /** What you called so far: the game is on, and a reload finds it still on. */
  tonight?: { play: PlayId; five: Lineup; /** Everything on this quarter, once a game. */ all?: boolean }[];
  /** Who got the ball for the last two minutes. */
  closer?: string;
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
export const UNION = { cap: 10, prime: 88 };
/** What The Union Man adds while nobody in the five is a star. */
export const unionCaps = (staff: string[], five: Lineup): number => (staff.includes('union') && list(five).every((p) => primeOf(p) <= UNION.prime) ? UNION.cap : 0);
export const capTonight = (r: RunState): number => (r.next?.rule === 'salary' ? Math.max(r.cap - SALARY, cheapest(r.men)) : r.cap) + unionCaps(r.staff, r.five);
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
export const ENERGY = { quarter: 14, sit: 8, night: 30, low: 50, empty: 25 };
export const legsAfter = (r: Pick<RunState, 'staff' | 'next'>, legs: number, plays: boolean, all = false): number => {
  if (r.staff.includes('iron')) return 100;
  const cost = ENERGY.quarter * (r.staff.includes('trainer') ? 2 / 3 : 1) * (r.next?.rule === 'legs' ? 1.5 : 1) * (all ? 2 : 1);
  return Math.round(Math.max(0, Math.min(100, plays ? legs - cost : legs + ENERGY.sit)));
};
/** Points a tired man costs his team in a quarter. */
export const tiredBy = (legs: number): number => (legs < ENERGY.empty ? 1 : legs < ENERGY.low ? 0.5 : 0);
/** What two men who really played together are worth. */
export const DUO = 2;
export interface Edge {
  label: string;
  points: number;
}
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
const tenth = (v: number) => Math.round(v * 10) / 10;
export const starOf = (five: Lineup): PlayerSpan => list(five).reduce((a, b) => (offenseRating(b) > offenseRating(a) ? b : a));
/** Everything that counts all night besides the ten men: your coaches, old teammates, the house. In points a game. */
export function edgesOf(r: RunState): Edge[] {
  const rival = r.next, bench = spans(r.men).filter((p) => !list(r.five).includes(p)), out: Edge[] = [];
  for (const id of r.staff) {
    const c = coach(id), points = c.points?.({ five: r.five, bench, cap: r.cap, rival }) ?? 0;
    if (points) out.push({ label: c.name, points });
  }
  const duo = DUO * (r.staff.includes('match') ? 2 : 1);
  for (const [a, b] of duosOf(list(r.five))) out.push({ label: `${last(a)} & ${last(b)}, old teammates`, points: duo });
  if (!rival) return out;
  if (rival.twist === 'road') out.push({ label: 'His crowd', points: -ROAD });
  if (rival.rule === 'nothree') out.push({ label: 'No threes', points: tenth(Math.max(-6, Math.min(6, (mean(list(rival.five).map(shoots)) - mean(list(r.five).map(shoots))) * 1.5))) });
  if (rival.rule === 'double') out.push({ label: 'Two men on your star', points: tenth(-6 + Math.max(0, Math.min(5, (mean(list(r.five).filter((p) => p !== starOf(r.five)).map(playmakingRating)) - 50) / 6))) });
  return out;
}
export const planKey = (r: RunState): string => `${placeKey(r)}:${r.games.length}`;
export const last = (p: PlayerSpan) => p.playerName.replace(/ (Jr\.?|Sr\.?|II|III|IV)$/, '').split(' ').slice(1).join(' ') || p.playerName;
export const linesOf = (game: LiveGameResult): Line[] =>
  game.players[0].flatMap((p, i): Line[] => {
    const l = game.box[0][game.labels[0][i]];
    return l.min > 0 ? [[p.playerName, l.pts, l.reb, l.ast]] : [];
  });
/** Everybody who has played for you this run, a game on average, best scorer first. */
export function averagesOf(r: Pick<RunState, 'games'>): { name: string; games: number; pts: number; reb: number; ast: number }[] {
  const all = new Map<string, number[]>();
  for (const g of r.games) for (const [name, ...l] of g.lines ?? []) all.set(name, [1, ...l].map((v, i) => v + (all.get(name)?.[i] ?? 0)));
  return [...all].map(([name, [n, pts, reb, ast]]) => ({ name, games: n, pts: pts / n, reb: reb / n, ast: ast / n })).sort((a, b) => b.pts - a.pts);
}

/** What a timeout gives everybody back instead of taking a quarter out of them. */
export const TIMEOUT = 20;
export const BET = { by: 10, win: 6, lose: 3 };
export const incomeOf = (r: RunState, p: Place | undefined): number => (p?.kind === 'boss' ? 3 : p?.kind === 'hard' ? 2 : 1) + (has(r, 'agent') ? 1 : 0);
export function afterGame(r: RunState, you: number, them: number, note: string, lines?: Line[]): RunState {
  const rival = r.next!, at = placeOf(r), won = beaten(rival, you, them), called = r.tonight ?? [];
  // Every quarter as it was played, then a night's sleep.
  const men = r.men.map((m) => ({ ...m, legs: Math.min(100, called.reduce((v, q) => (q.play === 'time' ? Math.min(100, v + TIMEOUT) : legsAfter(r, v, list(q.five).some((p) => p.id === m.span.id), q.all)), m.legs) + ENERGY.night) }));
  let out: RunState = { ...r, men, five: called[0]?.five ?? r.five, tonight: undefined, closer: undefined, bet: undefined, games: [...r.games, { team: rival.team, round: r.round, twist: rival.twist, rule: rival.rule, you, them, won, note, lines }] };
  if (r.bet) out = you - them >= BET.by ? { ...out, cap: out.cap + BET.win } : lower(out, BET.lose);
  if (!won) return r.lives ? { ...out, lives: r.lives - 1 } : { ...out, phase: 'over' };
  out = { ...out, cap: out.cap + incomeOf(r, at), last: rival, next: undefined, hand: undefined, phase: 'reward' };
  if (at?.kind !== 'boss') return out;
  // A round is over: everybody goes home for a night.
  out.men = out.men.map((m) => ({ ...m, legs: 100 }));
  return r.round === ROUNDS ? { ...out, phase: 'over', won: true } : out;
}

/* ------------------------------ the road ------------------------------ */
const moved = (r: RunState, p: Place, rival?: RunRival): RunState => ({
  ...r, step: p.step, lane: p.lane, walked: [...(r.walked ?? []), `${p.step}:${p.lane}`], next: rival, last: undefined, hand: undefined, sold: undefined, stock: undefined, tonight: undefined, closer: undefined,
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
export const mayGoFor = (r: RunState, p: PlayerSpan, name: string): boolean => mayGo({ ...r, men: [...r.men, { span: p, legs: 100 }] }, name);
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
  return settle({ ...r, men: [...men, { span: p, legs: 100 }] });
}
export const trade = (r: RunState, name: string, p: PlayerSpan): RunState => settle({ ...r, men: r.men.map((m) => (m.span.playerName === name ? { ...m, span: p } : m)) });
export const hire = (r: RunState, id: string, out?: string): RunState => ({ ...r, staff: [...r.staff.filter((c) => c !== out), id].slice(-CHAIRS) });
export const rested = (r: RunState): RunState => ({ ...r, men: r.men.map((m) => ({ ...m, legs: 100 })) });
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
  | { kind: 'raid' | 'caps' | 'redraw' | 'year' | 'bargain' | 'raid2' | 'caps7' | 'life' | 'stars' | 'open' | 'coach' | 'play' | 'mate' }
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
/** His old teammates who are not with you yet. */
export const oldMates = (r: RunState, p: PlayerSpan): PlayerSpan[] => {
  const gone = nameTaken(r);
  return matesOf(p).filter((q) => !gone.includes(q.playerName));
};
export function shelfOf(r: RunState): Reward[] {
  const rng = mulberry32(hashSeed(`${placeKey(r)}:shelf`)), at = placeOf(r), mix = <T,>(l: T[]) => mixed(l, rng);
  const any = <T,>(l: readonly T[]): T => l[Math.floor(rng() * l.length)];
  const draw: Reward = { kind: 'draw', slot: any(STARTER_SLOTS) };
  const themed = mix<Reward>([{ kind: 'decade', decade: any([1970, 1980, 1990, 2000, 2010]) }, { kind: 'club', club: any(Object.keys(CLUBS)) }, { kind: 'bargain' }, { kind: 'year' }, { kind: 'mate' }]).filter((x) => (x.kind !== 'mate' || r.men.some((m) => oldMates(r, m.span).length)) && (x.kind !== 'year' || r.men.some((m) => yearsOf(m.span).length)));
  const perk: Reward = rng() < 0.65 ? { kind: 'caps' } : { kind: 'redraw' };
  const top = mix<Reward>([{ kind: 'raid2' }, { kind: 'caps7' }, { kind: 'stars' }, { kind: 'open' }, ...(r.lives ? [] : [{ kind: 'life' } as Reward])]);
  const more = has(r, 'recruit') ? 1 : 0;
  const learn: Reward[] = LEARNED.every((p) => r.book.includes(p)) ? [] : [{ kind: 'play' }];
  if (at?.kind === 'boss') return [{ kind: 'coach' }, ...top.slice(0, 2 + more)];
  if (at?.kind === 'hard') return [...top.slice(0, 2), ...mix<Reward>([themed[0], { kind: 'raid' }, { kind: 'coach' }, ...learn]).slice(0, 1 + more)];
  // The first win always offers a new play; after that every other one does.
  const first = mix<Reward>([{ kind: 'raid' }, draw, themed[0]]), book = learn.length > 0 && (winsOf(r) <= 1 || rng() < 0.5);
  return [first[0], ...(book ? learn : [first[1]]), ...mix<Reward>([...(book ? [first[1]] : []), first[2], themed[1], perk, { kind: 'coach' }]).slice(0, 1 + more)];
}
/** Rewards that are cards to choose from. */
export const dealt = (r: Reward): boolean => !['caps', 'caps7', 'redraw', 'life', 'coach', 'play'].includes(r.kind);
export function handOf(r: RunState, x: Reward): PlayerSpan[] {
  const h = r.hand!, k = `${placeKey(r)}:${x.kind}:${h.n}`, gone = nameTaken(r);
  switch (x.kind) {
    case 'raid': case 'raid2': return list(r.last!.five).filter((p) => !gone.includes(p.playerName));
    case 'draw': return menLike(k, (p) => p.primaryPosition === x.slot, gone);
    case 'open': return h.slot ? menLike(k, (p) => p.primaryPosition === h.slot, gone, 6) : [];
    case 'year': return h.man ? yearsOf(r.men.find((m) => m.span.playerName === h.man)!.span) : [];
    case 'mate': return h.man ? mixed(oldMates(r, r.men.find((m) => m.span.playerName === h.man)!.span).slice(0, 8), mulberry32(hashSeed(k))).slice(0, DEAL_SIZE) : [];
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
/** Three plays you could learn. */
export const playsFor = (r: RunState): PlayId[] => mixed(LEARNED.filter((p) => !r.book.includes(p)), mulberry32(hashSeed(`${placeKey(r)}:plays`))).slice(0, 3);
export const learn = (r: RunState, p: PlayId): RunState => ({ ...r, book: [...r.book, p] });
export const drill = (r: RunState, p: PlayId): RunState => ({ ...r, drilled: [...(r.drilled ?? []), p] });
/** Three coaches who are looking for work. */
export const coachesFor = (r: RunState, key = ''): string[] => mixed(COACHES.filter((c) => !r.staff.includes(c.id)), mulberry32(hashSeed(`${placeKey(r)}:coaches${key}`))).slice(0, 3).map((c) => c.id);

/* ------------------------------ the stops ------------------------------ */
/** A signing's fee at the market. */
export const FEE = 1;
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
  const tired = r.men.filter((m) => m.legs < 80).length;
  const all: (RunEvent & { when: boolean })[] = [
    { id: 'bet', when: true, title: 'The owner’s bet', line: `Win the next game by ${BET.by} or more and he gives you ${BET.win} caps. Don’t, and he takes ${BET.lose}.`, yes: 'Take the bet', can: true, go: (x) => ({ ...x, bet: true }) },
    { id: 'two', when: true, title: 'Two for one', line: `They want ${star.playerName}. They give you two.`, yes: 'Make the trade', men: two, can: two.length === 2 && mayGo({ ...r, men: [...r.men, { span: two[0], legs: 100 }] }, star.playerName), go: (x) => sign({ ...x, men: x.men.filter((m) => m.span !== star), five: x.five }, two[0]), joins: [two[1]] },
    { id: 'legend', when: Boolean(legend), title: 'A phone call', line: `${legend?.playerName} wants to play for you. It costs 5 caps.`, yes: 'Pay 5 caps', men: legend && [legend], can: canPay(r, 5), go: (x) => lower(x, 5), joins: legend && [legend] },
    { id: 'gym', when: tired < 6, title: 'The old gym', line: 'Your starters play all night against the locals. The best of them wants to come along, and your five lose 40 energy.', yes: 'Take him', men: walk && [walk], can: Boolean(walk), go: (x) => ({ ...x, men: x.men.map((m) => (five.includes(m.span) ? { ...m, legs: Math.max(0, m.legs - 40) } : m)) }), joins: walk && [walk] },
    { id: 'swap', when: Boolean(old), title: 'Staff meeting', line: old ? `${coach(old).name} wants out. ${coach(fresh).name} wants in: ${coach(fresh).line}` : '', yes: 'Shake hands', can: true, go: (x) => hire(x, fresh, old) },
    { id: 'box', when: Boolean(box), title: 'The sealed envelope', line: 'One name inside, PRIME 80 or better. You read it after you pay 2 caps.', yes: 'Open it for 2 caps', can: canPay(r, 2), go: (x) => lower(x, 2), joins: box && [box] },
    { id: 'off', when: tired >= 3, title: 'A night off', line: 'The hotel has a pool. Two caps, and everybody is back at 100 energy.', yes: 'Pay 2 caps', can: canPay(r, 2), go: (x) => rested(lower(x, 2)) },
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
/** What you build your eight from: five men at every position, six for the bench, three coaches. All face up. */
export interface Board {
  coaches: string[];
  at: Record<Position, PlayerSpan[]>;
  bench: PlayerSpan[];
}
export const BENCH = 3;
/** Pairs of old teammates on a board, at least. */
const BOARD_DUOS = 4;
/** The shelf of a position, dearest to cheapest: PRIME from and to, and what he may cost. No steals: those are found on the road. */
const TIERS: [number, number, number, number][] = [[89, 95, 18, 40], [84, 88, 15, 20], [80, 84, 12, 16], [77, 81, 9, 13], [74, 77, 5, 9.5]];
export function boardAt(seed: string): Board {
  const rng = mulberry32(hashSeed(`${seed}:board`)), gone = new Set<string>();
  // A player first, then his years: a long career is no likelier than a short one.
  const one = (all: PlayerSpan[], ok: (p: PlayerSpan) => boolean): PlayerSpan => {
    const l = all.filter((p) => !gone.has(p.playerName) && ok(p)), names = [...new Set(l.map((p) => p.playerName))], name = names[Math.floor(rng() * names.length)];
    const years = l.filter((p) => p.playerName === name);
    gone.add(name);
    return years[Math.floor(rng() * years.length)];
  };
  const at = Object.fromEntries(STARTER_SLOTS.map((s) => [s, TIERS.map(([from, to, low, high]) => one(draftPool, (p) => p.primaryPosition === s && p.fga >= low && p.fga <= high && primeOf(p) >= from && primeOf(p) <= to)).sort((a, b) => b.fga - a.fga)])) as Record<Position, PlayerSpan[]>;
  // A few of them played together: a man of one shelf makes room for an old teammate of someone at another position.
  for (let n = 0, tries = 0; n < BOARD_DUOS && tries < 150; tries++) {
    const s = STARTER_SLOTS[Math.floor(rng() * 5)], t = STARTER_SLOTS[Math.floor(rng() * 5)], star = at[s][Math.floor(rng() * 5)], i = Math.floor(rng() * 5), [from, to, low, high] = TIERS[i];
    if (s === t || STARTER_SLOTS.some((x) => at[x].some((p) => mates(p, star) || mates(p, at[t][i])))) continue;
    const found = draftPool.filter((p) => p.primaryPosition === t && p.fga >= low && p.fga <= high && primeOf(p) >= from && primeOf(p) <= to && !gone.has(p.playerName) && mates(star, p));
    if (!found.length) continue;
    const p = found[Math.floor(rng() * found.length)];
    gone.add(p.playerName);
    at[t] = at[t].map((q, k) => (k === i ? p : q)).sort((a, b) => b.fga - a.fga);
    n++;
  }
  const bench = [['PG', 'SG'], ['PG', 'SG'], ['SG', 'SF'], ['SF', 'PF'], ['PF', 'C'], ['C']].map((ps) => one(talented(), (p) => ps.includes(p.primaryPosition) && p.fga <= 11 && primeOf(p) >= 76 && primeOf(p) <= 81));
  // Coaches somebody here could play for: one of these boards has to give him three points under the cap.
  const five = (): Lineup => Object.fromEntries(STARTER_SLOTS.map((s) => [s, at[s][Math.floor(rng() * at[s].length)]]));
  const tries = Array.from({ length: 500 }, five).filter((l) => lineupShots(l) <= RUN_CAP);
  const paying = COACHES.filter((c) => c.points && !CHANGERS.includes(c.id) && tries.some((l) => c.points!({ five: l, bench, cap: RUN_CAP }) >= 3));
  const coaches = [...mixed(paying, rng).slice(0, 2).map((c) => c.id), mixed(CHANGERS, rng)[0]];
  return { coaches, at, bench };
}
/** What the five may still cost at `slot`, with the cheapest man kept in mind for every position still open. */
export const roomFor = (b: Board, five: Lineup, slot: Position, staff: string[] = []): number =>
  RUN_CAP + unionCaps(staff, { ...five, [slot]: undefined }) - STARTER_SLOTS.reduce((v, s) => v + (s === slot ? 0 : (five[s]?.fga ?? Math.min(...b.at[s].map((p) => p.fga)))), 0);
/** Whether this man still fits there: a star costs you The Union Man's caps. */
export const fitsAt = (b: Board, five: Lineup, slot: Position, p: PlayerSpan, staff: string[]): boolean =>
  p.fga <= roomFor(b, five, slot, staff) - (primeOf(p) > UNION.prime ? unionCaps(staff, { ...five, [slot]: undefined }) : 0) + 1e-9;
export interface Squad {
  coach: string;
  five: Lineup;
  bench: PlayerSpan[];
}
export const newRun = (seed: string, s: Squad): RunState => ({
  seed, cap: RUN_CAP, men: [...list(s.five), ...s.bench].map((span) => ({ span, legs: 100 })), five: s.five, staff: [s.coach], lives: 1, redraws: 0, book: [...FIRST_BOOK], round: 1, step: -1, lane: 1, phase: 'map', games: [],
});
