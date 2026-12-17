// 2026-12-17 (`SCORE_V2`, the user: "za dużo namieszałem reguł" — a new, simple team score beside the old one): four parts,
// each readable on its own, no adjustments on top. A rule joins only when a named roster reads wrong and the real-team judges
// agree it helps.
//
//   star power  the five's card TAL, best weighted most
//   bench       the reserves' TAL by minutes
//   offense     the five's O-TAL, best creators weighted most, minus the shooting the five lacks (one non-shooter is free,
//               a big never has to shoot unless both bigs don't)
//   defense     the best defender anchors, the other four average; the weakest perimeter defender counts half (he is hidden)
//
// O-TAL and D-TAL are the engine's own (before any named lift of the card), O past 100 at half.
import { envVar } from './env';
import type { PlayerSpan } from '../data/schema';
import type { Team } from './types';
import { effectiveTalent } from './grades';
import { computeUncappedOffensiveTalentBase } from './talent';
import { computeDefensiveTalentBase } from './defensiveTalent';
import { computeSpacing } from './spacing';
import { allAssignments, primaryStarters } from './rotation';
import { namedShiftFor } from './namedShift';
import { positionCompetenceScore } from './positionCompetence';
import { usageForSpan } from './usageLookup';
import type { Position } from '../data/schema';

const ev = (k: string, d: number) => Number(envVar(k) ?? d);
export const V2_WEIGHTS = { star: ev('V2_W_STAR', 0.4), bench: ev('V2_W_BENCH', 0.5), offense: ev('V2_W_OFF', 0.2), defense: ev('V2_W_DEF', 0.3) };
// 2026-12-17 (the user chose "B"): the AI drafts on its own weights — an all-time draft, where every team has stars and
// similar benches, turns on fit, so offense keeps the weight the real-team fit (above, for the table) takes from it.
export const V2_AI_WEIGHTS = { star: ev('V2_AI_W_STAR', 0.3), bench: ev('V2_AI_W_BENCH', 0.15), offense: ev('V2_AI_W_OFF', 0.3), defense: ev('V2_AI_W_DEF', 0.25) };
const STAR_W = [0.3, 0.25, 0.2, 0.15, 0.1];
const O_W = [0.35, 0.25, 0.2, 0.12, 0.08];
const SHOOT_BAR = 45; // spacing under this is a non-shooter
const SHOOT_COST = 0.25; // offense points per spacing point short (perimeter)
const BIG_SHOOT_COST = 0.1; // the second non-shooting big crowds the paint less than a non-shooting wing
const ANCHOR_W = Number(envVar('V2_ANCHOR') ?? '0.15');
// The five's shooting past an average five lifts the offense too (Curry's gravity on the four others), per spacing point.
const SPACE_GAIN = Number(envVar('V2_SPACE_GAIN') ?? '0.15');
const SPACE_MID = 55;
const NS_STAR_K = Number(envVar('V2_NS_STAR') ?? '1');
// 2026-12-17 (`V2_USG`, the user: the AI paired Jordan with Vince Carter, Brunson with Arenas — one ball): the five's usage past
// what one ball holds — the second-highest over 0.27, the third over 0.24, the fourth over 0.22 — costs `V2_USG` offense points per
// usage point. A window without usage data reads 0.10 + 0.010 x FGA.
const USG_K = Number(envVar('V2_USG') ?? '1');
const GUARD_USG_K = Number(envVar('V2_GUARD_USG') ?? '3');
const usg = (p: PlayerSpan) => usageForSpan(p)?.usgPct ?? 0.1 + 0.01 * p.fga;

