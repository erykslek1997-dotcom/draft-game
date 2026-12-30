/**
 * 2026-12-23 (the user: Doc Rivers' card had no team band): `cardCareerMetadata.json` holds the clubs of 729 players only,
 * so 936 players of the pool showed a grey, codeless band. This writes `src/data/spanTeamsExtra.json` for the rest, from
 * `raw/playerSeasonTeams.csv` (full club names): each season's club (most minutes), as the franchise codes the career file
 * uses — the name→code pairs are learnt from the players both files share.
 * 2026-12-24: names meet without accents, dots or suffixes (Varejão, Kukoč, C.J. Miles) and through `ALIASES`, and the
 * seasons the career file skips (Embiid 2023-25, Mike Dunleavy the father) are filled too: 107 players had no code left.
 *   npx tsx scripts/buildSpanTeamsExtra.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { spanEndYears } from '../src/engine/era';
const career = JSON.parse(readFileSync('src/data/cardCareerMetadata.json', 'utf8')) as Record<string, { seasons: { seasonEnd: number; team: string }[] }>;
const pool = JSON.parse(readFileSync('src/data/draftPool.json', 'utf8')) as { playerName: string; spanLabel: string }[];
const rows = readFileSync('src/data/raw/playerSeasonTeams.csv', 'utf8').trim().split(/\r?\n/).slice(1).map((l) => {
  const m = l.match(/^(\d+),(.*),(\d{4}),(.*),(\d+),(\d+)$/);
  return m ? { name: m[2].replace(/^"|"$/g, ''), end: Number(m[3]), team: m[4].replace(/^"|"$/g, ''), minutes: Number(m[6]) } : null;
}).filter((r): r is NonNullable<typeof r> => !!r);
const ALIASES: Record<string, string> = {
  'Red Kerr': 'Johnny Kerr', 'Danny Schayes': 'Dan Schayes', 'Goga Bitadze': 'ga Bitadze', 'Gar Heard': 'Garfield Heard', 'Ron Holland': 'Ronald Holland',
  'Melvin Turpin': 'Mel Turpin', 'Isaac Austin': 'Ike Austin', 'Yi Jianlian': 'Jianlian Yi', 'Stanislav Medvedenko': 'Slava Medvedenko', 'Mike Sweetney': 'Michael Sweetney',
  'Jo Jo White': 'JoJo White', 'KJ Martin': 'Kenyon Martin Jr.', 'Ronald Murray': 'Flip Murray', 'Clarence Weatherspoon': 'Clar. Weatherspoon',
};
const plain = (n: string) => (ALIASES[n] ?? n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').toLowerCase().replace(/[.'’-]/g, '').replace(/ (jr|sr|ii|iii|iv)$/, '').trim();
// name→code votes from the shared players
const votes = new Map<string, Map<string, number>>();
for (const r of rows) {
  const c = career[r.name]?.seasons.find((s) => s.seasonEnd === r.end);
  if (!c) continue;
  const v = votes.get(r.team) ?? new Map(); v.set(c.team, (v.get(c.team) ?? 0) + 1); votes.set(r.team, v);
}
const code = new Map([...votes].map(([n, v]) => [n, [...v].sort((a, b) => b[1] - a[1])[0][0]]));
// Clubs no shared player covers.
if (!code.has('New York Nets')) code.set('New York Nets', 'NYN');
const listed = new Set(rows.map((r) => r.name));
/** A name the file spells the same way keeps its own rows (Gary Payton II is not his father). */
const keyOf = (n: string) => (listed.has(n) ? n : plain(n));
const want = new Map<string, string[]>();
for (const n of new Set(pool.map((p) => p.playerName))) want.set(keyOf(n), [...(want.get(keyOf(n)) ?? []), n]);
const out: Record<string, [number, string][]> = {};
const best = new Map<string, { team: string; minutes: number }>();
for (const r of rows) {
  if (r.team === 'TOT' || /^\d+ Teams$/.test(r.team)) continue;
  for (const key of new Set([r.name, plain(r.name)])) {
    if (!want.has(key)) continue;
    const k = `${key}|${r.end}`; const b = best.get(k);
    if (!b || r.minutes > b.minutes) best.set(k, { team: r.team, minutes: r.minutes });
  }
}
/** For a player the career file has: the seasons of his windows it says nothing about. */
const gaps = new Map<string, Set<number>>();
for (const p of pool) {
  const years = spanEndYears(p.spanLabel);
  if (!career[p.playerName] || career[p.playerName].seasons.some((s) => years.includes(s.seasonEnd))) continue;
  const g = gaps.get(p.playerName) ?? new Set<number>(); years.forEach((y) => g.add(y)); gaps.set(p.playerName, g);
}
let missingCode = new Set<string>();
for (const [k, { team }] of best) {
  const [key, end] = k.split('|'); const c = code.get(team);
  if (!c) { missingCode.add(team); continue; }
  for (const name of want.get(key)!) if (!career[name] || gaps.get(name)?.has(Number(end))) (out[name] ??= []).push([Number(end), c]);
}
for (const v of Object.values(out)) v.sort((a, b) => a[0] - b[0]);
writeFileSync('src/data/spanTeamsExtra.json', JSON.stringify(out));
console.log('players', Object.keys(out).length, 'of', want.size, 'names;', 'teams without code', [...missingCode].join(', '));
