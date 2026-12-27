import { draftPool } from '../data/draftPool';
import { surnameOf } from '../data/nicknames';
import pbpHabits from '../data/pbpHabits.json';
import { normalizePlayerName, type PlayerSpan } from '../data/schema';
import { allDefenseSelections, dpoyAwards } from './defensiveAccolades';
import { predatesThreePointLine, spanEndYears } from './era';
import { gameThree } from './liveGame';
import { pbpForSpan, type PbpSpan } from './pbpLookup';
import { aloneOf, clubOf } from './playerFacts';
import { teamsForSpan } from './spanTeams';

/**
 * Two or three things about him that are worth a number, with somebody to measure it by (2026-12-27, the user: "czuć że teksty są
 * generowane"; the rules are those of his own scripts: every number gets a comparison and says exactly what it counts). Real seasons, the
 * years on the card, against everybody else here from the same years. A man with nothing to tell has a shorter page.
 */
export interface Fact {
  /** The number, big: "11.0". */
  n: string;
  /** What it counts and what it is next to: "assists a game. Next in the league was Brevin Knight with 8.9." */
  says: string;
}
type Kind = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'three' | 'fg' | 'ft' | 'alone' | 'mid' | 'rim' | 'corner' | 'andone' | 'putback' | 'lost' | 'pair' | 'club' | 'here' | 'dpoy' | 'team';
interface Found extends Fact {
  kind: Kind[];
  /** The same as one line of a list: "11.0 assists a game, the most in the league". */
  short?: string;
  /** How much it is worth telling. Under 1: only where there is little else. */
  much: number;
}
const first = (p: PlayerSpan) => Number(p.spanLabel.slice(0, 4));
const one = (v: number) => v.toFixed(1), whole = (v: number) => Math.round(v).toLocaleString('en-US'), pct = (v: number) => `${(v * 100).toFixed(1).replace(/\.0$/, '')}%`;
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

/* ------------------------------ where he stood in the league ------------------------------ */
let windows: Map<string, PlayerSpan[]> | null = null;
/** Everybody with a card of the same years. */
const league = (p: PlayerSpan) => {
  if (!windows) {
    windows = new Map();
    for (const x of draftPool) windows.set(x.spanLabel, [...(windows.get(x.spanLabel) ?? []), x]);
  }
  return windows.get(p.spanLabel) ?? [p];
};
interface Place {
  at: number;
  /** Who was before him, or the next one if nobody was. */
  names: string[];
  next: number;
  /** The same number again would be a shared place. */
  tied: boolean;
}
type Of = (p: PlayerSpan) => number | null;
function place(p: PlayerSpan, of: Of, up = true, least = 12): Place | null {
  const his = of(p);
  if (his == null) return null;
  const best = new Map<string, number>();
  for (const x of league(p)) {
    const v = x.playerName === p.playerName ? null : of(x);
    if (v != null && !(up ? (best.get(x.playerName) ?? -1e9) >= v : (best.get(x.playerName) ?? 1e9) <= v)) best.set(x.playerName, v);
  }
  const l = [...best].sort((a, b) => (up ? b[1] - a[1] : a[1] - b[1])), before = l.filter(([, v]) => (up ? v > his : v < his));
  return l.length < least ? null : { at: before.length + 1, names: before.length ? before.map((x) => x[0]) : [l[0][0]], next: l[0][1], tied: l.some(([, v]) => v === his) };
}
/** Two men of one family name are told apart. */
const called = (names: string[], all: PlayerSpan[]) => names.map((n) => (all.some((x) => x.playerName !== n && surnameOf(x.playerName) === surnameOf(n)) ? n : surnameOf(n)));
const list = (l: string[]) => l.join(', ').replace(/, ([^,]*)$/, ' and $1');
/** "Only Iverson had more." */
function standing(p: PlayerSpan, x: Place, show: (v: number) => string, words: { more: string }, where = 'in the league'): string {
  const names = called(x.names, league(p));
  if (x.at === 1 && words.more === 'was worse') return 'The worst in the league.';
  if (x.at === 1) return x.tied ? `Nobody ${where} ${words.more}.` : `${where === 'in the league' ? 'Next' : `Next ${where}`} was ${x.names[0]} with ${show(x.next)}.`;
  return x.at <= 3 ? `${where === 'in the league' ? 'Only' : `${where[0].toUpperCase()}${where.slice(1)}, only`} ${x.at === 2 ? x.names[0] : list(names)} ${words.more}.` : `${ordinal(x.at)} ${where}.`;
}
const worth = (x: Place, his: number) => (x.at === 1 ? 3 + Math.min(1.2, Math.max(0, x.next > 0 ? (his / x.next - 1) * 4 : 0)) : x.at === 2 ? 2.4 : x.at === 3 ? 2.1 : x.at <= 5 ? 1.6 : 1.1);

