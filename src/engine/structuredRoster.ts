import { computeDefensiveTalent } from './defensiveTalent';
import { pb2PeakSpan } from './pb2Peak';
import { pairRotation } from './rotation';
import { computeOffensiveTalent } from './talent';
import { envVar } from './env';
import { STRUCT_BACKUPS, GLUE_SLOTS } from './rosterConstants';
import { rankMinutes } from './rotation';
import type { PlayerSpan, Position } from '../data/schema';
import { displayTierForSpan, effectiveTalent, tierContextFor } from './grades';
import { spanOptionsFor } from './spanOptimizer';
import { positionCompetenceScore as rawCompetence } from './positionCompetence';
import { positionFitMultiplier } from './positions';
/** Competence at a spot, zero where the game's position rules forbid it (2026-11-06: no wing at PG). */
const positionCompetenceScore = (p: PlayerSpan, slot: Position) => (positionFitMultiplier(p, slot) > 0 ? rawCompetence(p, slot) : 0);
import { normalizePlayerName } from '../data/schema';
import { STARTER_SLOTS, isRealPositionFit } from './positions';
import { computeSpacing } from './spacing';
import { midrangeGravitySpacing, PRE_ZONE_MIDRANGE_SHARE } from './midrangeGravity';
import { preZoneShootingSkill } from './preZoneShooting';
import starterShareData from '../data/starterShare.json';
import type { Rotation } from './types';
import { capBenchMinutes, ROT_WEAK_MAX } from './rotation';

/**
 * 2026-11-05, the user's test draft ("każdy ma być na swojej pozycji, oprócz ławkowiczów którzy mogą
 * grać PG/SG / SG/SF / SF/PF [, PF/C]. 8 man rotation + salary glue"): a strict roster shape.
 *  - five starters, each at his own (primary) position;
 *  - three rotation backups, each playing one adjacent pair (his primary plus a second position he
 *    really plays, competence `STRUCTURE.comboScore`+) or his own position alone, together covering
 *    all five positions;
 *  - one salary glue: `STRUCTURE.glueFga` shots at most, no minutes.
 * The rotation follows: starters `STRUCTURE.starterMinutes`, backups only in their pair.
 */
// comboScore FULL_SCORE → 0.7 (2026-11-05, the user's round-3 notes: "Beverley PG / SG", "Chalmers
// na SG 6'", "Kevin na SG" — a backup point guard covers the two, competence 0.74 there).
// 2026-12-03 (`AI_GLUE_FGA`, measurement; the user: "120 + 9 gracz grywalny?"): the ninth man's FGA ceiling.
export const STRUCTURE = { comboScore: 0.7, glueFga: Number(envVar('AI_GLUE_FGA') ?? '6'), starterMinutes: 36, minRotationTal: 55, minBackupTal: 0 };
export const BACKUP_PAIRS: [Position, Position][] = [
  ['PG', 'SG'],
  ['SG', 'SF'],
  ['SF', 'PF'],
  ['PF', 'C'],
];

export interface StructuredRoster {
  starters: Partial<Record<Position, PlayerSpan>>;
  backups: { player: PlayerSpan; pair: [Position, Position] }[];
  glue: PlayerSpan[];
  problems: string[];
  /** A listed starter who also covers the next spot (`SLIDING_STARTERS`), if the roster uses one. */
  slider?: { player: PlayerSpan; covers: Position };
}

/**
 * 2026-11-05, the user ("Jeśli w składzie jest np KD, to KD może być tym SF/PF ... BARDZO
 * DELIKATNIE"; the list approved by the user): starters who also cover the spot next to theirs, in
 * windows where they really play it (competence `SLIDE.minScore`+). One a team at most. He plays
 * `SLIDE.ownMinutes` at home and `SLIDE.slideMinutes` there, that spot's starter
 * `SLIDE.coveredStarterMinutes`; the spot counts as covered, his own still needs a backup.
 */
const SLIDING_STARTERS: Record<string, Position> = Object.fromEntries(
  (
    [
      ['LeBron James', 'SF'],
      ['Kevin Durant', 'SF'],
      ['Tracy McGrady', 'SF'],
      ['Larry Bird', 'PF'],
      ['Tim Duncan', 'PF'],
      ['Victor Wembanyama', 'PF'],
      ['James Harden', 'SG'],
      ['Shai Gilgeous-Alexander', 'SG'],
      ['Luka Doncic', 'SG'],
      ['Jerry West', 'SG'],
      ['Jimmy Butler', 'SG'],
      ['Anfernee Hardaway', 'SG'],
      ['Anthony Davis', 'C'],
    ] as [string, Position][]
  ).map(([name, slot]) => [normalizePlayerName(name), slot]),
);
const SLIDE = { minScore: 0.9, ownMinutes: 32, slideMinutes: 8, coveredStarterMinutes: 40 };

function slidersFor(starters: Partial<Record<Position, PlayerSpan>>): { player: PlayerSpan; covers: Position }[] {
  const out: { player: PlayerSpan; covers: Position }[] = [];
  for (const slot of STARTER_SLOTS) {
    const p = starters[slot];
    if (!p) continue;
    const covers = SLIDING_STARTERS[normalizePlayerName(p.playerName)];
    if (!covers || covers === slot || !starters[covers]) continue;
    if (positionCompetenceScore(p, covers) < SLIDE.minScore) continue;
    out.push({ player: p, covers });
  }
  return out;
}

/**
 * Bench positions the user corrected on review, used by the bench reading only (2026-11-05: "Boucher
 * zła pozycja, powinien być PF/C"; "Hart zamiast SG/SF może być SF/PF"). Kept out of the pool data:
 * there they reshuffle the classic drafts and trip `testRotationInvariants` on an unrelated case.
 */
const BENCH_POSITIONS: Record<string, { primary?: Position; competence?: Partial<Record<Position, number>> }> = {
  'chris boucher': { primary: 'PF', competence: { C: 0.95, SF: 0 } },
  'josh hart': { competence: { PF: 0.75 } },
};
function benchPrimary(p: PlayerSpan): Position {
  return BENCH_POSITIONS[normalizePlayerName(p.playerName)]?.primary ?? p.primaryPosition;
}
function benchCompetence(p: PlayerSpan, slot: Position): number {
  return BENCH_POSITIONS[normalizePlayerName(p.playerName)]?.competence?.[slot] ?? positionCompetenceScore(p, slot);
}

