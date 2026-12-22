// LEGACY — czwarta statystyka: osiągnięcia ze szczytu (najlepsze 3 kolejne sezony wg osiągnięć), sezony 1974+.
// Punkty za sezon (jedna tabela, bez wyjątków dla graczy):
//   MVP 3 · Finals MVP 3 · All-NBA I/II/III 3/2/1 · All-Star 1 · DPOY 2 · All-Defense I/II 1/0.5
//   tytuł × rola 3 (rola: 1. strzelec drużyny 1, 2. 0.6, reszta 0.25) · play-offy: mecze/4 × rola (głębokość serii)
// Wynik: średnia z najlepszych 3 kolejnych sezonów (brakujący sezon = 0).
import { readFileSync, writeFileSync } from 'node:fs';
const J = f => JSON.parse(readFileSync(f, 'utf8'));
const nrm = x => x.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const OD = 1974; const KPO = +(process.argv.find(a => a.startsWith('po='))?.slice(3) ?? 2); const KMVP = +(process.argv.find(a => a.startsWith('mvp='))?.slice(4) ?? 3); /* 2026-12-22 użytkownik: mniejsza waga MVP (5 → 3), większa PO (1 → 2) */ const end = s => typeof s === 'number' ? s : parseInt(s.slice(0, 4)) + 1;
const P = {}; const add = (n, y, k, v) => { if (y < OD) return; ((P[nrm(n)] ??= { n, y: {} }).y[y] ??= {})[k] = ((P[nrm(n)].y[y][k]) ?? 0) + v; };
for (const r of J('src/data/awards/mvp.json')) add(r.name, end(r.season), 'MVP', KMVP);
for (const r of J('src/data/awards/finalsMvp.json').winners) add(r.name, r.season, 'FMVP', 3);
for (const r of J('src/data/awards/allNba.json')) r.tiers.forEach((t, i) => t.forEach(n => add(n, end(r.season), 'ALLNBA', [3, 2, 1][i] ?? 0)));
for (const r of J('src/data/awards/allStars.json')) for (const y of r.years) add(r.name, y, 'AS', 1);
for (const r of J('src/data/awards/dpoy.json')) add(r.name, end(r.season), 'DPOY', 2);
for (const r of J('src/data/awards/allDefense.json')) r.tiers.forEach((t, i) => t.forEach(n => add(n, end(r.season), 'ALLDEF', [1, 0.5][i] ?? 0)));
// rola: miejsce w drużynie wg punktów na mecz (gracze 40+ meczów)
const team = {}; for (const l of readFileSync('src/data/raw/playerSeasonTeams.csv', 'utf8').trim().split(/\r?\n/).slice(1)) { const m = l.match(/^(\d+),(.*),(\d{4}),(.*),(\d+),(\d+)$/); if (!m) continue; const k = m[1] + '|' + m[3]; if (!team[k] || +m[6] > team[k].min) team[k] = { t: m[4].replace(/"/g, ''), min: +m[6], n: m[2].replace(/"/g, '') }; }
const ppg = {}; for (const l of readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').trim().split(/\r?\n/).slice(1)) { const c = l.split(','); if (+c[3] >= 40) ppg[c[0] + '|' + c[2]] = +c[5] / +c[3]; }
const byTeam = {}; for (const k in team) { const y = +k.split('|')[1]; if (y < OD || ppg[k] == null) continue; (byTeam[team[k].t + '|' + y] ??= []).push([team[k].n, ppg[k]]); }
const role = {}; for (const k in byTeam) { const y = +k.split('|')[1]; byTeam[k].sort((a, b) => b[1] - a[1]).forEach(([n], i) => role[nrm(n) + '|' + y] = [1, 0.6][i] ?? 0.25); }
const champ = {}; for (const r of J('src/data/awards/finalsMvp.json').winners) { if (r.season < OD) continue; const k = Object.keys(team).find(k => k.endsWith('|' + r.season) && nrm(team[k].n) === nrm(r.name)); if (k) champ[team[k].t + '|' + r.season] = true; }
for (const k in byTeam) if (champ[k]) { const y = +k.split('|')[1]; for (const [n] of byTeam[k]) add(n, y, 'TYTUL', 3 * role[nrm(n) + '|' + y]); }
// 2026-12-22: w bpm2Playoffs play-offy 2020 (bańka) i 2021 są sklejone pod „2020-21” (LeBron 27 meczów, AD 913 min). Rozdzielamy
// je według minut z pbpstats (primeball2/po2020split.json: [min 2020, mecze 2020, min 2021, mecze 2021]); różnica BPM ta sama.
const SPLIT = J('primeball2/po2020split.json'); const POROWS = [];
for (const r of J('src/data/awards/bpm2Playoffs.json')) { const sp = r.season === '2020-21' ? SPLIT[r.name] : null;
  if (!sp || !(sp[0] + sp[2])) { POROWS.push(r); continue; }
  for (const [y, m, g] of [[2020, sp[0], sp[1]], [2021, sp[2], sp[3]]]) if (m > 0) POROWS.push({ ...r, season: y, minutes: r.minutes * m / (sp[0] + sp[2]), games: g }); }
for (const r of POROWS) { const y = end(r.season); const ro = role[nrm(r.name) + '|' + y]; if (ro && r.games) add(r.name, y, 'PO', r.games / 4 * ro);
  // 2026-12-22 (użytkownik: „Malone w playoffs znikał, AD przeciwnie”): poziom gry w play-offach — różnica BPM względem sezonu,
  // ściągnięta przy małej liczbie minut: KPO × Δ × min/(min+300).
  if (r.bpmDeltaVsRs != null && r.minutes) add(r.name, y, 'POGRA', KPO * r.bpmDeltaVsRs * r.minutes / (r.minutes + 300)); }
if (process.env.DBG) { const k = nrm(process.env.DBG); console.log(JSON.stringify(P[k]?.y)); }
const out = {}; const rows = [];
for (const k in P) { const ys = P[k].y; const tot = y => Object.values(ys[y] ?? {}).reduce((a, b) => a + b, 0); let best = 0, by = 0;
  for (const y of Object.keys(ys).map(Number)) { const v = (tot(y) + tot(y + 1) + tot(y + 2)) / 3; if (v > best) { best = v; by = y; } }
  out[k] = +best.toFixed(2); rows.push([P[k].n, best, by]); }
writeFileSync('src/data/pb2Legacy.json', JSON.stringify(out));
// 2026-12-22: points per season too — the game picks a player's peak window by stats + LEGACY (pb2Peak.ts).
writeFileSync('src/data/pb2LegacySeasons.json', JSON.stringify(Object.fromEntries(Object.entries(P).map(([k, v]) => [k, Object.fromEntries(Object.entries(v.y).map(([y, o]) => [y, +Object.values(o).reduce((a, b) => a + b, 0).toFixed(2)]))]))));
rows.sort((a, b) => b[1] - a[1]);
console.log(rows.slice(0, 40).map((r, i) => `${i + 1}. ${r[0]} ${r[1].toFixed(1)} (${r[2]}-${r[2] + 2})`).join('\n'));
for (const n of ['Anthony Davis', 'Karl Malone', 'Charles Barkley', 'James Harden', 'Kobe Bryant', 'Dwyane Wade', 'John Stockton', 'Steve Nash', 'Gus Williams', 'Klay Thompson', 'Rudy Gobert', 'David Robinson']) { const i = rows.findIndex(r => r[0] === n); console.log('*', n, i + 1, rows[i]?.[1].toFixed(1)); }