interface Count {
  kind: Kind;
  /** What it counts: "points a game". */
  what: string;
  of: Of;
  show: (v: number) => string;
  /** How much people care. */
  weight: number;
  /** The last place worth telling. */
  last?: number;
  /** "Only Iverson had more." */
  more?: string;
  most?: string;
}
const since = (y: number, of: Of): Of => (p) => (first(p) >= y ? of(p) : null);
const pbp = (of: (x: PbpSpan) => number): Of => (p) => { const x = pbpForSpan(p); return x ? of(x) : null; };
const trips = (p: PlayerSpan) => Math.max(0, (p.box.ppg - 2 * p.box.fgPct * p.fga - p.box.threePct * p.box.threePA) / Math.max(0.35, p.box.ftPct));
const ATTACK: Count[] = [
  { kind: 'pts', what: 'points a game', of: (p) => p.box.ppg, show: one, weight: 1.1, last: 10, more: 'scored more' },
  { kind: 'ast', what: 'assists a game', of: (p) => p.box.apg, show: one, weight: 1.05, last: 8 },
  { kind: 'three', what: 'from three', of: (p) => (predatesThreePointLine(p.spanLabel) || p.box.threePA * p.box.threePct < (first(p) >= 1996 ? 1 : 0.6) ? null : p.box.threePct), show: pct, weight: 1, last: 8, more: 'shot better' },
  { kind: 'three', what: 'threes a game', of: (p) => (predatesThreePointLine(p.spanLabel) || p.box.threePA < 1 ? null : Math.round(p.box.threePA * p.box.threePct * 10) / 10), show: one, weight: 0.95, last: 5, more: 'made more' },
  { kind: 'fg', what: 'from the field', of: (p) => (p.fga * p.box.fgPct >= 3.6 ? p.box.fgPct : null), show: pct, weight: 0.85, last: 5, more: 'shot better' },
  { kind: 'ft', what: 'from the line', of: (p) => (trips(p) * p.box.ftPct >= 1.6 ? p.box.ftPct : null), show: pct, weight: 0.8, last: 5, more: 'shot better' },
  { kind: 'alone', what: 'of his baskets came without a pass', of: (p) => (p.box.ppg >= 12 ? aloneOf(p) : null), show: (v) => `${Math.round(v * 100)}%`, weight: 1, last: 3, more: 'made more of them alone' },
  { kind: 'mid', what: 'long twos in two seasons', of: pbp((x) => x.longMidFga), show: whole, weight: 0.9, last: 4, more: 'took more' },
  { kind: 'rim', what: 'shots at the rim in two seasons', of: pbp((x) => x.atRimFga), show: whole, weight: 0.85, last: 4, more: 'got there more often' },
  { kind: 'corner', what: 'corner threes in two seasons', of: pbp((x) => x.corner3Fgm), show: whole, weight: 0.95, last: 5, more: 'made more' },
  { kind: 'andone', what: 'and-ones in two seasons', of: pbp((x) => x.and1), show: whole, weight: 0.85, last: 3 },
  { kind: 'putback', what: 'putback points in two seasons', of: pbp((x) => x.putbackPts), show: whole, weight: 0.8, last: 4 },
  { kind: 'lost', what: 'turnovers in two seasons', of: pbp((x) => x.turnovers), show: whole, weight: 0.7, last: 2 },
];
const DEFENSE: Count[] = [
  { kind: 'blk', what: 'blocks a game', of: since(1973, (p) => p.box.bpg), show: one, weight: 1.05, last: 8 },
  { kind: 'stl', what: 'steals a game', of: since(1973, (p) => p.box.spg), show: one, weight: 1.05, last: 8 },
  { kind: 'reb', what: 'rebounds a game', of: (p) => p.box.rpg, show: one, weight: 1, last: 8, more: 'had more' },
];
const WORST: Count = { kind: 'ft', what: 'from the line', of: (p) => (trips(p) >= 3 ? p.box.ftPct : null), show: pct, weight: 0.95, last: 3, more: 'was worse' };
function counted(p: PlayerSpan, c: Count, up = true, all = c.last ?? 5): Found | null {
  const his = c.of(p), x = his == null ? null : place(p, c.of, up);
  // a small league has few places worth telling
  if (his == null || !x || x.at > Math.min(all, Math.ceil(league(p).length / 9)) || his <= 0) return null;
  const most = c.show === pct ? 'the best' : 'the most';
  return { kind: [c.kind], n: c.show(his), short: `${c.show(his)} ${c.what}, ${up ? (x.at === 1 ? most : ordinal(x.at)) : x.at === 1 ? 'the worst' : `${ordinal(x.at)} worst`} in the league`, says: `${spanEndYears(p.spanLabel).length === 1 ? c.what.replace('in two seasons', 'in one season') : c.what}. ${standing(p, x, c.show, { more: c.more ?? 'had more' })}`, much: worth(x, up ? his : 0) * c.weight };
}

