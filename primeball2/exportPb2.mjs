// Eksport 2.0 → 1.0: na gracza (nazwa znormalizowana) wartość do oceny drużyny w skali AT (TAL all-time).
// at = AT + premia samodzielnych (PO), por = człon POR bez wagi roli, u = użycie (pojemność piłki).
import { readFileSync, writeFileSync } from 'node:fs';
const AT = new Map(JSON.parse(readFileSync('primeball2/allTime.json', 'utf8')).map(r => [r.n, r.v]));
const PO = JSON.parse(readFileSync('primeball2/por3.json', 'utf8')); const pm = Object.fromEntries(PO.map(p => [p.n, p.por]));
const P2 = Object.fromEntries(JSON.parse(readFileSync('primeball2/por2.json', 'utf8')).map(p => [p.n, p]));
const RV = JSON.parse(readFileSync('primeball2/roleValue.json', 'utf8')); const RVn = Object.fromEntries((Array.isArray(RV) ? RV : Object.values(RV)).map(r => [r.n, r.role]));
const pool = [...AT.keys()].filter(n => RVn[n] && pm[n] != null).slice(0, 400);
const sdOf = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return [m, Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length)]; };
const [, sdAT] = sdOf(pool.map(n => AT.get(n))); const [mP, sdP] = sdOf(pool.map(n => pm[n]));
const TT = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const ASd = JSON.parse(readFileSync('primeball2/assisted.json', 'utf8'));
const PTS = new Map(readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').trim().split('\n').slice(1).map(l => { const c = l.split(','); return [c[0] + '|' + c[2], +c[5] / Math.max(1, +c[4]) * 36]; }));
const acc = {}; for (const e of TT) { if (e.min < 1500 || e.y < 1974) continue; const p = PTS.get(e.id + '|' + e.y), a = ASd[e.id + '|' + e.y]; if (!p || a == null) continue; (acc[e.n] ??= []).push(Math.max(0, Math.min(1, 1 - a / p))); }
const SELF = {}; for (const n in acc) SELF[n] = acc[n].reduce((x, v) => x + v, 0) / acc[n].length;
const sv = pool.map(n => SELF[n]).filter(x => x != null); const selfM = sv.reduce((a, b) => a + b, 0) / sv.length;
const nrm = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const out = {};
for (const [n, v] of AT) { if (pm[n] == null) continue;
  out[nrm(n)] = { at: +(v + (SELF[n] != null ? 1.38 * (SELF[n] - selfM) / 2.46 : 0)).toFixed(3), por: +(Math.min(1, Math.max(0.25, v / 2.5)) * Math.max(-1, (pm[n] - mP) / sdP) * sdAT).toFixed(3), u: +(P2[n]?.u ?? 1).toFixed(3) }; }
writeFileSync('src/data/pb2Team.json', JSON.stringify(out));
// 2026-12-22 (użytkownik: „TAL = statystyki × status”): talent w grze = TAL all-time + KL × LEGACY (src/data/pb2Legacy.json).
// KL 0.1: Kobe w 1. rundzie (12. all-time), Stockton poza nią (29.). Ten sam talent widzi AI i symulacja.
const KL = +(process.argv.find(a => a.startsWith('legacy='))?.slice(7) ?? 0.1); const LG = JSON.parse(readFileSync('src/data/pb2Legacy.json', 'utf8'));
writeFileSync('src/data/pb2Talent.json', JSON.stringify(Object.fromEntries([...AT].map(([n, v]) => [n, +(v + KL * (LG[nrm(n)] ?? 0)).toFixed(3)]))));
console.log('graczy', Object.keys(out).length, 'sdAT', sdAT.toFixed(3));
writeFileSync('src/data/pb2Por.json', JSON.stringify(PO.map(p => ({ n: p.n, obrona: p.obrona, spacing: p.spacing }))));
