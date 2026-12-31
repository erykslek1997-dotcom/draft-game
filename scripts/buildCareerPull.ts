/**
 * src/data/careerPull.json: how far a player's best card moves towards what his numbers and his honours say.
 *
 * 2026-12-31 (the user: "Widzisz jeszcze jakiś dziwnych graczy?", "A ktoś jest za nisko wg ciebie? Dla mnie np Ray Allen"): the rating leans on what
 * the team did with a man on the floor, so helpers of great teams came out over All-Stars (Danny Green 83, Ray Allen 82). One number a player,
 * written on his best window; the other windows get less of it the further they are below it (`careerPull` in grades.ts).
 *
 *  - Down: the best window is well above what its own numbers and honours are worth. Men with a real career of honours are left alone.
 *  - Up: only men with All-Star Games or All-NBA teams. They move towards the place their whole career has among all careers.
 *  - Scorers ("tak, podnieś strzelców"): an All-Star with 20 points a game and no All-Defense team was still 1 to 2 under his honours on
 *    average (shooting guards 1.8), men with one 1.5 over. They get `shot` more, on top of `most`.
 *
 * `npx tsx scripts/buildCareerPull.ts` writes the file, `--check` only says whether it is up to date.
 */
process.env.CAREER_PULL = '0';
const { activeDraftPool } = await import('../src/engine/draft');
const { draftPool } = await import('../src/data/draftPool');
const { effectiveTalent } = await import('../src/engine/grades');
const { realSpan } = await import('../src/engine/realAdvancedLookup');
const { normalizePlayerName } = await import('../src/data/schema');
const { resolveSourceName } = await import('../src/data/sourceNameResolver');
const { normalizeAwardName } = await import('../src/engine/allStarLookup');
const { readFileSync, writeFileSync } = await import('node:fs');

const FILE = new URL('../src/data/careerPull.json', import.meta.url);
/** Down: only what is over `free` standard deviations, and `take` of that. Up: `up` of the way, at most `most`. Nobody at `top` or over moves up. */
const RULE = { free: 1.3, take: 0.6, up: 0.5, most: 5.5, top: 96, topFrom: 8, honours: 0.8, sure: 4, safe: [3, 6], minutes: 15, least: 0.3, shot: 1.5, points: 20 };

const award = (f: string) => JSON.parse(readFileSync(new URL(`../src/data/awards/${f}.json`, import.meta.url), 'utf8'));
type Years = Map<string, Map<number, number>>;
const put = (m: Years, name: string, year: number, v: number) => {
  const k = resolveSourceName(normalizeAwardName(name), year);
  if (!m.has(k)) m.set(k, new Map());
  m.get(k)!.set(year, v);
};
const nba: Years = new Map(), def: Years = new Map(), stars: Years = new Map();
for (const s of award('allNba') as { season: string; tiers: string[][] }[]) s.tiers.forEach((t, i) => t.forEach((n) => put(nba, n, parseInt(s.season) + 1, 3 - i)));
for (const s of award('allDefense') as { season: string; tiers: string[][] }[]) s.tiers.forEach((t, i) => t.forEach((n) => put(def, n, parseInt(s.season) + 1, 2 - i)));
for (const r of award('allStars') as { name: string; years: number[] }[]) stars.set(resolveSourceName(normalizeAwardName(r.name), r.years[0]), new Map(r.years.map((y) => [y, 1])));
const sum = (m: Years, k: string, on: (y: number) => boolean) => [...(m.get(k) ?? [])].reduce((s, [y, v]) => s + (on(y) ? v : 0), 0);

/** Least squares by the normal equations. */
function fit(rows: number[][], y: number[]): number[] {
  const n = rows[0].length, a = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  rows.forEach((r, i) => r.forEach((v, p) => (r.forEach((w, q) => (a[p][q] += v * w)), (a[p][n] += v * y[i]))));
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[best][c])) best = r;
    [a[c], a[best]] = [a[best], a[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = a[r][c] / a[c][c]; for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k]; }
  }
  return a.map((r, i) => r[n] / r[i]);
}
const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);

