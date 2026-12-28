import { predatesThreePointLine } from './era';
import { gameStocks } from './preStocks';
import { envVar } from './env';
import { nicknameFor } from '../data/nicknames';
import { CLUTCH_TRAIT, GLUE, MICROWAVE, hasTrait } from './traits';
import shotTendencyData from '../data/shotTendencies.json';
import pbpHabitData from '../data/pbpHabits.json';
import { astPctForSpan, ballHandlerCost, ORTG_PER_TS } from './ballHandling';
import type { PlayerSpan, Position } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { draftPool } from '../data/draftPool';
import { STARTER_SLOTS, positionFitMultiplier } from './positions';
import { mulberry32, hashSeed } from './rng';
import { gameWinProbability, projectMatchup } from './matchup';
import { lineupTeam, scoreLineup, type Lineup } from './bestFive';
import type { LegendFive } from './dailyMeta';
import type { Team } from './types';
import { contextLines, rimShareOf } from './contextStats';
import { modernBox } from './modernBox';
import { fiveLiftShifts, LIFT_TUNING } from './teammateLift';
import { fatigueShare } from './fatigue';
import { minuteProfileForSpan, MINUTES_CAP_TOLERANCE } from './rotationRoleMinutes';
import { estimatedMinutesPerGame } from './minutesPerGame';
import { playmakingScoreForPlayer } from './playmakingLookup';
import { computeDefensiveTalent, computeOffensiveTalent } from './talent';
import { rimPressureTeam } from './rimPressure';
import spanPaceData from '../data/spanPace.json';
import { teamSpacingValue } from './midrangeGravity';
import { fiveSwitchability, fitScore, FIT_WEIGHTS } from './fit';
import { buildSelfCreationYearMap, measuredSelfCreationForSpan } from './selfCreationLookup';
import { assignMatchups, defenderProfile, fiveDefense, REFERENCE, staysWith, type DefenderProfile, type FiveDefense } from './liveDefense';

/**
 * 2026-09-28, the user (Daily Slot Machine 2.0: "możemy zrobić symulacje live? Z statystami"):
 * after the daily five is picked it plays the opponent of the day, possession by possession.
 *
 * Who wins and by how much is the engine's call, not the dice's: `projectMatchup` — the model the
 * season simulation uses (net rating, the team score with its fit/spacing/defense, and the other
 * side hunting your weakest defender) — gives the expected margin, and the possessions are tilted
 * so that is where the game lands on average. The legends play at the level of the day's fan-vote
 * five: the model margin used is yours against them minus the fan-vote five's against them, so
 * beating them means out-building the five biggest names, with this opponent's own matchup on top.
 *
 * The possessions themselves come from each player's box score: who shoots by his shots per game,
 * threes by his three-point rate, makes by his FG% / 3P%, free throws by his FT%, rebounds, assists,
 * steals and blocks by his per-game rates. Same five, same day — same game, every time.
 */

export type GameSide = 0 | 1;

export interface BoxLineStats {
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  fgm: number;
  fga: number;
  /** 2026-10-02, the user: "powinien być cały box score" — threes, free throws and turnovers. */
  tpm: number;
  tpa: number;
  ftm: number;
  fta: number;
  tov: number;
  /** Personal fouls (2026-10-07: fouls are the defender's, and six send him to the bench). */
  pf: number;
  /** Minutes played (2026-10-02: full teams play their rotation). */
  min: number;
}

export interface GamePlay {
  side: GameSide;
  text: string;
  /** Your Joker made the play. */
  joker: boolean;
  /** A dead ball worth nothing on the feed (0/2 at the line). */
  quiet: boolean;
  /** 2026-10-15 (playtest: "brakuje missed shots, turnovers — tylko same pozytywy"): a miss or a
   * turnover, shown on the feed in a quieter line. */
  minor?: boolean;
}

export interface GameMoment {
  /** Game clock, seconds left in regulation. */
  left: number;
  quarter: number;
  score: [number, number];
  play: GamePlay | null;
  /** Each player's line so far, in `labels` order. */
  lines: [BoxLineStats[], BoxLineStats[]];
  /** Which trip down the floor it was, in a game with two coaches. */
  trip?: number;
  /** The match with a plan: who had the ball, over whom the shots of this trip went (his place in `labels`), and whether they fell. */
  off?: GameSide;
  over?: [number, boolean][];
  /** And the misses they got back. */
  second?: number;
}

export interface Waiting {
  trip: number;
  side: 0 | 1;
  left: number;
  quarter: number;
}

export interface LiveGameResult {
  /** Called stretch by stretch, and waiting for the next call: `final` is the score so far. */
  stopped?: boolean;
  /** Where it waits: the next trip, who has the ball, and the clock (of the game, or of the overtime). */
  waiting?: Waiting;
  moments: GameMoment[];
  final: [number, number];
  quarters: [number[], number[]];
  box: [Record<string, BoxLineStats>, Record<string, BoxLineStats>];
  /** Expected margin from the model, your side's view. */
  expectedMargin: number;
  /** The game's length (a five-only game is shorter, `FIVE_GAME_MINUTES`). */
  gameSeconds: number;
  players: [PlayerSpan[], PlayerSpan[]];
  /** Box-score names, PG→C (last names, full names where two share one). */
  labels: [string[], string[]];
  /** Your Joker's box-score name, if he played. */
  jokerLabel: string | null;
  /** Your best line of the night (points + rebounds + assists). */
  star: { name: string; line: BoxLineStats };
  /** One sentence on why it went the way it did. */
  recap: string;
}

/** The legends' spans: each player's stretch that ends nearest the season they're from. */
export function legendLineup(legend: LegendFive): Lineup | null {
  const lineup: Lineup = {};
  for (const [i, slot] of STARTER_SLOTS.entries()) {
    const name = legend.players[i];
    const spans = draftPool.filter((s) => s.playerName === name);
    if (spans.length === 0) return null;
    const endOf = (s: PlayerSpan) => Number(s.spanLabel.slice(0, 4)) + 2;
    lineup[slot] = [...spans].sort((a, b) => Math.abs(endOf(a) - legend.endYear) - Math.abs(endOf(b) - legend.endYear))[0];
  }
  return lineup;
}

/** The model's expected margin for `yours` against the legends, measured from the fan-vote five. */
export function expectedMargin(yours: Lineup, fanVote: Lineup, legends: Lineup): number {
  const them = lineupTeam(legends);
  const m = projectMatchup(lineupTeam(yours), them).marginA - projectMatchup(lineupTeam(fanVote), them).marginA;
  // The fan-vote five itself is a slight underdog: matching it is not quite enough.
  return Math.max(-25, Math.min(25, m - 1));
}

/** 2026-09-30, Draw Five vs the AI: the model's margin for one five against another, straight. */
export function headToHeadMargin(yours: Lineup, theirs: Lineup): number {
  return Math.max(-25, Math.min(25, projectMatchup(lineupTeam(yours), lineupTeam(theirs)).marginA));
}

/**
 * 2026-10-28, step 8 (tempo; the user's 2026-10-08 call: the era counts, gently). A game's
 * possessions follow its two teams' pace instead of a flat 200: each team's pace is today's league
 * (`TEMPO.base`) plus `TEMPO.style` times its players' style — how much faster than their league
 * their own teams played (`spanPace.json`; a team's pace over its league follows its players' paces
 * elsewhere at r 0.62, slope 1.78, `scripts/measurePace.ts`) — plus `TEMPO.era` of how far their
 * leagues' pace sat from today's (the 1960s ran ~125, the 2000s ~91). Minutes-weighted over the
 * rotation; the game is twice the mean of the two teams, an even count, inside `TEMPO.range`. The
 * margin the engine expects is unchanged — only the number of trips moves.
 */
const TEMPO = { base: 99, style: 1.78, era: 0.25, range: [88, 112] as [number, number] };
const SPAN_PACE = spanPaceData as unknown as Record<string, [number, number]>;
function teamPace(roster: GameRoster): number {
  let w = 0;
  let pace = 0;
  for (const slot of Object.values(roster.slotMinutes))
    for (const { player, minutes } of slot) {
      if (minutes <= 0) continue;
      const [style, era] = SPAN_PACE[player.span.id] ?? [0, TEMPO.base * 10];
      pace += minutes * (TEMPO.base + TEMPO.style * (style / 10) + TEMPO.era * (era / 10 - TEMPO.base));
      w += minutes;
    }
  return w > 0 ? pace / w : TEMPO.base;
}
function possessionsFor(rosters: [GameRoster, GameRoster], gameSeconds: number): number {
  const pace = Math.max(TEMPO.range[0], Math.min(TEMPO.range[1], (teamPace(rosters[0]) + teamPace(rosters[1])) / 2));
  return 2 * Math.round((pace * gameSeconds) / GAME_SECONDS);
}
const GAME_SECONDS = 48 * 60;
/**
 * 2026-10-28, step 8 (the user, 2026-10-22: "48 minutes without a bench makes no sense"): a five-only
 * game (Draw Five, daily) runs 4 x 9 minutes. Measured on 400 games of random TAL-70+ fives: 48
 * minutes 121 points a team, the favourite (engine margin 3+) winning 90%; 36 minutes 91 points,
 * 87%; 30 minutes 76 points, 83%. The engine's margin is per 48 minutes, so a short game aims at its
 * share of it. Full teams keep 48.
 */
const FIVE_GAME_MINUTES = 36;
/**
 * 2026-10-02: each shooter draws fouls at his own real rate. A trip is ~2.1 free throws and an
 * and-one adds ~0.02 per shot, so a free-throw rate r (FTA per FGA) comes from a foul on a share
 * f = (r - 0.02) / (2.1 + r - 0.02) of his shots.
 */
function foulChance(freeThrowRate: number): number {
  return Math.max(0.02, Math.min(0.3, (freeThrowRate - 0.02) / (2.1 + freeThrowRate - 0.02)));
}
const AND_ONE = 0.05;
const OFF_REBOUND = 0.26;
/** Assists go to the real passers: weight by passing to this power (2026-10-02 — linear weights
 * spread them so evenly that Jokic averaged 5 and the league leader 9). How many makes are assisted
 * at all follows from the set-up shots (`SETUP_TUNING`). */
const PASSER_POWER = 1.15;
/**
 * 2026-10-28, step 8 (playtest 2026-10-22: Jordan 1987-89 7.0 assists on his card -> 3.0 in a
 * season, Bird 6.6 -> 9.0): the passer was picked by his modern assists a minute (`modernBox`),
 * which reads old-era assists by percentile within the position — LeBron 2012-14 6.8 real -> 9.4,
 * Bird 1985-87 7.2 -> 10.0, Jordan 1988-90 7.2 -> 6.3 — so wing creators lost their passes to the
 * point guards. Now by real AST% (the share of teammates' baskets he set up on the floor; BBRef,
 * before 1973-74 read from assists a 36), Jokic's hub weight kept. `scripts/measureSeasonBox.ts`,
 * 3 AI drafts' seasons against the players' real assists: each player's share of his team's assists
 * misses his real share by 1.39 points (was 2.19), no archetype off by more than 1.1 (Primary Ball
 * Handlers were +3.0 and post scorers -2.6); the leaders still reach 11-12 on stacked teams.
 */
/**
 * 2026-10-29 (the user: Stockton 14.9 assists a game — "in today's game that's not real", the same
 * rule the cards follow: past today's leaders only part of the excess counts): AST% past
 * `PASSER_AST_TOP` counts a quarter. Season leaders on stacked teams 13.3 -> 11-12 (today's leaders
 * ~11), the split of each team's assists unchanged (miss 1.54 -> 1.55 points).
 */
const PASSER_AST_TOP = 40;
const PASSER_AST_KEEP = 0.25;
function passerWeight(span: PlayerSpan): number {
  const ast = astPctForSpan(span);
  const capped = ast > PASSER_AST_TOP ? PASSER_AST_TOP + (ast - PASSER_AST_TOP) * PASSER_AST_KEEP : ast;
  return (capped / 10) * (PASSING_HUBS[span.playerName] ?? 1);
}
/** Rebounds concentrate on the real rebounders a little more than their rates alone. */
const REBOUND_WEIGHT_POWER = 1.1;
/** Offensive share of rebounds off a missed last free throw. */
const FT_OFF_REBOUND = 0.14;
/**
 * 2026-10-02, the user's season exports: who rebounds, assists, steals and blocks is weighted by
 * his rate PER MINUTE, not per game — a backup big's real rebounds came in fewer minutes (Gobert
 * 3.6 boards in 14 minutes), and a starter's per-game totals over-weighed him against a bench
 * player. One named exception for assists: "żaden inny C w historii aż tak nie rozgrywał" — Jokic.
 */
const PASSING_HUBS: Record<string, number> = { 'Nikola Jokic': 1.7 };
const rateCache = new WeakMap<PlayerSpan, { reb: number; ast: number; stl: number; blk: number }>();
function rates(span: PlayerSpan) {
  let r = rateCache.get(span);
  if (!r) {
    const k = 36 / (estimatedMinutesPerGame(span) ?? 36);
    const m = modernBox(span);
    r = { reb: m.rpg * k, ast: m.apg * k * (PASSING_HUBS[span.playerName] ?? 1), stl: gameStocks(span).spg * k, blk: gameStocks(span).bpg * k };
    rateCache.set(span, r);
  }
  return r;
}
/** Largest share by which a team's shooting is nudged toward the engine's margin. */
const MAX_NUDGE = 0.3;
/** A usage-driven change in true shooting moves three-point accuracy about two-thirds as much. */
const THREE_PCT_PER_TS = 0.67;
/**
 * 2026-10-02, the user (Jordan 37.8 a game beside Lowry, Bosh and Kareem — "czy powinien tyle
 * rzucać?"): a smaller share of the ball and better passers each lift a player, and together they
 * lifted a whole five of stars to 63-67% TS. Their sum is held to this many points of FG%.
 */
const MAX_CONTEXT_GAIN = 0.02;
const contextGain = (delta: number) => Math.min(MAX_CONTEXT_GAIN, delta);
/** 2026-10-02, the user (Jordan beside four shooters and beside four non-shooters came out within a
 * point of each other): the cap above was meant for the stacking of usage and passing, and it was
 * swallowing the room a five gives. Room has its own, wider bounds, both ways. 2026-10-07: 4 -> 6
 * points (the user), with the engine's spacing behind it (`contextStats.ts`). */
const MAX_SPACING_GAIN = 0.06;
const spacingGain = (delta: number) => Math.max(-MAX_SPACING_GAIN, Math.min(MAX_SPACING_GAIN, delta));
/** A tired player makes fewer shots (`fatigue.ts`, the same curve the minute solver prices). */
const fatigue = (minutes: number) => 1 - ROTATION_TUNING.fatigueScale * fatigueShare(minutes);

// Fallback words for windows without shot detail (mostly before 1996-97), split at the rim / away
// from it (2026-11-11: a big's mid-range make read "dunk" from one list for both).
const BIG_MOVES = { rim: ['layup', 'dunk', 'layup off the glass'], mid: ['hook shot', 'turnaround jumper', 'short jumper'] };
const WING_MOVES = { rim: ['driving layup', 'layup', 'dunk'], mid: ['pull-up jumper', 'mid-range jumper', 'floater'] };
const GUARD_MOVES = { rim: ['drive to the rim', 'driving layup', 'layup'], mid: ['pull-up jumper', 'floater', 'jumper from the elbow'] };
function movesFor(slot: Position, atRim: boolean): string[] {
  const set = slot === 'C' || slot === 'PF' ? BIG_MOVES : slot === 'PG' ? GUARD_MOVES : WING_MOVES;
  return atRim ? set.rim : set.mid;
}

/**
 * 2026-11-11 (the user: "rób później na podstawie pbp"): what a window really scored with, from
 * NBA.com shot detail 1996-97 on (`scripts/buildShotTendencies.ts`): at the rim, other twos, threes,
 * each a weighted list of phrases. `r` is the one draw the text already took, so the dice — and every
 * game — stay as they were; a window without data keeps its position's moves.
 */
const SHOT_TENDENCIES = shotTendencyData as { phrases: string[]; spans: Record<string, number[][]> };
/** What his shots were by name, at the rim, from mid-range and from three: the commonest few of each and their percent (play-by-play since 1996-97). */
export const shotNames = (span: PlayerSpan): [name: string, percent: number][][] | null => {
  const l = SHOT_TENDENCIES.spans[span.id];
  return l ? l.map((flat) => flat.flatMap((x, i): [string, number][] => (i % 2 ? [] : [[SHOT_TENDENCIES.phrases[x], flat[i + 1]]]))) : null;
};
function tendencyPhrase(span: PlayerSpan, bucket: 0 | 1 | 2, r: number): string | null {
  const flat = SHOT_TENDENCIES.spans[span.id]?.[bucket];
  if (!flat?.length) return null;
  let total = 0;
  for (let i = 1; i < flat.length; i += 2) total += flat[i];
  let x = r * total;
  for (let i = 0; i < flat.length; i += 2) {
    x -= flat[i + 1];
    if (x < 0) return SHOT_TENDENCIES.phrases[flat[i]];
  }
  return SHOT_TENDENCIES.phrases[flat[flat.length - 2]];
}
/** A made two's words: the window's own shot (rim or not) when known, else its position's moves. */
/**
 * 2026-11-11 (the user: "pobieraj wszystko"): play-by-play habits (`scripts/buildPbpHabits.ts`,
 * NBA.com pbp 1996-97 on). Who finishes the break and who takes the late-clock shot leans to the
 * window's real share of transition / late-possession makes against the league's (`HABITS.power`,
 * clamped); a real duo (passer -> scorer assists over a career) finds each other more often.
 */
const PBP_HABITS = pbpHabitData as unknown as { league: [number, number]; spans: Record<string, [number, number]>; passers: Record<string, Record<string, number>> };
const HABITS = { power: 0.6, min: 0.5, max: 2, duoBoost: 1.5, duoFull: 500 };
function habit(span: PlayerSpan, kind: 0 | 1): number {
  const h = PBP_HABITS.spans[span.id];
  if (!h) return 1;
  return Math.max(HABITS.min, Math.min(HABITS.max, (Math.max(1, h[kind]) / PBP_HABITS.league[kind]) ** HABITS.power));
}
/** How often a man is the one who finishes a fast break, over a usual one (1 when nobody counted). */
export const breakShare = (p: PlayerSpan) => habit(p, 0);
function duoBoost(passer: PlayerSpan, scorer: PlayerSpan): number {
  const n = PBP_HABITS.passers[normalizePlayerName(scorer.playerName)]?.[normalizePlayerName(passer.playerName)];
  return n ? 1 + HABITS.duoBoost * Math.min(1, n / HABITS.duoFull) : 1;
}
/** How often the window's rim makes were dunks (shot detail), for a break's words; 0.5 unknown. */
function dunkShare(span: PlayerSpan): number {
  const flat = SHOT_TENDENCIES.spans[span.id]?.[0];
  if (!flat?.length) return 0.5;
  let dunk = 0, all = 0;
  for (let i = 0; i < flat.length; i += 2) {
    all += flat[i + 1];
    if (SHOT_TENDENCIES.phrases[flat[i]].includes('dunk')) dunk += flat[i + 1];
  }
  return all ? Math.max(0.1, Math.min(0.9, dunk / all)) : 0.5;
}
/**
 * 2026-11-11 (the user: "według twojej propozycji"): signature moves of legends whose prime is before
 * shot detail (1996-97). Without data a window says them `SIGNATURE_SHARE.none` of the time in that
 * bucket; with data (Jordan's, Hakeem's last windows) `withData`, the rest from the data.
 */
const SIGNATURE_MOVES: ReadonlyMap<string, { rim?: string[]; mid?: string[] }> = new Map(
  (
    [
      ['Kareem Abdul-Jabbar', { mid: ['skyhook'] }],
      ['Hakeem Olajuwon', { rim: ['Dream Shake into the layup'], mid: ['Dream Shake, turnaround jumper', 'Dream Shake, up-and-under'] }],
      ['Magic Johnson', { mid: ['baby hook'] }],
      ['Michael Jordan', { rim: ['driving dunk', 'switch-hand layup'], mid: ['fadeaway jumper', 'turnaround fadeaway'] }],
      ['George Gervin', { rim: ['finger roll'] }],
      ['Kevin McHale', { rim: ['up-and-under'], mid: ['turnaround jumper from the block'] }],
      ['Wilt Chamberlain', { rim: ['finger roll', 'dunk'], mid: ['fadeaway bank shot'] }],
      ['Larry Bird', { mid: ['fadeaway jumper', 'step-in jumper'] }],
      ['Julius Erving', { rim: ['baseline scoop', 'tomahawk dunk'] }],
      ['James Worthy', { rim: ['tomahawk dunk'] }],
      ['Isiah Thomas', { mid: ['floater'] }],
      ['Adrian Dantley', { rim: ['pump fake and the layup'], mid: ['pump fake and turnaround'] }],
      ['Alex English', { mid: ['baseline jumper'] }],
    ] as [string, { rim?: string[]; mid?: string[] }][]
  ).map(([name, moves]) => [normalizePlayerName(name), moves]),
);
const SIGNATURE_SHARE = { none: 0.6, withData: 0.35 };
function twoWords(player: { span: PlayerSpan; slot: Position }, atRim: boolean, r: number): string {
  const moves = movesFor(player.slot, atRim);
  const sig = SIGNATURE_MOVES.get(normalizePlayerName(player.span.playerName))?.[atRim ? 'rim' : 'mid'];
  if (sig) {
    const hasData = !!SHOT_TENDENCIES.spans[player.span.id]?.[atRim ? 0 : 1]?.length;
    const share = hasData ? SIGNATURE_SHARE.withData : SIGNATURE_SHARE.none;
    if (r < share) return sig[Math.floor((r / share) * sig.length)];
    r = (r - share) / (1 - share);
  }
  return tendencyPhrase(player.span, atRim ? 0 : 1, r) ?? moves[Math.floor(r * moves.length)];
}
/**
 * 2026-11-11 (the user: "dunk to beat the buzzer to raczej pewnie jakiś ułamek"): a two at the horn is
 * a jumper or a drive — no dunk, alley-oop or putback in the words. At the rim it is a layup.
 */
function buzzerTwoWords(player: { span: PlayerSpan; slot: Position }, atRim: boolean, r: number): string {
  if (!atRim) return twoWords(player, false, r);
  const words = twoWords(player, true, r);
  return /dunk|alley|putback|tip/.test(words) ? (r < 0.5 ? 'driving layup' : 'layup in traffic') : words;
}
function threeWords(span: PlayerSpan, r: number): string {
  return tendencyPhrase(span, 2, r) ?? (r < 0.3 ? 'corner three' : 'three');
}

function lastName(name: string): string {
  // 2026-11-11: the names everyone uses (`nicknames.ts`) — "Giannis dunk", "Kareem skyhook".
  const nick = nicknameFor(name);
  if (nick) return nick;
  const parts = name.split(' ');
  const last = parts[parts.length - 1];
  return /^(Jr\.?|Sr\.?|II|III|IV)$/.test(last) && parts.length > 2 ? parts[parts.length - 2] : last;
}

function pickWeighted<T>(rng: () => number, items: T[], weight: (t: T) => number): T {
  const total = items.reduce((sum, t) => sum + weight(t), 0);
  let x = rng() * total;
  for (const t of items) {
    x -= weight(t);
    if (x <= 0) return t;
  }
  return items[items.length - 1];
}


/**
 * 2026-11-18 (the game vs the engine by era: teams of pre-1974 players lost 14.7 offense a 100 trips
 * against what the engine said, 1974-79 5.5): before 1979-80 there was no three-point line, so West,
 * Barry or Gervin came into today's game with no threes at all. Such a window takes a modern shooter's
 * three-point rate and make rate from his free-throw % and position — the line fitted on 2005+ windows
 * of 6+ FGA (`scripts/_fit3.ts`). `SIM_PRE3=0` = off.
 */
const PRE_LINE_THREE: Record<Position, { rate: [number, number]; pct: [number, number] }> = {
  PG: { rate: [-0.156, 0.616], pct: [0.176, 0.231] },
  SG: { rate: [-0.145, 0.696], pct: [0.214, 0.196] },
  SF: { rate: [0.059, 0.397], pct: [0.24, 0.159] },
  PF: { rate: [-0.391, 0.828], pct: [0.173, 0.241] },
  C: { rate: [-0.321, 0.583], pct: [0.227, 0.17] },
};
const PRE3_ON = true;
/** 2026-12-27 (the user: "ci starsi mają mały bonus do trójek a im bliżej obecnych czasów tym mocniej"): the odds that a shot is a
 * three grow by `old` for a window starting in 1980 up to `now` for one starting in `full` or later (up to 2 in 2025 gave Shai 10 a match, 5 in the NBA). Before, everybody was moved to today's
 * volume at once: Magic took 9 threes a game (3 in the NBA). `drop` = off his make rate per doubling of his share. `keep`: a man who
 * shoots less beside stars gives up his twos first (McGrady 22 shots -> 14). `preLine` = the part of a modern
 * shooter's rate a man from before the line gets. Whole seasons: 26 threes a team (32 before), records move as between two seeds. */
const THREES = { old: 1.05, now: 1.5, full: 2002, drop: 0.02, keep: 1, preLine: 0.5, top: 0.75 };
/** The share of threes from which a man counts as a full shooter. */
export const SHOOTER_RATE = 0.2;
const threeBonus = (spanLabel: string) => THREES.old + (THREES.now - THREES.old) * Math.max(0, Math.min(1, (Number(spanLabel.slice(0, 4)) - 1980) / (THREES.full - 1980)));
const keptThrees = (rate: number, l: { usage: number; originalUsage: number }) => Math.max(rate, Math.min(THREES.top, rate * Math.max(1, l.originalUsage / Math.max(0.01, l.usage)) ** THREES.keep));
const gameThreeCache = new WeakMap<PlayerSpan, { rate: number; pct: number }>();
export function gameThree(span: PlayerSpan): { rate: number; pct: number } {
  let g = gameThreeCache.get(span);
  if (!g) {
    const f = PRE_LINE_THREE[span.primaryPosition];
    g = PRE3_ON && f && predatesThreePointLine(span.spanLabel)
      ? { rate: THREES.preLine * Math.max(0, Math.min(0.6, f.rate[0] + f.rate[1] * span.box.ftPct)), pct: Math.max(0.28, Math.min(0.42, f.pct[0] + f.pct[1] * span.box.ftPct)) }
      : { rate: span.box.threePA / Math.max(1, span.fga), pct: modernBox(span).threePct };
    if (!predatesThreePointLine(span.spanLabel) && g.rate > 0) {
      const odds = (g.rate / Math.max(0.02, 1 - g.rate)) * threeBonus(span.spanLabel), rate = Math.min(THREES.top, odds / (1 + odds));
      g = { rate, pct: Math.max(0.25, g.pct - THREES.drop * Math.log2(Math.max(1, rate / g.rate))) };
    }
    gameThreeCache.set(span, g);
  }
  return g;
}

/** His two-point % in today's game (`modernBox.ts`). */
function twoPointPct(s: PlayerSpan): number {
  return Math.max(0.35, Math.min(0.68, modernBox(s).twoPct));
}

interface Player {
  span: PlayerSpan;
  slot: Position;
  label: string;
  joker: boolean;
}

