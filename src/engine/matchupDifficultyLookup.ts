import data from '../data/awards/matchupDifficulty.json';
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
