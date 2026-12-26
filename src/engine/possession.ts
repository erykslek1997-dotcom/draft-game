import type { Position } from '../data/schema';
import { hashSeed, mulberry32 } from './rng';

/**
 * A game played with cards (2026-12-26, the user: "to musi być takie sexy, nie taki bajer byle był, tylko faktycznie ciekawa
 * mini-gierka"). Every possession is a duel: you play a card, he answers it, and every answer closes one thing and opens another.
 * You take what is open or play on; the clock runs, he learns what you like, and the more he has to move the more he gives up.
 * On his ball it is the same table from the other side: you choose what to take away and what to leave him.
 *
 * The short game (2026-12-26, the user: "trwa długo i mało daje w tych pierwszych kwartach"): a quarter is one card. He shows his
 * plan, you play the card that beats it, and whoever takes the quarter takes something along to the last minutes. There every ball
 * is played out, and there the game is decided. What you showed him early he remembers.
 * Pure and seeded: the same seed and the same moves are the same game. No player data here, only `Man` (see `possessionMan.ts`).
 */
export interface Man {
  id: string;
  /** Surname, as said on the floor. */
  name: string;
  full: string;
  season: string;
  pos: Position;
  height: number;
  weight: number;
  /** How often an ordinary, guarded shot of his goes in, 0 to 1. */
  three: number;
  mid: number;
  rim: number;
  post: number;
  ft: number;
  /** 0 to 1: the ball in his hands, his screens, his first step, his feet without the ball, a pass out of the post. */
  pass: number;
  screen: number;
  drive: number;
  cut: number;
  move: number;
  /** 0 to 1: against jumpers and drives, at the rim, his hands. */
  perim: number;
  paint: number;
  hands: number;
  /** Letters for the cards: shooting, scoring inside, defense, passing. */
  letters: { shot: string; inside: string; def: string; pass: string };
}

export type Act = 'screen' | 'drive' | 'post' | 'off' | 'cut' | 'hand' | 'iso';
export type Trick = 'slip' | 'fake' | 'spin';
export type CardId = Act | Trick;
export const ACTS: Act[] = ['screen', 'drive', 'post', 'off', 'cut', 'hand', 'iso'];
/** What each trick is a trick on. */
export const TRICKS: Record<Trick, Act[]> = { slip: ['screen', 'hand'], fake: ['off', 'hand', 'iso'], spin: ['drive', 'post', 'iso'] };
export const isTrick = (c: CardId): c is Trick => c === 'slip' || c === 'fake' || c === 'spin';
/** The three things a defense can do about each action. */
export type Answer = 'switch' | 'drop' | 'trap' | 'help' | 'stay' | 'wall' | 'double' | 'single' | 'front' | 'chase' | 'under' | 'jump' | 'asleep' | 'tag' | 'sag' | 'shade' | 'alone' | 'reach';
export const ANSWERS: Record<Act, [Answer, Answer, Answer]> = {
  screen: ['switch', 'drop', 'trap'],
  drive: ['help', 'stay', 'wall'],
  post: ['double', 'single', 'front'],
  off: ['chase', 'under', 'jump'],
  cut: ['asleep', 'tag', 'sag'],
  hand: ['chase', 'under', 'switch'],
  iso: ['shade', 'alone', 'reach'],
};
/** Seconds a card takes off the 24. */
export const SECONDS: Record<CardId, number> = { screen: 6, drive: 5, post: 7, off: 7, cut: 4, hand: 6, iso: 7, slip: 4, fake: 3, spin: 4 };

export type Kind = 'three' | 'mid' | 'rim' | 'post';
/** How it is finished: this is what the floor draws. */
export type Finish = 'pull' | 'catch' | 'lob' | 'cut' | 'drive' | 'floater' | 'hook' | 'power' | 'step';
export interface Shot {
  man: number;
  kind: Kind;
  how: Finish;
  /** The name of the play it finishes. */
  play: string;
  pts: 2 | 3;
  chance: number;
  /** The defense gave this one up; the others are always there. */
  gift: boolean;
}
export interface Card {
  id: string;
  card: CardId;
  man: number;
}
export type StopId = 'wall' | 'lock' | 'fly' | 'steal' | 'charge';
export interface StopCard {
  id: StopId;
  man: number;
  used?: boolean;
}
/** One thing that happened on the floor, for the picture and the words. */
export interface Step {
  type: 'step';
  side: 0 | 1;
  card: CardId;
  /** Whose card, who had the ball or gets it, who was left alone, who set the screen. */
  man: number;
  ball: number;
  target: number;
  screener: number;
  answer?: Answer;
  /** He was waiting for it: nothing opened. */
  read?: boolean;
  lost?: boolean;
  /** A trick worked, or nobody fell for it. */
  fooled?: boolean;
  holder: number;
  /** Who guards whom after it. */
  on: number[];
}
export interface Ending {
  type: 'end';
  side: 0 | 1;
  shot?: Shot;
  good: boolean;
  pts: number;
  /** The free throw of an and-one: undefined without one. */
  extra?: boolean;
  andOne?: boolean;
  /** Who blocked it, stole it, drew the charge, put it back in. */
  block?: number;
  steal?: number;
  charge?: number;
  putback?: number;
  /** Nobody got a shot off. */
  late?: boolean;
  stop?: StopId;
  /** The points of the whole quarter in the first three; after that what the shot was worth. */
  run: [number, number];
  /** He took the quarter, and this with it. */
  gain?: Perk<HisPerkId>;
}
export type Phase = 'attack' | 'answer' | 'stop' | 'end' | 'pick' | 'over';