/**
 * 2026-09-30, the user ("zrobiłem najlepszą piątkę i przegrałem, słaby user experience"; chose A + B):
 * a clear favourite — this many points or more by the model — always wins; the game only goes
 * either way when it's close. `upset` marks a close game the favourite lost.
 */
export const CLEAR_FAVOURITE = 5;

/** The model's call before tip-off: the favourite's win chance, or "clear" when it can't be lost. */
export function pregameOdds(margin: number): { you: number; clear: boolean } {
  if (Math.abs(margin) >= CLEAR_FAVOURITE) return { you: margin > 0 ? 1 : 0, clear: true };
  return { you: gameWinProbability(margin), clear: false };
}

/**
 * A side's plan for one game (The Run). It changes who guards whom, who shoots and how well — never the margin, which the
 * caller has already counted it into: 2026-12-25, the user put Draymond Green on Holmgren and Holmgren scored 30.
 */
export interface GamePlan {
  kind: 'attack' | 'lock' | 'glass' | 'threes' | 'pass' | 'paint' | 'zone' | 'press' | 'run' | 'closer' | 'none';
  /** This side's man, and the other side's man he meets (span ids). */
  you?: string;
  him?: string;
  /** What the plan is worth, -2 to 4: how far it goes. */
  points: number;
  /** House rules on this side's shooting: no threes at all, and a man who sees two defenders. */
  noThrees?: boolean;
  doubled?: string;
  /** What this side's threes count, when not three. */
  threeWorth?: number;
}
export type GamePlans = [GamePlan | null, GamePlan | null];
const PLAN = { lockShots: 0.09, lockMakes: 0.045, attackShots: 1.3, attackMakes: 0.025, glass: 0.05, threes: 1.25, pass: 1.12, doubledShots: 0.6, doubledMakes: 0.88, closerShots: 3.5, press: 1.3 };
/** The two plans as a side's court feels them: its own, and the other side's. */
const plansOfCourt = new WeakMap<Map<string, CourtPlayer[]>, { own: GamePlan | null; other: GamePlan | null }>();
function applyPlans(court: CourtPlayer[], own: GamePlan | null, other: GamePlan | null): void {
  for (const c of court) {
    const id = c.player.span.id;
    let shots = 1, makes = 1;
    if (own?.kind === 'attack' && own.you === id) {
      shots *= PLAN.attackShots;
      makes *= 1 + PLAN.attackMakes * own.points;
    }
    if (own?.kind === 'closer' && own.you === id) shots *= PLAN.closerShots;
    if (own?.doubled === id) {
      shots *= PLAN.doubledShots;
      makes *= PLAN.doubledMakes;
    }
    if (other?.kind === 'lock' && other.him === id) {
      shots *= 0.92 - PLAN.lockShots * other.points;
      makes *= 0.98 - PLAN.lockMakes * other.points;
    }
    // Pounding it inside, running, or a five packed into the paint: where the shots come from.
    if (own?.kind === 'paint') {
      c.threeRate *= 0.6;
      c.rimShare = Math.min(0.9, c.rimShare * 1.25);
    }
    if (own?.kind === 'run') c.rimShare = Math.min(0.9, c.rimShare * 1.12);
    if (other?.kind === 'zone') {
      c.threeRate *= 1.2;
      c.rimShare *= 0.75;
    }
    c.shotShare *= shots;
    c.twoPct *= makes;
    c.threePct *= makes;
    c.threeRate = Math.min(0.9, c.threeRate * (own?.kind === 'threes' ? PLAN.threes : 1) * (own?.noThrees ? 0 : 1));
    if (own?.kind === 'pass') {
      c.setup2 = Math.min(0.97, c.setup2 * PLAN.pass);
      c.setup3 = Math.min(0.97, c.setup3 * PLAN.pass);
    }
  }
}
/** Who the plans put on whom: a man told to guard someone guards him, and the one he left takes the spare man. */
function planGuard(guard: number[], off: CourtPlayer[], def: CourtPlayer[], own: GamePlan | null, other: GamePlan | null): number[] {
  const out = [...guard];
  const put = (attacker?: string, defender?: string) => {
    const i = off.findIndex((c) => c.player.span.id === attacker), j = def.findIndex((c) => c.player.span.id === defender);
    if (i < 0 || j < 0 || out[i] === j) return;
    const k = out.indexOf(j);
    if (k >= 0) out[k] = out[i];
    out[i] = j;
  };
  if (own?.kind === 'attack') put(own.you, own.him);
  if (other?.kind === 'lock') put(other.him, other.you);
  return out;
}

/* ------------------------------ a coach's orders ------------------------------ */
/**
 * 2026-12-26 (the user: "co 4 minuty ustawiać taktykę pod to co dzieje się na boisku, robić zmiany"): what a coach tells his five for
 * the next minutes. Nothing here has a number of points on it. It moves the floor itself (who shoots, from where, over whom, who is
 * tired), and what that is worth against these five men comes out of the trips.
 */
export type Style = 'normal' | 'inside' | 'threes' | 'pass' | 'run';
export type Scheme = 'man' | 'zone' | 'press' | 'arc' | 'back';
export interface Tactics {
  /** His man the ball goes to, more than usual (span id). */
  go?: string;
  style: Style;
  /** Who guards whom: the other side's man, then his own. Whoever is not named is matched up as always. */
  guard?: Record<string, string>;
  /** The other side's man who sees two. */
  double?: string;
  scheme: Scheme;
  /** The other side's man one of his own does nothing else but stop. */
  lock?: string;
  /** One trip at the end of a close game: the ball goes to him and nobody else, and the other bench has guessed right or wrong. */
  last?: boolean;
}
/** The orders, and the men who carry them out: what is left in their legs (0 to 100) and what kind of night they have (0: his usual). */
export interface Orders {
  tactics: Tactics;
  energy: Record<string, number>;
  form: Record<string, number>;
  /** The match with a plan: what the team is told instead of `tactics`. */
  focus?: Focus;
}
/** What a team takes away, and how it plays (2026-12-26, the user: "decydujemy na czym się skupiamy i to ma być widać w symulacji"). */
export type DefenseFocus = 'man' | 'paint' | 'threes' | 'breaks' | 'switch' | 'drop' | 'zone23' | 'zone32' | 'zone131' | 'trap' | 'scramble' | 'box' | 'triangle' | 'leave' | 'hack';
export type AttackFocus = 'hunt' | 'iso' | 'pick' | 'move' | 'inside' | 'threes' | 'glass';
/** How long a team takes for its trips; nothing said is the usual way. */
export type Tempo = 'slow' | 'push';
export interface Focus {
  defense?: DefenseFocus;
  attack?: AttackFocus;
  tempo?: Tempo;
  /** The other side's man this defense is about: whom the box chases, whom two men jump, who is left open or sent to the line (span ids). */
  stop?: string;
  /** How new this defense is to the other side: 1 they have not seen it tonight, 0 they know it, under 0 they wait for it (`freshOf` in planGame.ts). */
  fresh?: number;
  /** What they have played all season they do a little better (`FOCUS.drill`). */
  drill?: { defense?: boolean; attack?: boolean };
  /** The second star of a triangle and two. */
  also?: string;
  /** His own man the ball goes through, and the one who screens for him in the pick and roll. */
  star?: string;
  roll?: string;
  /** Their defender to go at: whoever he guards gets the ball. `RIM`: nobody of theirs stands there. `OPEN`: the man they leave. */
  hunt?: string;
  guard?: Record<string, string>;
  /** The last trip of a close game was drawn up in a time-out: the ball goes to `star`. */
  last?: boolean;
}
/**
 * How much each order does. Every one leans on the men who stand there (`edgesOn`, about -2 to 2), so the same words are right
 * against one five and wrong against another. Tuned with scripts/simCoaches.ts: an order is worth nothing on average.
 */
export const COACH = {
  /** The defender against his man: so much off the shots and off how often he gets one, for every 10 points of D-TAL there. */
  guard: { makes: 0.06, shots: 0.12 },
  go: { shots: 1.4, base: -0.1, edge: 0.18 },
  double: { shots: 0.32, makes: 0.6, open: 0.03, pass: 0.07, moved: 0.07 },
  lock: { shots: 0.72, makes: 0.86 },
  inside: { threeRate: 0.6, rim: 1.3, base: 0.045, edge: 0.13 },
  threes: { threeRate: 1.45, base: -0.03, edge: 0.18 },
  pass: { even: 0.6, base: 0.015, edge: 0.1, tov: 1.08 },
  run: { breaks: 1.8, tov: 1.08, base: 0, edge: 0.1, tired: 0.004 },
  /** `inside` and `open`: what it does to a team that goes to the rim, and to one that shoots over it. */
  zone: { rim: 0.86, three: 1.08, edge: 0.09, threeRate: 1.2, rimShare: 0.72, blend: 0.75, hunt: 0.35, oreb: 1.15, fouls: 0.85, inside: 0.09, open: 0.07 },
  /** Everybody out on the shooters: fewer threes and worse ones, and the lane is open. */
  arc: { threeRate: 0.55, three: 0.76, rim: 1.13, rimShare: 1.15 },
  press: { tov: 1.24, edge: 0.36, steal: 1.15, rim: 1.12, broken: 0.07, passed: 0.05 },
  /** Nobody stays under the other basket: no breaks against you, and fewer second shots for you. */
  back: { breaks: 0.2, oreb: 0.8, met: 0.08 },
  last: { shots: 9, hit: 0.72, missed: 1.1 },
  /** A hot man asks for the ball more. */
  hot: 1.5,
  /** Below this the legs show, for every point missing: so much off his shots, off how many he takes, and on the shots over him. */
  tired: { from: 65, shoot: 0.0024, shots: 0.006, guard: 0.0019 },
};
/**
 * The match with a plan. Its shooting is a real night's (the all-time fives of the other modes make 61% of their twos), and a focus does
 * more than it would in the league, so that it can be read off the box score of one game. Every focus takes something and gives something.
 * `fit`: how much more it does for a five made for it, per step of `focusFit` (-2 to 2). Tuned with scripts/simFocus.ts.
 * What the screen says each of them gives and costs is in components/planTalk.ts: a change here may make it untrue.
 */
export const FOCUS = {
  /** `pull`: how much of what a great five adds to a man's own percentages is left; the rest are shares of the usual game. */
  level: { pull: 0.35, two: 0.945, three: 1.03, foul: 0.68, shares: 0.88, worst: 0.76, best: 1.05 },
  /**
   * `arc`: a good man on him runs a shooter off the line. `open`: a weak one loses him, and he gets threes he would not have had, a
   * specialist nearly as many as a star (a share of his own few shots would be nothing); `clean`: they are better ones too.
   * `stop`: a good man on him counts for more than a weak one; `suits`: so much a man made for this kind of scorer adds, in tens of D-TAL;
   * `usual`: with it the man an assistant puts on him by position leaves a usual night as it is.
   */
  guard: { makes: 0.055, shots: 0.075, stop: 1.6, suits: 0.9, usual: 0.3, arc: 0.06, open: 0.04, clean: 0.01 },
  fit: 0.25,
  /** The same for the hands of a trap and a scramble. */
  hands: 0.35,
  /**
   * For every point of luck a side has had, its next shot is this much worse, or better: one night says more about the plan than about the
   * dice, and it says so whether anybody takes a time-out or not (the best of five rolls for each part punished whoever stopped the game).
   */
  even: 0.03,
  /** By how much a man lives at the rim (`inner`, 0 to 1): fewer shots, more passes, more balls lost. The price: threes, and better ones. */
  paint: { shots: 0.42, rim: 0.125, crowd: 0.13, rimShare: 0.2, feeds: 1.1, tov: 2, lost: 0.06, threeRate: 1.35, open: 0.18 },
  /** The same for the men behind the arc. The price: the lane. */
  threes: { shots: 0.4, three: 0.17, threeRate: 0.68, feeds: 0.8, tov: 1, lost: 0.03, rimShare: 1.15, rim: 0.045 },
  /** Man to man, and nobody helps: who guards whom counts this much more. In a zone it counts less, and a weak defender is hidden. `stay`, `setup`: nobody is ever free, so there is nobody to pass to. */
  man: { pairs: 1.5, zone: 0.45, stay: 0.062, setup: 0.88 },
  /**
   * Every screen ends in a switch: nobody is ever free, and there is no pick and roll. The price: anybody can end up with anybody (`mix`), a
   * scorer looks for the weakest of the five (`worst`), and a big man for a small one (`post`).
   */
  switch: { mix: 0.5, worst: 0.4, makes: 0.08, fit: 0.045, setup: 0.88, threeRate: 0.92, post: 0.05 },
  /** The big man stays under the basket and everybody else over the screens: few shots at the rim, and no help needed. The price: a jump shot in front of him (`mid`), for whoever has the ball (`pull`). */
  drop: { shots: 0.16, rim: 0.14, rimShare: 0.22, threeRate: 0.94, setup: 0.94, mid: 0.1, pull: 0.1, oreb: 0.95 },
  /** Two up, three under the basket: nobody gets in. The price: threes from the corners, for those who can make them, and second shots. */
  zone23: { shots: 0.28, rim: 0.11, crowd: 0.05, rimShare: 0.24, feeds: 0.6, threeRate: 1.3, open: 0.21, oreb: 1.08, foul: 0.85, lost: 0.03 },
  /** Three up, two under the basket: no threes from the top and the wings. The price: the middle, and everything under the basket. */
  zone32: { shots: 0.3, three: 0.15, threeRate: 0.7, feeds: 0.5, inner: 0.32, rim: 0.075, mid: 0.05, oreb: 1.12, foul: 0.9, lost: 0.04 },
  /** One at the ball, three across the middle, one behind: hands in every pass, and off on the break. The price: the corners and the second shots. `pass`: how much the other side's passers take of it. */
  zone131: { hands: 0.5, lost: 0.24, steal: 1.18, runs: 1.18, pass: 0.7, threeRate: 1.16, open: 0.1, rim: 0.02, oreb: 1.18, foul: 0.95 },
  /** A defense they have not seen tonight: so much off their shots and so many more balls lost, until they know it (`fresh`, 1 to under 0). */
  fresh: { makes: 0.035, lost: 0.08 },
  /** Of the shots that go in: about a point and a half a game on each end. */
  drill: 0.012,
  /** One man chases the star, four stand in a zone. The price: the others get threes, and better ones. */
  box: { shots: 0.44, makes: 0.25, feeds: 0.6, tov: 1.3, lost: 0.04, threeRate: 1.14, open: 0.14, rim: 0 },
  /** Two of them chased, three left to guard the rest. */
  triangle: { shots: 0.36, makes: 0.18, feeds: 0.5, tov: 1, lost: 0.06, threeRate: 1.2, open: 0.25, two: 0.09 },
  /**
   * Two men on one of them: he gives it up, or loses it. The price: somebody is free, and the better the pass out of it (`reads`), the more.
   * Whoever brings the ball loses the most of them (`lost`); a scorer who waits for it somewhere else, `away` of that.
   */
  trap: { shots: 0.3, makes: 0.06, feeds: 0.35, tov: 1.2, lost: 0.29, away: 0.5, steal: 1.12, threeRate: 1.08, open: 0.055, reads: 0.35 },
  /** Everybody doubles and runs: the most balls lost, and breaks off them. The price: threes, second shots, fouls and legs. */
  scramble: { lost: 0.35, steal: 1.18, runs: 1.25, threeRate: 1.16, open: 0.1, rim: 0.03, oreb: 1.12, foul: 1.15 },
  /** Nobody guards him: he shoots more, his man stands in the lane. How it goes is up to where he plays (`leftAt`). */
  leave: { shots: 0.5, open: 0.06, clean: 0.24, scores: 0.2, crowd: 0.08, rimShare: 0.08, feeds: 0.45, lob: 0.09, oreb: 1.16 },
  /** A foul on purpose as soon as he is on the floor, this often a trip. `cold`: the others stand around and lose their rhythm. */
  hack: { often: 0.24, cold: 0.03 },
  /** Everybody back: fewer breaks against you, and fewer of your own and fewer second shots. */
  breaks: { theirs: 0.2, mine: 0.9, oreb: 0.9 },
  /** `fit`: their finishers, shooters or star; `met`: what the other five's man at the rim or its closeouts take off. */
  inside: { shots: 0.6, threeRate: 0.72, rimShare: 1.2, makes: 0.01, fit: 0.03, met: 0.03, foul: 1.15, lost: 1.05 },
  arc: { shots: 0.5, threeRate: 1.4, makes: -0.008, fit: 0.045, met: 0.03, oreb: 0.94 },
  /** One man against one, the rest out of his way: few balls lost, few passes. */
  iso: { shots: 1.6, makes: -0.045, fit: 0.05, feeds: 1.05, tov: 1.2, others: 0.8, lost: 0.86, stand: 0.01 },
  /** Two of them all night. `fit`: how well the one runs it and the other finishes, against how well they switch. */
  pick: { shots: 1.22, roll: 1.35, rimShare: 1.22, feeds: 1.5, makes: 0.002, fit: 0.045, lost: 1.04 },
  /** The ball finds the free man: everybody shoots, nobody holds it. */
  move: { even: 0.6, setup: 1.22, makes: 0.006, fit: 0.028, lost: 1.05 },
  /** `own`: how much more a five that runs is off on breaks untold; `finish`: what a break is worth on top of a shot at the rim. */
  fast: { own: 0.5, finish: 0.1 },
  /**
   * The clock (2026-12-28, the user: attack, defense and tempo for a season and for a game). `trip`: how long one of theirs takes, in
   * usual ones, so a slow game has fewer of them and luck counts for more. `runs`: how often they are off on a break, `back`: how often
   * the others are; `lost`: balls; `set`: their shots; `legs`:
   * how much of it hangs on whether these five run or walk; `fit`: a man who beats his man alone needs the time.
   */
  push: { trip: 0.82, runs: 1.5, back: 1.15, lost: 1.09, set: -0.004, legs: 0.012 },
  slow: { trip: 1.2, runs: 0.5, back: 0.72, lost: 0.95, set: -0.002, legs: -0.012, fit: 0.012 },
  /**
   * Go at one defender: his man shoots, the others bring him over by a screen (`often`), and he has to foul (`foul`). It works as far as he
   * is weak. The rest stand and watch (`stand`), and with the paint full somebody is there to help him.
   */
  hunt: { shots: 0.5, fit: 0.09, foul: 1.5, often: 0.25, stand: 0.025, lost: 1.05, helped: 0.04 },
  /** The same at a rim nobody guards, and at the man they leave (`free`: he shoots, `none`: nobody is free, and the ball looks for him). */
  rim: { shots: 0.35, rimShare: 1.3, threeRate: 0.8, met: 0.05, makes: -0.045, foul: 1.2, lost: 1.04 },
  free: { shots: 0.75, makes: 0.16, none: 0.035 },
  /** Everybody goes for the second shot, and nobody is back. Easy when they are out on the shooters, hard when they stand under the rim. */
  glass: { oreb: 0.35, runs: 1.5, paint: 0.76, threes: 1.12 },
};
/** What an attack is worth against a defense beyond what follows from the shots: an answer that works, or runs into a wall (share of the makes). */
export const ANSWERS: Partial<Record<AttackFocus, Partial<Record<DefenseFocus, number>>>> = {
  move: { trap: 0.085, scramble: 0.085, box: 0.045, triangle: 0.045, leave: 0.02, man: -0.01, switch: -0.025, zone23: 0.035, zone32: 0.03, zone131: 0.02 },
  iso: { trap: -0.045, scramble: -0.045, man: 0.02, breaks: 0.01, threes: 0.015, leave: -0.03, box: -0.02, switch: 0.02, zone23: -0.035, zone32: -0.03, zone131: -0.03 },
  pick: { trap: -0.03, threes: 0.03, scramble: 0.01, box: -0.02, triangle: -0.015, switch: -0.055, drop: -0.01, zone23: -0.025, zone32: -0.02, zone131: -0.02 },
  inside: { box: -0.015, triangle: -0.015, leave: -0.02, man: 0.015, scramble: 0.01, switch: 0.015, drop: -0.015, zone23: -0.02, zone32: 0.025 },
  hunt: { man: 0.02, box: -0.02, triangle: -0.02, switch: 0.03, zone23: -0.03, zone32: -0.03, zone131: -0.03 },
};
/** Nobody has a man of his own here, so nobody's man is a good or a bad one: who guards whom counts for little. */
export const isZone = (d?: DefenseFocus) => d === 'zone23' || d === 'zone32' || d === 'zone131' || d === 'box' || d === 'triangle' || d === 'scramble';
/** Instead of a defender to go at. */
export const RIM = 'rim', OPEN = 'open';
const legsOf = (o: Orders, id: string) => Math.max(0, COACH.tired.from - (o.energy[id] ?? 100));
export type EdgeId = 'inside' | 'threes' | 'pass' | 'run' | 'zone' | 'press';
const EDGE_REF: Record<EdgeId, [number, number]> = { inside: [2.72, 1.27], threes: [3.6, 0.78], pass: [1.72, 0.43], run: [1.32, 0.71], zone: [-3.23, 0.7], press: [-7.93, 0.62] };
/** What a five has for each order against these five, before it is put on one scale: the paint, the arc, the passing, the legs, and for the defense how badly they shoot and dribble. */
export function rawEdges(own: PlayerSpan[], foes: PlayerSpan[]): Record<EdgeId, number> {
  const d = fiveDefense(foes), mine = fiveDefense(own), mean = (l: PlayerSpan[], f: (p: PlayerSpan) => number) => l.reduce((v, p) => v + f(p), 0) / l.length;
  const arc = (l: PlayerSpan[]) => mean(l, (p) => gameThree(p).pct * Math.min(1, gameThree(p).rate / SHOOTER_RATE)), ball = (l: PlayerSpan[]) => Math.max(...l.map((p) => handlerScore(p)));
  return {
    inside: rimPressureTeam(own) / 20.5 - d.rim,
    threes: arc(own) * 14 - d.perimeter,
    pass: mean(own, passerWeight) * 0.8 - d.stl,
    run: mean(own, (p) => (SPAN_PACE[p.id]?.[0] ?? 0) / 10) * 0.5 + mine.stl + (mine.dreb36 - d.profiles.reduce((v, p) => v + p.oreb36, 0)) / 12,
    zone: -arc(foes) * 14,
    press: mine.perimeter - ball(foes) / 12,
  };
}
const edgeCache = new Map<string, Record<EdgeId, number>>();
/** The same on one scale: 0 is a usual pair of fives, 1 a good one for it, -1 a bad one. */
export function edgesOn(own: PlayerSpan[], foes: PlayerSpan[]): Record<EdgeId, number> {
  const key = `${own.map((p) => p.id).join()}|${foes.map((p) => p.id).join()}`;
  let e = edgeCache.get(key);
  if (!e) {
    const raw = rawEdges(own, foes);
    e = Object.fromEntries((Object.keys(raw) as EdgeId[]).map((k) => [k, Math.max(-2, Math.min(2, (raw[k] - EDGE_REF[k][0]) / EDGE_REF[k][1]))])) as Record<EdgeId, number>;
    if (edgeCache.size > 5000) edgeCache.clear();
    edgeCache.set(key, e);
  }
  return e;
}
export type FitId = 'paint' | 'arc' | 'back' | 'hands' | 'inside' | 'threes' | 'fast' | 'glass' | 'pass';
const FIT_REF: Record<FitId, [number, number]> = { paint: [1.07, 0.77], arc: [-0.28, 0.3], back: [0.28, 1.21], hands: [-0.17, 0.47], inside: [81.9, 19.9], threes: [3.58, 0.94], fast: [0.4, 1.23], glass: [9.85, 1.89], pass: [2.11, 0.29] };
/** What a five has for each focus, before it is put on one scale: the man at the rim, the closeouts, the legs, the hands, the finishers, the shooters, the passers. */
export function rawFits(five: PlayerSpan[]): Record<FitId, number> {
  const d = fiveDefense(five), mean = (f: (p: PlayerSpan) => number) => five.reduce((v, p) => v + f(p), 0) / five.length, pace = mean((p) => (SPAN_PACE[p.id]?.[0] ?? 0) / 10);
  return { paint: d.rim, arc: d.perimeter, back: 0.5 * d.perimeter + pace, inside: rimPressureTeam(five), threes: 14 * mean((p) => gameThree(p).pct * Math.min(1, gameThree(p).rate / SHOOTER_RATE)), fast: pace + 0.5 * d.stl, glass: five.reduce((v, p) => v + defenderProfile(p).oreb36, 0), hands: 0.5 * d.perimeter + d.stl, pass: mean(passerWeight) };
}
const fitCache = new Map<string, Record<FitId, number>>();
/** The same on one scale: 0 is a usual five, 1 a good one for it, -1 a bad one. */
export function focusFits(five: PlayerSpan[]): Record<FitId, number> {
  const key = five.map((p) => p.id).join();
  let f = fitCache.get(key);
  if (!f) {
    const raw = rawFits(five);
    f = Object.fromEntries((Object.keys(raw) as FitId[]).map((k) => [k, Math.max(-2, Math.min(2, (raw[k] - FIT_REF[k][0]) / FIT_REF[k][1]))])) as Record<FitId, number>;
    if (fitCache.size > 5000) fitCache.clear();
    fitCache.set(key, f);
  }
  return f;
}
type Told = { own: Orders; other: Orders; foes: PlayerSpan[] };
const ordersOfCourt = new WeakMap<Map<string, CourtPlayer[]>, Told>();
/** The matchups a coach named; everybody else takes the man at his own position, or whoever is left. */
function toldGuard(off: PlayerSpan[], def: PlayerSpan[], named: Record<string, string> = {}): number[] {
  const out = off.map((p) => def.findIndex((x) => x.id === named[p.id])), left = new Set(def.map((_, j) => j).filter((j) => !out.includes(j)));
  off.forEach((_, i) => {
    if (out[i] < 0 && left.delete(i)) out[i] = i;
  });
  return out.map((j) => {
    if (j >= 0) return j;
    const [next] = left;
    left.delete(next);
    return next;
  });
}
/** Who the assistant puts on whom: everybody on the man at his own position, and the best stoppers on the men to stop. */
export function assistantGuard(off: PlayerSpan[], def: PlayerSpan[], focus?: Focus): Record<string, string> {
  const out = Object.fromEntries(off.map((p, i) => [p.id, def[i].id])), busy: string[] = [];
  if (focus?.guard) return focus.guard;
  for (const id of chasedBy(focus)) {
    const at = off.findIndex((p) => p.id === id);
    if (at < 0) continue;
    const best = def.filter((p) => !busy.includes(p.id)).reduce((b, p) => (staysWith(p, STARTER_SLOTS[at]) > staysWith(b, STARTER_SLOTS[at]) ? p : b)).id, was = out[id];
    for (const k of Object.keys(out)) if (out[k] === best) out[k] = was;
    out[id] = best;
    busy.push(best);
  }
  return out;
}
/** The men a box and one or a triangle and two has a man of its own for. */
export const chasedBy = (f?: Focus): string[] => (f?.defense === 'box' ? [f.stop] : f?.defense === 'triangle' ? [f.stop, f.also] : []).filter((x): x is string => !!x);
/** Who brings the ball up: the one a trap waits for. */
export const handlerOf = (men: PlayerSpan[]): PlayerSpan => men.reduce((x, p) => (handlerScore(p) + 6 * passerWeight(p) > handlerScore(x) + 6 * passerWeight(x) ? p : x));
/** What happens when nobody guards him: he shoots well (a bad idea), waits at the rim for a lob, has time to pass from the high post, or can only shoot what he can't make. */
export type Left = 'shooter' | 'rim' | 'high' | 'drop';
export function leftAt(p: PlayerSpan): Left {
  if (shooterOf(p) >= 0.5) return 'shooter';
  if (p.primaryPosition !== 'C' && p.primaryPosition !== 'PF') return 'drop';
  return (1 - gameThree(p).rate) * rimShareOf(p) >= 0.5 ? 'rim' : 'high';
}
/** The man a defense leaves free, best first among those nobody chases; nobody when every one of them has his own man. */
export function openMan(men: PlayerSpan[], d: Focus): PlayerSpan | undefined {
  if (d.defense === 'leave') return men.find((p) => p.id === d.stop);
  if (d.defense !== 'trap' && d.defense !== 'scramble' && d.defense !== 'box' && d.defense !== 'triangle' && d.defense !== 'zone23' && d.defense !== 'zone131') return undefined;
  const busy = d.defense === 'trap' ? [d.stop] : chasedBy(d);
  // in a zone only a man who can shoot is a free man
  if (d.defense === 'zone23' || d.defense === 'zone131') return men.filter((p) => shooterOf(p) >= 0.5).reduce<PlayerSpan | undefined>((x, p) => (!x || worthLeft(p) > worthLeft(x) ? p : x), undefined);
  return men.filter((p) => !busy.includes(p.id)).reduce((x, p) => (worthLeft(p) > worthLeft(x) ? p : x));
}
const worthLeft = (p: PlayerSpan) => computeOffensiveTalent(p) * (0.7 + 0.3 * shooterOf(p));
/** A big man sets the screen. */
const SCREENS: Record<Position, number> = { PG: -1.2, SG: -1, SF: -0.4, PF: 0.2, C: 0.3 };
/** How well two men run a pick and roll against these five, about -2 to 2: the one with the ball, the other at the rim, and whether they switch. */
export function pickEdge(one: PlayerSpan, two: PlayerSpan, foes: PlayerSpan[]): number {
  const ball = (handlerScore(one) - 74) / 14 + (computeOffensiveTalent(one) - 78) / 14, rolls = SCREENS[two.primaryPosition] + (computeOffensiveTalent(two) - 72) / 16 + ((1 - gameThree(two).rate) * rimShareOf(two) - 0.42) * 2 + 0.5 * shooterOf(two);
  return Math.max(-2, Math.min(2, 0.6 * ball + 0.6 * rolls - 0.55 - 0.35 * switchesWell(foes) - 0.25 * focusFits(foes).paint));
}
/** How well a five can switch everything, 0 for a usual one. */
export const switchesWell = (five: PlayerSpan[]) => Math.max(-2, Math.min(2, (fiveSwitchability(five, STARTER_SLOTS) - REF_SWITCH.mean) / REF_SWITCH.sd));
/** How much who guards whom counts, man by man: all of it and more when nobody helps, less in a zone. */
const pairsIn = (f: Focus, off: PlayerSpan[]): number[] => {
  const mine = chasedBy(f), zone = isZone(f.defense);
  return off.map((p) => (f.defense === 'man' ? FOCUS.man.pairs : zone && !mine.includes(p.id) ? FOCUS.man.zone : 1));
};
/**
 * Whom each kind of defender is made for, and who gets away from him (2026-12-28, the user: pairs have to matter): a chaser stays with
 * shooters who run off screens and is pushed around under the basket, a man who guards the post does not come out to a big who shoots.
 */
