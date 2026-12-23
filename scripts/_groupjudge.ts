// Fast judge: the engine's Defense score against real DRtg (recreated 2026-11-25), season-centred, no sim —
// all covered team-seasons, and even / odd seasons apart. Same team set as auditSimReal.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import teamSeasons from '../src/data/awards/teamSeasons.json';
import { draftPool } from '../src/data/draftPool';
import { normalizePlayerName, type PlayerSpan } from '../src/data/schema';
import { spanEndYears } from '../src/engine/era';
import { autoAssignRotation } from '../src/engine/rotation';
import { scoreTeam } from '../src/engine/scoring';
import type { Team } from '../src/engine/types';
const byName = new Map<string, PlayerSpan[]>();
for (const s of draftPool) { const k = normalizePlayerName(s.playerName); byName.set(k, [...(byName.get(k) ?? []), s]); }
const spanFor = (name: string, end: number) => (byName.get(normalizePlayerName(name)) ?? []).filter((s) => spanEndYears(s.spanLabel).includes(end)).sort((a, b) => { const m = (s: PlayerSpan) => { const y = spanEndYears(s.spanLabel); return Math.abs(y[Math.floor(y.length / 2)] - end); }; return m(a) - m(b); })[0];
const roster = readFileSync(resolve(import.meta.dirname, '../src/data/raw/playerSeasonTeams.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map((l) => { const m = l.match(/^(\d+),(.*),(\d{4}),(.*),(\d+),(\d+)$/); return m ? { name: m[2].replace(/^"|"$/g, ''), end: Number(m[3]), team: m[4].replace(/^"|"$/g, ''), minutes: Number(m[6]) } : null; }).filter((r): r is NonNullable<typeof r> => r !== null);
const byTeam = Object.groupBy(roster, (r) => `${r.end}|${r.team}`);
const rows: { end: number; g: number[]; real: number }[] = [];
for (const ts of teamSeasons as { season: string; team: string; drtg: number; ortg: number }[]) {
  const end = parseInt(ts.season.slice(0, 4), 10) + 1;
  const top = [...(byTeam[`${end}|${ts.team}`] ?? [])].sort((a, b) => b.minutes - a.minutes).slice(0, 8);
  const spans = top.map((r) => spanFor(r.name, end));
  if (top.length < 8 || spans.some((s) => !s)) continue;
  const team: Team = { id: ts.team, name: ts.team, draftSlot: 1, isHuman: false, roster: spans as PlayerSpan[], rotation: autoAssignRotation(spans as PlayerSpan[]) };
  const b = scoreTeam(team); const G = b.groups!; rows.push({ end, g: [b.overallExact, G.starpower.score, G.offense.score, G.defense.score, G.chemistry.score, b.talentScore, b.spacingScore, b.fitScore], real: ts.ortg - ts.drtg });
}

// Season-centred, then: correlation of each part with real net rating, and a joint regression of net on the four groups.
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const by = Object.groupBy(rows, (r) => String(r.end));
for (const g of Object.values(by)) { const k = g![0].g.length; const m = Array.from({ length: k }, (_, i) => mean(g!.map((r) => r.g[i]))); const mr = mean(g!.map((r) => r.real)); for (const r of g!) { r.g = r.g.map((v, i) => v - m[i]); r.real -= mr; } }
const corr = (x: number[], y: number[]) => { const mx = mean(x), my = mean(y); let a = 0, b = 0, c = 0; x.forEach((v, i) => { a += (v - mx) * (y[i] - my); b += (v - mx) ** 2; c += (y[i] - my) ** 2; }); return a / Math.sqrt(b * c); };
const names = ['overall', 'starpower', 'offense', 'defense', 'chemistry', 'talent', 'spacing', 'fit'];
names.forEach((n, i) => console.log(n.padEnd(10), 'r z prawdziwym net', corr(rows.map((r) => r.g[i]), rows.map((r) => r.real)).toFixed(3)));
// OLS net ~ starpower + offense + defense + chemistry (normal equations, 4x4)
const X = rows.map((r) => [r.g[1], r.g[2], r.g[3], r.g[4]]), y = rows.map((r) => r.real);
const A = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => X.reduce((s, x) => s + x[i] * x[j], 0)));
const bv = Array.from({ length: 4 }, (_, i) => X.reduce((s, x, k) => s + x[i] * y[k], 0));
for (let i = 0; i < 4; i++) { for (let k = i + 1; k < 4; k++) { const f = A[k][i] / A[i][i]; for (let j = i; j < 4; j++) A[k][j] -= f * A[i][j]; bv[k] -= f * bv[i]; } }
const w = [0, 0, 0, 0]; for (let i = 3; i >= 0; i--) { w[i] = (bv[i] - A[i].slice(i + 1).reduce((s, a, j) => s + a * w[i + 1 + j], 0)) / A[i][i]; }
const sd = (i: number) => Math.sqrt(mean(X.map((x) => x[i] ** 2)));
console.log('regresja net (pkt na 1 sd grupy): starpower', (w[0] * sd(0)).toFixed(2), 'offense', (w[1] * sd(1)).toFixed(2), 'defense', (w[2] * sd(2)).toFixed(2), 'chemistry', (w[3] * sd(3)).toFixed(2), 'n', rows.length);
const wt = [0.27, 0.23, 0.25, 0.24]; const sds = [0, 1, 2, 3].map(sd);
const gameShare = sds.map((s, i) => wt[i] * s); const dataShare = [0, 1, 2, 3].map((i) => w[i] * sds[i]);
const norm = (a: number[]) => { const t = a.reduce((x, y) => x + Math.max(0, y), 0); return a.map((x) => (100 * x / t).toFixed(0) + '%'); };
console.log('sd grup', sds.map((x) => x.toFixed(1)).join(' '), '| udział w ocenie gry', norm(gameShare).join(' '), '| udział wg danych', norm(dataShare).join(' '), '(starpower, offense, defense, chemistry)');
// 2026-12-22 (the user: AI teams too weak in spacing): is spacing under-counted? Residual of real net after Overall, against team spacing.
{ const ov = rows.map((r) => r.g[0]), y = rows.map((r) => r.real); const mo = mean(ov), my = mean(y); let a = 0, b = 0; ov.forEach((v, i) => { a += (v - mo) * (y[i] - my); b += (v - mo) ** 2; }); const k = a / b;
  const res = rows.map((r, i) => y[i] - my - k * (ov[i] - mo)); const sp = rows.map((r) => r.g[6]);
  const ms = mean(sp); let c = 0, d = 0; sp.forEach((v, i) => { c += (v - ms) * res[i]; d += (v - ms) ** 2; });
  console.log('net na pkt oceny', k.toFixed(3)); console.log('reszta po ocenie vs spacing: r', corr(sp, res).toFixed(3), 'pkt net na +10 spacingu', (10 * c / d).toFixed(2), '| sd spacingu', Math.sqrt(d / sp.length).toFixed(1));
  const low = rows.map((r, i) => ({ s: sp[i], e: res[i] })).sort((p, q) => p.s - q.s); const q = Math.floor(low.length / 5);
  console.log('najsłabszy spacing (dolne 20%): średnia reszta', mean(low.slice(0, q).map((x) => x.e)).toFixed(2), '| górne 20%:', mean(low.slice(-q).map((x) => x.e)).toFixed(2)); }
