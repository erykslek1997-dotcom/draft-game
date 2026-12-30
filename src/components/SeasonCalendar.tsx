import { Fragment, useContext, useState, type CSSProperties, type ReactNode } from 'react';
import type { Team } from '../engine/types';
import type { BoxLineStats } from '../engine/liveGame';
import { mvpRaceValue, type LiveSeasonGame, type LiveSeasonResult, type SeasonSnapshot } from '../engine/liveSeason';
import { teamNickname } from '../engine/teamNames';
import type { PlayerSpan } from '../data/schema';
import { H3, NFace, bandStyle, cx, lastName } from '../night/ui';
import { LeagueMark, TeamContext } from '../night/league';
import { PlayerPoster, SeasonFace, SeasonName, teamPanel } from '../night/seasonPieces';

/**
 * 2026-10-21, the season calendar (mockup `alltime.html` #simDay #monthBreak #asgBreak, and the
 * extras on #season: game of the season, team records): the season the engine already played,
 * shown a night at a time. Everything here reads the game log (`LiveSeasonResult.games`) and the
 * snapshots at the breaks; nothing is played again.
 */

const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const f1 = (x: number) => x.toFixed(1);
const nick = (t: Team | undefined) => (t ? teamNickname(t.name) : '');
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
const ORD_WORDS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth'];
const gamesText = (n: number) => (n === 1 ? 'a game' : `${n} games`);

/** "Tue, Dec 2" from "2025-12-02". */
export function dateLabel(iso: string, long = false): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: long ? 'long' : 'short', month: long ? 'long' : 'short', day: 'numeric', timeZone: 'UTC' });
}
export const monthOf = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });

export interface StandRow {
  teamId: string;
  wins: number;
  losses: number;
  diff: number;
}

/** The standings after `rounds` nights. */
export function standingsAt(season: LiveSeasonResult, rounds: number): StandRow[] {
  const rows = new Map(season.standings.map((r) => [r.teamId, { teamId: r.teamId, wins: 0, losses: 0, diff: 0 }]));
  for (const g of season.games) {
    if (g.round >= rounds) break;
    const a = rows.get(g.aId)!;
    const b = rows.get(g.bId)!;
    const d = g.final[0] - g.final[1];
    a.diff += d;
    b.diff -= d;
    if (d > 0) {
      a.wins++;
      b.losses++;
    } else {
      b.wins++;
      a.losses++;
    }
  }
  return [...rows.values()].sort((x, y) => y.wins - x.wins || x.losses - y.losses || y.diff - x.diff);
}

/** A team's games in calendar order, from its side. */
export function teamGames(season: LiveSeasonResult, teamId: string): { game: LiveSeasonGame; opp: string; us: number; them: number; won: boolean; side: 0 | 1 }[] {
  return season.games
    .filter((g) => g.aId === teamId || g.bId === teamId)
    .map((g) => {
      const side: 0 | 1 = g.aId === teamId ? 0 : 1;
      const us = g.final[side];
      const them = g.final[1 - side];
      return { game: g, opp: side === 0 ? g.bId : g.aId, us, them, won: us > them, side };
    });
}

/** The streak a team is on after its games so far: +n wins, −n losses. */
function streakOf(results: boolean[]): number {
  if (!results.length) return 0;
  const last = results[results.length - 1];
  let n = 0;
  for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++;
  return last ? n : -n;
}

/** A player line by team and span at a snapshot, per game. */
interface SnapLine {
  teamId: string;
  spanId: string;
  games: number;
  totals: BoxLineStats;
}
const per = (l: SnapLine, k: keyof BoxLineStats) => l.totals[k] / Math.max(1, l.games);
const gameScore = (l: SnapLine) => {
  const t = l.totals;
  return (t.pts + 0.4 * t.fgm - 0.7 * t.fga - 0.4 * (t.fta - t.ftm) + 0.7 * t.reb + 0.7 * t.ast + t.stl + 0.7 * t.blk - t.tov) / Math.max(1, l.games);
};
/** The month between two snapshots: the later totals less the earlier ones. */
function delta(now: SnapLine[], before: SnapLine[] | null): SnapLine[] {
  if (!before) return now;
  const prev = new Map(before.map((l) => [`${l.teamId}|${l.spanId}`, l]));
  return now.map((l) => {
    const p = prev.get(`${l.teamId}|${l.spanId}`);
    if (!p) return l;
    const totals = { ...l.totals };
    for (const k of Object.keys(totals) as (keyof BoxLineStats)[]) totals[k] -= p.totals[k];
    return { ...l, games: l.games - p.games, totals };
  });
}

