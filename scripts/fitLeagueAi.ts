/**
 * Fits the league rivals' quick rating (src/engine/leagueAi.ts) to the full one and writes src/data/leagueAiFit.json.
 * Run after a change to the rating model, about a minute: `npx tsx scripts/fitLeagueAi.ts`.
 * Options: `--ms 50000` sampling time, `--seed 1`, `--samples out.json` (only sample), `--from a.json,b.json` (only fit).
 * `--five`: the Mini Draft's and the Duel's fives instead, into leagueFiveFit.json.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { activeDraftPool } from '../src/engine/draft';
import { fiveFeatures, fullFiveRating, fullRating, leagueFeatures } from '../src/engine/leagueAi';
import { peakDraftPool } from '../src/engine/peakDraftPool';
import { effectiveTalent } from '../src/engine/grades';
import { mulberry32 } from '../src/engine/rng';
import type { PlayerSpan } from '../src/data/schema';

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const FIVE = process.argv.includes('--five');
type Samples = { X: number[][]; Y: number[] };

function sample(seed: number, ms: number): Samples {
  const rng = mulberry32(seed), TEN = FIVE ? ['PG', 'SG', 'SF', 'PF', 'C'] : ['PG', 'PG', 'SG', 'SG', 'SF', 'SF', 'PF', 'PF', 'C', 'C'];
  const rate = FIVE ? fullFiveRating : fullRating, features = FIVE ? fiveFeatures : leagueFeatures, cap = FIVE ? 70 : 135;
  const by: Record<string, PlayerSpan[]> = {};
  for (const pos of new Set(TEN)) by[pos] = (FIVE ? peakDraftPool : activeDraftPool).filter((p) => p.primaryPosition === pos && effectiveTalent(p) > 58);
  const any = (pos: string) => by[pos][Math.floor(rng() * by[pos].length)];
  const ok = (r: PlayerSpan[]) => r.reduce((s, p) => s + p.fga, 0) <= cap && new Set(r.map((p) => p.playerName)).size === TEN.length;
  const X: number[][] = [], Y: number[] = [], end = Date.now() + ms;
  while (Date.now() < end) {
    let r = TEN.map(any);
    while (!ok(r)) r = TEN.map(any);
    let v = rate(r);
    const heat = 0.3 + rng() * 2;
    // Climbs from a random ten to a strong one, so the samples cover both.
    for (let k = 0; k < 160 && Date.now() < end; k++) {
      let next: PlayerSpan[];
      do { next = [...r]; for (let m = rng() < 0.6 ? 1 : 2; m > 0; m--) { const i = Math.floor(rng() * TEN.length); next[i] = any(TEN[i]); } } while (!ok(next));
      const w = rate(next);
      X.push(features(next)); Y.push(w);
      if (w > v || rng() < Math.exp((w - v) / heat)) { r = next; v = w; }
    }
  }
  return { X, Y };
}

/** Ridge regression. A strong team weighs more than a weak one: that is where the rivals choose. */
const STRONGER = FIVE ? 0 : 0.8;
function solve({ X, Y }: Samples) {
  const n = X[0].length, N = X.length;
  const plain = Y.reduce((a, b) => a + b, 0) / N, spread = Math.sqrt(Y.reduce((s, y) => s + (y - plain) ** 2, 0) / N);
  const raw = Y.map((y) => Math.exp((STRONGER * (y - plain)) / spread)), all = raw.reduce((a, b) => a + b, 0), weight = raw.map((v) => (v * N) / all);
  const mean = Array.from({ length: n }, (_, j) => X.reduce((s, x, i) => s + weight[i] * x[j], 0) / N);
  const sd = mean.map((m, j) => Math.sqrt(X.reduce((s, x, i) => s + weight[i] * (x[j] - m) ** 2, 0) / N) + 1e-9);
  const my = Y.reduce((s, y, i) => s + weight[i] * y, 0) / N;
  const A = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  const z = new Array<number>(n);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < n; j++) z[j] = (X[i][j] - mean[j]) / sd[j];
    for (let a = 0; a < n; a++) { const v = weight[i] * z[a]; for (let b = a; b < n; b++) A[a][b] += v * z[b]; A[a][n] += v * (Y[i] - my); }
  }
  for (let a = 0; a < n; a++) { A[a][a] += 3; for (let b = 0; b < a; b++) A[a][b] = A[b][a]; }
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  }
  const w = A.map((row, j) => row[n] / row[j] / sd[j]);
  return { base: my - w.reduce((s, v, j) => s + v * mean[j], 0), w };
}

const data: Samples = arg('from')
  ? arg('from')!.split(',').map((f) => JSON.parse(readFileSync(f, 'utf8')) as Samples).reduce((a, b) => ({ X: a.X.concat(b.X), Y: a.Y.concat(b.Y) }))
  : sample(Number(arg('seed') ?? 1), Number(arg('ms') ?? 50000));
if (arg('samples')) writeFileSync(arg('samples')!, JSON.stringify(data));
else {
  const { base, w } = solve(data);
  writeFileSync(`src/data/league${FIVE ? 'Five' : 'Ai'}Fit.json`, JSON.stringify({ base: +base.toFixed(4), w: w.map((v) => +v.toPrecision(6)) }) + '\n');
}
console.log(`${data.Y.length} ${FIVE ? 'fives' : 'tens'}`);