/** A coach on the other side: what his men do without thinking, how well he reads, how fast he learns. */
export interface Coach {
  /** Liking for each of the three answers, by action. */
  habits: Record<Act, [number, number, number]>;
  /** 0 to 1. */
  iq: number;
}
/** The four ways he can defend a whole quarter: each is one of his three answers to every card. */
export type PlanId = 'switch' | 'paint' | 'press' | 'home';
export const PLANS: Record<PlanId, Record<Act, Answer>> = {
  switch: { screen: 'switch', drive: 'stay', post: 'single', off: 'jump', cut: 'asleep', hand: 'switch', iso: 'alone' },
  paint: { screen: 'drop', drive: 'wall', post: 'double', off: 'under', cut: 'tag', hand: 'under', iso: 'shade' },
  press: { screen: 'trap', drive: 'help', post: 'front', off: 'chase', cut: 'asleep', hand: 'chase', iso: 'reach' },
  home: { screen: 'drop', drive: 'stay', post: 'single', off: 'chase', cut: 'sag', hand: 'chase', iso: 'alone' },
};
/** What a quarter gives to whoever takes it, for the last minutes. */
export type PerkId = 'and' | 'stop' | 'timeout' | 'film' | 'hot' | 'forget' | 'foul';
export type HisPerkId = 'hot' | 'reads' | 'shadow';
export interface Perk<T extends string = PerkId> {
  id: T;
  /** The man it is about: yours (`stop`, `hot`, `shadow`) or his (`foul`, his `hot`). */
  man?: number;
  /** What he knows now (`reads`). */
  act?: Act;
}
export interface Setup {
  seed: string;
  /** Plays in the last minutes: four in an ordinary game, six against a boss. */
  finish?: 4 | 6;
  you: Man[];
  him: Man[];
  coach: Coach;
  /** What the engine expects over a whole game, for you. */
  edge: number;
}

export interface Game {
  setup: Setup;
  rng: () => number;
  /** Everything you did, so a game can be played again from its seed. */
  moves: string[];
  phase: Phase;
  score: [number, number];
  /** Which play; 0 to 2 are the first three quarters. */
  at: number;
  plays: { quarter: number; side: 0 | 1 }[];
  clock: number;
  holder: number;
  on: number[];
  /** Times the defense had to move in this possession. */
  bent: number;
  shots: Shot[];
  hand: Card[];
  deck: Card[];
  gone: Card[];
  stops: StopCard[];
  andOne: boolean;
  /** How he defends this ball, and how often he keeps to it. */
  plan?: { id: PlanId; sure: number };
  /** What the quarter is played for. */
  stake?: { yours: Perk[]; his: Perk<HisPerkId> };
  /** What each of the first three quarters gave, in order. */
  won: ({ side: 0; perk?: Perk } | { side: 1; perk: Perk<HisPerkId> })[];
  timeout: boolean;
  film: boolean;
  /** How often he has seen it lately (0 to 3), and what a basket taught him. */
  heat: Record<Act, number>;
  learned: Partial<Record<Answer, number>>;
  hot: [number[], number[]];
  tired: [number[], number[]];
  /** On his ball: what he runs, and what you answered last time. */
  his?: { act: Act; man: number; ball: number; target: number; screener: number };
  lastAnswer: Partial<Record<Act, Answer>>;
  used: Set<CardId>;
  /** How long the log was when this play began. */
  from: number;
  /** The score at the end of each quarter. */
  quarters: [number, number][];
  log: (Step | Ending)[];
  endings: { at: number; side: 0 | 1; end: Ending; score: [number, number] }[];
  names: Set<string>;
}

export const HAND = 4;
const START_CLOCK = 24;
/** Every time he has to move, the next hole is this much bigger. */
export const BEND = 0.065;
const OPEN = 0.045;
const HOT = 0.04;
const TIRED = 0.05;
export const AND_ONE = 0.1;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* ------------------------------ the deck ------------------------------ */
const big = (m: Man) => m.pos === 'PF' || m.pos === 'C';
/** How much each card is his. */
export function fits(m: Man): Record<Act, number> {
  return {
    screen: big(m) ? m.screen + 0.12 : m.screen - 0.4,
    drive: m.drive + (big(m) ? -0.3 : 0),
    post: big(m) ? m.post * 1.5 - 0.05 : m.post - 0.15,
    off: big(m) ? m.three - 0.1 : m.three * 1.55 + m.move * 0.4 - 0.1,
    cut: m.cut,
    hand: big(m) ? m.pass - 0.05 : m.pass - 0.6,
    iso: m.drive * 0.45 + m.mid * 0.95 + (big(m) ? -0.2 : 0),
  };
}
/** Two cards a man, the ones he does best, and three tricks for the whole five. */
export function deckOf(five: Man[]): Card[] {
  // everybody's best first, then a second one each; the more of a kind there are, the less another one is worth
  const cards: Card[] = [], all = five.map(fits);
  for (let round = 0; round < 2; round++) {
    const order = five.map((_, i) => i).sort((a, b) => Math.max(...Object.values(all[b])) - Math.max(...Object.values(all[a])));
    for (const man of order) {
      const v = (a: Act) => all[man][a] - 0.22 * cards.filter((c) => c.card === a).length;
      const card = ACTS.filter((a) => !cards.some((c) => c.man === man && c.card === a)).sort((a, b) => v(b) - v(a))[0];
      cards.push({ id: `${card}${man}`, card, man });
    }
  }
  const best = (v: (m: Man) => number) => five.reduce((b, m, i) => (v(m) > v(five[b]) ? i : b), 0);
  return [...cards, { id: 'slip', card: 'slip', man: best((m) => (big(m) ? 1 : 0) + m.rim) }, { id: 'fake', card: 'fake', man: best((m) => m.three) }, { id: 'spin', card: 'spin', man: best((m) => m.drive + m.rim) }];
}
export function stopOf(m: Man): StopId {
  if (big(m) && m.paint >= 0.62) return 'wall';
  if (m.hands >= 0.62) return 'steal';
  if (m.perim >= 0.66) return 'lock';
  return m.perim >= 0.45 ? 'fly' : 'charge';
}

const stopRank = (m: Man) => Math.max(m.perim, m.paint) + m.hands * 0.3;