/** The MVP ladder at a snapshot: game score per game on a winning team, regulars only. */
function mvpLadder(season: LiveSeasonResult, snap: SeasonSnapshot, count = 5): SnapLine[] {
  const stand = standingsAt(season, snap.afterRound + 1);
  const pct = new Map(stand.map((r) => [r.teamId, r.wins / Math.max(1, r.wins + r.losses)]));
  const min = (snap.afterRound + 1) * 0.7;
  return snap.players
    .filter((l) => l.games >= min && l.totals.min / l.games >= 20)
    .sort((a, b) => mvpRaceValue(gameScore(b), pct.get(b.teamId) ?? 0) - mvpRaceValue(gameScore(a), pct.get(a.teamId) ?? 0))
    .slice(0, count);
}

function TrendTag({ move }: { move: number | null }) {
  if (move === null || move === 0) return <span className="trd">—</span>;
  return <span className={cx('trd', move > 0 ? 'up' : 'down')}>{move > 0 ? `▲ ${move}` : `▼ ${-move}`}</span>;
}

/** The standings as rows: a team's share of wins as a bar, its record, and one more thing at the end
 * (its move since an earlier night, the games behind). */
export function StandRows({ rows, byId, codes, youId, tail }: { rows: { teamId: string; wins: number; losses: number }[]; byId: Map<string, Team>; codes: Map<string, string>; youId: string; tail?: (r: { teamId: string; wins: number; losses: number }, i: number) => ReactNode }) {
  // 2026-12-24 (the user, phone: "po kliknięciu w skład powinna się wyświetlać tabela tego składu"): the whole row opens
  // the team's window, not only its small crest (which stays the keyboard's button).
  const open = useContext(TeamContext);
  return (
    <>
      {rows.map((r, i) => (
        <div key={r.teamId} className={cx('sx-st', r.teamId === youId && 'you', (i === 5 || i === 9) && 'cut', !tail && 'nomv', open && 'opens')} onClick={open ? () => open(r.teamId) : undefined}>
          <span className="sx-i">{i + 1}</span>
          <LeagueMark name={byId.get(r.teamId)?.name ?? ''} code={codes.get(r.teamId) ?? ''} id={r.teamId} />
          <span className="sx-n" title={byId.get(r.teamId)?.name}>
            {nick(byId.get(r.teamId))}
          </span>
          <span className="sx-wl" aria-hidden>
            <i style={{ width: `${Math.round((100 * r.wins) / Math.max(1, r.wins + r.losses))}%` }} />
          </span>
          <span className="sx-x">
            {r.wins}–{r.losses}
          </span>
          {tail?.(r, i)}
        </div>
      ))}
    </>
  );
}

/** Standings with each team's move since an earlier night. */
function StandMoves({ rows, before, byId, codes, youId, head, note, moves = true }: { rows: StandRow[]; before: StandRow[]; byId: Map<string, Team>; codes: Map<string, string>; youId: string; head: string; note?: string; /** False at the start and on the first break: nothing to move from, so no column of dashes. */ moves?: boolean }) {
  const was = new Map(before.map((r, i) => [r.teamId, i]));
  const move = (r: { teamId: string }, i: number) => {
    const m = (was.get(r.teamId) ?? i) - i;
    return <span className={cx('sx-mv', m > 0 ? 'up' : m < 0 && 'dn')}>{m > 0 ? `▲${m}` : m < 0 ? `▼${-m}` : '–'}</span>;
  };
  return (
    <section>
      <H3 note={note}>{head}</H3>
      <StandRows rows={rows} byId={byId} codes={codes} youId={youId} tail={moves ? move : undefined} />
    </section>
  );
}

/** The MVP ladder (mockup `mvpRow`): rank, face, the line and the move since the last break. */
function MvpLadder({ season, snap, prev, spans, codes, youId, count, head, note }: { season: LiveSeasonResult; snap: SeasonSnapshot; prev: SeasonSnapshot | null; spans: Map<string, PlayerSpan>; codes: Map<string, string>; youId: string; count: number; head: string; note: string }) {
  const now = mvpLadder(season, snap, count);
  const was = prev ? mvpLadder(season, prev, 16).map((l) => `${l.teamId}|${l.spanId}`) : null;
  return (
    <section>
      <H3 note={note}>{head}</H3>
      {now.map((l, i) => {
        const span = spans.get(l.spanId);
        const k = was ? was.indexOf(`${l.teamId}|${l.spanId}`) : -1;
        return (
          <div key={`${l.teamId}${l.spanId}`} className={cx('mvp-r', l.teamId === youId && 'you')}>
            <span className="rk">{i + 1}</span>
            <NFace name={span?.playerName ?? ''} span={span} />
            <div>
              <b>
                {span?.playerName}
                <small>{codes.get(l.teamId)}</small>
              </b>
              <span className="ln">
                {f1(per(l, 'pts'))} pts, {f1(per(l, 'reb'))} reb, {f1(per(l, 'ast'))} ast
              </span>
            </div>
            {was ? <TrendTag move={k < 0 ? 16 - i : k - i} /> : <span />}
          </div>
        );
      })}
    </section>
  );
}