/* ------------------------------ two men who found each other ------------------------------ */
const passes = (pbpHabits as unknown as { passers: Record<string, Record<string, number>> }).passers;
let shown: Map<string, string> | null = null, served: Map<string, [string, number][]> | null = null;
/** Together in one of the years on his card. */
const together = (p: PlayerSpan, name: string) => {
  const a = teamsForSpan(p), b = teamsForSpan({ playerName: name, spanLabel: p.spanLabel });
  return a.some((x) => b.some((y) => x.code === y.code && x.seasonStart <= y.seasonEnd && y.seasonStart <= x.seasonEnd));
};
function pairs(p: PlayerSpan): Found[] {
  if (!shown || !served) {
    (shown = new Map()), (served = new Map());
    for (const x of draftPool) shown.set(normalizePlayerName(x.playerName), x.playerName);
    for (const [to, l] of Object.entries(passes)) for (const [from, n] of Object.entries(l)) served.set(from, [...(served.get(from) ?? []), [to, n]]);
  }
  const key = normalizePlayerName(p.playerName), out: Found[] = [], top = (l: [string, number][]) => l.map(([k, n]) => [shown!.get(k), n] as const).filter((x): x is readonly [string, number] => !!x[0] && x[1] >= 200 && together(p, x[0])).sort((a, b) => b[1] - a[1])[0];
  const to = top(served.get(key) ?? []), from = top(Object.entries(passes[key] ?? {})), much = (n: number) => (n < 400 ? n / 450 : Math.min(3.3, 1 + n / 420));
  if (to) out.push({ kind: ['pair'], n: whole(to[1]), says: `assists to ${to[0]} in their time together.`, much: much(to[1]) });
  if (from) out.push({ kind: ['pair'], n: whole(from[1]), says: `baskets off passes from ${from[0]} in their time together.`, much: much(from[1]) - 0.1 });
  return out;
}

