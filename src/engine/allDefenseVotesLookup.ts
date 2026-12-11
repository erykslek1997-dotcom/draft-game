import data from '../data/awards/allDefenseVotes.json';
import type { PlayerSpan } from '../data/schema';
import { spanEndYears } from './era';

/**
 * 2026-12-11 (the user: the defenders the box and the awards miss): All-Defense voting 1989-90..2024-25 from Basketball-
 * Reference — every player with votes, his share of the most points possible (`share`). A window's value is the mean share
 * over its seasons (a season without votes counts 0); null before 1989-90 (no data).
 */
type Row = { season: string; name: string; share: number };
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const byName = new Map<string, Map<number, number>>();
for (const r of data as Row[]) {
  const k = norm(r.name);
  const end = 2000 + Number(r.season.slice(5)) - (Number(r.season.slice(5)) > 50 ? 100 : 0);
  const m = byName.get(k) ?? new Map<number, number>();
  m.set(end, Math.max(m.get(end) ?? 0, r.share));
  byName.set(k, m);
}
export function allDefenseVoteShare(span: PlayerSpan): number | null {
  const years = spanEndYears(span.spanLabel);
  if (Math.min(...years) < 1990) return null;
  const m = byName.get(norm(span.playerName));
  return years.reduce((s, y) => s + (m?.get(y) ?? 0), 0) / years.length;
}
