import momentData from '../data/moments.json';
import ringData from '../data/rings.json';
import { draftPool } from '../data/draftPool';
import type { PlayerSpan } from '../data/schema';
import { allStarYears } from '../engine/allStarLookup';
import { activeDraftPool } from '../engine/draft';
import type { BoxLineStats } from '../engine/liveGame';
import type { SeasonAwards, SeasonPlayerLine } from '../engine/liveSeason';
import { isBannedOldWindow } from '../engine/oldEra';
import { primeOf } from '../engine/prime';
import { careerAwards } from '../engine/spanAwards';
import { collectChanges, collectDraft, collectOne, collection, hunts, newsOf, todays, type BestNight, type Change, type Honor, type Mine, type Near } from './collection';

/**
 * The special cards of The Collection (2027-01-01, the user: "coś w stylu fify", "bardziej mi chodziło o kilka rodzajów", "można się
 * pobawić ratingami, np 81 Point game może mieć 124 prime"): for a man you have, up to five kinds more than his regular one, each with
 * a PRIME of its own and something he has to do for you first. They are for The Collection: no card of these plays in a draft.
 */
export type Kind = 'regular' | 'moment' | 'award' | 'champion' | 'rookie' | 'night';
export interface SpecialCard {
  key: string;
  kind: Kind;
  /** On the card: "81 points", "MVP", and the line under it. */
  big: string;
  sub: string;
  prime: number;
  /** What it was. */
  about: string;
  /** How it becomes yours. */
  how: string;
  /** On the day of the night itself: what it takes on any other day. */
  usual?: string;
}
type Stat = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'tpm';
/** A famous night: its box score is from Basketball-Reference, `need` is what he has to do for you (`po`: in the playoffs). */
export interface Moment {
  id: string;
  who: string;
  big: string;
  date: string;
  prime: number;
  about: string;
  need: [Stat, number] | ['one'] | ['close'];
  po?: 1;
}
const moments = momentData.list as unknown as Moment[], rings = ringData.years as Record<string, number[]>;
const momentsBy = moments.reduce((x, m) => x.set(m.who, [...(x.get(m.who) ?? []), m]), new Map<string, Moment[]>());

const momentById = new Map(moments.map((m) => [m.id, m]));
const monthDay = () => new Date().toLocaleDateString('sv-SE').slice(5);
/** Its anniversary (2027-01-01): that day a card takes a fifth less, and no playoffs. Everyone can still earn it on any other day. */
const isToday = (m: Moment) => m.date.slice(5) === monthDay();
const onItsDay = (m: Moment): Moment => ({ ...m, po: undefined, need: m.need[0] === 'one' || m.need[0] === 'close' ? m.need : [m.need[0], Math.ceil(m.need[1] * 0.8)] });
/** Tonight's famous nights, the greatest first. */
export const momentsToday = (): Moment[] => moments.filter(isToday).sort((a, b) => b.prime - a.prime);
for (const m of momentsToday()) todays.set(m.who, [...(todays.get(m.who) ?? []), `m:${m.id}`]);

/** How many drafts of yours make a rookie card, and the worth (game score) of a night that makes one. */
export const ROOKIE_AFTER = 10, NIGHT_FROM = 32;
/** The men of old play no seasons here, so nobody can name them MVP: this many wins of yours instead. */
const ELDER_WINS = 3;
/** A game's worth in one number (Hollinger's game score, rebounds of both kinds alike). */
export const worthOf = (l: BoxLineStats): number => l.pts + 0.4 * l.fgm - 0.7 * l.fga - 0.4 * (l.fta - l.ftm) + 0.4 * l.reb + l.stl + 0.7 * l.ast + 0.7 * l.blk - l.tov - 0.4 * l.pf;
/** PRIME of a night of yours: half its points, half its worth. */
export const nightPrime = (b: BestNight): number => Math.round(60 + 0.45 * (b[0] + b[5]));

const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const num = (n: number) => NUM[n] ?? String(n);
const season = (end: number) => `${end - 1}-${String(end % 100).padStart(2, '0')}`;
/** "1991, 92, 93 and 3 more". */
const yearList = (l: number[], show = 5) => {
  const s = l.slice(0, l.length > show ? show - 1 : show).map((y, i) => (i && Math.floor(y / 100) === Math.floor(l[i - 1] / 100) ? String(y % 100).padStart(2, '0') : String(y))).join(', ');
  return l.length > show ? `${s} and ${l.length - show + 1} more` : s;
};
const dated = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
/** What people call him: the last name, or what stands for it. */
export const shortName = (p: string) => p.replace(/ \([^)]*\)$/, '').replace(/ (Jr\.|Sr\.|II|III|IV)$/, '').replace(/^\S+ (?=\S)/, '');

