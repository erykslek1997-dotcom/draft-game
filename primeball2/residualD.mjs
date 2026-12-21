// Czy "obrona = cały wpływ - atak z box score" mierzy obronę lepiej niż obrona z box score?
// Sprawdzian: prawdziwy RAPM obrona (3-letni), sezony testowe 2013-2019; wzory uczone na 1997-2012.
import { readFileSync } from 'node:fs';
const src = readFileSync('primeball2/quickcheck.mjs', 'utf8').split('const train')[0];
const m = await import('data:text/javascript,' + encodeURIComponent(src.replace("import { readFileSync } from 'node:fs';", "import { readFileSync } from 'node:fs'; process.chdir('" + process.cwd() + "');") + '\nexport { data, ridge, pred, corr };'));
const { data, ridge, pred, corr } = m; const rapm = JSON.parse(readFileSync('src/data/apbrRapm.json', 'utf8'));
for (const d of data) { const R = rapm[d.r.name]; const acc = [0, 0, 0, 0]; for (const y of [d.r.seasonEnd - 1, d.r.seasonEnd, d.r.seasonEnd + 1]) { const v = R[String(y)]; if (v && v[0] > 1000) { acc[0] += v[1] * v[0]; acc[1] += v[2] * v[0]; acc[2] += v[3] * v[0]; acc[3] += v[0]; } } d.o3 = acc[0] / acc[3]; d.d3 = acc[1] / acc[3]; d.t3 = acc[2] / acc[3];
  const R1 = R[String(d.r.seasonEnd)]; d.t1 = R1[3]; }
const train = data.filter(d => d.r.seasonEnd <= 2012), test = data.filter(d => d.r.seasonEnd > 2012 && d.r.numMinutes >= 1000);
const wO = ridge(train, 'o3'), wD = ridge(train, 'd3');
const Dtrue = test.map(d => d.d3);
console.log(`obrona z box score:                          r = ${corr(test.map(d => pred(wD, d.x)), Dtrue).toFixed(3)}`);
console.log(`cały wpływ (1 sezon) − atak z box:           r = ${corr(test.map(d => d.t1 - pred(wO, d.x)), Dtrue).toFixed(3)}`);
for (const k of [0.3, 0.5, 0.7]) console.log(`połączenie: ${k}×(wpływ−atak) + ${(1 - k).toFixed(1)}×box obrona: r = ${corr(test.map(d => k * (d.t1 - pred(wO, d.x)) + (1 - k) * pred(wD, d.x)), Dtrue).toFixed(3)}`);
