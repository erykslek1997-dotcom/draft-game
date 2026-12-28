import type { BoxLineStats } from './liveGame';
import type { LiveSeasonResult } from './liveSeason';
import type { InsightCategory, RosterInsight } from './insights';

/**
 * 2026-10-09, descriptions plan ("Akcept"): the season told in a few hard facts, and the draft's
 * report held up against it. Only what stands out — a top-three or bottom-three place in the league
 * — and at most one sentence per subject. The report's lines are checked against the stat their
 * subject is about: "the Analyst worried about your bigs' shooting" meets the team's threes.
 */
export interface StoryStat {
  key: 'offense' | 'defense' | 'threes' | 'boards' | 'bench' | 'close';
  /** League place, 1 = best for this team. */
  place: number;
  of: number;
  value: number;
  text: string;
}

const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const f1 = (n: number) => n.toFixed(1);
const up = (s: string) => s[0].toUpperCase() + s.slice(1);
const poss = (b: BoxLineStats) => b.fga + 0.44 * b.fta + b.tov;

function teamStats(season: LiveSeasonResult) {
  return season.teamSeasons.map((t) => {
    const g = Math.max(1, t.games);
    const bench = season.players.filter((l) => l.teamId === t.teamId && !l.starter).reduce((s, l) => s + l.totals.pts, 0) / g;
    return {
      id: t.teamId,
      offense: (100 * t.for.pts) / Math.max(1, poss(t.for)),
      defense: (100 * t.against.pts) / Math.max(1, poss(t.against)),
      threes: t.for.tpa / g,
      threePct: t.for.tpm / Math.max(1, t.for.tpa),
      boards: (t.for.reb - t.against.reb) / g,
      bench,
      closeW: t.closeWins,
      closeL: t.closeLosses,
    };
  });
}

/** Every story stat for one team, with its league place (1 = best for the team). */
function storyStats(season: LiveSeasonResult, teamId: string): StoryStat[] {
  const all = teamStats(season);
  const me = all.find((t) => t.id === teamId);
  if (!me) return [];
  const n = all.length;
  const placeOf = (value: (t: (typeof all)[number]) => number, lowerIsBetter = false) =>
    1 + all.filter((t) => (lowerIsBetter ? value(t) < value(me) : value(t) > value(me))).length;
  const closeGames = me.closeW + me.closeL;
  const closePct = (t: (typeof all)[number]) => (t.closeW + 0.5) / (t.closeW + t.closeL + 1);
  return [
    { key: 'offense', place: placeOf((t) => t.offense), of: n, value: me.offense, text: `${f1(me.offense)} points per 100 possessions` },
    { key: 'defense', place: placeOf((t) => t.defense, true), of: n, value: me.defense, text: `${f1(me.defense)} allowed per 100 possessions` },
    { key: 'threes', place: placeOf((t) => t.threes), of: n, value: me.threes, text: `${f1(me.threes)} threes a game at ${f1(100 * me.threePct)}%` },
    { key: 'boards', place: placeOf((t) => t.boards), of: n, value: me.boards, text: `${f1(Math.abs(me.boards))} ${me.boards >= 0 ? 'more' : 'fewer'} rebounds a game than the other team` },
    { key: 'bench', place: placeOf((t) => t.bench), of: n, value: me.bench, text: `${f1(me.bench)} points a night from the bench` },
    ...(closeGames >= 6
      ? [{ key: 'close' as const, place: placeOf(closePct), of: n, value: closePct(me), text: `${me.closeW}-${me.closeL} in games decided by five or fewer` }]
      : []),
  ];
}

const STANDS_OUT = 3;
const isTop = (s: StoryStat) => s.place <= STANDS_OUT;
const isBottom = (s: StoryStat) => s.place > s.of - STANDS_OUT;

/** Which story stat a report line's subject is about. */
const SUBJECT: Partial<Record<InsightCategory, StoryStat['key']>> = {
  spacing: 'threes',
  shooting: 'threes',
  rebounding: 'boards',
  perimeter_defense: 'defense',
  rim_protection: 'defense',
  defensive_structure: 'defense',
  creation: 'offense',
  usage: 'offense',
  depth: 'bench',
  rotation: 'bench',
};

const SUBJECT_NAME: Record<StoryStat['key'], string> = {
  offense: 'the offense',
  defense: 'the defense',
  threes: 'the shooting',
  boards: 'the rebounding',
  bench: 'the bench',
  close: 'the late-game five',
};

/**
 * The season in 2-4 sentences: the draft report's calls that the season settled (a warning that
 * came true or never showed, a strength that held), then what stood out on its own.
 */
export function seasonStory(season: LiveSeasonResult, teamId: string, report: RosterInsight[] = []): string[] {
  const stats = storyStats(season, teamId);
  const byKey = new Map(stats.map((s) => [s.key, s]));
  const used = new Set<StoryStat['key']>();
  const out: string[] = [];

  for (const line of report) {
    const key = SUBJECT[line.category];
    if (!key || used.has(key)) continue;
    const s = byKey.get(key);
    if (!s || !(isTop(s) || isBottom(s))) continue;
    const where = `${ord(s.place)} of ${s.of}`;
    if (line.type === 'concern') {
      out.push(
        isBottom(s)
          ? `The draft report worried about ${SUBJECT_NAME[key]}, and it was right. ${up(s.text)}, ${where}.`
          : `The draft report worried about ${SUBJECT_NAME[key]} for nothing. ${up(s.text)}, ${where}.`,
      );
    } else {
      out.push(
        isTop(s)
          ? `The draft report liked ${SUBJECT_NAME[key]}, and it was right. ${up(s.text)}, ${where}.`
          : `The draft report liked ${SUBJECT_NAME[key]}, but it was one of the worst in the league. ${up(s.text)}, ${where}.`,
      );
    }
    used.add(key);
    if (out.length >= 2) break;
  }

  // What stood out on its own: the best and the worst place left, best first.
  const rest = stats.filter((s) => !used.has(s.key) && (isTop(s) || isBottom(s))).sort((a, b) => a.place - b.place);
  const best = rest.find(isTop);
  const worst = [...rest].reverse().find(isBottom);
  if (best) out.push(`${up(best.text)}, ${ord(best.place)} in the league.`);
  if (worst && out.length < 4) out.push(`${up(worst.text)}, ${worst.place === worst.of ? 'last' : ord(worst.place)} in the league.`);
  return out.slice(0, 4);
}

/** How a finished series was won or lost, as the tail of the line that already gives the result
 * ("…beat the Moles 4–1, by 7.2 points a game."). Margins from your side. 2026-10-22, the playtest:
 * it used to repeat the record ("4–1. Won 4-1, by 7.2…"). */
export function seriesVerdict(finals: [number, number][], youWon: boolean): string {
  const margins = finals.map(([a, b]) => a - b);
  const avg = margins.reduce((s, m) => s + m, 0) / Math.max(1, margins.length);
  const close = margins.filter((m) => Math.abs(m) <= 5).length;
  if (youWon) {
    return close >= 2 ? `and ${close} of the ${margins.length} games were decided by five points or fewer.` : `by ${f1(Math.abs(avg))} points a game.`;
  }
  return close >= 2 ? `and ${close} of the ${margins.length} games were decided by five points or fewer.` : `by ${f1(Math.abs(avg))} points a game.`;
}