const SUITS: Record<PlayerSpan['defensiveRole'], Partial<Record<PlayerSpan['offensiveArchetype'], number>>> = {
  'Point of Attack': { 'Primary Ball Handler': 1, 'Secondary Ball Handler': 0.8, Slasher: 0.4, 'Post Scorer': -0.8, 'Versatile Big': -0.5, 'Movement Shooter': -0.3, 'Off Screen Shooter': -0.3 },
  'Wing Stopper': { 'Shot Creator': 0.8, Slasher: 0.8, 'Athletic Finisher': 0.6, 'Post Scorer': -0.4 },
  Chaser: { 'Movement Shooter': 1.2, 'Off Screen Shooter': 1.2, 'Stationary Shooter': 1, 'Secondary Ball Handler': 0.2, 'Shot Creator': -0.3, Slasher: -0.4, 'Post Scorer': -0.8 },
  'Post Defender': { 'Post Scorer': 1, 'Versatile Big': 0.4, 'Stretch Big': -0.8, 'Primary Ball Handler': -0.6, 'Movement Shooter': -0.8, 'Off Screen Shooter': -0.8, 'Shot Creator': -0.4 },
  'Anchor Big': { 'Roll & Cut Big': 1, 'Post Scorer': 0.5, 'Athletic Finisher': 0.3, 'Stretch Big': -1, 'Stationary Shooter': -0.8, 'Movement Shooter': -0.8 },
  'Mobile Big': { 'Stretch Big': 0.8, 'Versatile Big': 0.7, 'Roll & Cut Big': 0.4, Slasher: 0.2 },
  'Switch Big': { 'Stretch Big': 0.8, 'Versatile Big': 0.6, 'Shot Creator': 0.5 },
  Helper: { 'Shot Creator': -0.3, 'Primary Ball Handler': -0.3 },
  'Low Activity': {},
};
/** 1 when he is made for guarding this man, under 0 when this is just whom he can't guard. */
export const suits = (by: PlayerSpan, p: PlayerSpan): number => SUITS[by.defensiveRole]?.[p.offensiveArchetype] ?? 0;
/** How tough each man's defender is on him, over a usual one, in tens of D-TAL. */
const toughOn = (by: PlayerSpan, i: number, p: PlayerSpan) => Math.max(-3, Math.min(3, (staysWith(by, STARTER_SLOTS[i]) - 50) / 10 + FOCUS.guard.usual + FOCUS.guard.suits * suits(by, p)));
const toughness = (guard: number[], def: PlayerSpan[], off?: PlayerSpan[]) => guard.map((j, i) => (off ? toughOn(def[j], i, off[i]) : Math.max(-3, Math.min(3, (staysWith(def[j], STARTER_SLOTS[i]) - 50) / 10))));
/** Who a five would guard whom with, untold: the other side's man, then his own. */
export function usualGuard(off: PlayerSpan[], def: PlayerSpan[], named?: Record<string, string>): Record<string, string> {
  return Object.fromEntries(toldGuard(off, def, named).map((j, i) => [off[i].id, def[j].id]));
}
/** What a man makes of a weak defender, 1 for a usual starter: a scorer goes at him all night, a man who waits in the corner hardly does. */
const goesAt = (p: PlayerSpan) => Math.max(0.2, Math.min(1.3, (computeOffensiveTalent(p) - 45) / 31));
/** How tough his defender is on this very man: Carter is no great defender, and against Danny Green it does not show. */
const felt = (p: PlayerSpan, tough: number) => (tough < 0 ? tough * goesAt(p) : tough);
/** The same under a plan: in a zone it counts for less, and when they switch, everybody meets everybody, and a scorer the one he wants. */
function toughUnder(f: Focus, guard: number[], off: PlayerSpan[], def: PlayerSpan[]): number[] {
  const stops = (x: number) => (x > 0 ? x * FOCUS.guard.stop : x), own = toughness(guard, def, off).map(stops), pairs = pairsIn(f, off), k = FOCUS.switch;
  if (f.defense !== 'switch') return own.map((x, i) => x * pairs[i]);
  return own.map((x, i) => {
    const all = def.map((p) => stops(toughOn(p, i, off[i]))), mean = all.reduce((v, y) => v + y, 0) / all.length, picks = k.worst * Math.max(0, Math.min(1, (goesAt(off[i]) - 0.75) / 0.5));
    return (1 - k.mix) * x + k.mix * (mean + picks * (Math.min(...all) - mean));
  });
}
/** The man each of them has on him under a plan, how tough he is there, in tens of D-TAL over a usual one, and how much of it this man feels. */
export function onWhom(off: PlayerSpan[], def: PlayerSpan[], focus: Focus): { by: PlayerSpan; tough: number; felt: number }[] {
  const guard = toldGuard(off, def, assistantGuard(off, def, focus)), tough = toughness(guard, def, off);
  return guard.map((j, i) => ({ by: def[j], tough: tough[i], felt: felt(off[i], tough[i]) }));
}
/** What going to a man has over his defender: his offense against the defense in front of him, about -2 to 2. */
export const goEdge = (p: PlayerSpan, tough: number) => Math.max(-2, Math.min(2, (computeOffensiveTalent(p) - 70) / 12 - tough / 1.5));
const guardNow = (off: PlayerSpan[], def: PlayerSpan[], d: Orders) => toldGuard(off, def, d.focus ? assistantGuard(off, def, d.focus) : d.tactics.guard);
/** Bad defenders give up more, but a shot is still a shot: past a usual one it counts for less and less. */
const softCap = (m: number) => (m > 1 ? 1 + (FOCUS.level.best - 1) * (1 - Math.exp(-(m - 1) / (FOCUS.level.best - 1))) : Math.max(FOCUS.level.worst, m));
/** How much a focus does with these men, and how much of its price they pay. */
const strength = (fit: number) => 1 + FOCUS.fit * fit;
const price = (s: number) => Math.max(0.3, 2 - s);
/** More or fewer of his twos at the rim, each as good as before. */
function moveRim(c: CourtPlayer, by: number): void {
  const share = Math.max(0.05, Math.min(0.92, c.rimShare * by));
  c.twoPct += (share - c.rimShare) * RIM_MID_GAP;
  c.rimShare = share;
}
/** How much of a shooter he is, 0 to 1: you can't lose a man who neither takes threes nor makes them. */
export const shooterOf = (p: PlayerSpan) => Math.max(0, Math.min(1, (gameThree(p).pct - 0.31) / 0.07)) * Math.min(1, gameThree(p).rate / SHOOTER_RATE);
/** How much a trap or a scramble takes with these hands against this ball, 1 for a usual pair of fives. */
export const takes = (foes: PlayerSpan[], men: PlayerSpan[]) => 1 + FOCUS.hands * Math.max(-2, Math.min(2, 0.8 * focusFits(foes).hands - 0.6 * ((Math.max(...men.map(handlerScore)) - REF_HANDLER.mean) / REF_HANDLER.sd)));
/** The same for the hands in the lanes of a 1-3-1: the better they pass, the less it gets. */
export const reaches = (foes: PlayerSpan[], men: PlayerSpan[]) => 1 + FOCUS.zone131.hands * Math.max(-2, Math.min(2, 0.8 * focusFits(foes).hands - FOCUS.zone131.pass * focusFits(men).pass));
/** How much a man makes of it when nobody looks after him, 1 for a usual starter. */
const danger = (p: PlayerSpan) => 0.25 + 0.4 * goesAt(p) + 0.6 * shooterOf(p);
/** How well a man finds the free one when two are on him, 1 for a usual playmaker. */
export const readsIt = (p: PlayerSpan) => 1 - FOCUS.trap.reads + FOCUS.trap.reads * Math.min(1.8, passerWeight(p) / 3.2);
/** The match with a plan: a real night's percentages, and what both plans make of them, man by man. */
function applyFocus(court: CourtPlayer[], { own, other, foes }: Told): void {
  const F = FOCUS, a = own.focus!, d = other.focus!, men = court.map((c) => c.player.span), mine = focusFits(men), theirs = focusFits(foes), guard = guardNow(men, foes, other), tough = toughUnder(d, guard, men, foes);
  const prey = a.attack === 'hunt' && a.hunt !== RIM && a.hunt !== OPEN ? guard.findIndex((j) => foes[j].id === a.hunt) : -1, free = a.attack === 'hunt' && a.hunt === OPEN ? openMan(men, d) : undefined;
  const mean = court.reduce((v, c) => v + c.shotShare, 0) / court.length, chased = chasedBy(d), trapped = d.defense === 'trap' ? (men.some((p) => p.id === d.stop) ? d.stop : handlerOf(men).id) : undefined, left = d.defense === 'leave' ? men.find((p) => p.id === d.stop) : undefined;
  // how well the men on them do it: the price for the rest follows the better of the two
  const on = chased.map((id) => men.findIndex((p) => p.id === id)).filter((i) => i >= 0).map((i) => strength(tough[i])), best = Math.max(0, ...on), take = takes(foes, men), reach = reaches(foes, men), two1 = men.find((p) => p.id === trapped);
  // two men on somebody else: he has his own man for himself
  const answer = d.defense === 'trap' && (a.attack === 'iso' || a.attack === 'pick') && a.star !== trapped ? 0.02 : (a.attack && d.defense && ANSWERS[a.attack]?.[d.defense]) || 0, fresh = 1 - F.fresh.makes * (d.fresh ?? 0);
  const screens = a.attack === 'pick' ? men.find((p) => p.id === a.roll) : undefined, runs = a.attack === 'pick' ? men.find((p) => p.id === a.star) : undefined, two2 = screens && runs && screens !== runs ? pickEdge(runs, screens, foes) : -1;
  const lost = court.reduce((v, c) => v + c.turnoverShare, 0);
  court.forEach((c, i) => {
    const p = men[i], form = own.form[p.id] ?? 0, two = twoPointPct(p), three = gameThree(p).pct, hard = felt(p, tough[i]);
    c.shotShare = mean * (c.shotShare / mean) ** F.level.shares;
    c.twoPct = (two + F.level.pull * (c.twoPct - two)) * F.level.two;
    c.threePct = (three + F.level.pull * (c.threePct - three)) * F.level.three;
    c.foul *= F.level.foul;
    let makes = (1 - COACH.tired.shoot * legsOf(own, p.id)) * (1 + form), feeds = 1, tov = 1;
    c.shotShare *= Math.max(0.5, 1 - F.guard.shots * hard) * (1 + COACH.hot * form) * (1 - COACH.tired.shots * legsOf(own, p.id));
    if (tough[i] > 0) c.threeRate *= 1 - F.guard.arc * tough[i];
    else {
      const more = mean * F.guard.open * (-(tough[i] + hard) / 2) * shooterOf(p) * Math.min(1, mean / c.shotShare);
      c.threeRate = Math.min(0.9, (c.threeRate * c.shotShare + more) / (c.shotShare + more));
      c.shotShare += more;
      c.threePct *= 1 + F.guard.clean * -hard;
    }
    const inner = (1 - c.threeRate) * c.rimShare, outer = c.threeRate, open = (rate: number, by: number) => {
      c.threeRate = Math.min(0.85, c.threeRate * rate);
      c.threePct *= 1 + by;
    };
    makes *= fresh;
    if (a.tempo) makes *= 1 + F[a.tempo].set + F[a.tempo].legs * focusFits(men).fast + (a.tempo === 'slow' ? F.slow.fit * goEdge(p, tough[i]) : 0);
    makes *= 1 + answer - (d.defense === 'man' ? F.man.stay : 0) - (d.defense === 'hack' && d.stop !== p.id && men.some((x) => x.id === d.stop) ? F.hack.cold : 0);
    if (d.defense === 'man') {
      c.setup2 *= F.man.setup;
      c.setup3 *= F.man.setup;
    }
    if (d.defense === 'paint') {
      const s = strength(theirs.paint), k = F.paint;
      c.shotShare *= Math.max(0.4, 1 - k.shots * s * inner);
      feeds += k.feeds * s * inner;
      tov += k.tov * s * inner;
      moveRim(c, 1 - k.rimShare * s);
      open(k.threeRate, k.open * price(s));
      makes *= 1 - k.crowd * s * inner;
    }
    if (d.defense === 'threes') {
      const s = strength(theirs.arc), k = F.threes;
      c.shotShare *= Math.max(0.4, 1 - k.shots * s * outer);
      feeds += k.feeds * s * outer;
      tov += k.tov * s * outer;
      c.threeRate *= 1 - (1 - k.threeRate) * s;
      c.threePct *= 1 - k.three * s;
      moveRim(c, k.rimShare);
    }
    if (d.defense === 'switch') {
      const k = F.switch;
      makes *= 1 - k.makes - k.fit * switchesWell(foes);
      c.setup2 *= k.setup;
      c.setup3 *= k.setup;
      c.threeRate *= k.threeRate;
      // the small one is under the basket with him now
      if (i >= 3) c.twoPct *= 1 + k.post * price(1 + 0.5 * switchesWell(foes)) * goesAt(p);
    }
    if (d.defense === 'drop') {
      const s = strength(theirs.paint), k = F.drop;
      c.shotShare *= Math.max(0.5, 1 - k.shots * s * inner);
      moveRim(c, 1 - k.rimShare * s);
      c.threeRate *= k.threeRate;
      c.setup3 *= k.setup;
      // the one who comes off the screen shoots before the big man is there
      if (i < 3) makes *= 1 + k.pull * shooterOf(p) * goesAt(p);
    }
    if (d.defense === 'zone23') {
      const s = strength(theirs.paint), k = F.zone23;
      c.shotShare *= Math.max(0.45, 1 - k.shots * s * inner);
      feeds += k.feeds * s * inner;
      moveRim(c, 1 - k.rimShare * s);
      open(k.threeRate, k.open * price(s) * shooterOf(p));
      makes *= 1 - k.crowd * s * inner;
    }
    if (d.defense === 'zone32') {
      const s = strength(theirs.arc), k = F.zone32;
      c.shotShare *= Math.max(0.45, 1 - k.shots * s * outer) * (1 + k.inner * inner * price(s));
      feeds += k.feeds * s * outer;
      c.threeRate *= 1 - (1 - k.threeRate) * s;
      c.threePct *= 1 - k.three * s;
    }
    if (d.defense === 'zone131') open(F.zone131.threeRate, F.zone131.open * price(reach) * shooterOf(p));
    if (chased.length && on.length) {
      const k = d.defense === 'box' ? F.box : F.triangle;
      if (chased.includes(p.id)) {
        const s = strength(tough[i]);
        c.shotShare *= Math.max(0.35, 1 - k.shots * s);
        makes *= 1 - k.makes * s;
        feeds += k.feeds * s;
        tov += k.tov * s;
      } else {
        // four for the rest are enough when the rest can't do much
        open(k.threeRate, k.open * price(best) * danger(p));
        if (d.defense === 'triangle') c.twoPct *= 1 + F.triangle.two * price(best) * danger(p);
      }
    }
    if (d.defense === 'trap') {
      const k = F.trap, on1 = take * (two1 === handlerOf(men) ? 1 : 1.15);
      if (p.id === trapped) {
        c.shotShare *= Math.max(0.35, 1 - k.shots * on1);
        makes *= 1 - k.makes * on1;
        feeds += k.feeds;
        tov += k.tov * on1;
      } else {
        open(k.threeRate, 0);
        makes *= 1 + k.open * price(take) * readsIt(two1!);
      }
    }
    if (d.defense === 'scramble') open(F.scramble.threeRate, F.scramble.open * price(take));
    if (left) {
      const k = F.leave, at = leftAt(left);
      if (p === left) {
        c.shotShare *= 1 + k.shots * (at === 'rim' ? 0.4 : at === 'high' ? 0.7 : 1);
        // a man who can score does not only stand there: with nobody on him he takes what he likes
        makes *= 1 + k.scores * Math.max(0, Math.min(1, (computeOffensiveTalent(p) - 72) / 22));
        if (at === 'rim') {
          moveRim(c, 1.15);
          c.twoPct *= 1 + k.lob;
        } else open(at === 'shooter' ? 1.4 : 1.45, k.open + k.clean * shooterOf(p));
        if (at === 'high') feeds += k.feeds;
      } else {
        const s = at === 'rim' ? 0.7 : 1;
        c.shotShare *= Math.max(0.5, 1 - 0.3 * s * inner);
        moveRim(c, 1 - k.rimShare * s);
        makes *= 1 - k.crowd * s * (0.35 + inner);
      }
    }
    if (a.attack === 'inside') {
      c.shotShare *= 1 + F.inside.shots * inner;
      c.threeRate *= F.inside.threeRate;
      moveRim(c, F.inside.rimShare);
      c.twoPct *= 1 + F.inside.makes + F.inside.fit * mine.inside - F.inside.met * theirs.paint;
      c.foul *= F.inside.foul;
    }
    if (a.attack === 'threes') {
      c.shotShare *= 1 + F.arc.shots * outer;
      c.threeRate = Math.min(0.85, c.threeRate * F.arc.threeRate);
      c.threePct *= 1 + F.arc.makes + F.arc.fit * mine.threes - F.arc.met * theirs.arc;
    }
    if (a.attack === 'iso') {
      const k = F.iso;
      if (a.star === p.id) {
        c.shotShare *= k.shots;
        makes *= 1 + k.makes + k.fit * goEdge(p, tough[i]);
        feeds *= k.feeds;
        tov *= k.tov;
      } else {
        feeds *= k.others;
        makes *= 1 - k.stand;
      }
    }
    if (a.attack === 'pick') {
      const k = F.pick;
      if (p === runs || p === screens) {
        c.shotShare *= p === runs ? k.shots : k.roll;
        if (p === runs) feeds *= k.feeds;
        else moveRim(c, k.rimShare);
        makes *= 1 + k.makes + k.fit * two2;
      }
    }
    if (a.attack === 'move') {
      const k = F.move;
      c.shotShare = mean * (c.shotShare / mean) ** k.even;
      c.setup2 = Math.min(0.97, c.setup2 * k.setup);
      c.setup3 = Math.min(0.97, c.setup3 * k.setup);
      feeds = 0.5 + 0.5 * feeds;
      makes *= 1 + k.makes + k.fit * mine.pass;
    }
    if (a.attack === 'hunt' && a.hunt === RIM) {
      const k = F.rim;
      c.shotShare *= 1 + k.shots * inner;
      c.threeRate *= k.threeRate;
      moveRim(c, k.rimShare);
      c.twoPct *= 1 + k.makes - k.met * theirs.paint;
      c.foul *= k.foul;
    }
    if (a.attack === 'hunt' && a.hunt === OPEN) {
      if (p === free) {
        c.shotShare *= 1 + F.free.shots;
        makes *= 1 + F.free.makes;
      } else if (!free) makes *= 1 - F.free.none;
    }
    if (prey >= 0) {
      const k = F.hunt;
      if (i === prey) {
        c.shotShare *= 1 + k.shots;
        makes *= 1 - k.fit * hard - (d.defense === 'paint' ? k.helped : 0);
        c.foul *= k.foul;
      } else makes *= 1 - k.stand;
    }
    if (a.last && a.star === p.id) {
      c.shotShare *= COACH.last.shots;
      if (d.last) makes *= d.stop === p.id ? COACH.last.hit : COACH.last.missed;
    }
    c.twoPct *= makes;
    c.threePct *= makes;
    c.feeds = feeds;
    c.turnoverShare *= tov;
  });
  // who loses the ball changes here; how many are lost is up to `focusClash`
  const now = court.reduce((v, c) => v + c.turnoverShare, 0);
  for (const c of court) c.turnoverShare *= lost / now;
}
/** The rest of both plans, once the fives stand there: what the rim is worth, how many balls are lost, who gets the second shots. */
function focusClash(c: Clash, off: CourtPlayer[], def: CourtPlayer[], { own, other }: Told): Clash {
  const F = FOCUS, a = own.focus!, d = other.focus!, spans = def.map((x) => x.player.span), men = off.map((x) => x.player.span), fit = focusFits(spans), tough = toughUnder(d, c.guard, men, spans), keys = ['rim', 'mid', 'three'] as const;
  const chased = chasedBy(d), at = men.findIndex((p) => p.id === d.stop), left = d.defense === 'leave' && at >= 0 ? leftAt(men[at]) : undefined, take = takes(spans, men), reach = reaches(spans, men), doubled = d.defense === 'trap' ? (men.find((p) => p.id === d.stop) ?? handlerOf(men)) : undefined;
  const mods = c.mods.map((m, i) => {
    const out = { ...m }, worn = 1 + COACH.tired.guard * legsOf(other, spans[c.guard[i]].id), pair = (1 - F.guard.makes * felt(men[i], tough[i])) * (1 + (a.drill?.attack ? F.drill : 0) - (d.drill?.defense ? F.drill : 0));
    for (const k of keys) out[k] = softCap(m[k] * worn) * pair;
    if (d.defense === 'paint') out.rim *= 1 - F.paint.rim * strength(fit.paint);
    if (d.defense === 'threes') out.rim *= 1 + F.threes.rim * price(strength(fit.arc));
    if (d.defense === 'box' && !chased.includes(men[i].id)) out.rim *= 1 - F.box.rim;
    if (d.defense === 'scramble') out.rim *= 1 + F.scramble.rim;
    if (d.defense === 'zone23') out.rim *= 1 - F.zone23.rim * strength(fit.paint);
    if (d.defense === 'zone131') out.rim *= 1 + F.zone131.rim;
    if (d.defense === 'zone32') {
      out.rim *= 1 + F.zone32.rim * price(strength(fit.arc));
      out.mid *= 1 + F.zone32.mid;
    }
    if (d.defense === 'drop') {
      out.rim *= 1 - F.drop.rim * strength(fit.paint);
      out.mid *= 1 + F.drop.mid;
    }
    return out;
  });
  const lost = d.defense === 'paint' ? F.paint.lost : d.defense === 'threes' ? F.threes.lost : d.defense === 'zone23' ? F.zone23.lost : d.defense === 'zone32' ? F.zone32.lost : d.defense === 'zone131' ? F.zone131.lost * reach : d.defense === 'trap' ? F.trap.lost * take * (doubled === handlerOf(men) ? 1 : F.trap.away) : d.defense === 'scramble' ? F.scramble.lost * take : chased.some((id) => men.some((p) => p.id === id)) ? (d.defense === 'box' ? F.box.lost : F.triangle.lost) : 0;
  const prey = a.attack === 'hunt' ? spans.findIndex((p) => p.id === a.hunt) : -1, boards = d.defense === 'paint' || d.defense === 'drop' ? F.glass.paint : d.defense === 'threes' || d.defense === 'zone32' ? F.glass.threes : 1, glass = a.attack === 'glass' ? (1 + F.glass.oreb * strength(focusFits(men).glass)) * boards : 1;
  const care = a.attack === 'inside' ? F.inside.lost : a.attack === 'iso' ? F.iso.lost : a.attack === 'pick' ? F.pick.lost : a.attack === 'move' ? F.move.lost * (1 + 0.04 * fit.hands) : a.attack === 'hunt' ? (a.hunt === RIM ? F.rim.lost : F.hunt.lost) : 1;
  return {
    ...c,
    mods,
    finish: F.fast.finish,
    tovMul: c.tovMul * (1 + lost) * care * (a.tempo ? F[a.tempo].lost : 1) * (1 + F.fresh.lost * (d.fresh ?? 0)),
    stealShare: Math.min(0.85, c.stealShare * (d.defense === 'trap' || d.defense === 'scramble' || d.defense === 'zone131' ? F[d.defense].steal : 1)),
    foulRate: c.foulRate * (d.defense === 'scramble' || d.defense === 'zone23' || d.defense === 'zone32' || d.defense === 'zone131' ? F[d.defense].foul : 1),
    oreb: c.oreb * (a.defense === 'breaks' ? F.breaks.oreb : 1) * (a.attack === 'threes' ? F.arc.oreb : glass) * (d.defense === 'scramble' || d.defense === 'zone23' || d.defense === 'zone32' || d.defense === 'zone131' || d.defense === 'drop' ? F[d.defense].oreb : left === 'rim' ? F.leave.oreb : 1),
    ...(d.defense === 'hack' && at >= 0 ? { hack: at } : {}),
    ...(prey >= 0 ? { def: { ...c.def, weakest: prey }, huntP: F.hunt.often * (d.defense === 'paint' ? 0.7 : 1) * (chased.length ? 0.5 : 1) } : {}),
  };
}
/** How often a side is off on a break under both plans. */
function focusRuns(own: Orders, other: Orders, men: PlayerSpan[], foes: PlayerSpan[]): number {
  const a = own.focus!, d = other.focus!, F = FOCUS;
  const usual = Math.max(0.4, 1 + F.fast.own * focusFits(men).fast);
  return usual * (d.attack === 'glass' ? 1 + (F.glass.runs - 1) * strength(focusFits(men).fast) : 1) * (a.tempo === 'push' ? 1 + (F.push.runs - 1) * strength(focusFits(men).fast) : a.tempo ? F.slow.runs : 1) * (d.tempo ? F[d.tempo].back : 1) * (a.defense === 'breaks' ? F.breaks.mine : a.defense === 'scramble' || a.defense === 'zone131' ? F[a.defense].runs : 1) * (d.defense === 'breaks' ? 1 - (1 - F.breaks.theirs) * Math.min(1.25, strength(focusFits(foes).back)) : 1);
}
function applyOrders(court: CourtPlayer[], { own, other, foes }: Told): void {
  const t = own.tactics, d = other.tactics, men = court.map((c) => c.player.span), two = court.find((c) => c.player.span.id === d.double), e = edgesOn(men, foes), them = edgesOn(foes, men);
  const tough = toughness(toldGuard(men, foes, d.guard), foes), flat = d.scheme === 'zone' ? 1 - COACH.zone.blend : 1;
  const theirLegs = foes.reduce((v, p) => v + legsOf(other, p.id), 0) / foes.length;
  if (t.style === 'pass') {
    const mean = court.reduce((v, c) => v + c.shotShare, 0) / court.length;
    for (const c of court) c.shotShare = mean * (c.shotShare / mean) ** COACH.pass.even;
  }
  court.forEach((c, i) => {
    const id = men[i].id, form = own.form[id] ?? 0;
    let makes = (1 - COACH.tired.shoot * legsOf(own, id)) * (1 + form);
    c.shotShare *= Math.max(0.4, 1 - COACH.guard.shots * tough[i] * flat) * (1 + COACH.hot * form) * (1 - COACH.tired.shots * legsOf(own, id));
    if (t.go === id) {
      c.shotShare *= COACH.go.shots;
      makes *= 1 + COACH.go.base + COACH.go.edge * goEdge(men[i], tough[i] * flat);
    }
    if (t.last && d.last) {
      // one trip, one man, and two coaches who guessed
      if (t.go === id) c.shotShare *= COACH.last.shots;
      if (t.go === id) makes *= two === c ? COACH.last.hit : COACH.last.missed;
    } else if (two === c) {
      c.shotShare *= COACH.double.shots;
      makes *= COACH.double.makes;
    } else if (two) makes *= 1 + COACH.double.open + COACH.double.pass * Math.min(1, passerWeight(two.player.span) / 4) + (t.style === 'pass' ? COACH.double.moved : 0);
    if (d.lock === id) {
      c.shotShare *= COACH.lock.shots;
      makes *= COACH.lock.makes;
    }
    if (t.style === 'inside') {
      c.threeRate *= COACH.inside.threeRate;
      c.rimShare = Math.min(0.9, c.rimShare * COACH.inside.rim);
      c.twoPct *= 1 + COACH.inside.base + COACH.inside.edge * e.inside - (d.scheme === 'zone' ? COACH.zone.inside : 0);
    }
    if (t.style === 'threes') {
      c.threeRate = Math.min(0.9, c.threeRate * COACH.threes.threeRate);
      c.threePct *= 1 + COACH.threes.base + COACH.threes.edge * e.threes + (d.scheme === 'zone' ? COACH.zone.open : 0);
    }
    if (t.style === 'pass') makes *= 1 + COACH.pass.base + COACH.pass.edge * e.pass + (d.scheme === 'press' ? COACH.press.passed : 0);
    if (t.style === 'run') makes *= 1 + COACH.run.base + COACH.run.edge * e.run + COACH.run.tired * theirLegs;
    if (t.style === 'run') makes *= 1 + (d.scheme === 'press' ? COACH.press.broken : d.scheme === 'back' ? -COACH.back.met : 0);
    if (d.scheme === 'arc') {
      c.threeRate *= COACH.arc.threeRate;
      c.threePct *= COACH.arc.three;
      c.rimShare = Math.min(0.9, c.rimShare * COACH.arc.rimShare);
    }
    if (d.scheme === 'zone') {
      c.threeRate = Math.min(0.9, c.threeRate * COACH.zone.threeRate);
      c.rimShare *= COACH.zone.rimShare;
      c.threePct *= COACH.zone.three - COACH.zone.edge * them.zone;
    }
    c.twoPct *= makes;
    c.threePct *= makes;
  });
}
/** What the orders do once both fives stand there: a zone hides each man in the others, a press takes the ball and leaves the rim, tired men are beaten. */
function orderClash(c: Clash, off: CourtPlayer[], def: CourtPlayer[], { own, other }: Told): Clash {
  const s = other.tactics.scheme, style = own.tactics.style, keys = ['rim', 'mid', 'three'] as const, spans = def.map((x) => x.player.span), tough = toughness(c.guard, spans).map((v) => 1 - COACH.guard.makes * v);
  const legs = c.guard.map((j) => legsOf(other, spans[j].id)), avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length, blend = (l: number[], i: number) => (s === 'zone' ? l[i] + COACH.zone.blend * (avg(l) - l[i]) : l[i]);
  const press = s === 'press' ? COACH.press.tov + COACH.press.edge * edgesOn(spans, off.map((x) => x.player.span)).press : 1;
  const mods = c.mods.map((m, i) => {
    const out = { ...m }, worn = (1 + COACH.tired.guard * blend(legs, i)) * blend(tough, i);
    for (const k of keys) out[k] = blend(c.mods.map((x) => x[k]), i) * worn;
    if (s === 'zone') {
      out.rim *= COACH.zone.rim;
      out.foul *= COACH.zone.fouls;
    }
    if (s === 'press') out.rim *= COACH.press.rim;
    if (s === 'arc') out.rim *= COACH.arc.rim;
    return out;
  });
  return {
    ...c,
    mods,
    tovMul: c.tovMul * press * (style === 'pass' ? COACH.pass.tov : style === 'run' ? COACH.run.tov : 1),
    stealShare: Math.min(0.8, c.stealShare * (s === 'press' ? COACH.press.steal : 1)),
    oreb: c.oreb * (s === 'zone' ? COACH.zone.oreb : 1) * (own.tactics.scheme === 'back' ? COACH.back.oreb : 1),
    huntP: c.huntP * (s === 'zone' ? COACH.zone.hunt : 1),
  };
}

