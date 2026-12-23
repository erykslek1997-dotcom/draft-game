import data from '../data/awards/matchupDifficulty.json';
import pbpData from '../data/awards/matchupDifficultyPbp.json';
import type { PlayerSpan } from '../data/schema';
import { spanEndYears } from './era';

/**
 * 2026-12-11 (the user: Aaron Gordon guarded LeBron and Durant, the game reads him 49-57): NBA.com matchups 2017-18..2024-25
 * (`scripts/matchupDifficulty.py`). Per defender-season: `difficultyPct` — where the scorers he guarded (their points per 100
 * partial possessions, weighted by the possessions he spent on them) rank among the league's defenders; `ptsVsExpected` —
 * points per 100 his assignments scored on him over what they scored on everyone. A window's value is the possession-weighted
 * mean of its seasons, only when every season of the window is covered.
 */
type Row = { name: string; season: string; poss: number; difficultyPct: number; ptsVsExpected: number };
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const byName = new Map<string, Row[]>();
for (const r of data as Row[]) {
  const k = norm(r.name);
  byName.set(k, [...(byName.get(k) ?? []), r]);
}
export function matchupWindow(span: PlayerSpan): { difficultyPct: number; ptsVsExpected: number; poss: number } | null {
  const years = spanEndYears(span.spanLabel);
  const rows = (byName.get(norm(span.playerName)) ?? []).filter((r) => years.includes(2000 + Number(r.season.slice(5))));
  if (rows.length < years.length || rows.length === 0) return null;
  const poss = rows.reduce((s, r) => s + r.poss, 0);
  return {
    difficultyPct: rows.reduce((s, r) => s + r.poss * r.difficultyPct, 0) / poss,
    ptsVsExpected: rows.reduce((s, r) => s + r.poss * r.ptsVsExpected, 0) / poss,
    poss,
  };
}

/**
 * 2026-12-11 (`MD_CARRY`; the user: "mosty" — Ariza read 84 at 32 from the matchups, 55 at 28 with none): a window the matchups
 * don't cover (it ends before 2017-18, or covers it only in part) borrows the player's nearest covered seasons — his first
 * `take` seasons with data — weighted by how close they are: `share` falls from 1 linearly to 0 at `maxGap` years between the
 * window's last season and the first season with data. Null when he has no data within reach.
 */
export function matchupCarry(span: PlayerSpan, maxGap: number, take = 3): { difficultyPct: number; ptsVsExpected: number; share: number } | null {
  if (maxGap <= 0) return null;
  const rows = (byName.get(norm(span.playerName)) ?? []).map((r) => ({ ...r, end: 2000 + Number(r.season.slice(5)) })).sort((a, b) => a.end - b.end);
  if (rows.length === 0) return null;
  const years = spanEndYears(span.spanLabel);
  const last = Math.max(...years);
  const gap = rows[0].end - last;
  if (gap >= maxGap) return null;
  const covered = rows.filter((r) => years.includes(r.end));
  const pool = covered.length > 0 ? covered : rows.slice(0, take);
  const poss = pool.reduce((s, r) => s + r.poss, 0);
  const share = covered.length > 0 ? covered.length / years.length : Math.max(0, 1 - Math.max(0, gap) / maxGap);
  return {
    difficultyPct: pool.reduce((s, r) => s + r.poss * r.difficultyPct, 0) / poss,
    ptsVsExpected: pool.reduce((s, r) => s + r.poss * r.ptsVsExpected, 0) / poss,
    share,
  };
}

/**
 * 2026-12-16 (`MD_PBP`; the user: McKie, Snow — the Gordon gap before 2017): the same two numbers for 1996-97..2016-17 read from
 * play-by-play (scripts/pbpDefense): `difficultyPct` = the season percentile of the scorers he guarded by his defensive fouls,
 * blocks and steals (r 0.70 to NBA.com's, seasons left out); `ptsVsExpected` = predicted from the guarded scorers' points with
 * him on vs off the floor (r 0.29). A window's value needs every season covered.
 */
const pbpByName = new Map<string, Row[]>();
for (const r of pbpData as Row[]) {
  const k = norm(r.name);
  pbpByName.set(k, [...(pbpByName.get(k) ?? []), r]);
}
export function pbpMatchupWindow(span: PlayerSpan): { difficultyPct: number; ptsVsExpected: number; poss: number } | null {
  const years = spanEndYears(span.spanLabel);
  const rows = (pbpByName.get(norm(span.playerName)) ?? []).filter((r) => years.includes(Number(r.season.slice(0, 4)) + 1));
  if (rows.length < years.length || rows.length === 0) return null;
  const poss = rows.reduce((s, r) => s + r.poss, 0);
  return {
    difficultyPct: rows.reduce((s, r) => s + r.poss * r.difficultyPct, 0) / poss,
    ptsVsExpected: rows.reduce((s, r) => s + r.poss * r.ptsVsExpected, 0) / poss,
    poss,
  };
}