/** The pairs a player can back up: his primary in the pair, the other one played for real. */
const pairsMemo = new Map<string, [Position, Position][]>();
export function pairsFor(p: PlayerSpan): [Position, Position][] {
  let hit = pairsMemo.get(p.id);
  if (!hit) {
    hit = pairsForUncached(p);
    pairsMemo.set(p.id, hit);
  }
  return hit;
}
function pairsForUncached(p: PlayerSpan): [Position, Position][] {
  const primary = benchPrimary(p);
  return BACKUP_PAIRS.filter(([a, b]) => {
    if (primary === a) return benchCompetence(p, b) >= STRUCTURE.comboScore;
    if (primary === b) return benchCompetence(p, a) >= STRUCTURE.comboScore;
    return false;
  });
}

/**
 * What a backup can cover: any pair he plays, or his own position alone (2026-11-05, the user: "drużyna
 * może wybrać PG/SG ; SF/PF ; C" or "PG ; SG/SF ; PF/C" — the three together still cover all five).
 */
const backupOptionsMemo = new Map<string, [Position, Position][]>();
export function backupOptions(p: PlayerSpan): [Position, Position][] {
  let hit = backupOptionsMemo.get(p.id);
  if (!hit) {
    hit = backupOptionsUncached(p);
    backupOptionsMemo.set(p.id, hit);
  }
  return hit;
}
function backupOptionsUncached(p: PlayerSpan): [Position, Position][] {
  // Under `STRUCTURE.minBackupTal` he is glue at best (Caldwell Jones 1988-90, 27, as a C backup).
  // Lower than the draft board's floor (`minRotationTal`): a late 50-54 backup beats an uncovered spot.
  // Off (0) for now: with it 3 of 64 CPU teams were left with a spot uncovered late in the draft —
  // the feasibility check's shot budget does not reach the path those picks take. To revisit.
  if (effectiveTalent(p) < STRUCTURE.minBackupTal) return [];
  // A single can be any spot of a pair he plays (LaFrentz at C only, Hayes at C only: the user's
  // "Royce SF/PF / LaFrentz C").
  const pairs = pairsFor(p);
  const singles = [...new Set([benchPrimary(p), ...pairs.flat()])].map((slot): [Position, Position] => [slot, slot]);
  const all: [Position, Position][] = [...pairs, ...singles];
  return playsGuard(p) ? all : all.filter((pair) => !pair.some(isGuardSpot));
}

/**
 * 2026-11-05, the user ("Non shooterzy na pozycjach 1-2 psują immersję, w obecnej lidze taki guard by
 * nie grał"; the strict, modern reading chosen — an era-fair one for pre-1990 windows is for later):
 * minutes at the point or the two need a shooter, spacing `GUARD_SHOOTING.minSpacing`+, unless he is a
 * star (`GUARD_SHOOTING.starTal`+: Jordan 1987-89, Isiah, Westbrook).
 */
// starTal 85 → 75 (the user, on Penny 1998-00 at TAL 78: "2 do 75 tal").
const GUARD_SHOOTING = { minSpacing: 25, starTal: 75 };
/** Guards who never get the TAL pass (the user: "Alvin wyłącz ręcznie"). */
const GUARD_SHOOTING_NO_PASS = new Set(['Alvin Robertson'].map(normalizePlayerName));
const isGuardSpot = (slot: Position) => slot === 'PG' || slot === 'SG';
const spacingMemo = new Map<string, number>();
export function playsGuard(p: PlayerSpan): boolean {
  if (effectiveTalent(p) >= GUARD_SHOOTING.starTal && !GUARD_SHOOTING_NO_PASS.has(normalizePlayerName(p.playerName))) return true;
  let v = spacingMemo.get(p.id);
  if (v === undefined) {
    v = computeSpacing(p);
    spacingMemo.set(p.id, v);
  }
  return v >= GUARD_SHOOTING.minSpacing;
}

/**
 * A big who is some threat away from the rim: a three (`computeSpacing` `BIG_THREAT.spacing`+) or a
 * midrange jumper (`midrangeGravitySpacing` from the shot zones, 1996-97 on, or the hand-set pre-zone
 * skill at `PRE_ZONE_MIDRANGE_SHARE`) of `BIG_THREAT.midrange`+. Duncan 2001-03 reads 20, Mourning
 * 26, Hakeem 38; Shaq, Ben Wallace, Gobert, Howard, Rodman 0.
 */
const BIG_THREAT = { spacing: 25, midrange: 20 };
const bigThreatMemo = new Map<string, boolean>();
export function bigThreat(p: PlayerSpan): boolean {
  let hit = bigThreatMemo.get(p.id);
  if (hit === undefined) {
    const mid = Math.max(midrangeGravitySpacing(p), (preZoneShootingSkill(p) ?? 0) * PRE_ZONE_MIDRANGE_SHARE);
    hit = computeSpacing(p) >= BIG_THREAT.spacing || mid >= BIG_THREAT.midrange;
    bigThreatMemo.set(p.id, hit);
  }
  return hit;
}

/**
 * 2026-11-05, the user ("czy gracz IRL był starterem czy raczej ławkowiczem ... Caruso raczej wchodził
 * z ławki"): a window whose player started under `IRL_ROLE.benchBelow` of his games (games started
 * on record from 1981-82; `starterShare.json`, scripts/buildStarterShare.ts) starts here only as a
 * star (STRUCTURE_STAR_TAL+); the reading starts the next natural first. Caruso 2019-21 7%, Lou
 * Williams 2017-19 13%; Manu 2006-08 40% and Crawford 2008-10 45% pass.
 */
const IRL_ROLE = { benchBelow: 0.3 };
const OFFPOS = { on: true, share: 0.5, otherShare: 0.8, fit: 0.95 };
const IRL = starterShareData as unknown as Record<string, [number, number]>;
export function starterShareIrl(p: PlayerSpan): number | undefined {
  const share = IRL[`${normalizePlayerName(p.playerName)}|${p.spanLabel}`]?.[0];
  return share === undefined || share < 0 ? undefined : share;
}
/** Minutes a game in real life, when under 36 (from 1973-74); undefined for full-time starters. */
function minutesIrl(p: PlayerSpan): number | undefined {
  return IRL[`${normalizePlayerName(p.playerName)}|${p.spanLabel}`]?.[1];
}
export function startedIrl(p: PlayerSpan): boolean {
  const share = starterShareIrl(p);
  return share === undefined || share >= IRL_ROLE.benchBelow || effectiveTalent(p) >= STRUCTURE_STAR_TAL;
}