/* ------------------------------ chances ------------------------------ */
interface View {
  off: Man[];
  def: Man[];
  on: number[];
  bent: number;
  hot: number[];
  tired: number[];
  clock: number;
}
const view = (g: Game, side: 0 | 1): View => ({ off: side ? g.setup.him : g.setup.you, def: side ? g.setup.you : g.setup.him, on: g.on, bent: g.bent, hot: g.hot[side], tired: g.tired[side], clock: g.clock });
/** `open`: how much air he has, on top of an ordinary guarded shot. */
function shot(v: View, man: number, kind: Kind, open: number, how: Finish, play: string, gift = true): Shot {
  const m = v.off[man], d = v.def[v.on[man]];
  const inside = kind === 'rim' || kind === 'post';
  const guard = ((inside ? d.paint : d.perim) - 0.6) * (open > 0.08 ? 0.12 : 0.24);
  const size = kind === 'post' ? clamp((m.height - d.height) * 0.012, -0.08, 0.12) : 0;
  const c = m[kind] + open + size - guard + (gift ? v.bent * BEND : 0) + v.hot[man] * HOT - Math.max(0, v.tired[man] - 2) * TIRED - (v.clock <= 4 ? 0.06 : 0);
  return { man, kind, how, play, pts: kind === 'three' ? 3 : 2, chance: Math.round(clamp(c, 0.05, 0.93) * 100) / 100, gift };
}
/** From outside: the three, unless the long two is worth more to him. */
const outside = (m: Man): Kind => (m.three * 3 >= m.mid * 2 - 0.04 ? 'three' : 'mid');
export const worth = (s: Shot): number => s.chance * s.pts;

const others = (n: number[]) => [0, 1, 2, 3, 4].filter((i) => !n.includes(i));
const top = (l: number[], f: (i: number) => number) => l.reduce((a, b) => (f(b) > f(a) ? b : a), l[0]);
/** Who else is in it: the man who ends up with the ball, the one the help comes from, the one who sets the screen. */
function cast(off: Man[], card: CardId, man: number, holder: number, rng: (() => number) | null, iq: number): { ball: number; target: number; screener: number } {
  const handler = (no: number[]) => top(others(no), (i) => off[i].pass + (off[i].pos === 'PG' ? 0.2 : 0));
  let ball = holder, screener = -1;
  if (card === 'screen' || card === 'slip') {
    if (holder === man || big(off[holder])) ball = handler([man]);
    screener = man;
  } else if (card === 'off') {
    if (holder === man) ball = handler([man]);
    screener = top(others([man, ball]), (i) => off[i].screen);
  } else if (card === 'cut') {
    if (holder === man) ball = handler([man]);
  } else if (card === 'hand') ball = holder !== man && !big(off[holder]) ? holder : top(others([man]).filter((i) => !big(off[i])), (i) => off[i].three + off[i].drive * 0.3);
  // the help leaves the worst shooter; a coach who does not think leaves anybody
  const free = others([man, ball, ...(screener >= 0 ? [screener] : [])]);
  const l = free.length ? free : others([man]);
  const worst = top(l, (i) => -Math.max(off[i].three * 3, off[i].mid * 2));
  const target = !rng || rng() < iq ? worst : l[Math.floor(rng() * l.length)];
  return { ball, target, screener };
}
const swap = (on: number[], a: number, b: number) => on.map((x, i) => (i === a ? on[b] : i === b ? on[a] : x));

export interface Opened {
  shots: Shot[];
  holder: number;
  on: number[];
}
/** The table of the whole game: what an answer opens. */
export function opened(v0: View, act: Act, answer: Answer, man: number, c: { ball: number; target: number; screener: number }): Opened {
  const { ball, target, screener } = c, off = v0.off;
  let v = v0;
  const jump = (i: number, open: number, how: Finish, play: string, gift = true) => shot(v, i, outside(off[i]), open, how, play, gift);
  const sw = (a: number, b: number) => { v = { ...v, on: swap(v.on, a, b) }; };
  const out = (holder: number, ...shots: Shot[]): Opened => ({ shots, holder, on: v.on });
  switch (act) {
    case 'screen':
      if (answer === 'switch') {
        sw(man, ball);
        return out(ball, shot(v, man, 'post', 0.08, 'power', 'Mismatch inside'), shot(v, ball, 'rim', 0.05, 'drive', 'Past the big man'), jump(ball, 0, 'pull', 'Over the big man', false));
      }
      if (answer === 'drop') return out(ball, jump(ball, OPEN, 'pull', 'Pull-up'));
      return out(ball, off[man].three * 3 > off[man].rim * 2 - 0.1 ? jump(man, OPEN, 'catch', 'Pick and pop') : shot(v, man, 'rim', OPEN, 'lob', 'Pick and roll'), jump(ball, -0.14, 'pull', 'Between two men', false));
    case 'drive':
      if (answer === 'help') return out(man, jump(target, OPEN, 'catch', 'Drive and kick'), shot(v, man, 'rim', -0.12, 'floater', 'Over two men', false));
      if (answer === 'stay') return out(man, shot(v, man, 'rim', 0.06, 'drive', 'All the way'));
      return out(man, shot(v, top(others([man]).filter((i) => big(off[i])), (i) => off[i].rim), 'rim', OPEN, 'power', 'Dump-off'), shot(v, man, 'mid', -0.04, 'floater', 'Floater', false));
    case 'post':
      if (answer === 'double') return out(man, jump(target, OPEN, 'catch', 'Inside out'), shot(v, man, 'post', -0.16, 'hook', 'Against two', false));
      if (answer === 'single') return out(man, shot(v, man, 'post', 0.04, 'hook', 'Post up'));
      return out(target, shot(v, man, 'rim', 0.09, 'power', 'High-low'), jump(target, 0.02, 'pull', 'From the top', false));
    case 'off':
      if (answer === 'chase') return out(ball, shot(v, man, off[man].rim * 2 > off[man].mid * 2 + 0.1 ? 'rim' : 'mid', 0.1, 'cut', 'Curl'), jump(ball, -0.02, 'pull', 'On his own', false));
      if (answer === 'under') return out(ball, jump(man, OPEN, 'catch', 'Catch and shoot'), jump(ball, -0.02, 'pull', 'On his own', false));
      sw(man, screener);
      return out(ball, shot(v, screener, 'rim', OPEN, 'cut', 'Slip to the rim'), jump(ball, -0.02, 'pull', 'On his own', false));
    case 'cut':
      if (answer === 'asleep') return out(ball, shot(v, man, 'rim', OPEN, 'cut', 'Back door'), jump(ball, -0.02, 'pull', 'On his own', false));
      if (answer === 'tag') return out(ball, jump(target, OPEN, 'catch', 'Skip pass'), jump(ball, -0.02, 'pull', 'On his own', false));
      return out(ball, jump(ball, 0.09, 'pull', 'Room to shoot'));
    case 'hand':
      if (answer === 'chase') return out(ball, shot(v, ball, 'rim', 0.08, 'drive', 'Around the corner'), jump(ball, 0, 'pull', 'On the move', false));
      if (answer === 'under') return out(ball, jump(ball, OPEN, 'pull', 'Hand-off'));
      sw(man, ball);
      return out(ball, shot(v, man, 'rim', 0.1, 'power', 'Roll on the small man'), jump(ball, 0, 'pull', 'Over the big man', false));
    case 'iso':
      if (answer === 'shade') return out(man, jump(target, OPEN, 'catch', 'One more pass'), jump(man, -0.06, 'step', 'Through a crowd', false));
      if (answer === 'alone') return out(man, jump(man, 0.05, 'step', 'Step-back'));
      return out(man, shot(v, man, 'rim', OPEN, 'drive', 'Blow-by'));
  }
}
const best = (l: Shot[]) => l.reduce((a, b) => (worth(b) > worth(a) ? b : a));
/** What the answer gave away, and not what the man with the ball had anyway. */
const given = (l: Shot[]) => best(l.filter((s) => s.gift));

