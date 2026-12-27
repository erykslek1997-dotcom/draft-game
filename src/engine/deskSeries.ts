import type { PlayerSpan } from '../data/schema';
import { nicknameFor, surnameOf } from '../data/nicknames';
import { loves, hates, hatesByName } from './deskTastes';
import { GRUDGE, TOPICS, VOICES, type Speaker, type Topic, type Voice } from './deskSeriesTalk';
import type { BoxLineStats } from './liveGame';
import { offenseRating } from './ratingScale';
import { hashSeed, mulberry32 } from './rng';

/**
 * The experts around a playoff series: three of them before it and after every game (2026-12-26, the user: "zamiast smutnych statystyk
 * można wykorzystać panel ekspertów"). One of them picks you and one picks them, before the first game, and both stay with it to the end.
 * The third one talks about what decided last night. A pick is an opinion: the favourite gets more of them, that is all.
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
}
export interface SeriesVoice {
  who: Speaker;
  text: string;
  /** His pick from before the series: 0 is you. `gone`: it can't come true any more. */
  pick: { side: 0 | 1; games: number; gone: boolean };
}
const SPEAKERS = Object.keys(VOICES) as Speaker[];
/** They like to be the only one who is right. */
const CONTRARY: Speaker[] = ['jert', 'moonbat'];
const called = (p: PlayerSpan) => nicknameFor(p.playerName) ?? surnameOf(p.playerName);
const at = <T,>(l: readonly T[], n: number): T => l[((n % l.length) + l.length) % l.length];