export function simulateLiveGame(
  yours: Lineup,
  legends: Lineup,
  margin: number,
  seed: string,
  jokerId?: string,
  plans?: GamePlans,
): LiveGameResult {
  // Deterministic retakes: the first game of the seed whose winner agrees with a clear favourite.
  let game = playGame(yours, legends, margin, seed, jokerId, plans);
  // The clear-favourite line reads the margin over the game's own (shorter) length, as the odds do.
  const m = game.expectedMargin;
  for (let take = 1; take < 40 && Math.abs(m) >= CLEAR_FAVOURITE && game.final[0] > game.final[1] !== m > 0; take++) {
    game = playGame(yours, legends, margin, `${seed}~${take}`, jokerId, plans);
  }
  return game;
}

interface CourtPlayer {
  player: Player;
  /** Share of his shots that draw a shooting foul. */
  foul: number;
  /** His share of this five's shots and his percentages, re-read for this five (`contextStats.ts`). */
  shotShare: number;
  /** His share of this five's turnovers: the part of his usage that ends in one (`contextStats.ts`). */
  turnoverShare: number;
  twoPct: number;
  threePct: number;
  /** His two-pointers split by where they come from: share at the rim, and the make rate there and
   * from mid-range (the two average back to `twoPct`). */
  rimShare: number;
  rimPct: number;
  midPct: number;
  /** His three-point attempts per shot. */
  threeRate: number;
  /** His share of the five's plays (who the defense guards first). */
  usage: number;
  /** Share of his twos and threes set up by a pass in this five (`setupHere`), and how much better
   * those go in than his own (`setupEdge`). */
  setup2: number;
  setup3: number;
  edge2: number;
  edge3: number;
  /** His share of unassisted makes — who takes the shot when the clock runs out. */
  ownShare: number;
  /** How much more often than usual the pass is his (the match with a plan). */
  feeds?: number;
}

interface GameRoster {
  players: Player[];
  /** Minutes each player is due at each slot (a five: 48 at his own slot). */
  slotMinutes: Record<Position, { player: Player; minutes: number }[]>;
  starters: Lineup;
}

function labelPlayers(spans: { span: PlayerSpan; slot: Position }[], joker: (s: PlayerSpan) => boolean): Player[] {
  const names = new Map<string, number>();
  for (const { span } of spans) names.set(lastName(span.playerName), (names.get(lastName(span.playerName)) ?? 0) + 1);
  return spans.map(({ span, slot }) => ({
    span,
    slot,
    label: (names.get(lastName(span.playerName)) ?? 0) > 1 ? span.playerName : lastName(span.playerName),
    joker: joker(span),
  }));
}

function rosterFromFive(five: Lineup, joker: (s: PlayerSpan) => boolean): GameRoster {
  const players = labelPlayers(STARTER_SLOTS.map((slot) => ({ span: five[slot]!, slot })), joker);
  const slotMinutes = {} as GameRoster['slotMinutes'];
  STARTER_SLOTS.forEach((slot, i) => (slotMinutes[slot] = [{ player: players[i], minutes: 48 }]));
  return { players, slotMinutes, starters: five };
}

/** 2026-10-02, stage 2: a full team plays its rotation — each slot's minutes as the engine set them. */
function rosterFromTeam(team: Team): GameRoster {
  const byId = new Map(team.roster.map((span) => [span.id, span]));
  const order: { span: PlayerSpan; slot: Position }[] = [];
  const seen = new Set<string>();
  for (const slot of STARTER_SLOTS) {
    for (const a of team.rotation?.slots[slot] ?? []) {
      const span = byId.get(a.playerId);
      if (span && !seen.has(span.id)) {
        seen.add(span.id);
        order.push({ span, slot });
      }
    }
  }
  const players = labelPlayers(order, () => false);
  const playerById = new Map(players.map((p) => [p.span.id, p]));
  const slotMinutes = {} as GameRoster['slotMinutes'];
  const starters: Lineup = {};
  for (const slot of STARTER_SLOTS) {
    slotMinutes[slot] = (team.rotation?.slots[slot] ?? [])
      .filter((a) => a.minutes > 0 && playerById.has(a.playerId))
      .map((a) => ({ player: playerById.get(a.playerId)!, minutes: a.minutes }));
    if (slotMinutes[slot][0]) starters[slot] = slotMinutes[slot][0].player.span;
  }
  return { players, slotMinutes, starters };
}

/** Substitutions: before each possession the five is chosen as a whole. Each man in each slot is
 * "due" by how far he is behind an even pace through his minutes there (planned x elapsed share,
 * minus what he has played); the man already on the floor counts `SUB_MARGIN` minutes extra, nobody
 * plays two slots at once, and a man past his minutes plays only when nobody else can. The starters
 * open the game. 2026-10-02: picking slot by slot, starters first, spent the starters' minutes early
 * and left the bench for the end, where a backup listed at two slots could cover only one and a
 * starter played past his minutes (Bird 37 -> 40). */
const SUB_MARGIN = 4;
const SPENT_PENALTY = 100;

class Bench {
  private roster: GameRoster;
  private left: Map<Position, Map<Player, number>>;
  private planned: Map<Position, Map<Player, number>>;
  private court = new Map<Position, Player>();
  private elapsed = 0;
  constructor(roster: GameRoster) {
    this.roster = roster;
    this.left = new Map(STARTER_SLOTS.map((slot) => [slot, new Map(roster.slotMinutes[slot].map((e) => [e.player, e.minutes]))]));
    this.planned = new Map(STARTER_SLOTS.map((slot) => [slot, new Map(roster.slotMinutes[slot].map((e) => [e.player, e.minutes]))]));
  }
  next(minutes: number): Player[] {
    const pace = Math.min(1, (this.elapsed + minutes) / 48);
    // A starter is due first: at tip-off nobody has played, so the bigger planned share wins.
    const options = STARTER_SLOTS.map((slot) => {
      const left = this.left.get(slot)!;
      const planned = this.planned.get(slot)!;
      const current = this.court.get(slot);
      return [...left].map(([player, remaining]) => {
        const plan = planned.get(player) ?? 0;
        const due = plan * pace - (plan - remaining);
        return { player, score: due + (player === current ? SUB_MARGIN : 0) - (remaining <= 0 ? SPENT_PENALTY : 0) };
      });
    });
    let best: (Player | undefined)[] = [];
    let bestScore = -Infinity;
    const pick: (Player | undefined)[] = [];
    const taken = new Set<Player>();
    const search = (i: number, score: number) => {
      if (i === STARTER_SLOTS.length) {
        if (score > bestScore) {
          bestScore = score;
          best = [...pick];
        }
        return;
      }
      let any = false;
      for (const o of options[i]) {
        if (taken.has(o.player)) continue;
        any = true;
        taken.add(o.player);
        pick[i] = o.player;
        search(i + 1, score + o.score);
        taken.delete(o.player);
      }
      if (!any) {
        pick[i] = undefined;
        search(i + 1, score - 2 * SPENT_PENALTY);
      }
    };
    search(0, 0);
    const five: Player[] = [];
    const used = new Set(best.filter((p): p is Player => Boolean(p)));
    STARTER_SLOTS.forEach((slot, i) => {
      const chosen = best[i] ?? this.roster.players.find((p) => !used.has(p));
      if (!chosen) return;
      used.add(chosen);
      five.push(chosen);
      this.court.set(slot, chosen);
      const left = this.left.get(slot)!;
      if (left.has(chosen)) left.set(chosen, (left.get(chosen) ?? 0) - minutes);
    });
    this.elapsed += minutes;
    return five;
  }
}

/**
 * 2026-10-07, stage 2b step 3 — defense as a mechanic (the user; budget from the NBA's four factors,
 * 2019-26: shooting 60%, turnovers 28%, rebounding 8%, fouls 4%). Each knob is per z-score of the
 * defense in `liveDefense.ts` (0 = the bench leagues' average), sized so the best tenth of defenses
 * land where the NBA's do: opponents' eFG -1.8 points, turnovers forced +1.3, defensive rebounds
 * +1.9, free throws per shot -2.3 points.
 */
/** Rim and mid-range make rates differ by this much (today: ~66% at the rim, ~42% from mid-range). */
const RIM_MID_GAP = 0.22;
const STEAL_SHARE = 0.55;
const STEAL_K = 0.08;
/** The defense knobs, in one place so the calibration scripts can sweep them. */
const DEFENSE_TUNING = {
  /** 2026-10-08 (game closer to the engine): 0.062 -> 0.03 and `tov` 0.28 -> 0.05. Blocks and steals
   * moved a team's margin 2.5x and 8x what the engine gives them (and steals fed too many fast
   * breaks); D-TAL now carries the defense through the anchor (`ANCHOR_TUNING`). */
  rim: 0.03,
  direct: 0.04,
  mid: 0.05,
  help: 0.015,
  three: 0.045,
  threeRate: 0.08,
  tov: 0.05,
  // 2026-11-25 (`SIM_REB` / `SIM_FOUL`; the score dropped team glass — measured against the game judge).
  reb: 0.1,
  foul: 0.3,
  refRim: 1.26,
  /** A player's real percentages already hold his breaks and putbacks; the half court gives back
   * what the game now adds there, so his season lands on his own numbers. */
  /* 2026-10-08: 0.99 -> 0.983 — the milder fatigue (stage 3) left more shots going in; the league
   * back to ~122 points and TS ~62.4 a team game. 2026-10-09: 0.983 -> 0.994 — giving the ball up no
   * longer lifts everyone's shooting (`SCALE_TUNING`); the league back where it was. 2026-10-15:
   * 0.994 -> 0.988 — late-clock shots no longer cost a player below his own average
   * (`LATE_TUNING.giveBack`), which this had partly been soaking up; the bench leagues back inside
   * their band (TS 63.3 -> 62.9), drafted shooters' threes within ~0.5 of their own. */
  halfCourt: 0.988,
  turnover: 0.133,
  /** A player's real free-throw rate already holds his trips in the bonus, which the game now
   * plays as their own fouls; shooting fouls give that back, so the league's free throws stay
   * where the players' own numbers put them (~32 a team game). */
  shootingFoul: 0.9,
};
/**
 * 2026-10-07, stage 2b offense channels, step 1 (the user: ball handling -> turnovers). A five
 * turns it over as often as its players really did — the sum of each one's turnover share of his
 * usage, 0.131 a trip on average over 1920 drafted fives (starters and second units of 60 AI
 * drafts), where the game used one flat rate — and a real lead handler on the floor takes care of
 * the ball beyond that (best playmaking of the five: mean 92.8, spread 5.2).
 */
const OFFENSE_TUNING = {
  ownTurnovers: 0.6,
  handler: 0.09,
};
const REF_FIVE_TURNOVERS = 0.1267;
/**
 * Step 2 (the user: passing -> shot quality). Before a shot the game decides whether a pass set it
 * up or he made it himself; a set-up shot goes in more often (`setupEdge`) and only a set-up make
 * is an assist.
 * How many of his shots are set up is his own (the user: "kto bardziej rzuca po asystach"): the
 * share of his makes that were assisted, twos and threes apart, from play-by-play since 1996-97
 * (Korver 89% / 97%, Klay 64% / 92%, Curry 35% / 57%, Harden 12% / 16%); before that, a fit of
 * those numbers on usage, position and assists (R² 0.54 / 0.59). The four beside him move it by
 * how much better or worse they pass than his real teammates, and his real percentages already
 * hold his real share, so he gains or loses only the difference.
 */
const SETUP_TUNING = {
  twoBase: 0.02,
  twoSlope: 0.08,
  threeBase: 0.04,
  threeSlope: 0.02,
  matesPower: 0.6,
};
/**
 * How much better his set-up shots are than his own, by type (the user, 2026-10-07: "uzależnij od
 * typu gracza"). Threes from NBA.com tracking 2015-16 to 2024-25 (catch-and-shoot against pull-up,
 * the same player): the gap barely depends on the type — 4.5 points for shooters who rarely shoot
 * off the catch, 5.9 for those who mostly do (Harden +4.4, Curry +3.9, Korver +4.6, Klay +3.7), so
 * 4 points plus 2 times his set-up share. Twos keep the steeper curve: the same data reads 2 points
 * for creators and 6-7 for finishers.
 */
function setupEdge(habit: { two: number; three: number }): { two: number; three: number } {
  return {
    two: SETUP_TUNING.twoBase + SETUP_TUNING.twoSlope * habit.two ** 2,
    three: SETUP_TUNING.threeBase + SETUP_TUNING.threeSlope * habit.three,
  };
}
const UNASSISTED_TWOS = buildSelfCreationYearMap('unassisted2Pt');
const UNASSISTED_THREES = buildSelfCreationYearMap('unassisted3Pt');
/** The share of his real twos and threes he made without a pass, where somebody counted (since 1996-97). */
export const madeAlone = (span: PlayerSpan) => ({ two: measuredSelfCreationForSpan(span, UNASSISTED_TWOS), three: measuredSelfCreationForSpan(span, UNASSISTED_THREES) });
const habitCache = new WeakMap<PlayerSpan, { two: number; three: number }>();
function setupHabit(span: PlayerSpan, originalUsage: number): { two: number; three: number } {
  let h = habitCache.get(span);
  if (!h) {
    const big = span.primaryPosition === 'C' || span.primaryPosition === 'PF' ? 1 : 0;
    const two = measuredSelfCreationForSpan(span, UNASSISTED_TWOS);
    const three = measuredSelfCreationForSpan(span, UNASSISTED_THREES);
    const clamp = (v: number) => Math.max(0.05, Math.min(0.97, v));
    h = {
      two: clamp(two != null ? 1 - two : 0.726 - 0.519 * originalUsage + 0.092 * big - 0.046 * span.box.apg),
      three: clamp(three != null ? 1 - three : 1.108 - 0.785 * originalUsage + 0.071 * big - 0.037 * span.box.apg),
    };
    habitCache.set(span, h);
  }
  return h;
}
/** His set-up share here: his own, moved by his four teammates' passing against his real ones'. */
function setupHere(habit: number, line: { matesAssists: number; originalMatesAssists: number }): number {
  const passing = Math.max(0.6, Math.min(1.4, (Math.max(0.5, line.matesAssists) / Math.max(0.5, line.originalMatesAssists)) ** SETUP_TUNING.matesPower));
  return Math.max(0.05, Math.min(0.97, habit * passing));
}

const REF_HANDLER = { mean: 92.8, sd: 5.2 };
const handlerCache = new WeakMap<PlayerSpan, number>();
function handlerScore(span: PlayerSpan): number {
  let h = handlerCache.get(span);
  if (h === undefined) {
    h = playmakingScoreForPlayer(span) ?? 50;
    handlerCache.set(span, h);
  }
  return h;
}
/** The best lead handler on the floor against a typical five's, as a z-score. */
function handlerZ(off: CourtPlayer[]): number {
  const handler = Math.max(...off.map((c) => handlerScore(c.player.span)));
  return Math.max(-3, Math.min(2, (handler - REF_HANDLER.mean) / REF_HANDLER.sd));
}
/**
 * Step 3 (the user: self-creation -> possessions that break down). Some trips get nothing and end
 * with the clock running out — in the NBA ~8% of shots come with 0-4 seconds left, at an eFG ~11
 * points under the league's. More of them after a reset to 14 seconds, against a strong perimeter
 * defense, and without a real lead handler. The ball then goes to whoever can make his own shot
 * (his share of unassisted makes, `ownShare`), the shot is never set up (so a catch-and-shoot
 * player also pays his own-shot gap, `setupEdge`) and goes in `LATE_TUNING.penalty` less often.
 */
const LATE_TUNING = {
  share: 0.09,
  /** How much of what a player's late shots lose comes back on all of his shots (`courtFor`): his
   * real percentages already hold them. 1 = all of it. */
  giveBack: 1,
  reset: 1.8,
  defense: 0.15,
  handler: 0.15,
  penalty: 0.06,
  creatorPower: 1.5,
};
/**
 * Step 3b-A (the user: the star channel). A bigger or smaller share of the ball moves a player's
 * shooting by 0.25 TS points per usage point on average (`contextStats.ts`), but not alike: a real
 * creator takes the extra shots he is used to making himself and loses little (~0.1), a finisher
 * or spot-up shooter made to create loses most (~0.4) — so a five with no one to take the shots
 * pays for it, and a star beside specialists does not. By his share of unassisted makes. A smaller
 * share of the ball (a star among stars) keeps the plain 0.25 gain for everyone.
 * 2026-10-09: real seasons put both ends lower (`SCALE_TUNING`): ~0.15 for a role player made to
 * create, ~0 for a creator, and no general gain for giving the ball up.
 */
const STAR_TUNING = {
  usageCostMax: 0.15,
  usageCostMin: 0,
  creatorShare: 0.6,
};
/**
 * 2026-10-09, scalability (the user: "jak ktoś z pierwszej opcji skaluje się na 2 albo 3, a 3 opcja
 * na 4-5"). Measured on the same player in consecutive seasons (8,217 pairs since 1980, age and
 * regression to the mean held fixed): a smaller share of the ball does not make a player more
 * efficient. Spot-up shooters gain a little (~0.05 TS points per usage point given up), creators and
 * passers lose a little (~0.1: their good shots came from having the ball), everyone else ~0. The
 * game used to give everyone +0.25, which made a five of stars free (each gave up the ball and
 * shot better). A bigger share costs role players ~0.15 per point and real creators ~0
 * (`STAR_TUNING`, which had 0.4 and 0.1). By the player's spacing (`shooter`) and his share of
 * unassisted makes (`creator`, as in `STAR_TUNING`).
 */
const SCALE_TUNING = {
  shooter: 0.06,
  creator: 0.08,
};
/**
 * The five as a whole: more players who need the ball than one ball. Real teams whose top five
 * brought more usage than 100% between them played a little under their talent (~1.7-2 points a
 * game per 1.0 of usage over, 739 team-seasons, each player read from his previous span); the game
 * had it the other way round (+6-7). Every shot of the five on the floor loses `perOverload` FG
 * points per 1.0 of its players' real usage added up, against the drafted fives' `ref`, so the
 * league's shooting stays where it was and only the differences between fives move.
 */
const OVERLOAD_TUNING = { perOverload: 0.05, ref: 1.14 };
function usageGiveUpScale(span: PlayerSpan, ownShare: number): number {
  const shooter = Math.max(0, Math.min(1, (teamSpacingValue(span) - 35) / 25));
  const creator = Math.min(1, ownShare / STAR_TUNING.creatorShare);
  return (SCALE_TUNING.shooter * shooter - SCALE_TUNING.creator * creator) / 0.25;
}
/**
 * Step 3b-B: a star beats good defense more often than anyone else — what makes him worth more
 * against a good team. The cut a defense takes from his shots (contests, help, closeouts, fewer
 * threes) is 70% of the usual for the best scorers (O-TAL 100), rising to the full cut at 85 and
 * below (the user: "70% ok"). A bad defense helps everyone alike.
 */
const STAR_RESIST = { share: 0.3, from: 85, to: 100 };
const starCache = new WeakMap<PlayerSpan, number>();
function defenseResist(span: PlayerSpan): number {
  let r = starCache.get(span);
  if (r === undefined) {
    const star = Math.max(0, Math.min(1, (computeOffensiveTalent(span) - STAR_RESIST.from) / (STAR_RESIST.to - STAR_RESIST.from)));
    r = 1 - STAR_RESIST.share * star;
    starCache.set(span, r);
  }
  return r;
}
/** A Clutch player (`traits.ts`) gets the ball in the clutch like a star of `CLUTCH_TRAIT.starness`. */
const clutchness = (span: PlayerSpan) => Math.max(starness(span), hasTrait(span, 'Clutch') ? CLUTCH_TRAIT.starness : 0);
/** How much of a star he is, 0 to 1 (O-TAL 85 -> 100). */
const starness = (span: PlayerSpan) => (1 - defenseResist(span)) / STAR_RESIST.share;
/**
 * Step 3b-C: the end of a close game (last four minutes, within five). The ball goes to the star —
 * his share of the shots grows by `focus` times his starness (NBA: a star's usage rises ~5-8 points
 * in the clutch) — and every shot gets harder (clutch eFG ~3 points under the rest), the star's
 * least. It barely moves the average margin; it decides close games.
 */
