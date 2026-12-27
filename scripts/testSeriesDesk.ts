/** The experts around a playoff series, on made-up series: `npx tsx scripts/testSeriesDesk.ts [series]` */
import { manOf, seriesDesk, timeoutVoice, topicsOf, type SeriesNight, type SeriesSide, type SeriesTalk } from '../src/engine/deskSeries';
import { TOPICS, VOICES } from '../src/engine/deskSeriesTalk';
import { draftPool } from '../src/data/draftPool';
import { hatesByName } from '../src/engine/deskTastes';
import type { BoxLineStats } from '../src/engine/liveGame';
import { offenseRating } from '../src/engine/ratingScale';
import { hashSeed, mulberry32 } from '../src/engine/rng';

let bad = 0, checks = 0, right = 0, exact = 0, all = 0;
const ok = (what: string, v: boolean, more = '') => {
  checks++;
  if (!v && bad++ < 12) console.error(`✗ ${what} ${more}`);
};
const good = [...draftPool].sort((a, b) => offenseRating(b) - offenseRating(a)).slice(0, 1200), topics = new Set<string>(), speakers = new Set<string>(), longest = { text: '' };
for (let i = 0; i < Number(process.argv[2] ?? 300); i++) {
  const rng = mulberry32(hashSeed(`desk-${i}`)), names = new Set<string>(), one = () => {
    for (;;) {
      const p = good[Math.floor(rng() * good.length)];
      if (!names.has(p.playerName)) return names.add(p.playerName), p;
    }
  };
  const side = (name: string): SeriesSide => {
    const men = Array.from({ length: 9 }, one);
    return { name, five: men.slice(0, 5), men, usual: Object.fromEntries(men.map((p, k) => [p.id, k < 5 ? 14 + rng() * 14 : 6])) };
  };
  const chance = rng(), t: SeriesTalk = { seed: `s${i}`, chance, teams: [side('you'), side('the Flamingos')], games: [] }, night = (): SeriesNight => {
    const lines = t.teams.map((s) => s.men.map((p, k) => {
      const fga = Math.round(k < 5 ? 8 + rng() * 18 : rng() * 9), fgm = Math.round(fga * (0.3 + rng() * 0.4)), tpa = Math.round(fga * rng() * 0.7), tpm = Math.min(fgm, Math.round(tpa * rng() * 0.6)), fta = Math.round(rng() * 9), ftm = Math.round(fta * 0.8);
      return { spanId: p.id, line: { min: k < 5 ? 36 : 14, pts: 2 * fgm + tpm + ftm, fga, fgm, tpa, tpm, fta, ftm, reb: Math.round(rng() * 11), ast: 3, stl: 1, blk: 1, tov: Math.round(rng() * 4), pf: 2 } as unknown as BoxLineStats };
    }));
    const pts = lines.map((l) => l.reduce((v, x) => v + x.line.pts, 0));
    return { final: [pts[0], pts[1] === pts[0] ? pts[1] + 1 : pts[1]], lines: lines as SeriesNight['lines'] };
  };
  const wins = [0, 0], first = new Map<string, string>(), thirds: string[] = [];
  let pair = '';
  for (let n = 0; Math.max(...wins) < 4; n++) {
    const l = seriesDesk(t), said = l.map((v) => `${v.who}: ${v.text}`).join(' / ');
    ok('three different experts', l.length === 3 && new Set(l.map((v) => v.who)).size === 3, said);
    ok('one is with you and one is not', new Set(l.slice(0, 2).map((v) => v.pick.side)).size === 2, said);
    ok('the same two all series', !n || [l[0].who, l[1].who].sort().join() === pair, said);
    pair = [l[0].who, l[1].who].sort().join();
    ok('the same words twice', JSON.stringify(seriesDesk(t)) === JSON.stringify(l));
    for (const v of l) {
      const pick = `${v.pick.side} in ${v.pick.games}`;
      ok('nobody changes his pick', (first.get(v.who) ?? pick) === pick, `${v.who} ${first.get(v.who)} → ${pick}`);
      first.set(v.who, pick);
      ok('a pick is gone when it is', v.pick.gone === wins[1 - v.pick.side] > v.pick.games - 4, said);
      ok('whole sentences', !/[{}]|undefined|NaN|\bthe the\b|(^|[.!?] )the /.test(v.who === 'moonbat' ? v.text.replace(/the /g, '') : v.text) && v.text.length >= 5 && v.text.length <= 118, v.text);
      speakers.add(v.who);
      if (v.text.length > longest.text.length) longest.text = v.text;
    }
    if (!n) {
      for (const v of l.slice(0, 2)) for (const p of t.teams.flatMap((s) => s.five)) if (v.text.includes(p.playerName.split(' ').pop()!) && t.teams.every((s) => s.five.some((x) => !hatesByName(v.who, x)))) ok('nobody picks the man he hates', !hatesByName(v.who, p), v.text);
      for (const v of l.slice(0, 2)) all++, right += Number(chance >= 0.5 === (v.pick.side === 0));
    } else {
      ok('somebody else in the third chair', thirds[thirds.length - 1] !== l[2].who, said);
      thirds.push(l[2].who);
      const g = t.games[n - 1], man = manOf(t, g), was = topicsOf(t, g);
      was.forEach((x) => topics.add(`${x.topic} ${x.us}`));
      ok('what decided it helped the winner', was.every((x) => x.us === g.final[0] > g.final[1]), JSON.stringify(was));
      if (man) ok('his points are his points', g.lines.flat().some((x) => x.spanId === man.p.id && x.line.pts === man.pts));
    }
    t.games.push(night());
    wins[t.games[n].final[0] > t.games[n].final[1] ? 0 : 1]++;
  }
  exact += Number([...first].some(([, x]) => x === `${wins[0] === 4 ? 0 : 1} in ${t.games.length}`));
  for (let k = 0; k < 7; k++) for (const lead of [-9, 0, 9]) for (const p of [null, t.teams[1].five[0]]) {
    const v = timeoutVoice(t.seed, k, p, lead, [t.teams[0].five[0], t.teams[1].five[0]]);
    ok('a word in a time-out', !!v.text && !/[{}]|undefined/.test(v.text) && v.text.length <= 100, v.text);
  }
}
ok('everybody gets on the air', speakers.size === Object.keys(VOICES).length, `${speakers.size}`);
ok('every topic comes up', topics.size === Object.keys(TOPICS).length * 2, [...topics].join());
console.log(`${bad ? '✗' : '✓'} the experts around a series: ${checks} checks; the two of them agree with the odds in ${Math.round((100 * right) / all)}%; somebody calls the exact result in ${Math.round((100 * exact) / Number(process.argv[2] ?? 300))}% of the series; the longest: "${longest.text}"`);
process.exit(bad ? 1 : 0);