/* ------------------------------ how he answers ------------------------------ */
/** How likely each of his three answers is to this card, as things stand. What the card tells you is this, in words. */
export function lean(g: Game, card: Card): { answer: Answer; p: number }[] {
  if (isTrick(card.card)) return [];
  if (g.plan && !g.bent) {
    const is = PLANS[g.plan.id][card.card], sure = g.plan.sure;
    return ANSWERS[card.card].map((answer) => ({ answer, p: answer === is ? sure : (1 - sure) / 2 })).sort((a, b) => b.p - a.p);
  }
  const act = card.card, v = view(g, 0), c = cast(v.off, act, card.man, g.holder, null, 1), { habits, iq } = g.setup.coach;
  const w = ANSWERS[act].map((answer, i) => {
    const gives = Math.max(...opened(v, act, answer, card.man, c).shots.map(worth));
    return { answer, w: habits[act][i] * Math.exp(-gives * 3.2 * iq) * (g.learned[answer] ?? 1) };
  });
  const sum = w.reduce((a, x) => a + x.w, 0);
  return w.map((x) => ({ answer: x.answer, p: x.w / sum })).sort((a, b) => b.p - a.p);
}
const READ = [0, 0.24, 0.46, 0.62];
/** He has seen it so often that he waits for it. */
export const readRisk = (g: Game, card: CardId): number => (isTrick(card) ? 0 : READ[g.heat[card]] * (0.55 + 0.6 * g.setup.coach.iq));
const FOOL = [0.12, 0.52, 0.8, 0.92];
/** How likely a trick is to work: the more he waits for the real thing, the better. */
export const foolChance = (g: Game, t: Trick): number => FOOL[Math.max(...TRICKS[t].map((a) => g.heat[a]))];
/** A bad pass, a slip, a hand in the way. */
export const slipRisk = (g: Game): number => 0.015 + g.bent * 0.03;
/** How likely the ball is to be lost on this card. */
export const lossRisk = (g: Game, card: CardId): number => (isTrick(card) ? 0 : slipRisk(g) + (1 - slipRisk(g)) * readRisk(g, card) * 0.3);
/** What each of his answers would leave you, as far as the bench can tell. */
export function outlook(g: Game, card: Card): { answer: Answer; p: number; shot: Shot }[] {
  if (isTrick(card.card)) return [];
  const act = card.card, v = view(g, 0), c = cast(v.off, act, card.man, g.holder, null, 1), l = lean(g, card);
  return ANSWERS[act].map((answer) => ({ answer, p: l.find((x) => x.answer === answer)!.p, shot: given(opened(v, act, answer, card.man, c).shots) }));
}
/** Who has the ball when this card is played. */
export const ballFor = (g: Game, card: Card): number => cast(g.setup.you, card.card, card.man, g.holder, null, 1).ball;
/** The first three quarters are one card each. */
export const short = (g: Game): boolean => g.plays[g.at].quarter < 3;
export const canPlay = (g: Game, card: Card): boolean => g.phase === 'attack' && SECONDS[card.card] < g.clock && !(short(g) && g.log.length > g.from);