const HONORS: { key: Honor; big: string; many: string; plus: number; how: string }[] = [
  { key: 'mvp', big: 'MVP', many: 'MVPs', plus: 3, how: 'is the MVP of a season on your team' },
  { key: 'fmvp', big: 'Finals MVP', many: 'Finals MVPs', plus: 3, how: 'is the Finals MVP on your team' },
  { key: 'dpoy', big: 'Best defender', many: 'best defender awards', plus: 2, how: 'is the best defender of a season on your team' },
  { key: 'nba', big: 'All-NBA', many: 'All-NBA teams', plus: 2, how: 'makes an All-NBA team while he plays for you' },
  { key: 'def', big: 'All-Defense', many: 'All-Defense teams', plus: 1, how: 'makes an All-Defense team while he plays for you' },
  { key: 'star', big: 'All-Star', many: 'All-Star Games', plus: 1, how: 'is an All-Star on your team' },
];
/** The greatest award of his career, and its years. */
function honorOf(name: string): { h: (typeof HONORS)[number]; years: number[] } | null {
  const a = careerAwards(name), all: Record<Honor, number[]> = { ...a, star: allStarYears(name) }, h = HONORS.find((x) => all[x.key].length);
  return h ? { h, years: all[h.key] } : null;
}
/** By how much a close one is won; on its day a little more will do. */
const margin = (m: Moment) => (m.need[0] === 'one' ? 1 : 2) + (isToday(m) ? 3 : 0);
const needWords = (m: Moment, who: string, within = m.need[0] === 'one' ? 1 : 2): string => {
  const in_ = m.po ? ' in a playoff game' : ' in a game';
  if (m.need[0] === 'one' || m.need[0] === 'close') return `You win a ${m.po ? 'playoff ' : ''}game by ${within === 1 ? 'one point' : `${num(within).toLowerCase()} points or less`} with ${who} on the floor.`;
  const n = m.need[1], what: Record<Stat, string> = { pts: `scores ${n}`, tpm: `makes ${n} threes`, reb: `takes ${n} rebounds`, ast: `has ${n} assists`, stl: `has ${n} steals`, blk: `blocks ${n} shots` };
  return `${who} ${what[m.need[0]]} for you${in_}.`;
};

/**
 * Every man of the game on his one card, in his best years: the All-Time draft's pool (which has no seasons before the three, so Bill
 * Walton is a better man here than there), and the men of the fifties to the seventies whom only Draw Five and The Run deal (2027-01-01:
 * you draft Bill Russell there, so he has to be in it).
 */
const best = new Map(activeDraftPool.map((p) => [p.playerName, p])), elder = new Map<string, PlayerSpan>();
for (const p of draftPool) {
  const all = best.has(p.playerName) ? best : elder, has = all.get(p.playerName);
  if (!(all === best && isBannedOldWindow(p)) && !(has && primeOf(has) >= primeOf(p))) all.set(p.playerName, p);
}
export const collectionPool: PlayerSpan[] = [...best.values(), ...elder.values()];

/** One of the men only Draw Five and The Run deal. */
export const isElder = (name: string): boolean => elder.has(name);