const CLUTCH_TUNING = {
  minutes: 4,
  margin: 5,
  focus: 0.8,
  penalty: 0.03,
  starKeep: 0.6,
};
function usageCostScale(ownShare: number): number {
  const creator = Math.min(1, ownShare / STAR_TUNING.creatorShare);
  return (STAR_TUNING.usageCostMax - (STAR_TUNING.usageCostMax - STAR_TUNING.usageCostMin) * creator) / 0.25;
}
/**
 * Step 4 (the user: rim pressure as a team). Each player's own trips to the rim are already his
 * (`rimShare`, his free-throw rate); what a five that keeps attacking the basket adds is the help it
 * draws: the defense collapses, and the threes kicked back out are better looks (`collapse` per
 * spread of the five's rim pressure, set-up threes only), and its rim protectors pick up fouls on
 * those drives (`foul`, and a fifth of the fouls at the rim go to the best rim protector on the floor
 * rather than the man guarding the shooter). The five's rim pressure is the engine's
 * (`rimPressure.ts`), against the drafted rotation fives' 71 (spread 20.5).
 */
const RIM_TUNING = {
  collapse: 0.008,
  foul: 0.08,
  helpFoulShare: 0.2,
};
const REF_RIM_PRESSURE = { mean: 71.3, sd: 20.5 };
/**
 * Step 5 (the user: switchability as a mechanic). A five that can switch takes the mismatch away: a
 * weak defender is hunted less often (`hunt` per spread of the defense's switchability, Fit's own
 * reading, `fiveSwitchability`), and the actions it kills leave more isolations — more trips that
 * end late in the clock (`iso`), where the star who makes his own shot still gets his. Against the
 * drafted rotation fives' 64.6 (spread 15.6).
 */
const SWITCH_TUNING = {
  hunt: 0.35,
  iso: 0.12,
};
const REF_SWITCH = { mean: 64.6, sd: 15.6 };
/**
 * Step 6 (the user: rotation, "a i b"). (a) A man out of his position costs on offense too, not
 * only in the matchups: the further from his own spot (`positionFitMultiplier`), the more he turns
 * it over — most handling the ball at the point — and the worse he finishes inside, most at the
 * four and five. (b) A man past his tier's minutes (`minuteProfileForSpan`, the rotation grade's
 * own ceiling) tires on top of the usual fatigue: the first `MINUTES_CAP_TOLERANCE` minutes over are
 * free, then each costs more than the one before (+4 over -0.8%, +8 over -5%).
 */
/*
 * 2026-10-08, stage 3 of the game-to-engine work (the user: "łagodna"): the offense costs x1.7, a
 * defense out of its positions now gives the other side easier shots (`defAway`, per point of the
 * five's mean position gap), and a tired player loses `fatigueScale` of the shared fatigue curve
 * (42 minutes -3% instead of -10.5%; the minute solver still prices the full curve). Two starters
 * swapped out of position now cost what the engine says (100%, was 48%), six more minutes for every
 * starter 116% (was 397%).
 */
const ROTATION_TUNING = {
  tovAtPoint: 2.04,
  tovAtGuard: 1.02,
  tovElsewhere: 0.68,
  twoInside: 0.102,
  twoElsewhere: 0.051,
  overStep: 0.0025,
  defAway: 0.28,
  fatigueScale: 0.3,
};
function outOfPosition(span: PlayerSpan, slot: Position): { tov: number; two: number } {
  const gap = Math.max(0, 1 - positionFitMultiplier(span, slot));
  const tov = slot === 'PG' ? ROTATION_TUNING.tovAtPoint : slot === 'SG' ? ROTATION_TUNING.tovAtGuard : ROTATION_TUNING.tovElsewhere;
  return { tov: 1 + tov * gap, two: gap * (slot === 'C' || slot === 'PF' ? ROTATION_TUNING.twoInside : ROTATION_TUNING.twoElsewhere) };
}
/** Fatigue for the minutes past his tier's ceiling. */
function overTierShare(span: PlayerSpan, minutes: number): number {
  const y = Math.max(0, minutes - minuteProfileForSpan(span).ceiling - MINUTES_CAP_TOLERANCE);
  return ROTATION_TUNING.overStep * y * (y + 1);
}
/** A man who can't shoot is left open (`contextStats.ts`, `SPACING_TUNING`): the few threes he does
 * take are open looks (step 7.5). How much of a non-shooter he is, 0-1, from the engine's spacing. */
const SAGGED_OPEN_THREE = 0.03;
const SPC_SIM = Number(envVar('SPC_SIM') ?? '0.4');
const CROWD_REF = 0.35;
const nonShooter = (span: PlayerSpan) => Math.max(0, Math.min(1, (35 - teamSpacingValue(span)) / 35));
/** The five's own turnover rate against an average five's (1 = average). */
function ballSecurity(off: CourtPlayer[]): number {
  const own = off.reduce((s, c) => s + c.turnoverShare, 0) / REF_FIVE_TURNOVERS;
  const z = handlerZ(off);
  return Math.max(0.6, Math.min(1.6, own ** OFFENSE_TUNING.ownTurnovers * Math.exp(-OFFENSE_TUNING.handler * z)));
}
/** Five-level reference: the best rim protector plus a share of the second, and both ends'
 * rebounding per 36 summed over a five (bench leagues, minutes-weighted). */
const REF_FIVE_OREB = 5 * REFERENCE.oreb36.mean;
const SD_FIVE_OREB = REFERENCE.oreb36.sd * Math.sqrt(5);
const REF_FIVE_DREB = 5 * REFERENCE.dreb36.mean;
const SD_FIVE_DREB = REFERENCE.dreb36.sd * Math.sqrt(5);
const MOD_FLOOR = 0.75;
const MOD_CEIL = 1.25;
const clampMod = (v: number) => Math.max(MOD_FLOOR, Math.min(MOD_CEIL, v));
/** Hunting the weakest defender: chance per z he trails his four teammates, and what he gives up. */
const HUNT_PER_Z = 0.07;
const MAX_HUNT = 0.25;
const HUNT_PER_DTAL = 0.03;
/** Fouls away from the shot per trip, the bonus from the fifth team foul, six to foul out. */
const NON_SHOOTING_FOUL = 0.065;
const BONUS_FOULS = 4;
/** In overtime a team is in the penalty from its fourth foul. */
const OT_BONUS_FOULS = 3;
const OVERTIME_SECONDS = 300;
const MAX_OVERTIMES = 3;
/** 2026-11-11: the end of a quarter — how often the trip before the last goes early for a
 * 2-for-1, and how often that extra trip is only a heave from deep. */
const END_OF_QUARTER = { twoForOne: 0.55, heave: 0.3, extraSeconds: 5 };
const HEAVE_PCT = 0.04;
/** A shot taken early on purpose (2-for-1, a team behind hurrying) is a little worse. */
const QUICK_SHOT_PENALTY = 0.02;
/** A team that needs a three takes one this often. */
const NEED_THREE_RATE = 0.85;
/** The clocked endgame (`closeOut`), seconds. A team behind fouls on purpose under `foulUnder`
 * (under `foulEarlyUnder` when down four or more), not when down more than `giveUp` (`giveUpLate`
 * inside the last shot clock). */
const ENDGAME = {
  seconds: 120, lateRule: 120, shotClock: 24, foulUnder: 24, foulEarlyUnder: 60, giveUp: 9, giveUpLate: 6,
  foulSeconds: 2, lastTick: 1, holdSeconds: 20, tripSeconds: 14, quickSeconds: 8, hurryUnder: 60, threeUnder: 30, lastShotUnder: 8, ftPower: 4,
};
/**
 * 2026-11-11 (the user: Barry's three "beats the buzzer" in a one-point loss read like a winner): in
 * the last two minutes and in overtime a basket says what it did — go-ahead, ties it, cuts it to N —
 * and a shot at the final horn says whether it won, tied or came too late.
 */
function lateText(text: string, own: number, opp: number, pts: number, final: boolean): string {
  const after = own + pts;
  const buzzer = / — beats the buzzer!?$/;
  if (final && buzzer.test(text)) {
    if (after > opp && own <= opp) return text.replace(buzzer, ' at the buzzer — game winner!');
    if (after === opp) return text.replace(buzzer, ' at the buzzer — ties it, overtime!');
    if (after < opp) return text.replace(buzzer, ' at the buzzer — too little, too late');
    return text;
  }
  if (after > opp && own <= opp) return `${text}, go-ahead`;
  if (after === opp) return `${text}, ties it`;
  if (after < opp) return `${text}, cuts it to ${opp - after}`;
  return text;
}
interface TripMode { quick?: boolean; hold?: boolean; lastShot?: boolean; needThree?: boolean; heave?: boolean; buzzer?: boolean }
/** 2026-10-08, the NBA's last-two-minutes rule: a team not yet in the penalty gives free throws from
 * its second foul in the final two minutes of a quarter. */
const LATE_PERIOD_SHARE = 2 / 12;
const FOUL_OUT = 6;

/**
 * 2026-10-08, the user (season simulation: games too random, SD 16.2 around the engine's margin
 * against ~13.8 in the NBA): garbage time. In the fourth quarter a big lead (`lead` by minutes left,
 * after Cleaning the Glass's cut-offs) sends both benches in — each team's deepest players, by slot —
 * and the leader coasts: `coast` off its make rate, onto the trailer's. The starters come back if
 * the lead falls `back` points under the cut-off. Blowouts stop running away. Over 1,920 games of AI
 * teams: the spread around the engine's margin 16.6 -> ~14 points, 30-point blowouts 8.5% -> ~5%,
 * and with `aim` the game still meets the engine's margin (slope ~1.0).
 */
const GARBAGE_TUNING = {
  /** Lead that starts garbage time: [minutes left at least, lead at least]. */
  lead: [[9, 25], [6, 20], [0, 15]] as [number, number][],
  back: 8,
  coast: 0.12,
  /** Garbage time gives back part of a favourite's lead, so the nudge aims this much higher to
   * still meet the engine's margin on average. */
  aim: 1.2,
};
const TROUBLE_SOFTEN = 0.6;
/** 2026-11-12 (Mini, the user: "brak wykluczeń za faule, ale za faul ponad limit technik"; five
 * players for 36 minutes put Howard at six fouls in 43% of games): a defender in foul trouble stays
 * out of the way — he is the fouler this much less often (the softer play above, on the whistle).
 * 300 Mini games (CP3-Kobe-LeBron-Duncan-Howard vs Nash-Allen-Pierce-KG-Shaq): games with a
 * technical 248 → 148, technicals 811 → 269, Howard at six 44% → 25%; the judges don't move
 * (real 0.8382, game 0.8029 at 1 and 0.5 alike: they read the per-100 mechanics). */
const TROUBLE_FOUL_SHARE = 0.3;
/** Fouls that put a defender in trouble, by quarter. */
const TROUBLE_FOULS = [2, 3, 4, 5];
/** Chance a Poisson count with mean `mean` reaches `n`. */
function poissonAtLeast(mean: number, n: number): number {
  if (mean <= 0) return 0;
  let term = Math.exp(-mean);
  let below = 0;
  for (let i = 0; i < n; i++) {
    below += term;
    term *= mean / (i + 1);
  }
  return Math.max(0, 1 - below);
}
/** Fast breaks: after a steal most trips run, after a defensive rebound many. NBA play types
 * 2015-16 to 2024-25: transition is 15.7% of trips at 1.11 points, ~1.15 times a half-court trip;
 * here 15.5% at 1.37 against 1.17 (the drafted leagues score more), from 9% at 1.52 before the
 * rebound share went up and the extra make chance at the rim came off (the half-strength defense on
 * the first shot is the head start). */
const BREAK_AFTER_STEAL = 0.62;
const BREAK_AFTER_REBOUND = 0.38;
const BREAK_THREE_RATE = 0.12;
const BREAK_FOUL = 1.3;
/** After an offensive rebound: a putback at the rim, or the ball back out on a 14-second clock —
 * scrambled defense, more and better threes, fewer turnovers and assists. */
const PUTBACK_SHARE = 0.37;
const PUTBACK_BONUS = 0.06;
const RESET_THREE_RATE = 1.3;
const RESET_THREE_PCT = 0.015;
const RESET_TURNOVER = 0.6;
const RESET_ASSISTED = 0.85;
/** Blocks: a sixth of missed twos overall, mostly at the rim and more with a rim protector. */
/** How a turnover without a steal is called (by the trip, so no dice are spent on the words). */
const TURNOVER_KINDS = ['bad pass', 'lost ball', 'travel', 'offensive foul', 'out of bounds', 'shot-clock violation'];
const BLOCKED_AT_RIM = 0.24;
const BLOCKED_MID = 0.06;
const BLOCK_PER_RIM = 0.25;

interface ShotMods {
  rim: number;
  mid: number;
  three: number;
  threeRate: number;
  foul: number;
}
interface Clash {
  def: FiveDefense;
  /** For each attacker, the index of his defender. */
  guard: number[];
  mods: ShotMods[];
  tovMul: number;
  stealShare: number;
  oreb: number;
  foulRate: number;
  huntP: number;
  noThrees: boolean;
  threeWorth: number;
  /** Chance an open trip breaks down to the end of the clock. */
  lateP: number;
  /** The attacking five's rim pressure as a z-score, and the defense's best rim protector. */
  rimZ: number;
  rimAnchor: number;
  /** What a break adds to a shot at the rim (the match with a plan). */
  finish?: number;
  /** The man they foul on purpose, by his place in the five. */
  hack?: number;
}

function buildClash(off: CourtPlayer[], defCourt: CourtPlayer[], plans?: { own: GamePlan | null; other: GamePlan | null }, told?: Told): Clash {
  const defSpans = defCourt.map((c) => c.player.span);
  const fdRaw = fiveDefense(defSpans);
  const fd = fdRaw;
  const free = assignMatchups(off.map((c) => c.player.span), off.map((c) => c.usage), defSpans);
  const guard = told ? guardNow(off.map((c) => c.player.span), defSpans, told.other) : plans ? planGuard(free, off, defCourt, plans.own, plans.other) : free;
  // A five told to crash the glass gets more of its own misses and leaves the others fewer of theirs.
  const glass = (plans?.own?.kind === 'glass' ? 1.1 + PLAN.glass * plans.own.points : 1) / (plans?.other?.kind === 'glass' ? 1.1 + PLAN.glass * plans.other.points : 1);
  const offOreb = off.reduce((s, c) => s + defenderProfile(c.player.span).oreb36, 0);
  const switchZ = Math.max(-2.5, Math.min(2.5, (fiveSwitchability(defSpans, STARTER_SLOTS) - REF_SWITCH.mean) / REF_SWITCH.sd));
  // The anchor on defense: the five's mean, as a share of a typical make (~0.5).
  // A defender out of his position gives up easier shots (`ROTATION_TUNING.defAway`).
  const defAway = defSpans.reduce((sum, s, j) => sum + Math.max(0, 1 - positionFitMultiplier(s, STARTER_SLOTS[j])), 0) / Math.max(1, defSpans.length);
  const offFit = fiveFit(off.map((c) => c.player.span)).off;
  const defFit = fiveFit(defSpans).def;
  const defAnchor = (1 - FIT_TUNING.def.shot * defFit) * Math.max(0.7, Math.min(1.3, 1 - 2 * roleWeightedDefAnchor(defSpans, fd))) * (1 + ROTATION_TUNING.defAway * defAway);
  const mods = off.map((c, i) => {
    const d = fd.profiles[guard[i]];
    const resist = defenseResist(c.player.span);
    const cut = (m: number) => (m < 1 ? 1 - (1 - m) * resist : m);
    return {
      // The anchor's share goes through the same star cut: a great scorer beats it too.
      rim: cut(clampMod(1 - DEFENSE_TUNING.rim * (fd.rim - DEFENSE_TUNING.refRim) - DEFENSE_TUNING.direct * d.dtal) * defAnchor),
      mid: cut(clampMod(1 - DEFENSE_TUNING.mid * d.dtal - DEFENSE_TUNING.help * fd.perimeter) * defAnchor),
      three: cut(clampMod(1 - DEFENSE_TUNING.three * d.perimeter) * defAnchor),
      threeRate: cut(clampMod(1 - DEFENSE_TUNING.threeRate * fd.perimeter)),
      foul: d.foulIndex ** DEFENSE_TUNING.foul,
    };
  });
  const clash: Clash = {
    def: fd,
    guard,
    noThrees: Boolean(plans?.own?.noThrees),
    threeWorth: plans?.own?.threeWorth ?? 3,
    mods,
    tovMul: clampMod(1 + DEFENSE_TUNING.tov * (0.5 * fd.perimeter + 0.5 * fd.stl)) * ballSecurity(off) * (1 - FIT_TUNING.off.tov * offFit) * (1 + FIT_TUNING.def.tov * defFit) * (plans?.other?.kind === 'press' ? PLAN.press : 1),
    stealShare: Math.max(0.35, Math.min(0.75, STEAL_SHARE * (1 + STEAL_K * fd.stl))),
    oreb: glass * OFF_REBOUND * Math.exp(DEFENSE_TUNING.reb * ((offOreb - REF_FIVE_OREB) / SD_FIVE_OREB - (fd.dreb36 - REF_FIVE_DREB) / SD_FIVE_DREB)),
    foulRate: fd.profiles.reduce((s, p) => s + p.foulIndex ** DEFENSE_TUNING.foul, 0) / fd.profiles.length,
    huntP: Math.min(MAX_HUNT, HUNT_PER_Z * fd.weakGap) * Math.max(0.2, 1 - SWITCH_TUNING.hunt * switchZ) * Math.exp(-FIT_TUNING.def.hunt * defFit),
    rimZ: Math.max(-2.5, Math.min(2.5, (rimPressureTeam(off.map((c) => c.player.span)) - REF_RIM_PRESSURE.mean) / REF_RIM_PRESSURE.sd)),
    rimAnchor: fd.profiles.reduce((best, p, i) => (p.rim > fd.profiles[best].rim ? i : best), 0),
    lateP: Math.min(0.3, LATE_TUNING.share * Math.exp(LATE_TUNING.defense * fd.perimeter - LATE_TUNING.handler * handlerZ(off) + SWITCH_TUNING.iso * switchZ - FIT_TUNING.off.late * offFit)),
  };
  return told ? (told.own.focus ? focusClash : orderClash)(clash, off, defCourt, told) : clash;
}

/**
 * 2026-11-18, defense by on-court role (the user, 2026-11-14: the main rim protector covers the
 * others' mistakes; a point guard's D-TAL point is worth less). Real five-man units put a center's
 * D-TAL point at ~1.6 of the average and a point guard's at ~0.58. The five's anchor is a weighted
 * mean: the five's best rim protector (whatever slot he plays) weighs `rim`, everyone else by the
 * slot he plays on the floor. Weights are renormalised to a mean of 1, so the league stays put.
 */
const ROLE_WEIGHT = {
  rim: 1.6,
  slot: { PG: 0.6, SG: 1, SF: 1, PF: 1, C: 1 } as Record<Position, number>,
};
/** 2026-11-18, overlap (real fives: an elite on-ball guard next to a decent-or-better center defended
 * ~0.7-1 point worse than the sim said): drives a good on-ball defender stops, a rim protector behind
 * him would mostly have stopped too. The five's perimeter pressure above the median shrinks with its rim
 * protection above the median. `SIM_DEF_OVERLAP` 0 = off. */
/** Medians of a random five's `fiveDefense` rim and perimeter (2000 fives from the pool). */
const DEF_SECOND = 1;
function roleWeightedDefAnchor(defSpans: PlayerSpan[], fd: FiveDefense): number {
  if (defSpans.length === 0) return 0;
  const anchorIdx = fd.profiles.reduce((best, p, i) => (p.rim > fd.profiles[best].rim ? i : best), 0);
  // 2026-11-18, diminishing returns (the user: "fajne"): real fives with an elite guard AND an elite
  // center defended ~1 point worse than the sim said — two great defenders don't fully add up. Above
  // the best one, every further defender's edge counts `SIM_DEF_SECOND` (1 = off).
  const parts = defSpans.map((s, j) => ({ w: j === anchorIdx ? ROLE_WEIGHT.rim : ROLE_WEIGHT.slot[STARTER_SLOTS[j]] ?? 1, d: anchorOf(s).def }));
  const order = parts.map((_, i) => i).filter((i) => parts[i].d > 0).sort((a, b) => parts[b].w * parts[b].d - parts[a].w * parts[a].d);
  order.slice(1).forEach((i) => { parts[i].d *= DEF_SECOND; });
  const wSum = parts.reduce((t, p) => t + p.w, 0);
  return parts.reduce((t, p) => t + p.w * p.d, 0) / wSum;
}

/** What the weakest defender gives up when he is hunted, on top of his own matchup. */
function huntMod(d: DefenderProfile): number {
  return clampMod(1 - HUNT_PER_DTAL * d.dtal);
}

/** Expected points of one trip for `off` against this defense at shooting `scale` — the measure the
 * nudge evens out (turnovers, second chances, free throws and fast breaks included): a half-court
 * trip, a fast break, and how the trip ends (what the other side's next trip starts from). */
interface TripOdds {
  value: number;
  breakValue: number;
  steal: number;
  defRebound: number;
  /** Shooting fouls (and-ones too) each attacker draws a trip, and the share of them at the rim. */
  fouls: number[];
  rimFouls: number[];
}
/** What a defender in foul trouble gives back, and the chance a trip ends in two free throws in the
 * bonus (`gameSetup` works both out from the fouls expected so far). */
interface TripFouls {
  soft: number[];
  bonus: number;
}
/** What each of the five gets out of a mean trip: points, shots, threes and shots at the rim, what goes in from the rim, mid-range and three, and his makes off a pass. */
export type Each = Record<(typeof EACH)[number], number>;
const EACH = ['pts', 'fga', 'tpa', 'rim', 'inRim', 'inMid', 'inThree', 'fed'] as const;
/** The share of fouls on purpose that send him to the line: the first few of a quarter only stop the clock. */
const HACK_BONUS = 0.75;
const nothing = () => Object.fromEntries(EACH.map((k) => [k, 0])) as Each;
function expectedPossession(off: CourtPlayer[], cl: Clash, tired: Map<string, number>, scale: number, trouble?: TripFouls, each?: { half: Each[]; break: Each[] }): TripOdds {
  const shots = off.reduce((s, c) => s + c.shotShare, 0) || 1;
  const lateWeights = off.map((c) => c.shotShare * c.ownShare ** LATE_TUNING.creatorPower);
  const lateTotal = lateWeights.reduce((s, v) => s + v, 0) || 1;
  // Trips that go at the weakest defender: his own matchup gap, at the hunting rate.
  const hunted = 1 + cl.huntP * (huntMod(cl.def.profiles[cl.def.weakest]) - 1);
  let value = 0;
  let miss = 0;
  const fouls: number[] = [];
  const rimFouls: number[] = [];
  // 2026-10-15 (the Daily's even games still went to the legends by ~1.5): a defender in foul
  // trouble plays softer (`TROUBLE_SOFTEN`), as the game does.
  const softer = (i: number, mod: number) => 1 - (1 - mod) * (trouble?.soft[i] ?? 1);
  off.forEach((c, i) => {
    const m = { ...cl.mods[i], rim: softer(i, cl.mods[i].rim), mid: softer(i, cl.mods[i].mid), three: softer(i, cl.mods[i].three) };
    const t = (tired.get(c.player.label) ?? 1) * scale;
    const r3 = Math.min(0.9, c.threeRate * m.threeRate);
    const foulP = c.foul * m.foul * DEFENSE_TUNING.shootingFoul * Math.max(0.5, 1 + RIM_TUNING.foul * cl.rimZ * (1 - r3) * c.rimShare);
    const ft = c.player.span.box.ftPct;
    const line = (r3 * 3 + (1 - r3) * 2) * ft;
    const two = c.rimShare * c.rimPct * m.rim + (1 - c.rimShare) * c.midPct * m.mid;
    const drawn = Math.max(0.5, 1 + RIM_TUNING.foul * cl.rimZ);
    const rimPart = ((1 - r3) * c.rimShare * drawn) / (r3 + (1 - r3) * (c.rimShare * drawn + 1 - c.rimShare));
    const andOnes = (1 - foulP) * (1 - r3) * two * AND_ONE;
    fouls.push(((1 - cl.lateP) * c.shotShare / shots + (cl.lateP * lateWeights[i]) / lateTotal) * (foulP + andOnes));
    rimFouls.push(foulP / (foulP + andOnes) * rimPart);
    // Normal trips at his average; late ones his own shot, minus the clock.
    for (const [w, p3, p2, fed] of [
      [((1 - cl.lateP) * c.shotShare) / shots, (c.threePct * m.three + RIM_TUNING.collapse * cl.rimZ * Math.min(0.97, c.setup3 / (1 - LATE_TUNING.share))) * t * hunted, two * t * hunted, 1 / (1 - LATE_TUNING.share)],
      [(cl.lateP * lateWeights[i]) / lateTotal, Math.max(0.05, c.threePct * m.three - c.edge3 * Math.min(0.97, c.setup3 / (1 - LATE_TUNING.share)) - LATE_TUNING.penalty) * t, Math.max(0.05, two - c.edge2 * Math.min(0.97, c.setup2 / (1 - LATE_TUNING.share)) - LATE_TUNING.penalty) * t, 0],
    ]) {
      const field = r3 * cl.threeWorth * p3 + (1 - r3) * 2 * p2 * (1 + (AND_ONE * ft) / 2);
      value += w * ((1 - foulP) * field + foulP * line);
      miss += w * (1 - foulP) * (r3 * (1 - p3) + (1 - r3) * (1 - p2));
      if (each) {
        // a late shot is never set up
        const e = (each.half[i] ??= nothing()), up = (x: number) => Math.min(0.97, x * fed);
        e.pts += w * ((1 - foulP) * field + foulP * line);
        e.fga += w * (1 - foulP);
        e.tpa += w * (1 - foulP) * r3;
        e.rim += w * (1 - foulP) * (1 - r3) * c.rimShare;
        const close = (c.rimShare * c.rimPct * m.rim) / Math.max(0.001, two), ins = w * (1 - foulP) * (1 - r3) * p2;
        e.inThree += w * (1 - foulP) * r3 * p3;
        e.inRim += ins * close;
        e.inMid += ins * (1 - close);
        e.fed += w * (1 - foulP) * (r3 * p3 * up(c.setup3) + (1 - r3) * p2 * up(c.setup2));
      }
    }
  });
  const tov = DEFENSE_TUNING.turnover * cl.tovMul;
  const shotsPerTrip = (1 - tov) / (1 - (1 - tov) * miss * cl.oreb);
  // A foul away from the ball in the bonus: two free throws and the trip is over.
  const bonus = trouble?.bonus ?? 0;
  const lineFt = off.reduce((s, c) => s + c.shotShare * c.player.span.box.ftPct, 0) / shots;
  const hacked = cl.hack === undefined ? 0 : FOCUS.hack.often * HACK_BONUS, atLine = cl.hack === undefined ? 0 : 2 * off[cl.hack].player.span.box.ftPct;
  const halfCourt = hacked * atLine + (1 - hacked) * (bonus * 2 * lineFt + ((1 - bonus) * (1 - tov) * value) / (1 - (1 - tov) * miss * cl.oreb));
  // 2026-10-15 (the Daily's even games went to the legends by ~4): the fast break was the game's
  // and not this measure's, so a five that steals and rebounds more (a real team) beat the nudge.
  // A break's first shot: at the rim unless a rare three, the defense at half strength, more fouls,
  // half the turnovers; a miss it gets back plays on as a half-court trip.
  let breakValue = 0;
  let breakMiss = 0;
  off.forEach((c, i) => {
    const m = cl.mods[i];
    const t = (tired.get(c.player.label) ?? 1) * scale;
    const w = c.shotShare / shots;
    const half = (mod: number) => 1 - (1 - mod) * 0.5 * (trouble?.soft[i] ?? 1);
    const ft = c.player.span.box.ftPct;
    const r3 = BREAK_THREE_RATE;
    const foul = c.foul * m.foul * DEFENSE_TUNING.shootingFoul * BREAK_FOUL;
    const foulP = r3 * foul + (1 - r3) * foul * Math.max(0.5, 1 + RIM_TUNING.foul * cl.rimZ);
    const p3 = c.threePct * half(m.three) * t;
    const p2 = Math.min(0.85, c.rimPct + (cl.finish ?? 0)) * half(m.rim) * t;
    const field = r3 * cl.threeWorth * p3 + (1 - r3) * 2 * p2 * (1 + (AND_ONE * BREAK_FOUL * ft) / 2);
    breakValue += w * ((1 - foulP) * field + foulP * (r3 * 3 + (1 - r3) * 2) * ft);
    breakMiss += w * (1 - foulP) * (r3 * (1 - p3) + (1 - r3) * (1 - p2));
    if (each) {
      const n = w * (1 - foulP), up = (x: number) => Math.min(0.97, x / (1 - LATE_TUNING.share));
      each.break[i] = { pts: w * ((1 - foulP) * field + foulP * (r3 * 3 + (1 - r3) * 2) * ft), fga: n, tpa: n * r3, rim: n * (1 - r3), inRim: n * (1 - r3) * p2, inMid: 0, inThree: n * r3 * p3, fed: n * (r3 * p3 * up(c.setup3) + (1 - r3) * p2 * up(c.setup2)) };
    }
  });
  const breakTov = tov * 0.5;
  // How the trip ends, for the other side's next one: a steal, or a missed shot it rebounds.
  const again = 1 - (1 - tov) * miss * cl.oreb;
  if (each) {
    // the misses they get back are shots of the half court
    const more = ((1 - bonus) * (1 - tov)) / again, late = (1 - breakTov) * breakMiss * cl.oreb * more;
    each.half.forEach((h, i) => {
      const b = each.break[i], foul = (bonus * 2 * off[i].shotShare * off[i].player.span.box.ftPct) / shots;
      const both = (f: (k: keyof Each) => number) => Object.fromEntries(EACH.map((k) => [k, f(k)])) as Each;
      each.break[i] = both((k) => (1 - breakTov) * b[k] + late * h[k]);
      each.half[i] = both((k) => (1 - hacked) * (more * h[k] + (k === 'pts' ? foul : 0)) + (k === 'pts' && i === cl.hack ? hacked * atLine : 0));
    });
  }
  return {
    value: halfCourt,
    breakValue: (1 - breakTov) * (breakValue + breakMiss * cl.oreb * halfCourt),
    steal: ((1 - hacked) * (1 - bonus) * tov * cl.stealShare) / again,
    defRebound: ((1 - hacked) * (1 - bonus) * (1 - tov) * miss * (1 - cl.oreb)) / again,
    fouls: fouls.map((f) => f * shotsPerTrip),
    rimFouls,
  };
}