/* ------------------------------ the game ------------------------------ */
const ZERO = (): Record<Act, number> => ({ screen: 0, drive: 0, post: 0, off: 0, cut: 0, hand: 0, iso: 0 });
const mixed = <T,>(l: T[], rng: () => number): T[] => l.map((x) => ({ x, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.x);
export function newGame(setup: Setup): Game {
  const rng = mulberry32(hashSeed(`${setup.seed}:cards`)), last = Array.from({ length: setup.finish ?? 4 }, (_, i) => ({ quarter: 3, side: (i % 2 ? 0 : 1) as 0 | 1 }));
  const g: Game = {
    setup, rng, moves: [], phase: 'attack', score: [0, 0], at: -1,
    // your ball, his, yours again; then ball for ball, the last one yours
    plays: [{ quarter: 0, side: 0 }, { quarter: 1, side: 1 }, { quarter: 2, side: 0 }, ...last],
    clock: START_CLOCK, holder: 0, on: [0, 1, 2, 3, 4], bent: 0, shots: [], hand: [], deck: mixed(deckOf(setup.you), rng), gone: [], stops: [], from: 0, won: [], timeout: false, film: false,
    andOne: false, heat: ZERO(), learned: {}, hot: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], tired: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], lastAnswer: {}, used: new Set(), quarters: [], log: [], endings: [], names: new Set(),
  };
  start(g);
  return g;
}
const point = (l: Man[]) => top([0, 1, 2, 3, 4], (i) => l[i].pass + (l[i].pos === 'PG' ? 0.35 : 0));
function draw(g: Game) {
  while (g.hand.length < HAND) {
    if (!g.deck.length) {
      if (!g.gone.length) break;
      g.deck = mixed(g.gone, g.rng);
      g.gone = [];
    }
    // one trick in the hand at a time: three of them and nothing to hide them behind is no hand
    const i = g.hand.some((c) => isTrick(c.card)) ? g.deck.findIndex((c) => !isTrick(c.card)) : 0;
    if (i < 0) {
      // only tricks left in the pile: the played cards go under it
      if (!g.gone.some((c) => !isTrick(c.card))) break;
      g.deck.push(...mixed(g.gone, g.rng));
      g.gone = [];
      continue;
    }
    g.hand.push(...g.deck.splice(i, 1));
  }
}
/** The best of what is open now. */
export const bestShot = (g: Game): number => g.shots.reduce((a, s, i) => (worth(s) > worth(g.shots[a]) ? i : a), 0);
/** What the card is worth if he keeps to his plan. */
function beats(g: Game, c: Card): number {
  if (isTrick(c.card)) return foolChance(g, c.card) * 1.3;
  const v = view(g, 0);
  return Math.max(...opened(v, c.card, PLANS[g.plan!.id][c.card], c.man, cast(v.off, c.card, c.man, g.holder, null, 1)).shots.map(worth));
}
/** His plan for a quarter: what his men do anyway, less often what has just cost him, and the better he reads the more he looks at your hand. */
function plan(g: Game): { id: PlanId; sure: number } {
  const { habits, iq } = g.setup.coach, ids = Object.keys(PLANS) as PlanId[], was = g.plan?.id, lost = g.won[g.won.length - 1]?.side === 0;
  const w = ids.map((id) => {
    const likes = ACTS.reduce((a, act) => a * Math.pow(habits[act][ANSWERS[act].indexOf(PLANS[id][act])] / habits[act].reduce((x, y) => x + y, 0), 1 / ACTS.length), 1);
    g.plan = { id, sure: 1 };
    const gives = g.hand.length ? g.hand.reduce((a, c) => a + beats(g, c), 0) / g.hand.length : 1;
    return Math.pow(likes, 3.2) * Math.exp(-gives * 3 * iq) * (id === was ? (lost ? 0.25 : 1.1) : 1);
  });
  let r = g.rng() * w.reduce((a, x) => a + x, 0);
  const id = ids.find((_, i) => (r -= w[i]) <= 0) ?? ids[0];
  // at the end he hides it better, unless you have seen the film
  return { id, sure: g.film ? 1 : Math.round((0.95 - 0.35 * iq - (short(g) ? 0 : 0.1)) * 20) / 20 };
}
const star = (l: Man[]) => top([0, 1, 2, 3, 4], (i) => Math.max(l[i].three * 3, l[i].mid * 2, l[i].rim * 2, l[i].post * 2) + l[i].drive * 0.3);
const favourite = (g: Game): Act => {
  const of = [...g.deck, ...g.gone, ...g.hand].map((c) => c.card).filter((c): c is Act => !isTrick(c));
  return ACTS.reduce((a, b) => (of.filter((x) => x === b).length + g.heat[b] > of.filter((x) => x === a).length + g.heat[a] ? b : a));
};
/** Two things for you to choose from and one for him; nothing twice in a game. */
function stake(g: Game): NonNullable<Game['stake']> {
  const had = new Set(g.won.flatMap((x) => (x.side === 0 && x.perk ? [x.perk.id] : []))), his = new Set(g.won.flatMap((x) => (x.side ? [x.perk.id] : [])));
  const { you, him } = g.setup, wall = top([0, 1, 2, 3, 4], (i) => him[i].paint);
  const all: Perk[] = [{ id: 'and' }, { id: 'stop', man: top([0, 1, 2, 3, 4], (i) => stopRank(you[i])) }, { id: 'timeout' }, { id: 'film' }, { id: 'hot', man: star(you) }, { id: 'foul', man: wall }];
  // only when there is something to forget
  if (Object.values(g.heat).some((h) => h > 0)) all.push({ id: 'forget' });
  const yours = mixed(all.filter((x) => !had.has(x.id)), g.rng).slice(0, 2);
  const theirs = mixed<Perk<HisPerkId>>([{ id: 'hot', man: star(him) }, { id: 'reads', act: favourite(g) }, { id: 'shadow', man: star(you) }].filter((x) => !his.has(x.id as HisPerkId)) as Perk<HisPerkId>[], g.rng)[0];
  return { yours, his: theirs };
}
function apply(g: Game, p: Perk): void {
  if (p.id === 'and') g.andOne = true;
  if (p.id === 'stop') g.stops.push({ id: stopOf(g.setup.you[p.man!]), man: p.man! });
  if (p.id === 'timeout') g.timeout = true;
  if (p.id === 'film') g.film = true;
  if (p.id === 'hot') g.hot[0][p.man!] = 2;
  if (p.id === 'forget') { g.heat = ZERO(); g.learned = {}; }
  // two early fouls: he can't go up with anybody any more
  if (p.id === 'foul') g.setup = { ...g.setup, him: g.setup.him.map((m, i) => (i === p.man ? { ...m, paint: Math.max(0.1, m.paint - 0.3), perim: Math.max(0.1, m.perim - 0.1) } : m)) };
}
function his(g: Game, p: Perk<HisPerkId>): void {
  if (p.id === 'hot') g.hot[1][p.man!] = 2;
  if (p.id === 'reads') g.heat[p.act!] = Math.min(3, g.heat[p.act!] + 1);
  if (p.id === 'shadow') g.setup = { ...g.setup, you: g.setup.you.map((m, i) => (i === p.man ? { ...m, three: m.three - 0.04, mid: m.mid - 0.04, rim: m.rim - 0.05, post: m.post - 0.05 } : m)) };
}
/** How likely a shot is to win the quarter: how good it is, and how good the five behind it are. */
export function quarterChance(g: Game, s: Shot): number {
  const mine = g.plays[g.at].side === 0;
  return Math.round(clamp(0.5 + (worth(s) - 1.02) * TONE + (mine ? 1 : -1) * clamp(g.setup.edge, -12, 12) * 0.01, 0.15, 0.88) * 100) / 100;
}
const TONE = 1.1;
/** The quarter as it ends: by a little, so that the last minutes are still a game. */
function quarterScore(g: Game, mine: boolean, big: boolean): [number, number] {
  const less = 22 + Math.floor(g.rng() * 8), lead = (g.score[0] - g.score[1]) * (mine ? 1 : -1), by = lead < 2 && big ? 2 : 1;
  return mine ? [less + by, less] : [less, less + by];
}
function start(g: Game) {
  const last = g.plays[g.at];
  g.at++;
  const p = g.plays[g.at];
  // the first ten minutes of the last quarter are nobody's
  if (p.quarter === 3 && last?.quarter === 2) {
    const n = 17 + Math.floor(g.rng() * 5), d = Math.round(g.rng() * 2 - 1);
    g.score = [g.score[0] + n + Math.max(0, d), g.score[1] + n + Math.max(0, -d)];
  }
  Object.assign(g, { clock: START_CLOCK, on: [0, 1, 2, 3, 4], bent: 0, used: new Set(), his: undefined, from: g.log.length });
  const off = p.side ? g.setup.him : g.setup.you;
  g.holder = point(off);
  const v = view(g, p.side);
  g.shots = [shot(v, g.holder, outside(off[g.holder]), -0.03, 'pull', 'On his own', false)];
  if (p.quarter < 3) g.stake = stake(g);
  if (!p.side) {
    g.phase = 'attack';
    draw(g);
    g.plan = plan(g);
    if (p.quarter < 3) fair(g);
  } else {
    g.phase = 'answer';
    hisCard(g);
  }
}
/** There is always a card in the hand that beats his plan: finding it is the game. No trick before he has seen the real thing. */
function fair(g: Game) {
  const ripe = (c: Card) => !isTrick(c.card) || foolChance(g, c.card) > 0.3;
  const change = (out: Card, to?: Card) => {
    if (!to) return;
    g.deck = [...g.deck.filter((c) => c !== to), out];
    g.hand = g.hand.map((c) => (c === out ? to : c));
  };
  for (const c of [...g.hand]) if (!ripe(c)) change(c, g.deck.find((x) => !isTrick(x.card)));
  const all = [...g.hand, ...g.deck].filter(ripe).map((c) => beats(g, c)).sort((a, b) => b - a), good = all[Math.min(3, all.length - 1)];
  if (!g.hand.some((c) => beats(g, c) >= good)) change([...g.hand].sort((a, b) => beats(g, a) - beats(g, b))[0], g.deck.find((c) => ripe(c) && beats(g, c) >= good));
}
/** Four new cards and a full clock, once. */
export function callTimeout(g: Game): void {
  g.moves.push('t');
  g.timeout = false;
  g.gone.push(...g.hand);
  g.hand = [];
  g.clock = START_CLOCK;
  draw(g);
}
/** You took the quarter: one of the two comes along. */
export function pick(g: Game, i: number): void {
  const p = g.stake!.yours[i];
  g.moves.push(`k${i}`);
  g.won[g.won.length - 1] = { side: 0, perk: p };
  apply(g, p);
  start(g);
}
/** In the last quarter a basket is a basket; before that it is the quarter. */
function finish(g: Game, e: Omit<Ending, 'type' | 'run'>): Ending {
  const p = g.plays[g.at], mine = e.side === 0, early = p.quarter < 3, took = mine === e.pts > 0;
  const run: [number, number] = early ? quarterScore(g, took, e.shot?.pts === 3 || e.steal !== undefined) : mine ? [e.pts, 0] : [0, e.pts];
  if (early) {
    g.won.push(took ? { side: 0 } : { side: 1, perk: g.stake!.his });
    if (!took) his(g, g.stake!.his);
  }
  const end: Ending = { type: 'end', ...e, run, ...(early && !took ? { gain: g.stake!.his } : {}) };
  g.score = [g.score[0] + run[0], g.score[1] + run[1]];
  // a man who hit is hot until he misses; everybody tires
  if (e.shot) {
    const { man } = e.shot;
    if (!early) {
      g.hot[e.side][man] = e.good ? Math.min(2, g.hot[e.side][man] + 1) : 0;
      g.tired[e.side][man]++;
    }
    if (e.good && mine) {
      if (e.shot.gift) g.names.add(e.shot.play);
      if (g.bent >= 3) g.names.add('Beautiful game');
    }
  }
  if (mine) {
    // what he saw twice he waits for; what he hasn't seen for a while he forgets, once the last minutes are on
    if (!early) for (const a of ACTS) if (!g.used.has(a)) g.heat[a] = Math.max(0, g.heat[a] - 1);
    // the hole that cost him he closes next time
    const l = g.log[g.log.length - 1];
    if (l?.type === 'step' && l.answer && e.good && e.shot?.gift) g.learned[l.answer] = (g.learned[l.answer] ?? 1) * (1 - 0.6 * g.setup.coach.iq);
  }
  if (g.plays[g.at + 1]?.quarter !== p.quarter) g.quarters.push([...g.score]);
  g.log.push(end);
  g.endings.push({ at: g.at, side: e.side, end, score: [...g.score] });
  g.phase = 'end';
  return end;
}