const first = new Map<string, PlayerSpan>();
for (const p of draftPool) if (!first.has(p.playerName) || p.spanLabel < first.get(p.playerName)!.spanLabel) first.set(p.playerName, p);
const memo = new Map<string, SpecialCard[]>();
/** His card in The Collection, whatever seasons of his you drafted. */
const card = new Map(collectionPool.map((p) => [p.playerName, p]));
/** His cards, the regular one first. Your best night is among them once there is one. */
export function cardsOf(any: PlayerSpan, mine?: Mine): SpecialCard[] {
  const p = card.get(any.playerName) ?? any;
  const who = shortName(p.playerName);
  let l = memo.get(p.playerName);
  if (!l) {
    const own = primeOf(p), h = honorOf(p.playerName), won = rings[p.playerName] ?? [], rookie = first.get(p.playerName)!;
    l = [{ key: 'regular', kind: 'regular', big: 'Regular', sub: p.spanLabel, prime: own, about: `His best years, ${p.spanLabel}.`, how: `You draft him in ${elder.has(p.playerName) ? 'Draw Five or The Run' : 'any mode'}.` }];
    for (const m of momentsBy.get(p.playerName) ?? []) l.push({ key: `m:${m.id}`, kind: 'moment', big: m.big, sub: dated(m.date), prime: Math.max(m.prime, own + 3), about: m.about, how: needWords(m, who) });
    if (h) l.push({ key: 'award', kind: 'award', big: h.h.big, sub: h.years.length > 1 ? yearList(h.years) : season(h.years[0]), prime: own + h.h.plus, about: h.years.length > 1 ? `${num(h.years.length)} ${h.h.many}.` : `In ${season(h.years[0])}.`, how: elder.has(p.playerName) ? `You win ${ELDER_WINS} games with ${who}.` : `${who} ${h.h.how}.` });
    l.push({ key: 'champion', kind: 'champion', big: won.length ? (won.length > 1 ? `${num(won.length)} titles` : 'Champion') : 'First title', sub: won.length ? yearList(won) : 'with you', prime: own + 2, about: won.length ? `He won ${won.length > 1 ? `${num(won.length).toLowerCase()} of them` : 'it once'}, in ${yearList(won, 12)}.` : 'He never won one in his career.', how: `You win a title with ${who}.` });
    // where the seasons we have begin in the middle of a career, or are all there is of it, there is no young one to show
    if (rookie.id !== p.id && (rookie.spanLabel >= '1976' || rookie.spanLabel < '1972')) l.push({ key: 'rookie', kind: 'rookie', big: 'First years', sub: rookie.spanLabel, prime: primeOf(rookie), about: `${rookie.box.ppg} points, ${rookie.box.rpg} rebounds and ${rookie.box.apg} assists a game when he came in.`, how: `You draft ${who} ${ROOKIE_AFTER === 10 ? 'ten' : ROOKIE_AFTER} times.` });
    memo.set(p.playerName, l);
  }
  const b = mine?.b, good = b && b[5] >= NIGHT_FROM;
  if (todays.has(p.playerName))
    l = l.map((c) => {
      const m = c.kind === 'moment' ? momentById.get(c.key.slice(2)) : undefined;
      return m && isToday(m) ? { ...c, how: needWords(onItsDay(m), who, margin(m)), usual: c.how } : c;
    });
  return [...l, { key: 'night', kind: 'night', big: good ? `${b[0]} for you` : 'Your night', sub: good ? dated(b[6]) : 'still to come', prime: good ? nightPrime(b) : 0, about: good ? `His best game for you: ${b[0]} points, ${b[1]} rebounds and ${b[2]} assists.` : 'His best game for you, once it is a great one.', how: `${who} has a night of about 30 points for you, or as good in another way.` }];
}
export const specialOf = (p: PlayerSpan, key: string, mine?: Mine) => cardsOf(p, mine).find((c) => c.key === key);