/** A star never comes off the bench (the user: "KD czy Nash z ławki nieakceptowalne"). */
export const STRUCTURE_STAR_TAL = 82;

/**
 * The structured reading of a roster, and what breaks it. The starter at each slot is always the
 * best player (TAL) whose own position it is — never a lesser one picked so the bench fits (the
 * first reading started Michael Cooper over Michael Jordan to keep Cooper off the glue spot); the
 * rest is split into backups and glue as well as it can be.
 */
// The same rosters are read many times a pick (score, cost, feasibility, filters): memoized by ids.
const structureMemo = new Map<string, StructuredRoster>();
/**
 * 2026-12-02 (`AI_PRIME`, measurement; the user: "wchodzą do S5 w all-time post prime gracze" — Mullin 1996-98, Hawkins
 * 1996-98, Baron Davis 1999-01, McAdoo 1972-74 starting): a window more than `AI_PRIME` TAL under the player's own best
 * starts only when no window of his prime is there for the spot; the CPU does not draft one to start (aiDrafter.ts).
 */
export const AI_PRIME = Number(envVar('AI_PRIME') ?? '6');
const peakCache = new Map<string, number>();
/**
 * 2026-12-02 (`AI_MIN_O` / `AI_MIN_O_DEF`, measurement; the user: Caruso starting, "minimalny o-tal też potrzebny"): an O-TAL
 * under `AI_MIN_O` starts for the CPU like an off-prime window — only with no one else there — unless his D-TAL is
 * `AI_MIN_O_DEF`+ (Mutombo, Russell, Gobert).
 */
export const AI_MIN_O = Number(envVar('AI_MIN_O') ?? '0');
/** Per position (`AI_MIN_O_POS`, e.g. "PG:60,SG:52,SF:52,PF:55,C:45"; the user: "O-TAL zależne od pozycji", "PF 55"). */
const AI_MIN_O_POS: Partial<Record<Position, number>> = Object.fromEntries((envVar('AI_MIN_O_POS') ?? 'PG:60,SG:55,SF:55,PF:55,C:50').split(',').filter(Boolean).map((x) => { const [k, v] = x.split(':'); return [k, Number(v)]; }));
const AI_MIN_TAL = Number(envVar('AI_MIN_TAL') ?? '76');
export const AI_MIN_O_ON = AI_MIN_O > 0 || Object.keys(AI_MIN_O_POS).length > 0 || AI_MIN_TAL > 0;
const AI_MIN_O_DEF = Number(envVar('AI_MIN_O_DEF') ?? '92');
export function isNoStartWindow(span: PlayerSpan): boolean {
  // 2026-12-02 (`AI_MIN_TAL`; the user: Horry 2001-03, TAL 73, starting for a contender): a starter's TAL floor too.
  if (AI_MIN_TAL && effectiveTalent(span) < AI_MIN_TAL && computeDefensiveTalent(span) < AI_MIN_O_DEF) return true;
  const minO = AI_MIN_O_POS[span.primaryPosition] ?? AI_MIN_O;
  if (minO && computeOffensiveTalent(span) < minO && computeDefensiveTalent(span) < AI_MIN_O_DEF) return true;
  return isOffPrimeWindow(span);
}
export function isOffPrimeWindow(span: PlayerSpan): boolean {
  if (!AI_PRIME) return false;
  // 2026-12-22 (Stockton i Gus Williams nigdy niewybierani w trybie „tylko szczyt”): szczyt wg 2.0 jest szczytem z definicji.
  if (pb2PeakSpan(span.playerName)?.id === span.id) return false;
  let peak = peakCache.get(span.playerName);
  if (peak === undefined) { peak = Math.max(effectiveTalent(span), ...spanOptionsFor(span.playerName).map(effectiveTalent)); peakCache.set(span.playerName, peak); }
  return effectiveTalent(span) < peak - AI_PRIME;
}

export function readStructure(roster: PlayerSpan[]): StructuredRoster {
  const key = roster.map((p) => p.id).sort().join(',');
  const hit = structureMemo.get(key);
  if (hit) return hit;
  const result = readStructureUncached(roster);
  if (structureMemo.size >= 20000) structureMemo.clear();
  structureMemo.set(key, result);
  return result;
}
function readStructureUncached(roster: PlayerSpan[]): StructuredRoster {
  const starters: Partial<Record<Position, PlayerSpan>> = {};
  const shooterIssues: string[] = [];
  for (const slot of STARTER_SLOTS) {
    const naturals = roster.filter((p) => p.primaryPosition === slot).sort((a, b) => Number(isNoStartWindow(a)) - Number(isNoStartWindow(b)) || effectiveTalent(b) - effectiveTalent(a));
    const shoots = (p: PlayerSpan) => !isGuardSpot(slot) || playsGuard(p);
    const best = naturals.find((p) => shoots(p) && startedIrl(p)) ?? naturals.find(shoots) ?? naturals[0];
    if (best) starters[slot] = best;
    if (best && !shoots(best)) shooterIssues.push(`non-shooter ${best.playerName} starts at ${slot}`);
    if (best && !startedIrl(best)) shooterIssues.push(`${best.playerName} came off the bench in real life (${Math.round(starterShareIrl(best)! * 100)}% starts)`);
  }
  // 2026-11-25 (the user: Horry 2001-03 — 30% starts, O 46 — starting PF on the top team; "nie był
  // starterem irl, tylko impact graczem na kilkanaście minut"): a natural starter who started under
  // `OFFPOS.share` of his real games gives the spot to a better player from another position who
  // plays it (fit `OFFPOS.fit`+), started `OFFPOS.otherShare`+ in real life and starts nowhere else.
  if (OFFPOS.on) for (const slot of STARTER_SLOTS) {
    const cur = starters[slot];
    const share = cur ? starterShareIrl(cur) : undefined;
    if (cur && (share === undefined || share >= OFFPOS.share || effectiveTalent(cur) >= STRUCTURE_STAR_TAL)) continue;
    const taken = new Set(Object.values(starters).map((p) => p!.id));
    const alt = roster
      .filter((p) => !taken.has(p.id) && p.primaryPosition !== slot && positionFitMultiplier(p, slot) >= OFFPOS.fit && (starterShareIrl(p) ?? 1) >= OFFPOS.otherShare && (!cur || effectiveTalent(p) > effectiveTalent(cur)))
      .sort((a, b) => effectiveTalent(b) - effectiveTalent(a))[0];
    if (alt) starters[slot] = alt;
  }
  const used = new Set(Object.values(starters).map((p) => p!.id));
  const rest = roster.filter((p) => !used.has(p.id));
  // With a listed sliding starter, the reading tries him covering his second spot, and keeps it only
  // when it mends something.
  let best = bestBench(starters, rest, []);
  for (const slider of slidersFor(starters)) {
    const withSlider = bestBench(starters, rest, [slider.covers]);
    if (withSlider.problems.length < best.problems.length) best = { ...withSlider, slider };
  }
  // 2026-11-05, the user ("Jeśli gra dwóch bigs bez rzutu, chociaż jeden z nich powinien być
  // jakimkolwiek zagrożeniem z mid-range"): the starting four and five are not both non-threats.
  const four = starters.PF;
  const five = starters.C;
  if (four && five && !bigThreat(four) && !bigThreat(five)) shooterIssues.push(`non-shooting bigs ${four.playerName} + ${five.playerName}: neither a midrange threat`);
  const benchStars = [...best.backups.map((b) => b.player), ...best.glue].filter((p) => effectiveTalent(p) >= STRUCTURE_STAR_TAL);
  return { ...best, problems: [...shooterIssues, ...benchStars.map((p) => `star ${p.playerName} off the bench`), ...best.problems] };
}

