// Skala ataku i obrony: czy rozrzut obrony względem ataku w TAL jest taki jak w prawdziwym RAPM (3-letni, sezony 2001–2019, gracze 1500+ min)?
import { readFileSync, writeFileSync } from 'node:fs';
const sd = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
const T2 = JSON.parse(readFileSync('primeball2/tal2.json', 'utf8')), T = new Map(JSON.parse(readFileSync('primeball2/tal.json', 'utf8')).map(e => [`${e.id}|${e.y}`, e])); const R = JSON.parse(readFileSync('src/data/apbrRapm.json', 'utf8'));
const B = new Map(); for (const e of JSON.parse(readFileSync('src/data/awards/bpm2.json', 'utf8'))) B.set(`${e.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')}|${+e.season.slice(0, 4) + 1}`, e);
const r3 = (n, y, j) => { const a = R[n]; if (!a) return null; let s = 0, w = 0; for (const yy of [y - 1, y, y + 1]) { const v = a[yy]; if (v && v[0] > 1000) { s += v[j] * v[0]; w += v[0]; } } return w ? s / w : null; };
const rows = []; for (const e of T2) { if (e.y < 2001 || e.y > 2019 || e.min < 1500) continue; const m = T.get(`${e.id}|${e.y}`); const ro = r3(e.n, e.y, 1), rd = r3(e.n, e.y, 2); const b = B.get(`${e.n.normalize('NFD').replace(/[\u0300-\u036f]/g, '')}|${e.y}`); if (ro == null || !m || !b) continue; rows.push({ A: e.A, Dm: m.d, ro, rd, ob: b.bpm - b.dbpm, db: b.dbpm }); }
const s = k => sd(rows.map(r => r[k]));
console.log(`sezonów: ${rows.length}`);
console.log(`rozrzut (odch. std.): prawdziwy RAPM — atak ${s('ro').toFixed(2)}, obrona ${s('rd').toFixed(2)} → obrona/atak = ${(s('rd') / s('ro')).toFixed(2)}`);
console.log(`                      BPM — atak ${s('ob').toFixed(2)}, obrona ${s('db').toFixed(2)} → obrona/atak = ${(s('db') / s('ob')).toFixed(2)}`);
console.log(`                      nasze TAL — atak ${s('A').toFixed(2)}, obrona modelu ×1.5 ${(1.5 * s('Dm')).toFixed(2)} → obrona/atak = ${(1.5 * s('Dm') / s('A')).toFixed(2)}`);
const wD = (s('rd') / s('ro')) * s('A') / s('Dm'); console.log(`→ żeby obrona/atak w TAL było jak w RAPM, waga obrony = ${wD.toFixed(2)} (teraz 1.5)`);
// po pozycjach (pozycja główna z draftPool; brak → wzrost)
{ const dp = JSON.parse(readFileSync('src/data/draftPool.json', 'utf8')); const pc = {}; for (const p of (Array.isArray(dp) ? dp : Object.values(dp))) { const k = p.playerName.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); (pc[k] ??= {})[p.primaryPosition] = (pc[k][p.primaryPosition] || 0) + 1; }
  const posOf = n => { const c = pc[n.normalize('NFD').replace(/[\u0300-\u036f]/g, '')]; return c ? Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] : null; };
  const rowsP = []; for (const e of T2) { if (e.y < 2001 || e.y > 2019 || e.min < 1500) continue; const m = T.get(`${e.id}|${e.y}`); const ro = r3(e.n, e.y, 1), rd = r3(e.n, e.y, 2); const pos = posOf(e.n); if (ro == null || !m || !pos) continue; rowsP.push({ pos, A: e.A, Dm: m.d, ro, rd }); }
  console.log('\npo pozycjach (prawdziwy RAPM: rozrzut ataku, obrony, obrona/atak → waga obrony w TAL dająca te proporcje):'); const out = {};
  for (const ps of ['PG', 'SG', 'SF', 'PF', 'C']) { const g = rowsP.filter(r => r.pos === ps); const S = k => sd(g.map(r => r[k])); const w = (S('rd') / S('ro')) * S('A') / S('Dm'); out[ps] = +w.toFixed(2);
    console.log(`  ${ps}: n=${g.length}, RAPM atak ${S('ro').toFixed(2)}, obrona ${S('rd').toFixed(2)}, obrona/atak ${(S('rd') / S('ro')).toFixed(2)} | nasz atak ${S('A').toFixed(2)}, obrona modelu ${S('Dm').toFixed(2)} → waga obrony ${w.toFixed(2)}`); }
  writeFileSync('primeball2/defScale.json', JSON.stringify(out)); }