/** You play a card: he answers, or he was waiting for it. */
export function play(g: Game, id: string): Step | Ending {
  const card = g.hand.find((c) => c.id === id)!, act = card.card;
  g.moves.push(`p${id}`);
  g.hand = g.hand.filter((c) => c !== card);
  g.gone.push(card);
  g.clock -= SECONDS[act];
  const v = view(g, 0), c = cast(v.off, act, card.man, g.holder, g.rng, g.setup.coach.iq);
  const base = { type: 'step' as const, side: 0 as const, card: act, man: card.man, ...c, on: g.on };
  const push = (s: Step) => (g.log.push(s), s);
  if (isTrick(act)) {
    const fooled = g.rng() < foolChance(g, act), m = card.man;
    if (fooled) {
      g.bent++;
      for (const a of TRICKS[act]) g.heat[a] = 0;
      g.shots = [act === 'slip' ? shot(v, m, 'rim', 0.19, 'lob', 'Slip the screen') : act === 'fake' ? shot(v, m, outside(v.off[m]), 0.17, 'pull', 'Pump fake') : shot(v, m, 'rim', 0.17, 'drive', 'Spin move')];
      g.holder = act === 'slip' ? c.ball : m;
    } else {
      // nobody bit, and everybody is back where he should be
      g.bent = 0;
      g.holder = act === 'slip' ? c.ball : m;
      g.shots = [shot({ ...v, bent: 0 }, g.holder, outside(v.off[g.holder]), -0.05, 'pull', 'On his own', false)];
    }
    return push({ ...base, ball: act === 'slip' ? c.ball : m, fooled, holder: g.holder });
  }
  const risk = readRisk(g, act), read = g.rng() < risk;
  g.used.add(act);
  g.heat[act] = Math.min(3, g.heat[act] + 1);
  if (g.rng() < slipRisk(g) || (read && g.rng() < 0.3)) {
    const by = g.on[c.ball];
    push({ ...base, read, lost: true, holder: c.ball });
    return finish(g, { side: 0, good: false, pts: 0, steal: by });
  }
  if (read) {
    g.holder = act === 'drive' || act === 'post' || act === 'iso' ? card.man : c.ball;
    g.shots = [shot(v, g.holder, act === 'post' ? 'post' : outside(v.off[g.holder]), -0.07, act === 'post' ? 'hook' : 'pull', 'On his own', false)];
    return push({ ...base, read, holder: g.holder });
  }
  const l = lean(g, card);
  let r = g.rng(), answer = l[0].answer;
  for (const x of l) { if (r < x.p) { answer = x.answer; break; } r -= x.p; }
  const o = opened(v, act, answer, card.man, c);
  g.bent++;
  g.holder = o.holder;
  g.on = o.on;
  g.shots = o.shots;
  return push({ ...base, answer, holder: o.holder, on: o.on });
}

