import { initialAndSurname, nicknameIfNeeded } from '../data/nicknames';
import { Fragment, createContext, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { Team } from '../engine/types';
import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import {
  engineTeamViews,
  seasonSeed,
  playLiveAllStarGame,
  playLivePlayInGame,
  playLivePlayoffGame,
  playLiveSeasonGame,
  seasonMargin,
  gameScorePerGame,
  playoffLinesShown,
  seasonLinesThrough,
  type LivePlayInGame,
  type LivePlayoffResult,
  type LiveSeasonGame,
  type LivePlayoffSeries,
  type LiveSeasonResult,
  type SeasonPlayerLine,
  type SimProgress,
} from '../engine/liveSeason';
import { gameWinProbability, projectMatchup, seriesWinProbability } from '../engine/matchup';
import { seriesDesk, type SeriesSide } from '../engine/deskSeries';
import { seasonStory, seriesVerdict } from '../engine/seasonStory';
import { generateRosterInsights, insightContextFor, type RosterInsight } from '../engine/insights';
import { buildTeamFeatureSnapshot } from '../engine/insightMapper';
import { rankTeams, scoreTeam, talentOnDefenseScale } from '../engine/scoring';
import { teamMetricValues } from '../engine/teamMetrics';
import { RivalEdge } from './AllMetrics';
import { teamNickname, theTeam } from '../engine/teamNames';
import { teamFacts } from '../engine/teamFacts';
import { primeOf } from '../engine/prime';
import { useBack } from '../night/back';
import LiveGameNight from '../night/LiveGameNight';
import { SeriesDesk } from './SeriesDesk';
import { LeagueMark, TeamContext } from '../night/league';
import { FiveCard, LeaderBoards, PlayerPoster, SeasonFace, SeasonName, teamPanel } from '../night/seasonPieces';
import { NSelect, Actions, Btn, Dialog, FaceContext, FitName, H3, Mast, NFace, NightGame, Prompt, RosterList, SLOTS, SubNote, Tally, cx, fitForms } from '../night/ui';
import { primaryStarters } from '../engine/rotation';
import { SpanCard } from './PlayerPeekModal';
import type { SyncPlayoffs } from './ResultsScreen';
import { ShareNight, type PosterData } from '../night/Share';
import type { AttackFocus } from '../engine/liveGame';
import HowWePlay, { readyLine, SoFar, styleLine } from './HowWePlay';
import { stretchesOf } from './styleTalk';
import { keepStyle, practiceOf, readyFor, replayOf, seasonHome, styleOnNight, yourGames, seasonPart, type Fixture } from './playedGames';
import SeasonMatch, { simYours } from './SeasonMatch';
import { AllStarBreak, AllStarDraft, CalendarDay, MonthBreak, StandRows, SeasonExtras, dateLabel, monthOf, standingsAt, teamGames } from './SeasonCalendar';

/**
 * 2026-10-08, the user (season simulation): the season after a draft. First the regular season —
 * Overview, Standings, Stats and Awards — then the playoffs as a chapter of their own: the bracket,
 * your series with the next game as the one main button, a screen between rounds, and the end of
 * your run or the title. The playoffs stay hidden until you play them, so nothing is spoiled.
 * 2026-10-21, the night edition (mockup `alltime.html` #season #stats #awards #playoffs #series
 * #finale #finaleOut #liveGame #pcard #share): one aside with the season's record and its pages.
 */

export type SeasonState =
  | { status: 'running'; progress: SimProgress | null }
  | { status: 'done'; season: LiveSeasonResult; playoffs: LivePlayoffResult | null };

/** How much of the playoffs is out: rounds before `round` in full, `game` games of that round. */
type Reveal = { kind: 'none' } | { kind: 'live'; round: number; game: number } | { kind: 'all' };
/** How many games of a series this moment of the playoffs has shown. */
const shownBy = (reveal: Reveal, last: number) => (round: number, s: LivePlayoffSeries) => {
  if (reveal.kind === 'all' || (reveal.kind === 'live' && reveal.round > last)) return s.games.length;
  if (reveal.kind !== 'live') return 0;
  return round < reveal.round ? s.games.length : round > reveal.round ? 0 : Math.min(s.games.length, reveal.game);
};
type Tab = 'overview' | 'standings' | 'stats' | 'awards';
type Chapter = 'calendar' | 'season' | 'playoffs';
interface Watching {
  round: number;
  series: number;
  game: number;
  /** Yours, and not played yet: you play it. */
  mine?: boolean;
}

const AWARD_MIN_GAMES = 58;
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const ORD_WORDS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth'];
const POS_ORDER = ['PG', 'SG', 'SF', 'PF', 'C'];
const per = (l: SeasonPlayerLine, k: keyof SeasonPlayerLine['totals']) => l.totals[k] / Math.max(1, l.games);
const f1 = (x: number) => x.toFixed(1);
const pct = (made: number, att: number) => (att > 0 ? (100 * made) / att : 0);
/** A shooting percentage, or "—" on too few tries to mean anything (playtest 2026-10-22: Shaq's
 * 50.0 3P% on two threes). */
const MIN_TRIES = 10;
const pctOr = (made: number, att: number) => (att >= MIN_TRIES ? f1(pct(made, att)) : '—');
const mascot = (team: Team | undefined) => (team ? teamNickname(team.name) : '');
const plural = (n: number, word: string) => `${n} ${word}${Math.abs(n) === 1 ? '' : 's'}`;
const lastName = (n: string) => n.split(' ').slice(-1)[0];
/** "Otto Porter Jr." is "Porter Jr.". */
const surname = (n: string) => n.split(' ').slice(/ (Jr\.?|Sr\.?|II|III|IV)$/i.test(n) ? -2 : -1).join(' ');
const signed = (v: number, digits = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;

/** "Terry Porter" → "T. Porter"; a one-word name stays as it is. A surname too long for a phone row
 * turns it round (2026-10-29, the user: "Zrób Giannis A."): "Giannis Antetokounmpo" → "Giannis A.". */
const LONG_SURNAME = 10;
const shortName = (name: string) => {
  const i = name.indexOf(' ');
  if (i < 0) return name;
  const last = name.slice(i + 1);
  // The nickname where "G. Antetokounmpo" would not fit (`nicknameIfNeeded`), else the turned-round form.
  const plain = `${name[0]}. ${last}`;
  const nick = nicknameIfNeeded(name, plain);
  if (nick !== plain) return nick;
  return last.length > LONG_SURNAME ? `${name.slice(0, i)} ${last[0]}.` : plain;
};

/**
 * 2026-10-14 (playtest 12): any player name in the season opens his card — who he is and which
 * years of his career, where he went in the draft, his season next to the real years' numbers, and
 * his playoffs once they're out.
 */
const PlayerCardContext = createContext<((line: SeasonPlayerLine) => void) | null>(null);

function PlayerName({ line, children }: { line: SeasonPlayerLine; children?: ReactNode }) {
  const open = useContext(PlayerCardContext);
  const label = children ?? line.span.playerName;
  if (!open) return <>{label}</>;
  return (
    <button type="button" className="pn" onClick={() => open(line)} title={`${line.span.playerName}: his card`}>
      {label}
    </button>
  );
}

/**
 * 2026-10-22, playtest ("fajnie jakbym mógł kliknąć w zespół i zobaczyć ich graczy i statystyki";
 * mockup `alltime.html` #teamWin): a team's window — where it stands, how the engine rates it, its
 * last five, its players' season (and playoffs, as far as they've been shown), and it next to you.
 * Everything stops at `rounds`: during the calendar nothing past tonight.
 */
function TeamWindow({
  teamId,
  byId,
  codes,
  season,
  rounds,
  playoffs,
  status,
  you,
  views,
  onClose,
}: {
  teamId: string;
  byId: Map<string, Team>;
  codes: Map<string, string>;
  season: LiveSeasonResult;
  rounds: number;
  playoffs: SeasonPlayerLine[] | null;
  status: string;
  you: Team;
  views: ReturnType<typeof engineTeamViews>;
  onClose: () => void;
}) {
  const team = byId.get(teamId);
  const [phase, setPhase] = useState<'season' | 'playoffs'>('season');
  const lines = useMemo(() => (rounds >= season.dates.length ? season.players : seasonLinesThrough(season, rounds)).filter((l) => l.teamId === teamId), [season, rounds, teamId]);
  const scores = useMemo(() => (team ? { them: scoreTeam(team), me: scoreTeam(you) } : null), [team, you]);
  if (!team || !scores) return null;
  const view = views.get(teamId);
  const shown = phase === 'playoffs' && playoffs ? playoffs.filter((l) => l.teamId === teamId) : lines;
  const byMin = (a: SeasonPlayerLine, b: SeasonPlayerLine) => b.totals.min / Math.max(1, b.games) - a.totals.min / Math.max(1, a.games);
  const last5 = teamGames(season, teamId)
    .filter((x) => x.game.round < rounds)
    .slice(-5);
  const meetings = teamGames(season, you.id).filter((x) => x.opp === teamId && x.game.round < rounds);
  const mw = meetings.filter((x) => x.won).length;
  const isYou = teamId === you.id;
  const margin = isYou ? 0 : projectMatchup(you, team, undefined, undefined, 'playoffs').marginA;
  const series = Math.round(seriesWinProbability(gameWinProbability(margin)) * 100);
  const nick = mascot(team);
  const edge = (
    [
      ['Talent', talentOnDefenseScale(scores.them.talentScore), talentOnDefenseScale(scores.me.talentScore)],
      ['Offense', scores.them.offenseScore, scores.me.offenseScore],
      ['Defense', scores.them.defenseScore, scores.me.defenseScore],
      ['Spacing', scores.them.spacingScore, scores.me.spacingScore],
      ['Fit', scores.them.fitScore, scores.me.fitScore],
      ['Bench', scores.them.benchDepthScore, scores.me.benchDepthScore],
    ] as const
  ).map(([label, t, m]) => ({ label, theirs: Math.round(t), mine: Math.round(m) }));
  return (
    <Dialog
      className="wide twin"
      onClose={onClose}
      title={
        <span className="tw-head">
          <LeagueMark name={team.name} code={codes.get(teamId) ?? ''} />
          <span>
            <b>{team.name}</b>
            <small>{status}</small>
          </span>
        </span>
      }
    >
      <div className="tw-nums">
        <div>
          <span>Team rating</span>
          <b>{view?.overall ?? Math.round(scores.them.overall)}</b>
        </div>
        <div>
          <span>Offense</span>
          <b>{Math.round(scores.them.offenseScore)}</b>
        </div>
        <div>
          <span>Defense</span>
          <b>{Math.round(scores.them.defenseScore)}</b>
        </div>
        <div>
          <span>Last five</span>
          <div className="wl">
            {last5.length ? (
              last5.map((x) => (
                <i key={x.game.round} className={x.won ? 'w' : 'l'} title={`${dateLabel(season.dates[x.game.round])} · ${x.won ? 'beat' : 'lost to'} the ${mascot(byId.get(x.opp))} ${x.us}–${x.them}`}>
                  {x.won ? 'W' : 'L'}
                </i>
              ))
            ) : (
              <em>no games yet</em>
            )}
          </div>
        </div>
      </div>
      <div className="tw-split">
        <section>
          <H3
            note={
              playoffs ? (
                <span className="sw">
                  <button type="button" className={cx(phase === 'season' && 'on')} onClick={() => setPhase('season')}>
                    Season
                  </button>
                  <button type="button" className={cx(phase === 'playoffs' && 'on')} onClick={() => setPhase('playoffs')}>
                    Playoffs
                  </button>
                </span>
              ) : rounds < season.dates.length ? (
                `through ${dateLabel(season.dates[Math.max(0, rounds - 1)])}`
              ) : (
                'regular season'
              )
            }
          >
            Roster
          </H3>
          {shown.length === 0 ? (
            <p className="empty-note">{phase === 'playoffs' ? 'No playoff games for them yet.' : 'No games yet.'}</p>
          ) : (
            <SeasonTable
              groups={[
                // the five in position order, PG to C (2026-10-29, the user); the bench by minutes
                ['Starting five', shown.filter((l) => l.starter).sort((a, b) => POS_ORDER.indexOf(a.span.primaryPosition.split('/')[0]) - POS_ORDER.indexOf(b.span.primaryPosition.split('/')[0]) || byMin(a, b))],
                ['Bench', shown.filter((l) => !l.starter).sort(byMin)],
              ]}
            />
          )}
        </section>
        <section>
          {isYou ? (
            <>
              <H3>Your team</H3>
              <p className="empty-note">This is you. Open a rival to see how you match up.</p>
            </>
          ) : (
            <>
              <H3 note={`series ${series}% · best of 7`}>You vs them</H3>
              <RivalEdge nick={nick} scores={edge} metrics={() => ({ theirs: teamMetricValues(team), mine: teamMetricValues(you) })} />
              <p className="empty-note" style={{ marginTop: 10 }}>
                {meetings.length ? `Season series ${mw}–${meetings.length - mw}.` : 'You haven’t met yet.'} Series odds are your chance to beat them in a best-of-7.
              </p>
            </>
          )}
        </section>
      </div>
    </Dialog>
  );
}

function SeasonPlayerCard({
  line,
  teams,
  byId,
  codes,
  season,
  playoffs,
  onClose,
}: {
  line: SeasonPlayerLine;
  teams: Team[];
  byId: Map<string, Team>;
  codes: Map<string, string>;
  season: LiveSeasonResult;
  playoffs: LivePlayoffResult | null;
  onClose: () => void;
}) {
  const span = line.span;
  const team = byId.get(line.teamId);
  // Where he went: the draft runs in draft-slot order, snaking every round.
  const order = [...teams].sort((a, b) => a.draftSlot - b.draftSlot);
  const teamIdx = order.findIndex((t) => t.id === line.teamId);
  const round = team ? team.roster.findIndex((p) => p.id === span.id) : -1;
  const pick = teamIdx >= 0 && round >= 0 ? round * order.length + (round % 2 === 0 ? teamIdx : order.length - 1 - teamIdx) + 1 : null;
  const po = playoffs?.players.find((l) => l.teamId === line.teamId && l.span.id === span.id) ?? null;
  const rank = season.players
    .filter((l) => l.games >= AWARD_MIN_GAMES)
    .sort((a, b) => per(b, 'pts') - per(a, 'pts'))
    .findIndex((l) => l === line);
  const statRow = (l: SeasonPlayerLine) => [
    String(l.games),
    f1(per(l, 'min')),
    f1(per(l, 'pts')),
    f1(per(l, 'reb')),
    f1(per(l, 'ast')),
    f1(per(l, 'stl')),
    f1(per(l, 'blk')),
    f1(pct(l.totals.fgm, l.totals.fga)),
    pctOr(l.totals.tpm, l.totals.tpa),
    pctOr(l.totals.ftm, l.totals.fta),
    f1(per(l, 'tov')),
    f1(per(l, 'pf')),
  ];
  const heads = ['G', 'MIN', 'PTS', 'REB', 'AST', 'STL', 'BLK', 'FG%', '3P%', 'FT%', 'TOV', 'PF'];
  return (
    <Dialog title={null} onClose={onClose} className="pcard">
      <PlayerPoster span={span} label="PRIME" value={primeOf(span)} sub={`${span.primaryPosition}, ${span.spanLabel}`} />
      <div className="pc-facts">
        <span>
          {team && <LeagueMark name={team.name} code={codes.get(team.id) ?? ''} id={team.id} />} <b>{team?.name}</b>
        </span>
        {pick !== null && (
          <span>
            Drafted <b>#{pick}</b> · round {round + 1}
          </span>
        )}
        <span>
          {line.starter ? 'Starter' : 'Bench'}
          {rank >= 0 && rank < 30 && (
            <>
              {' '}
              · <b>{ord(rank + 1)}</b> in the league in points
            </>
          )}
        </span>
      </div>
      {/* 2026-10-29 (playtest 9: FG% ran off the edge; "niepotrzebnie dwa razy season";
          "uporządkowanie danych"): on a phone the line comes in three groups — points, rebounds and
          assists big, then the shooting, then the rest in small — with the playoffs under each
          number when he played them. */}
      <p className="pc-gm">
        <b>{line.games}</b> games · <b>{f1(per(line, 'min'))}</b> min
        {po && po.games > 0 && (
          <>
            {' '}
            · playoffs <b>{po.games}</b> · <b>{f1(per(po, 'min'))}</b> min
          </>
        )}
      </p>
      <div className="pc-grid">
        {(
          [
            ['big', [2, 3, 4]],
            ['shoot', [7, 8, 9]],
            ['rest', [5, 6, 10, 11]],
          ] as const
        ).map(([g, idx]) => (
          <div key={g} className={`pg-${g}`}>
            {idx.map((i) => (
              <div key={heads[i]}>
                <span>{heads[i]}</span>
                <b>{statRow(line)[i]}</b>
                {po && po.games > 0 && <small>PO {statRow(po)[i]}</small>}
              </div>
            ))}
          </div>
        ))}
      </div>
      {(
        [
          [0, heads.length, 'pc-all'],
        ] as const
      ).map(([from, to, cls]) => (
        <div key={`${cls}${from}`} className={cx('pc-wrap', cls)}>
          <table className="pc-t">
            <thead>
              <tr>
                <th />
                {heads.slice(from, to).map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                ['Season', line] as const,
                ...(po && po.games > 0 ? [['Playoffs', po] as const] : []),
              ].map(([label, l]) => (
                <tr key={label}>
                  <td>{label}</td>
                  {statRow(l)
                    .slice(from, to)
                    .map((v, i) => (
                      <td key={i} className={i + from === 2 ? 'k' : undefined}>
                        {v}
                      </td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <p className="pc-real">
        His real {span.spanLabel}:{' '}
        <b>
          {span.box.ppg.toFixed(1)} pts · {span.box.rpg.toFixed(1)} reb · {span.box.apg.toFixed(1)} ast
        </b>{' '}
        a game.
      </p>
    </Dialog>
  );
}

/** 2026-10-14 (playtest 13): where you are in the season — the chapter, the tab and how far the
 * playoffs have gone — is kept per season (the same draft always plays the same one), so leaving
 * or reloading comes back to the same place. */
interface SeasonProgress {
  chapter: Chapter;
  tab: Tab;
  reveal: Reveal;
  /** The calendar: nights played, the breaks already seen, breaks off. */
  day?: number;
  seen?: string[];
  noBreaks?: boolean;
  playInDone?: boolean;
}
const SEASON_PROGRESS_KEY = 'draftverse.seasonProgress.v1';

/** Whether this league's season has been played to the end (the Finals shown), from the saved
 * progress — the results then show "Your season" (playtest 2026-10-22). */
export function seasonPlayed(teams: Team[]): boolean {
  const saved = readSeasonProgress(seasonSeed(teams));
  if (!saved) return false;
  return saved.reveal.kind === 'all' || (saved.reveal.kind === 'live' && saved.reveal.round >= 3);
}

function readSeasonProgress(seed: string): SeasonProgress | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SEASON_PROGRESS_KEY) ?? 'null') as (SeasonProgress & { seed: string }) | null;
    return saved && saved.seed === seed ? saved : null;
  } catch {
    return null;
  }
}

/** What the end of the season offers besides sharing (playtest 2026-10-22: only a small "← Menu",
 * which went back to the results). */
export interface SeasonEnd {
  onNewDraft?: () => void;
  onMenu: () => void;
  /** 2026-11-12, the run's summary (draft rank, season, points, XP), shown once the finals are done. */
  summary?: ReactNode;
}

export default function SeasonView({
  teams,
  codes,
  state,
  onClose,
  end,
  sync,
  help,
  onPlayed,
  place,
}: {
  teams: Team[];
  codes: Map<string, string>;
  state: SeasonState;
  onClose: () => void;
  end?: SeasonEnd;
  /** An online room (2026-11-13): the playoffs go round by round for the whole room. */
  sync?: SyncPlayoffs;
  help?: SeasonHelp;
  /** Your playoff games are played, not watched: after each one the bracket has to be counted again. */
  onPlayed?: OnPlayed;
  /** Your place on the results screen (the Power Ranking). */
  place?: number;
}) {
  useBack(onClose);
  const seed = useMemo(() => seasonSeed(teams), [teams]);
  const [saved] = useState(() => readSeasonProgress(seed));
  const [chapter, setChapter] = useState<Chapter>(saved?.chapter ?? 'calendar');
  const [tab, setTab] = useState<Tab>(saved?.tab ?? 'overview');
  const [reveal, setRevealRaw] = useState<Reveal>(saved?.reveal ?? { kind: 'none' });
  // Online: no round past the room's slowest player (a held step stops at the start of that round).
  const playoffRounds = state.status === 'done' ? (state.playoffs?.rounds.length ?? 0) : 0;
  const setReveal = (next: Reveal) => {
    if (!sync) return setRevealRaw(next);
    // A round can be played once everyone has finished the one before (reached its start).
    const want = next.kind === 'all' ? playoffRounds : next.kind === 'live' ? next.round : 0;
    if (want < sync.gate || (next.kind === 'live' && want === sync.gate && next.game === 0) || next.kind === 'none') return setRevealRaw(next);
    setRevealRaw({ kind: 'live', round: sync.gate, game: 0 });
  };
  const roundsDone = reveal.kind === 'all' ? playoffRounds : reveal.kind === 'live' ? reveal.round : 0;
  const syncShown = sync?.onShown;
  useEffect(() => {
    syncShown?.(roundsDone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundsDone]);
  const held = Boolean(sync && reveal.kind === 'live' && roundsDone >= sync.gate && roundsDone < playoffRounds);
  const onHeld = sync?.onHeld;
  useEffect(() => onHeld?.(held), [held, onHeld]);
  const [day, setDay] = useState(saved?.day ?? 0);
  const [seen, setSeen] = useState<string[]>(saved?.seen ?? []);
  const [noBreaks, setNoBreaks] = useState(saved?.noBreaks ?? false);
  const [playInDone, setPlayInDone] = useState(saved?.playInDone ?? false);
  useEffect(() => {
    try {
      window.localStorage.setItem(SEASON_PROGRESS_KEY, JSON.stringify({ seed, chapter, tab, reveal, day, seen, noBreaks, playInDone }));
    } catch {
      // Not kept — the season still plays, it just starts over next time.
    }
  }, [seed, chapter, tab, reveal, day, seen, noBreaks, playInDone]);
  // A new chapter, tab or playoff step starts at the top (playtest 13: "z automatu przesuwać na górę").
  const revealRound = reveal.kind === 'live' ? reveal.round : -1;
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [chapter, tab, reveal.kind, revealRound]);

  // 2026-12-23 (the UI pass): your team is one colour all season, its own (`.sx-root`).
  const yours = teamPanel(teams.find((t) => t.isHuman)?.name ?? '');
  if (state.status === 'running')
    return (
      <div className="sx-root" style={yours}>
        <Playing progress={state.progress} onClose={onClose} help={help} />
      </div>
    );
  return (
    <div className="sx-root" style={yours}>
    <SeasonBody
      teams={teams}
      codes={codes}
      season={state.season}
      playoffs={state.playoffs}
      chapter={chapter}
      setChapter={setChapter}
      tab={tab}
      setTab={setTab}
      reveal={reveal}
      setReveal={setReveal}
      onClose={onClose}
      end={end}
      help={help}
      onPlayed={onPlayed}
      place={place}
      calendar={{ day, setDay, seen, setSeen, noBreaks, setNoBreaks, playInDone, setPlayInDone }}
    />
    </div>
  );
}

/** One of your games was played, or your team plays another way from now on (`season`): the results that follow are counted again. */
export type OnPlayed = (what?: 'season') => void | Promise<void>;
interface CalendarState {
  day: number;
  setDay: (d: number | ((d: number) => number)) => void;
  seen: string[];
  setSeen: (s: string[]) => void;
  noBreaks: boolean;
  setNoBreaks: (v: boolean) => void;
  playInDone: boolean;
  setPlayInDone: (v: boolean) => void;
}

/** How to play and Settings, as in the draft (2026-12-25: the phone's app bar lost both icons after it). */
export interface SeasonHelp {
  onHowTo: () => void;
  onSettings: () => void;
  /** One of the two windows is open: the calendar waits. */
  open: boolean;
}
const helpLinks = (help?: SeasonHelp) => (help ? { onHowTo: help.onHowTo, onSettings: help.onSettings } : {});

function Playing({ progress, onClose, help }: { progress: SimProgress | null; onClose: () => void; help?: SeasonHelp }) {
  const share = progress ? progress.played / Math.max(1, progress.total) : 0;
  return (
    <NightGame
      aside={
        <>
          <Mast title="Your Season" sub={progress ? `${progress.played} of ${progress.total} games · simulating` : 'Tip-off · simulating'} />
          <div className="sprog keep">
            <i style={{ width: `${Math.round(share * 100)}%` }} />
          </div>
          <Actions links={{ onMenu: onClose, ...helpLinks(help) }} />
        </>
      }
    >
      <Prompt eb="Regular season · live" title="Playing the season…" now>
        82 games for every team, each one played on the game engine. Then the top eight play the playoffs.
      </Prompt>
    </NightGame>
  );
}

/** Your team's per-game leaders in one stat. */
function teamLeader(lines: SeasonPlayerLine[], key: keyof SeasonPlayerLine['totals']): SeasonPlayerLine | undefined {
  return [...lines].filter((l) => l.games >= 20).sort((a, b) => per(b, key) - per(a, key))[0];
}

function SeasonBody({
  teams,
  codes,
  season,
  playoffs,
  chapter,
  setChapter,
  tab,
  setTab,
  reveal,
  setReveal,
  onClose,
  end,
  help,
  calendar,
  onPlayed,
  place,
}: {
  teams: Team[];
  /** Your place on the results screen (the Power Ranking). */
  place?: number;
  codes: Map<string, string>;
  season: LiveSeasonResult;
  playoffs: LivePlayoffResult | null;
  chapter: Chapter;
  setChapter: (c: Chapter) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  reveal: Reveal;
  setReveal: (r: Reveal) => void;
  onClose: () => void;
  end?: SeasonEnd;
  help?: SeasonHelp;
  calendar: CalendarState;
  onPlayed?: OnPlayed;
}) {
  const byId = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const spans = useMemo(() => new Map(teams.flatMap((t) => t.roster.map((p) => [p.id, p] as const))), [teams]);
  const you = teams.find((t) => t.isHuman) ?? teams[0];
  const views = useMemo(() => engineTeamViews(teams), [teams]);
  // What your draft report said (the results screen's cut), for the season story to check.
  const report = useMemo((): RosterInsight[] => {
    const me = rankTeams(teams).find((r) => r.team.isHuman);
    if (!me) return [];
    const at = place ?? me.rank, podium = at <= 3;
    const ins = generateRosterInsights(buildTeamFeatureSnapshot(me.team), undefined, insightContextFor(me.breakdown, at, teams.length));
    return [...ins.concerns.slice(0, podium ? 1 : 2), ...ins.strengths.slice(0, podium ? 3 : 2)];
  }, [teams, place]);
  const mark = (id: string) => <LeagueMark name={byId.get(id)?.name ?? ''} code={codes.get(id) ?? ''} id={id} />;
  const rank = season.standings.findIndex((r) => r.teamId === you.id) + 1;
  const record = season.standings[rank - 1];
  const finalsDone = playoffs !== null && (reveal.kind === 'all' || (reveal.kind === 'live' && reveal.round >= playoffs.rounds.length));
  // The playoffs so far (playtest 2026-10-22): the games shown, nothing still to come.
  const playoffsSoFar = useMemo(
    () => (playoffs && !finalsDone && reveal.kind === 'live' ? { ...playoffs, players: playoffLinesShown(playoffs, shownBy(reveal, playoffs.rounds.length - 1)) } : null),
    [playoffs, finalsDone, reveal],
  );
  const [card, setCard] = useState<SeasonPlayerLine | null>(null);
  const [peek, setPeek] = useState<PlayerSpan | null>(null);
  const [teamOpen, setTeamOpen] = useState<string | null>(null);
  const openTeam = (id: string) => {
    setCard(null);
    setPeek(null);
    setTeamOpen(id);
  };
  // The team window's view of the season: during the calendar nothing past tonight.
  const teamRounds = chapter === 'calendar' ? calendar.day : season.dates.length;
  const teamStatus = (id: string) => {
    const st = standingsAt(season, teamRounds);
    const pos = st.findIndex((r) => r.teamId === id) + 1;
    const row = st[pos - 1];
    if (!row) return '';
    const rec = `${row.wins}–${row.losses}`;
    if (chapter === 'calendar') return teamRounds === 0 ? 'Opening night' : `${ord(pos)} · ${rec} · through ${dateLabel(season.dates[teamRounds - 1])}`;
    const head = `${ord(pos)} seed · ${rec}`;
    if (!playoffs || !finalsDone) return head;
    if (playoffs.championId === id) return `${head} · champions`;
    const runs = playoffs.rounds.flat().filter((x) => x.teamAId === id || x.teamBId === id);
    const out = runs[runs.length - 1];
    if (!out) return `${head} · missed the playoffs`;
    const [w, l] = out.teamAId === id ? [out.gamesWonA, out.gamesWonB] : [out.gamesWonB, out.gamesWonA];
    return `${head} · lost the ${out.roundLabel.replace(/s$/, '')} ${w}–${l} to the ${mascot(byId.get(out.winnerId))}`;
  };
  // A face opens his season card: during the calendar the season through tonight, nothing later.
  const openFace = (span: PlayerSpan) => {
    const lines = chapter === 'calendar' ? seasonLinesThrough(season, calendar.day) : season.players;
    const line = lines.find((l) => l.span.id === span.id);
    if (line) setCard(line);
    else setPeek(span);
  };
  const [sharing, setSharing] = useState(false);
  const startPlayoffs = () => {
    if (reveal.kind === 'none') setReveal({ kind: 'live', round: 0, game: 0 });
    setChapter('playoffs');
  };
  const yourLines = season.players.filter((l) => l.teamId === you.id);
  const seedOf = (id: string) => season.standings.findIndex((r) => r.teamId === id) + 1;
  const rounds = playoffs?.rounds ?? [];
  const yourRuns = rounds.flatMap((r) => r.filter((x) => x.teamAId === you.id || x.teamBId === you.id));
  const lastRun = yourRuns[yourRuns.length - 1];
  const champ = playoffs?.championId;
  const runWL = (s: LivePlayoffSeries) => (s.teamAId === you.id ? [s.gamesWonA, s.gamesWonB] : [s.gamesWonB, s.gamesWonA]);
  const poW = yourRuns.reduce((n, s) => n + runWL(s)[0], 0);
  const poL = yourRuns.reduce((n, s) => n + runWL(s)[1], 0);
  const result = !finalsDone
    ? null
    : champ === you.id
      ? 'Champions'
      : lastRun
        ? `Out in the ${lastRun.roundLabel.toLowerCase()}, ${runWL(lastRun).join('–')} to ${mascot(byId.get(lastRun.teamAId === you.id ? lastRun.teamBId : lastRun.teamAId))}`
        : 'Missed the playoffs';
  // The season card's band: the result big, the series that ended it beside (2026-10-29).
  const verdict: [string, string?] | null = !finalsDone
    ? null
    : champ === you.id
      ? ['Champions', `${poW}–${poL} in the playoffs`]
      : lastRun
        ? [`Out in the ${lastRun.roundLabel.toLowerCase()}`, `${runWL(lastRun).join('–')} to the ${mascot(byId.get(lastRun.teamAId === you.id ? lastRun.teamBId : lastRun.teamAId))}`]
        : ['Missed the playoffs', `${ord(rank)} seed`];

  // The aside: the record on top, the season's pages, your leaders, then the way on.
  const nav: { id: Tab | 'playoffs'; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'standings', label: 'Standings' },
    { id: 'stats', label: 'Stats' },
    { id: 'awards', label: 'Awards' },
    { id: 'playoffs', label: 'Playoffs' },
  ];
  const onNav = (id: Tab | 'playoffs') => {
    if (id === 'playoffs') {
      if (playoffs) startPlayoffs();
      return;
    }
    setChapter('season');
    setTab(id);
  };
  const leaders: [string, keyof SeasonPlayerLine['totals']][] = [
    ['Points', 'pts'],
    ['Rebounds', 'reb'],
    ['Assists', 'ast'],
    ['Blocks', 'blk'],
  ];
  const playoffsLabel = reveal.kind === 'none' ? (rank <= 8 ? 'Playoffs →' : 'See the playoffs →') : finalsDone ? 'The playoffs →' : 'Back to the playoffs →';
  const aside = (extra?: ReactNode, buttons?: ReactNode) => (
    <>
      <Mast title="Your Season" sub={finalsDone ? 'Regular season + playoffs · final' : `82 games · ${teams.length} teams · a play-in for 7 to 10`} />
      {finalsDone ? (
        <>
          <Tally you={`${record.wins}–${record.losses}`} mid={champ === you.id ? '🏆' : lastRun ? lastRun.roundLabel.replace('Quarterfinals', 'QF').replace('Semifinals', 'Semis') : '—'} ai={yourRuns.length ? `${poW}–${poL}` : '—'} youK="Season" midK="Result" aiK="Playoffs" plain small />
          <SubNote>
            <b>{result}</b> · {ord(rank)} seed
          </SubNote>
        </>
      ) : (
        <Tally you={record.wins} mid={ord(rank)} ai={record.losses} youK="Won" midK="Seed" aiK="Lost" plain />
      )}
      <section className="snav keep">
        <H3>Season</H3>
        {nav.map((n) => {
          const on = n.id === 'playoffs' ? chapter === 'playoffs' : chapter === 'season' && tab === n.id;
          return (
            <button key={n.id} type="button" className={cx('kv nav', on && 'on')} onClick={() => onNav(n.id)} disabled={n.id === 'playoffs' && !playoffs}>
              <span>{n.label}</span>
              <b style={n.id === 'playoffs' && !finalsDone && playoffs ? { color: 'var(--red)' } : undefined}>›</b>
            </button>
          );
        })}
      </section>
      {finalsDone && end?.summary}
      {extra ?? (
        <section>
          <H3>Your leaders</H3>
          {leaders.map(([k, key]) => {
            const l = teamLeader(yourLines, key);
            return l ? (
              <div key={k} className="kv">
                <span>{k}</span>
                <b>
                  <PlayerName line={l}>
                    {lastName(l.span.playerName)} {f1(per(l, key))}
                  </PlayerName>
                </b>
              </div>
            ) : null;
          })}
        </section>
      )}
      <Actions links={{ ...(finalsDone && end ? { onMenu: end.onMenu, menuPhoneOnly: true } : { onMenu: onClose }), ...helpLinks(help) }}>
        {buttons}
        {finalsDone && (
          <Btn className="share-b" onClick={() => setSharing(true)}>
            Share your season
          </Btn>
        )}
        {finalsDone && end ? (
          <>
            {end.onNewDraft && (
              <Btn kind="line" onClick={end.onNewDraft}>
                New draft
              </Btn>
            )}
            <Btn kind="line" onClick={end.onMenu}>
              Main menu
            </Btn>
            <button type="button" className="lk-inline back-res" onClick={onClose}>
              ← Back to the results
            </button>
          </>
        ) : (
          <Btn kind="line" onClick={onClose}>
            Back to the results
          </Btn>
        )}
      </Actions>
    </>
  );

  // The season card to share (mockup `#share`): the record, the run, the five by points.
  const roster = you.roster
    .map((p) => yourLines.find((l) => l.span.id === p.id))
    .filter((l): l is SeasonPlayerLine => Boolean(l))
    .sort((a, b) => per(b, 'min') - per(a, 'min'));
  const yourAwards = (() => {
    const out: string[] = [];
    const mine = (l: SeasonPlayerLine | null | undefined) => (l && l.teamId === you.id ? lastName(l.span.playerName) : null);
    const mvp = mine(season.awards.mvp);
    if (mvp) out.push(`MVP ${mvp}`);
    const fmvp = mine(playoffs?.finalsMvp);
    if (fmvp) out.push(`Finals MVP ${fmvp}`);
    const dpoy = mine(season.awards.dpoy);
    if (dpoy) out.push(`DPOY ${dpoy}`);
    const sixth = mine(season.awards.sixthMan);
    if (sixth) out.push(`Sixth Man ${sixth}`);
    season.awards.allNba.forEach((five, i) => five.filter((l) => l.teamId === you.id).forEach((l) => out.push(`All-NBA ${ord(i + 1)} ${lastName(l.span.playerName)}`)));
    return out;
  })();
  // The draft's grade on the season poster (playtest 2026-10-22: "o ocenę draftu"; mockup MC5 B).
  const yv = views.get(you.id);
  const draftRows = yv ? ([['Talent', Math.round(talentOnDefenseScale(yv.talent))], ['Offense', yv.offense], ['Defense', yv.defense], ['Spacing', yv.spacing], ['Fit', yv.fit]] as const) : [];
  const draftProf = draftRows.map(([label, v]) => ({ label, value: Math.round(v) }));
  const poster: PosterData = {
    mode: 'All-Time season',
    date: new Date(),
    team: you.name,
    big: { over: mascot(you), value: `${record.wins}–${record.losses}`, under: `${ord(rank)} seed` },
    eb: you.name,
    head: verdict?.[0] ?? 'The regular season',
    line: verdict?.[1],
    five: [...roster.slice(0, 5)]
      .sort((a, b) => POS_ORDER.indexOf(a.span.primaryPosition.split('/')[0]) - POS_ORDER.indexOf(b.span.primaryPosition.split('/')[0]))
      .map((l) => ({ span: l.span, num: Math.round(per(l, 'pts') * 10) / 10 })),
    bench: roster.slice(5).map((l) => ({ span: l.span, num: Math.round(per(l, 'pts') * 10) / 10 })),
    unit: 'ppg',
    prof: draftProf,
    strip: [
      ['Playoffs', yourRuns.length ? `${poW}–${poL}` : '—'],
      ...(place ? [['Draft', `${ord(place)} of ${teams.length}`] as [string, string]] : []),
      ['Team rating', yv?.overall ?? '—'],
    ],
    foot: yourAwards.slice(0, 3).join(', ') || `${teams.length} teams, 82 games.`,
    champ: champ === you.id,
  };
  const overlay = (
    <>
      {card && <SeasonPlayerCard line={card} teams={teams} byId={byId} codes={codes} season={season} playoffs={finalsDone ? playoffs : null} onClose={() => setCard(null)} />}
      {peek && <SpanCard span={peek} onClose={() => setPeek(null)} />}
      {teamOpen && (
        <TeamWindow
          teamId={teamOpen}
          byId={byId}
          codes={codes}
          season={season}
          rounds={teamRounds}
          playoffs={chapter === 'calendar' ? null : finalsDone && playoffs ? playoffs.players : (playoffsSoFar?.players ?? null)}
          status={teamStatus(teamOpen)}
          you={you}
          views={views}
          onClose={() => setTeamOpen(null)}
        />
      )}
      {sharing && <ShareNight d={poster} fileName={`${you.name} season`} onClose={() => setSharing(false)} />}
    </>
  );

  if (chapter === 'calendar') {
    return (
      <PlayerCardContext.Provider value={setCard}>
<FaceContext.Provider value={openFace}>
<TeamContext.Provider value={openTeam}>
        <CalendarChapter
          teams={teams}
          codes={codes}
          season={season}
          you={you}
          byId={byId}
          spans={spans}
          cal={calendar}
          help={help}
          overlay={overlay}
          onEnd={() => {
            setChapter('season');
            setTab('overview');
          }}
          onClose={onClose}
          onPlayed={onPlayed}
        />
      </TeamContext.Provider>
</FaceContext.Provider>
</PlayerCardContext.Provider>
    );
  }

  if (chapter === 'playoffs' && playoffs) {
    return (
      <PlayerCardContext.Provider value={setCard}>
<FaceContext.Provider value={openFace}>
<TeamContext.Provider value={openTeam}>
        <PlayoffsChapter
          onPlayed={onPlayed}
          teams={teams}
          byId={byId}
          codes={codes}
          mark={mark}
          season={season}
          playoffs={playoffs}
          you={you}
          reveal={reveal}
          setReveal={setReveal}
          aside={aside}
          overlay={overlay}
          seedOf={seedOf}
          roster={roster}
          onClose={onClose}
          playInDone={calendar.playInDone}
          setPlayInDone={calendar.setPlayInDone}
        />
      </TeamContext.Provider>
</FaceContext.Provider>
</PlayerCardContext.Provider>
    );
  }

  const nextButtons = playoffs ? (
    <Btn onClick={startPlayoffs}>{playoffsLabel}</Btn>
  ) : null;
  let main: ReactNode;
  if (tab === 'overview') main = <Overview season={season} playoffs={playoffs} you={you} rank={rank} byId={byId} codes={codes} views={views} report={report} spans={spans} />;
  else if (tab === 'standings') main = <FullStandings season={season} byId={byId} youId={you.id} views={views} mark={mark} />;
  else if (tab === 'stats') main = <Stats key={playoffsSoFar ? 'so-far' : 'final'} teams={teams} season={season} playoffs={finalsDone ? playoffs : playoffsSoFar} youId={you.id} codes={codes} playoffsSoFar={playoffsSoFar !== null} />;
  else main = <Awards season={season} playoffs={finalsDone ? playoffs : null} byId={byId} youId={you.id} codes={codes} />;
  return (
    <PlayerCardContext.Provider value={setCard}>
<FaceContext.Provider value={openFace}>
<TeamContext.Provider value={openTeam}>
      <NightGame aside={aside(undefined, nextButtons)} overlay={overlay}>
        {main}
        {playoffs && (
          <Btn className="phone-only" onClick={startPlayoffs}>
            {playoffsLabel}
          </Btn>
        )}
      </NightGame>
    </TeamContext.Provider>
</FaceContext.Provider>
</PlayerCardContext.Provider>
  );
}

function Overview({
  season,
  playoffs,
  you,
  rank,
  byId,
  codes,
  views,
  report,
  spans,
}: {
  season: LiveSeasonResult;
  playoffs: LivePlayoffResult | null;
  you: Team;
  rank: number;
  byId: Map<string, Team>;
  codes: Map<string, string>;
  views: ReturnType<typeof engineTeamViews>;
  report: RosterInsight[];
  spans: Map<string, PlayerSpan>;
}) {
  const story = seasonStory(season, you.id, report);
  const record = season.standings[rank - 1];
  const eighth = season.standings[7];
  const ninth = season.standings[8];
  const games = Math.max(1, record.wins + record.losses);
  const name = mascot(you);
  const regulars = season.players.filter((l) => l.games >= AWARD_MIN_GAMES);
  const yours = season.players.filter((l) => l.teamId === you.id && l.games >= AWARD_MIN_GAMES / 2);
  const best = [...yours].sort((a, b) => gameScorePerGame(b) - gameScorePerGame(a))[0];
  const projected = views.get(you.id)?.expectedWins ?? record.wins;
  const vs = Math.round(record.wins - projected);
  const diff = (record.pointsFor - record.pointsAgainst) / games;
  const entrants = playoffs ? new Set(playoffs.rounds[0].flatMap((x) => [x.teamAId, x.teamBId])) : null;
  const made = entrants ? entrants.has(you.id) : rank <= 8;
  const top = season.standings[0];
  const gap = made ? record.wins - (ninth?.wins ?? 0) : (eighth?.wins ?? 0) - record.wins;
  const sentence = [
    rank === 1
      ? `The ${name} own the regular season.`
      : `The ${mascot(byId.get(top.teamId))} took the one seed at ${top.wins}–${top.losses}.`,
    rank <= 6 ? 'Straight into the playoffs.' : rank <= 10 ? `Into the play-in as the ${ord(rank)} seed${made ? ', and through it.' : ', and out there.'}` : gap > 0 ? `${plural(gap, 'game')} out of the play-in.` : 'Out on the tiebreak.',
    best && `${best.span.playerName} led the way with ${f1(per(best, 'pts'))} a night.`,
  ]
    .filter(Boolean)
    .join(' ');
  const firstRound = playoffs?.rounds[0].find((s) => s.teamAId === you.id || s.teamBId === you.id);
  const opp = firstRound ? (firstRound.teamAId === you.id ? firstRound.teamBId : firstRound.teamAId) : null;
  const oppRow = opp ? season.standings.find((r) => r.teamId === opp) : null;
  const boards: [string, (l: SeasonPlayerLine) => number][] = [
    ['Points', (l) => per(l, 'pts')],
    ['Rebounds', (l) => per(l, 'reb')],
    ['Assists', (l) => per(l, 'ast')],
    ['Steals', (l) => per(l, 'stl')],
    ['Blocks', (l) => per(l, 'blk')],
    ['Threes made', (l) => per(l, 'tpm')],
  ];
  return (
    <>
      <Prompt eb="Regular season · final" title={`${record.wins}–${record.losses}, ${ORD_WORDS[rank - 1] ?? ord(rank)}`}>
        {sentence}
        {story.length > 0 && ` ${story.join(' ')}`}
      </Prompt>
      <div className="split">
        <section>
          <H3 note="record, games behind">Standings</H3>
          <StandRows
            rows={season.standings}
            byId={byId}
            codes={codes}
            youId={you.id}
            tail={(r) => {
              const gb = (top.wins - r.wins + (r.losses - top.losses)) / 2;
              return (
                <span className="sx-mv" title="Games behind the leader">
                  {gb === 0 ? '–' : gb % 1 ? gb.toFixed(1) : gb}
                </span>
              );
            }}
          />
          <div className="cutnote">Top six straight in · seeds 7 to 10 play in</div>
        </section>
        <div className="stack">
          <section>
            <H3>League leaders</H3>
            {boards.map(([k, value]) => {
              const l = [...regulars].sort((a, b) => value(b) - value(a))[0];
              if (!l) return null;
              return (
                <div key={k} className={cx('sx-big', l.teamId === you.id && 'you')}>
                  <SeasonFace span={l.span} size="m" />
                  <div style={{ minWidth: 0 }}>
                    <small>{k}</small>
                    <span className="sx-w">
                      <PlayerName line={l}>
                        <SeasonName span={l.span} />
                      </PlayerName>
                      <LeagueMark name={byId.get(l.teamId)?.name ?? ''} code={codes.get(l.teamId) ?? ''} id={l.teamId} />
                    </span>
                  </div>
                  <span className="sx-v">{f1(value(l))}</span>
                </div>
              );
            })}
          </section>
          <SeasonExtras season={season} you={you} byId={byId} spans={spans} />
          <section>
            <H3 note="your season in three numbers">The {name}</H3>
            {best && (
              <div className="kv">
                <span>Best player</span>
                <b>
                  <PlayerName line={best}>
                    {lastName(best.span.playerName)} · {f1(per(best, 'pts'))} pts
                  </PlayerName>
                </b>
              </div>
            )}
            <div className="kv">
              <span>vs the draft grade</span>
              <b className={vs > 0 ? 'up' : vs < 0 ? 'dn' : undefined}>
                {vs === 0 ? `right on ${Math.round(projected)}` : `${vs > 0 ? '▲ ' : '▼ '}${plural(Math.abs(vs), 'win')} ${vs > 0 ? 'over' : 'under'} ${Math.round(projected)}`}
              </b>
            </div>
            <div className="kv">
              <span>Point differential</span>
              <b>{signed(diff)} a game</b>
            </div>
            {made && oppRow && opp && (
              <div className="kv">
                <span>First round</span>
                <b>
                  #{season.standings.findIndex((r) => r.teamId === opp) + 1} {mascot(byId.get(opp))} · {oppRow.wins}–{oppRow.losses}
                </b>
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function FullStandings({ season, byId, youId, views, mark }: { season: LiveSeasonResult; byId: Map<string, Team>; youId: string; views: ReturnType<typeof engineTeamViews>; mark: (id: string) => ReactNode }) {
  const open = useContext(TeamContext);
  return (
    <>
      <Prompt eb="Regular season · final" title="Standings">
        Top eight make the playoffs. Proj W is the wins the draft grade expected.
      </Prompt>
      <section>
        <table className="stand2 full">
          <thead>
            <tr>
              <th>#</th>
              <th />
              <th>Team</th>
              <th>W–L</th>
              <th>Pts</th>
              <th>Opp</th>
              <th>Diff</th>
              <th>Proj W</th>
              <th>vs proj</th>
            </tr>
          </thead>
          <tbody>
            {season.standings.map((r, i) => {
              const g = Math.max(1, r.wins + r.losses);
              const diff = (r.pointsFor - r.pointsAgainst) / g;
              const proj = views.get(r.teamId)?.expectedWins ?? r.wins;
              const vs = Math.round(r.wins - proj);
              return (
                <tr key={r.teamId} className={cx(r.teamId === youId && 'you', (i === 5 || i === 9) && 'cut', open && 'opens')} onClick={open ? () => open(r.teamId) : undefined}>
                  <td className="rk">{i + 1}</td>
                  <td className="tmc">{mark(r.teamId)}</td>
                  <td className="nm">{byId.get(r.teamId)?.name}</td>
                  <td>
                    {r.wins}–{r.losses}
                  </td>
                  <td>{f1(r.pointsFor / g)}</td>
                  <td>{f1(r.pointsAgainst / g)}</td>
                  <td>{signed(diff)}</td>
                  <td>{Math.round(proj)}</td>
                  <td>
                    <span className={cx('mv', vs > 0 ? 'up' : vs < 0 ? 'dn' : 'eq')}>{vs > 0 ? `▲ ${vs}` : vs < 0 ? `▼ ${-vs}` : '—'}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="cutnote">Top six straight in · seeds 7 to 10 play in</div>
      </section>
    </>
  );
}

type SortKey = 'g' | 'min' | 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'fga' | 'fg' | 'tpa' | 'tp' | 'fta' | 'ft' | 'tov' | 'pf' | 'dd' | 'td' | 'gs';
// `basic`: the columns the table opens with (the user: points, rebounds, assists, FG%, 3P%; then FGA); "More stats" adds the rest.
const COLUMNS: { key: SortKey; label: string; title?: string; basic?: true; value: (l: SeasonPlayerLine) => number; fmt: (l: SeasonPlayerLine) => string }[] = [
  { key: 'g', label: 'G', basic: true, value: (l) => l.games, fmt: (l) => String(l.games) },
  { key: 'min', label: 'MIN', basic: true, value: (l) => per(l, 'min'), fmt: (l) => f1(per(l, 'min')) },
  { key: 'pts', label: 'PTS', basic: true, value: (l) => per(l, 'pts'), fmt: (l) => f1(per(l, 'pts')) },
  { key: 'reb', label: 'REB', basic: true, value: (l) => per(l, 'reb'), fmt: (l) => f1(per(l, 'reb')) },
  { key: 'ast', label: 'AST', basic: true, value: (l) => per(l, 'ast'), fmt: (l) => f1(per(l, 'ast')) },
  { key: 'stl', label: 'STL', basic: true, value: (l) => per(l, 'stl'), fmt: (l) => f1(per(l, 'stl')) },
  { key: 'blk', label: 'BLK', basic: true, value: (l) => per(l, 'blk'), fmt: (l) => f1(per(l, 'blk')) },
  // 2026-10-14, the user: "brakuje mi możliwości sortowania przez FGA" — attempts per game beside each percentage.
  { key: 'fga', label: 'FGA', title: 'Field goal attempts per game', value: (l) => per(l, 'fga'), fmt: (l) => f1(per(l, 'fga')) },
  { key: 'fg', label: 'FG%', basic: true, value: (l) => pct(l.totals.fgm, l.totals.fga), fmt: (l) => f1(pct(l.totals.fgm, l.totals.fga)) },
  // 2026-10-15 (playtest: Gobert's 30.0 3P% read like a real number): the attempts beside the percentage.
  { key: 'tpa', label: '3PA', title: 'Three-point attempts per game', value: (l) => per(l, 'tpa'), fmt: (l) => f1(per(l, 'tpa')) },
  { key: 'tp', label: '3P%', basic: true, value: (l) => pct(l.totals.tpm, l.totals.tpa), fmt: (l) => pctOr(l.totals.tpm, l.totals.tpa) },
  { key: 'fta', label: 'FTA', title: 'Free throw attempts per game', value: (l) => per(l, 'fta'), fmt: (l) => f1(per(l, 'fta')) },
  { key: 'ft', label: 'FT%', value: (l) => pct(l.totals.ftm, l.totals.fta), fmt: (l) => pctOr(l.totals.ftm, l.totals.fta) },
  { key: 'tov', label: 'TOV', value: (l) => per(l, 'tov'), fmt: (l) => f1(per(l, 'tov')) },
  // 2026-10-14, the user: "pokaż faule w statystykach".
  { key: 'pf', label: 'PF', title: 'Personal fouls per game', value: (l) => per(l, 'pf'), fmt: (l) => f1(per(l, 'pf')) },
  { key: 'dd', label: 'DD', title: 'Double-doubles', value: (l) => l.doubleDoubles, fmt: (l) => String(l.doubleDoubles) },
  { key: 'td', label: 'TD', title: 'Triple-doubles', value: (l) => l.tripleDoubles, fmt: (l) => String(l.tripleDoubles) },
  { key: 'gs', label: 'GS', title: 'Game score: points, makes, rebounds, assists, steals and blocks against misses and turnovers, per game', value: gameScorePerGame, fmt: (l) => f1(gameScorePerGame(l)) },
];
const ROWS_SHOWN = 20;

/** The table of everyone's season (`.box.sbox`) with your team first in the team list. */
function Stats({ teams, season, playoffs, youId, codes, through, playoffsSoFar }: { teams: Team[]; season: LiveSeasonResult; playoffs: LivePlayoffResult | null; youId: string; codes: Map<string, string>; through?: { label: string; share: number }; playoffsSoFar?: boolean }) {
  const [view, setView] = useState<'leaders' | 'players'>('leaders');
  const [phase, setPhase] = useState<'season' | 'playoffs'>(playoffsSoFar ? 'playoffs' : 'season');
  const [teamId, setTeamId] = useState<string>('all');
  const [pos, setPos] = useState<'all' | 'G' | 'F' | 'C'>('all');
  const [minGames, setMinGames] = useState(0);
  const [sort, setSort] = useState<SortKey>('pts');
  const [showAll, setShowAll] = useState(false);
  const [moreStats, setMoreStats] = useState(false);
  const playoffPhase = phase === 'playoffs' && playoffs !== null;
  const pool = playoffPhase && playoffs ? playoffs.players : season.players;
  // Part of a season (the stats so far): the bars for a leader scale with the games played.
  const scale = playoffPhase ? (playoffsSoFar ? 0.03 : 0.1) : (through?.share ?? 1);
  const posOf = (l: SeasonPlayerLine) => (l.span.primaryPosition === 'PG' || l.span.primaryPosition === 'SG' ? 'G' : l.span.primaryPosition === 'C' ? 'C' : 'F');
  const col = COLUMNS.find((c) => c.key === sort) ?? COLUMNS[2];
  const rows = pool
    .filter((l) => (teamId === 'all' || l.teamId === teamId) && (pos === 'all' || posOf(l) === pos) && (playoffPhase || l.games >= minGames))
    .sort((a, b) => col.value(b) - col.value(a));
  const shown = showAll ? rows : rows.slice(0, ROWS_SHOWN);
  const columns = moreStats ? COLUMNS : COLUMNS.filter((c) => c.basic);
  // Leader boards: regulars only, and a percentage needs real volume behind it.
  const regulars = pool.filter((l) => l.games >= (playoffPhase ? (playoffsSoFar ? 1 : 4) : Math.max(1, Math.round(AWARD_MIN_GAMES * scale))));
  const ordered = [...teams].sort((a, b) => (a.id === youId ? -1 : b.id === youId ? 1 : a.name.localeCompare(b.name)));
  const boards: [string, SeasonPlayerLine[], (l: SeasonPlayerLine) => number, (x: number) => string, string?][] = [
    ['Points', regulars, (l) => per(l, 'pts'), f1],
    ['Rebounds', regulars, (l) => per(l, 'reb'), f1],
    ['Assists', regulars, (l) => per(l, 'ast'), f1],
    ['Steals', regulars, (l) => per(l, 'stl'), f1],
    ['Blocks', regulars, (l) => per(l, 'blk'), f1],
    ['Threes made', regulars, (l) => per(l, 'tpm'), f1],
    ['Field goal %', regulars.filter((l) => l.totals.fga >= 400 * scale), (l) => pct(l.totals.fgm, l.totals.fga), f1, `${Math.max(1, Math.round(400 * scale))} shots`],
    ['Three-point %', regulars.filter((l) => l.totals.tpa >= 150 * scale), (l) => pct(l.totals.tpm, l.totals.tpa), f1, `${Math.max(1, Math.round(150 * scale))} tries`],
    ['Double-doubles', regulars, (l) => l.doubleDoubles, (x) => String(x)],
  ];
  return (
    <>
      <Prompt eb={playoffPhase ? (playoffsSoFar ? 'Playoffs · so far' : 'Playoffs') : through ? `Regular season · through ${through.label}` : 'Regular season'} title={through ? 'The league so far' : 'Who ran the league'}>
        Per game, your players in your colour. Tap a player for his season card.
      </Prompt>
      <div className="ptabs" role="tablist">
        {(['leaders', 'players'] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} className={cx('pt', view === v && 'on')} onClick={() => setView(v)}>
            <b>{v === 'leaders' ? 'Leaders' : 'Players'}</b>
          </button>
        ))}
        <span className="pt-more">
          <span>Season</span>
          <NSelect label="Season or playoffs" value={phase} onChange={setPhase} options={[{ value: 'season', label: 'Regular' }, ...(playoffs ? [{ value: 'playoffs' as const, label: 'Playoffs' }] : [])]} />
          {view === 'players' && (
            <>
              <span>Team</span>
              <NSelect label="Team" value={teamId} onChange={setTeamId} options={[{ value: 'all', label: 'All' }, ...ordered.map((t) => ({ value: t.id, label: `${codes.get(t.id) ?? t.name}${t.id === youId ? ' (you)' : ''}` }))]} />
              <span>Pos</span>
              <NSelect label="Position" value={pos} onChange={setPos} options={[{ value: 'all', label: 'All' }, { value: 'G', label: 'G' }, { value: 'F', label: 'F' }, { value: 'C', label: 'C' }]} />
              {!playoffPhase && (
                <>
                  <span>Games</span>
                  <NSelect label="Minimum games" value={String(minGames) as '0' | '41' | '58'} onChange={(v) => setMinGames(Number(v))} options={[{ value: '0', label: 'Any' }, { value: '41', label: '41+' }, { value: '58', label: '58+' }]} />
                </>
              )}
            </>
          )}
        </span>
      </div>
      {pool.length === 0 ? (
        <p className="empty-note">No playoff games played yet. The numbers come in as the games are played.</p>
      ) : view === 'leaders' ? (
        <LeaderBoards
          you={teams.find((t) => t.id === youId)?.name ?? ''}
          boards={boards.map(([title, lines, value, fmt, note]) => ({
            title,
            note,
            rows: [...lines]
              .sort((a, b) => value(b) - value(a))
              .slice(0, 20)
              .map((l) => ({
                key: `${l.teamId}${l.span.id}`,
                span: l.span,
                value: value(l),
                text: fmt(value(l)),
                you: l.teamId === youId,
                name: (
                  <PlayerName line={l}>
                    <SeasonName span={l.span} />
                  </PlayerName>
                ),
                team: <LeagueMark name={teams.find((t) => t.id === l.teamId)?.name ?? ''} code={codes.get(l.teamId) ?? ''} id={l.teamId} />,
              })),
          }))}
        />
      ) : (
        <section>
          <div className="sbox-wrap">
            <table className="box sbox stats">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Team</th>
                  {columns.map((c) => (
                    <th key={c.key} title={c.title}>
                      <button type="button" className={cx('srt', c.key === sort && 'on')} onClick={() => setSort(c.key)}>
                        {c.label}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => (
                  <tr key={`${l.teamId}${l.span.id}`} className={l.teamId === youId ? 'you' : undefined}>
                    <td>
                      <span className="sb-f">
                        <NFace name={l.span.playerName} span={l.span} />
                      </span>
                      <PlayerName line={l}>
                        <span className="nm-l">{l.span.playerName}</span>
                        <span className="nm-s">{shortName(l.span.playerName)}</span>
                      </PlayerName>
                      <small>{l.span.primaryPosition}</small>
                    </td>
                    <td className="tc">{codes.get(l.teamId)}</td>
                    {columns.map((c) => (
                      <td key={c.key} className={c.key === sort ? 'hi' : undefined} title={c.key === 'tp' && l.totals.tpa < l.games ? `Only ${l.totals.tpa} threes all season` : undefined}>
                        {c.fmt(l)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="more">
            Showing {shown.length} of {rows.length} ·{' '}
            <button
              type="button"
              className="lk-inline"
              onClick={() => {
                if (moreStats && !COLUMNS.find((c) => c.key === sort)?.basic) setSort('pts');
                setMoreStats(!moreStats);
              }}
            >
              {moreStats ? 'fewer stats' : 'more stats'}
            </button>
            {rows.length > ROWS_SHOWN && (
              <>
                {' · '}
                <button type="button" className="lk-inline" onClick={() => setShowAll(!showAll)}>
                  {showAll ? 'fewer players' : `all ${rows.length} players`}
                </button>
              </>
            )}
            {' · '}tap a column to sort
          </div>
        </section>
      )}
    </>
  );
}

/** 2026-10-08, the user ("All stars kapitanowie"): the two best All-Stars captain a team each and
 * pick in turns, snake order (A, B, B, A, …), best available first. A captain and his first four
 * picks start; the next seven come off the bench. */
function allStarTeams(stars: SeasonPlayerLine[]): { captain: SeasonPlayerLine; picks: { line: SeasonPlayerLine; pick: number | null }[] }[] {
  if (stars.length < 2) return [];
  const sides: { line: SeasonPlayerLine; pick: number | null }[][] = [[{ line: stars[0], pick: null }], [{ line: stars[1], pick: null }]];
  stars.slice(2).forEach((l, i) => sides[[0, 1, 1, 0][i % 4]].push({ line: l, pick: i + 1 }));
  return sides.map((side) => ({ captain: side[0].line, picks: side }));
}

function Awards({ season, playoffs, byId, youId, codes }: { season: LiveSeasonResult; playoffs: LivePlayoffResult | null; byId: Map<string, Team>; youId: string; codes: Map<string, string> }) {
  const a = season.awards;
  const big = [
    a.mvp && { t: 'Most Valuable Player', l: a.mvp, line: `${f1(per(a.mvp, 'pts'))} pts · ${f1(per(a.mvp, 'reb'))} reb · ${f1(per(a.mvp, 'ast'))} ast` },
    playoffs?.finalsMvp && { t: 'Finals MVP', l: playoffs.finalsMvp, line: 'the best line on the champions in the Finals' },
    a.dpoy && { t: 'Defensive Player of the Year', l: a.dpoy, line: `${f1(per(a.dpoy, 'reb'))} reb · ${f1(per(a.dpoy, 'blk'))} blk · ${f1(per(a.dpoy, 'stl'))} stl` },
    a.sixthMan && { t: 'Sixth Man of the Year', l: a.sixthMan, line: `${f1(per(a.sixthMan, 'pts'))} pts off the bench` },
  ].filter(Boolean) as { t: string; l: SeasonPlayerLine; line: string }[];
  const yoursBig = big.filter((x) => x.l.teamId === youId).length;
  const yoursAll = [...a.allNba.flat(), ...a.allDefense.flat()].filter((l) => l.teamId === youId).length;
  const you = byId.get(youId);
  const five = (label: string, list: SeasonPlayerLine[], stat: (l: SeasonPlayerLine) => string) => (
    <div key={label} className="nba">
      <span className="an-l">{label}</span>
      {list.map((l) => (
        <div key={`${l.teamId}${l.span.id}`} className={cx('np', l.teamId === youId && 'you')}>
          <NFace name={l.span.playerName} span={l.span} />
          <div>
            <b>
              <PlayerName line={l}>
                <FitName forms={fitForms(l.span.playerName, (shown) => [shown, initialAndSurname(shown), surname(shown)])} />
              </PlayerName>
            </b>
            <small>
              {codes.get(l.teamId)}
              <span className="st"> · {stat(l)}</span>
            </small>
          </div>
        </div>
      ))}
    </div>
  );
  const ppg = (l: SeasonPlayerLine) => f1(per(l, 'pts'));
  const dstat = (l: SeasonPlayerLine) => (per(l, 'blk') > per(l, 'stl') ? `${f1(per(l, 'blk'))} blk` : `${f1(per(l, 'stl'))} stl`);
  const stars = allStarTeams(a.allStars);
  return (
    <>
      <Prompt eb="Season awards" title={yoursBig >= 2 ? `A ${mascot(you)} sweep` : yoursBig === 1 ? `One for the ${mascot(you)}` : 'The league’s best'} tone="gold">
        {yoursBig > 0
          ? `${plural(yoursBig, 'big award')}${yoursAll ? ` and ${plural(yoursAll, 'All-League spot')}` : ''} went to the ${mascot(you)}.`
          : yoursAll > 0
            ? `No big award for the ${mascot(you)}, but ${plural(yoursAll, 'All-League spot')}.`
            : `Nothing for the ${mascot(you)} this year.`}
      </Prompt>
      <section>
        {/* Finals MVP joins after the Finals; until then three awards, no empty fourth spot. */}
        <H3>{big.length === 4 ? 'The big four' : 'Season awards'}</H3>
        <div className="aw-grid" style={{ '--n': big.length } as CSSProperties}>
          {big.map((x) => (
            <div key={x.t} className="sx-hd two">
              <SeasonFace span={x.l.span} size="l" />
              <span style={{ minWidth: 0 }}>
                <span className="sx-k gold">{x.t}</span>
                <span className="sx-w">
                  <PlayerName line={x.l}>
                    <SeasonName span={x.l.span} />
                  </PlayerName>
                  <LeagueMark name={byId.get(x.l.teamId)?.name ?? ''} code={codes.get(x.l.teamId) ?? ''} id={x.l.teamId} />
                </span>
                <span className="sx-k">{x.line}</span>
              </span>
            </div>
          ))}
        </div>
      </section>
      <section>
        <H3 note="points per game">All-NBA</H3>
        {a.allNba.map((list, i) => five(['First team', 'Second team', 'Third team'][i], list, ppg))}
      </section>
      <section>
        <H3 note="steals or blocks per game">All-Defensive</H3>
        {a.allDefense.map((list, i) => five(['First team', 'Second team'][i], list, dstat))}
      </section>
      {season.allStarGame && you ? (
        <AllStarDraft season={season} you={you} codes={codes} title />
      ) : stars.length === 2 && (
        <section className="asg-sec">
          <H3 note={`${a.allStars.length} All-Stars · the two best captain a side and pick in turns`}>All-Star Game</H3>
          <div className={cx('asg', stars.some((side) => lastName(side.captain.span.playerName).length > 10) && 'long')}>
            {stars.map((side, k) => (
              <Fragment key={side.captain.span.id}>
              {k === 1 && <span className="asg-vs">vs</span>}
              <div>
                <div className="asg-cap">
                  <NFace name={side.captain.span.playerName} span={side.captain.span} />
                  <div>
                    <b>Team {lastName(side.captain.span.playerName)}</b>
                    <small>
                      Captain · {codes.get(side.captain.teamId)} · {ppg(side.captain)} ppg
                    </small>
                  </div>
                </div>
                <span className="asg-h">Starters</span>
                {side.picks.slice(0, 5).map(({ line, pick }) => (
                  <div key={line.span.id} className={cx('asg-r', line.teamId === youId && 'you')}>
                    <span className="pk">{pick === null ? 'C' : `#${pick}`}</span>
                    <span className="nm">
                      <span>
                        <PlayerName line={line}>
                          <SeasonName span={line.span} />
                        </PlayerName>
                      </span>
                      <small>{codes.get(line.teamId)}</small>
                    </span>
                    <span className="v">{ppg(line)}</span>
                  </div>
                ))}
                <span className="asg-h">Reserves</span>
                <div className="asg-res">
                  {side.picks.slice(5).map(({ line, pick }) => (
                    <div key={line.span.id} className={cx('asg-r res', line.teamId === youId && 'you')}>
                      <span className="pk">#{pick}</span>
                      <span className="nm">
                        <span>
                          <PlayerName line={line}>
                            <SeasonName span={line.span} />
                          </PlayerName>
                        </span>
                        <small>{codes.get(line.teamId)}</small>
                      </span>
                      <span className="v">{ppg(line)}</span>
                    </div>
                  ))}
                </div>
              </div>
              </Fragment>
            ))}
          </div>
          <p className="asg-note">
            C captain · #pick in the captains’ draft · season points per game. {plural(a.allStars.filter((l) => l.teamId === youId).length, mascot(you).replace(/s$/, ''))} made it.
          </p>
        </section>
      )}
    </>
  );
}

/* ── The playoffs chapter ─────────────────────────────────────────────────────────────────── */

function PlayoffsChapter({
  teams,
  byId,
  codes,
  mark,
  season,
  playoffs,
  you,
  reveal,
  setReveal,
  aside,
  overlay,
  seedOf,
  roster,
  onClose,
  playInDone,
  setPlayInDone,
  onPlayed,
}: {
  teams: Team[];
  byId: Map<string, Team>;
  codes: Map<string, string>;
  mark: (id: string) => ReactNode;
  season: LiveSeasonResult;
  playoffs: LivePlayoffResult;
  playInDone: boolean;
  setPlayInDone: (v: boolean) => void;
  onPlayed?: OnPlayed;
  you: Team;
  reveal: Reveal;
  setReveal: (r: Reveal) => void;
  aside: (extra?: ReactNode, buttons?: ReactNode) => ReactNode;
  overlay: ReactNode;
  seedOf: (id: string) => number;
  roster: SeasonPlayerLine[];
  onClose: () => void;
}) {
  const youId = you.id;
  const [watching, setWatching] = useState<Watching | null>(null);
  const watchKey = watching ? `${watching.round}-${watching.series}-${watching.game}` : '';
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [watchKey]);
  // "Sim the series" (2026-10-08, the user: no tension): the games land one after another, a
  // second apart, and a Game 7 gets a beat of its own before it's decided.
  const [simming, setSimming] = useState(false);
  const rounds = playoffs.rounds;
  const last = rounds.length - 1;
  const isYours = (s: LivePlayoffSeries) => s.teamAId === youId || s.teamBId === youId;
  const yourRuns = rounds.map((r, round) => ({ round, index: r.findIndex(isYours) })).filter((x) => x.index >= 0);
  const live = reveal.kind === 'live' && reveal.round <= last ? reveal : null;
  const all = reveal.kind === 'all' || (reveal.kind === 'live' && reveal.round > last);
  const shown = shownBy(reveal, last);
  const run = live ? yourRuns.find((r) => r.round === live.round) : undefined;
  const yourSeries = run ? rounds[run.round][run.index] : null;
  const seriesOver = yourSeries !== null && live !== null && live.game >= yourSeries.games.length;
  const simStep = simming && live && yourSeries && !seriesOver ? live.game : null;
  useEffect(() => {
    if (simStep === null || !live) {
      if (simming && (seriesOver || !live)) setSimming(false);
      return;
    }
    if (onPlayed) return void sim();
    const t = window.setTimeout(() => setReveal({ kind: 'live', round: live.round, game: simStep + 1 }), simStep === 6 ? 2200 : 1300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simStep, simming, seriesOver, live, setReveal]);
  // One of yours without you, on the same engine and with your plan (2026-12-28, the user: "każdy mecz bym dał Play albo SIM").
  const [busy, setBusy] = useState(''), next = live && yourSeries && !seriesOver ? yourSeries.games[live.game] : null;
  const sim = () => {
    if (!next || !live || !yourSeries || busy === next.seed) return;
    setBusy(next.seed);
    void simYours(fixtureOf(yourSeries, live.game, byId, codes, youId, homeIn(season, teams, youId)), seasonSeed(teams)).then((done) => (done ? onPlayed!() : setReveal({ kind: 'live', round: live.round, game: live.game + 1 })));
  };
  const going = !!next && busy === next.seed;
  // A game you played yourself is behind you as soon as the bracket has it, whatever is on the screen (or was, when you left).
  const played = live !== null && yourSeries?.games[live.game]?.yours === true;
  useEffect(() => {
    if (played && live) setReveal({ kind: 'live', round: live.round, game: live.game + 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [played, live?.round, live?.game]);
  const oppOf = (s: LivePlayoffSeries) => (s.teamAId === youId ? s.teamBId : s.teamAId);
  const wl = (s: LivePlayoffSeries, upto: number) => {
    const g = s.games.slice(0, upto);
    const a = g.filter((x) => x.final[0] > x.final[1]).length;
    const b = g.length - a;
    return s.teamAId === youId ? [a, b] : [b, a];
  };

  if (!playInDone && playoffs.playIn?.length && !all) {
    return <PlayInScreen playIn={playoffs.playIn} teams={teams} byId={byId} codes={codes} mark={mark} you={you} seedOf={seedOf} aside={aside} overlay={overlay} season={season} onPlayed={onPlayed} onDone={() => setPlayInDone(true)} onClose={onClose} />;
  }

  if (watching) {
    const s = rounds[watching.round][watching.series];
    const isNextUnplayed = live !== null && watching.round === live.round && watching.game === live.game;
    const watch = (
      <Watch
        key={watchKey}
        season={season}
        teams={teams}
        codes={codes}
        series={s}
        gameIndex={watching.game}
        youId={youId}
        byId={byId}
        overlay={overlay}
        onFinish={() => {
          if (isNextUnplayed) setReveal({ kind: 'live', round: watching.round, game: watching.game + 1 });
        }}
        onNext={watching.game + 1 < s.games.length ? () => setWatching({ ...watching, game: watching.game + 1 }) : null}
        onBack={() => setWatching(null)}
        onClose={onClose}
      />
    );
    if (!watching.mine || !onPlayed) return watch;
    const [w, l] = wl(s, watching.game);
    return (
      <SeasonMatch
        key={watchKey}
        teams={teams}
        season={season}
        fixture={fixtureOf(s, watching.game, byId, codes, youId, homeIn(season, teams, youId))}
        title={`${s.roundLabel}, game ${watching.game + 1}`}
        status={!(w + l) ? 'Best of seven' : w === l ? `Tied ${w}–${l}` : `You ${w > l ? 'lead' : 'trail'} ${w}–${l}`}
        after={(won) => {
          const [x, y] = won ? [w + 1, l] : [w, l + 1];
          return x === 4 ? `You win the series 4–${y}` : y === 4 ? `You lose the series 4–${x}` : x === y ? `The series is tied ${x}–${y}` : `You ${x > y ? 'lead' : 'trail'} the series ${x}–${y}`;
        }}
        back="Back to the series"
        counted={s.games[watching.game]?.yours === true}
        onPlayed={onPlayed}
        onBack={() => setWatching(null)}
        fallback={watch}
      />
    );
  }

  // The bracket as this moment shows it: between rounds, the next round's matchups are already set.
  let bracketShown: (round: number, s: LivePlayoffSeries) => number = shown;
  const path = (
    <section>
      <H3>Your path</H3>
      {yourRuns.length === 0 ? (
        <div className="kv">
          <span>Seed</span>
          <b>{ord(seedOf(youId))}, out of the top eight</b>
        </div>
      ) : (
        yourRuns.map((r) => {
          const s = rounds[r.round][r.index];
          const n = shown(r.round, s);
          if (!all && live && r.round > live.round) return null;
          const [w, l] = wl(s, n);
          return (
            <div key={r.round} className="kv">
              <span>{s.roundLabel.replace(/s$/, '')}</span>
              <b>
                {w}–{l} {mascot(byId.get(oppOf(s)))}
              </b>
            </div>
          );
        })
      )}
    </section>
  );

  // The series hub (mockup `#series`): your series, game by game, and the matchup.
  if (live && yourSeries && !seriesOver && run) {
    const [yw, ow] = wl(yourSeries, live.game);
    const opp = oppOf(yourSeries);
    const side = yourSeries.teamAId === youId ? 0 : 1;
    const p = seriesWinProbability(gameWinProbability(side === 0 ? yourSeries.margin : -yourSeries.margin));
    const side0 = (id: string): SeriesSide => {
      const team = byId.get(id)!;
      return { name: theTeam(team.name), five: primaryStarters(team).map((x) => x.player), men: team.roster, usual: Object.fromEntries(season.players.filter((l) => l.teamId === id && l.games).map((l) => [l.span.id, l.totals.pts / l.games])) };
    };
    const met = season.games.flatMap((g) => (g.aId === youId && g.bId === opp ? [g.final[0] - g.final[1]] : g.aId === opp && g.bId === youId ? [g.final[1] - g.final[0]] : [])), named = (id: string) => theTeam(byId.get(id)!.name);
    const voices = seriesDesk({ round: live.round, facts: [teamFacts(season, youId, named), teamFacts(season, opp, named)], met, seed: yourSeries.games[0].seed, chance: p, teams: [side0(youId), side0(opp)], games: yourSeries.games.slice(0, live.game).map((g) => (side ? { final: [g.final[1], g.final[0]], lines: [g.lines[1], g.lines[0]] } : { final: g.final, lines: g.lines })) });
    const row = (id: string) => season.standings.find((r) => r.teamId === id)!;
    const status = simming && live.game === 6 ? 'Game 7, winner takes it' : yw === ow ? (live.game === 0 ? 'Best of seven' : `Series tied, game ${live.game + 1} next`) : yw > ow ? 'You lead the series' : 'You trail the series';
    const play = () => setWatching({ round: live.round, series: run.index, game: live.game, mine: true });
    // one you left in the middle has to be finished
    const open = Boolean(onPlayed) && yourGames(seasonSeed(teams)).now?.game === yourSeries.games[live.game].seed, playWord = `▶ ${open ? 'Finish' : 'Play'} game ${live.game + 1}`, simWord = simming ? 'Stop after this one' : live.game === 0 ? 'Sim the series' : 'Sim the rest';
    const buttons = (
      <>
        <Btn onClick={play} disabled={simming || going}>
          {playWord}
        </Btn>
        {onPlayed && (
          <Btn kind="line" onClick={sim} disabled={simming || going || open}>
            Sim game {live.game + 1}
          </Btn>
        )}
        <Btn kind="line" onClick={() => setSimming(!simming)} disabled={open}>
          {simWord}
        </Btn>
        <Btn kind="line" onClick={() => setReveal({ kind: 'all' })} disabled={open}>
          Sim to the end
        </Btn>
      </>
    );
    const sideT = (id: string, right: boolean) => (
      <div className={cx('sh-t', right && 'r')}>
        {mark(id)}
        <div>
          <b>{byId.get(id)?.name}</b>
          <small>
            #{seedOf(id)} · {row(id).wins}–{row(id).losses}
          </small>
        </div>
      </div>
    );
    return (
      <NightGame aside={aside(path, buttons)} overlay={overlay}>
        <div className="steps">
          {rounds.map((r, i) => {
            const yours = r.find(isYours);
            if (i < live.round && yours) {
              const [w, l] = wl(yours, yours.games.length);
              return (
                <span key={i} className="ok">
                  <i>✓</i>
                  {r[0].roundLabel.replace(/s$/, '')} · beat {codes.get(oppOf(yours))} {w}–{l}
                </span>
              );
            }
            return (
              <span key={i} className={i === live.round ? 'now' : undefined}>
                {i === live.round ? `● ${r[0].roundLabel} · now` : r[0].roundLabel}
              </span>
            );
          })}
        </div>
        <div className="sh-score">
          {sideT(youId, false)}
          <div className="sh-big">
            <b>
              {yw}–{ow}
            </b>
            <span>{status}</span>
          </div>
          {sideT(opp, true)}
        </div>
        <div className="sh-games">
          {Array.from({ length: 7 }, (_, i) => {
            if (i < live.game) {
              const g = yourSeries.games[i];
              const [us, them] = side === 0 ? g.final : [g.final[1], g.final[0]];
              const w = us > them;
              return (
                <button key={i} type="button" className="sh-g" onClick={() => setWatching({ round: live.round, series: run.index, game: i })} title={`Watch game ${i + 1} again`}>
                  <span>G{i + 1} ▶</span>
                  <b className={w ? 'w' : 'l'}>
                    {w ? 'W' : 'L'}{' '}
                    <small>
                      {us}–{them}
                    </small>
                  </b>
                </button>
              );
            }
            if (i === live.game)
              return (
                <div key={i} className="sh-g next">
                  <span>G{i + 1}</span>
                  <b>{simming || going ? 'Now' : 'Next'}</b>
                </div>
              );
            return (
              <div key={i} className="sh-g later">
                <span>G{i + 1}</span>
                <b>{i >= 4 ? 'If needed' : '—'}</b>
              </div>
            );
          })}
        </div>
        <div className={cx('btn2 phone-only', onPlayed && !simming && 'playsim')}>
          <Btn onClick={play} disabled={simming || going}>
            {playWord}
          </Btn>
          {onPlayed && !simming && (
            <Btn kind="line" onClick={sim} disabled={going || open}>
              Sim game {live.game + 1}
            </Btn>
          )}
          <Btn kind="line" onClick={() => setSimming(!simming)} disabled={open}>
            {simWord}
          </Btn>
        </div>
        <div className="split">
          <section>
            <H3 note={`series odds ${Math.round(p * 100)}%`}>The desk</H3>
            <SeriesDesk voices={voices} team={mascot(byId.get(opp))} />
          </section>
          <section>
            <H3 note="points a night, this season">Starting fives</H3>
            <FiveVs season={season} youId={youId} oppId={opp} byId={byId} mark={mark} />
          </section>
        </div>
        <section>
          <H3>Bracket</H3>
          <Bracket rounds={rounds} shown={bracketShown} youId={youId} byId={byId} mark={mark} />
        </section>
      </NightGame>
    );
  }

  // The end of your series, the rounds you watch from outside, or the whole thing.
  let eb = 'Playoffs';
  let title = 'The bracket is set';
  let line: ReactNode = 'Eight teams, best of seven. Your games are yours to play; the rest of the bracket plays alongside.';
  let buttons: ReactNode = null;
  let now = false;
  if (all) {
    return (
      <NightGame aside={aside(path)} overlay={overlay}>
        <Finale season={season} playoffs={playoffs} you={you} byId={byId} mark={mark} yourRuns={yourRuns.map((r) => rounds[r.round][r.index])} seedOf={seedOf} roster={roster} />
        <section>
          <H3>Bracket</H3>
          <Bracket rounds={rounds} shown={shown} youId={youId} byId={byId} mark={mark} />
        </section>
      </NightGame>
    );
  } else if (live && yourSeries && seriesOver) {
    const won = yourSeries.winnerId === youId;
    const opp = oppOf(yourSeries);
    const [w, l] = wl(yourSeries, yourSeries.games.length);
    bracketShown = (round, s) => (round <= live.round ? s.games.length : 0);
    const verdict = seriesVerdict(
      yourSeries.games.map((g) => (yourSeries.teamAId === youId ? g.final : ([g.final[1], g.final[0]] as [number, number]))),
      won,
    );
    line = (
      <>
        The {byId.get(youId)?.name} {won ? 'beat' : 'lose to'} the {byId.get(opp)?.name} <b className="w">{won ? `${w}–${l}` : `${l}–${w}`}</b>, {verdict}
      </>
    );
    if (won && live.round < last) {
      const next = rounds[live.round + 1].find(isYours)!;
      const upset = seedOf(youId) - seedOf(opp) >= 3;
      eb = upset ? 'Upset' : yourSeries.roundLabel;
      title = upset ? `#${seedOf(youId)} knocks out #${seedOf(opp)}` : `Into the ${next.roundLabel.toLowerCase()}`;
      buttons = <Btn onClick={() => setReveal({ kind: 'live', round: live.round + 1, game: 0 })}>On to the {next.roundLabel.toLowerCase()} →</Btn>;
    } else if (won) {
      eb = 'The Finals';
      title = 'Champions';
      buttons = <Btn onClick={() => setReveal({ kind: 'all' })}>Lift the trophy →</Btn>;
    } else {
      eb = yourSeries.roundLabel;
      title = 'Your run ends here';
      buttons = <Btn onClick={() => setReveal({ kind: 'all' })}>Watch the rest of the playoffs →</Btn>;
    }
  } else if (live) {
    // Not (or no longer) in it: the bracket plays round by round.
    const round = rounds[live.round];
    now = true;
    eb = yourRuns.length === 0 ? 'You missed the playoffs' : 'The rest of the bracket';
    title = live.round === 0 ? 'The bracket is set' : round[0].roundLabel;
    line = 'The top eight play on. Sim the bracket a round at a time.';
    buttons = (
      <>
        <Btn onClick={() => setReveal(live.round >= last ? { kind: 'all' } : { kind: 'live', round: live.round + 1, game: 0 })}>Sim the {round[0].roundLabel.toLowerCase()} →</Btn>
        <Btn kind="line" onClick={() => setReveal({ kind: 'all' })}>
          Sim to the end
        </Btn>
      </>
    );
  }
  return (
    <NightGame aside={aside(path, buttons)} overlay={overlay}>
      <Prompt eb={eb} title={title} now={now}>
        {line}
      </Prompt>
      {buttons && <div className="btn2 phone-only">{buttons}</div>}
      <Bracket rounds={rounds} shown={bracketShown} youId={youId} byId={byId} mark={mark} />
    </NightGame>
  );
}

/** The two starting fives face to face (playtest 2026-10-23; the cards 2026-12-23, mock-up
 * docs/mockups/season-2026-12-23): the rival's five on top, yours below, point guard to center. */
function FiveVs({ season, youId, oppId, byId, mark }: { season: LiveSeasonResult; youId: string; oppId: string; byId: Map<string, Team>; mark: (id: string) => ReactNode }) {
  const fiveOf = (id: string) => {
    const team = byId.get(id);
    const starters = team ? primaryStarters(team) : [];
    return starters.map((x) => ({ slot: x.slot as string, span: x.player, line: season.players.find((l) => l.teamId === id && l.span.id === x.player.id) ?? null }));
  };
  const theirs = fiveOf(oppId);
  const mine = fiveOf(youId);
  const side = (id: string, five: ReturnType<typeof fiveOf>) => (
    <>
      <div className="sx-tn">
        {mark(id)}
        {mascot(byId.get(id))}
      </div>
      <div className="sx-fv">
        {five.map((x) => {
          const name = <FitName forms={fitForms(x.span.playerName, (shown) => [surname(shown)])} />;
          return (
            <FiveCard
              key={x.span.id}
              span={x.span}
              name={x.line ? <PlayerName line={x.line}>{name}</PlayerName> : name}
              pts={x.line ? f1(per(x.line, 'pts')) : '–'}
              lines={x.line ? [`${f1(per(x.line, 'reb'))} reb`, `${f1(per(x.line, 'ast'))} ast`] : []}
            />
          );
        })}
      </div>
    </>
  );
  return (
    <>
      {side(oppId, theirs)}
      {side(youId, mine)}
    </>
  );
}

/** The bracket (mockup `#playoffs`): a column a round, your series marked, the live one in red. */
function Bracket({
  rounds,
  shown,
  youId,
  byId,
  mark,
}: {
  rounds: LivePlayoffSeries[][];
  shown: (round: number, s: LivePlayoffSeries) => number;
  youId: string;
  byId: Map<string, Team>;
  mark: (id: string) => ReactNode;
}) {
  // A round shows its matchups once the round before it is complete on the page.
  const known = (round: number) => round === 0 || rounds[round - 1].every((s) => shown(round - 1, s) >= s.games.length);
  // The tree (playtest 2026-10-23, "jak irl NBA"): one column a round, a card a series, lines joining each pair
  // to the series it feeds; the final under a cup.
  const R = rounds.length;
  return (
    <div className="bk" style={{ '--r': R } as CSSProperties}>
      {rounds.map((round, r) => {
        return (
          <div key={r} className={cx('bk-col', r === R - 1 && 'final')}>
            <h4>{round[0].roundLabel}</h4>
            <div className="bk-body">
              {r === R - 1 && (
                <svg className="bk-cup" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden>
                  <path d="M7 4h10v5a5 5 0 0 1-10 0V4z" />
                  <path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8" />
                </svg>
              )}
              {round.map((s, i) => {
                const lines = (
                  <>
                    {r > 0 && <i className="bk-in" />}
                    {r < R - 1 && <i className="bk-out" />}
                    {r < R - 1 && <i className={cx('bk-v', i % 2 === 0 ? 'dn' : 'up')} style={{ height: `calc(var(--h) / ${2 * round.length})` }} />}
                  </>
                );
                if (!known(r))
                  return (
                    <div key={i} className="bk-s tbd">
                      <span>To be decided</span>
                      {lines}
                    </div>
                  );
                const n = Math.min(s.games.length, shown(r, s));
                const games = s.games.slice(0, n);
                const wa = games.filter((g) => g.final[0] > g.final[1]).length;
                const wb = games.length - wa;
                const done = n >= s.games.length;
                const yours = s.teamAId === youId || s.teamBId === youId;
                const liveNow = !done && n > 0;
                const tr = (id: string, seed: number, w: number) => (
                  <div className={cx('tr', done && s.winnerId === id && 'win', id === youId && 'you')}>
                    <span className="sd">{seed}</span>
                    {mark(id)}
                    <span className="w">{w}</span>
                  </div>
                );
                const note = done ? (Math.min(s.gamesWonA, s.gamesWonB) === 0 ? 'Sweep' : s.games.length === 7 ? 'Game 7' : '') : liveNow ? `Game ${n + 1} next` : '';
                return (
                  <div key={i} className={cx('bk-s', yours && 'you-path', liveNow && 'live')} title={`${mascot(byId.get(s.teamAId))} vs ${mascot(byId.get(s.teamBId))}${note ? ` · ${note}` : ''}`}>
                    {tr(s.teamAId, s.teamASeed, wa)}
                    {tr(s.teamBId, s.teamBSeed, wb)}
                    {lines}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** After the playoffs (mockups `#finale`, `#finaleOut`): the title or the end of your run, your
 * path, the awards your team won and your team's numbers. */
function Finale({
  season,
  playoffs,
  you,
  byId,
  mark,
  yourRuns,
  seedOf,
  roster,
}: {
  season: LiveSeasonResult;
  playoffs: LivePlayoffResult;
  you: Team;
  byId: Map<string, Team>;
  mark: (id: string) => ReactNode;
  yourRuns: LivePlayoffSeries[];
  seedOf: (id: string) => number;
  roster: SeasonPlayerLine[];
}) {
  const youId = you.id;
  const [phase, setPhase] = useState<'season' | 'playoffs'>(yourRuns.length ? 'playoffs' : 'season');
  const champ = playoffs.championId;
  const fmvp = playoffs.finalsMvp;
  const finals = playoffs.rounds[playoffs.rounds.length - 1][0];
  const loser = finals.winnerId === finals.teamAId ? finals.teamBId : finals.teamAId;
  const fscore = `${Math.max(finals.gamesWonA, finals.gamesWonB)}–${Math.min(finals.gamesWonA, finals.gamesWonB)}`;
  const lastRun = yourRuns[yourRuns.length - 1];
  const won = champ === youId;
  const champRecord = playoffs.rounds
    .flat()
    .filter((x) => x.teamAId === champ || x.teamBId === champ)
    .reduce(([w, l], x) => (x.teamAId === champ ? [w + x.gamesWonA, l + x.gamesWonB] : [w + x.gamesWonB, l + x.gamesWonA]), [0, 0]);
  const wlOf = (s: LivePlayoffSeries) => (s.teamAId === youId ? [s.gamesWonA, s.gamesWonB] : [s.gamesWonB, s.gamesWonA]);
  const lastGame = lastRun?.games[lastRun.games.length - 1];
  const lastScore = lastGame && lastRun ? (lastRun.teamAId === youId ? lastGame.final : [lastGame.final[1], lastGame.final[0]]) : null;
  const a = season.awards;
  const awards: { t: string; l: SeasonPlayerLine; line: string }[] = [];
  if (fmvp && fmvp.teamId === youId) awards.push({ t: 'Finals MVP', l: fmvp, line: 'best line in the Finals' });
  if (a.mvp && a.mvp.teamId === youId) awards.push({ t: 'MVP', l: a.mvp, line: `${f1(per(a.mvp, 'pts'))} pts · ${f1(per(a.mvp, 'reb'))} reb` });
  if (a.dpoy && a.dpoy.teamId === youId) awards.push({ t: 'DPOY', l: a.dpoy, line: `${f1(per(a.dpoy, 'reb'))} reb · ${f1(per(a.dpoy, 'blk'))} blk` });
  if (a.sixthMan && a.sixthMan.teamId === youId) awards.push({ t: 'Sixth Man', l: a.sixthMan, line: `${f1(per(a.sixthMan, 'pts'))} pts` });
  a.allNba.forEach((five, i) => five.filter((l) => l.teamId === youId).forEach((l) => awards.push({ t: `All-NBA ${ord(i + 1)}`, l, line: `${f1(per(l, 'pts'))} · ${f1(per(l, 'reb'))} · ${f1(per(l, 'ast'))}` })));
  a.allDefense.forEach((five, i) => five.filter((l) => l.teamId === youId).forEach((l) => awards.push({ t: `All-Defensive ${ord(i + 1)}`, l, line: `${f1(per(l, 'stl'))} stl · ${f1(per(l, 'blk'))} blk` })));
  const lines = phase === 'playoffs' ? roster.map((l) => playoffs.players.find((x) => x.teamId === youId && x.span.id === l.span.id)).filter((l): l is SeasonPlayerLine => Boolean(l && l.games > 0)) : roster;
  return (
    <>
      <div className={cx('champ', !won && 'out')}>
        <span className="eb">
          {lastRun ? `${lastRun.roundLabel} · Game ${lastRun.games.length}${lastScore ? ` · ${mascot(you)} ${lastScore[0]}, ${mascot(byId.get(lastRun.teamAId === youId ? lastRun.teamBId : lastRun.teamAId))} ${lastScore[1]}` : ''}` : `${ord(seedOf(youId))} in the regular season`}
        </span>
        <h2>{won ? 'Champions' : lastRun ? 'Your run ends here' : 'No playoffs this year'}</h2>
        <p>
          {won ? (
            <>
              The <b>{you.name}</b> win the title from the {ord(seedOf(youId))} seed.{fmvp && ` ${fmvp.span.playerName}, Finals MVP.`}
            </>
          ) : lastRun ? (
            <>
              The {byId.get(lastRun.winnerId)?.name} take the series <b className="w">{wlOf(lastRun)[1]}–{wlOf(lastRun)[0]}</b>.
            </>
          ) : (
            <>The top eight played on without the {mascot(you)}.</>
          )}
        </p>
      </div>
      {!won && (
        // 2026-10-22, playtest ("brakuje informacji kto wygrał mistrzostwo"; mockup #champions).
        <div className="champ2">
          <span className="trophy" aria-hidden>
            🏆
          </span>
          <div>
            <span className="eb">
              The Finals · {mascot(byId.get(champ))} {fscore.split('–')[0]}, {mascot(byId.get(loser))} {fscore.split('–')[1]}
            </span>
            <h2>
              {mark(champ)} {byId.get(champ)?.name}
            </h2>
            <p>
              Champions from the {ord(seedOf(champ))} seed, {champRecord[0]}–{champRecord[1]} in the playoffs.
              {lastRun ? ` Your run ended in the ${lastRun.roundLabel.toLowerCase()}.` : ''}
            </p>
          </div>
          {fmvp && (
            <div className="fmvp">
              <NFace name={fmvp.span.playerName} span={fmvp.span} />
              <div>
                <span>Finals MVP</span>
                <b>{fmvp.span.playerName}</b>
                <small>
                  {f1(per(fmvp, 'pts'))} pts · {f1(per(fmvp, 'reb'))} reb · {f1(per(fmvp, 'ast'))} ast
                </small>
              </div>
            </div>
          )}
        </div>
      )}
      {yourRuns.length > 0 && (
        <section>
          <H3 note="best of seven">Your path</H3>
          {yourRuns.map((s) => {
            const opp = s.teamAId === youId ? s.teamBId : s.teamAId;
            const [w, l] = wlOf(s);
            const ok = s.winnerId === youId;
            return (
              <div key={s.round} className={cx('path-r', ok ? 'won' : 'lost')}>
                <span className="pr-round">{s.roundLabel.replace(/s$/, '')}</span>
                {mark(opp)}
                <span className="pr-opp">{byId.get(opp)?.name}</span>
                <b className="pr-score">
                  {ok ? '▲' : '▼'} {w}–{l}
                </b>
                <span className="pr-note">{ok ? (seedOf(opp) < seedOf(youId) ? `upset of the ${ord(seedOf(opp))} seed` : 'through') : 'out'}</span>
              </div>
            );
          })}
        </section>
      )}
      {awards.length > 0 && (
        <section>
          <H3 note={String(awards.length)}>Awards for the {mascot(you)}</H3>
          <div className="aw-row">
            {awards.map((x, i) => (
              <div key={i} className="aw">
                <span className="aw-f">
                  <NFace name={x.l.span.playerName} span={x.l.span} />
                </span>
                <div>
                  <span className="aw-t">{x.t}</span>
                  <b>
                    <PlayerName line={x.l} />
                  </b>
                  <small>{x.line}</small>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      <section>
        <h3>
          Your team
          {yourRuns.length > 0 && (
            <span className="sw">
              <button type="button" className={phase === 'season' ? 'on' : undefined} onClick={() => setPhase('season')}>
                Season
              </button>
              <button type="button" className={phase === 'playoffs' ? 'on' : undefined} onClick={() => setPhase('playoffs')}>
                Playoffs
              </button>
            </span>
          )}
        </h3>
        <SeasonTable lines={lines} />
      </section>
    </>
  );
}

/** A team's season table; `groups` splits it under labelled rows (the team window: starting five, bench). */
function SeasonTable({ lines, groups }: { lines?: SeasonPlayerLine[]; groups?: [string, SeasonPlayerLine[]][] }) {
  const parts: [string | null, SeasonPlayerLine[]][] = groups ?? [[null, lines ?? []]];
  const topPts = Math.max(0, ...parts.flatMap(([, ls]) => ls.map((l) => per(l, 'pts'))));
  // 2026-10-29 (playtest 11): a G column of 82s says nothing and costs a phone its names, so it
  // shows only while the players' games differ.
  const games = new Set(parts.flatMap(([, ls]) => ls.map((l) => l.games)));
  const showG = games.size > 1;
  return (
    <div className="sbox-wrap">
      <table className="box sbox">
        <thead>
          <tr>
            <th>Player</th>
            {showG && <th>G</th>}
            <th>MIN</th>
            <th>PTS</th>
            <th>REB</th>
            <th>AST</th>
            <th>STL</th>
            <th>BLK</th>
            <th>FG%</th>
            <th>3P%</th>
          </tr>
        </thead>
        <tbody>
          {parts.map(([label, ls]) => (
            <Fragment key={label ?? 'all'}>
              {label && ls.length > 0 && (
                <tr className="grp">
                  <td colSpan={showG ? 10 : 9}>{label}</td>
                </tr>
              )}
              {ls.map((l) => (
            <tr key={l.span.id}>
              <td>
                <span className="sb-f">
                  <NFace name={l.span.playerName} span={l.span} />
                </span>
                <PlayerName line={l}>
                  {/* A phone shows "T. Porter" (playtest 2026-10-22: the numbers ran into each other). */}
                  <span className="nm-l">{l.span.playerName}</span>
                  <span className="nm-s">{shortName(l.span.playerName)}</span>
                </PlayerName>
                <small>{l.span.primaryPosition}</small>
              </td>
              {showG && <td>{l.games}</td>}
              <td>{f1(per(l, 'min'))}</td>
              <td className={per(l, 'pts') === topPts ? 'hi' : undefined}>{f1(per(l, 'pts'))}</td>
              <td>{f1(per(l, 'reb'))}</td>
              <td>{f1(per(l, 'ast'))}</td>
              <td>{f1(per(l, 'stl'))}</td>
              <td>{f1(per(l, 'blk'))}</td>
              <td>{f1(pct(l.totals.fgm, l.totals.fga))}</td>
              <td>{pctOr(l.totals.tpm, l.totals.tpa)}</td>
            </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One playoff game, live (mockup `#liveGame`), on the night live game. */
function Watch({
  season,
  teams,
  codes,
  series,
  gameIndex,
  youId,
  byId,
  overlay,
  onFinish,
  onNext,
  onBack,
  onClose,
}: {
  season: LiveSeasonResult;
  teams: Team[];
  codes: Map<string, string>;
  series: LivePlayoffSeries;
  gameIndex: number;
  youId: string;
  byId: Map<string, Team>;
  overlay: ReactNode;
  onFinish: () => void;
  onNext: (() => void) | null;
  onBack: () => void;
  onClose: () => void;
}) {
  // one you played comes from your moves
  const shown = (i: number) => (series.games[i]?.yours ? replayOf(fixtureOf(series, i, byId, codes, youId, homeIn(season, teams, youId)), seasonSeed(teams)) : playLivePlayoffGame(teams, series, i));
  const game = useMemo(() => shown(gameIndex), [teams, series, gameIndex]); // eslint-disable-line react-hooks/exhaustive-deps
  const previous = useMemo(() => (gameIndex > 0 ? shown(gameIndex - 1) : null), [teams, series, gameIndex]); // eslint-disable-line react-hooks/exhaustive-deps
  useBack(onBack);
  const openCard = useContext(PlayerCardContext);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);
  if (!game) return null;
  // yours has you first, whichever side of the bracket you are on
  const turned = series.games[gameIndex].yours === true && series.teamBId === youId;
  const [idA, idB] = turned ? [series.teamBId, series.teamAId] : [series.teamAId, series.teamBId];
  const before = series.games.slice(0, gameIndex);
  const wa = before.filter((g) => g.final[0] > g.final[1] !== turned).length;
  const wb = before.length - wa;
  const a = byId.get(idA);
  const b = byId.get(idB);
  const seriesLine = (x: number, y: number) => (x === y ? `Series tied ${x}–${y}` : `${mascot(x > y ? a : b)} lead ${Math.max(x, y)}–${Math.min(x, y)}`);
  const status = seriesLine(wa, wb);
  // The final line counts tonight's game too (playtest 2026-10-22: "lead 2–0" after the Sasquatch won game 3).
  const won = game.final[0] > game.final[1];
  const [fa, fb] = [wa + (won ? 1 : 0), wb + (won ? 0 : 1)];
  const after = Math.max(fa, fb) === 4 ? `${mascot(fa > fb ? a : b)} win the series ${Math.max(fa, fb)}–${Math.min(fa, fb)}` : seriesLine(fa, fb);
  const you: 0 | 1 = idB === youId ? 1 : 0;
  const last = series.games[gameIndex - 1];
  const intro = previous
    ? `Game ${gameIndex}: ${mascot(byId.get(last.final[0] > last.final[1] ? series.teamAId : series.teamBId))} won ${Math.max(...previous.final)}–${Math.min(...previous.final)} · ${previous.star.name} ${previous.star.line.pts} pts, ${previous.star.line.reb} reb, ${previous.star.line.ast} ast · ${status}`
    : `${series.roundLabel} · ${a?.name} (#${turned ? series.teamBSeed : series.teamASeed}) vs ${b?.name} (#${turned ? series.teamASeed : series.teamBSeed})`;
  const done = (
    <>
      {onNext ? <Btn onClick={onNext}>▶ Game {gameIndex + 2}</Btn> : <Btn onClick={onBack}>Back to the series →</Btn>}
      {onNext && (
        <Btn kind="line" onClick={onBack}>
          Back to the series
        </Btn>
      )}
    </>
  );
  return (
    <>
      <LiveGameNight
        game={game}
        variant="full"
        sides={{ names: [a?.name ?? '', b?.name ?? ''], short: [mascot(a), mascot(b)], codes: [codes.get(idA) ?? '', codes.get(idB) ?? ''], you }}
        mast={{
          title: `${series.roundLabel} · Game ${gameIndex + 1}`,
          sub: `Final · ${after}`,
          liveSub: `Live · ${status}`,
          preSub: `Tip-off · ${status}`,
        }}
        autoStart
        intro={intro}
        pregame={{
          eb: `${series.roundLabel} · Game ${gameIndex + 1} tonight`,
          now: true,
          title: `${mascot(a)} vs ${mascot(b)}`,
          line: gameIndex === 0 ? 'Best of seven. Your games are yours to watch; the rest of the bracket plays alongside.' : status,
        }}
        links={{ onMenu: onClose }}
        onPlayer={
          openCard
            ? (side, span: PlayerSpan) => {
                const teamId = side === 0 ? idA : idB;
                const line = season.players.find((l) => l.teamId === teamId && l.span.id === span.id);
                if (line) openCard(line);
              }
            : undefined
        }
        done={done}
        onFinish={onFinish}
      />
      <div className="nt">{overlay}</div>
    </>
  );
}

/* ── The calendar: the season a night at a time ───────────────────────────────────────────── */

const CAL_SPEEDS = [0.5, 1, 2, 4, 8] as const;
const CAL_SPEED_LABEL: Record<(typeof CAL_SPEEDS)[number], string> = { 0.5: '½', 1: '1×', 2: '2×', 4: '4×', 8: '8×' };
const breakKey = (s: { afterRound: number; kind: string }) => `${s.kind}:${s.afterRound}`;

/** The season unfolding (mockups `#simDay`, `#monthBreak`, `#asgBreak`): a night every second at
 * 1×, a stop at each month's end and at the All-Star break, your games to watch on the way. */
function CalendarChapter({
  teams,
  codes,
  season,
  you,
  byId,
  spans,
  cal,
  help,
  overlay,
  onEnd,
  onClose,
  onPlayed,
}: {
  teams: Team[];
  codes: Map<string, string>;
  season: LiveSeasonResult;
  you: Team;
  byId: Map<string, Team>;
  spans: Map<string, PlayerSpan>;
  cal: CalendarState;
  help?: SeasonHelp;
  overlay: ReactNode;
  onEnd: () => void;
  onClose: () => void;
  onPlayed?: OnPlayed;
}) {
  const { day, setDay, seen, setSeen, noBreaks, setNoBreaks } = cal;
  const total = season.dates.length;
  // 2026-12-28, the user: "każdy mecz bym dał Play albo SIM, RS czy PO bez znaczenia": where the games count the calendar waits for you
  const league = seasonSeed(teams);
  const [running, setRunning] = useState(!onPlayed);
  const [playing, setPlaying] = useState<LiveSeasonGame | null>(null);
  const [styling, setStyling] = useState(false);
  const [speed, setSpeed] = useState<(typeof CAL_SPEEDS)[number]>(1);
  const [watching, setWatching] = useState<{ kind: 'game'; game: LiveSeasonGame } | { kind: 'asg' } | null>(null);
  // The stats so far (playtest 2026-10-22): the season pauses while they're open.
  const [statsOpen, setStatsOpen] = useState(false);
  useBack(statsOpen && (() => setStatsOpen(false)));
  const pending = season.snapshots.find((s) => s.afterRound === day - 1 && !seen.includes(breakKey(s)) && (!noBreaks || s.kind === 'asg'));
  useEffect(() => {
    if (!running || pending || watching || playing || styling || statsOpen || help?.open || day >= total) return;
    // Opening night stays a little longer: the first games and the roster are there to read.
    const t = window.setTimeout(() => setDay((d) => Math.min(total, d + 1)), (day === 0 ? 4000 : 1000) / speed);
    return () => window.clearTimeout(t);
  }, [running, pending, watching, playing, styling, statsOpen, help?.open, day, total, speed, setDay]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pending, watching, playing, styling, statsOpen]);
  const statsSoFar = useMemo(() => (statsOpen ? { ...season, players: seasonLinesThrough(season, day) } : null), [statsOpen, season, day]);

  const mine = teamGames(season, you.id);
  const played = mine.filter((x) => x.game.round < day);
  const stand = standingsAt(season, day);
  const pos = stand.findIndex((r) => r.teamId === you.id) + 1;
  const me = stand[pos - 1];
  const next = mine.filter((x) => x.game.round >= day).slice(0, 2);
  const nextBreak = season.snapshots.find((s) => s.afterRound >= day && (!noBreaks || s.kind === 'asg') && !seen.includes(breakKey(s)));
  const iso = season.dates[Math.max(0, day - 1)];

  /** Where the calendar stops once your game of this round is over: at a break if there is one before your next game. */
  const dayAfter = (round: number) => {
    const then = mine.find((x) => x.game.round > round)?.game.round ?? total, stop = season.snapshots.find((s) => s.afterRound >= round && s.afterRound < then && (!noBreaks || s.kind === 'asg') && !seen.includes(breakKey(s)));
    return stop ? stop.afterRound + 1 : then === total ? total : round + 1;
  };
  // one of your games on the match with a plan; your board has the way your team plays that night on it
  const fixture = (g: LiveSeasonGame): Fixture => {
    const style = styleOnNight(league, g.round);
    const ready = style && readyFor(league, style.attack, g.round, g.aId === you.id ? g.bId : g.aId);
    return { seed: g.seed, round: 0, a: byId.get(g.aId)!, b: byId.get(g.bId)!, codes: [codes.get(g.aId) ?? '', codes.get(g.bId) ?? ''], margin: seasonMargin(teams, g), youId: you.id, before: [], home: { ...practiceOf(season, league, you, g.round), ...(style ? { style } : {}), ...(ready ? { ready } : {}) } };
  };
  const winsBefore = (g: LiveSeasonGame): [number, number] => {
    const l = mine.filter((x) => x.game.round < g.round), w = l.filter((x) => x.won).length;
    return [w, l.length - w];
  };
  if (playing && onPlayed) {
    const [w, l] = winsBefore(playing), n = mine.findIndex((x) => x.game.seed === playing.seed) + 1, over = mine[n - 1]?.game.yours === true;
    const leave = () => {
      if (over) setDay((d) => Math.max(d, dayAfter(playing.round)));
      setPlaying(null);
    };
    return (
      <SeasonMatch
        key={playing.seed}
        teams={teams}
        season={season}
        fixture={fixture(playing)}
        night={playing.round}
        title={`${dateLabel(season.dates[playing.round])}, game ${n}`}
        status={w + l ? `You are ${w}–${l}` : 'Opening night'}
        after={(won) => `You are ${w + (won ? 1 : 0)}–${l + (won ? 0 : 1)} now`}
        back="Back to the season"
        counted={over}
        onPlayed={() => onPlayed('season')}
        onBack={leave}
        fallback={<Btn onClick={() => (setPlaying(null), setWatching({ kind: 'game', game: playing }))}>Watch this game</Btn>}
      />
    );
  }
  const five = Object.fromEntries(primaryStarters(you).map((x) => [x.slot, x.player])) as Lineup, set = onPlayed && SLOTS.every((x) => five[x]), styles = yourGames(league).styles, style = styleOnNight(league, day);
  const isReady = (a: AttackFocus, round: number, foe: string) => readyFor(league, a, round, foe), rivals = teams.filter((t) => t.id !== you.id), ready = (a: AttackFocus) => readyLine(rivals.filter((t) => isReady(a, day, t.id)).length, rivals.length);
  if (styling && set)
    return (
      <HowWePlay
        five={five}
        now={style}
        from={day ? dateLabel(season.dates[Math.min(total - 1, day)]) : undefined}
        sofar={styles?.length ? stretchesOf(season, you.id, styles, day, 0, isReady) : []}
        ready={ready}
        practice={practiceOf(season, league, you, day).practice}
        onKeep={async (s) => {
          keepStyle(league, day, s);
          await onPlayed!('season');
          setStyling(false);
        }}
        onBack={() => setStyling(false)}
      />
    );

  if (watching) {
    const back = () => setWatching(null);
    if (watching.kind === 'asg' && season.allStarGame) {
      const asg = season.allStarGame;
      const cap = (k: 0 | 1) => `Team ${asg.sides[k][0].span.playerName.split(' ').slice(-1)[0]}`;
      return (
        <GameWatch
          build={() => playLiveAllStarGame(asg)}
          sides={{ names: [cap(0), cap(1)], short: [cap(0).slice(5), cap(1).slice(5)], codes: ['ASG', 'ASG'], you: 0 }}
          title="All-Star Game"
          status="the captains' draft"
          overlay={overlay}
          onDone={back}
          doneLabel="Back to the break"
          onClose={onClose}
        />
      );
    }
    if (watching.kind === 'game') {
      const g0 = watching.game;
      // one you played comes from your moves, you first
      const turned = g0.yours === true && g0.bId === you.id;
      const g = turned ? { ...g0, aId: g0.bId, bId: g0.aId, final: [g0.final[1], g0.final[0]] as [number, number] } : g0;
      const [a, b] = [byId.get(g.aId), byId.get(g.bId)];
      // The record before this game, and after it once it's over (it read "3–3 before tonight" on the
      // final, the day having moved on; playtest 2026-10-22).
      const prior = mine.filter((x) => x.game.round < g.round);
      const wonIt = g.aId === you.id ? g.final[0] > g.final[1] : g.final[1] > g.final[0];
      return (
        <GameWatch
          build={() => (g.yours ? replayOf(fixture(g0), league) : playLiveSeasonGame(teams, g, onPlayed && seasonPart(league, you.id)))}
          sides={{ names: [a?.name ?? '', b?.name ?? ''], short: [mascot(a), mascot(b)], codes: [codes.get(g.aId) ?? '', codes.get(g.bId) ?? ''], you: turned || g.bId !== you.id ? 0 : 1 }}
          title={`${dateLabel(season.dates[g.round])} · game ${mine.findIndex((x) => x.game.round === g.round) + 1}`}
          status={`${prior.filter((x) => x.won).length}–${prior.filter((x) => !x.won).length} before tonight`}
          finalStatus={`now ${prior.filter((x) => x.won).length + (wonIt ? 1 : 0)}–${prior.filter((x) => !x.won).length + (wonIt ? 0 : 1)}`}
          overlay={overlay}
          onFinish={() => setDay((d) => Math.max(d, g.round + 1))}
          onDone={back}
          doneLabel="Back to the season"
          onClose={onClose}
        />
      );
    }
  }

  // Your month (playtest 2026-10-22): the month in review at a break, else the month so far.
  const monthSnaps = season.snapshots.filter((s) => s.kind === 'month');
  const reviewing = pending?.kind === 'month' ? pending : null;
  const monthFrom = reviewing
    ? (monthSnaps.filter((s) => s.afterRound < reviewing.afterRound).pop()?.afterRound ?? -1) + 1
    : season.dates.findIndex((d) => d.slice(0, 7) === iso.slice(0, 7));
  const monthTo = reviewing ? reviewing.afterRound + 1 : day;
  // a game you left in the middle has to be finished, and the way it began: another style would play it again from the tip
  const open = !!onPlayed && !!next[0] && yourGames(league).now?.game === next[0].game.seed;
  const way = set && (
    <section className="cal-way">
      <H3>How we play</H3>
      <div className={cx('cal-now', !!pending && !!styles?.length && 'far')}>
        {pending && styles?.length ? <SoFar l={stretchesOf(season, you.id, styles, monthTo, monthFrom, isReady)} /> : <p>{style ? styleLine(style) : 'Nothing set yet. Pick a defense, an attack and a tempo.'}</p>}
        {style && ready(style.attack) && <small>{ready(style.attack)}</small>}
      </div>
      {open ? (
        <small>Finish game {played.length + 1} first, then you can change it.</small>
      ) : (
        <Btn kind="line" onClick={() => setStyling(true)}>
          {style ? 'Change it' : 'Set it'}
        </Btn>
      )}
    </section>
  );
  const toBreak = nextBreak ? (nextBreak.kind === 'asg' ? 'the All-Star break' : 'the month break') : 'the end', upNext = onPlayed && !running ? next[0]?.game : undefined;
  const fromStats = (go: () => void) => () => (setStatsOpen(false), go());
  const nightButtons = upNext && (
    <>
      <Btn onClick={fromStats(() => setPlaying(upNext))}>{`▶ ${open ? 'Finish' : 'Play'} game ${played.length + 1}`}</Btn>
      <Btn kind="line" disabled={open} onClick={fromStats(() => setDay(dayAfter(upNext.round)))}>{`Sim game ${played.length + 1}`}</Btn>
      <Btn kind="line" disabled={open} onClick={fromStats(() => setRunning(true))}>{`Sim to ${toBreak}`}</Btn>
    </>
  );
  const goOn = () => {
    if (pending) setSeen([...seen, breakKey(pending)]);
    setRunning(!onPlayed);
  };
  const nextMonth = pending && pending.kind === 'month' ? season.dates[Math.min(total - 1, pending.afterRound + 1)] : null;
  const breakButtons = pending ? (
    pending.kind === 'asg' ? (
      <>
        <Btn onClick={goOn}>Back to the season</Btn>
        {season.allStarGame && (
          <Btn kind="line" onClick={() => setWatching({ kind: 'asg' })}>
            Watch the All-Star Game
          </Btn>
        )}
      </>
    ) : (
      <>
        <Btn onClick={goOn}>{onPlayed ? 'On to' : 'Play'} {nextMonth ? new Date(`${nextMonth}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }) : onPlayed ? 'the next night' : 'on'}</Btn>
        <Btn
          kind="line"
          onClick={() => {
            setNoBreaks(true);
            goOn();
          }}
        >
          No more month breaks
        </Btn>
      </>
    )
  ) : null;
  const ended = day >= total && !pending;
  const monthMine = mine.filter((x) => x.game.round >= monthFrom && x.game.round < monthTo);
  const monthTop = monthMine.length
    ? seasonLinesThrough(season, monthTo, monthFrom)
        .filter((l) => l.teamId === you.id && l.games >= monthMine.length / 2)
        .sort((a, b) => b.totals.pts / b.games - a.totals.pts / a.games)[0]
    : undefined;
  const aside = (
    <>
      <Mast title="Your Season" sub={pending ? (pending.kind === 'asg' ? `All-Star break · game ${played.length} of ${mine.length}` : `${pending.label} in review · game ${played.length} of ${mine.length}`) : day === 0 ? 'Opening night' : `${dateLabel(iso)} · game ${played.length} of ${mine.length}`} />
      <Tally you={me.wins} mid={ord(pos)} ai={me.losses} youK="Won" midK="Seed" aiK="Lost" plain />
      <div className="sprog keep">
        <i style={{ width: `${Math.round((day / total) * 100)}%` }} />
      </div>
      {pending ? (
        <section className="keep">
          <div className="stackb">{breakButtons}</div>
        </section>
      ) : ended ? (
        <section className="keep">
          <div className="stackb">
            <Btn onClick={onEnd}>The final standings →</Btn>
          </div>
        </section>
      ) : nightButtons ? (
        <section className="keep">
          <div className="stackb">{nightButtons}</div>
        </section>
      ) : (
        <section className="keep">
          <H3 note="a night every second at 1×">Speed</H3>
          <div className="speeds" role="group" aria-label="Speed">
            {CAL_SPEEDS.map((sp) => (
              <button key={sp} type="button" className={speed === sp ? 'on' : undefined} aria-pressed={speed === sp} onClick={() => setSpeed(sp)}>
                {CAL_SPEED_LABEL[sp]}
              </button>
            ))}
          </div>
          <div className="stackb" style={{ marginTop: 14 }}>
            <Btn
              kind="line"
              onClick={() => {
                if (statsOpen) {
                  setStatsOpen(false);
                  setRunning(true);
                } else setRunning((r) => !r);
              }}
            >
              {running && !statsOpen ? 'Pause' : 'Play'}
            </Btn>
            <Btn kind="line" onClick={() => setDay(nextBreak ? nextBreak.afterRound + 1 : total)}>
              {nextBreak ? (nextBreak.kind === 'asg' ? 'Skip to the All-Star break' : 'Skip to the month break') : 'Skip to the end'}
            </Btn>
          </div>
        </section>
      )}
      {(monthMine.length > 0 || next.length > 0) && (
        <section>
          <H3 note={reviewing ? reviewing.label : monthOf(iso)}>Your month</H3>
          {monthMine.length > 0 && (
            <div className="kv">
              <span>Record</span>
              <b>
                {monthMine.filter((x) => x.won).length}–{monthMine.filter((x) => !x.won).length}
              </b>
            </div>
          )}
          {monthTop && (
            <div className="kv">
              <span>Top scorer</span>
              <b>
                {monthTop.span.playerName.split(' ').slice(-1)[0]} {(monthTop.totals.pts / monthTop.games).toFixed(1)}
              </b>
            </div>
          )}
          {next[0] && (
            <div className="kv">
              <span>Next</span>
              <b>
                {dateLabel(season.dates[next[0].game.round])} · vs {mascot(byId.get(next[0].opp))}
              </b>
            </div>
          )}
        </section>
      )}
      <Actions links={{ onMenu: onClose, ...helpLinks(help) }}>
        {day > 0 && (
          <Btn kind="line" onClick={() => setStatsOpen((o) => !o)}>
            {statsOpen ? 'Back to the calendar' : 'Stats so far'}
          </Btn>
        )}
        {!pending && !onPlayed && next[0] && (
          <Btn kind="line" onClick={() => setWatching({ kind: 'game', game: next[0].game })}>
            Watch the next game
          </Btn>
        )}
        {!pending && !ended && (
          <Btn
            kind="line"
            disabled={open}
            onClick={() => {
              setDay(total);
              setNoBreaks(true);
            }}
          >
            Skip to the end of the season
          </Btn>
        )}
      </Actions>
    </>
  );
  let main: ReactNode;
  if (pending?.kind === 'asg') main = <AllStarBreak season={season} you={you} codes={codes} />;
  else if (pending) main = <MonthBreak season={season} snap={pending} you={you} byId={byId} codes={codes} spans={spans} under={way} />;
  else if (day === 0)
    main = (
      <>
        <Prompt eb={`Opening night · ${dateLabel(season.dates[0])}`} title="The season starts" now>
          {onPlayed ? '82 games for every team. Play yours or sim them, one by one or a month at a time.' : '82 games for every team, a night at a time. A stop at the end of each month and at the All-Star break; watch any of your games on the way.'}
        </Prompt>
        {way}
        {/* 2026-12-25: a phone showed the headline alone on an empty screen. */}
        <section>
          <H3>First games</H3>
          {mine.slice(0, 3).map((x) => (
            <div key={x.game.round} className="kv">
              <span>{dateLabel(season.dates[x.game.round])}</span>
              <b>
                <LeagueMark name={byId.get(x.opp)?.name ?? ''} code={codes.get(x.opp) ?? ''} id={x.opp} /> {mascot(byId.get(x.opp))}
              </b>
            </div>
          ))}
        </section>
        <section>
          <H3 note="starter · bench minutes">Your roster</H3>
          <RosterList
            roles={false}
            rows={SLOTS.map((slot) => {
              const pair = (you.rotation?.slots[slot] ?? []).flatMap((a) => {
                const span = you.roster.find((p) => p.id === a.playerId);
                return span && a.minutes > 0 ? [{ span, minutes: a.minutes }] : [];
              });
              pair.sort((a, b) => b.minutes - a.minutes);
              return { slot, starter: pair[0], bench: pair.slice(1) };
            })}
          />
        </section>
      </>
    );
  else main = <CalendarDay under={way} season={season} day={day} you={you} byId={byId} codes={codes} spans={spans} onWatch={(g) => setWatching({ kind: 'game', game: g })} onStats={() => setStatsOpen(true)} />;
  if (statsSoFar) main = <Stats teams={teams} season={statsSoFar} playoffs={null} youId={you.id} codes={codes} through={{ label: dateLabel(iso), share: day / total }} />;
  return (
    <NightGame aside={aside} overlay={overlay}>
      {main}
      <div className={cx('btn2 phone-only', nightButtons && !pending && !ended && !statsOpen && 'playsim')}>
        {statsOpen ? (
          <Btn onClick={() => setStatsOpen(false)}>Back to the calendar</Btn>
        ) : pending ? breakButtons : ended ? <Btn onClick={onEnd}>The final standings →</Btn> : nightButtons ? nightButtons : (
          <>
            <Btn kind="line" onClick={() => setRunning((r) => !r)}>
              {running ? 'Pause' : 'Play'}
            </Btn>
            <Btn kind="line" onClick={() => setDay(nextBreak ? nextBreak.afterRound + 1 : total)}>
              {nextBreak ? 'Skip to the break' : 'Skip to the end'}
            </Btn>
          </>
        )}
      </div>
    </NightGame>
  );
}

/** Any game played again on the night live game: a season night, the All-Star Game, a play-in. */
function GameWatch({
  build,
  sides,
  title,
  status,
  finalStatus,
  overlay,
  onFinish,
  onDone,
  doneLabel,
  onClose,
}: {
  build: () => ReturnType<typeof playLiveSeasonGame>;
  sides: { names: [string, string]; short: [string, string]; codes: [string, string]; you: 0 | 1 };
  title: string;
  status: string;
  /** The line under the title once the game is over; `status` if not given. */
  finalStatus?: string;
  overlay: ReactNode;
  onFinish?: () => void;
  onDone: () => void;
  doneLabel: string;
  onClose: () => void;
}) {
  const game = useMemo(build, []); // eslint-disable-line react-hooks/exhaustive-deps
  useBack(onDone);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onDone();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);
  if (!game) return null;
  return (
    <>
      <LiveGameNight
        game={game}
        variant="full"
        sides={sides}
        mast={{ title, sub: `Final · ${finalStatus ?? status}`, liveSub: `Live · ${status}`, preSub: `Tip-off · ${status}` }}
        autoStart
        pregame={{ eb: `${title} · tonight`, now: true, title: `${sides.short[0]} vs ${sides.short[1]}`, line: status }}
        links={{ onMenu: onClose }}
        done={
          <>
            <Btn onClick={onDone}>{doneLabel}</Btn>
          </>
        }
        onFinish={onFinish}
      />
      <div className="nt">{overlay}</div>
    </>
  );
}

/** A game of your series, for the match with a plan. */
/** In the playoffs everybody has seen how you played all season (`Match.home`). */
const homeIn = (season: LiveSeasonResult, teams: Team[], youId: string): Pick<Fixture, 'home'> => {
  const league = seasonSeed(teams), style = seasonHome(season, league, youId), you = teams.find((t) => t.id === youId);
  return you ? { home: { ...practiceOf(season, league, you), ...(style ? { style } : {}), known: true } } : {};
};
const fixtureOf = (s: LivePlayoffSeries, i: number, byId: Map<string, Team>, codes: Map<string, string>, youId: string, home: Pick<Fixture, 'home'>): Fixture => ({
  ...home,
  seed: s.games[i].seed,
  round: s.round - 1,
  a: byId.get(s.teamAId)!,
  b: byId.get(s.teamBId)!,
  codes: [codes.get(s.teamAId) ?? '', codes.get(s.teamBId) ?? ''],
  margin: s.margin,
  youId,
  before: s.games.slice(0, i),
});

/** The play-in (mockup `#playIn`): 7 v 8 for the 7 seed, 9 v 10 to stay alive, then the last game
 * for the 8 seed. */
function PlayInScreen({
  playIn,
  teams,
  byId,
  codes,
  mark,
  you,
  seedOf,
  aside,
  overlay,
  season,
  onPlayed,
  onDone,
  onClose,
}: {
  playIn: LivePlayInGame[];
  season: LiveSeasonResult;
  onPlayed?: OnPlayed;
  teams: Team[];
  byId: Map<string, Team>;
  codes: Map<string, string>;
  mark: (id: string) => ReactNode;
  you: Team;
  seedOf: (id: string) => number;
  aside: (extra?: ReactNode, buttons?: ReactNode) => ReactNode;
  overlay: ReactNode;
  onDone: () => void;
  onClose: () => void;
}) {
  const yourSeed = seedOf(you.id);
  const inIt = yourSeed >= 7 && yourSeed <= 10;
  // Your own game waits for you; the rest of the night is already played.
  const [passed, setShown] = useState(inIt ? 0 : 2);
  // what you played is behind you, also after the page was closed, and so is the other game of that night
  const shown = Math.max(passed, playIn.reduce((n, g, i) => (g.yours ? (i < 2 ? 2 : i + 1) : n), 0));
  const [watching, setWatching] = useState<LivePlayInGame | null>(null);
  const [playing, setPlaying] = useState<LivePlayInGame['kind'] | null>(null);
  const [going, setGoing] = useState(false);
  const yours = playIn.filter((g) => g.teamAId === you.id || g.teamBId === you.id);
  const yourNext = yours.find((g) => playIn.indexOf(g) >= shown);
  const yourLast = [...yours].reverse().find((g) => playIn.indexOf(g) < shown);
  const mine = playing && playIn.find((g) => g.kind === playing);
  const fixture = (g: LivePlayInGame): Fixture => ({ ...homeIn(season, teams, you.id), seed: g.seed, round: 0, a: byId.get(g.teamAId)!, b: byId.get(g.teamBId)!, codes: [codes.get(g.teamAId) ?? '', codes.get(g.teamBId) ?? ''], margin: g.margin, youId: you.id, before: [] });
  // the game to play is played here, or watched where it can't be
  const start = (g: LivePlayInGame) => (onPlayed ? setPlaying(g.kind) : setWatching(g));
  if (mine && onPlayed && !watching)
    return (
      <SeasonMatch
        key={mine.kind}
        teams={teams}
        season={season}
        fixture={fixture(mine)}
        title={mine.kind === 'last' ? 'For the 8 seed' : 'Play-in'}
        status={mine.kind === '7v8' ? 'The winner is the 7 seed' : mine.kind === '9v10' ? 'The loser is out' : 'The winner is in'}
        after={(won) => (mine.kind === '7v8' ? (won ? 'You are the 7 seed' : 'One more game, for the 8 seed') : !won ? 'Your season ends here' : mine.kind === '9v10' ? 'One more game, for the 8 seed' : 'You are the 8 seed')}
        back="Back to the play-in"
        counted={mine.yours === true}
        onPlayed={onPlayed}
        onBack={() => setPlaying(null)}
        fallback={<Btn onClick={() => (setPlaying(null), setWatching(mine))}>Watch your game</Btn>}
      />
    );
  if (watching) {
    const turned = watching.yours === true && watching.teamBId === you.id;
    const [idA, idB] = turned ? [watching.teamBId, watching.teamAId] : [watching.teamAId, watching.teamBId];
    const [a, b] = [byId.get(idA), byId.get(idB)];
    return (
      <GameWatch
        build={() => (watching.yours ? replayOf(fixture(watching), seasonSeed(teams)) : playLivePlayInGame(teams, watching))}
        sides={{ names: [a?.name ?? '', b?.name ?? ''], short: [mascot(a), mascot(b)], codes: [codes.get(idA) ?? '', codes.get(idB) ?? ''], you: idB === you.id ? 1 : 0 }}
        title={`Play-in · ${watching.kind === '7v8' ? '7 v 8' : watching.kind === '9v10' ? '9 v 10' : 'for the 8 seed'}`}
        status={`#${watching.teamASeed} vs #${watching.teamBSeed}`}
        overlay={overlay}
        onFinish={() => setShown((n) => Math.max(n, playIn.indexOf(watching) + 1))}
        onDone={() => setWatching(null)}
        doneLabel="Back to the play-in"
        onClose={onClose}
      />
    );
  }
  const label: Record<LivePlayInGame['kind'], string> = { '7v8': '7 vs 8 · winner is the 7 seed', '9v10': '9 vs 10 · loser is out', last: 'For the 8 seed · winner is in' };
  const block = (g: LivePlayInGame, i: number) => {
    const done = i < shown;
    const note =
      g.kind === '7v8'
        ? `The ${mascot(byId.get(g.winnerId))} are the 7 seed.`
        : g.kind === '9v10'
          ? `The ${mascot(byId.get(g.winnerId === g.teamAId ? g.teamBId : g.teamAId))}' season is over.`
          : `The ${mascot(byId.get(g.winnerId))} take the 8 seed.`;
    return (
      <div key={g.kind} className={cx('pi-g', !done && 'live')}>
        <span>{done ? label[g.kind] : `Tonight · ${label[g.kind].toLowerCase()}`}</span>
        {([0, 1] as const).map((k) => {
          const id = k === 0 ? g.teamAId : g.teamBId;
          return (
            <div key={id} className={cx('tr', done && g.winnerId === id && 'win', id === you.id && 'you')}>
              <span className="sd">{k === 0 ? g.teamASeed : g.teamBSeed}</span>
              {mark(id)}
              <span>{mascot(byId.get(id))}</span>
              <span className="w">{done ? g.final[k] : '—'}</span>
            </div>
          );
        })}
        <p>
          {done ? note : 'Single game, playoff rules.'}{' '}
          <button type="button" className="lk-inline" onClick={() => (!done && g === yourNext ? start(g) : setWatching(g))}>
            {done ? 'watch it' : g === yourNext && onPlayed ? 'play it' : 'watch it live'}
          </button>
        </p>
      </div>
    );
  };
  const finished = shown >= playIn.length;
  const open = Boolean(onPlayed && yourNext) && yourGames(seasonSeed(teams)).now?.game === yourNext?.seed;
  const buttons = finished ? (
    <Btn onClick={onDone}>On to the playoffs →</Btn>
  ) : (
    <>
      {yourNext ? (
        <Btn onClick={() => start(yourNext)}>{!onPlayed ? 'Watch your game' : open ? 'Finish your game' : 'Play your game'}</Btn>
      ) : (
        <Btn onClick={() => setWatching(playIn[Math.max(2, shown)])}>Watch it live</Btn>
      )}
      {yourNext && onPlayed ? (
        <Btn kind="line" onClick={() => (setGoing(true), void simYours(fixture(yourNext), seasonSeed(teams)).then((done) => (setGoing(false), done ? onPlayed() : setShown(shown < 2 ? 2 : playIn.length))))} disabled={open || going}>
          {going ? 'Playing…' : 'Sim your game'}
        </Btn>
      ) : (
        <Btn kind="line" onClick={() => setShown(shown < 2 ? 2 : playIn.length)}>
          {shown < 2 && yourNext ? 'Sim your game' : 'Sim to the playoffs'}
        </Btn>
      )}
    </>
  );
  const status = !inIt
    ? 'Seeds 7 to 10 play for the last two places.'
    : yourLast && yourLast.winnerId !== you.id && (yourLast.kind !== '7v8')
      ? `Your season ends here: the ${mascot(byId.get(yourLast.winnerId))} won ${Math.max(...yourLast.final)}–${Math.min(...yourLast.final)}.`
      : yourLast && yourLast.winnerId === you.id && yourLast.kind !== '9v10'
        ? `You are in as the ${yourLast.kind === '7v8' ? '7' : '8'} seed.`
        : yourNext
          ? `You are the ${ord(yourSeed)} seed and play ${yourNext.kind === 'last' ? 'for the 8 seed' : yourNext.kind === '7v8' ? 'for the 7 seed' : 'to stay alive'} tonight.`
          : `You are the ${ord(yourSeed)} seed.`;
  const extra = (
    <section>
      <H3>Your playoffs</H3>
      <div className="kv">
        <span>Seed</span>
        <b>
          {ord(yourSeed)}
          {yourSeed <= 6 ? ' · in' : inIt ? ' · play-in' : ' · out'}
        </b>
      </div>
    </section>
  );
  return (
    <NightGame aside={aside(extra, buttons)} overlay={overlay}>
      <Prompt eb={finished ? 'Play-in · final' : 'Play-in · tonight'} title={finished ? 'The bracket is set' : 'Two games for the last two seeds'} now={!finished}>
        Seeds 1 to 6 are in. {status}
      </Prompt>
      <div className="pi">
        <div>{playIn.slice(0, 2).map(block)}</div>
        <div>{playIn.slice(2).map((g, i) => block(g, i + 2))}</div>
      </div>
      <div className="btn2 phone-only">{buttons}</div>
    </NightGame>
  );
}
