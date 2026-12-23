/**
 * 2026-12-23 (the user: Doc Rivers' card had no team band): `cardCareerMetadata.json` holds the clubs of 729 players only,
 * so 936 players of the pool showed a grey, codeless band. This writes `src/data/spanTeamsExtra.json` for the rest, from
 * `raw/playerSeasonTeams.csv` (full club names): each season's club (most minutes), as the franchise codes the career file
 * uses — the name→code pairs are learnt from the players both files share.
 *   npx tsx scripts/buildSpanTeamsExtra.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
const career = JSON.parse(readFileSync('src/data/cardCareerMetadata.json', 'utf8')) as Record<string, { seasons: { seasonEnd: number; team: string }[] }>;
const pool = JSON.parse(readFileSync('src/data/draftPool.json', 'utf8')) as { playerName: string }[];
const rows = readFileSync('src/data/raw/playerSeasonTeams.csv', 'utf8').trim().split(/\r?\n/).slice(1).map((l) => {
  const m = l.match(/^(\d+),(.*),(\d{4}),(.*),(\d+),(\d+)$/);
  return m ? { name: m[2].replace(/^"|"$/g, ''), end: Number(m[3]), team: m[4].replace(/^"|"$/g, ''), minutes: Number(m[6]) } : null;
}).filter((r): r is NonNullable<typeof r> => !!r);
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
const want = new Set(pool.map((p) => p.playerName).filter((n) => !career[n]));
const out: Record<string, [number, string][]> = {};
const best = new Map<string, { team: string; minutes: number }>();
for (const r of rows) {
  if (!want.has(r.name) || r.team === 'TOT' || /^\d+ Teams$/.test(r.team)) continue;
  const k = `${r.name}|${r.end}`; const b = best.get(k);
  if (!b || r.minutes > b.minutes) best.set(k, { team: r.team, minutes: r.minutes });
}
let missingCode = new Set<string>();
for (const [k, { team }] of best) {
  const [name, end] = k.split('|'); const c = code.get(team);
  if (!c) { missingCode.add(team); continue; }
  (out[name] ??= []).push([Number(end), c]);
}
for (const v of Object.values(out)) v.sort((a, b) => a[0] - b[0]);
writeFileSync('src/data/spanTeamsExtra.json', JSON.stringify(out));
console.log('players', Object.keys(out).length, 'of', want.size, 'teams without code', [...missingCode].join(', '));
