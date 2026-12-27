/** The experts around a playoff series, on made-up series: `npx tsx scripts/testSeriesDesk.ts [series] [show]` */
import { benchFacts, manOf, seriesDesk, timeoutVoice, topicsOf, type SeriesLine, type SeriesNight, type SeriesSide, type SeriesTalk } from '../src/engine/deskSeries';
import { SPEAKERS } from '../src/engine/deskSeriesTalk';
import { draftPool } from '../src/data/draftPool';
import { STAR_LINES } from '../src/data/starLines';
import { hatesByName } from '../src/engine/deskTastes';
import type { BoxLineStats } from '../src/engine/liveGame';
import { offenseRating } from '../src/engine/ratingScale';
import { hashSeed, mulberry32 } from '../src/engine/rng';
import type { TeamFact, TeamKey } from '../src/engine/teamFacts';

let bad = 0, checks = 0, right = 0, exact = 0, all = 0;
const ok = (what: string, v: boolean, more = '') => {
  checks++;
  if (!v && bad++ < 12) console.error(`✗ ${what} ${more}`);
};
const many = Number(process.argv[2] ?? 300), show = Number(process.argv[3] ?? 0);
const good = [...draftPool].sort((a, b) => offenseRating(b) - offenseRating(a)).slice(0, 1200), topics = new Set<string>(), speakers = new Set<string>(), longest = { text: '' }, heard = new Map<string, number>();
const names = new Set(draftPool.map((p) => p.playerName));
for (const [name, [who, text]] of Object.entries(STAR_LINES)) {
  ok('somebody of the pool', names.has(name), name);
  ok('he can talk about him', who.length > 0 && who.every((w) => !draftPool.some((p) => p.playerName === name && hatesByName(w, p))), `${name}: ${who.join()}`);
  ok('a caption, not a speech', text.length <= 118 && /[.!?]$/.test(text), text);
}
const KEYS: TeamKey[] = ['pts', 'allow', 'threes', 'pct', 'boards', 'lost', 'took', 'line', 'assists', 'blocks', 'bench'];
for (let i = 0; i < many; i++) {
  const rng = mulberry32(hashSeed(`desk-${i}`)), dealt = new Set<string>(), one = () => {
    for (;;) {
      const p = good[Math.floor(rng() ** 2 * good.length)];
      if (!dealt.has(p.playerName)) return dealt.add(p.playerName), p;
    }
  };
  const side = (name: string): SeriesSide => {
    const men = Array.from({ length: 9 }, one);
    return { name, five: men.slice(0, 5), men, usual: Object.fromEntries(men.map((p, k) => [p.id, k < 5 ? 14 + rng() * 14 : 6])) };
  };
  const facts = (): TeamFact[] => KEYS.filter(() => rng() < 0.4).map((key) => ({ key, n: key === 'pct' ? '38.1%' : key === 'boards' ? '+4.2' : '21.4', says: '', next: 'Only the Moles had more.', place: 2, good: rng() < 0.6, loud: rng() }));
  const chance = rng(), t: SeriesTalk = { seed: `s${i}`, chance, teams: [side('you'), side('the Flamingos')], games: [], round: i % 4, facts: [facts(), facts()], met: Array.from({ length: Math.floor(rng() * 4) }, () => Math.round(rng() * 40 - 20) || 3) }, night = (): SeriesNight => {
    const lines = t.teams.map((s) => s.men.map((p, k) => {
      const fga = Math.round(k < 5 ? 8 + rng() * 18 : rng() * 9), fgm = Math.round(fga * (0.3 + rng() * 0.4)), tpa = Math.round(fga * rng() * 0.7), tpm = Math.min(fgm, Math.round(tpa * rng() * 0.6)), fta = Math.round(rng() * 9), ftm = Math.round(fta * 0.8);
      return { spanId: p.id, line: { min: k < 5 ? 36 : 14, pts: 2 * fgm + tpm + ftm, fga, fgm, tpa, tpm, fta, ftm, reb: Math.round(rng() * 11), ast: Math.round(rng() * 14), stl: 1, blk: Math.round(rng() ** 3 * 6), tov: Math.round(rng() * 4), pf: 2 } as BoxLineStats };
    }));
    const pts = lines.map((l) => l.reduce((v, x) => v + x.line.pts, 0));
    return { final: [pts[0], pts[1] === pts[0] ? pts[1] + 1 : pts[1]], lines: lines as SeriesNight['lines'] };
  };
  const wins = [0, 0], first = new Map<string, string>(), thirds: string[] = [], before = new Set<string>();
  let pair = '';
  if (i < show) console.log(`\n${t.teams.map((s) => s.five.map((p) => p.playerName).join(', ')).join(' | ')}`);
  for (let n = 0; Math.max(...wins) < 4; n++) {
    const l = seriesDesk(t), said = l.map((v) => `${v.who}: ${v.text}`).join(' / ');
    if (i < show) console.log(`${n ? t.games[n - 1].final.join('–') : 'before'}  ${said}`);
    ok('three different experts', l.length === 3 && new Set(l.map((v) => v.who)).size === 3, said);
    ok('three different things', new Set(l.map((v) => v.text.toLowerCase())).size === 3, said);
    ok('one is with you and one is not', new Set(l.slice(0, 2).map((v) => v.pick.side)).size === 2, said);
    ok('the same two all series', !n || [l[0].who, l[1].who].sort().join() === pair, said);
    pair = [l[0].who, l[1].who].sort().join();
    ok('the same words twice', JSON.stringify(seriesDesk(t)) === JSON.stringify(l));
    for (const v of l) {
      const pick = `${v.pick.side} in ${v.pick.games}`;
      ok('nobody changes his pick', (first.get(v.who) ?? pick) === pick, `${v.who} ${first.get(v.who)} → ${pick}`);
      first.set(v.who, pick);
      ok('a pick is gone when it is', v.pick.gone === wins[1 - v.pick.side] > v.pick.games - 4, said);
      ok('whole sentences', !/[{}]|undefined|NaN|Infinity|\bthe the\b|\byou has\b|\byou was\b|  |(^|[.!?] )the /.test(v.who === 'moonbat' ? v.text.replace(/the /g, '') : v.text) && v.text.length >= 5 && v.text.length <= 118, v.text);
      ok('nothing said twice in a series', !before.has(v.text), v.text);
      before.add(v.text);
      heard.set(v.text, (heard.get(v.text) ?? 0) + 1);
      speakers.add(v.who);
      if (v.text.length > longest.text.length) longest.text = v.text;
    }
    if (!n) {
      for (const v of l.slice(0, 2)) all++, right += Number(chance >= 0.5 === (v.pick.side === 0));
    } else {
      ok('somebody else in the third chair', thirds[thirds.length - 1] !== l[2].who, said);
      thirds.push(l[2].who);
      const g = t.games[n - 1], man = manOf(t, g), was = topicsOf(t, g);
      was.forEach((x) => topics.add(x.topic));
      ok('something to say after every game', was.length >= 3, JSON.stringify(was.map((x) => x.topic)));
      for (const x of was) if (x.p && (x.topic === 'man' || x.topic === 'flat')) ok('his points are his points', g.lines[x.side].some((y) => y.spanId === x.p!.id && y.line.pts === x.n), x.text[0]);
      if (man) ok('and he played', g.lines.flat().some((x) => x.spanId === man.p.id));
    }
    t.games.push(night());
    wins[t.games[n].final[0] > t.games[n].final[1] ? 0 : 1]++;
  }
  exact += Number([...first].some(([, x]) => x === `${wins[0] === 4 ? 0 : 1} in ${t.games.length}`));
  // a time-out: a game cut down to a part of it
  const g = night(), part = 0.15 + rng() * 0.8, lines = g.lines.map((l) => l.map(({ spanId, line }) => {
    const c = (v: number) => Math.round(v * part), fgm = c(line.fgm), tpm = Math.min(fgm, c(line.tpm)), ftm = c(line.ftm);
    return { spanId, line: { ...(Object.fromEntries(Object.entries(line).map(([k, v]) => [k, c(v)])) as unknown as BoxLineStats), fgm, tpm, ftm, pts: 2 * fgm + tpm + ftm } };
  })) as [SeriesLine[], SeriesLine[]];
  const not = t.teams[1].five[0], seen = benchFacts({ teams: [t.teams[0], { ...t.teams[1], name: 'they' }] }, lines, [Math.round(rng() * 9), Math.round(rng() * 9)], not), talk = [0, 1, 2].map((k) => timeoutVoice(t.seed, k, seen));
  if (i < show) console.log(`time-out  ${talk.map((v) => `${v?.who}: ${v?.text}`).join(' / ')}`);
  ok('a word in a time-out', talk.every((v) => !!v && !/[{}]|undefined|NaN/.test(v.text) && v.text.length <= 100), talk.map((v) => v?.text).join(' / '));
  ok('somebody else every time', new Set(talk.map((v) => v?.who)).size === 3);
}
ok('everybody gets on the air', speakers.size === SPEAKERS.length, `${speakers.size}`);
ok('every topic comes up', topics.size === 14, [...topics].join());
const often = [...heard].sort((a, b) => b[1] - a[1])[0];
console.log(`${bad ? '✗' : '✓'} the experts around a series: ${checks} checks; the two of them agree with the odds in ${Math.round((100 * right) / all)}%; somebody calls the exact result in ${Math.round((100 * exact) / many)}% of the series; ${heard.size} different lines of ${[...heard.values()].reduce((v, x) => v + x, 0)}, the most frequent ${often[1]}×: "${often[0]}"; the longest: "${longest.text}"`);
process.exit(bad ? 1 : 0);
