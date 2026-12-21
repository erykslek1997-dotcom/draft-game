// POR 3.0 — co gracz daje drużynie poza własną piłką. 4 części, każda jako z w obrębie sezonu (1500+ min):
// 1 spacing (3PM/36 + skuteczność 3P ściągnięta do ligi; przed 1980 — FT% jako proxy rzutu, z wagą 0.6)
// 2 bez piłki (nadwyżka TS przy rzutach + zbiórki w ataku, kara za duże użycie piłki)
// 3 obrona (d z modelu wpływu, tal.json)  4 pewność z piłką (−straty na użyte posiadanie; przed 1978 = 0)
// node primeball2/por3.mjs [wagi=1,1,1.5,0.5] [szczyt=3]
import { readFileSync, writeFileSync } from 'node:fs';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.split('=')));
const W = (arg.wagi || '1,1,1.5,0.5,1').split(',').map(Number), PEAK = +(arg.szczyt || 3);
const L = readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').trim().split('\n'); const H = L[0].split(',');
const S = L.slice(1).map(l => { const c = l.split(','); const o = {}; H.forEach((h, i) => o[h] = i >= 2 ? +c[i] || 0 : c[i]); return o; });
const T = new Map(JSON.parse(readFileSync('primeball2/tal.json', 'utf8')).map(r => [r.id + '|' + r.y, r]));
const lg = {}; for (const r of S) { const g = lg[r.seasonEnd] ??= { p: 0, a: 0, m3: 0, a3: 0 }; g.p += r.points; g.a += 2 * (r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted); g.m3 += r.threePointersMade; g.a3 += r.threePointersAttempted; }
const BLKW = +(arg.bloki ?? 0); const CSW = +(arg.cs ?? 0); const DOK = +(arg.obronaOk ?? 1.5); const UW = +(arg.pilka ?? 0.75), WYS = +(arg.wys ?? 0.6); const PRE74D = +(arg.pre74 ?? 1); const SPK = +(arg.spacingKara ?? 1.5), BON = arg.bonus !== '0'; const KARA = +(arg.kara ?? 2); const RW = +(arg.rapm ?? 0.6); const MR = JSON.parse(readFileSync('primeball2/myRapm.json', 'utf8'));
const AS = JSON.parse(readFileSync('primeball2/assisted.json', 'utf8')); const ASW = +(arg.asysta ?? 0.5);
const rows = [];
const OD = +(arg.od ?? 1974);
for (const r of S) { if (r.numMinutes < 1500 || r.seasonEnd < OD) continue; const t = T.get(r.personId + '|' + r.seasonEnd); if (!t) continue; const m = r.numMinutes / 36, y = r.seasonEnd, g = lg[y];
  const tsa = r.fieldGoalsAttempted + 0.44 * r.freeThrowsAttempted, use = (tsa + r.turnovers + r.assists) / m;
  const l3 = g.a3 ? g.m3 / g.a3 : 0, p3 = (r.threePointersMade + 30 * l3) / (r.threePointersAttempted + 30);
  const sp = y >= 1980 ? [r.threePointersMade / m, (p3 - l3) * Math.sqrt(r.threePointersAttempted / m)] : null;
  const ft = (r.freeThrowsMade + 20 * 0.75) / (r.freeThrowsAttempted + 20);
  rows.push({ n: r.name, id: r.personId, y, min: r.numMinutes, sp, ft, ob: (r.points / Math.max(1, 2 * tsa) - g.p / g.a) * Math.sqrt(tsa / m) * 10 - 0.25 * use, d: t.d, rd: MR[r.personId + '|' + y]?.[0] > 2000 ? MR[r.personId + '|' + y][2] : null, reb: r.reboundsTotal / m, use, ap: AS[r.personId + '|' + y] ?? null, cs: (0.13 * r.points + 0.58 * r.threePointersAttempted - 0.42 * r.freeThrowsAttempted - 0.33 * r.assists - 0.23 * r.turnovers - 0.11 * r.reboundsOffensive) / m, blk: r.blocks / m, b: t.pos == null ? 0.5 : Math.max(0, Math.min(1, (t.pos - 76) / 7)), a36: r.assists / m, ar: r.assists / Math.max(1, tsa + r.turnovers + r.assists), bs: y >= 1978 ? -r.turnovers / Math.max(1, tsa + r.turnovers + r.assists) : null, tal: t.t, g: t.pos == null ? 'S' : t.pos < 77 ? 'G' : t.pos < 81 ? 'S' : 'B' });
}
const byY = {}; for (const r of rows) (byY[r.y] ??= []).push(r);
const z = (arr, f, k) => { const v = arr.map(f).filter(x => x != null); const mu = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / v.length) || 1; for (const r of (TGT || arr)) { const x = f(r); r[k] = x == null ? 0 : Math.max(-3, Math.min(3, (x - mu) / sd)); } };
let TGT = null; const GRP = arg.pozycja === '1'; const groups = []; for (const y in byY) { if (!GRP) { groups.push([y, byY[y]]); continue; } for (const g of ['G', 'S', 'B']) { const a = byY[y].filter(r => r.g === g); groups.push([y, a.length >= 8 ? a : byY[y], a]); } }
for (const [y, pool, only] of groups) { const a = pool; TGT = only || null; const AA = TGT || a; if (+y >= 1980) { z(a, r => r.sp[0], 'z3m'); z(a, r => r.sp[1], 'z3p'); for (const r of AA) r.zsp = (r.z3m + r.z3p) / 2; } else { z(a, r => r.ft, 'zft'); for (const r of AA) r.zsp = 0.6 * r.zft; }
  z(a, r => r.ob, 'zob0'); z(a, r => r.cs, 'zcs'); z(a, r => r.ap, 'zap'); z(a, r => r.use, 'zuse'); for (const r of AA) r.zob = (1 - CSW - ASW) * r.zob0 + CSW * r.zcs + ASW * r.zap; z(a, r => r.d, 'zd'); if (+y < 1974) for (const r of AA) r.zd *= PRE74D; /* przed 1974: brak przechwytów i bloków (szacowane) → obrona mniej pewna, ściągana do średniej */ if (+y >= 2001 && RW > 0) { z(a, r => r.rd, 'zrd'); for (const r of AA) if (r.rd != null) r.zd = (1 - RW) * r.zd + RW * r.zrd; } z(a, r => r.bs, 'zbs'); z(a, r => r.a36, 'za36'); z(a, r => r.ar, 'zar'); for (const r of AA) r.zpa = (r.za36 + r.zar) / 2; z(a, r => Math.sqrt(r.reb), 'zreb'); z(a, r => Math.sqrt(r.blk), 'zblk'); for (const r of AA) r.zw = BLKW * r.zblk + (1 - BLKW) * r.zreb; const ROLE = arg.rola !== '0'; for (const r of AA) { const b = ROLE ? r.b : 0.5; r.por = W[0] * (r.zsp < 0 && r.zd < DOK ? SPK : (ROLE ? 1 - 0.5 * b : 1)) * r.zsp + W[1] * r.zob + W[2] * (r.zd < 0 ? KARA * r.zd : r.zd) + W[3] * r.zbs + (W[4] ?? 0) * (ROLE ? 1 - 0.5 * b : 1) * (BON ? Math.max(0, r.zpa) : r.zpa) + (W[5] ?? 1) * (ROLE ? 0.3 + WYS * b : 0.75) * (BON ? Math.max(0, r.zw) : r.zw) - UW * Math.max(0, r.zuse); } }

