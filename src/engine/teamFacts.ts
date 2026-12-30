import type { LiveSeasonResult } from './liveSeason';

/**
 * What a team stood out with this season, a number and who was next to it (2026-12-27, the user: "czuć że teksty są generowane"): for the
 * scouting report and for the experts around a series. Only places near the top or the bottom of the league.
 */
export type TeamKey = 'pts' | 'allow' | 'threes' | 'pct' | 'boards' | 'lost' | 'took' | 'line' | 'assists' | 'blocks' | 'bench';
export interface TeamFact {
  key: TeamKey;
  /** "36.1", and what it is: "threes a game. Only the Moles made more." */
  n: string;
  says: string;
  /** Its second half alone. */
  next: string;
  /** From the best one down, and whether it is one of the good ones. */
  place: number;
  good: boolean;
  /** How much it is worth telling. */
  loud: number;
}
type Row = LiveSeasonResult['teamSeasons'][number];
interface Stat {
  key: TeamKey;
  what: string;
  of: (t: Row, bench: number) => number;
  show?: (v: number) => string;
  /** Fewer is better. */
  low?: boolean;
  /** "Only the Moles made more." and the other way round. */
  more: string;
  fewer: string;
}
const a = (k: keyof Row['for'], who: 'for' | 'against' = 'for') => (t: Row) => t[who][k] / Math.max(1, t.games), signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;
const STATS: Stat[] = [
  { key: 'pts', what: 'points a game', of: a('pts'), more: 'scored more', fewer: 'scored less' },
  { key: 'allow', what: 'points allowed a game', of: a('pts', 'against'), low: true, more: 'allowed more', fewer: 'allowed less' },
  { key: 'threes', what: 'threes made a game', of: a('tpm'), more: 'made more', fewer: 'made fewer' },
  { key: 'pct', what: 'from three', of: (t) => (100 * t.for.tpm) / Math.max(1, t.for.tpa), show: (v) => `${v.toFixed(1)}%`, more: 'shot better', fewer: 'shot worse' },
  { key: 'boards', what: 'rebounds a game against the other team', of: (t) => a('reb')(t) - a('reb', 'against')(t), show: signed, more: 'did better', fewer: 'did worse' },
  { key: 'lost', what: 'turnovers a game', of: a('tov'), low: true, more: 'had more', fewer: 'had fewer' },
  { key: 'took', what: 'turnovers forced a game', of: a('tov', 'against'), more: 'forced more', fewer: 'forced fewer' },
  { key: 'line', what: 'free throws taken a game', of: a('fta'), more: 'took more', fewer: 'took fewer' },
  { key: 'assists', what: 'assists a game', of: a('ast'), more: 'had more', fewer: 'had fewer' },
  { key: 'blocks', what: 'blocks a game', of: a('blk'), more: 'had more', fewer: 'had fewer' },
  { key: 'bench', what: 'points a game from the bench', of: (_, bench) => bench, more: 'got more', fewer: 'got less' },
];
/** `called`: "the Moles". */
export function teamFacts(season: LiveSeasonResult, id: string, called: (id: string) => string): TeamFact[] {
  const n = season.teamSeasons.length, out: TeamFact[] = [], near = Math.max(3, Math.round(n / 6));
  const bench = new Map(season.teamSeasons.map((t) => [t.teamId, season.players.reduce((v, l) => v + (l.teamId === t.teamId && !l.starter ? l.totals.pts : 0), 0) / Math.max(1, t.games)]));
  for (const s of STATS) {
    const show = s.show ?? ((v: number) => v.toFixed(1)), l = season.teamSeasons.map((t) => ({ id: t.teamId, v: s.of(t, bench.get(t.teamId)!) })).sort((x, y) => (s.low ? x.v - y.v : y.v - x.v)), at = l.findIndex((x) => x.id === id);
    if (at < 0) return [];
    const good = at < near, last = n - 1 - at;
    if (!good && last >= near) continue;
    const before = good ? l.slice(0, at) : l.slice(at + 1).reverse(), next = good ? l[1] : l[n - 2], word = good === !s.low ? s.more : s.fewer;
    const end = s.key === 'pct' || s.key === 'boards' ? (good ? 'best' : 'worst') : good === !s.low ? 'most' : 'fewest', after = !before.length ? `The ${end} in the league.${next ? ` ${called(next.id).replace(/^the/, 'The')} had ${show(next.v)}.` : ''}` : before.length < 3 ? `Only ${before.map((x) => called(x.id)).join(' and ')} ${word}.` : `${before.length + 1}th ${good ? 'in the league' : 'from the bottom of the league'}.`;
    out.push({ key: s.key, n: show(l[at].v), says: `${s.what}. ${after}`, next: after, place: at + 1, good, loud: (near + 1 - before.length) / near });
  }
  return out.sort((x, y) => y.loud - x.loud);
}