const endOf = (label: string) => Number(label.slice(0, 4)) + 2;
const windows = draftPool.map((p) => {
  const k = normalizePlayerName(p.playerName), end = endOf(p.spanLabel), r = realSpan(p), own = (y: number) => y === end || y === end - 1;
  return { p, k, end, tal: effectiveTalent(p), bpm: r?.bpm, mpg: r?.mpg, f: [1, r?.bpm ?? 0, Math.max(r?.bpm ?? 0, 0) ** 2, r?.mpg ?? 0, p.box.ppg, p.box.apg, p.box.rpg, sum(nba, k, own), sum(stars, k, own), [...(def.get(k)?.keys() ?? [])].filter(own).length] };
});
// what a window's own numbers and honours are worth
const known = windows.filter((w) => w.bpm !== undefined && w.tal >= 45), wOwn = fit(known.map((w) => w.f), known.map((w) => w.tal));
const off = known.map((w) => w.tal - dot(w.f, wOwn)), mean = off.reduce((s, v) => s + v, 0) / off.length, sd = Math.sqrt(off.reduce((s, v) => s + (v - mean) ** 2, 0) / off.length);

// a man: his best window in the draft, his best numbers and all his honours in the years the draft covers
const active = new Set(activeDraftPool.map((p) => p.id)), byName = new Map<string, typeof windows>();
for (const w of windows) if (active.has(w.p.id)) byName.set(w.k, [...(byName.get(w.k) ?? []), w]);
// the draft shows one window a man (Ray Allen: Boston), so the points of a scorer are looked up in all his years
const points = new Map<string, number>();
for (const w of windows) if (w.end >= 1985) points.set(w.k, Math.max(points.get(w.k) ?? 0, w.p.box.ppg));
const men = [...byName].map(([k, l]) => {
  const best = l.reduce((a, b) => (b.tal > a.tal ? b : a)), old = best.end < 1985, on = (y: number) => old || y >= 1984, most = (f: (w: (typeof l)[number]) => number) => Math.max(...l.map(f));
  const all = sum(nba, k, on), star = sum(stars, k, on), bpm = best.bpm ?? 0, mpg = best.mpg ?? 25;
  const scorer = Math.max(points.get(k) ?? 0, best.p.box.ppg) >= RULE.points && sum(def, k, () => true) === 0;
  return { k, best, tal: best.tal, mpg, scorer, honours: Math.min(star, 12) + all, f: [1, Math.sqrt(Math.min(all, 18)), Math.sqrt(Math.min(star, 10)), most((w) => w.p.box.ppg), most((w) => w.p.box.rpg), most((w) => w.p.box.apg), mpg, bpm, Math.max(bpm, 0) ** 2, Math.sqrt(Math.min(sum(def, k, on), 10))], career: 0, byHonours: 0, byAll: 0 };
}).filter((m) => m.mpg >= RULE.minutes);
const good = men.filter((m) => m.tal >= 55), wCareer = fit(good.map((m) => m.f), good.map((m) => m.tal));
for (const m of men) m.career = dot(m.f, wCareer);
const ladder = men.map((m) => m.tal).sort((a, b) => b - a);
[...men].sort((a, b) => b.honours - a.honours || b.career - a.career).forEach((m, i) => (m.byHonours = ladder[i]));
[...men].sort((a, b) => b.career - a.career).forEach((m, i) => (m.byAll = ladder[i]));

const clamp = (v: number) => Math.max(0, Math.min(1, v)), out: Record<string, [number, number]> = {};
for (const m of [...men].sort((a, b) => (a.k < b.k ? -1 : 1))) {
  const over = m.best.bpm === undefined ? 0 : m.tal - dot(m.best.f, wOwn), much = Math.max(0, Math.abs(over) - RULE.free * sd) * RULE.take;
  let pull = 0;
  if (over > 0 && much > 0) pull = -much * clamp((RULE.safe[1] - m.honours) / (RULE.safe[1] - RULE.safe[0]));
  else if (m.honours > 0) {
    const goal = RULE.honours * m.byHonours + (1 - RULE.honours) * m.byAll, sure = clamp(m.honours / RULE.sure);
    pull = (Math.min(RULE.most, Math.max(much, sure * RULE.up * Math.max(0, goal - m.tal))) + (m.scorer ? sure * RULE.shot : 0)) * clamp((RULE.top - m.tal) / RULE.topFrom);
  }
  if (Math.abs(pull) >= RULE.least) out[m.k] = [Math.round(pull * 10) / 10, Math.round(m.tal * 10) / 10];
}
const text = `{\n${Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`;
const n = Object.values(out);
console.log(`${n.length} men: ${n.filter((v) => v[0] > 0).length} up, ${n.filter((v) => v[0] < 0).length} down (sd ${sd.toFixed(2)})`);
if (process.argv.includes('--check')) {
  if (readFileSync(FILE, 'utf8') !== text) throw new Error('src/data/careerPull.json is old: npx tsx scripts/buildCareerPull.ts');
  console.log('PASS careerPull.json is up to date');
} else writeFileSync(FILE, text);

export {};
