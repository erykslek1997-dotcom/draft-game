/**
 * 2026-11-18 (the user: "rób estymacje całych karier"): steals and blocks were not recorded before
 * 1973-74, so a window from before then came into the game with none — Russell, Wilt, Thurmond as no
 * rim protectors, West and Frazier as no ball hawks. The game reads such a window from
 * `preStocksSeasons.json`, built by `scripts/buildPreStocks.ts`:
 *  - a per-window model fitted on 1974+ windows (opportunity rate over the league's FG attempts, age
 *    curve, height, weight, rebounds / assists / points against the league, FG%, FT%, guard / center);
 *  - the player's own 1974+ windows as a bridge (his mean residual there);
 *  - documented counts (`reportedBlocks.ts`: Wilt 8.7 career and 1972-73 at 5.4, Russell ~8).
 * Hold-out on the first windows of 1974+ careers: steals r 0.80, blocks r 0.90 with the bridge.
 * The file is in the era's own per-game numbers; today's game reads them through the window's rebound
 * translation (`modernBox`) — on 1974-86 windows steals and blocks translate exactly as rebounds do
 * (median ratio 1.00 of 606 windows). Only the game reads this (`liveDefense`, `liveGame`); TAL and
 * D-TAL are untouched. `SIM_PRE_STOCKS=0` = off.
 */
import type { PlayerSpan } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import { draftPool } from '../data/draftPool';
import seasonsData from '../data/preStocksSeasons.json';
import { spanEndYears } from './era';
import { modernBox } from './modernBox';
import { envVar } from './env';

const ON = true;
const FIRST_FULL = 1974;
/** window key (`name|spanLabel`) → [steals, blocks, middle year], per game in the era's numbers. */
const EST = seasonsData as unknown as Record<string, [number, number, number]>;

const years = (s: PlayerSpan) => spanEndYears(s.spanLabel);
const mid = (s: PlayerSpan) => { const y = years(s); return (y[0] + y[y.length - 1]) / 2; };
const keyOf = (s: PlayerSpan) => `${normalizePlayerName(s.playerName)}|${s.spanLabel}`;
const cache = new WeakMap<PlayerSpan, { spg: number; bpg: number }>();

/** The nearest estimated window of the same player (for a 1972-74 window, his 1971-73). */
function nearestEstimate(span: PlayerSpan): [number, number] | null {
  const own = EST[keyOf(span)];
  if (own) return [own[0], own[1]];
  let best: PlayerSpan | null = null;
  for (const s of draftPool) {
    if (s.playerName !== span.playerName || !EST[keyOf(s)]) continue;
    if (!best || Math.abs(mid(s) - mid(span)) < Math.abs(mid(best) - mid(span))) best = s;
  }
  if (!best) return null;
  const e = EST[keyOf(best)];
  return [e[0], e[1]];
}

/** 2026-11-28 (`DT_PRE_STOCKS`; the user: Russell and Wilt read 64 / 66 without their named floors): the
 * estimate in the era's own per-game numbers, for a window with no recorded steals or blocks — what
 * D-TAL reads instead of the zeros. null when the window has its own counts. */
const DT_PRE_CAP_STOCKS = envVar('DT_PRE_CAP') === '1';
export function eraStocksEstimate(span: PlayerSpan): { spg: number; bpg: number } | null {
  const ys = years(span);
  if (!ys.length || Math.min(...ys) >= FIRST_FULL || (span.box.spg > 0 && span.box.bpg > 0)) return null;
  const e = nearestEstimate(span);
  if (!e) return null;
  // Not above what he did once it was recorded (Kareem 1971-72 read 5.4 blocks, 3.5 in his first counted season).
  const firstCounted = draftPool
    .filter((s) => s.playerName === span.playerName && years(s).length && Math.min(...years(s)) >= FIRST_FULL)
    .sort((a, b) => mid(a) - mid(b))[0];
  const capS = firstCounted && DT_PRE_CAP_STOCKS ? firstCounted.box.spg : Infinity, capB = firstCounted && DT_PRE_CAP_STOCKS ? firstCounted.box.bpg : Infinity;
  return { spg: span.box.spg > 0 ? span.box.spg : Math.min(e[0], capS), bpg: span.box.bpg > 0 ? span.box.bpg : Math.min(e[1], capB) };
}

/** Steals and blocks a game in today's terms, as the game reads them. */
export function gameStocks(span: PlayerSpan): { spg: number; bpg: number } {
  let c = cache.get(span);
  if (!c) {
    const m = modernBox(span);
    const ys = years(span);
    c = { spg: m.spg, bpg: m.bpg };
    const hasPre = ys.length > 0 && Math.min(...ys) < FIRST_FULL;
    const wholePre = hasPre && Math.max(...ys) < FIRST_FULL;
    // A window with both kinds of seasons (1972-74) keeps a stat it carries; only a 0 — nothing
    // recorded for it — takes the estimate.
    if (ON && hasPre && (wholePre || m.spg === 0 || m.bpg === 0)) {
      const e = nearestEstimate(span);
      if (e && span.box.rpg > 0) {
        const t = m.rpg / span.box.rpg;
        c = { spg: wholePre || m.spg === 0 ? e[0] * t : m.spg, bpg: wholePre || m.bpg === 0 ? e[1] * t : m.bpg };
      }
    }
    cache.set(span, c);
  }
  return c;
}