/** A big night: the face, the points, the line and the game. */
function GameLine({ span, line, ctx }: { span: PlayerSpan | undefined; line: BoxLineStats; ctx: ReactNode }) {
  if (!span) return null;
  const line2 = [`${line.fgm} of ${line.fga}`, line.tpm > 0 && `${line.tpm} threes`, line.ftm > 0 && `${line.ftm} of ${line.fta} at the line`, `${line.reb} reb`, `${line.ast} ast`].filter(Boolean).join(', ');
  return (
    <div className="sx-big tall">
      <SeasonFace span={span} size="l" />
      <div style={{ minWidth: 0 }}>
        <span className="sx-w">
          <SeasonName span={span} />
        </span>
        <small>{line2}</small>
        <small className="dim">{ctx}</small>
      </div>
      <span className="sx-v">
        {line.pts}
        <small>pts</small>
      </span>
    </div>
  );
}

/** The best line on a team (or anyone, with `teamId` null) in rounds [from, to). */
export function bestNight(season: LiveSeasonResult, teamId: string | null, from = 0, to = Infinity) {
  let best: { game: LiveSeasonGame; side: 0 | 1 } | null = null;
  for (const g of season.games) {
    if (g.round < from || g.round >= to) continue;
    for (const side of [0, 1] as const) {
      const id = side === 0 ? g.aId : g.bId;
      if (teamId && id !== teamId) continue;
      const top = g.top[side];
      if (!top) continue;
      const cur = best ? best.game.top[best.side]! : null;
      if (!cur || top.line.pts > cur.line.pts || (top.line.pts === cur.line.pts && top.line.reb + top.line.ast > cur.line.reb + cur.line.ast)) best = { game: g, side };
    }
  }
  return best;
}

/** "Tulsa 121, Kentucky 117 · game 38". */
function gameContext(season: LiveSeasonResult, g: LiveSeasonGame, byId: Map<string, Team>, gameNo?: number): string {
  const [a, b] = [byId.get(g.aId), byId.get(g.bId)];
  const winA = g.final[0] > g.final[1];
  const score = winA ? `${nick(a)} ${g.final[0]}, ${nick(b)} ${g.final[1]}` : `${nick(b)} ${g.final[1]}, ${nick(a)} ${g.final[0]}`;
  return `${score}, ${gameNo ? `game ${gameNo}` : dateLabel(season.dates[g.round])}`;
}

