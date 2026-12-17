// Does fit show up in real NBA lineups? Every real five-man unit (lineups5.json, 2007-08+) is read through its players'
// windows; its net rating is predicted from talent alone (the five's mean card TAL), and the units that carry each fit
// flag are checked for doing better or worse than their talent said (minute-weighted mean residual ± s.e.).
import lineups from '../../src/data/awards/lineups5.json';
import { draftPool } from '../../src/data/draftPool';
import { normalizePlayerName, type PlayerSpan } from '../../src/data/schema';
import { spanEndYears } from '../../src/engine/era';
import { effectiveTalent } from '../../src/engine/grades';
import { computeDefensiveTalent } from '../../src/engine/defensiveTalent';
import { computeSpacing } from '../../src/engine/spacing';
import { usageForSpan } from '../../src/engine/usageLookup';
const MIN = Number(process.env.MIN ?? '150');
const byName = new Map<string, PlayerSpan[]>();
for (const s of draftPool) { const k = normalizePlayerName(s.playerName); byName.set(k, [...(byName.get(k) ?? []), s]); }
const spanFor = (name: string, end: number) => (byName.get(normalizePlayerName(name)) ?? []).filter((s) => spanEndYears(s.spanLabel).includes(end))
  .sort((a, b) => { const mid = (s: PlayerSpan) => { const ys = spanEndYears(s.spanLabel); return Math.abs(ys[Math.floor(ys.length / 2)] - end); }; return mid(a) - mid(b); })[0];
const big = (p: PlayerSpan) => p.primaryPosition === 'PF' || p.primaryPosition === 'C';
const usg = (p: PlayerSpan) => usageForSpan(p)?.usgPct ?? 0.1 + 0.01 * p.fga;
const creator = (p: PlayerSpan) => !big(p) && (p.box.apg >= 6 || usg(p) >= 0.28);
const FLAGS: Record<string, (f: PlayerSpan[]) => boolean> = {
  'dwóch kreatorów na obwodzie': (f) => f.filter(creator).length >= 2,
  'trzech kreatorów/zdobywców': (f) => f.filter((p) => p.box.apg >= 6 || usg(p) >= 0.27).length >= 3,
  '3+ nierzucających (rzut < 40)': (f) => f.filter((p) => computeSpacing(p) < 40).length >= 3,
  '2 nierzucających na obwodzie': (f) => f.filter((p) => !big(p) && computeSpacing(p) < 40).length >= 2,
  'brak kotwicy (wysoki D 70+)': (f) => Math.max(0, ...f.filter(big).map(computeDefensiveTalent)) < 70,
  '2 dziury w obronie na obwodzie': (f) => f.filter((p) => !big(p) && computeDefensiveTalent(p) < 40).length >= 2,
  '2+ graczy 3&D': (f) => f.filter((p) => !big(p) && computeDefensiveTalent(p) >= 65 && computeSpacing(p) >= 60 && usg(p) < 0.22).length >= 2,
  'rzucający wysoki (rzut 60+)': (f) => f.some((p) => big(p) && computeSpacing(p) >= 60),
  'gwiazda bez rzutu + 2 strzelców': (f) => f.some((p) => effectiveTalent(p) >= 88 && computeSpacing(p) < 40) && f.filter((p) => computeSpacing(p) >= 75).length >= 2,
};
const rows: { tal: number; net: number; w: number; five: PlayerSpan[] }[] = [];
for (const u of lineups as { season: string; players: string[]; min: number; net: number }[]) {
  if (u.min < MIN) continue;
  const five = u.players.map((n) => spanFor(n, parseInt(u.season.slice(0, 4), 10) + 1));
  if (five.some((s) => !s)) continue;
  rows.push({ tal: five.reduce((a, p) => a + effectiveTalent(p!), 0) / 5, net: u.net, w: Math.sqrt(u.min), five: five as PlayerSpan[] });
}
const W = rows.reduce((a, r) => a + r.w, 0), mx = rows.reduce((a, r) => a + r.tal * r.w, 0) / W, my = rows.reduce((a, r) => a + r.net * r.w, 0) / W;
let sxy = 0, sxx = 0, syy = 0; for (const r of rows) { sxy += r.w * (r.tal - mx) * (r.net - my); sxx += r.w * (r.tal - mx) ** 2; syy += r.w * (r.net - my) ** 2; }
const slope = sxy / sxx; console.log(`${rows.length} prawdziwych piątek (${MIN}+ min); sam talent przewiduje wynik: r ${(sxy / Math.sqrt(sxx * syy)).toFixed(3)}, ${slope.toFixed(2)} pkt na punkt TAL`);
const res = rows.map((r) => r.net - (my + slope * (r.tal - mx)));
for (const [name, t] of Object.entries(FLAGS)) {
  const idx = rows.map((r, i) => (t(r.five) ? i : -1)).filter((i) => i >= 0);
  if (idx.length < 8) { console.log(`  ${name.padEnd(34)} n ${idx.length} (za mało)`); continue; }
  const w = idx.reduce((a, i) => a + rows[i].w, 0); const m = idx.reduce((a, i) => a + res[i] * rows[i].w, 0) / w;
  const v = idx.reduce((a, i) => a + rows[i].w * (res[i] - m) ** 2, 0) / w; const se = Math.sqrt(v / idx.length);
  console.log(`  ${name.padEnd(34)} n ${String(idx.length).padStart(4)}  ${m >= 0 ? '+' : ''}${m.toFixed(2)} ± ${se.toFixed(2)} pkt/100  ${Math.abs(m) < 2 * se ? 'brak wyraźnego efektu' : m < 0 ? 'REALNIE GORZEJ' : 'REALNIE LEPIEJ'}`);
}