// epoka: ta sama krzywa łańcucha co w allTime (4-5-6), w jednostkach odchyleń; dodana do POR sezonu × rozrzut POR
{ const ALFA = +(arg.alfa ?? 0.3); const ERA = JSON.parse(readFileSync('primeball2/eraCurve2.json', 'utf8'))['4-5-6']; const T2 = JSON.parse(readFileSync('primeball2/tal2.json', 'utf8')).filter(e => e.min >= 1500 && e.y >= 2016).map(e => e.TAL);
  const mm = T2.reduce((a, b) => a + b, 0) / T2.length, sdM = Math.sqrt(T2.reduce((a, b) => a + (b - mm) ** 2, 0) / T2.length); const y0 = Math.min(...Object.keys(ERA).map(Number));
  const ps = rows.map(r => r.por), mu = ps.reduce((a, b) => a + b, 0) / ps.length, sdP = Math.sqrt(ps.reduce((a, b) => a + (b - mu) ** 2, 0) / ps.length);
  const KMIN = +(arg.kmin ?? 1000); for (const r of rows) r.por *= r.min / (r.min + KMIN);
  for (const r of rows) { r.era = ALFA * (ERA[r.y] ?? ERA[y0]) / sdM * sdP; r.por += r.era; } }
const byP = {}; for (const r of rows) (byP[r.id] ??= []).push(r);
const out = Object.values(byP).map(s => { const b = [...s].sort((a, c) => c.por - a.por).slice(0, PEAK); const av = k => +(b.reduce((x, r) => x + r[k], 0) / (k === 'por' ? PEAK : b.length)).toFixed(2);
  return { n: s[0].n, por: av('por'), spacing: av('zsp'), bezPilki: av('zob'), obrona: av('zd'), pewnosc: av('zbs'), podawanie: av('zpa'), wysokie: av('zw'), lata: b.map(r => r.y).sort().join(',') }; }).filter(r => r.lata.split(',').length >= Math.min(PEAK, 2)).sort((a, b) => b.por - a.por);
writeFileSync('primeball2/por3.json', JSON.stringify(out));
const rk = Object.fromEntries(out.map((r, i) => [r.n, i + 1]));
console.log('top 40:\n' + out.slice(0, 40).map((r, i) => `${i + 1}. ${r.n} ${r.por} [sp ${r.spacing} bp ${r.bezPilki} ob ${r.obrona} pw ${r.pewnosc} pd ${r.podawanie} wy ${r.wysokie}]`).join('\n'));
for (const n of ['Chauncey Billups', 'Russell Westbrook', 'Tim Duncan', 'Kevin Garnett', 'Hakeem Olajuwon', 'Michael Jordan', 'Stephen Curry', 'Kyle Korver', 'Draymond Green', 'Bruce Bowen', 'Allen Iverson', 'Carmelo Anthony', 'Shawn Marion', 'Dennis Rodman', 'Bill Russell', 'Victor Wembanyama', 'Rudy Gobert', 'Manute Bol', 'Alex Caruso', 'Steve Nash', 'Magic Johnson', 'Kyle Korver', 'Jason Kidd', 'Nikola Jokić'].filter(n => rk[n])) { const r = out[rk[n] - 1]; console.log(`${n}: ${rk[n]} (${r.por}) sp ${r.spacing} bp ${r.bezPilki} ob ${r.obrona} pw ${r.pewnosc} pd ${r.podawanie} wy ${r.wysokie}`); }