/** The extras on the season's last page: your best night and your team's records. */
export function SeasonExtras({ season, you, byId, spans }: { season: LiveSeasonResult; you: Team; byId: Map<string, Team>; spans: Map<string, PlayerSpan> }) {
  const mine = teamGames(season, you.id);
  const best = bestNight(season, you.id);
  const top = best ? best.game.top[best.side] : null;
  const gameNo = best ? mine.findIndex((x) => x.game === best.game) + 1 : 0;
  const bigWin = [...mine].filter((x) => x.won).sort((a, b) => b.us - b.them - (a.us - a.them))[0];
  const most = [...mine].sort((a, b) => b.us - a.us)[0];
  const fewest = [...mine].sort((a, b) => a.them - b.them)[0];
  let run = 0;
  let longest = 0;
  for (const x of mine) {
    run = x.won ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  const vs = (id: string) => nick(byId.get(id));
  return (
    <>
      {top && best && (
        <section>
          <H3 note={`best line for the ${nick(you)}`}>Game of the season</H3>
          <GameLine span={spans.get(top.spanId)} line={top.line} ctx={gameContext(season, best.game, byId, gameNo)} />
        </section>
      )}
      <section>
        <H3 note="this season">Team records</H3>
        {bigWin && (
          <div className="kv">
            <span>Biggest win</span>
            <b>
              +{bigWin.us - bigWin.them} vs {vs(bigWin.opp)}
            </b>
          </div>
        )}
        <div className="kv">
          <span>Longest win streak</span>
          <b>{longest === 1 ? '1 game' : `${longest} games`}</b>
        </div>
        {most && (
          <div className="kv">
            <span>Most points</span>
            <b>
              {most.us} vs {vs(most.opp)}
            </b>
          </div>
        )}
        {fewest && (
          <div className="kv">
            <span>Best defense night</span>
            <b>
              {fewest.them} allowed, {vs(fewest.opp)}
            </b>
          </div>
        )}
      </section>
    </>
  );
}

const NUM_WORDS = ['none', 'one', 'two', 'three', 'four', 'five'];
const surnameOf = (span: PlayerSpan | undefined) => (span ? lastName(span.playerName) : '');

/** The night's headline: the one thing about your last game worth the front page. `named` says the
 * headline already tells who led you. */
function nightHeadline(last: ReturnType<typeof teamGames>[number], streak: number, who: string, you: string, opp: string): { title: string; named: boolean } {
  const line = last.game.top[last.side]?.line;
  const by = Math.abs(last.us - last.them);
  if (line && who && line.pts >= 40) return { title: `${who} drops ${line.pts}`, named: true };
  if (streak >= 3) return { title: `${cap(CARDINALS[streak] ?? String(streak))} in a row`, named: false };
  if (streak <= -3) return { title: `${cap(CARDINALS[-streak] ?? String(-streak))} straight losses`, named: false };
  if (line && who && [line.pts, line.reb, line.ast].every((x) => x >= 10)) return { title: `${who} triple-double`, named: true };
  if (by <= 2) return { title: last.won ? `Win it by ${NUM_WORDS[by]}` : `Lose it by ${NUM_WORDS[by]}`, named: false };
  if (by >= 25) return { title: `${last.won ? you : opp} by ${by}`, named: false };
  if (line && who && line.pts >= 30) return { title: `${who} drops ${line.pts}`, named: true };
  return { title: last.won ? `Beat the ${opp}` : `Lost to the ${opp}`, named: false };
}
const CARDINALS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

interface BigNight {
  span: PlayerSpan;
  teamId: string;
  value: number;
  unit: string;
  text: string;
}
/** The best lines around the league in rounds [from, to), your own team's left out: the most
 * points, the fullest line, and the night's defense (or a hot hand from three, or the next scorer). */
function bigNights(season: LiveSeasonResult, spans: Map<string, PlayerSpan>, byId: Map<string, Team>, youId: string, from: number, to: number): BigNight[] {
  const all: { teamId: string; opp: string; won: boolean; span: PlayerSpan; line: BoxLineStats }[] = [];
  for (const g of season.games) {
    if (g.round < from) continue;
    if (g.round >= to) break;
    for (const side of [0, 1] as const) {
      const teamId = side === 0 ? g.aId : g.bId;
      if (teamId === youId) continue;
      for (const l of g.lines[side]) {
        const span = spans.get(l.spanId);
        if (span) all.push({ teamId, opp: side === 0 ? g.bId : g.aId, won: g.final[side] > g.final[1 - side], span, line: l.line });
      }
    }
  }
  const out: BigNight[] = [];
  const used = new Set<string>();
  const take = (score: (l: BoxLineStats) => number, make: (x: (typeof all)[number]) => Pick<BigNight, 'value' | 'unit' | 'text'>) => {
    let best: (typeof all)[number] | null = null;
    for (const x of all) if (!used.has(x.span.id) && score(x.line) > (best ? score(best.line) : 0)) best = x;
    if (!best) return;
    used.add(best.span.id);
    out.push({ span: best.span, teamId: best.teamId, ...make(best) });
  };
  const result = (x: (typeof all)[number]) => `${x.won ? 'in a win over' : 'in a loss to'} the ${nick(byId.get(x.opp))}`;
  const points = (x: (typeof all)[number]) => ({ value: x.line.pts, unit: 'pts', text: x.line.tpm >= 6 ? `${x.line.tpm} threes ${result(x)}` : `${x.line.fgm} of ${x.line.fga} ${result(x)}` });
  take((l) => l.pts, points);
  take(
    (l) => l.reb + 1.4 * l.ast + 0.3 * l.pts + (l.pts >= 10 && l.reb >= 10 && l.ast >= 10 ? 12 : 0),
    (x) => ({ value: x.line.pts, unit: 'pts', text: `with ${x.line.reb} rebounds and ${x.line.ast} assists` }),
  );
  const most = (k: 'blk' | 'stl' | 'tpm') => all.reduce((m, x) => (used.has(x.span.id) ? m : Math.max(m, x.line[k])), 0);
  if (most('blk') >= 5) take((l) => l.blk, (x) => ({ value: x.line.blk, unit: 'blk', text: result(x) }));
  else if (most('stl') >= 5) take((l) => l.stl, (x) => ({ value: x.line.stl, unit: 'stl', text: result(x) }));
  else if (most('tpm') >= 7) take((l) => l.tpm, (x) => ({ value: x.line.tpm, unit: 'threes', text: result(x) }));
  else take((l) => l.pts, points);
  return out;
}

/** Your next opponent: their record, how they've been going, and how it went between you. */
function NextUp({ season, day, you, byId, stand }: { season: LiveSeasonResult; day: number; you: Team; byId: Map<string, Team>; stand: StandRow[] }) {
  const open = useContext(TeamContext);
  const next = teamGames(season, you.id).find((x) => x.game.round >= day);
  if (!next) return null;
  const row = stand.find((r) => r.teamId === next.opp);
  const form = teamGames(season, next.opp)
    .filter((x) => x.game.round < day)
    .slice(-5);
  const wins = form.filter((x) => x.won).length;
  const met = teamGames(season, you.id).filter((x) => x.opp === next.opp && x.game.round < day);
  const metWins = met.filter((x) => x.won).length;
  const word = NUM_WORDS[form.length];
  const lines = [
    form.length < 3
      ? ''
      : wins === form.length
        ? `Winners of their last ${word}.`
        : wins === 0
          ? `Losers of their last ${word}.`
          : wins * 2 > form.length
            ? `They have won ${NUM_WORDS[wins]} of their last ${word}.`
            : `They have lost ${NUM_WORDS[form.length - wins]} of their last ${word}.`,
    met.length === 0 ? 'Your first meeting.' : metWins * 2 === met.length ? `You are even, ${metWins}–${metWins}.` : metWins * 2 > met.length ? `You lead it ${metWins}–${met.length - metWins}.` : `They lead it ${met.length - metWins}–${metWins}.`,
  ];
  const opp = byId.get(next.opp);
  return (
    <section>
      <H3 note={dateLabel(season.dates[next.game.round])}>Next up</H3>
      <button type="button" className="sx-next" style={teamPanel(opp?.name ?? '')} onClick={() => open?.(next.opp)} title={`${opp?.name}: open the team`}>
        <b>
          {nick(opp)}, {row?.wins ?? 0}–{row?.losses ?? 0}
        </b>
        <span>{lines.filter(Boolean).join(' ')}</span>
      </button>
    </section>
  );
}

/** One night of the season: your last game as a front page, your month, the standings, who's next
 * and the best lines around the league. `day` nights have been played (1..82). The other games of
 * the night fold out, remembered (playtest 2026-10-22: eight games flashing every night was too
 * much, so they start folded). */
const TONIGHT_ALL_KEY = 'draftverse.tonightAll';
function readTonightAll(): boolean {
  try {
    return window.localStorage.getItem(TONIGHT_ALL_KEY) === '1';
  } catch {
    return false;
  }
}

export function CalendarDay({ season, day, you, byId, codes, spans, onWatch, onStats, under }: { /** Your own settings, right under last night. */ under?: ReactNode; season: LiveSeasonResult; day: number; you: Team; byId: Map<string, Team>; codes: Map<string, string>; spans: Map<string, PlayerSpan>; onWatch?: (g: LiveSeasonGame) => void; /** Opens the league leaders so far. */ onStats?: () => void }) {
  const [openOthers, setOpenOthers] = useState(readTonightAll);
  const setOthers = (v: boolean) => {
    setOpenOthers(v);
    try {
      window.localStorage.setItem(TONIGHT_ALL_KEY, v ? '1' : '0');
    } catch {
      // Not remembered; the choice still holds for this visit.
    }
  };
  const round = Math.max(0, day - 1);
  const iso = season.dates[round];
  const all = teamGames(season, you.id);
  const mine = all.filter((x) => x.game.round < day);
  const last = mine[mine.length - 1];
  const stand = standingsAt(season, day);
  const before = standingsAt(season, Math.max(0, day - 3));
  const pos = stand.findIndex((r) => r.teamId === you.id) + 1;
  const leader = stand[0];
  const me = stand[pos - 1];
  const gb = (leader.wins - me.wins + me.losses - leader.losses) / 2;
  const top = last ? last.game.top[last.side] : null;
  const topSpan = top ? spans.get(top.spanId) : undefined;
  const oppName = nick(byId.get(last?.opp ?? ''));
  const head = last ? nightHeadline(last, streakOf(mine.map((x) => x.won)), surnameOf(topSpan), nick(you), oppName) : { title: 'Opening night', named: false };
  const line = [
    last && top && topSpan && `${head.named ? '' : `${surnameOf(topSpan)} had ${top.line.pts} on `}${top.line.fgm} of ${top.line.fga} in the ${last.won ? 'win' : 'loss'}.`,
    pos === 1
      ? stand[1] && stand[1].wins === me.wins
        ? `Tied for first with the ${nick(byId.get(stand[1].teamId))}.`
        : `First in the league, ${gamesText((me.wins - stand[1].wins + stand[1].losses - me.losses) / 2)} clear.`
      : gb === 0
        ? `${cap(ORD_WORDS[pos] ?? ord(pos))}, level with the ${nick(byId.get(leader.teamId))}.`
        : `${cap(ORD_WORDS[pos] ?? ord(pos))} place, ${gamesText(gb)} behind the ${nick(byId.get(leader.teamId))}.`,
  ]
    .filter(Boolean)
    .join(' ');
  // Your month so far: every game of yours this month, played or to come.
  const month = iso.slice(0, 7);
  const monthGames = all.filter((x) => season.dates[x.game.round].slice(0, 7) === month);
  const monthW = monthGames.filter((x) => x.game.round < day && x.won).length;
  const monthL = monthGames.filter((x) => x.game.round < day && !x.won).length;
  const nextRound = all.find((x) => x.game.round >= day)?.game.round;
  const cols = Math.max(8, monthGames.length > 10 ? Math.ceil(monthGames.length / 2) : monthGames.length);
  const others = season.games.filter((g) => g.round === round && g !== last?.game);
  const snap = [...season.snapshots].reverse().find((s) => s.afterRound < day && s.kind === 'month') ?? null;
  const prevSnap = snap ? [...season.snapshots].filter((s) => s.kind === 'month' && s.afterRound < snap.afterRound).pop() ?? null : null;
  const gameCell = (g: LiveSeasonGame) => {
    const aw = g.final[0] > g.final[1];
    return (
      <div key={`${g.aId}${g.bId}`} className="g8">
        <span className={cx('tmr', aw && 'w')}>
          <LeagueMark name={byId.get(g.aId)?.name ?? ''} code={codes.get(g.aId) ?? ''} id={g.aId} />
          {nick(byId.get(g.aId))}
        </span>
        <span className={cx('sc', aw && 'w')}>{g.final[0]}</span>
        <span className={cx('tmr', !aw && 'w')}>
          <LeagueMark name={byId.get(g.bId)?.name ?? ''} code={codes.get(g.bId) ?? ''} id={g.bId} />
          {nick(byId.get(g.bId))}
        </span>
        <span className={cx('sc', !aw && 'w')}>{g.final[1]}</span>
      </div>
    );
  };
  return (
    <>
      {last && (
        <section className="sx-hero sx-last">
          <div className={cx('sx-tm', !last.won && 'lost')} style={teamPanel(you.name)}>
            <span>{nick(you)}</span>
            <b key={last.game.round}>{last.us}</b>
          </div>
          <div className="sx-star" style={topSpan ? bandStyle(topSpan) : undefined}>
            {topSpan && <NFace key={topSpan.id} name={topSpan.playerName} span={topSpan} />}
          </div>
          <div className="sx-say">
            <small>
              {dateLabel(season.dates[last.game.round], true)}, game {mine.length}
            </small>
            <h2 key={`h${last.game.round}`}>{head.title}</h2>
            <p key={`p${last.game.round}`}>{line}</p>
            {onWatch && (
              <button type="button" onClick={() => onWatch(last.game)}>
                Watch it
              </button>
            )}
          </div>
          <div className={cx('sx-tm them', last.won && 'lost')} style={teamPanel(byId.get(last.opp)?.name ?? '')}>
            <span key={last.opp}>{oppName}</span>
            <b key={last.game.round}>{last.them}</b>
          </div>
        </section>
      )}
      {under}
      <section>
        <H3 note={`${monthW}–${monthL} this month`}>{monthOf(iso)}</H3>
        <div className="sx-cal" style={{ '--cols': cols } as CSSProperties}>
          {monthGames.map((x) => {
            const r = x.game.round;
            const played = r < day;
            return (
              <div key={r} className={cx('sx-d', played && (x.won ? 'w' : 'l'), r === last?.game.round && 'now', r === nextRound && 'nx')} title={`${dateLabel(season.dates[r])}, ${nick(byId.get(x.opp))}${played ? `, ${x.us}–${x.them}` : ''}`}>
                <span className="sx-no">{Number(season.dates[r].slice(8))}</span>
                <LeagueMark name={byId.get(x.opp)?.name ?? ''} code={codes.get(x.opp) ?? ''} id={x.opp} />
                {played ? <b>{x.won ? 'W' : 'L'}</b> : r === nextRound ? <b>Next</b> : null}
                {played && (
                  <small>
                    {x.us}–{x.them}
                  </small>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <div className="split">
        <StandMoves rows={stand} before={before} byId={byId} codes={codes} youId={you.id} head="Standings" note={day > 3 ? 'moves this week' : undefined} moves={day > 3} />
        <div className="stack">
          <NextUp season={season} day={day} you={you} byId={byId} stand={stand} />
          <section>
            <H3 note="around the league, this week">Big nights</H3>
            {bigNights(season, spans, byId, you.id, Math.max(0, day - 3), day).map((n) => (
              <div key={n.span.id} className="sx-big">
                <SeasonFace span={n.span} size="m" />
                <div style={{ minWidth: 0 }}>
                  <span className="sx-w">
                    <SeasonName span={n.span} />
                    <LeagueMark name={byId.get(n.teamId)?.name ?? ''} code={codes.get(n.teamId) ?? ''} id={n.teamId} />
                  </span>
                  <small>{n.text}</small>
                </div>
                <span className="sx-v">
                  {n.value}
                  <small>{n.unit}</small>
                </span>
              </div>
            ))}
            {onStats && (
              <button type="button" className="lk-inline sx-all" onClick={onStats}>
                All the league leaders so far
              </button>
            )}
          </section>
          {snap && <MvpLadder season={season} snap={snap} prev={prevSnap} spans={spans} codes={codes} youId={you.id} count={3} head="MVP ladder" note={`after ${snap.label}`} />}
        </div>
      </div>
      {others.length > 0 && (
        <section>
          <button type="button" className="fold" aria-expanded={openOthers} onClick={() => setOthers(!openOthers)}>
            <span>
              Other games tonight <b>{others.length}</b>
            </span>
            <span>{openOthers ? '▾' : '▸'}</span>
          </button>
          {openOthers && <div className="board8">{others.map(gameCell)}</div>}
        </section>
      )}
    </>
  );
}

/** A month break (mockup `#monthBreak`): your month, the standings' moves, the player and the game
 * of the month, the MVP ladder. */
export function MonthBreak({ season, snap, you, byId, codes, spans, under }: { under?: ReactNode; season: LiveSeasonResult; snap: SeasonSnapshot; you: Team; byId: Map<string, Team>; codes: Map<string, string>; spans: Map<string, PlayerSpan> }) {
  const months = season.snapshots.filter((s) => s.kind === 'month');
  const i = months.indexOf(snap);
  const prev = i > 0 ? months[i - 1] : null;
  const from = prev ? prev.afterRound + 1 : 0;
  const to = snap.afterRound + 1;
  const stand = standingsAt(season, to);
  // The first break has nothing to move from: its table shows no moves.
  const before = from > 0 ? standingsAt(season, from) : stand;
  const pos = stand.findIndex((r) => r.teamId === you.id) + 1;
  const monthRec = (id: string) => {
    const g = teamGames(season, id).filter((x) => x.game.round >= from && x.game.round < to);
    return [g.filter((x) => x.won).length, g.filter((x) => !x.won).length] as const;
  };
  const [mw, ml] = monthRec(you.id);
  const bestMonth = [...stand].sort((a, b) => monthRec(b.teamId)[0] - monthRec(a.teamId)[0])[0];
  const wasPos = before.findIndex((r) => r.teamId === you.id) + 1;
  const climbed = stand
    .map((r, k) => ({ id: r.teamId, move: before.findIndex((x) => x.teamId === r.teamId) - k }))
    .sort((a, b) => b.move - a.move)[0];
  const month = delta(snap.players, prev ? prev.players : null).filter((l) => l.games >= (to - from) * 0.6 && l.totals.min / Math.max(1, l.games) >= 20);
  const potm = [...month].sort((a, b) => gameScore(b) - gameScore(a))[0];
  const potmSpan = potm ? spans.get(potm.spanId) : undefined;
  const [pw, pl] = potm ? monthRec(potm.teamId) : [0, 0];
  const night = bestNight(season, null, from, to);
  const nightTop = night ? night.game.top[night.side] : null;
  const label = snap.label === 'November' && from === 0 ? 'October & November' : snap.label;
  return (
    <>
      <div className="prompt">
        <span className="eb">Month break, {label}</span>
        <h2>
          {nick(you)} {mw}–{ml}, {ORD_WORDS[pos] ?? ord(pos)}
        </h2>
        <p>
          {bestMonth.teamId === you.id
            ? 'The best month in the league.'
            : monthRec(bestMonth.teamId)[0] === mw
              ? `You and the ${nick(byId.get(bestMonth.teamId))} had the best month, ${mw}–${ml}.`
              : `The ${nick(byId.get(bestMonth.teamId))} had the best month, ${monthRec(bestMonth.teamId).join('–')}.`}{' '}
          {wasPos && wasPos !== pos ? (pos < wasPos ? `Up ${wasPos - pos} from ${ord(wasPos)}.` : `Down ${pos - wasPos} from ${ord(wasPos)}.`) : from > 0 ? 'Same place as a month ago.' : ''}
          {climbed && climbed.move >= 3 && climbed.id !== you.id && ` The ${nick(byId.get(climbed.id))} climbed ${climbed.move} places.`}
        </p>
      </div>
      {under}
      <div className="split">
        <StandMoves rows={stand} before={before} byId={byId} codes={codes} youId={you.id} head="Standings" note={from > 0 ? `after ${label}, move this month` : `after ${label}`} moves={from > 0} />
        <div className="stack">
          {potm && potmSpan && (
            <section>
              <H3 note={label}>Player of the Month</H3>
              <PlayerPoster
                span={potmSpan}
                label={`${f1(per(potm, 'reb'))} reb, ${f1(per(potm, 'ast'))} ast`}
                value={f1(per(potm, 'pts'))}
                sub={`${nick(byId.get(potm.teamId))}, ${pw}–${pl} in ${label}`}
                team={<LeagueMark name={byId.get(potm.teamId)?.name ?? ''} code={codes.get(potm.teamId) ?? ''} id={potm.teamId} />}
              />
            </section>
          )}
          {night && nightTop && (
            <section>
              <H3>Game of the month</H3>
              <GameLine span={spans.get(nightTop.spanId)} line={nightTop.line} ctx={gameContext(season, night.game, byId)} />
            </section>
          )}
          <MvpLadder season={season} snap={snap} prev={prev} spans={spans} codes={codes} youId={you.id} count={5} head="MVP ladder" note={prev ? `top five, move since ${prev.label}` : 'top five'} />
        </div>
      </div>
    </>
  );
}

/** The All-Star break (mockup `#asgBreak`): the score, the game MVP and the captains' draft. */
export function AllStarBreak({ season, you, codes }: { season: LiveSeasonResult; you: Team; codes: Map<string, string> }) {
  const asg = season.allStarGame;
  if (!asg) return null;
  const capName = (k: 0 | 1) => asg.sides[k][0].span.playerName.split(' ').slice(-1)[0];
  const win: 0 | 1 = asg.final[0] > asg.final[1] ? 0 : 1;
  const yours = asg.sides.flat().filter((x) => x.teamId === you.id).length;
  return (
    <>
      <div className="prompt">
        <span className="eb">All-Star break, {dateLabel(season.dates[season.asgAfterRound])}</span>
        <h2>
          Team {capName(win)} {asg.final[win]}, Team {capName((1 - win) as 0 | 1)} {asg.final[1 - win]}
        </h2>
        <p>
          {asg.mvp ? `${asg.mvp.span.playerName} took the game MVP with ${asg.mvp.line.pts}. ` : ''}
          {yours === 0 ? `No ${nick(you)} among the 24.` : `${yours} ${yours === 1 ? 'player' : 'players'} from the ${nick(you)} made the 24.`}
        </p>
      </div>
      {asg.mvp && (
        <section>
          <H3>Game MVP</H3>
          <GameLine span={asg.mvp.span} line={asg.mvp.line} ctx={`Team ${capName(win)} ${asg.final[win]}, Team ${capName((1 - win) as 0 | 1)} ${asg.final[1 - win]}, ${asg.mvp.side === win ? 'on the winners' : ''}`} />
        </section>
      )}
      <AllStarDraft season={season} you={you} codes={codes} />
    </>
  );
}

/** The captains' draft of the All-Star Game: both sides, starters and reserves, points at the break. */
export function AllStarDraft({ season, you, codes, title }: { season: LiveSeasonResult; you: Team; codes: Map<string, string>; title?: boolean }) {
  const asg = season.allStarGame;
  if (!asg) return null;
  const capName = (k: 0 | 1) => asg.sides[k][0].span.playerName.split(' ').slice(-1)[0];
  const snap = season.snapshots.find((s) => s.kind === 'asg');
  const ppg = (teamId: string, spanId: string) => {
    const l = snap?.players.find((p) => p.teamId === teamId && p.spanId === spanId);
    return l ? f1(per(l, 'pts')) : '—';
  };
  return (
    <section className="asg-sec">
        {title ? (
          <H3 note={`Team ${capName(0)} ${asg.final[0]}, Team ${capName(1)} ${asg.final[1]}${asg.mvp ? `, MVP ${asg.mvp.span.playerName}` : ''}`}>All-Star Game</H3>
        ) : (
          <H3 note="the 24 at the break, captains picked the teams">The captains’ draft</H3>
        )}
        <div className={cx('asg', ([0, 1] as const).some((k) => capName(k).length > 10) && 'long')}>
          {asg.sides.map((side, k) => (
            <Fragment key={k}>
              {k === 1 && <span className="asg-vs">vs</span>}
              <div>
                <div className="asg-cap">
                  <NFace name={side[0].span.playerName} span={side[0].span} />
                  <div>
                    <b>Team {capName(k as 0 | 1)}</b>
                    <small>
                      Captain, {codes.get(side[0].teamId)}, {ppg(side[0].teamId, side[0].span.id)} ppg
                    </small>
                  </div>
                </div>
                <span className="asg-h">Starters</span>
                {side.slice(0, 5).map((x) => (
                  <div key={x.span.id} className={cx('asg-r', x.teamId === you.id && 'you')}>
                    <span className="pk">{x.pick === null ? 'C' : `#${x.pick}`}</span>
                    <span className="nm">
                      <SeasonName span={x.span} />
                      <small>{codes.get(x.teamId)}</small>
                    </span>
                    <span className="v">{ppg(x.teamId, x.span.id)}</span>
                  </div>
                ))}
                <span className="asg-h">Reserves</span>
                <div className="asg-res">
                  {side.slice(5).map((x) => (
                    <div key={x.span.id} className={cx('asg-r res', x.teamId === you.id && 'you')}>
                      <span className="pk">#{x.pick}</span>
                      <span className="nm">
                        <SeasonName span={x.span} />
                        <small>{codes.get(x.teamId)}</small>
                      </span>
                      <span className="v">{ppg(x.teamId, x.span.id)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Fragment>
          ))}
        </div>
        <p className="asg-note">C captain, #pick in the captains’ draft, points per game at the break.</p>
    </section>
  );
}