/** One of your games: every line of your side, by the card's id. */
export interface YourLines {
  lines: Record<string, BoxLineStats>;
  /** By how many you won it; less than nothing: lost. */
  by: number;
  playoffs?: boolean;
}
/** What a game came to for a moment: the number in question, or by how many it was won; nothing when it doesn't count. */
const came = (any: Moment, g: YourLines, l: BoxLineStats): number | null => {
  const m = isToday(any) ? onItsDay(any) : any;
  if (m.po && !g.playoffs) return null;
  return m.need[0] === 'one' || m.need[0] === 'close' ? (g.by > 0 ? g.by : null) : l[m.need[0]];
};
const closer = (m: Moment, a: number | undefined, b: number): number => (a === undefined ? b : m.need[0] === 'one' || m.need[0] === 'close' ? Math.min(a, b) : Math.max(a, b));
const did = (m: Moment, g: YourLines, l: BoxLineStats): boolean => {
  const n = came(m, g, l);
  return n !== null && (m.need[0] === 'one' || m.need[0] === 'close' ? n <= margin(m) : n >= (isToday(m) ? onItsDay(m) : m).need[1]!);
};
/** How close a hunted card was: "Bryant got to 47 points. The card takes 50." */
export function nearWords(who: string, key: string, got: number): string {
  const name = shortName(who);
  if (key === 'rookie') return `${num(got)} ${got === 1 ? 'draft' : 'drafts'} with ${name}. The card takes ${ROOKIE_AFTER}.`;
  const any = momentById.get(key.slice(2));
  if (!any) return '';
  const m = isToday(any) ? onItsDay(any) : any;
  if (m.need[0] === 'one' || m.need[0] === 'close') return `Your closest win with ${name}: by ${got}. The card takes ${margin(m)}${margin(m) > 1 ? ' or less' : ''}.`;
  const what: Record<Stat, string> = { pts: 'point', tpm: 'three', reb: 'rebound', ast: 'assist', stl: 'steal', blk: 'block' };
  return `${name} got to ${got} ${what[m.need[0]]}${got === 1 ? '' : 's'}. The card takes ${m.need[1]}.`;
}
/** What the men of a draft did in its games: their best nights, and the special cards they have earned. */
export function collectGames(id: string, men: PlayerSpan[], games: YourLines[], honors: Record<string, Honor[]> = {}, whole = false): void {
  const { men: all } = collection(), day = new Date().toLocaleDateString('sv-SE'), out: Change[] = [], near: Near[] = [...(newsOf(id)?.near ?? [])];
  /** Cards you are after: the hunt, and tonight's. */
  const after = (who: string, key: string) => hunts().some((h) => h.who === who && h.key === key) || !!todays.get(who)?.includes(key);
  const close = (who: string, key: string, n: number, m?: Moment) => {
    const i = near.findIndex(([w, k]) => w === who && k === key), best: Near = [who, key, m ? closer(m, near[i]?.[2], n) : n];
    if (i < 0) near.push(best);
    else near[i] = best;
  };
  for (const p of men) {
    const mine = all[p.playerName];
    if (!mine) continue;
    let best = mine.b;
    const cards: string[] = [], has = (k: string) => mine.x?.[k] || cards.includes(k), mom = (momentsBy.get(p.playerName) ?? []).filter((m) => !has(`m:${m.id}`));
    for (const g of games) {
      const l = g.lines[p.id];
      if (!l || !(l.min > 0)) continue;
      const worth = Math.round(worthOf(l) * 10) / 10;
      if (!best || worth > best[5]) best = [l.pts, l.reb, l.ast, l.stl, l.blk, worth, day];
      for (const m of mom) {
        const key = `m:${m.id}`;
        if (has(key)) continue;
        const n = came(m, g, l);
        if (did(m, g, l)) cards.push(key);
        else if (n !== null && after(p.playerName, key)) close(p.playerName, key, n, m);
      }
    }
    const h = honorOf(p.playerName)?.h.key, got = [...(mine.h ?? []), ...(honors[p.playerName] ?? [])];
    if (h && (elder.has(p.playerName) ? (mine.w ?? 0) >= ELDER_WINS : got.includes(h)) && !has('award')) cards.push('award');
    if (mine.t && !has('champion')) cards.push('champion');
    if (mine.n >= ROOKIE_AFTER && !has('rookie') && cardsOf(p).some((c) => c.key === 'rookie')) cards.push('rookie');
    if (best && best[5] >= NIGHT_FROM && !has('night')) cards.push('night');
    if (!has('rookie') && after(p.playerName, 'rookie')) close(p.playerName, 'rookie', mine.n);
    if (cards.length || best !== mine.b || honors[p.playerName]?.length) out.push({ name: p.playerName, ...(best !== mine.b ? { best } : {}), honors: honors[p.playerName], cards });
  }
  const earned = new Set(out.flatMap((c) => (c.cards ?? []).map((k) => `${c.name}|${k}`))), still = near.filter(([w, k]) => !earned.has(`${w}|${k}`));
  if (out.length || whole || JSON.stringify(still) !== JSON.stringify(newsOf(id)?.near ?? [])) collectChanges(id, out, whole, still);
}
/** A draft of yours, or what became of it: the men, the title, the games. Calling it again with the same draft counts nothing twice. */
export function collect(id: string, men: PlayerSpan[], how: { won?: boolean; title?: boolean } = {}, games: YourLines[] = [], honors?: Record<string, Honor[]>, whole?: boolean): void {
  collectDraft(id, men.map((p) => p.playerName), how);
  collectGames(id, men, games, honors, whole);
}
/** Men signed on the way (The Run). */
export function collectSigned(id: string, men: PlayerSpan[]): void {
  for (const p of men) collectOne(id, p.playerName);
}
/** What your men won in a season of yours. */
export function honorsIn(a: SeasonAwards, finalsMvp: SeasonPlayerLine | null | undefined, teamId: string): Record<string, Honor[]> {
  const out: Record<string, Honor[]> = {}, add = (h: Honor, l: (SeasonPlayerLine | null | undefined)[]) => l.forEach((x) => x?.teamId === teamId && (out[x.span.playerName] ??= []).push(h));
  add('mvp', [a.mvp]);
  add('fmvp', [finalsMvp]);
  add('dpoy', [a.dpoy]);
  add('nba', a.allNba.flat());
  add('def', a.allDefense.flat());
  add('star', a.allStars);
  return out;
}