const REB = 0.09;
/** The ball goes up. `and`: he plays for the contact. */
export function shoot(g: Game, i: number, and = false): Ending {
  const s = g.shots[i], me = g.setup.you[s.man];
  g.moves.push(`s${i}${and ? '+' : ''}`);
  if (and) g.andOne = false;
  if (short(g)) {
    const q = { ...s, chance: quarterChance(g, s) };
    if (g.rng() < q.chance) return finish(g, { side: 0, shot: q, good: true, pts: s.pts });
    return finish(g, { side: 0, shot: q, good: false, ...missed(g, s, 0, true) });
  }
  const good = g.rng() < s.chance - (and ? AND_ONE : 0);
  if (good) {
    const extra = and ? g.rng() < me.ft : undefined;
    return finish(g, { side: 0, shot: s, good, pts: s.pts + (extra ? 1 : 0), extra, andOne: and || undefined });
  }
  return finish(g, { side: 0, shot: s, good, andOne: and || undefined, ...missed(g, s, 0) });
}
/** A shot that did not go in: somebody got a hand on it, or one of his own puts it back. */
function missed(g: Game, s: Shot, side: 0 | 1, over = false): Pick<Ending, 'pts' | 'block' | 'putback'> {
  const off = side ? g.setup.him : g.setup.you, def = side ? g.setup.you : g.setup.him;
  const inside = s.kind === 'rim' || s.kind === 'post', d = top([0, 1, 2, 3, 4], (i) => def[i].paint);
  if (inside && g.rng() < 0.5 * def[d].paint) return { pts: 0, block: d };
  const l = others([s.man]).filter((i) => big(off[i]));
  if (!over && g.rng() < REB && l.length) return { pts: 2, putback: l[Math.floor(g.rng() * l.length)] };
  return { pts: 0 };
}