const BENCH_READING = { centreAtFour: 0.8 };

function bestBench(starters: Partial<Record<Position, PlayerSpan>>, rest: PlayerSpan[], preCovered: Position[]): StructuredRoster {
  const problems: string[] = [];
  for (const slot of STARTER_SLOTS) if (!starters[slot]) problems.push(`no natural ${slot} to start`);
  // Up to three backups with a pair each, covering every position; the rest are glue.
  type Bench = { backups: { player: PlayerSpan; pair: [Position, Position] }[]; uncovered: Position[]; tal: number; key: number[] };
  const holder: { best: Bench | null } = { best: null };
  const options = rest.map((p) => ({ p, pairs: backupOptions(p) }));
  const dearTotal = rest.filter((p) => p.fga > STRUCTURE.glueFga).length;
  const search = (i: number, chosen: { player: PlayerSpan; pair: [Position, Position] }[]) => {
    if (chosen.length === STRUCT_BACKUPS || i === options.length) {
      const covered = new Set([...preCovered, ...chosen.flatMap((b) => b.pair)]);
      const uncovered = STARTER_SLOTS.filter((slot) => !covered.has(slot));
      const t = chosen.reduce((sum, b) => sum + effectiveTalent(b.player), 0);
      // A cheap glue beats a dear one at equal coverage: the reading never leaves Brent Barry
      // (8 FGA) as glue while a 3-shot player plays his backup minutes.
      // (2026-12-10, speed: counted once per bench, less the chosen — the same number as filtering `rest` at every leaf.)
      const dearGlue = dearTotal - chosen.filter((c) => c.player.fga > STRUCTURE.glueFga).length;
      // 2026-11-05, the user's notes on round 3 ("Prince przejmuje minuty Collisiona na PF", "Dort
      // full SG bez McMillana", "Tucker full PF bez Jaylina"): every spot has one backup, never two
      // splitting it 6/6; among such splits the better backups take the bigger share (TAL per spot).
      const shared = STARTER_SLOTS.reduce((sum, slot) => sum + Math.max(0, chosen.filter((c) => c.pair.includes(slot)).length - 1), 0);
      // A centre's minutes at the four count `BENCH_READING.centreAtFour` (the user: "z ławki
      // najważniejszy Guard, później SF/PF i na końcu C"; "Hart ... SF/PF" over Splitter at PF).
      const weighted = chosen.reduce(
        (sum, c) => sum + effectiveTalent(c.player) * [...new Set(c.pair)].reduce((w, slot) => w + (slot === 'PF' && benchPrimary(c.player) === 'C' ? BENCH_READING.centreAtFour : 1), 0),
        0,
      );
      const b = holder.best;
      const unmatched = ownBackupGaps(chosen);
      const key = [uncovered.length, unmatched, -chosen.length, dearGlue, shared, -weighted, -t];
      const first = b ? key.findIndex((v, i) => v !== b.key[i]) : -1;
      const better = !b || (first >= 0 && key[first] < b.key[first]);
      if (better) holder.best = { backups: [...chosen], uncovered, tal: t, key };
      if (chosen.length === STRUCT_BACKUPS || i === options.length) return;
    }
    search(i + 1, chosen);
    for (const pair of options[i].pairs) search(i + 1, [...chosen, { player: options[i].p, pair }]);
  };
  search(0, []);
  const picked: Bench = holder.best ?? { backups: [], uncovered: [...STARTER_SLOTS], tal: 0, key: [] };
  if (picked.backups.length < STRUCT_BACKUPS) problems.push(`${STRUCT_BACKUPS - picked.backups.length} backup(s) short: no combo player for an open pair`);
  for (const slot of picked.uncovered) problems.push(`no backup covers ${slot}`);
  const gaps = ownBackupGaps(picked.backups);
  if (gaps > 0 && picked.uncovered.length === 0) problems.push(`${gaps} position(s) without a backup of their own`);
  const backupIds = new Set(picked.backups.map((b) => b.player.id));
  const glue = rest.filter((p) => !backupIds.has(p.id));
  for (const g of glue) if (g.fga > STRUCTURE.glueFga) problems.push(`glue ${g.playerName} costs ${g.fga.toFixed(1)} FGA (> ${STRUCTURE.glueFga}) for no minutes`);
  return { starters, backups: picked.backups, glue, problems };
}

