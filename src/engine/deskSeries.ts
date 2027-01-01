import type { PlayerSpan } from '../data/schema';
import { nicknameFor, surnameOf } from '../data/nicknames';
import { loves, hatesByName } from './deskTastes';
import { hasLine, LENS, listed, seasonLine, SPEAKERS, spoken, starLine, wordOf, type Speaker, type Topic } from './deskSeriesTalk';
import type { BoxLineStats } from './liveGame';
import { offenseRating } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';
import type { TeamFact } from './teamFacts';

/**
 * The experts around a playoff series: three of them before it and after every game (2026-12-26, the user: "zamiast smutnych statystyk
 * można wykorzystać panel ekspertów"). One of them picks you and one picks them, before the first game, and both stay with it to the end.
 * After a game everybody has a fact of his own. A pick is an opinion: the favourite gets more of them, that is all.
 */
export interface SeriesSide {
  /** "the Flamingos". Yours is always "you". */
  name: string;
  five: PlayerSpan[];
  /** Everybody, the five included. */
  men: PlayerSpan[];
  /** Points a game this season, by player. */
  usual: Record<string, number>;
}
/** A game of the series, your side first. */
export interface SeriesNight {
  final: [number, number];
  lines: [SeriesLine[], SeriesLine[]];
}
export interface SeriesLine {
  spanId: string;
  line: BoxLineStats;
}
export interface SeriesTalk {
  seed: string;
  /** Your chance to win the series before it began, 0 to 1. */
  chance: number;
  teams: [SeriesSide, SeriesSide];
  games: SeriesNight[];
  /** What both teams stood out with in the season, and by how much you won or lost when you met. */
  facts?: [TeamFact[], TeamFact[]];
  met?: number[];
  /** 0 for the first round: your own men come up one after the other, not the same star before every series. */
  round?: number;
}
export interface SeriesVoice {
  who: Speaker;
  text: string;
  /** His pick from before the series: 0 is you. `gone`: it can't come true any more. */
  pick: { side: 0 | 1; games: number; gone: boolean };
}
/** They like to be the only one who is right. */
const CONTRARY: Speaker[] = ['jert', 'moonbat'];
const called = (p: PlayerSpan) => nicknameFor(p.playerName) ?? surnameOf(p.playerName);
const at = <T,>(l: readonly T[], n: number): T => l[((n % l.length) + l.length) % l.length];

const best = (side: SeriesSide) => side.five.reduce((x, p) => (offenseRating(p) > offenseRating(x) ? p : x));

/** What each of them said before the series: who wins, and in how many. */
function picksOf(t: SeriesTalk): Map<Speaker, { side: 0 | 1; games: number; lean: number }> {
  const odds = Math.log(Math.max(0.03, Math.min(0.97, t.chance)) / (1 - Math.max(0.03, Math.min(0.97, t.chance)))), out = new Map<Speaker, { side: 0 | 1; games: number; lean: number }>();
  for (const who of SPEAKERS) {
    const rng = mulberry32(hashSeed(`${t.seed}:pick:${who}`)), taste = (s: SeriesSide) => s.five.reduce((v, p) => v + (loves(who, p) ? 0.6 : 0) - (hatesByName(who, p) ? 0.6 : 0), 0);
    // the numbers man reads the numbers; the others look, remember, and love somebody
    const own = who === 'onoffsky' ? 0.15 : (rng() * 2 - 1) * 1.3 + taste(t.teams[0]) - taste(t.teams[1]), lean = (CONTRARY.includes(who) && rng() < 0.6 ? -odds * 0.8 : odds) + own;
    const sure = Math.abs(lean), roll = rng();
    out.set(who, { side: lean >= 0 ? 0 : 1, games: sure > 2.2 ? (roll < 0.45 ? 4 : 5) : sure > 1 ? (roll < 0.5 ? 5 : 6) : roll < 0.55 ? 6 : 7, lean });
  }
  return out;
}
/** The men people talk about before this series, the best scorer first. */
function stars(t: SeriesTalk, s: 0 | 1): string[] {
  const l = [...t.teams[s].five].sort((a, b) => offenseRating(b) - offenseRating(a)).map((p) => p.playerName).filter(hasLine);
  return s || t.round === undefined ? l : l.slice(t.round, t.round + 1);
}
/** The two who are on all series long: one with you, one against you. */
function pairOf(t: SeriesTalk, picks: ReturnType<typeof picksOf>): [Speaker, Speaker] {
  const rng = mulberry32(hashSeed(`${t.seed}:pair`)), has = (who: Speaker) => Number(!!starLine(who, stars(t, picks.get(who)!.side)));
  // somebody who has something to say about a man of the team he picked
  const order = [...SPEAKERS].map((who) => ({ who, v: rng() + 1.5 * has(who) })).sort((a, b) => b.v - a.v).map((x) => x.who);
  const on = (side: 0 | 1, not?: Speaker) => {
    const found = order.find((w) => w !== not && picks.get(w)!.side === side);
    if (found) return found;
    // nobody believes in them: one of the two who always disagree does
    const w = order.find((x) => x !== not && CONTRARY.includes(x))!;
    picks.set(w, { ...picks.get(w)!, side, games: 7 });
    return w;
  };
  const mine = on(0);
  return [mine, on(1, mine)];
}