/* ------------------------------ all of it, the best first ------------------------------ */
const PART: [RegExp, Kind][] = [[/point/, 'pts'], [/rebound/, 'reb'], [/assist/, 'ast'], [/steal/, 'stl'], [/block/, 'blk'], [/three/, 'three']];
/** The company his numbers keep: "17 points and 11 assists a game, at least. Only Magic Johnson and Oscar Robertson did the same." */
function company(p: PlayerSpan): (Found & { back: boolean }) | null {
  const c = clubOf(p);
  if (!c) return null;
  // "17 points and 11 assists": the first number is the big one
  const [, n, rest] = /^(\S+) (.*)$/.exec(c.what)!, kinds = PART.filter(([r]) => r.test(c.what)).map((x) => x[1]);
  return { kind: ['club', ...kinds], n: n === 'a' ? '1' : n, says: `${rest} a game, at least. ${c.others.length ? `Only ${list(c.others)} did ${kinds.length > 1 ? 'the same' : 'that, too'}.` : 'Nobody else here did it.'}`, much: (kinds.length > 1 ? 2.5 : 2.2) - c.others.length * 0.12 - (kinds.length > 2 ? 0.3 : 0), back: kinds.every((k) => k === 'blk' || k === 'stl' || k === 'reb') };
}
/** The best of them, each about something else. */
function choose(l: (Found | null)[], most = 3): Fact[] {
  const out: Found[] = [];
  for (const x of l.filter((v): v is Found => !!v).sort((a, b) => b.much - a.much)) if (out.length < (x.much < 1 ? 2 : most) && !out.some((y) => y.kind.some((k) => x.kind.includes(k)))) out.push(x);
  return out.map(({ n, says }) => ({ n, says }));
}
const GROUP: Record<string, string> = { PG: 'point guards', SG: 'shooting guards', SF: 'small forwards', PF: 'power forwards', C: 'centers' };
/** From where on it is something among them: nobody looks up who had the fourth most blocks of all point guards. */
const LEAST: Partial<Record<Kind, number>> = { pts: 14, ast: 3, three: 0, blk: 0.8, stl: 1.4, reb: 5.5 };
/** The same among the men at his position, where the whole league is too much. */
function among(p: PlayerSpan, l: Count[]): (Found | null)[] {
  return l.map((c) => {
    const at: Of = (x) => (x.primaryPosition === p.primaryPosition ? c.of(x) : null), his = at(p), x = his == null || his <= 0 ? null : place(p, at, true, 8);
    return !x || x.at > 5 || his! < (LEAST[c.kind] ?? 0) ? null : { kind: [c.kind], n: c.show(his!), short: `${c.show(his!)} ${c.what}, ${x.at === 1 ? (c.show === pct ? 'the best' : 'the most') : ordinal(x.at)} among ${GROUP[p.primaryPosition]}`, says: `${c.what}. ${standing(p, x, c.show, { more: c.more ?? 'had more' }, `among ${GROUP[p.primaryPosition]}`)}`, much: Math.min(0.99, worth(x, his!) * 0.3 * c.weight) };
  });
}
function found(p: PlayerSpan): Found[] {
  const c = company(p), t = gameThree(p), old = predatesThreePointLine(p.spanLabel);
  return [
    ...ATTACK.map((x) => counted(p, x)), counted(p, WORST, false), ...pairs(p), c && !c.back ? c : null,
    // he never had the line: here he has it, and that is worth knowing
    old && t.rate >= 0.18 ? { kind: ['here' as const], n: `${Math.round(t.pct * 100)}%`, short: `Makes ${Math.round(t.pct * 100)}% from three in this game`, says: 'from three in this game. He never had the line in his own time.', much: 1.9 } : null,
    ...among(p, ATTACK.filter((x) => /^(pts|ast|three|fg|ft)$/.test(x.kind))),
  ].filter((x): x is Found => !!x);
}
export const attackFacts = (p: PlayerSpan): Fact[] => choose(found(p));
/** All-Defense teams in all his years. */
let honors: Map<string, { team: number; dpoy: number; years: number[]; won: number[] }> | null = null;
function honored(p: PlayerSpan): Found[] {
  if (!honors) {
    honors = new Map();
    for (const n of new Set(draftPool.map((x) => x.playerName))) {
      const years: number[] = [], won: number[] = [];
      for (let y = 1968; y <= 2026; y++) {
        const x = { ...p, playerName: n, spanLabel: `${y}-${String(y + 1).slice(2)}` };
        if (allDefenseSelections(x)) years.push(y + 1);
        if (dpoyAwards(x)) won.push(y + 1);
      }
      if (years.length || won.length) honors.set(n, { team: years.length, dpoy: won.length, years, won });
    }
  }
  const h = honors.get(p.playerName);
  if (!h) return [];
  const more = [...honors].filter(([, x]) => x.team > h.team).sort((a, b) => b[1].team - a[1].team), out: Found[] = [];
  if (h.dpoy) {
    const l = [...honors].filter(([n, x]) => n !== p.playerName && x.dpoy >= h.dpoy).map((x) => x[0]);
    out.push({ kind: ['dpoy'], n: `${h.dpoy}×`, says: `Defensive Player of the Year${h.dpoy > 2 && l.length <= 3 ? `. ${l.length ? `Only ${list(l)} won it as often` : 'Nobody won it more'}` : `, in ${list(h.won.map(String))}`}.`, much: 2.6 + h.dpoy * 0.3 });
  }
  if (h.team) out.push({ kind: ['team'], n: `${h.team}×`, says: h.team <= 3 ? `All-Defense, in ${list(h.years.map(String))}.` : `All-Defense in his career${more.length && more.length <= 3 ? `. Only ${list(more.map((x) => x[0]))} made it more often` : more.length ? '' : '. Nobody made it more often'}.`, much: h.team <= 1 ? 0.95 : 1.4 + h.team * 0.14 });
  return out;
}
export function defenseFacts(p: PlayerSpan): Fact[] {
  const c = company(p);
  return choose([...honored(p), ...DEFENSE.map((x) => counted(p, x)), c?.back ? c : null, ...among(p, DEFENSE)]);
}
/** What he is worth knowing for, as one line of the scouting report: only the years on the card, and his plain numbers where nothing stands out. */
export function inShort(p: PlayerSpan, end: 'attack' | 'defense'): string {
  const b = p.box, y = spanEndYears(p.spanLabel);
  if (end === 'attack') {
    const [f] = found(p).filter((x) => x.kind[0] !== 'pair' && x.kind[0] !== 'club' && x.kind[0] !== 'lost').sort((x, z) => z.much - x.much);
    return f?.short ?? `${one(b.ppg)} points a game, ${Math.round(b.fgPct * 100)}% from the field`;
  }
  const [won, team] = [dpoyAwards(p), allDefenseSelections(p)], when = y.filter((v) => (won ? dpoyAwards : allDefenseSelections)({ ...p, spanLabel: `${v - 1}-${String(v).slice(2)}` }) > 0).join(' and ');
  if (won || team) return `${won ? 'Defensive Player of the Year' : 'All-Defense'}${when ? ` in ${when}` : ''}`;
  const [f] = [...DEFENSE.map((x) => counted(p, x)), ...among(p, DEFENSE)].filter((x): x is Found => !!x).sort((x, z) => z.much - x.much);
  return f?.short ?? `${one(b.rpg)} rebounds${first(p) >= 1973 ? `, ${one(b.spg)} steals, ${one(b.bpg)} blocks` : ' a game'}`;
}