type Words = { you?: string; them?: string; T?: string; p?: string; n?: number };
/** The blanks filled in, and a capital where a sentence begins with one of them. Moonbat has no capitals. */
function fill(text: string, w: Words, who: Speaker): string {
  const s = text.replace(/\{(you|them|T|p|n)\}/g, (_, k: keyof Words) => String(w[k] ?? ''));
  return who === 'moonbat' ? s : s.replace(/(^|[.!?] )(the )/g, (_, a: string) => `${a}The `);
}
/** Whom he means by the best man of a team: never one he can't stand. */
const starFor = (who: Speaker, side: SeriesSide) => {
  const l = [...side.five].sort((a, b) => offenseRating(b) - offenseRating(a));
  return l.slice(0, 3).find((p) => loves(who, p)) ?? l.find((p) => !hates(who, p)) ?? l[0];
};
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
/** The two who are on all series long: one with you, one against you. */
function pairOf(t: SeriesTalk, picks: ReturnType<typeof picksOf>): [Speaker, Speaker] {
  const rng = mulberry32(hashSeed(`${t.seed}:pair`)), stake = (who: Speaker) => t.teams.flatMap((s) => s.five).filter((p) => loves(who, p) || hatesByName(who, p)).length;
  const order = [...SPEAKERS].map((who) => ({ who, v: rng() + 0.25 * Math.min(2, stake(who)) })).sort((a, b) => b.v - a.v).map((x) => x.who);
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

type Total = Pick<BoxLineStats, 'fgm' | 'fga' | 'tpm' | 'tpa' | 'fta' | 'reb' | 'tov' | 'pts'>;
const sum = (l: SeriesLine[]): Total => l.reduce((v, { line }) => ({ fgm: v.fgm + line.fgm, fga: v.fga + line.fga, tpm: v.tpm + line.tpm, tpa: v.tpa + line.tpa, fta: v.fta + line.fta, reb: v.reb + line.reb, tov: v.tov + line.tov, pts: v.pts + line.pts }), { fgm: 0, fga: 0, tpm: 0, tpa: 0, fta: 0, reb: 0, tov: 0, pts: 0 });
/** What one can say about last night, the loudest first. Only what is in the box score, and only from the side it helped or hurt. */
export function topicsOf(t: SeriesTalk, g: SeriesNight): { topic: Topic; us: boolean; loud: number }[] {
  const [a, b] = g.lines.map(sum), d = g.final[0] - g.final[1], won = d > 0, share = (x: Total) => x.tpm / Math.max(1, x.tpa), two = (x: Total) => (x.fgm - x.tpm) / Math.max(1, x.fga - x.tpa);
  const rest = ([0, 1] as const).map((s) => g.lines[s].reduce((v, l) => v + (t.teams[s].five.some((p) => p.id === l.spanId) ? 0 : l.line.pts), 0)), out: { topic: Topic; us: boolean; loud: number }[] = [];
  const say = (topic: Topic, us: boolean, loud: number) => loud >= 1 && out.push({ topic, us, loud });
  // a good night of yours explains a win, theirs a loss: the other way round it explains nothing
  if (won) {
    if (a.tpa >= 20) say('arc', true, (share(a) - 0.36) / 0.06);
    if (b.tpa >= 20) say('cold', true, (0.36 - share(b)) / 0.07);
    say('inside', true, (two(a) - 0.56) / 0.06);
  } else {
    if (b.tpa >= 20) say('arc', false, (share(b) - 0.36) / 0.06);
    if (a.tpa >= 20) say('cold', false, (0.36 - share(a)) / 0.07);
    say('inside', false, (two(b) - 0.56) / 0.06);
  }
  const k = won ? 1 : -1;
  say('boards', won, (k * (a.reb - b.reb)) / 9);
  say('lost', won, (k * (b.tov - a.tov)) / 6);
  say('line', won, (k * (a.fta - b.fta)) / 11);
  say('bench', won, (k * (rest[0] - rest[1])) / 14);
  if (Math.abs(d) <= 4) say('close', won, 2.2 - Math.abs(d) * 0.2);
  if (Math.abs(d) >= 18) say('easy', won, Math.abs(d) / 13);
  return out.sort((x, y) => y.loud - x.loud);
}
/** The man of the night, if there was one: a great one, or a star who had nothing. */
export function manOf(t: SeriesTalk, g: SeriesNight): { p: PlayerSpan; pts: number; big: boolean } | null {
  const all = ([0, 1] as const).flatMap((s) => g.lines[s].flatMap((l) => {
    const p = t.teams[s].men.find((x) => x.id === l.spanId);
    return p ? [{ p, pts: l.line.pts, min: l.line.min, usual: t.teams[s].usual[p.id] ?? 0, star: p === best(t.teams[s]) }] : [];
  }));
  const top = all.reduce((x, y) => (y.pts > x.pts ? y : x), all[0]);
  if (top && (top.pts >= 34 || (top.pts >= 26 && top.pts >= 1.4 * top.usual))) return { p: top.p, pts: top.pts, big: true };
  const flat = all.find((x) => x.star && x.min >= 20 && x.usual >= 15 && x.pts <= 0.55 * x.usual);
  return flat ? { p: flat.p, pts: flat.pts, big: false } : null;
}

export function seriesDesk(t: SeriesTalk): SeriesVoice[] {
  const picks = picksOf(t), pair = pairOf(t, picks), n = t.games.length, wins = [0, 1].map((s) => t.games.filter((g) => (g.final[0] > g.final[1] ? 0 : 1) === s).length), last = t.games[n - 1];
  const turn = hashSeed(`${t.seed}:turn`) % 97, T = t.teams[1].name;
  const words = (who: Speaker): Words => ({ you: called(starFor(who, t.teams[0])), them: called(starFor(who, t.teams[1])), T });
  const voice = (who: Speaker, text: string, w: Words = words(who)): SeriesVoice => {
    const { side, games } = picks.get(who)!;
    return { who, text: fill(text, w, who), pick: { side, games, gone: wins[1 - side] > games - 4 } };
  };
  const others = (l: Speaker[]) => l.filter((w) => !pair.includes(w)), line = (who: Speaker, k: 'you' | 'them' | 'up' | 'down' | 'way') => at(VOICES[who][k], turn + n);
  if (!last) {
    // the favourite's man first, then the other one, then somebody who knows how to play it
    const [a, b] = t.chance >= 0.5 ? pair : ([pair[1], pair[0]] as const), third = at(others(SPEAKERS), turn);
    const plain = { ...words(third), you: called(best(t.teams[0])), them: called(best(t.teams[1])) };
    return [voice(a, line(a, picks.get(a)!.side ? 'them' : 'you')), voice(b, line(b, picks.get(b)!.side ? 'them' : 'you')), voice(third, line(third, 'way'), plain)];
  }
  const won: 0 | 1 = last.final[0] > last.final[1] ? 0 : 1, right = pair[won], wrong = pair[1 - won], tied = wins[0] === wins[1];
  const say = (who: Speaker, how: 'up' | 'down') => voice(who, tied && n === 6 ? VOICES[who].seven : tied && how === 'down' ? VOICES[who].tied : line(who, how));
  // the third chair: somebody else after every game
  const been: Speaker[] = [];
  let third: SeriesVoice | null = null;
  for (let k = 1; k <= n; k++) {
    third = guest(t, k, others(SPEAKERS), been, turn, voice);
    been.push(third.who);
  }
  return [say(right, 'up'), say(wrong, 'down'), third!];
}
/** After game `n`: about the man of the night, or about what decided it. They take turns, unless there was only one of them. */
function guest(t: SeriesTalk, n: number, able: Speaker[], been: Speaker[], turn: number, voice: (who: Speaker, text: string, w?: Words) => SeriesVoice): SeriesVoice {
  const g = t.games[n - 1], man = manOf(t, g), had = t.games.slice(0, n - 1).map((x) => topicsOf(t, x)[0]), topics = topicsOf(t, g), topic = topics.find((x) => !had.some((y) => y && y.topic === x.topic && y.us === x.us)) ?? topics[0];
  const fresh = (l: Speaker[]) => {
    const now = l.filter((w) => able.includes(w) && w !== been[been.length - 1]), left = now.filter((w) => !been.includes(w));
    return left.length ? left : now;
  };
  const lines = topic ? TOPICS[topic.topic][topic.us ? 'us' : 'them'] : [], talk = fresh(lines.map((x) => x[0]));
  if (man && (!talk.length || man.pts >= 40 || n % 2 === 1)) {
    const { p, pts, big } = man, w: Words = { p: called(p), n: pts }, fans = fresh(SPEAKERS.filter((x) => loves(x, p))), foes = fresh(SPEAKERS.filter((x) => hatesByName(x, p) && x !== 'moonbat'));
    if (big && foes.length && (turn + n) % 3 === 0) return voice(at(foes, turn + n), at(GRUDGE, turn + n), w);
    const who = at(big && fans.length ? fans : fresh(SPEAKERS.filter((x) => !hates(x, p))), turn + n * 5);
    return voice(who, big ? at(VOICES[who].big, turn + n) : VOICES[who].cold, w);
  }
  if (talk.length) {
    const who = at(talk, turn + n);
    return voice(who, lines.find((x) => x[0] === who)![1]);
  }
  const who = at(fresh(SPEAKERS), turn + n * 5);
  return voice(who, at(VOICES[who].way, turn + n), { you: called(best(t.teams[0])), them: called(best(t.teams[1])), T: t.teams[1].name });
}

/** One of them in a time-out: about the man who hurts you, or about how it stands. Somebody else every time. `best`: the first men of both teams. */
export function timeoutVoice(seed: string, nth: number, hurts: PlayerSpan | null, lead: number, best: [PlayerSpan, PlayerSpan]): { who: Speaker; text: string } {
  const turn = hashSeed(`${seed}:bench`), who = at(SPEAKERS, turn + nth * 7), v: Voice = VOICES[who];
  if (hurts && (lead < 8 || nth % 2 === 0)) return { who, text: fill(v.hurt, { p: called(hurts) }, who) };
  return { who, text: lead ? (lead > 0 ? v.ahead : v.behind) : fill(at(v.way, turn), { you: called(best[0]), them: called(best[1]) }, who) };
}