const isBig = (p: PlayerSpan) => p.primaryPosition === 'PF' || p.primaryPosition === 'C';
// The card's named lift (the user's table over the engine's number) goes to the side that earned it, by each side's margin
// over an average 50, keeping the 60 / 40 blend's total (the old split moved O and D by the same points, so Duncan's lift
// landed on his offense: O 88 -> 103).
const V2_CARD = (envVar('V2_CARD') ?? '1') === '1';
const V2_LIFT_SIDE = (envVar('V2_LIFT_SIDE') ?? '1') === '1';
function sides(p: PlayerSpan): { o: number; d: number } {
  const o0 = computeUncappedOffensiveTalentBase(p), d0 = computeDefensiveTalentBase(p);
  // 2026-12-17 (`V2_CARD`, the user approved "D"): the level is the card's TAL (the user's table), the engine gives only the
  // profile — both sides move by the same points until 0.6 O + 0.4 D reads the card's TAL.
  if (V2_CARD) { const gap = effectiveTalent(p) - (0.6 * o0 + 0.4 * d0); return { o: o0 + gap, d: d0 + gap }; }
  const move = namedShiftFor(p).offense;
  if (!V2_LIFT_SIDE || move <= 0) return { o: o0, d: d0 };
  const mo = Math.max(1, o0 - 50), md = Math.max(1, d0 - 50), wo = mo / (mo + md);
  return { o: o0 + (move * wo) / 0.6, d: d0 + (move * (1 - wo)) / 0.4 };
}
const oOf = (p: PlayerSpan) => { const o = sides(p).o; return Math.min(100, o) + 0.5 * Math.max(0, o - 100); };
const dOf = (p: PlayerSpan) => Math.min(100, sides(p).d);
const weighted = (vals: number[], w: number[]) => { const v = [...vals].sort((a, b) => b - a); const ws = w.slice(0, v.length); return v.reduce((s, x, i) => s + x * ws[i], 0) / ws.reduce((a, b) => a + b, 0); };

export type V2Breakdown = { star: number; bench: number; offense: number; defense: number; shootShort: number; total: number };

const SLOTS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
const MIN_FIT = 0.6;
/** 2026-12-17 (the user: "LeBron gra wtedy naturalnie na SF" — the rotation benched Dirk behind LeBron at PF): the best five
 * of a hypothetical roster, each slot by a player who can play it (competence 0.6+), most TAL x competence in all. */
export function bestFive(roster: PlayerSpan[]): PlayerSpan[] {
  const fit = roster.map((p) => SLOTS.map((s) => positionCompetenceScore(p, s)));
  let best: number[] = [], bestV = -1;
  const pick: number[] = [];
  const go = (si: number, used: number, v: number) => {
    if (si === SLOTS.length) { if (v > bestV) { bestV = v; best = [...pick]; } return; }
    for (let i = 0; i < roster.length; i++) {
      if (used & (1 << i) || fit[i][si] < MIN_FIT) continue;
      pick.push(i); go(si + 1, used | (1 << i), v + effectiveTalent(roster[i]) * fit[i][si]); pick.pop();
    }
  };
  go(0, 0, 0);
  return best.map((i) => roster[i]);
}