const ROT_STAR_MIN = STRUCTURE.starterMinutes;
const ROT_START_MIN = STRUCTURE.starterMinutes;
const BACKUP_SHIFT = { margin: 5, minutes: 10, max: 28, fit: 0.8 };
const ROT_NINTH = 60;
const NINTH_MINUTES = 10;
const QUALITY_SHIFT = { margin: 5, minutes: 6, starterFloor: 30, backupMax: 30 };
// 2026-11-06, the user ("nie może być czegoś takiego jak 'no one else here'", then "GOAT 42, legend
// 40"): nobody plays 48.
const TIER_MINUTES = { goat: 42, legend: 40, high: 38, rest: 36 };
const tierCapMemo = new Map<string, number>();
function tierMinutesCap(p: PlayerSpan): number {
  let cap = tierCapMemo.get(p.id);
  if (cap === undefined) {
    const tier = displayTierForSpan(tierContextFor(p));
    cap = tier === 'GOAT' ? TIER_MINUTES.goat : tier === 'Legend' ? TIER_MINUTES.legend : tier === 'MVP' || tier === 'All-NBA' ? TIER_MINUTES.high : TIER_MINUTES.rest;
    tierCapMemo.set(p.id, cap);
  }
  return cap;
}
const IRL_MINUTES = { margin: 2, starterFloor: 24, backupDefault: 30, minStint: 4 };
const BACKUP_QUALITY = { margin: 4 };
const QUALITY_SLIDE = { starMinutesEach: 18, bigGap: 12, bigHomeMinutes: 12 };