/* ------------------------------ the pages: one for every franchise, its old cities with it ------------------------------ */
export const PAGES: { code: string; name: string; also?: string[] }[] = [
  { code: 'LAL', name: 'Lakers', also: ['MNL'] }, { code: 'BOS', name: 'Celtics' }, { code: 'CHI', name: 'Bulls' }, { code: 'SAS', name: 'Spurs' }, { code: 'GSW', name: 'Warriors', also: ['PHW', 'SFW'] }, { code: 'DET', name: 'Pistons', also: ['FTW'] },
  { code: 'MIA', name: 'Heat' }, { code: 'NYK', name: 'Knicks' }, { code: 'HOU', name: 'Rockets', also: ['SDR'] }, { code: 'PHI', name: '76ers', also: ['SYR'] }, { code: 'MIL', name: 'Bucks' }, { code: 'OKC', name: 'Thunder, Sonics', also: ['SEA'] },
  { code: 'PHX', name: 'Suns', also: ['PHO'] }, { code: 'DEN', name: 'Nuggets' }, { code: 'DAL', name: 'Mavericks' }, { code: 'UTA', name: 'Jazz', also: ['NOJ'] }, { code: 'IND', name: 'Pacers' }, { code: 'POR', name: 'Blazers' },
  { code: 'CLE', name: 'Cavaliers' }, { code: 'ORL', name: 'Magic' }, { code: 'ATL', name: 'Hawks', also: ['STL', 'MLH', 'TRI'] }, { code: 'BKN', name: 'Nets', also: ['NJN', 'NYN', 'NYA'] }, { code: 'CHA', name: 'Hornets', also: ['CHH'] }, { code: 'SAC', name: 'Kings', also: ['KCK', 'KCO', 'CIN', 'ROC'] },
  { code: 'WAS', name: 'Wizards', also: ['WSB', 'CAP', 'BAL', 'CHZ', 'CHP'] }, { code: 'TOR', name: 'Raptors' }, { code: 'MIN', name: 'Timberwolves' }, { code: 'MEM', name: 'Grizzlies', also: ['VAN'] }, { code: 'LAC', name: 'Clippers', also: ['SDC', 'BUF'] }, { code: 'NOP', name: 'Pelicans', also: ['NOH', 'NOK'] },
];
/** Men whose clubs the data doesn't know. */
const NO_CLUB: Record<string, string> = { 'Gerald Henderson Sr.': 'OKC', 'Eddie A. Johnson': 'ATL', 'George L. Johnson': 'BKN', 'Charles Jones (Louisville)': 'PHX', 'Reggie Williams (VMI)': 'DEN', 'Mike Dunleavy Sr.': 'HOU', 'Jim Paxson Sr.': 'SAC' };
/** A team's best: collect them and the page turns gold. */
export const TOP = 12;
/** Everybody on his page, the best first. `codeOf`: the club of a card (`spanBand`). */
export function pagesBy(codeOf: (p: PlayerSpan) => string): Map<string, PlayerSpan[]> {
  const at = new Map(PAGES.flatMap((t) => [t.code, ...(t.also ?? [])].map((c) => [c, t.code]))), out = new Map<string, PlayerSpan[]>(PAGES.map((t) => [t.code, []]));
  for (const p of [...collectionPool].sort((a, b) => primeOf(b) - primeOf(a))) out.get(NO_CLUB[p.playerName] ?? at.get(codeOf(p)) ?? '')?.push(p);
  return out;
}
export const momentList = moments;
