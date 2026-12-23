// Odtwarza drużyny z eksportu draftu i porównuje: ocena (overall), projected net, oczekiwany margines vs liga, wynik.
import { readFileSync } from 'node:fs';
import { draftPool } from '../src/data/draftPool';
import { normalizePlayerName } from '../src/data/schema';
import { aiRotation } from '../src/engine/finalizeAiRoster';
import { scoreTeam } from '../src/engine/scoring';
import { projectedNetRating } from '../src/engine/netRatingProjection';
import { projectMatchup } from '../src/engine/matchup';
import { buildMatchupCache } from '../src/engine/seasonSimulation';
const L = readFileSync(process.argv[2], 'utf8').split('\n');
const teams: any[] = []; let cur: any = null;
for (const l of L) {
  const h = l.match(/^#\d+ (.+?)( \(YOU\))? — overall (\d+)/); if (h) { cur = { name: h[1], ov: +h[3], roster: [] }; teams.push(cur); continue; }
  const m = l.match(/^  (PG|SG|SF|PF|C)\s+(.+?) (\d{4}-\d{2}) \((\w+)\) · (\d+)m/); if (m && cur && cur.roster.length < 10) { const sp = draftPool.find((p) => normalizePlayerName(p.playerName) === normalizePlayerName(m[2]) && p.spanLabel === m[3]); if (sp) cur.roster.push(sp); else console.log('brak', m[2], m[3]); }
  if (l.startsWith('==== DESCRIPTIONS')) break;
}
const wins: Record<string, string> = {}; for (const l of L) { const m = l.match(/^\s*\d+\. \w+\s+(.+?)( \(YOU\))? (\d+-\d+) ·/); if (m) wins[m[1]] = m[3]; }
const T = teams.map((t, i) => ({ id: 't' + i, name: t.name, draftSlot: i, isHuman: false, roster: t.roster, rotation: aiRotation(t.roster) }));
const cache = buildMatchupCache(T as never);
for (const t of T) { const c = cache.get(t.id)!; let m = 0; for (const o of T) if (o.id !== t.id) m += projectMatchup(t as never, o as never, c, cache.get(o.id), 'season').marginA / (T.length - 1);
  console.log(t.name.padEnd(24), 'eksport', teams.find((x) => x.name === t.name).ov, 'teraz', scoreTeam(t as never).overallExact.toFixed(1), 'net', projectedNetRating(t as never).net.toFixed(1), 'margines', m.toFixed(1), 'wynik', wins[t.name], 'n', t.roster.length); }