/** The 8-man rotation of a structured roster: starters at home, backups only in their pair. */
export function structuredRotation(roster: PlayerSpan[]): Rotation {
  const pairs = pairRotation(roster); if (pairs) return pairs;
  const s = readStructure(roster);
  const slots = Object.fromEntries(STARTER_SLOTS.map((slot) => [slot, [] as { playerId: string; minutes: number }[]])) as Rotation['slots'];
  const left = new Map<Position, number>(STARTER_SLOTS.map((slot) => [slot, 48]));
  for (const slot of STARTER_SLOTS) {
    const p = s.starters[slot];
    if (!p) continue;
    // 2026-11-20 (the user: reserves at 24-29 minutes; "sprawdź minuty"): `ROT_STAR_MIN` for a star
    // starter (STRUCTURE_STAR_TAL+), `ROT_START_MIN` for the rest — both 36 by default.
    const m = effectiveTalent(p) >= STRUCTURE_STAR_TAL ? ROT_STAR_MIN : ROT_START_MIN;
    slots[slot].push({ playerId: p.id, minutes: m });
    left.set(slot, 48 - m);
  }
  if (s.slider) {
    // The slider: fewer minutes at home, a stretch at the spot he covers beside that spot's starter.
    const home = s.slider.player.primaryPosition;
    const there = s.slider.covers;
    // The covered starter within his tier's minutes (Jokić, an MVP, 38 not 40); the slider takes
    // the rest of that spot, and plays that much less at home (within his own tier's minutes too).
    const coveredStarter = slots[there][0] ? roster.find((p) => p.id === slots[there][0].playerId) : undefined;
    const covered = coveredStarter ? Math.min(SLIDE.coveredStarterMinutes, tierMinutesCap(coveredStarter)) : SLIDE.coveredStarterMinutes;
    const slide = 48 - covered;
    const own = Math.min(SLIDE.ownMinutes, tierMinutesCap(s.slider.player) - slide);
    slots[home][0] = { ...slots[home][0], minutes: own };
    left.set(home, 48 - own);
    slots[there][0] = { ...slots[there][0], minutes: covered };
    slots[there].push({ playerId: s.slider.player.id, minutes: slide });
    left.set(there, 0);
  }
  // Slots one backup covers alone take him first; shared ones split evenly between their backups.
  const minutesOf = new Map<string, number>();
  const coverers = (slot: Position) => s.backups.filter((b) => b.pair.includes(slot));
  const order = [...STARTER_SLOTS].sort((a, b) => coverers(a).length - coverers(b).length);
  for (const slot of order) {
    const who = coverers(slot);
    if (who.length === 0) continue;
    const need = left.get(slot)!;
    const share = Math.floor(need / who.length);
    who.forEach((b, i) => {
      const m = i === who.length - 1 ? need - share * (who.length - 1) : share;
      if (m <= 0) return;
      slots[slot].push({ playerId: b.player.id, minutes: m });
      minutesOf.set(b.player.id, (minutesOf.get(b.player.id) ?? 0) + m);
    });
    left.set(slot, 0);
  }
  // 2026-11-05, the user (Tucson: "Obok Luki Porter mógłby być starting 5 — Porter 30 / Luka 18,
  // Luka 18 / Cooper 30"): a listed sliding starter whose own backup is clearly better than the
  // starter beside him splits his minutes between the two spots (`QUALITY_SLIDE`), and the backup
  // takes his spot. Only when the backup plays just those two spots and nobody else backs them up.
  if (!s.slider) {
    for (const slot of STARTER_SLOTS) {
      const star = s.starters[slot];
      const there = star ? SLIDING_STARTERS[normalizePlayerName(star.playerName)] : undefined;
      if (!star || !there || there === slot) continue;
      const beside = s.starters[there];
      if (!beside || effectiveTalent(beside) >= STRUCTURE_STAR_TAL || positionCompetenceScore(star, there) < SLIDE.minScore) continue;
      const mine = s.backups.filter((b) => b.pair.includes(slot) || b.pair.includes(there));
      if (mine.length !== 1 || !mine[0].pair.every((x) => x === slot || x === there)) continue;
      const b = mine[0].player;
      const gap = effectiveTalent(b) - effectiveTalent(beside);
      if (gap < QUALITY_SHIFT.margin) continue;
      // A far better backup (`QUALITY_SLIDE.bigGap`+; West–Nash beside Wesley Person, the user: "Lepiej
      // prawda" for Nash 36 / West 12, West 24 / Person 24) moves the star over for good.
      const big = gap >= QUALITY_SLIDE.bigGap;
      const home = big ? QUALITY_SLIDE.bigHomeMinutes : QUALITY_SLIDE.starMinutesEach;
      const away = STRUCTURE.starterMinutes - home;
      slots[slot] = [
        { playerId: star.id, minutes: home },
        { playerId: b.id, minutes: 48 - home },
      ];
      slots[there] = [
        { playerId: beside.id, minutes: 48 - away },
        { playerId: star.id, minutes: away },
      ];
      break;
    }
  }
  // 2026-11-05, the user's round-3/4 notes (Detroit: "Green 30 / Porter 18"; Tucson: Porter beside
  // Luka, Cooper 30): a backup clearly better than a starter (`QUALITY_SHIFT.margin` TAL+) takes
  // `QUALITY_SHIFT.minutes` of that starter's minutes, the starter keeping `QUALITY_SHIFT.starterFloor`
  // and the backup at most `QUALITY_SHIFT.backupMax` in all. Stars (STRUCTURE_STAR_TAL+) keep theirs.
  const sliderId = s.slider?.player.id;
  const shifts = s.backups
    .flatMap((b) =>
      [...new Set(b.pair)].map((slot) => {
        const starter = s.starters[slot];
        const gap = starter ? effectiveTalent(b.player) - effectiveTalent(starter) : 0;
        return { b, slot, starter, gap };
      }),
    )
    .filter((x) => x.starter && x.starter.id !== sliderId && x.gap >= QUALITY_SHIFT.margin && effectiveTalent(x.starter) < STRUCTURE_STAR_TAL)
    .sort((a, b) => b.gap - a.gap);
  for (const { b, slot, starter } of shifts) {
    const row = slots[slot].find((r) => r.playerId === starter!.id);
    const mine = slots[slot].find((r) => r.playerId === b.player.id);
    if (!row || !mine) continue;
    const total = STARTER_SLOTS.reduce((sum, x) => sum + (slots[x].find((r) => r.playerId === b.player.id)?.minutes ?? 0), 0);
    const move = Math.min(QUALITY_SHIFT.minutes, row.minutes - QUALITY_SHIFT.starterFloor, QUALITY_SHIFT.backupMax - total);
    if (move <= 0) continue;
    row.minutes -= move;
    mine.minutes += move;
  }
  // 2026-11-05, the user (Caruso's real minutes: "można pomyśleć w tym kierunku"): a starter plays no
  // more than he did in real life plus `IRL_MINUTES.margin` (never under `IRL_MINUTES.starterFloor`);
  // the rest goes to that spot's backup while he stays within his own real minutes (or 30).
  const totalOf = (id: string) => STARTER_SLOTS.reduce((sum, x) => sum + slots[x].filter((r) => r.playerId === id).reduce((a, r) => a + r.minutes, 0), 0);
  for (const slot of STARTER_SLOTS) {
    const starter = s.starters[slot];
    const real = starter ? minutesIrl(starter) : undefined;
    if (!starter || real === undefined) continue;
    const row = slots[slot].find((r) => r.playerId === starter.id);
    const backupRow = slots[slot].find((r) => r.playerId !== starter.id);
    if (!row || !backupRow) continue;
    const cap = Math.max(IRL_MINUTES.starterFloor, Math.round(real + IRL_MINUTES.margin));
    const backup = roster.find((p) => p.id === backupRow.playerId)!;
    const backupReal = minutesIrl(backup);
    const backupCap = backupReal === undefined ? IRL_MINUTES.backupDefault : Math.max(IRL_MINUTES.backupDefault, Math.round(backupReal + IRL_MINUTES.margin));
    const move = Math.min(row.minutes - cap, backupCap - totalOf(backup.id));
    if (move <= 0) continue;
    row.minutes -= move;
    backupRow.minutes += move;
  }
  // 2026-11-06, the user (Shreveport: Bosh 12 minutes at C, Horry 20 at PF — "dlaczego nie więcej
  // Bosh?"): within a spot, a backup clearly better (`BACKUP_QUALITY.margin` TAL+) who is listed
  // there takes the worse backup's minutes, up to his own room — his tier cap and his real minutes
  // (or `IRL_MINUTES.backupDefault`) plus the margin. The starter's row is untouched.
  for (const slot of STARTER_SLOTS) {
    const starterId = s.starters[slot]?.id;
    const backups = slots[slot]
      .filter((r) => r.playerId !== starterId && r.minutes > 0)
      .map((r) => ({ r, p: roster.find((q) => q.id === r.playerId)! }));
    for (const worse of backups) {
      // 2026-11-12 (the user, Fort Worth: "dlaczego Hinrich nie gra na SG"): never onto a third
      // spot — Gerald Wallace, at SF and PF, took Kirk Hinrich's SG minutes and played three.
      const spotsOf = (id: string) => STARTER_SLOTS.filter((x) => slots[x].some((r) => r.playerId === id && r.minutes > 0));
      const better = roster
        .filter((q) => q.id !== worse.p.id && q.id !== starterId && isRealPositionFit(q, slot) && effectiveTalent(q) - effectiveTalent(worse.p) >= BACKUP_QUALITY.margin)
        .filter((q) => spotsOf(q.id).length > 0 && new Set([...spotsOf(q.id), slot]).size <= 2)
        .sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
      for (const q of better) {
        if (worse.r.minutes <= 0) break;
        const real = minutesIrl(q);
        const cap = Math.min(tierMinutesCap(q), real === undefined ? IRL_MINUTES.backupDefault : Math.max(IRL_MINUTES.backupDefault, Math.round(real + IRL_MINUTES.margin)));
        const move = Math.min(worse.r.minutes, cap - totalOf(q.id));
        if (move < IRL_MINUTES.minStint && move < worse.r.minutes) continue;
        if (move <= 0) continue;
        // A sliver left behind ("1 minuta cmon") goes too, while he stays within his tier's cap.
        const rest = worse.r.minutes - move;
        const all = rest > 0 && rest < IRL_MINUTES.minStint && totalOf(q.id) + move + rest <= tierMinutesCap(q) ? move + rest : move;
        worse.r.minutes -= all;
        const row = slots[slot].find((r) => r.playerId === q.id);
        if (row) row.minutes += all;
        else slots[slot].push({ playerId: q.id, minutes: all });
      }
    }
  }
  // 2026-11-05, the user ("Gracze poniżej goat i legend nie powinni grać 40 minut, poniżej all NBA 38
  // i później all star 36"): a player over his tier's cap (`TIER_MINUTES`, the card's tier) hands
  // the rest to a teammate in the same spot who still has room under his own cap.
  for (const p of roster) {
    let excess = totalOf(p.id) - tierMinutesCap(p);
    for (const slot of STARTER_SLOTS) {
      if (excess <= 0) break;
      const mine = slots[slot].find((r) => r.playerId === p.id);
      if (!mine) continue;
      for (const other of slots[slot]) {
        if (excess <= 0 || other.playerId === p.id) continue;
        const room = tierMinutesCap(roster.find((q) => q.id === other.playerId)!) - totalOf(other.playerId);
        const move = Math.min(excess, room, mine.minutes);
        if (move <= 0) continue;
        mine.minutes -= move;
        other.minutes += move;
        excess -= move;
      }
    }
  }
  // A slot no backup covers (the structure's own error says so): its starter up to his tier's
  // minutes, then whoever plays that spot best with minutes to spare (2026-11-05, the user's
  // screenshot: OG Anunoby 48 minutes at SF), the starter only as a last resort.
  for (const slot of STARTER_SLOTS) {
    let rest = left.get(slot)!;
    if (rest <= 0 || !slots[slot][0]) continue;
    const starterRow = slots[slot][0];
    const starter = roster.find((p) => p.id === starterRow.playerId)!;
    const own = Math.max(0, Math.min(rest, tierMinutesCap(starter) - totalOf(starter.id)));
    starterRow.minutes += own;
    rest -= own;
    const helpers = roster
      .filter((p) => p.id !== starter.id && positionCompetenceScore(p, slot) > 0)
      .sort((a, b) => positionCompetenceScore(b, slot) - positionCompetenceScore(a, slot));
    const roomOf = (p: PlayerSpan) => Math.min(tierMinutesCap(p), IRL_MINUTES.backupDefault) - totalOf(p.id);
    // One helper who can take it all comes first; a split never leaves a stint under
    // `IRL_MINUTES.minStint` (the user on Danny Green's 1 minute at SF: "1 minuta cmon").
    const whole = helpers.find((p) => roomOf(p) >= rest);
    for (const p of whole ? [whole] : helpers) {
      if (rest <= 0) break;
      const take = Math.min(rest, roomOf(p));
      if (take < IRL_MINUTES.minStint) continue;
      const row = slots[slot].find((r) => r.playerId === p.id);
      if (row) row.minutes += take;
      else slots[slot].push({ playerId: p.id, minutes: take });
      rest -= take;
    }
    if (rest > 0) starterRow.minutes += rest;
  }
  // 2026-11-06, the user ("nie może być czegoś takiego jak 'no one else here'": Kawhi 48 at SF; on
  // 96 CPU teams 23 spots had nobody else and 24 players ran past 42; "nie może być na dowolnego, bo
  // wyjdą głupoty"): whoever is still past his tier's minutes hands the rest, in his own spots, to a
  // teammate listed at that spot with room — or, when none has room, one listed there shifts over
  // and a teammate listed at that player's other spot takes those minutes (Bell from SG to SF, Ward
  // to SG). Nobody plays a spot he isn't listed at.
  const roomOf = (q: PlayerSpan) => tierMinutesCap(q) - totalOf(q.id);
  const addTo = (slot: Position, id: string, m: number) => {
    const row = slots[slot].find((r) => r.playerId === id);
    if (row) row.minutes += m;
    else slots[slot].push({ playerId: id, minutes: m });
  };
  for (const p of roster) {
    let excess = totalOf(p.id) - tierMinutesCap(p);
    for (const slot of STARTER_SLOTS) {
      if (excess <= 0) break;
      const mine = slots[slot].find((r) => r.playerId === p.id);
      if (!mine || mine.minutes <= 0) continue;
      const listed = roster.filter((q) => q.id !== p.id && isRealPositionFit(q, slot));
      for (const q of [...listed].sort((a, b) => roomOf(b) - roomOf(a))) {
        if (excess <= 0 || mine.minutes <= 0) break;
        const take = Math.min(excess, mine.minutes, roomOf(q));
        if (take <= 0) continue;
        addTo(slot, q.id, take);
        mine.minutes -= take;
        excess -= take;
      }
      for (const q of listed) {
        if (excess <= 0 || mine.minutes <= 0) break;
        for (const other of STARTER_SLOTS) {
          if (excess <= 0 || other === slot) continue;
          const qRow = slots[other].find((r) => r.playerId === q.id);
          if (!qRow || qRow.minutes <= 0) continue;
          for (const r of roster.filter((x) => x.id !== p.id && x.id !== q.id && isRealPositionFit(x, other)).sort((a, b) => roomOf(b) - roomOf(a))) {
            const take = Math.min(excess, mine.minutes, qRow.minutes, roomOf(r));
            if (take <= 0) continue;
            qRow.minutes -= take;
            addTo(other, r.id, take);
            addTo(slot, q.id, take);
            mine.minutes -= take;
            excess -= take;
            if (excess <= 0) break;
          }
        }
      }
    }
  }
  // 2026-11-20 (the user: "może być 9 grywalny ławkowicz zamiast glue"): a ninth man who is a real
  // player (`ROT_NINTH` TAL+, more than glue's shots) takes up to `NINTH_MINUTES` at his own spot from
  // the backup playing most there, so a two-spot backup is not stuck at 27 minutes (0 = off).
  // 2026-11-20 (the user's draft review: Payton 81 for 12 minutes beside Nenê 77 for 27): a backup
  // clearly better (`BACKUP_SHIFT.margin` TAL+) than another takes up to `BACKUP_SHIFT.minutes` of
  // the weaker one's minutes at a spot he really plays, staying within `BACKUP_SHIFT.max` (0 = off).
  if (BACKUP_SHIFT.minutes > 0) {
    const total = (id: string) => STARTER_SLOTS.reduce((m, slot) => m + slots[slot].filter((r) => r.playerId === id).reduce((x, r) => x + r.minutes, 0), 0);
    const starterIds = new Set(STARTER_SLOTS.map((slot) => s.starters[slot]?.id));
    const bench = roster.filter((p) => !starterIds.has(p.id) && total(p.id) > 0).sort((a, b) => effectiveTalent(b) - effectiveTalent(a));
    for (const good of bench) {
      for (const weak of [...bench].reverse()) {
        if (effectiveTalent(good) - effectiveTalent(weak) < BACKUP_SHIFT.margin) break;
        for (const slot of STARTER_SLOTS) {
          const row = slots[slot].find((r) => r.playerId === weak.id && r.minutes > 0);
          if (!row || positionFitMultiplier(good, slot) < BACKUP_SHIFT.fit) continue;
          const take = Math.min(BACKUP_SHIFT.minutes, row.minutes, BACKUP_SHIFT.max - total(good.id));
          if (take <= 0) continue;
          row.minutes -= take;
          const mine = slots[slot].find((r) => r.playerId === good.id);
          if (mine) mine.minutes += take;
          else slots[slot].push({ playerId: good.id, minutes: take });
        }
      }
    }
  }
  if (ROT_NINTH > 0) {
    for (const g of s.glue) {
      if (g.fga <= STRUCTURE.glueFga || effectiveTalent(g) < ROT_NINTH) continue;
      const slot = g.primaryPosition;
      const starterId = s.starters[slot]?.id;
      const backup = slots[slot].filter((r) => r.playerId !== starterId && r.minutes > 0).sort((a, b) => b.minutes - a.minutes)[0];
      if (!backup) continue;
      const take = Math.min(NINTH_MINUTES, backup.minutes);
      backup.minutes -= take;
      slots[slot].push({ playerId: g.id, minutes: take });
    }
  }
  for (const slot of STARTER_SLOTS) slots[slot] = slots[slot].filter((r, i) => i === 0 || r.minutes > 0);
  // The bench under the shortest-playing starter and never past 30 (`benchMinutesCap`).
  capBenchMinutes(roster, slots, ROT_WEAK_MAX);
  return rankMinutes(roster, { slots });
}