/* ------------------------------ his ball ------------------------------ */
function hisCard(g: Game) {
  const v = view(g, 1), cards = deckOf(v.off).filter((c) => !isTrick(c.card) && !g.used.has(c.card) && SECONDS[c.card] < g.clock);
  const { iq } = g.setup.coach;
  const rated = cards.map((c) => {
    const act = c.card as Act, k = cast(v.off, act, c.man, g.holder, null, 1);
    const e = ANSWERS[act].reduce((a, answer) => a + Math.max(...opened(v, act, answer, c.man, k).shots.map(worth)) * (g.lastAnswer[act] === answer ? 1.4 : 0.8), 0) / 3;
    return { act, man: c.man, w: Math.exp(e * (2 + 5 * iq)), k };
  });
  let r = g.rng() * rated.reduce((a, x) => a + x.w, 0);
  const pick = rated.find((x) => (r -= x.w) <= 0) ?? rated[0];
  g.used.add(pick.act);
  g.his = { act: pick.act, man: pick.man, ...pick.k };
}
/** What each of your three answers would leave him. No numbers on the cards: knowing the men is the game. */
export function leaves(g: Game): { answer: Answer; shot: Shot; again: boolean }[] {
  const h = g.his!, v = view(g, 1);
  return ANSWERS[h.act].map((answer) => ({ answer, shot: given(opened(v, h.act, answer, h.man, h).shots), again: g.lastAnswer[h.act] === answer }));
}
const AGAIN = 0.09;
/** You answer what he runs. He shoots what you left him, or he plays on. */
export function answer(g: Game, a: Answer): Step {
  const h = g.his!, v = view(g, 1);
  g.moves.push(`a${a}`);
  const o = opened(v, h.act, a, h.man, h), again = g.lastAnswer[h.act] === a;
  g.lastAnswer[h.act] = a;
  g.clock -= SECONDS[h.act];
  g.bent++;
  g.on = o.on;
  g.holder = o.holder;
  g.shots = [given(o.shots.map((s) => (again && s.gift ? { ...s, chance: Math.min(0.93, Math.round((s.chance + AGAIN) * 100) / 100) } : s)))];
  const step: Step = { type: 'step', side: 1, card: h.act, man: h.man, ball: h.ball, target: h.target, screener: h.screener, answer: a, holder: o.holder, on: o.on };
  g.log.push(step);
  // he takes a good one, and plays on when there is time and you left him little
  const e = worth(g.shots[0]), left = !short(g) && g.bent < 2 && g.clock > 8;
  if (left && g.rng() < clamp((1.02 - e) * 1.8, 0.03, 0.5) * (0.5 + 0.5 * g.setup.coach.iq)) hisCard(g);
  else g.phase = 'stop';
  return step;
}
const passed = (s: Shot) => s.how === 'catch' || s.how === 'lob' || s.how === 'cut' || s.how === 'power';
/** What a stop card does to this very shot, or `null` when it is no use against it. */
export function stopWorth(g: Game, c: StopCard): { cut: number; take: number } | null {
  const s = g.shots[0], m = g.setup.you[c.man], inside = s.kind === 'rim' || s.kind === 'post';
  if (c.used) return null;
  if (c.id === 'wall') return inside ? { cut: 0.1 + m.paint * 0.12, take: 0 } : null;
  if (c.id === 'lock') return { cut: inside ? 0.07 : 0.05 + m.perim * 0.08, take: 0 };
  if (c.id === 'fly') return inside ? null : { cut: 0.05 + m.perim * 0.1, take: 0 };
  if (c.id === 'steal') return passed(s) ? { cut: -0.06, take: 0.12 + m.hands * 0.26 } : null;
  return s.kind === 'rim' ? { cut: -0.04, take: 0.27 } : null;
}
/** The last thing before he shoots: one of your stop cards, or nothing. */
export function defend(g: Game, man: number | null): Ending {
  const s = g.shots[0], c = man === null ? undefined : g.stops.find((x) => x.man === man && !x.used), w = c && stopWorth(g, c);
  g.moves.push(`d${man ?? ''}`);
  if (short(g)) {
    const q = { ...s, chance: quarterChance(g, s) };
    if (g.rng() < q.chance) return finish(g, { side: 1, shot: q, good: true, pts: s.pts });
    return finish(g, { side: 1, shot: q, good: false, ...missed(g, s, 1, true) });
  }
  if (c) c.used = true;
  if (c && w && g.rng() < w.take) return finish(g, { side: 1, shot: s, good: false, pts: 0, stop: c.id, ...(c.id === 'steal' ? { steal: c.man } : { charge: c.man }) });
  const chance = clamp(s.chance - (w?.cut ?? 0), 0.03, 0.95), good = g.rng() < chance;
  if (good) return finish(g, { side: 1, shot: { ...s, chance }, good, pts: s.pts, stop: c?.id });
  return finish(g, { side: 1, shot: { ...s, chance }, good, stop: c?.id, ...missed(g, s, 1), ...(c?.id === 'wall' ? { block: c.man, putback: undefined, pts: 0 } : {}) });
}

/** On to the next one, by way of the prize when the quarter is yours. Level after the last: one more each. */
export function next(g: Game): void {
  g.moves.push('n');
  if (short(g) && g.won[g.won.length - 1].side === 0) {
    g.phase = 'pick';
    return;
  }
  const left = g.plays.length - 1 - g.at, d = g.score[0] - g.score[1];
  if (left === 0) {
    if (d !== 0) { g.phase = 'over'; return; }
    const quarter = g.plays[g.at].quarter + 1;
    for (const side of [1, 0] as const) g.plays.push({ quarter, side });
  } else if (left === 1 && g.plays[g.at + 1].side === 0 && (d > 0 || d < -4)) {
    // you have the ball and the lead, or more to make up than one shot can: the clock runs out
    g.quarters.push([...g.score]);
    g.phase = 'over';
    return;
  }
  start(g);
}
export const quarterOf = (g: Game): number => g.plays[g.at].quarter;
/** The game clock before each of the last plays, and in overtime. */
export function timeLeft(g: Game): string {
  const p = g.plays[g.at];
  if (p.quarter < 3) return '12:00';
  const first = g.plays.findIndex((x) => x.quarter === p.quarter), n = g.plays.filter((x) => x.quarter === p.quarter).length;
  return ['2:24', '2:01', '1:37', '1:12', '0:46', '0:22'].slice(-n)[g.at - first];
}
export const letsRun = (g: Game): boolean => quarterOf(g) >= 3;

/** The same game again: from the setup it began with (prizes change `g.setup`) and what you did. */
export function replay(setup: Setup, moves: string[]): Game {
  const g = newGame(setup);
  for (const m of moves) {
    const x = m.slice(1);
    if (m[0] === 'p') play(g, x);
    else if (m[0] === 'k') pick(g, Number(x));
    else if (m[0] === 't') callTimeout(g);
    else if (m[0] === 's') shoot(g, Number(x[0]), x.endsWith('+'));
    else if (m[0] === 'a') answer(g, x as Answer);
    else if (m[0] === 'd') defend(g, x === '' ? null : Number(x));
    else next(g);
  }
  return g;
}