/**
 * Stage 3 (game closer to the engine), the anchor. The game reads a player from his box score; the
 * engine from its talent ratings. Where the two weigh a player differently, the five he plays in is
 * moved toward the engine's reading: on offense its shooting (`offense`), on defense the shooting
 * it allows (`defense`). Each player adds his share while he is on the floor (the five's mean),
 * centred on the drafted rotations' averages so the league's shooting stays where it was.
 *
 * 2026-10-08, the user ("kotwica": ok). The weights are what the engine gives each of these per
 * spread of a team, minus what the game already gave them (a regression over 320 AI-drafted teams),
 * at 2.25x: over 960 teams the game alone now delivers 82% of the engine's margin per Overall point
 * (66% before), follows it at R² 0.63 (0.50), and leaves 2.3 points a game to the nudge (2.9).
 * Stage 4a eased O-TAL, rebounds, three-point rate and the two-point term, which had overshot the
 * engine once the rotation (stage 3) and fit (`FIT_TUNING`) carried their own share.
 */
const ANCHOR_TUNING = {
  /** FG points per point of O-TAL above the drafted average. */
  // 2026-11-18 (the third judge, per player: the game underrated high-usage scorers' offense — Kobe,
  // Westbrook, Dirk, Lillard — and its miss followed O-TAL r 0.26, USG 0.24, OBPM 0.29, while the
  // engine's Offense showed none of it): x2.5. Real SRS 0.827 → 0.844, real ORtg 0.717 → 0.773, game vs
  // engine R² 0.68 kept; x3.5 SRS 0.847 but R² 0.66, x5 R² 0.60. Overload / usage cost / second handler /
  // the scorer terms moved the miss by 0.01-0.09 at most.
  otal: 0.0016 * 3.5,
  /** FG points per point of two-point % above his position's drafted average (negative: the box
   * score's efficiency counts for less). */
  two: -0.0025 * 1,
  /** FG points per point scored per 36 above the drafted average. */
  pts36: -0.0031 * 1,
  /** FG points per rebound per 36 above the drafted average. */
  reb36: 0.0034,
  /** FG points per unit of three-point attempt rate above the drafted average. */
  tpaRate: 0.02,
  /** Opponent FG points taken away per point of D-TAL above the drafted average. */
  // 2026-11-14: ×1.5 — on real rosters (`scripts/auditSimReal.ts`) the mechanics' defense read too
  // little of D-TAL: sim vs real SRS 0.8204 → 0.8283, sim defense vs real DRtg 0.803 → 0.809, and the
  // game judge (Overall vs the mechanics) 0.8079 → 0.8161. Dropping the scorer terms (`pts36`, `two`)
  // read real offense better (0.717 → 0.749) but took the game judge to 0.770 — not shipped.
  dtal: 0.0018 * 1.5,
};
/** The drafted rotations' minute-weighted averages (60 AI drafts), so the anchor moves a five
 * against the others and leaves the league's shooting where it was. */
const ANCHOR_REF = { otal: 73.93, dtal: 73.31, pts36: 20.31, reb36: 7.645, tpaRate: 0.251 };
const TWO_PCT_BY_POSITION: Record<Position, number> = { PG: 0.529, SG: 0.532, SF: 0.545, PF: 0.562, C: 0.588 };
const anchorCache = new WeakMap<PlayerSpan, { off: number; def: number }>();
function anchorOf(span: PlayerSpan): { off: number; def: number } {
  let a = anchorCache.get(span);
  if (!a) {
    const m = modernBox(span);
    const k = 36 / (estimatedMinutesPerGame(span) ?? 36);
    const t = ANCHOR_TUNING;
    a = {
      off:
        t.otal * (computeOffensiveTalent(span) - ANCHOR_REF.otal) +
        t.two * 100 * (twoPointPct(span) - TWO_PCT_BY_POSITION[span.primaryPosition]) +
        t.pts36 * (m.ppg * k - ANCHOR_REF.pts36) +
        t.reb36 * (m.rpg * k - ANCHOR_REF.reb36) +
        t.tpaRate * (gameThree(span).rate - ANCHOR_REF.tpaRate),
      def: t.dtal * (computeDefensiveTalent(span) - ANCHOR_REF.dtal),
    };
    anchorCache.set(span, a);
  }
  return a;
}

/** Stage 4a, the fit channel (the user: a bad fit on offense means players out of sync, fighting
 * over the shot, no talking; on defense, no talking and lost rotations). The engine's `fitScore` on
 * the five on the floor, split into its offensive part (pairing, spacing, title structure, rim
 * pressure) and its defensive part (role coverage, switching), each as a z-score against the
 * drafted starters. Per z of offensive fit: `setup` more of its shots set up by a pass (assists and
 * better looks), `late` fewer trips that break down to a late-clock shot, `tov` fewer turnovers.
 * Per z of defensive fit: `shot` lower opponent make rates, `tov` more turnovers forced, `hunt` its
 * weakest defender hunted less often. Over 960 AI-drafted teams the game now delivers 91% of the
 * engine's margin per Overall point (83% before) at R² 0.69 (0.65), its gap to the engine no longer
 * follows fit (corr 0.22 -> 0.01), and per 1 SD of a team's offensive fit it plays 1.9 more assists
 * and 0.75 fewer turnovers a game (1.1 and 0.5 before). */
const FIT_TUNING = {
  off: { setup: 0.05, late: 0.08, tov: 0.035 },
  def: { shot: 0.0015, tov: 0.01, hunt: 0.1 },
  ref: { off: 62.8, offSd: 15.7, def: 77.2, defSd: 6.3 },
};
const FIT_DEF_WEIGHT = FIT_WEIGHTS.defensiveRoleCoverage + FIT_WEIGHTS.switchability;
const fiveFitCache = new Map<string, { off: number; def: number }>();
function fiveFit(spans: PlayerSpan[]): { off: number; def: number } {
  const key = spans.map((s) => s.id).join('|');
  let f = fiveFitCache.get(key);
  if (!f) {
    f = { off: 0, def: 0 };
    if (spans.length === 5) {
      const lineup: Lineup = {};
      spans.forEach((s, i) => { lineup[STARTER_SLOTS[i]] = s; });
      const r = fitScore(lineupTeam(lineup));
      const def = (FIT_WEIGHTS.defensiveRoleCoverage * r.components.defensiveRoleCoverage + FIT_WEIGHTS.switchability * r.components.switchability) / FIT_DEF_WEIGHT;
      const off = (r.score - FIT_DEF_WEIGHT * def) / (1 - FIT_DEF_WEIGHT);
      const z = (v: number) => Math.max(-2.5, Math.min(2.5, v));
      f = { off: z((off - FIT_TUNING.ref.off) / FIT_TUNING.ref.offSd), def: z((def - FIT_TUNING.ref.def) / FIT_TUNING.ref.defSd) };
    }
    if (fiveFitCache.size > 20000) fiveFitCache.clear();
    fiveFitCache.set(key, f);
  }
  return f;
}

/** The starting five's ids per side's court cache, so a court knows who came off the bench. */
const startersOfCourt = new WeakMap<Map<string, CourtPlayer[]>, Set<string>>();
function courtFor(cache: Map<string, CourtPlayer[]>, five: Player[]): CourtPlayer[] {
  const key = five.map((p) => p.span.id).join('|');
  let court = cache.get(key);
  if (!court) {
    const lines = contextLines(five.map((p) => p.span));
    const habits = five.map((p, i) => setupHabit(p.span, lines[i].originalUsage));
    const sync = Math.max(0.6, 1 + FIT_TUNING.off.setup * fiveFit(five.map((p) => p.span)).off);
    const setups = habits.map((h, i) => ({ two: setupHere(h.two * sync, lines[i]), three: setupHere(h.three * sync, lines[i]) }));
    const edges = habits.map(setupEdge);
    const owns = five.map((p, i) => {
      const r3 = Math.min(0.9, gameThree(p.span).rate);
      return Math.max(0.02, 1 - ((1 - r3) * habits[i].two + r3 * habits[i].three));
    });
    const usageCost = owns.map(usageCostScale);
    const giveUp = five.map((p, i) => usageGiveUpScale(p.span, owns[i]));
    const usageGain = lines.map((l, i) => contextGain(l.usageDelta * (l.usageDelta < 0 ? usageCost[i] : giveUp[i])));
    const away = five.map((p, i) => outOfPosition(p.span, STARTER_SLOTS[i]));
    const overload = -OVERLOAD_TUNING.perOverload * (lines.reduce((sum, l) => sum + l.originalUsage, 0) - OVERLOAD_TUNING.ref);
    // 2026-10-28, step 6.2: a second player holding the ball (`ballHandling.ts`), on every shot.
    const handlers = -ballHandlerCost(five.map((p) => p.span)) / ORTG_PER_TS;
    const anchor = five.reduce((sum, p) => sum + anchorOf(p.span).off, 0) / Math.max(1, five.length) + overload + handlers;
    // What the four beside him give him, less what his real teammates gave him (`teammateLift.ts`).
    const lifted = fiveLiftShifts(five.map((p) => p.span));
    // 2026-11-11, traits (`traits.ts`): a Microwave off the bench shoots better; each Glue guy on the
    // floor lifts the whole five.
    const startersHere = startersOfCourt.get(cache);
    const glueLift = GLUE.make * five.filter((p) => hasTrait(p.span, 'Glue')).length;
    const traitMake = five.map((p) => glueLift + (startersHere && !startersHere.has(p.span.id) && hasTrait(p.span, 'Microwave') ? MICROWAVE.make : 0));
    // 2026-12-22 (`SPC_SIM`, the user: AI fives without spacing win too much): a five whose mean non-shooter share passes
    // `CROWD_REF` crowds the paint — every two-pointer loses `SPC_SIM` make chance per unit past it. Set by hand: no real
    // team covers the all-time builds at that end.
    const crowd = five.reduce((sum, p) => sum + nonShooter(p.span), 0) / Math.max(1, five.length);
    const crowdCost = SPC_SIM * Math.max(0, crowd - CROWD_REF);
    court = five.map((player, i) => ({
      player,
      shotShare: lines[i].shotWeight,
      turnoverShare: Math.max(0.005, lines[i].usage - lines[i].shotWeight) * away[i].tov,
      foul: foulChance(lines[i].freeThrowRate),
      twoPct: Math.max(0.3, Math.min(0.72, twoPointPct(player.span) - away[i].two + spacingGain(lines[i].twoPointDelta) - crowdCost + usageGain[i] + edges[i].two * (setups[i].two - habits[i].two) + anchor + lifted[i] + traitMake[i])),
      threePct: Math.max(0.15, Math.min(0.5, gameThree(player.span).pct + SAGGED_OPEN_THREE * nonShooter(player.span) + usageGain[i] * THREE_PCT_PER_TS + edges[i].three * (setups[i].three - habits[i].three) + anchor * THREE_PCT_PER_TS + lifted[i] * LIFT_TUNING.threes + traitMake[i] * THREE_PCT_PER_TS)),
      rimShare: lines[i].rimShare,
      rimPct: 0,
      midPct: 0,
      threeRate: keptThrees(Math.min(0.9, gameThree(player.span).rate), lines[i]),
      usage: lines[i].usage,
      setup2: setups[i].two,
      setup3: setups[i].three,
      edge2: edges[i].two,
      edge3: edges[i].three,
      ownShare: owns[i],
    }));
    // 2026-10-15 (the user: good shooters at a poor shooter's 3P%): a player's real percentages
    // already hold his late-clock shots, and the game took them off again on top. At a typical
    // five's share of late trips (`LATE_TUNING.share`), what his late shots lose comes back on all
    // of his shots, so his average is his own; a five that breaks down more often still pays.
    const shotTotal = court.reduce((s, c) => s + c.shotShare, 0) || 1;
    const lateWeights = court.map((c) => c.shotShare * c.ownShare ** LATE_TUNING.creatorPower);
    const lateTotal = lateWeights.reduce((s, v) => s + v, 0) || 1;
    court.forEach((c, i) => {
      const normal = ((1 - LATE_TUNING.share) * c.shotShare) / shotTotal;
      const late = (LATE_TUNING.share * lateWeights[i]) / lateTotal;
      const lateShare = late / Math.max(1e-9, normal + late);
      const own = (edge: number, setup: number) => edge * Math.min(0.97, setup / (1 - LATE_TUNING.share)) + LATE_TUNING.penalty;
      c.twoPct += LATE_TUNING.giveBack * lateShare * own(c.edge2, c.setup2);
      c.threePct += LATE_TUNING.giveBack * lateShare * own(c.edge3, c.setup3);
    });
    const told = plansOfCourt.get(cache);
    if (told) applyPlans(court, told.own, told.other);
    const orders = ordersOfCourt.get(cache);
    if (orders?.own.focus) applyFocus(court, orders);
    else if (orders) applyOrders(court, orders);
    for (const c of court) {
      c.twoPct *= DEFENSE_TUNING.halfCourt;
      c.threePct *= DEFENSE_TUNING.halfCourt;
      c.rimPct = Math.min(0.85, c.twoPct + (1 - c.rimShare) * RIM_MID_GAP);
      c.midPct = Math.max(0.2, c.twoPct - c.rimShare * RIM_MID_GAP);
    }
    cache.set(key, court);
  }
  return court;
}

function playGame(
  yours: Lineup,
  legends: Lineup,
  margin: number,
  seed: string,
  jokerId?: string,
  plans?: GamePlans,
): LiveGameResult {
  return playRosters([rosterFromFive(yours, (s) => s.id === jokerId), rosterFromFive(legends, () => false)], (margin * FIVE_GAME_MINUTES) / 48, seed, true, undefined, false, FIVE_GAME_MINUTES, plans);
}

/**
 * 2026-10-02, stage 2 (season on the live engine): two full teams play their rotations. No
 * clear-favourite retakes — upsets happen. `record: false` skips the play-by-play (a season plays
 * hundreds of these).
 */
export function playTeamGame(
  a: Team,
  b: Team,
  margin: number,
  seed: string,
  /** `weakLinks`: each team's weakest defender (`teamWeakLink`), precomputed — a season reuses it. */
  options: { record?: boolean; weakLinks?: [string | null, string | null] } = {},
): LiveGameResult {
  return playRosters([rosterFromTeam(a), rosterFromTeam(b)], margin, seed, options.record ?? true, options.weakLinks, true);
}

/** A pairing set up once for several games (a season's 5-6 meetings, a playoff series): the same
 * fives, fatigue and nudge every game, only the dice differ. */
export interface TeamPairing {
  prepared: PreparedGame;
  weakLinks: [string | null, string | null];
}

/** Measurement only: the mechanics' margin, the nudge and the margin the nudged game expects. */
export function pairingDebug(a: Team, b: Team, margin: number): { mech: number; nudge: number; realized: number } {
  const p = prepareRosters([rosterFromTeam(a), rosterFromTeam(b)], margin, true);
  return { mech: p.setup.gapAt(0), nudge: p.nudge, realized: p.setup.gapAt(p.nudge) };
}

export function prepareTeamPairing(a: Team, b: Team, margin: number, weakLinks?: [string | null, string | null]): TeamPairing {
  return { prepared: prepareRosters([rosterFromTeam(a), rosterFromTeam(b)], margin, true), weakLinks: weakLinks ?? [teamWeakLink(a), teamWeakLink(b)] };
}

/**
 * The same pairing with a way to play (2026-12-28, the season's "How we play"; the user: "im lepiej dopasowany tym lepiej gramy").
 * `margin` is what the engine expects when nobody has one. What the orders do on the floor is in the shots, the breaks and the turnovers;
 * `weigh` says how much of it counts for the margin, in points a game for team `a`.
 */
export function prepareStyledPairing(a: Team, b: Team, margin: number, focus: [Focus, Focus], weigh: (raw: number) => number, weakLinks?: [string | null, string | null]): TeamPairing & { raw: number; worth: number } {
  const rosters: [GameRoster, GameRoster] = [rosterFromTeam(a), rosterFromTeam(b)], both = (s: GameSetup, n: number, level: number) => s.meanPossession(0, 1 + level + n, 1 + level - n) + s.meanPossession(1, 1 + level - n, 1 + level + n);
  const plainly = prepareRosters(rosters, margin, true), usual = prepareRosters(rosters, margin, true, 48, undefined, undefined, USUAL_FOCUS);
  // with orders the engine counts a man's percentages more strictly: as many points as in every other game of the season
  let level = 0;
  for (let i = 0; i < 4; i++) {
    const now = both(usual.setup, usual.nudge, level), up = both(usual.setup, usual.nudge, level + 0.01);
    level += ((both(plainly.setup, plainly.nudge, 0) - now) / Math.max(1e-4, up - now)) * 0.01;
  }
  // a slow team has fewer trips in a game, and so has the other one; over a season half as much as on the night you call for it
  const trips = focus.some((f) => f.tempo) ? 2 * Math.round(plainly.setup.possessions / (2 + focus.reduce((v, f) => v + (f.tempo ? (FOCUS[f.tempo].trip - 1) / 2 : 0), 0))) : undefined;
  const setup = gameSetup(rosters, true, 48, undefined, trips, [{ ...NO_FOCUS, focus: focus[0] }, { ...NO_FOCUS, focus: focus[1] }]);
  const gap = (s: GameSetup, n: number) => (s.possessions / 2) * (s.meanPossession(0, 1 + level + n, 1 + level - n) - s.meanPossession(1, 1 + level - n, 1 + level + n));
  const had = gap(usual.setup, usual.nudge), raw = gap(setup, usual.nudge) - had, worth = weigh(raw);
  return { prepared: { rosters, setup, nudge: nudgeTo((n) => gap(setup, n), had + worth), margin: margin + worth, level }, weakLinks: weakLinks ?? [teamWeakLink(a), teamWeakLink(b)], raw, worth };
}

/** One game of a prepared pairing — the same game `playTeamGame` plays for this seed. */
export function playPairingGame(pairing: TeamPairing, seed: string, record = true): LiveGameResult {
  return playPrepared(pairing.prepared, seed, record, pairing.weakLinks);
}

/** The starting five's weakest defender, the man the other side hunts. */
export function teamWeakLink(team: Team): string | null {
  return scoreLineup(rosterFromTeam(team).starters).weakLink;
}

const emptyLine = (): BoxLineStats => ({ pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, tov: 0, pf: 0, min: 0 });

/** Everything decided before tip-off: the whole game's fives (substitutions are deterministic), who
 * tires, and the expected margin of the mechanics at a given shooting tilt (`gapAt`). */
function gameSetup(rosters: [GameRoster, GameRoster], tiring: boolean, gameMinutes = 48, plans?: GamePlans, trips?: number, orders?: [Orders, Orders]) {
  const gameSeconds = gameMinutes * 60;
  const POSSESSIONS = trips ?? possessionsFor(rosters, gameSeconds);
  const courts = [new Map<string, CourtPlayer[]>(), new Map<string, CourtPlayer[]>()];
  if (plans) for (const side of [0, 1] as GameSide[]) plansOfCourt.set(courts[side], { own: plans[side], other: plans[1 - side] });
  const starterFive = (r: GameRoster) => STARTER_SLOTS.map((slot) => r.slotMinutes[slot][0]?.player).filter((p): p is Player => Boolean(p));
  const toldTo = (side: GameSide): Told => ({ own: orders![side], other: orders![1 - side], foes: starterFive(rosters[1 - side]).map((p) => p.span) });
  if (orders) for (const side of [0, 1] as GameSide[]) ordersOfCourt.set(courts[side], toldTo(side));
  /** A five told to run is off on a break more often. */
  const runs = [0, 1].map((side) => orders?.[side].focus ? focusRuns(orders[side], orders[1 - side], ...([side, 1 - side].map((x) => starterFive(rosters[x as GameSide]).map((p) => p.span)) as [PlayerSpan[], PlayerSpan[]])) : (orders?.[side].tactics.style === 'run' ? COACH.run.breaks : 1) * (orders?.[1 - side].tactics.scheme === 'back' ? COACH.back.breaks : 1)) as [number, number];
  for (const side of [0, 1] as GameSide[]) startersOfCourt.set(courts[side], new Set(starterFive(rosters[side]).map((p) => p.span.id)));
  const starting = [courtFor(courts[0], starterFive(rosters[0])), courtFor(courts[1], starterFive(rosters[1]))];
  const possessionMinutes = gameSeconds / POSSESSIONS / 60;
  // The substitutions are deterministic, so the whole game's fives are known before tip-off.
  const benches = [new Bench(rosters[0]), new Bench(rosters[1])];
  const schedule: [CourtPlayer[][], CourtPlayer[][]] = [[], []];
  for (let k = 0; k < POSSESSIONS; k++) for (const side of [0, 1] as GameSide[]) schedule[side].push(courtFor(courts[side], benches[side].next(possessionMinutes)));
  const tired = ([0, 1] as GameSide[]).map((side) => {
    const minutes = new Map<string, number>();
    for (const court of schedule[side]) for (const c of court) minutes.set(c.player.label, (minutes.get(c.player.label) ?? 0) + possessionMinutes);
    const spanOf = new Map(rosters[side].players.map((p) => [p.label, p.span]));
    return new Map([...minutes].map(([label, m]) => [label, tiring ? Math.max(0.5, fatigue(m) - overTierShare(spanOf.get(label)!, m)) : 1]));
  });
  // 2026-10-07, stage 2b step 3 (the user: defense as a mechanic, budget 60/28/8/4): who guards
  // whom and what the defense on the floor does to every shot, turnover, rebound and foul
  // (`liveDefense.ts`). The engine's margin still decides the average game, but it is now met on the
  // whole possession — shots, turnovers and second chances — so the nudge only covers what the
  // mechanics leave.
  const clashCache = new Map<string, Clash>();
  const keyOf = (court: CourtPlayer[]) => court.map((c) => c.player.span.id).join('|');
  const clashFor = (off: CourtPlayer[], def: CourtPlayer[]): Clash => {
    const key = `${keyOf(off)}>${keyOf(def)}`;
    let c = clashCache.get(key);
    if (!c) {
      const side = (plans || orders) && [...courts[0].values()].includes(off) ? 0 : 1;
      c = buildClash(off, def, plans && { own: plans[side], other: plans[1 - side] }, orders && toldTo(side as GameSide));
      clashCache.set(key, c);
    }
    return c;
  };
  // Fouls, trip by trip, in expectation: each defender's own (a shooting foul on the man he guards,
  // his share of the fouls away from the ball), and from them the chance he is in foul trouble and
  // the chance his team is in the bonus — what the game plays with the dice.
  const fouling: TripFouls[] = [];
  {
    const personal = [new Map<string, number>(), new Map<string, number>()];    const team = [0, 0];
    const late = [0, 0];
    for (let k = 0; k < POSSESSIONS; k++) {
      const o = (k % 2) as GameSide;
      const d = (1 - o) as GameSide;
      const quarter = Math.min(3, Math.floor((k * 4) / POSSESSIONS));
      if (k > 0 && Math.min(3, Math.floor(((k - 1) * 4) / POSSESSIONS)) !== quarter) team[0] = team[1] = late[0] = late[1] = 0;
      const lateNow = ((k * 4) / POSSESSIONS) % 1 >= 1 - LATE_PERIOD_SHARE;
      const off = schedule[o][k];
      const defCourt = schedule[d][k];
      const cl = clashFor(off, defCourt);
      const inTrouble = (label: string) => poissonAtLeast(personal[d].get(label) ?? 0, TROUBLE_FOULS[quarter]);
      const soft = off.map((_, i) => 1 - inTrouble(defCourt[cl.guard[i]].player.label) * (1 - TROUBLE_SOFTEN));
      const inBonus = 1 - (1 - poissonAtLeast(team[d], BONUS_FOULS)) * (1 - (lateNow ? poissonAtLeast(late[d], 1) : 0));
      const away = NON_SHOOTING_FOUL * cl.foulRate;
      fouling.push({ soft, bonus: away * inBonus });
      const odds = expectedPossession(off, cl, tired[o], 1, fouling[k]);
      const weights = defCourt.map((c) => defenderProfile(c.player.span).foulIndex ** DEFENSE_TUNING.foul);
      const weightSum = weights.reduce((sum, w) => sum + w, 0) || 1;
      // Whose they are: the man's own defender; a hunted trip's on the weakest (at his own foul
      // rate); a share of the rim fouls on the rim protector, who helps.
      const own = weights.map((w) => away * (w / weightSum));
      odds.fouls.forEach((f, i) => {
        const g = cl.guard[i];
        const hunted = g !== cl.def.weakest ? cl.huntP * (1 - cl.lateP) : 0;
        own[cl.def.weakest] += f * hunted * (weights[cl.def.weakest] / Math.max(1e-6, weights[g]));
        const kept = f * (1 - hunted);
        const help = kept * odds.rimFouls[i] * RIM_TUNING.helpFoulShare;
        own[cl.rimAnchor] += help;
        own[g] += kept - help;
      });
      defCourt.forEach((c, j) => {
        personal[d].set(c.player.label, (personal[d].get(c.player.label) ?? 0) + own[j]);
        team[d] += own[j];
        if (lateNow) late[d] += own[j];
      });
    }
  }
  const trip = (side: GameSide, k: number, scale: number) =>
    expectedPossession(schedule[side][k], clashFor(schedule[side][k], schedule[1 - side][k]), tired[side], scale, fouling[k]);
  /** A side's mean trip, each one a fast break as often as the other side's trip before it ends in
   * a steal or a missed shot this side rebounds (`BREAK_AFTER_STEAL`, `BREAK_AFTER_REBOUND`). */
  const meanPossession = (side: GameSide, scale: number, otherScale = 1) => {
    let sum = 0;
    let n = 0;
    for (let k = side; k < POSSESSIONS; k += 2) {
      const own = trip(side, k, scale);
      const before = k > 0 ? trip((1 - side) as GameSide, k - 1, otherScale) : null;
      const breakP = before ? runs[side] * (before.steal * BREAK_AFTER_STEAL + before.defRebound * BREAK_AFTER_REBOUND) : 0;
      sum += (1 - breakP) * own.value + breakP * own.breakValue;
      n++;
    }
    return sum / Math.max(1, n);
  };
  const perTeam = POSSESSIONS / 2;
  const gapAt = (n: number) => perTeam * (meanPossession(0, 1 + n, 1 - n) - meanPossession(1, 1 - n, 1 + n));
  return { courts, starting, possessionMinutes, schedule, tired, clashFor, runs, gapAt, meanPossession, possessions: POSSESSIONS, pace: orders?.some((o) => o.focus?.tempo) ? orders.map((o) => (o.focus?.tempo ? FOCUS[o.focus.tempo].trip : 1)) : undefined, gameSeconds, told: Boolean(orders?.[0].focus) };
}