/**
 * After the draft: each glue takes his cheapest window at his drafted position (the user: "ostateczny
 * wybór okna kleju na najtańszy" — Fred Hoiberg 3.6 and 4.3, Keith Bogans 3.8 had cheaper ones).
 */
export function cheapestGlueWindows(roster: PlayerSpan[]): PlayerSpan[] {
  const glue = new Set(readStructure(roster).glue.map((p) => p.id));
  return roster.map((p) => {
    if (!glue.has(p.id)) return p;
    const cheapest = spanOptionsFor(p.playerName)
      .filter((o) => o.primaryPosition === p.primaryPosition)
      .sort((a, b) => a.fga - b.fga)[0];
    return cheapest && cheapest.fga < p.fga ? cheapest : p;
  });
}

/**
 * Can a partial roster still grow into the full structure? Its own reading, then: the slots left hold
 * every role still open, the backups still to come (two positions each, at most) can cover what is
 * uncovered, and at most one player has no role (the glue). The structured test's pick check: two
 * one-position backups (Mario Chalmers, Jon Barry) left the third to cover three spots.
 */
/**
 * Shots a role still to fill needs at least (2026-11-05: with the 55-TAL rotation floor the cheapest
 * real backup costs 4-5 FGA; a team left with 2.5 could only add glue and left C or PG uncovered).
 */