export function scoreV2Breakdown(team: Team, W: typeof V2_WEIGHTS = V2_WEIGHTS, ownFive = false): V2Breakdown {
  const own = ownFive ? bestFive(team.roster) : [];
  const five = own.length === 5 ? own : primaryStarters(team).map((a) => a.player);
  if (five.length === 0) return { star: 0, bench: 0, offense: 0, defense: 0, shootShort: 0, total: 0 };
  const star = weighted(five.map(effectiveTalent), STAR_W);
  const fiveIds = new Set(five.map((p) => p.id));
  const res = allAssignments(team).filter((a) => a.minutes > 0 && !fiveIds.has(a.player.id));
  const mins = res.reduce((s, a) => s + a.minutes, 0);
  // With its own five, the bench is the next four by TAL (the rotation's minutes belonged to its own five).
  const rest4 = own.length === 5 ? team.roster.filter((p) => !fiveIds.has(p.id)).map(effectiveTalent).sort((a, b) => b - a).slice(0, 4) : [];
  const bench = rest4.length ? rest4.reduce((a, b) => a + b, 0) / rest4.length : mins > 0 ? res.reduce((s, a) => s + effectiveTalent(a.player) * a.minutes, 0) / mins : star - 15;
  // Shooting: perimeter shortfalls past the worst one; bigs only when every big in the five is short (the second-best counts).
  const perimShort = five.filter((p) => !isBig(p)).map((p) => Math.max(0, SHOOT_BAR - computeSpacing(p))).sort((a, b) => b - a).slice(1);
  const bigShort = five.filter(isBig).map((p) => Math.max(0, SHOOT_BAR - computeSpacing(p))).sort((a, b) => a - b);
  const bigCrowd = bigShort.length >= 2 ? bigShort[0] : 0;
  const shootShort = perimShort.reduce((a, b) => a + b, 0) + bigCrowd;
  const spaceAvg = five.reduce((s, p) => s + computeSpacing(p), 0) / five.length;
  // 2026-12-17 (`V2_NS_STAR`, the user: Wade wants Paul George's shooting more than Pippen's defense): each star (TAL 90+)
  // in the five who does not shoot is paid for the two best shooters beside him — their spacing past 60, per 10 points.
  const nsStars = five.filter((p) => effectiveTalent(p) >= 90 && computeSpacing(p) < SHOOT_BAR);
  const shooters = five.filter((p) => !nsStars.includes(p)).map((p) => Math.max(0, computeSpacing(p) - 60)).sort((x, y) => y - x).slice(0, 2);
  const nsBonus = NS_STAR_K * nsStars.length * shooters.reduce((x, y) => x + y, 0) / 10;
  const gain = SPACE_GAIN;
  const us = five.map(usg).sort((a, b) => b - a);
  // 2026-12-17 (the fit check on the user's 16 fives: none has two perimeter creators; the AI's had four): the second-busiest
  // guard (PG/SG) over 0.25 usage costs `V2_GUARD_USG` offense points per usage point on top.
  const gU = five.filter((p) => p.primaryPosition === 'PG' || p.primaryPosition === 'SG').map(usg).sort((a, b) => b - a);
  const guardCost = GUARD_USG_K * 100 * Math.max(0, (gU[1] ?? 0) - 0.25);
  const usgCost = guardCost + USG_K * 100 * (Math.max(0, (us[1] ?? 0) - 0.27) + Math.max(0, (us[2] ?? 0) - 0.24) + Math.max(0, (us[3] ?? 0) - 0.22));
  const offense = -usgCost + weighted(five.map(oOf), O_W) - SHOOT_COST * (shootShort - bigCrowd) - BIG_SHOOT_COST * bigCrowd + gain * Math.max(0, spaceAvg - SPACE_MID) + nsBonus;
  // Defense: the anchor, then the rest with the weakest perimeter defender at half weight.
  const ds = five.map((p) => ({ d: dOf(p), big: isBig(p) })).sort((a, b) => b.d - a.d);
  const anchor = ds[0].d;
  const rest = ds.slice(1);
  const weakPerim = rest.filter((x) => !x.big).sort((a, b) => a.d - b.d)[0];
  const rw = rest.map((x) => (x === weakPerim ? 0.5 : 1));
  const restAvg = rest.length ? rest.reduce((s, x, i) => s + x.d * rw[i], 0) / rw.reduce((a, b) => a + b, 0) : anchor;
  const defense = ANCHOR_W * anchor + (1 - ANCHOR_W) * restAvg;
  const total = W.star * star + W.bench * bench + W.offense * offense + W.defense * defense;
  return { star, bench, offense, defense, shootShort, total };
}
export const scoreV2 = (team: Team) => scoreV2Breakdown(team).total;
export const scoreV2Ai = (team: Team) => scoreV2Breakdown(team, V2_AI_WEIGHTS, (envVar('V2_OWN_FIVE') ?? '1') === '1').total;