/**
 * 2026-10-07, stage 2b step 8: the margin the game's mechanics alone give team `a` over `b` — no
 * nudge toward the engine, no dice. What the two-way test (`scripts/testTwoWay.ts`) checks the engine
 * against.
 */
export function mechanicsMargin(a: Team, b: Team): number {
  return gameSetup([rosterFromTeam(a), rosterFromTeam(b)], true).gapAt(0);
}

/** The same, each side's expected points per 100 trips: `a`'s offense against `b`'s defense, and back. */
export function mechanicsPer100(a: Team, b: Team): [number, number] {
  const setup = gameSetup([rosterFromTeam(a), rosterFromTeam(b)], true);
  return [100 * setup.meanPossession(0, 1), 100 * setup.meanPossession(1, 1)];
}

type GameSetup = ReturnType<typeof gameSetup>;

/** Everything about a pairing that does not depend on the dice: the fives, who tires, and the
 * shooting nudge that meets the engine's margin. A season reuses it for every game of a pairing. */
interface PreparedGame {
  rosters: [GameRoster, GameRoster];
  setup: GameSetup;
  nudge: number;
  margin: number;
  /** On both sides' shooting (`prepareStyledPairing`). */
  level?: number;
}

function prepareRosters(rosters: [GameRoster, GameRoster], margin: number, tiring: boolean, gameMinutes = 48, plans?: GamePlans, trips?: number, orders?: [Orders, Orders]): PreparedGame {
  const setup = gameSetup(rosters, tiring, gameMinutes, plans, trips, orders);
  const { gapAt } = setup;
  return { rosters, setup, nudge: nudgeTo(gapAt, margin * GARBAGE_TUNING.aim), margin };
}
function nudgeTo(gapAt: (n: number) => number, target: number): number {
  if (gapAt(MAX_NUDGE) <= target) return MAX_NUDGE;
  if (gapAt(-MAX_NUDGE) >= target) return -MAX_NUDGE;
  let lo = -MAX_NUDGE;
  let hi = MAX_NUDGE;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (gapAt(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function playRosters(
  rosters: [GameRoster, GameRoster],
  margin: number,
  seed: string,
  record: boolean,
  weakLinks?: [string | null, string | null],
  /** Only a full rotation tires: a five alone (Daily, Draw Five) plays the whole game by design. */
  tiring = false,
  gameMinutes = 48,
  plans?: GamePlans,
): LiveGameResult {
  return playPrepared(prepareRosters(rosters, margin, tiring, gameMinutes, plans), seed, record, weakLinks);
}

/** A game called stretch by stretch: what is set up for each one so far, and which roll of the dice it got. */
interface Called {
  parts: PreparedGame[];
  takes: number[];
  /** Two coaches: the trip each part begins with, and whether the game waits before a trip once the last part is on. */
  starts?: number[];
  wait?: (at: Waiting, lead: number) => boolean;
  /** The match with a plan: how much of a side's luck comes back, shot by shot (`FOCUS.even`). */
  even?: number;
}

function playPrepared(prepared: PreparedGame, seed: string, record: boolean, weakLinks?: [string | null, string | null], called?: Called): LiveGameResult {
  const { rosters, nudge, margin } = prepared;
  let rng = mulberry32(hashSeed(`${seed}:game`));
  const { courts, starting, possessionMinutes, tired, told } = prepared.setup;
  let { clashFor, runs } = prepared.setup;
  const POSSESSIONS = prepared.setup.possessions;
  const gameSeconds = prepared.setup.gameSeconds;
  const gameMinutes = gameSeconds / 60;
  // A foul-out rewrites this game's fives from that trip on, so each game gets its own copy.
  const schedule: GameSetup['schedule'] = [[...prepared.setup.schedule[0]], [...prepared.setup.schedule[1]]];
  let makeScale: [number, number] = [1 + (prepared.level ?? 0) + nudge, 1 + (prepared.level ?? 0) - nudge];
  // Called stretch by stretch: trip k belongs to a quarter, or to the last two minutes when those were called on their own.
  const starts = called?.starts, partOf = (k: number) => Math.min(3, Math.floor((k * 4) / POSSESSIONS));
  const stretchOf = (k: number) => (starts ? Math.max(0, starts.findIndex((_, i) => !(starts[i + 1] <= k))) : called && k * (gameSeconds / POSSESSIONS) >= gameSeconds - ENDGAME.seconds && called.parts[4] ? 4 : partOf(k));
  /** Where trip k begins, in usual trips: k itself, unless somebody takes more or less time for his. A quarter ends when it ends. */
  const spots = called?.parts.some((p) => p.setup.pace) ? [0] : null, spotOf = (k: number): number => {
    if (!spots) return k;
    for (let j = spots.length - 1; j < k; j++) {
      const by = called!.parts[Math.min(stretchOf(j), called!.parts.length - 1)].setup.pace?.[j % 2] ?? 1, was = spots[j], end = (POSSESSIONS / 4) * (Math.floor((was * 4) / POSSESSIONS) + 1);
      spots.push(by === 1 || was + by < end - by / 3 ? was + by : end);
    }
    return spots[k];
  };
  const courtsAt = (side: GameSide, k: number) => (called ? called.parts[Math.min(stretchOf(k), called.parts.length - 1)].setup.courts[side] : courts[side]);
  const enter = (i: number) => {
    const part = called!.parts[i];
    ({ clashFor, runs } = part.setup);
    makeScale = [1 + part.nudge, 1 - part.nudge];
    rng = mulberry32(hashSeed(`${seed}:game:${i}:${called!.takes[i]}`));
    if (starts) for (const side of [0, 1] as GameSide[]) for (let j = Math.min(starts[i], POSSESSIONS - 1); j < POSSESSIONS; j++) schedule[side][j] = part.setup.schedule[side][j];
  };
  if (called) {
    for (let k = 0; k < POSSESSIONS; k++) {
      const part = called.parts[Math.min(stretchOf(k), called.parts.length - 1)];
      for (const side of [0, 1] as GameSide[]) schedule[side][k] = part.setup.schedule[side][k];
    }
    enter(0);
  }
  const box: [Record<string, BoxLineStats>, Record<string, BoxLineStats>] = [{}, {}];
  for (const side of [0, 1] as GameSide[]) for (const p of rosters[side].players) box[side][p.label] = emptyLine();
  const hunted = weakLinks ? [weakLinks[1], weakLinks[0]] : [scoreLineup(rosters[1].starters).weakLink, scoreLineup(rosters[0].starters).weakLink];
  const score: [number, number] = [0, 0];
  /** Points over what a side's shots, turnovers and free throws were worth. Counted in the match with a plan alone. */
  const even = called?.even ?? 0, luck: [number, number] = [0, 0];
  let over: [number, boolean][] = [], second = 0;
  const quarters: [number[], number[]] = [[0, 0, 0, 0], [0, 0, 0, 0]];
  const teamFouls: [number[], number[]] = [[0, 0, 0, 0], [0, 0, 0, 0]];
  const lateFouls: [number[], number[]] = [[0, 0, 0, 0], [0, 0, 0, 0]];
  const lateInQuarter = (k: number) => ((spotOf(k) * 4) / POSSESSIONS) % 1 >= 1 - LATE_PERIOD_SHARE;
  const fouledOut = [new Set<Player>(), new Set<Player>()];
  // A break the other way: set by a steal or a defensive rebound, used by that team's next trip.
  const breakNext: [number, number] = [0, 0];
  const moments: GameMoment[] = [];
  const snapshot = (): [BoxLineStats[], BoxLineStats[]] => [
    rosters[0].players.map((p) => ({ ...box[0][p.label] })),
    rosters[1].players.map((p) => ({ ...box[1][p.label] })),
  ];
  let lastCourt: [CourtPlayer[], CourtPlayer[]] = [starting[0], starting[1]];
  // A defender in foul trouble (2 in the first quarter, 3 by half, 4 in the third, 5) plays softer.
  const inTrouble = (side: GameSide, p: Player, quarter: number) => box[side][p.label].pf >= TROUBLE_FOULS[Math.min(3, quarter)];
  const foul = (side: GameSide, p: Player, k: number, quarter: number, late: boolean = lateInQuarter(k)) => {
    const line = box[side][p.label];
    line.pf++;
    teamFouls[side][quarter]++;
    if (late) lateFouls[side][quarter]++;
    // 2026-11-12 (the user, Mini: "Howard fouls out. His minutes go to the bench." — "w Mini nie ma
    // ławki"; "brak wykluczeń za faule, ale za faul ponad limit technik"): with nobody free to come in
    // he stays, and each foul from the sixth on gives the other side one technical free throw, taken
    // by its best free-throw shooter on the floor; play goes on.
    const onFloor = (schedule[side][Math.min(k, POSSESSIONS - 1)] ?? []).map((c) => c.player);
    const nobodyFree = rosters[side].players.every((q) => q === p || onFloor.includes(q) || fouledOut[side].has(q));
    if (line.pf >= FOUL_OUT && nobodyFree) {
      const o = (1 - side) as GameSide;
      const shooters = (schedule[o][Math.min(k, POSSESSIONS - 1)] ?? []).map((c) => c.player);
      const shooter = [...(shooters.length ? shooters : rosters[o].players)].sort((a, b) => b.span.box.ftPct - a.span.box.ftPct)[0];
      if (shooter) {
        const ft = freeThrows(o, shooter, 1);
        score[o] += ft.made;
        quarters[o][quarter] += ft.made;
        const last = moments[moments.length - 1];
        if (record) {
          moments.push({
            left: last ? last.left : gameSeconds,
            quarter,
            score: [score[0], score[1]],
            play: { side: o, text: `${shooter.label} ${ft.made}/1 on the technical (${p.label}'s foul ${line.pf}, no one to come in)`, joker: shooter.joker, quiet: false },
            lines: snapshot(),
          });
        }
      }
      return;
    }
    if (line.pf >= FOUL_OUT && !fouledOut[side].has(p)) {
      fouledOut[side].add(p);
      // His remaining minutes go to the bench: whoever is listed at his slot, else anyone free.
      // From the next trip on; past the schedule (the clocked endgame, overtime) its last five.
      for (let j = Math.min(k + 1, POSSESSIONS - 1); j < POSSESSIONS; j++) {
        const court = schedule[side][j];
        const at = court.findIndex((c) => c.player === p);
        if (at < 0) continue;
        const five = court.map((c) => c.player);
        const slot = STARTER_SLOTS[at];
        const free = (q: Player) => !five.includes(q) && !fouledOut[side].has(q);
        const sub = rosters[side].slotMinutes[slot].map((e) => e.player).find(free) ?? rosters[side].players.find(free);
        if (!sub) break;
        five[at] = sub;
        schedule[side][j] = courtFor(courtsAt(side, j), five);
      }
    }
  };
  const freeThrows = (o: GameSide, shooter: Player, attempts: number) => {
    const line = box[o][shooter.label];
    let made = 0;
    let lastMissed = false;
    for (let f = 0; f < attempts; f++) {
      lastMissed = rng() >= shooter.span.box.ftPct;
      if (!lastMissed) made++;
    }
    line.fta += attempts;
    line.ftm += made;
    line.pts += made;
    luck[o] += made - attempts * shooter.span.box.ftPct;
    return { made, lastMissed };
  };

  // Garbage time: each team's deepest five (by slot, least planned minutes first).
  const plannedMinutes = (side: GameSide, p: Player) => STARTER_SLOTS.reduce((m, slot) => m + (rosters[side].slotMinutes[slot].find((e) => e.player === p)?.minutes ?? 0), 0);
  const garbageFive = (side: GameSide): CourtPlayer[] | null => {
    const free = rosters[side].players.filter((p) => !fouledOut[side].has(p)).sort((x, y) => plannedMinutes(side, x) - plannedMinutes(side, y));
    if (free.length < 10) return null;
    const five: Player[] = [];
    for (const slot of STARTER_SLOTS) {
      const pick = free.find((p) => !five.includes(p) && p.span.primaryPosition === slot) ?? free.find((p) => !five.includes(p));
      if (!pick) return null;
      five.push(pick);
    }
    return courtFor(courts[side], five);
  };
  let garbage = false;
  const garbageCut = (k: number) => {
    const minutesLeft = gameMinutes - (spotOf(k + 1) * gameMinutes) / POSSESSIONS;
    return GARBAGE_TUNING.lead.find(([m]) => minutesLeft >= m)?.[1] ?? Infinity;
  };

  const garbageCutAt = (minutesLeft: number) => GARBAGE_TUNING.lead.find(([m]) => minutesLeft >= m)?.[1] ?? Infinity;
  const updateGarbage = (cut: number) => {
    const lead = Math.abs(score[0] - score[1]);
    if (!garbage && lead >= cut) garbage = true;
    else if (garbage && lead < cut - GARBAGE_TUNING.back) garbage = false;
  };
  const fivesAt = (k: number): [CourtPlayer[], CourtPlayer[]] => {
    const at = Math.min(k, POSSESSIONS - 1);
    const benches = garbage ? [garbageFive(0), garbageFive(1)] : null;
    return [benches?.[0] ?? schedule[0][at], benches?.[1] ?? schedule[1][at]];
  };
  const addMinutes = (both: [CourtPlayer[], CourtPlayer[]], minutes: number) => {
    for (const side of [0, 1] as GameSide[]) for (const c of both[side]) box[side][c.player.label].min += minutes;
  };
  const bonusFouls = (period: number) => (period >= 4 ? OT_BONUS_FOULS : BONUS_FOULS);
  const finish = (o: GameSide, period: number, pts: number, play: GamePlay | null, leftAfter: number) => {
    if (play && pts > 0 && play.side === o && period >= 3 && leftAfter <= ENDGAME.seconds) play = { ...play, text: lateText(play.text, score[o], score[1 - o], pts, leftAfter <= 0) };
    score[o] += pts;
    quarters[o][period] += pts;
    if (record) moments.push({ left: Math.max(0, leftAfter), quarter: period, score: [score[0], score[1]], play, lines: snapshot(), ...(starts ? { trip: k } : {}), ...(told ? { off: o, ...(over.length ? { over } : {}), ...(second ? { second } : {}) } : {}) });
    over = [];
    second = 0;
  };

  /** One trip down the floor for side `o`; `leftAfter` is the clock the feed shows after it. */
  const trip = (k: number, o: GameSide, both: [CourtPlayer[], CourtPlayer[]], quarter: number, clutch: boolean, qLate: boolean, leftAfter: number, mode: TripMode) => {
    const d = (1 - o) as GameSide;
    const off = both[o];
    const defCourt = both[d];
    const def = defCourt.map((c) => c.player);
    const clash = clashFor(off, defCourt);
    let play: GamePlay | null = null;
    let pts = 0;
    const onBreak = breakNext[o];
    breakNext[o] = 0;
    // Away from the ball: a foul that is not on a shot (side out, or two shots in the bonus).
    if (!onBreak && rng() < NON_SHOOTING_FOUL * clash.foulRate) {
      const fouler = pickWeighted(rng, def, (p) => defenderProfile(p.span).foulIndex ** DEFENSE_TUNING.foul * (inTrouble(d, p, quarter) ? TROUBLE_FOUL_SHARE : 1));
      const inBonus = teamFouls[d][quarter] >= bonusFouls(quarter) || (qLate && lateFouls[d][quarter] >= 1);
      foul(d, fouler, k, quarter, qLate);
      if (inBonus) {
        const fouled = pickWeighted(rng, off, (c) => c.shotShare).player;
        const ft = freeThrows(o, fouled, 2);
        pts += ft.made;
        play = { side: o, text: `${fouled.label} ${ft.made}/2 in the bonus`, joker: fouled.joker, quiet: ft.made === 0 };
        finish(o, quarter, pts, play, leftAfter);
        return;
      }
    }
    // A foul on purpose on a man who misses his free throws; not in the last two minutes, where it would give them the ball back.
    if (clash.hack !== undefined && !onBreak && !(quarter >= 3 && leftAfter <= ENDGAME.seconds) && quarter < 4 && rng() < FOCUS.hack.often) {
      const inBonus = teamFouls[d][quarter] >= bonusFouls(quarter) || (qLate && lateFouls[d][quarter] >= 1), him = off[clash.hack].player;
      foul(d, pickWeighted(rng, def, (p) => 1 / (1 + box[d][p.label].pf) ** 3), k, quarter, qLate);
      if (inBonus) {
        const ft = freeThrows(o, him, 2);
        finish(o, quarter, ft.made, { side: o, text: `${him.label} ${ft.made}/2 — fouled on purpose`, joker: him.joker, quiet: false }, leftAfter);
        return;
      }
    }
    let next: 'open' | 'putback' | 'reset' = 'open';
    let putbackBy: CourtPlayer | null = null;
    for (let guard = 0; guard < 4; guard++) {
      // A heave from deep with the period running out (`END_OF_QUARTER.heave`).
      if (guard === 0 && mode.heave && !clash.noThrees) {
        const thrower = pickWeighted(rng, off, (c) => c.shotShare).player;
        const tl = box[o][thrower.label];
        tl.fga++;
        tl.tpa++;
        if (rng() < HEAVE_PCT) {
          tl.fgm++;
          tl.tpm++;
          tl.pts += 3;
          pts += 3;
          play = { side: o, text: `${thrower.label} from way downtown — beats the buzzer!`, joker: thrower.joker, quiet: false };
        } else play = { side: o, text: `${thrower.label} heave at the buzzer — no good`, joker: thrower.joker, quiet: false, minor: true };
        break;
      }
      const tovChance = DEFENSE_TUNING.turnover * clash.tovMul * (next === 'reset' ? RESET_TURNOVER : 1) * (onBreak && guard === 0 ? 0.5 : 1);
      const lostIt = next !== 'putback' && rng() < tovChance;
      if (next !== 'putback') luck[o] -= 1.15 * ((lostIt ? 1 : 0) - tovChance);
      if (lostIt) {
        if (rng() < clash.stealShare) {
          const thief = pickWeighted(rng, def, (p) => rates(p.span).stl + 0.2);
          const lost = pickWeighted(rng, off, (c) => c.turnoverShare).player;
          box[d][thief.label].stl++;
          box[o][lost.label].tov++;
          if (rng() < BREAK_AFTER_STEAL * runs[d]) breakNext[d] = 1;
          play = { side: d, text: `${thief.label} steals it from ${lost.label}`, joker: thief.joker, quiet: false };
        } else {
          const lost = pickWeighted(rng, off, (c) => c.turnoverShare).player;
          box[o][lost.label].tov++;
          // The kind is read off the trip, not drawn: the dice (and so every game) stay as they were.
          play = { side: o, text: `${lost.label} turnover — ${TURNOVER_KINDS[(k + guard) % TURNOVER_KINDS.length]}`, joker: lost.joker, quiet: false, minor: true };
        }
        break;
      }
      const late = next !== 'putback' && !(onBreak && guard === 0) && (guard === 0 && (mode.hold || mode.lastShot) ? true : guard === 0 && mode.quick ? false : rng() < clash.lateP * (next === 'reset' ? LATE_TUNING.reset : 1));
      const focus = (c: CourtPlayer) => (clutch ? 1 + CLUTCH_TUNING.focus * clutchness(c.player.span) : 1);
      const shooterIdx =
        next === 'putback' && putbackBy
          ? off.indexOf(putbackBy)
          : off.indexOf(pickWeighted(rng, off, late ? (c) => c.shotShare * c.ownShare ** LATE_TUNING.creatorPower * focus(c) * habit(c.player.span, 1) : onBreak && guard === 0 ? (c) => c.shotShare * focus(c) * habit(c.player.span, 0) : (c) => c.shotShare * focus(c)));
      const shot = off[shooterIdx];
      const shooter = shot.player;
      const line = box[o][shooter.label];
      let defIdx = clash.guard[shooterIdx];
      let hunting = false;
      if (next === 'open' && !onBreak && !late && clash.def.weakest !== defIdx && rng() < clash.huntP) {
        defIdx = clash.def.weakest;
        hunting = true;
      }
      const defender = def[defIdx];
      const soft = inTrouble(d, defender, quarter) ? TROUBLE_SOFTEN : 1;
      const mods = clash.mods[shooterIdx];
      const fresh = onBreak && guard === 0;
      const three = !clash.noThrees && next !== 'putback' && rng() < (guard === 0 && mode.needThree ? NEED_THREE_RATE : fresh ? BREAK_THREE_RATE : Math.min(0.9, shot.threeRate * (hunting ? 1 : mods.threeRate) * (next === 'reset' ? RESET_THREE_RATE : 1)));
      const atRim = !three && (next === 'putback' || fresh || rng() < shot.rimShare);
      const drawn = atRim ? Math.max(0.5, 1 + RIM_TUNING.foul * clash.rimZ) : 1;
      const careful = soft < 1 ? TROUBLE_FOUL_SHARE : 1;
      const foulChance = DEFENSE_TUNING.shootingFoul * shot.foul * drawn * (hunting ? defenderProfile(defender.span).foulIndex ** DEFENSE_TUNING.foul : mods.foul) * (fresh || next === 'putback' ? BREAK_FOUL : 1) * careful;
      if (rng() < foulChance) {
        const helper = def[clash.rimAnchor];
        const help = atRim && !hunting && rng() < RIM_TUNING.helpFoulShare && !inTrouble(d, helper, quarter);
        foul(d, help ? helper : defender, k, quarter, qLate);
        const ft = freeThrows(o, shooter, three ? 3 : 2);
        pts += ft.made;
        play = { side: o, text: `${shooter.label} ${ft.made}/${three ? 3 : 2} at the line`, joker: shooter.joker, quiet: ft.made === 0 };
        // A missed last free throw is a live ball (2026-10-02: every rebound in the league came off
        // a missed field goal, ~3-4 a team short of a real game).
        if (ft.lastMissed) {
          if (rng() < FT_OFF_REBOUND) {
            box[o][pickWeighted(rng, off, (x) => rates(x.player.span).reb ** REBOUND_WEIGHT_POWER).player.label].reb++;
            next = 'reset';
            continue;
          }
          box[d][pickWeighted(rng, def, (x) => rates(x.span).reb ** REBOUND_WEIGHT_POWER).label].reb++;
        }
        break;
      }
      line.fga++;
      if (three) line.tpa++;
      const defended = (m: number) => 1 - (1 - m) * soft * (fresh ? 0.5 : 1);
      const hunt = hunting ? huntMod(defenderProfile(defender.span)) : 1;
      const base = three
        ? (shot.threePct + (next === 'reset' ? RESET_THREE_PCT : 0)) * defended(mods.three)
        : atRim
          ? Math.min(0.85, shot.rimPct + (!fresh && next === 'putback' ? PUTBACK_BONUS : fresh ? (clash.finish ?? 0) : 0)) * defended(mods.rim)
          : shot.midPct * defended(mods.mid);
      // Set up by a pass or his own; his percentages above are the average of the two.
      // His real share holds his late-clock shots too, which are never set up: the others make up for it.
      const setupShare = Math.min(0.97, (three ? shot.setup3 : shot.setup2) / (1 - LATE_TUNING.share));
      const setup = next !== 'putback' && !late && rng() < setupShare * (next === 'reset' ? RESET_ASSISTED : 1);
      const edge = (three ? shot.edge3 : shot.edge2) * (setup ? 1 - setupShare : -setupShare) - (late ? LATE_TUNING.penalty : 0) + (three && setup ? RIM_TUNING.collapse * clash.rimZ : 0);
      // 2026-11-11: a Clutch player (`traits.ts`) loses nothing to the pressure and makes a little more.
      const pressure = clutch ? (hasTrait(shooter.span, 'Clutch') ? -CLUTCH_TRAIT.make : CLUTCH_TUNING.penalty * (1 - CLUTCH_TUNING.starKeep * starness(shooter.span))) : 0;
      const p = Math.max(0.05, base + edge - pressure - (guard === 0 && mode.quick ? QUICK_SHOT_PENALTY : 0)) * hunt * makeScale[o] * (tired[o].get(shooter.label) ?? 1) * (garbage ? (score[o] > score[d] ? 1 - GARBAGE_TUNING.coast : 1 + GARBAGE_TUNING.coast) : 1);
      const value = three ? clash.threeWorth : 2, goesIn = rng() < (even ? Math.max(0.03, Math.min(0.97, p * (1 - even * luck[o]))) : p);
      luck[o] += value * ((goesIn ? 1 : 0) - p);
      if (told && next !== 'putback') over.push([rosters[d].players.indexOf(defender), goesIn]);
      if (goesIn) {
        line.fgm++;
        if (three) line.tpm++;
        line.pts += value;
        pts += value;
        let text = three
          ? `${shooter.label} ${threeWords(shooter.span, rng())}`
          : fresh
            ? `${shooter.label} on the break — ${rng() < dunkShare(shooter.span) ? 'dunk' : 'layup'}`
            : next === 'putback'
              ? `${shooter.label} putback`
              : `${shooter.label} ${twoWords(shooter, atRim, rng())}`;
        // 2026-10-28, the user: hunting stays in the engine but out of the words until its rebuild after
        // launch — same shot, said plainly (the rng draw is kept so every game plays out the same).
        if (hunting) text = `${shooter.label} ${three ? 'three' : twoWords(shooter, atRim, rng())}`;
        if (late) text = `${shooter.label} beats the shot clock — ${three ? threeWords(shooter.span, 0) : twoWords(shooter, atRim, rng())}`;
        if (mode.buzzer) text = `${shooter.label} ${three ? threeWords(shooter.span, 0) : buzzerTwoWords(shooter, atRim, rng())} — beats the buzzer`;
        if (!three && rng() < AND_ONE * (fresh || next === 'putback' ? BREAK_FOUL : 1)) {
          foul(d, defender, k, quarter, qLate);
          line.fta++;
          if (rng() < shooter.span.box.ftPct) {
            line.ftm++;
            line.pts++;
            pts++;
            text += ', and one';
          }
        }
        let joker = shooter.joker;
        const mates = off.filter((x) => x.player !== shooter);
        if (setup) {
          const passer = pickWeighted(rng, mates, (x) => (passerWeight(x.player.span) ** PASSER_POWER + 0.2) * duoBoost(x.player.span, shooter.span) * (x.feeds ?? 1)).player;
          box[o][passer.label].ast++;
          text += ` (${passer.label} assist)`;
          joker = joker || passer.joker;
        }
        play = { side: o, text, joker, quiet: false };
        break;
      }
      let blocked = false;
      if (!three && rng() < (atRim ? BLOCKED_AT_RIM * Math.max(0.4, 1 + BLOCK_PER_RIM * clash.def.rim) : BLOCKED_MID)) {
        const blocker = pickWeighted(rng, def, (x) => rates(x.span).blk + 0.05);
        box[d][blocker.label].blk++;
        play = { side: d, text: `${blocker.label} blocks ${shooter.label}`, joker: blocker.joker, quiet: false };
        blocked = true;
      }
      const missed = `${shooter.label} misses ${three ? 'a three' : atRim ? 'at the rim' : late ? 'a late-clock jumper' : 'a jumper'}`;
      if (rng() < clash.oreb) {
        const rebounder = pickWeighted(rng, off, (x) => defenderProfile(x.player.span).oreb36 ** REBOUND_WEIGHT_POWER + 0.05);
        box[o][rebounder.player.label].reb++;
        second++;
        if (!blocked) play = { side: o, text: `${missed} — ${rebounder.player.label} offensive rebound`, joker: shooter.joker, quiet: false, minor: true };
        // A tip-back at the rim, or the ball back out and a fresh 14 seconds.
        if (rng() < PUTBACK_SHARE) {
          next = 'putback';
          putbackBy = rebounder;
        } else next = 'reset';
        continue;
      }
      const boards = pickWeighted(rng, def, (x) => defenderProfile(x.span).dreb36 ** REBOUND_WEIGHT_POWER + 0.05);
      box[d][boards.label].reb++;
      if (!blocked) play = { side: o, text: `${missed} — ${boards.label} rebound`, joker: shooter.joker, quiet: false, minor: true };
      if (rng() < BREAK_AFTER_REBOUND * runs[d]) breakNext[d] = 2;
      break;
    }
    finish(o, quarter, pts, play, leftAfter);
  };

  const quarterOf = (k: number) => Math.min(3, Math.floor((spotOf(k) * 4) / POSSESSIONS));
  const leftBefore = (k: number) => gameSeconds - (spotOf(k) * gameSeconds) / POSSESSIONS;
  // 2026-11-11 (the user: "2-for-one w końcówce kwarty", "rzuty na koniec kwarty"): the trip before
  // a quarter's last may go early (`END_OF_QUARTER.twoForOne`) for one more short trip at the end;
  // otherwise the last trip of a quarter holds for the final shot.
  let extraFor: GameSide | null = null;
  let k = 0;
  let stretch = 0;
  let stopped = false;
  let waiting: Waiting | undefined;
  // Two coaches: the next part begins here, or nobody has called it yet.
  const holdUp = (side: GameSide, left: number, period: number): boolean => {
    if (!starts) return false;
    if (starts[stretch + 1] <= k) enter(++stretch);
    else if (stretch === starts.length - 1 && k > starts[stretch] && called!.wait!({ trip: k, side, left, quarter: period }, score[0] - score[1])) {
      waiting = { trip: k, side, left, quarter: period };
      stopped = true;
    }
    return stopped;
  };
  for (; spotOf(k) < POSSESSIONS; k++) {
    const quarter = quarterOf(k);
    if (called && !starts && partOf(k) !== stretch) {
      stretch = partOf(k);
      if (!called.parts[stretch]) {
        stopped = true;
        break;
      }
      enter(stretch);
    }
    // The last minutes of the fourth are played on the clock (`closeOut`).
    if (quarter === 3 && leftBefore(k) <= ENDGAME.seconds) break;
    if (holdUp((k % 2) as GameSide, leftBefore(k), quarter)) break;
    if (spotOf(k) >= (POSSESSIONS * 3) / 4) updateGarbage(garbageCut(k));
    const both = fivesAt(k);
    lastCourt = both;
    addMinutes(both, possessionMinutes * (spotOf(k + 1) - spotOf(k)));
    const o = (k % 2) as GameSide;
    const clutch = spotOf(k) >= POSSESSIONS * (1 - CLUTCH_TUNING.minutes / gameMinutes) && Math.abs(score[o] - score[1 - o]) <= CLUTCH_TUNING.margin;
    const lastOfQuarter = quarter < 3 && quarterOf(k + 1) !== quarter;
    const secondLast = quarter < 3 && !lastOfQuarter && quarterOf(k + 2) !== quarter;
    let mode: TripMode = {};
    if (secondLast && rng() < END_OF_QUARTER.twoForOne) {
      mode = { quick: true };
      extraFor = o;
    }
    if (lastOfQuarter && extraFor === null) mode = { lastShot: true, buzzer: true };
    const leftAfter = leftBefore(k + 1);
    // After a 2-for-1 the other side's trip leaves the few seconds the extra trip plays.
    trip(k, o, both, quarter, clutch, lateInQuarter(k), leftAfter + (lastOfQuarter && extraFor !== null ? END_OF_QUARTER.extraSeconds : 0), mode);
    if (lastOfQuarter && extraFor !== null) {
      trip(k, extraFor, both, quarter, false, true, leftAfter, { lastShot: true, buzzer: true, heave: rng() < END_OF_QUARTER.heave });
      extraFor = null;
    }
  }

  /**
   * 2026-11-11 (the user: "logika końcówki spotkań i faulowania pod koniec spotkania"): the last
   * `ENDGAME.seconds` of the fourth and every overtime are played on the clock. A leader runs it
   * (`holdSeconds`); a team behind hurries (`quickSeconds`) and looks for threes when a two is not
   * enough; a team behind with little time fouls on purpose — side outs until the bonus, then two
   * shots, the ball going to the leader's best free-throw shooters. A tie with the ball and under a
   * shot clock left holds for the last shot.
   */
  const closeOut = (period: number, seconds: number, first: GameSide) => {
    let clock = seconds;
    let o = first;
    while (clock > 0) {
      const d = (1 - o) as GameSide;
      const lead = score[o] - score[d];
      if (period === 3) updateGarbage(garbageCutAt(clock / 60));
      const lateNow = clock <= ENDGAME.lateRule;
      const giveUp = clock <= ENDGAME.shotClock ? ENDGAME.giveUpLate : ENDGAME.giveUp;
      const foulNow = !garbage && lead > 0 && lead <= giveUp && (clock <= ENDGAME.foulUnder || (clock <= ENDGAME.foulEarlyUnder && lead >= 4));
      // A foul on purpose needs no coach; before a real trip there is time for a word.
      if (!foulNow && holdUp(o, clock, period)) return;
      const both = fivesAt(k);
      lastCourt = both;
      if (foulNow) {
        // A foul comes right after the inbound: at most half of what is left, so a clock that shows
        // time after the free throws really has it (the user: two plays at 0:00 made no sense).
        const spent = Math.min(ENDGAME.foulSeconds, clock / 2);
        addMinutes(both, spent / 60);
        clock -= spent;
        if (clock < ENDGAME.lastTick) clock = 0;
        const inBonus = teamFouls[d][period] >= bonusFouls(period) || (lateNow && lateFouls[d][period] >= 1);
        const fouler = pickWeighted(rng, both[d].map((c) => c.player), (p) => 1 / (1 + box[d][p.label].pf));
        foul(d, fouler, k, period, lateNow);
        if (!inBonus) {
          finish(o, period, 0, { side: d, text: `${fouler.label} fouls to stop the clock`, joker: fouler.joker, quiet: false, minor: true }, clock);
          k++;
          continue;
        }
        const fouled = pickWeighted(rng, both[o], (c) => (c.shotShare + 0.05) * Math.max(0.3, c.player.span.box.ftPct) ** ENDGAME.ftPower).player;
        const ft = freeThrows(o, fouled, 2);
        finish(o, period, ft.made, { side: o, text: `${fouled.label} ${ft.made}/2 — fouled on purpose`, joker: fouled.joker, quiet: false }, clock);
        o = d;
        k++;
        continue;
      }
      let mode: TripMode = {};
      let spent: number;
      if (lead > 0) {
        mode = { hold: true };
        spent = clock <= ENDGAME.shotClock + 2 ? clock : Math.min(clock, ENDGAME.holdSeconds);
      } else if (lead === 0 && clock <= ENDGAME.shotClock) {
        mode = { lastShot: true, buzzer: true };
        spent = clock;
      } else if (lead < 0) {
        const need = -lead;
        const hurry = clock <= ENDGAME.hurryUnder;
        mode = { quick: hurry, needThree: (need === 3 && clock <= ENDGAME.threeUnder) || (need >= 4 && hurry) };
        spent = Math.min(clock, hurry ? ENDGAME.quickSeconds : ENDGAME.tripSeconds);
        if (clock <= ENDGAME.lastShotUnder) {
          mode = { lastShot: true, buzzer: true, needThree: need >= 3 };
          spent = clock;
        }
      } else spent = Math.min(clock, ENDGAME.tripSeconds);
      addMinutes(both, spent / 60);
      const lateBefore = clock <= ENDGAME.lateRule;
      clock -= spent;
      // Under a second left after a trip, the period is over: the feed never shows two plays at 0:00.
      if (clock < ENDGAME.lastTick) clock = 0;
      const clutch = Math.abs(lead) <= CLUTCH_TUNING.margin;
      trip(k, o, both, period, clutch, lateBefore, clock, mode);
      o = d;
      k++;
    }
  };
  // A close one stops once more, two minutes from the end, for the last call.
  if (called && !starts && !stopped) {
    if (called.parts[4]) enter(4);
    else stopped = Math.abs(score[0] - score[1]) <= CLOSE_GAME;
  }
  if (!stopped) closeOut(3, spotOf(k) < POSSESSIONS ? leftBefore(k) : 0, (k % 2) as GameSide);
  // 2026-11-11: overtime — five minutes on the clock, a jump ball, the bonus from the fourth foul.
  for (let ot = 0; !stopped && ot < MAX_OVERTIMES && score[0] === score[1]; ot++) {
    for (const side of [0, 1] as GameSide[]) {
      quarters[side].push(0);
      teamFouls[side].push(0);
      lateFouls[side].push(0);
    }
    garbage = false;
    closeOut(4 + ot, OVERTIME_SECONDS, rng() < 0.5 ? 0 : 1);
  }
  // Still level after the overtimes: whoever the model favours, on a last shot.
  if (!stopped && score[0] === score[1]) {
    const o: GameSide = margin >= 0 ? 0 : 1;
    const shooter = pickWeighted(rng, lastCourt[o], (c) => c.shotShare).player;
    box[o][shooter.label].pts += 2;
    box[o][shooter.label].fgm++;
    box[o][shooter.label].fga++;
    score[o] += 2;
    quarters[o][quarters[o].length - 1] += 2;
    if (record)
      moments.push({
        left: 0,
        quarter: quarters[o].length - 1,
        score: [score[0], score[1]],
        play: { side: o, text: `${shooter.label} at the buzzer — game winner`, joker: shooter.joker, quiet: false },
        lines: snapshot(),
      });
  }
  for (const side of [0, 1] as GameSide[]) for (const p of rosters[side].players) box[side][p.label].min = Math.round(box[side][p.label].min);

  const mine = rosters[0].players;
  const starOf = mine.reduce((best, p) => {
    const l = box[0][p.label];
    const bl = box[0][best.label];
    return l.pts + l.reb + l.ast > bl.pts + bl.reb + bl.ast ? p : best;
  }, mine[0]);
  const star = { name: starOf.label, line: box[0][starOf.label] };
  const won = score[0] > score[1];
  const labelOf = (side: GameSide, name: string) => rosters[side].players.find((p) => p.span.playerName === name)?.label ?? name;
  // Hunting is out of the words (2026-10-28, until its rebuild after launch).
  void hunted;
  void labelOf;
  const recap = won ? `${star.name} led the way — the five played like one.` : `They were the better team tonight — ${star.name} did what he could.`;
  return {
    ...(waiting ? { waiting } : {}),
    moments,
    final: [score[0], score[1]],
    quarters,
    box,
    expectedMargin: margin,
    gameSeconds,
    players: [rosters[0].players.map((p) => p.span), rosters[1].players.map((p) => p.span)],
    labels: [rosters[0].players.map((p) => p.label), rosters[1].players.map((p) => p.label)],
    jokerLabel: mine.find((p) => p.joker)?.label ?? null,
    star,
    recap,
    ...(stopped ? { stopped } : {}),
  };
}

/* ------------------------------ a game you call yourself ------------------------------ */
/** This close with two minutes left, the game stops for the last call. */
export const CLOSE_GAME = 8;
/** What stands for one stretch: your five on the floor, both sides' plans, and the margin a whole game like it would end with. */
export interface Stretch {
  five: Lineup;
  plans: GamePlans;
  margin: number;
}
/**
 * 2026-12-25 (The Run, the user: "te gameplay właśnie głównie bym poprawił"): a game played a quarter at a time, with a new call
 * and maybe a new five before each. `squad` is everybody you can send in. Stretches 0-3 are the quarters, the fifth the last two
 * minutes of a close game; the result covers what has been called so far and says `stopped` while it waits. What was played never
 * changes: every stretch has its own dice, rolled three times, and the middle one counts, so a good call shows more often than luck.
 */
export function playStretches(squad: PlayerSpan[], rival: Lineup, stretches: Stretch[], seed: string): LiveGameResult {
  const ids = (l: Lineup) => STARTER_SLOTS.map((slot) => l[slot]!.id).join();
  const table = `${seed}|${squad.map((p) => p.id).join()}|${ids(rival)}`, keys = stretches.map((x) => JSON.stringify([ids(x.five), x.plans, x.margin]));
  // Calling the third quarter must not play the first two again: what is already set up and rolled stays.
  if (table !== lately.table) lately = { table, all: labelPlayers(squad.map((span) => ({ span, slot: span.primaryPosition })), () => false), him: rosterFromFive(rival, () => false), trips: 0, done: [] };
  const now = lately, { all, him } = now;
  let same = 0;
  while (same < keys.length && now.done[same]?.key === keys[same]) same++;
  if (same === keys.length) return now.done[same - 1].game;
  now.done.length = same;
  const rosterOf = (five: Lineup): GameRoster => {
    // One object a man, so a foul-out or a line in the box is his whatever the quarter.
    const men = STARTER_SLOTS.map((slot) => all.find((p) => p.span.id === five[slot]!.id)!);
    return { players: all, slotMinutes: Object.fromEntries(STARTER_SLOTS.map((slot, i) => [slot, [{ player: men[i], minutes: 48 }]])) as GameRoster['slotMinutes'], starters: five };
  };
  for (let i = same; i < stretches.length; i++) {
    const x = stretches[i], rosters: [GameRoster, GameRoster] = [rosterOf(x.five), him];
    if (i === 0) now.trips = possessionsFor(rosters, FIVE_GAME_MINUTES * 60);
    const parts = [...now.done.map((d) => d.part), prepareRosters(rosters, x.margin, false, FIVE_GAME_MINUTES, x.plans, now.trips)], takes = now.done.map((d) => d.take);
    const rolls = (i < 4 ? [0, 1, 2] : [0]).map((t) => {
      const g = playPrepared(parts[0], seed, false, undefined, { parts, takes: [...takes, t] });
      return { t, d: g.final[0] - g.final[1] };
    }).sort((a, b) => a.d - b.d);
    const take = rolls[Math.floor(rolls.length / 2)].t;
    now.done.push({ key: keys[i], part: parts[i], take, game: playPrepared(parts[0], seed, true, undefined, { parts, takes: [...takes, take] }) });
  }
  return now.done[now.done.length - 1].game;
}
let lately: { table: string; all: Player[]; him: GameRoster; trips: number; done: { key: string; part: PreparedGame; take: number; game: LiveGameResult }[] } = { table: '', all: [], him: null as unknown as GameRoster, trips: 0, done: [] };

/* ------------------------------ a game you coach ------------------------------ */
/** Until when a part is played: a trip of a usual game, the last two minutes of a close game, the next trip, or the end of the period. */
export type Until = { trip: number } | 'close' | 'next' | 'end';
export interface CoachStretch {
  fives: [Lineup, Lineup];
  orders: [Orders, Orders];
  until: Until;
  /** Somebody took a time-out: it ends before this trip. What was played until then stays as it was. */
  cut?: number;
}
/** The last two minutes are called trip by trip when it is this close. */
export const LAST = { seconds: ENDGAME.seconds, close: CLOSE_GAME };
/** Nobody told anything: man to man, the ball where it goes, fresh legs. */
export const NO_ORDERS: Orders = { tactics: { style: 'normal', scheme: 'man' }, energy: {}, form: {} };
const USUAL: [Orders, Orders] = [NO_ORDERS, NO_ORDERS];
/** Nobody told anything in the match with a plan. */
export const NO_FOCUS: Orders = { ...NO_ORDERS, focus: {} };
const USUAL_FOCUS: [Orders, Orders] = [NO_FOCUS, NO_FOCUS];
const plain = (five: Lineup) => rosterFromFive(five, () => false);
const usualGaps = new Map<string, number>();
/** What both sides' orders are worth on the floor, in points a hundred trips each: the same ten men with and without them. */
export function floorEdge(yours: Lineup, theirs: Lineup, orders: [Orders, Orders]): number {
  const rosters: [GameRoster, GameRoster] = [plain(yours), plain(theirs)], gap = (o: [Orders, Orders]) => 25 * gameSetup(rosters, false, 48, undefined, 8, o).gapAt(0);
  const pair = [yours, theirs].map((l) => STARTER_SLOTS.map((slot) => l[slot]!.id).join()).join('|') + (orders[0].focus ? '*' : '');
  let usual = usualGaps.get(pair);
  if (usual === undefined) {
    if (usualGaps.size > 2000) usualGaps.clear();
    usualGaps.set(pair, (usual = gap(orders[0].focus ? USUAL_FOCUS : USUAL)));
  }
  return gap(orders) - usual;
}
/** A man's hundred trips: what he scores and from where, and how many baskets each of his four gets from him (`to`, PG to C). */
export interface Night extends Each {
  to: number[];
}
/** What each of the ten is worth a hundred trips when both sides have these orders, the five of each side from PG to C. */
export function nightsOf(fives: [Lineup, Lineup], orders: [Orders, Orders] = USUAL_FOCUS): [Night[], Night[]] {
  const setup = gameSetup([plain(fives[0]), plain(fives[1])], false, 48, undefined, 8, orders), odds = ([0, 1] as const).map((s) => {
    const each = { half: [] as Each[], break: [] as Each[] };
    return { each, trip: expectedPossession(setup.starting[s], setup.clashFor(setup.starting[s], setup.starting[1 - s]), new Map(), 1, undefined, each) };
  });
  return ([0, 1] as const).map((s) => {
    const { each } = odds[s], before = odds[1 - s].trip, runs = setup.runs[s] * (before.steal * BREAK_AFTER_STEAL + before.defRebound * BREAK_AFTER_REBOUND), of = (i: number, k: keyof Each) => 100 * ((1 - runs) * each.half[i][k] + runs * each.break[i][k]), men = setup.starting[s];
    // who the pass is from, as the game picks him
    const gives = men.map((to, j) => { const l = men.map((c, i) => (i === j ? 0 : (passerWeight(c.player.span) ** PASSER_POWER + 0.2) * duoBoost(c.player.span, to.player.span) * (c.feeds ?? 1))), all = l.reduce((a, b) => a + b, 0); return l.map((v) => v / all); });
    return men.map((_, i) => ({ ...(Object.fromEntries(EACH.map((k) => [k, of(i, k)])) as Each), to: men.map((_, j) => of(j, 'fed') * gives[j][i]) }));
  }) as [Night[], Night[]];
}
let coached: { table: string; all: [Player[], Player[]]; trips: number; takes: Map<string, number>; done: { key: string; part: PreparedGame; start: number; take: number; game: LiveGameResult }[] } = { table: '', all: [[], []], trips: 0, takes: new Map(), done: [] };
const nudges = new Map<string, number>();
/** The shooting that meets a margin is looked for on this many trips, against that share of the margin. */
const NUDGE_TRIPS = 24;
/** The same two fives for a whole night with nobody told anything: what a man or a team usually does here. */
export function usualGame(fives: [Lineup, Lineup], trips: number, seed: string, edge = 0): LiveGameResult {
  const rosters: [GameRoster, GameRoster] = [plain(fives[0]), plain(fives[1])], margin = headToHeadMargin(fives[0], fives[1]) + edge;
  const { nudge } = prepareRosters(rosters, (margin * NUDGE_TRIPS) / trips, false, 48, undefined, NUDGE_TRIPS, USUAL_FOCUS);
  return playPrepared({ rosters, setup: gameSetup(rosters, false, 48, undefined, trips, USUAL_FOCUS), nudge, margin }, seed, true);
}
/** How often he runs, 0 for a usual man (about -2 to 2). */
export const paceOf = (p: PlayerSpan) => (SPAN_PACE[p.id]?.[0] ?? 0) / 10;
/** How many trips a game of these two teams has, both sides together. */
export function tripsOf(fives: [Lineup, Lineup]): number {
  return possessionsFor([plain(fives[0]), plain(fives[1])], GAME_SECONDS);
}
/**
 * A game between two coaches (2026-12-26, the user: "to ma być rozgrywka dwóch trenerów"): new fives and new orders before each part,
 * and a part ends when its time is up or when somebody takes a time-out. The engine's margin for the two fives sets the shooting as in
 * every other game; the orders come on top of it, so they are worth exactly what they do. What was played stays. `edge`: points a game
 * the whole teams are apart beyond these fives (a playoff game of the all-time draft).
 */
export function playCoached(squads: [PlayerSpan[], PlayerSpan[]], stretches: CoachStretch[], trips: number, seed: string, edge = 0): LiveGameResult {
  const table = `${seed}|${trips}|${edge}|${squads.map((l) => l.map((p) => p.id).join()).join('|')}`, idsOf = (l: Lineup) => STARTER_SLOTS.map((slot) => l[slot]!.id).join(), keys = stretches.map((x) => JSON.stringify([x.fives.map(idsOf), x.orders, x.until]));
  if (table !== coached.table) coached = { table, all: squads.map((l) => labelPlayers(l.map((span) => ({ span, slot: span.primaryPosition })), () => false)) as [Player[], Player[]], trips, takes: new Map(), done: [] };
  const now = coached, whole = (i: number) => `${keys[i]}|${stretches[i].cut ?? ''}`;
  let same = 0;
  while (same < keys.length && now.done[same]?.key === whole(same)) same++;
  if (same === keys.length) return now.done[same - 1].game;
  now.done.length = same;
  const rosterOf = (side: GameSide, five: Lineup): GameRoster => {
    const men = STARTER_SLOTS.map((slot) => now.all[side].find((p) => p.span.id === five[slot]!.id)!);
    return { players: now.all[side], slotMinutes: Object.fromEntries(STARTER_SLOTS.map((slot, i) => [slot, [{ player: men[i], minutes: 48 }]])) as GameRoster['slotMinutes'], starters: five };
  };
  for (let i = same; i < stretches.length; i++) {
    const { fives, orders, until, cut } = stretches[i], rosters: [GameRoster, GameRoster] = [rosterOf(0, fives[0]), rosterOf(1, fives[1])], pair = `${fives.map(idsOf).join('|')}|${trips}|${edge}${orders[0].focus ? '*' : ''}`;
    const margin = headToHeadMargin(fives[0], fives[1]) + edge, start = i ? now.done[i - 1].game.waiting!.trip : 0;
    let nudge = nudges.get(pair);
    if (nudge === undefined) nudges.set(pair, (nudge = prepareRosters([plain(fives[0]), plain(fives[1])], (margin * NUDGE_TRIPS) / trips, false, 48, undefined, NUDGE_TRIPS, orders[0].focus ? USUAL_FOCUS : USUAL).nudge));
    const part: PreparedGame = { rosters, setup: gameSetup(rosters, false, 48, undefined, trips, orders), nudge, margin }, parts = [...now.done.map((d) => d.part), part], starts = [...now.done.map((d) => d.start), start], takes = now.done.map((d) => d.take);
    const over = (at: Waiting, lead: number) => {
      if (typeof until === 'object') return at.quarter >= 4 || trips * (1 - at.left / GAME_SECONDS) >= until.trip - 1e-6;
      const extra = at.quarter >= 4 && at.left >= OVERTIME_SECONDS;
      return until === 'next' || extra || (until === 'close' && at.quarter >= 3 && at.left <= LAST.seconds && Math.abs(lead) <= LAST.close);
    };
    const play = (take: number, record: boolean, wait: Called['wait']) => playPrepared(parts[0], seed, record, undefined, { parts, takes: [...takes, take], starts, wait, ...(orders[0].focus ? { even: FOCUS.even } : {}) });
    // Five rolls, and the middle one counts, as in The Run with its three: a good call shows more often than luck. At the end every trip has one roll.
    const name = `${now.done.map((d) => d.key).join('/')}/${keys[i]}`;
    let take = until === 'next' || orders[0].focus ? 0 : now.takes.get(name);
    if (take === undefined) {
      take = [0, 1, 2, 3, 4].map((roll) => ({ roll, d: play(roll, false, over).final })).sort((x, y) => x.d[0] - x.d[1] - (y.d[0] - y.d[1]))[2].roll;
      now.takes.set(name, take);
    }
    now.done.push({ key: whole(i), part, start, take, game: play(take, true, cut === undefined ? over : (at) => at.trip >= cut) });
  }
  return now.done[now.done.length - 1].game;
}