const ROLE_MIN_FGA = { starter: 6, backup: 4.5, glue: 1 };
export function canStillComplete(roster: PlayerSpan[], rosterSize: number, capLeft = Infinity): boolean {
  const s = readStructure(roster);
  const left = rosterSize - roster.length;
  const missingStarters = STARTER_SLOTS.filter((slot) => !s.starters[slot]).length;
  const openBackups = STRUCT_BACKUPS - s.backups.length;
  const covered = new Set([...s.backups.flatMap((b) => b.pair), ...(s.slider ? [s.slider.covers] : [])]);
  const uncovered = STARTER_SLOTS.filter((slot) => !covered.has(slot)).length;
  const glueOpen = Math.max(0, GLUE_SLOTS - s.glue.length);
  if (s.glue.length > GLUE_SLOTS) return false;
  // A player with no role is the glue: one whose cheapest window at his position still costs more
  // than `STRUCTURE.glueFga` breaks the shape for good (Doc Rivers 1991-93, spacing 22, can't play
  // the point; even his 1994-96 costs 4.2).
  if (s.glue.some((g) => cheapestAt(g) > STRUCTURE.glueFga)) return false;
  if (missingStarters + openBackups + glueOpen > left) return false;
  if (missingStarters * ROLE_MIN_FGA.starter + openBackups * ROLE_MIN_FGA.backup + glueOpen * ROLE_MIN_FGA.glue > capLeft + 1e-9) return false;
  // Exact: the backups still to come must cover what is left with real shapes — an adjacent pair or
  // one spot each. Two open spots far apart (PG and C) need two backups, not one (Portland had one).
  const open = STARTER_SLOTS.filter((slot) => !covered.has(slot));
  return uncovered === 0 || coverable(open, openBackups);
}

const SHAPES: Position[][] = [...BACKUP_PAIRS.map((p) => [...p]), ...STARTER_SLOTS.map((slot) => [slot])];
/**
 * 2026-12-04 (`STRUCT_BACKUPS` 5; the user: "czasem wybiera np dwóch PF i centra"): with a backup for every position, each
 * slot needs a different backup of its own — the slots a maximum matching (backup → one slot of his pair) leaves open.
 * 0 below five backups (the nine-man shape covers pairs).
 */
function ownBackupGaps(backups: { pair: [Position, Position] }[]): number {
  if (STRUCT_BACKUPS < STARTER_SLOTS.length) return 0;
  const owner = new Map<Position, number>();
  const tryAssign = (i: number, seen: Set<Position>): boolean => {
    for (const slot of new Set(backups[i].pair)) {
      if (seen.has(slot)) continue;
      seen.add(slot);
      const o = owner.get(slot);
      if (o === undefined || tryAssign(o, seen)) { owner.set(slot, i); return true; }
    }
    return false;
  };
  let matched = 0;
  for (let i = 0; i < backups.length; i++) if (tryAssign(i, new Set())) matched++;
  return STARTER_SLOTS.length - matched;
}
function coverable(open: Position[], backups: number): boolean {
  if (open.length === 0) return true;
  if (backups === 0) return false;
  return SHAPES.some((shape) => shape.includes(open[0]) && coverable(open.filter((slot) => !shape.includes(slot)), backups - 1));
}

/**
 * Does adding `p` keep everyone already drafted in a playing role? A starter or backup pushed to the
 * glue spot at more than `STRUCTURE.glueFga` shots is a wasted pick (Mikal Bridges, a backup, left a
 * 6.8-FGA glue when a better wing came).
 */
export function keepsRoles(roster: PlayerSpan[], p: PlayerSpan): boolean {
  const before = new Set(readStructure(roster).glue.map((x) => x.id));
  const after = readStructure([...roster, p]).glue;
  return after.every((x) => x.id === p.id || before.has(x.id) || x.fga <= STRUCTURE.glueFga);
}

const cheapestMemo = new Map<string, number>();
function cheapestAt(p: PlayerSpan): number {
  const k = `${normalizePlayerName(p.playerName)}|${p.primaryPosition}`;
  let v = cheapestMemo.get(k);
  if (v === undefined) {
    v = Math.min(p.fga, ...spanOptionsFor(p.playerName).filter((o) => o.primaryPosition === p.primaryPosition).map((o) => o.fga));
    cheapestMemo.set(k, v);
  }
  return v;
}