type Total = Record<'fgm' | 'fga' | 'tpm' | 'tpa' | 'ftm' | 'fta' | 'reb' | 'tov' | 'pts', number>;
const sum = (l: SeriesLine[]): Total => l.reduce((v, { line }) => (Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x + line[k as keyof Total]])) as Total), { fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, reb: 0, tov: 0, pts: 0 });
export interface Said {
  topic: Topic;
  /** The team it is about: the same thing is not said twice of one side. */
  side: 0 | 1;
  loud: number;
  /** The same fact in a few ways. */
  text: string[];
  /** Whom it names, and what he had. */
  p?: PlayerSpan;
  n?: number;
}
/** His last sentence: a punch line works once. */
const endOf = (s: string) => s.slice(Math.max(0, s.slice(0, -1).lastIndexOf('. ') + 2));
const cap = (s: string) => s[0].toUpperCase() + s.slice(1), times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${wordOf(n)} times`), per = (a: number, b: number) => a / Math.max(1, b), pc = (a: number, b: number) => `${Math.round(100 * per(a, b))}%`;
type Man = { p: PlayerSpan; l: BoxLineStats; s: 0 | 1; usual: number; five: boolean };
const menOn = (t: Pick<SeriesTalk, 'teams'>, g: Pick<SeriesNight, 'lines'>): Man[] => ([0, 1] as const).flatMap((s) => g.lines[s].flatMap(({ spanId, line }) => {
  const p = t.teams[s].men.find((x) => x.id === spanId);
  return p ? [{ p, l: line, s, usual: t.teams[s].usual[spanId] ?? 0, five: t.teams[s].five.includes(p) }] : [];
}));
const top = (l: Man[], f: (x: Man) => number) => l.reduce((x, y) => (f(y) > f(x) ? y : x));
/** What one can say about a night, the loudest first. Only what is in the box score. */
export function topicsOf(t: SeriesTalk, g: SeriesNight): Said[] {
  const all = menOn(t, g), d = g.final[0] - g.final[1], w: 0 | 1 = d > 0 ? 0 : 1, l: 0 | 1 = w ? 0 : 1, sums = g.lines.map(sum), W = sums[w], L = sums[l], out: Said[] = [];
  const name = (s: 0 | 1) => (s ? t.teams[1].name : 'you'), your = (s: 0 | 1) => (s ? 'their' : 'your'), N = (s: 0 | 1) => cap(name(s)), of = (s: 0 | 1) => all.filter((x) => x.s === s);
  const say = (topic: Topic, side: 0 | 1, loud: number, text: (string | false)[], x?: Man, n?: number) => loud >= 1 && out.push({ topic, side, loud, text: text.filter((v): v is string => !!v), ...(x ? { p: x.p, n } : {}) });
  if (!all.length) return [];
  const big = top(all, (x) => x.l.pts), B = called(big.p), won = big.s === w, usual = Math.round(big.usual);
  if (big.l.pts >= 30 || (big.l.pts >= 24 && big.l.pts >= 1.35 * big.usual))
    say('man', big.s, 1 + Math.max(0, big.l.pts - 28) / 8 + Math.max(0, big.l.pts - big.usual) / 14, [
      won && `${B} ate ${name(l)} alive. ${big.l.pts} points.`,
      won && `Nobody stays in front of ${B} when he’s like that. ${big.l.pts} on ${big.l.fga} shots.`,
      won && `Somebody is going to see ${B} in his sleep. ${big.l.pts} last night.`,
      !won && `${B} had ${big.l.pts} and went home with a loss. Somebody buy that man dinner.`,
      big.l.pts - usual >= 5 && usual >= 8 && `${usual} a game in the season, ${big.l.pts} last night. ${B} was saving it for this.`,
      big.l.reb >= 11 && `${B} had ${big.l.pts} points and ${big.l.reb} rebounds.${won ? ' The rest of them just watched.' : ` And ${name(big.s)} lost. Cruel.`}`,
      big.l.tpm >= 5 && `${B} hit ${wordOf(big.l.tpm)} threes and had ${big.l.pts}. You could hear that net from the parking lot.`,
      per(big.l.fgm, big.l.fga) >= 0.56 && big.l.fga - big.l.fgm > 1 && `${B} missed ${wordOf(big.l.fga - big.l.fgm)} shots all night and had ${big.l.pts}. That’s just mean.`,
      !won && `${big.l.pts} for ${B}, and nobody else on ${big.s ? 'that' : 'your'} team had more than ${Math.max(...of(big.s).filter((x) => x !== big).map((x) => x.l.pts))}. One man against five.`,
    ], big, big.l.pts);
  for (const s of [l, w] as const) {
    const x = of(s).find((y) => y.p === best(t.teams[s]));
    if (!x || x.l.min < 20 || x.usual < 15 || x.l.pts > 0.65 * x.usual) continue;
    say('flat', s, (s === l ? 1.4 : 1) + (0.65 - x.l.pts / x.usual) * 3, [
      `${called(x.p)} disappeared. ${Math.round(x.usual)} a game in the season, ${x.l.pts} last night.`,
      `${called(x.p)} was ${x.l.fgm} of ${x.l.fga}. I had to look away.`,
      `${called(x.p)} had ${x.l.pts} on ${x.l.fga} shots.${s === l ? ' That rim hates him.' : ` ${N(s)} won without him.`}`,
    ], x, x.l.pts);
    break;
  }
  const gun = top(of(w), (x) => x.l.tpm);
  say('arc', w, (W.tpm - L.tpm) / 5, [`It rained threes. ${N(w)} hit ${W.tpm}, ${name(l)} ${L.tpm}.`, `${N(w)} hit ${W.tpm} threes and ${name(l)} hit ${L.tpm}. There’s your game.`, gun.l.tpm >= 4 && `${N(w)} hit ${W.tpm} threes, and ${wordOf(gun.l.tpm)} were ${called(gun.p)}’s. Somebody find him next time.`]);
  if (gun.l.tpm >= 6) say('arc', w, gun.l.tpm / 5, [`${called(gun.p)} hit ${wordOf(gun.l.tpm)} threes.${gun.l.tpm >= L.tpm ? ` All of ${name(l)} hit ${wordOf(L.tpm)}.` : ' Every one of them hurt.'}`], gun, gun.l.tpm);
  if (L.tpa >= 18) say('cold', l, (0.36 - per(L.tpm, L.tpa)) / 0.06, [`${N(l)} took ${L.tpa} threes and hit ${L.tpm}. That rim needs stitches.`, `${N(l)} shot ${pc(L.tpm, L.tpa)} from three.${per(W.tpm, W.tpa) > per(L.tpm, L.tpa) + 0.08 ? ` ${N(w)} shot ${pc(W.tpm, W.tpa)}.` : ''} You could hear the iron all night.`]);
  const glass = top(of(w), (x) => x.l.reb);
  say('boards', w, (W.reb - L.reb) / 7, [`${N(w)} grabbed ${W.reb} rebounds, ${name(l)} ${L.reb}. Somebody forgot to jump.`, `${W.reb} rebounds to ${L.reb}. ${N(w)} wanted it more.`, glass.l.reb >= 14 && `${called(glass.p)} had ${glass.l.reb} rebounds. All of ${name(l)} had ${L.reb}.`]);
  if (glass.l.reb >= 16) say('boards', w, glass.l.reb / 12, [`${called(glass.p)} had ${glass.l.reb} rebounds. He took them right out of people’s hands.`], glass, glass.l.reb);
  const loose = top(of(l), (x) => x.l.tov);
  say('lost', l, Math.max((L.tov - W.tov) / 5, loose.l.tov / 5), [`${N(l)} threw the ball away ${L.tov} times. ${N(w)} said thank you.`, `${L.tov} turnovers. ${N(l)} played with butter on ${your(l)} hands.`, loose.l.tov >= 4 && `${N(l)} lost the ball ${L.tov} times, and ${called(loose.p)} did it ${times(loose.l.tov)}. Ouch.`]);
  const fouled = top(of(w), (x) => x.l.fta);
  say('line', w, (W.fta - L.fta) / 9, [`${N(w)} took ${W.fta} free throws, ${name(l)} ${L.fta}. Ask the referees, not me.`, `${W.fta} free throws to ${L.fta}. ${N(w)} went looking for it, ${name(l)} didn’t.`, fouled.l.fta >= 9 && `${called(fouled.p)} lived at the line. ${fouled.l.fta} free throws, and all of ${name(l)} took ${L.fta}.`]);
  const two = (x: Total) => per(x.fgm - x.tpm, x.fga - x.tpa), twos = (x: Total) => pc(x.fgm - x.tpm, x.fga - x.tpa);
  say('inside', w, (two(W) - two(L)) / 0.09, [`That lane was an open door. ${N(w)} made ${twos(W)} of ${your(w)} twos, ${name(l)} ${twos(L)}.`, `${N(w)} got whatever ${w ? 'they' : 'you'} wanted in there. ${twos(W)} on twos, ${name(l)} ${twos(L)}.`]);
  const rest = ([0, 1] as const).map((s) => of(s).filter((x) => !x.five)), pts = rest.map((x) => x.reduce((v, y) => v + y.l.pts, 0));
  if (rest[w].length) {
    const sub = top(rest[w], (x) => x.l.pts);
    say('bench', w, Math.max((pts[w] - pts[l]) / 12, sub.l.pts / 15), [sub.l.pts >= 12 && `${called(sub.p)} got up from the bench and had ${sub.l.pts}. Nobody saw him coming.`, `${cap(your(w))} bench had ${pts[w]} points, ${w ? 'yours' : 'theirs'} ${pts[l]}. Somebody wake them up.`]);
  }
  if (Math.abs(d) <= 5) {
    const miss = L.fta - L.ftm, sad = top(of(l), (x) => x.l.fta - x.l.ftm), his = sad.l.fta - sad.l.ftm, by = `${cap(wordOf(Math.abs(d)))} point${Math.abs(d) === 1 ? '' : 's'}`;
    say('close', l, 2.4 - Math.abs(d) * 0.2, [miss >= Math.abs(d) && `${by} in it, and ${name(l)} missed ${wordOf(miss)} free throws. That one hurts for a week.`, his >= Math.abs(d) && his >= 3 && `${by} in it, and ${called(sad.p)} missed ${wordOf(his)} free throws. He didn’t sleep.`, miss < Math.abs(d) && (Math.abs(d) <= 3 ? `${by} in it. One more shot, and we’d be talking about something else.` : `${by} in it. ${N(l)} could taste it.`)]);
  }
  if (Math.abs(d) >= 18) say('easy', l, Math.abs(d) / 13, [`${N(l)} lost by ${Math.abs(d)}. That wasn’t a game, that was a funeral.`, `${N(l)} shot ${pc(L.fgm, L.fga)} and lost by ${Math.abs(d)}. Burn the tape.`, `${Math.abs(d)} points. I went to make a sandwich, and I didn’t come back.`]);
  for (const s of [w, l] as const) {
    const [a, b] = of(s).sort((x, y) => y.l.pts - x.l.pts);
    if (b && a.l.pts + b.l.pts >= 0.5 * sums[s].pts) say('two', s, per(a.l.pts + b.l.pts, sums[s].pts) / 0.42, [`${called(a.p)} and ${called(b.p)} had ${a.l.pts + b.l.pts} of ${your(s)} ${sums[s].pts}. The rest came along for the ride.`, s === l && `${called(a.p)} had ${a.l.pts}, ${called(b.p)} ${b.l.pts}. The other ${wordOf(of(s).filter((x) => x.l.min >= 5).length - 2)} had ${sums[s].pts - a.l.pts - b.l.pts}, and that’s how you lose.`]);
  }
  const wall = top(all, (x) => x.l.blk), eyes = top(all, (x) => x.l.ast);
  say('blocks', wall.s, wall.l.blk / 4, [`${called(wall.p)} blocked ${wordOf(wall.l.blk)} shots.${wall.s === l ? ` ${N(l)} lost anyway.` : ' After that, nobody wanted to go in there.'}`], wall, wall.l.blk);
  say('passes', eyes.s, eyes.l.ast / 11, [`${called(eyes.p)} had ${eyes.l.ast} assists.${eyes.s === l ? ` It’s not his fault ${name(l)} lost.` : ' The whole team ate.'}`, eyes.l.pts >= 20 && `${eyes.l.pts} points and ${eyes.l.ast} assists. ${called(eyes.p)} did everything but sell the tickets.`], eyes, eyes.l.ast);
  // a night without anything special still has a best man and a better team
  if (out.length < 4) {
    if (!out.some((x) => x.p === big.p)) out.push({ topic: 'man', side: big.s, loud: 0.8, text: [`Nobody could top ${B} and his ${big.l.pts}.`], p: big.p, n: big.l.pts });
    if (!out.some((x) => x.topic === 'inside')) out.push({ topic: 'inside', side: w, loud: 0.7, text: [`${N(w)} shot ${pc(W.fgm, W.fga)} from the field, ${name(l)} ${pc(L.fgm, L.fga)}. Simple as that.`] });
    if (!out.some((x) => x.topic === 'cold')) out.push({ topic: 'cold', side: l, loud: 0.6, text: [`${N(l)} hit ${L.tpm} threes, ${name(w)} hit ${W.tpm}. Do the math.`] });
  }
  return out.filter((x) => x.text.length).sort((x, y) => y.loud - x.loud);
}
/** The man of the night, if there was one: a great one, or a star who had nothing. */
export function manOf(t: SeriesTalk, g: SeriesNight): { p: PlayerSpan; pts: number; big: boolean } | null {
  const x = topicsOf(t, g).find((v) => v.p && (v.topic === 'man' || v.topic === 'flat'));
  return x ? { p: x.p!, pts: x.n!, big: x.topic === 'man' } : null;
}
/** What goes on from game to game, the loudest first. */
function seriesSo(t: SeriesTalk): { key: string; loud: number; text: string; ends: string[]; side: 0 | 1 }[] {
  const n = t.games.length, out: { key: string; loud: number; text: string; ends: string[]; side: 0 | 1 }[] = [], T = t.teams[1].name, by = t.games.map((g) => g.final[0] - g.final[1]);
  if (n < 2) return out;
  const add = (key: string, side: 0 | 1, loud: number, text: string, ...ends: string[]) => loud >= 1 && out.push({ key, side, loud, text, ends }), sums = [0, 1].map((s) => sum(t.games.flatMap((g) => g.lines[s])));
  for (const s of [0, 1] as const)
    for (const p of t.teams[s].five) {
      const l = t.games.flatMap((g) => g.lines[s].filter((x) => x.spanId === p.id).map((x) => x.line)), of = (k: keyof BoxLineStats) => l.reduce((v, x) => v + x[k], 0), usual = t.teams[s].usual[p.id] ?? 0, now = of('pts') / Math.max(1, l.length), P = called(p);
      if (l.length < n) continue;
      if (of('tpa') >= 6 * n) add(`${p.id} arc`, s, per(of('tpm'), of('tpa')) < 0.28 ? 1.5 + (0.28 - per(of('tpm'), of('tpa'))) * 8 : per(of('tpm'), of('tpa')) > 0.46 ? 1.6 : 0, `${P} is ${of('tpm')} of ${of('tpa')} from three in the series.`, ...(per(of('tpm'), of('tpa')) < 0.28 ? ['Somebody hide the ball from him.', 'He keeps shooting, and I keep covering my eyes.', 'That basket got smaller.'] : ['Somebody put a hand in his face.', 'That basket got bigger.', 'I’ve stopped counting.']));
      if (usual >= 15 && Math.abs(now - usual) >= 5) add(`${p.id} pts`, s, Math.abs(now - usual) / 4, `${P} had ${Math.round(usual)} a game in the season. In the series it’s ${Math.round(now)}.`, ...(now > usual ? ['He lives for this.', 'This is his time of the year.', 'Somebody made him angry.'] : ['Somebody wake him up.', 'He can’t wait for the summer.', 'I don’t recognize the man.']));
      if (of('reb') >= 13.5 * n) add(`${p.id} reb`, s, 1.4, `${P} has ${of('reb')} rebounds in ${wordOf(n)} games.`, 'He could leave some for the others.', 'He’s doing it alone.');
      if (of('tov') >= 4.4 * n) add(`${p.id} tov`, s, 1.4, `${P} has lost the ball ${of('tov')} times in ${wordOf(n)} games.`, 'It burns his hands.', 'Somebody else should carry it.');
    }
  const run = (() => { let k = 1; while (k < n && by[n - 1 - k] > 0 === by[n - 1] > 0) k++; return k; })(), ahead: 0 | 1 = by[n - 1] > 0 ? 0 : 1, small = Math.max(...by.map(Math.abs)), threes = sums[0].tpm - sums[1].tpm, lost = by.filter((x) => x > 0 !== by[n - 1] > 0), beat = by.filter((x) => x > 0 === by[n - 1] > 0);
  if (small <= 8) add('close', ahead, 1.9, `${cap(wordOf(n))} games, and nobody has won by more than ${small}.`, 'My heart can’t take this.', 'I need a doctor.');
  if (run >= 3) add('run', ahead, 1.8, `${ahead ? `${cap(T)} have` : 'You have'} won ${wordOf(run)} in a row, by ${listed(by.slice(n - run).map(Math.abs))}.`, 'It’s getting ugly.', 'Somebody stop them.');
  else if (lost.length && beat.length && Math.min(...lost.map(Math.abs)) >= 14 && Math.max(...beat.map(Math.abs)) <= 7) add('odd', ahead, 1.7, `${ahead ? cap(T) : 'You'} won by ${listed(beat.map(Math.abs))}, and lost by ${listed(lost.map(Math.abs))}.`, 'Explain that to me.');
  if (Math.abs(threes) >= 5 * n) add('threes', threes > 0 ? 0 : 1, Math.abs(threes) / n / 4, `${threes > 0 ? 'You' : cap(T)} have hit ${Math.abs(threes)} threes more in ${wordOf(n)} games.`, 'That’s the whole series.', 'That’s a lot of points to find somewhere else.');
  if (n === 6) {
    const all = by.reduce((x, y) => x + y, 0);
    add('six', all >= 0 ? 0 : 1, 3, all ? `Six games, and ${all > 0 ? 'you' : T} have ${Math.abs(all)} point${Math.abs(all) === 1 ? '' : 's'} more than ${all > 0 ? T : 'you'}.` : `Six games, and it’s ${sums[0].pts} points each.`);
  }
  return out.sort((x, y) => y.loud - x.loud);
}

export function seriesDesk(t: SeriesTalk): SeriesVoice[] {
  const picks = picksOf(t), pair = pairOf(t, picks), turn = hashSeed(`${t.seed}:turn`) % 97, T = t.teams[1].name;
  const voice = (who: Speaker, text: string, n: number): SeriesVoice => {
    const { side, games } = picks.get(who)!, wins = [0, 1].map((s) => t.games.slice(0, n).filter((g) => (g.final[0] > g.final[1] ? 0 : 1) === s).length);
    return { who, text: spoken(who, text, mulberry32(hashSeed(`${t.seed}:${n}:${who}`))()), pick: { side, games, gone: wins[1 - side] > games - 4 } };
  };
  const others = SPEAKERS.filter((w) => !pair.includes(w));
  if (!t.games.length) return before(t, picks, pair, others, turn).map(([who, text]) => voice(who, text, 0));
  // everything said up to now: nobody comes back with the same fact, and the third chair changes
  const told = new Set<string>(), been: Speaker[] = [];
  let out: SeriesVoice[] = [];
  for (let n = 1; n <= t.games.length; n++) {
    const now: SeriesTalk = { ...t, games: t.games.slice(0, n) }, g = t.games[n - 1], facts = topicsOf(t, g), so = seriesSo(now).filter((x) => !told.has(x.key)), won: 0 | 1 = g.final[0] > g.final[1] ? 0 : 1, right = pair[won], wrong = pair[1 - won], used = new Set<Topic>(), named = new Set<PlayerSpan>();
    const kind = (x: Said) => `${x.topic}:${x.side}:${x.p?.id ?? ''}`;
    // one man, one mention a night; what was said after the last game waits
    const free = (side?: 0 | 1) => facts.filter((x) => !used.has(x.topic) && !(x.p && named.has(x.p)) && (side === undefined || x.side === side)), rank = (who: Speaker) => (x: Said) => x.loud + (LENS[who].night.includes(x.topic) ? 1.1 - 0.2 * LENS[who].night.indexOf(x.topic) : 0) - (told.has(kind(x)) ? 1.2 : 0) - (x.text.every((s) => told.has(s)) ? 9 : 0) - (x.p && x.topic === 'man' && hatesByName(who, x.p) ? 1 : 0);
    const tell = (who: Speaker, l: Said[]): string | null => {
      if (!l.length) return null;
      const f = rank(who), x = l.reduce((a, b) => (f(b) > f(a) ? b : a));
      used.add(x.topic);
      if (x.p) named.add(x.p);
      told.add(kind(x));
      // the way that doesn't bring up a man somebody has just talked about
      const left = x.text.filter((v) => !told.has(v)), fine = left.filter((s) => ![...named].some((p) => p !== x.p && s.includes(called(p)))), fresh = fine.filter((s) => !told.has(endOf(s))), other = fresh.length ? fresh : fine;
      const s = at(other.length ? other : left.length ? left : x.text, turn + n + SPEAKERS.indexOf(who));
      for (const m of t.teams.flatMap((y) => y.men)) if (s.includes(called(m))) named.add(m);
      told.add(s).add(endOf(s));
      return s;
    };
    const trend = (l: typeof so) => {
      const x = l.find((y) => !told.has(y.key) && ![...named].some((p) => y.key.startsWith(p.id)));
      if (!x) return null;
      const end = x.ends.find((e) => !told.has(e));
      told.add(x.key);
      if (end) told.add(end);
      return end ? `${x.text} ${end}` : x.text;
    };
    const tired = at(others.filter((w) => !been.slice(-6).includes(w)), turn * 7 + n * 5), who = tired;
    been.push(who);
    const a = tell(right, free()) ?? 'They were just better last night. It happens.';
    const theirs: 0 | 1 = won ? 0 : 1, left = 4 - now.games.filter((x) => (x.final[0] > x.final[1] ? 0 : 1) === won).length, { games, side } = picks.get(wrong)!, lost = 4 - left, just = lost === games - 3 && lost > 0;
    // his pick has just become impossible: that is what he has to talk about
    const b = (just && left > 0 ? at([`I had ${side ? T : 'you'} in ${wordOf(games)}. ${games === 4 ? 'So much for the sweep.' : 'That one is gone.'}`, `I said ${side ? T : 'you'} in ${wordOf(games)}. It takes ${wordOf(games + 1)} now${games < 6 ? ', at least' : ''}.`, `${side ? cap(T) : 'You'} in ${wordOf(games)} was my pick. It can’t happen any more.`], turn + SPEAKERS.indexOf(wrong)) : null) ?? (n % 2 ? null : trend(so.filter((x) => x.side === theirs))) ?? tell(wrong, free(theirs)) ?? tell(wrong, free()) ?? 'I have nothing for you today.';
    const c = (n % 2 && n !== 1 ? trend(so) : null) ?? (n === 6 ? trend(so) : null) ?? tell(who, free()) ?? trend(so) ?? `${cap(called(best(t.teams[won])))} played ${Math.round(g.lines[won].find((x) => x.spanId === best(t.teams[won]).id)?.line.min ?? 0)} minutes.`;
    out = [voice(right, a, n), voice(wrong, b, n), voice(who, c, n)];
  }
  return out;
}
/** Before the first game: a word about somebody each of the two believes in, and what the season says. */
function before(t: SeriesTalk, picks: ReturnType<typeof picksOf>, pair: [Speaker, Speaker], others: Speaker[], turn: number): [Speaker, string][] {
  const told = new Set<string>(), T = t.teams[1].name, names = ([0, 1] as const).map((s) => stars(t, s));
  const met = t.met?.length ? (() => {
    const l = t.met!, w = l.filter((x) => x > 0).length, all = w === l.length || !w, by = listed(l.map(Math.abs)), k = l.length;
    if (all) return `${w ? 'You beat them' : `${cap(T)} beat you`} ${k === 1 ? `by ${by} in the season` : `${k === 2 ? 'both times' : `all ${wordOf(k)} times`} this season, by ${by}`}. ${w ? 'They haven’t forgotten.' : 'You remember.'}`;
    return `You played them ${wordOf(k)} times this season. You won ${wordOf(w)}, by ${listed(l.filter((x) => x > 0))}, and lost by ${listed(l.filter((x) => x < 0).map(Math.abs))}.`;
  })() : null;
  // what he reads in a team's season: his own kind of number first, then the loudest
  const read = (who: Speaker, s: 0 | 1, good: boolean): string | null => {
    const l = (t.facts?.[s] ?? []).filter((x) => x.good === good && x.next && !told.has(`${s}${x.key}`)), x = LENS[who].season.flatMap((k) => l.filter((y) => y.key === k))[0] ?? l[0];
    if (!x) return null;
    told.add(`${s}${x.key}`);
    return seasonLine(s ? cap(T) : 'You', x);
  };
  const scorer = (s: 0 | 1): string => {
    const u = (k: 0 | 1) => t.teams[k].five.map((p) => ({ p, v: t.teams[k].usual[p.id] ?? 0 })).sort((a, b) => b.v - a.v), [x, y] = u(s), o = u(s ? 0 : 1)[0], N = `${called(x.p)} had ${x.v.toFixed(1)} a game this season`;
    return x.v >= o.v + 4 ? `${N}. Nobody on ${s ? 'your team' : T} had more than ${o.v.toFixed(1)}.` : `${N}, and ${called(y.p)} had ${y.v.toFixed(1)}.`;
  };
  const word = (who: Speaker): [Speaker, string] => {
    const s = picks.get(who)!.side, line = starLine(who, names[s]);
    return [who, line ?? read(who, s, true) ?? read(who, s ? 0 : 1, false) ?? scorer(s)];
  };
  // the favourite's man first, then the other one, then somebody who looks at how they did in the season
  const [a, b] = t.chance >= 0.5 ? pair : ([pair[1], pair[0]] as const), third = at(others, turn), s = picks.get(third)!.side, first = word(a), second = word(b), his = starLine(third, names[s]), own = his === first[1] || his === second[1] ? undefined : his;
  return [first, second, [third, (met && turn % 3 ? met : null) ?? (own && turn % 2 ? own : null) ?? read(third, s, true) ?? read(third, s ? 0 : 1, false) ?? met ?? own ?? scorer(s)]];
}

/** One of them in a time-out, about something he has seen in this game. Somebody else every time, and something else. `facts`: the loudest first. */
export function timeoutVoice(seed: string, nth: number, facts: BenchFact[]): { who: Speaker; text: string } | null {
  if (!facts.length) return null;
  const turn = hashSeed(`${seed}:bench`), who = at(SPEAKERS, turn + nth * 7), l = facts.slice(0, 4), own = l.find((x) => LENS[who].night.includes(x.topic)), x = own && nth % 2 ? own : at(l, nth);
  return { who, text: spoken(who, x.text, mulberry32(hashSeed(`${seed}:${nth}`))(), 100) };
}
export interface BenchFact {
  topic: Topic;
  text: string;
  loud: number;
}
/** What there is to see in a game that is still on. `not`: the man the screen already talks about. */
export function benchFacts(t: Pick<SeriesTalk, 'teams'>, lines: SeriesNight['lines'], seconds: [number, number], not?: PlayerSpan): BenchFact[] {
  const all = menOn(t, { lines }).filter((x) => x.p !== not), sums = lines.map(sum), out: BenchFact[] = [], T = t.teams[1].name, N = (s: number) => (s ? cap(T) : 'You'), n = (s: number) => (s ? T : 'you');
  const say = (topic: Topic, loud: number, text: string) => loud >= 1 && out.push({ topic, loud, text }), trips = Math.max(1, sums[0].fga / 88);
  for (const s of [0, 1] as const) {
    const o = s ? 0 : 1, a = sums[s], b = sums[o];
    const tip = (theirs: string, yours: string) => (s ? theirs : yours);
    if (a.tpa >= 6) say('arc', (a.tpm - b.tpm) / (1 + 3 * trips), `${N(s)} have hit ${a.tpm} threes, ${n(o)} ${b.tpm}. ${tip('Get a hand up.', 'Don’t stop now.')}`), say('cold', (0.3 - per(a.tpm, a.tpa)) / 0.07, `${N(s)} are ${a.tpm} of ${a.tpa} from three. ${tip('The rim is on your side.', 'It hurts to watch.')}`);
    const loose = top(all.filter((x) => x.s === s), (x) => x.l.tov);
    say('lost', (a.tov - b.tov) / (1 + 3 * trips), `${N(s)} have thrown it away ${a.tov} times, ${loose.l.tov >= 3 ? `${called(loose.p)} ${times(loose.l.tov)}` : `${n(o)} ${b.tov}`}. ${tip('Keep your hands out.', 'Hold on to it.')}`);
    say('boards', (seconds[s] - seconds[o]) / 3.5, `${N(s)} have ${wordOf(seconds[s])} second shots, ${n(o)} have ${wordOf(seconds[o])}. ${tip('Box somebody out.', 'Keep jumping.')}`);
    say('line', (a.fta - b.fta) / (2 + 6 * trips), `${N(s)} have been to the line ${a.fta} times, ${n(o)} ${b.fta}. ${tip('Keep your hands down.', 'Keep going at them.')}`);
    if (a.fta - a.ftm >= 4) say('close', (a.fta - a.ftm) / 4, `${N(s)} have missed ${wordOf(a.fta - a.ftm)} free throws. ${tip('Free gifts.', 'They’re free, for crying out loud.')}`);
    for (const x of all.filter((y) => y.s === s)) {
      if (a.pts >= 20 && x.l.pts >= 0.36 * a.pts) say('two', x.l.pts / a.pts / 0.33, `${called(x.p)} has ${x.l.pts} of ${s ? 'their' : 'your'} ${a.pts}. ${tip('Somebody do something about him.', 'He’s carrying all of you.')}`);
      if (x.five && x.usual >= 18 && x.l.min >= 9 && x.l.pts <= 0.35 * (x.usual * x.l.min) / 36) say('flat', 1.6, `${called(x.p)} has ${x.l.pts ? wordOf(x.l.pts) : 'no points'}${x.l.fga ? ` on ${wordOf(x.l.fga)} shot${x.l.fga === 1 ? '' : 's'}` : ''}. He had ${Math.round(x.usual)} a game. ${tip('Don’t wake him up.', 'Get him going.')}`);
      if (x.l.pf >= 4 && x.l.pf < 6) say('close', 1.2 + (x.l.pf - 4) * 0.5, `${called(x.p)} has ${wordOf(x.l.pf)} fouls. ${tip('Go right at him.', x.l.pf > 4 ? 'One wrong step, and he’s gone.' : 'Keep an eye on him.')}`);
      if (x.l.blk >= 3) say('blocks', x.l.blk / 2.5, `${called(x.p)} has blocked ${wordOf(x.l.blk)} shots. ${tip('Stay out of his kitchen.', 'They’re afraid to go in there.')}`);
      if (x.l.ast >= 6) say('passes', x.l.ast / 6, `${called(x.p)} has ${wordOf(x.l.ast)} assists. ${tip('He sees everything out there.', 'Everybody eats.')}`);
      if (!x.five && x.l.pts >= 7) say('bench', x.l.pts / 6, `${called(x.p)} has ${wordOf(x.l.pts)} off the bench. ${tip('Nobody warned you about him.', 'Leave that man in.')}`);
    }
  }
  if (out.length < 2) for (const s of [1, 0] as const) if (sums[s].fga >= 6) out.push({ topic: 'inside', loud: 0.5, text: `${N(s)} have hit ${wordOf(sums[s].fgm)} of ${wordOf(sums[s].fga)} shots. Long way to go.` });
  return out.sort((x, y) => y.loud - x.loud);
}
