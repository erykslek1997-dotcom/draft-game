import { AS_NEW_FOR_TESTING, AUTO_FINISH_FOR_TESTING, FULL_COLLECTION_FOR_PREVIEW, LEAGUES_FOR_PREVIEW } from '../components/testingFlags';
import { untell } from './story';
import { asNewcomer, filmDue, filmSeen, firstGameOver, newcomer, pretending } from '../components/firstGame';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { COLLECTION_SIZE, onCollection, openCollection, ownedBy, ownedCount } from '../components/collection';
import { BRAND } from '../brand';
import { DAILY_REPLAY_FOR_TESTING, currentStreak, dailyEntry, dailySeed, localDayKey, tomorrowKey, untilTomorrow, yesterdayJokers } from '../components/dailyProgress';
import { dailyMeta } from '../engine/dailyMeta';
import type { NightOfDay } from '../components/momentDays';
import { dailyDayLabel, dailyDraftDay, dayTitle, type DailyDraftDay, type DailyDraftMode } from '../dailyDraftDay';
import { dailyDraftResult, ordinal } from '../components/dailyDraftProgress';
import { readDraftSaveSummary, type DraftSaveSummary } from '../draftSaveSummary';
import { Btn, Dialog } from './frame';
import { NightSettings } from './Dialogs';
import { CrestEditor } from './CrestEditor';
import { TeamLogo } from '../components/TeamLogo';
import { AccountBar } from '../components/AccountBar';
import { useAccount } from '../online/account';
import { careerStats, levelOf, myStand } from '../online/career';
import { runUnderWay } from '../components/runPeek';
import { onlineEnabled } from '../online/supabase';
import { FRANCHISES } from '../data/franchises';
import { leagueAt } from '../engine/leagues';
import { scoutFiles } from '../online/scouting';
import { LeagueBar } from './Leagues';
import { Ranks } from './Ranks';
import { CrewDialog, useCrews, type CrewView } from './Crew';
import { crewFromUrl, lastCrew, readCrews } from '../online/crews';
import { standing } from '../components/crewTable';
import { ScoutRoom } from './Scout';
import type { DayCard } from './DayCard';
import { FirstFilm } from './FirstFilm';
import { levelTitle } from '../online/careerPoints';

export type MenuMode = 'bestfive' | 'run' | 'quickfive' | 'draft' | 'duel';

/** `online`: only against people (the Duel since 2026-12-25, the user: "Duel zostaw jako tryb multiplayer"). */
const MODES: { id: MenuMode; name: string; line: string; time: string; online?: boolean }[] = [
  { id: 'bestfive', name: 'Draw Five', line: 'Keep one card in four at every position, then play the Machine', time: '5 min' },
  { id: 'run', name: 'The Run', line: 'Take eight players through three rounds of games', time: '15 min' },
  { id: 'quickfive', name: 'Mini Draft', line: 'Draft a starting five against 15 CPU teams', time: '8 min' },
  { id: 'draft', name: 'All-Time Draft', line: 'Draft ten players, then play the season', time: '30 min' },
  { id: 'duel', name: 'Duel', line: 'Pick five each with a friend, then play one game', time: '5 min', online: true },
];

/** The day's number on the stamp: the dailies started with the new menu, 2026-11-13. */
const DAILY_NO_FROM = Date.UTC(2026, 10, 13);
function dailyNo(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.max(1, Math.round((Date.UTC(y, m - 1, d) - DAILY_NO_FROM) / 864e5) + 1);
}

const MODE_BIG: Record<MenuMode, string> = { bestfive: '5', run: '8', quickfive: '16', draft: '10', duel: '1v1' };

/**
 * The menu (night edition, mockup `alltime.html#menu2`): the masthead, your team, a draft to
 * continue, the three modes as a numbered list, today's dailies and the quiet links. Light on
 * purpose: no engine import, so it shows at once while the player data downloads.
 */
export function NightMenu({
  teamName,
  onTeamReroll,
  onTeamName,
  savedDraft,
  sharedSeed,
  onContinue,
  onMode,
  onDailyDrawFive,
  onDailyDraft,
  dailyOffset,
  onReroll,
  howTo,
  dataStatus,
  confirm,
  onLiveTest,
  onBestAi,
  onFriends,
  onDuel,
  onAllTimeOnline,
  onFirst,
  onStill,
}: {
  /** Somebody's first game: Draw Five, at once. */
  onFirst: () => void;
  /** Its film stands still for a moment: time to get the game ready. */
  onStill: () => void;
  /** The All-Time Draft online, up to 8 people (2026-11-13). */
  onAllTimeOnline?: () => void;
  /** The Duel, 1v1 (test mode). */
  onDuel?: () => void;
  /** Mini Draft with friends (online only). */
  onFriends?: () => void;
  teamName: string;
  onTeamReroll: () => void;
  /** 2026-12-04 (Eryk): name your own team (any name; its crest comes from the initials). */
  onTeamName: (name: string) => void;
  savedDraft: DraftSaveSummary | null;
  sharedSeed: number | null;
  onContinue: () => void;
  onMode: (mode: MenuMode) => void;
  onDailyDrawFive: () => void;
  onDailyDraft: (day: DailyDraftDay) => void;
  /** Testing: days from today each daily draft is rerolled to. */
  dailyOffset: Record<DailyDraftMode, number>;
  onReroll: (mode: DailyDraftMode, offset: number) => void;
  howTo: Record<MenuMode, { title: string; body: string }[]>;
  dataStatus?: ReactNode;
  stepDone: (mode: MenuMode) => boolean;
  /** A dialog the host shows over the menu (Start a new draft?). */
  confirm?: ReactNode;
  /** Testing: the live game bench. */
  onLiveTest?: () => void;
  onBestAi?: () => void;
}) {
  const [synced, setSynced] = useState(0);
  // 2026-12-29 (the first-game audit): who has never finished a game sees one, and everything else under it
  const drafted = useSyncExternalStore(onCollection, ownedCount), owned = FULL_COLLECTION_FOR_PREVIEW ? COLLECTION_SIZE : drafted;
  /** A famous night with its anniversary today, unless its card is yours already. */
  const [nights, setNights] = useState<NightOfDay[]>([]);
  useEffect(() => void import('../data/momentDays.json').then((m) => setNights((m.default as unknown as Record<string, NightOfDay[]>)[new Date().toLocaleDateString('sv-SE').slice(5)] ?? [])).catch(() => {}), []);
  const tonight = nights.find(([id, who]) => !ownedBy(who)?.x?.[`m:${id}`]);
  /** His card over the menu (the user: "bez dodatkowego ładowania"): it is here with its pictures before anybody taps. */
  const [night, setNight] = useState<NightOfDay | null>(null), [Day, setDay] = useState<{ Card: typeof DayCard } | null>(null), ahead = tonight?.[0];
  useEffect(() => {
    if (!tonight) return;
    const t = setTimeout(() => void import('./DayCard').then((m) => (m.warmDay(tonight), setDay({ Card: m.DayCard }))).catch(() => {}), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ahead]);
  const [fresh, setFresh] = useState(newcomer), first = fresh && (pretending() || (!savedDraft && sharedSeed === null));
  // 2026-12-30 (the user): what the game is, before anything else, once
  const [crewView, setCrewView] = useState<CrewView | null>(() => {
    const code = crewFromUrl();
    return code ? { at: 'join', code } : null;
  });
  const [film, setFilm] = useState(() => !crewView && filmDue());
  const [ranked, setRanked] = useState(false);
  const stand = myStand();
  const [dialog, setDialog] = useState<'settings' | 'howto' | 'you' | 'scouts' | null>(null);
  // 2026-12-24 (the user, phone: "po wciśnięciu przycisku na dole nic się nie zmienia"): the tab bar marks where you are
  // (HOME stayed lit whatever you tapped) and follows the scroll.
  const [tab, setTab] = useState<'home' | 'daily' | 'play' | 'ranks'>('home');
  useEffect(() => {
    const onScroll = () => {
      const play = document.getElementById('f3-play')?.getBoundingClientRect().top ?? Infinity;
      const ranks = document.getElementById('ranks')?.getBoundingClientRect().top ?? Infinity;
      setTab(ranks <= window.innerHeight * 0.35 ? 'ranks' : play <= window.innerHeight * 0.35 ? 'play' : window.scrollY < 8 ? 'home' : 'daily');
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const here = dialog === 'you' ? 'you' : tab;
  const [howToMode, setHowToMode] = useState<MenuMode>('bestfive');
  const today = localDayKey(), files = Object.keys(scoutFiles()).length;
  const { account } = useAccount();
  // the results of the daily he comes from go up first, then the table is read; again when somebody signs in or out
  const leagues = useCrews(), league = leagues?.find((c) => c.code === lastCrew()) ?? leagues?.[0];
  const whose = account === undefined ? undefined : (account?.id ?? '');
  useEffect(() => void (whose !== undefined && readCrews(true)), [whose]);
  const onlineFor = (id: MenuMode) => (id === 'quickfive' ? onFriends : id === 'draft' ? onAllTimeOnline : id === 'duel' ? onDuel : undefined);
  const hasOnline = MODES.some((m) => onlineFor(m.id));
  const [online0, setPlayOnline] = useState(() => {
    try {
      return localStorage.getItem('primeball.online.v1') === '1';
    } catch {
      return false;
    }
  });
  const playOnline = online0 && !first;
  const setOnline = (on: boolean) => {
    setPlayOnline(on);
    try {
      localStorage.setItem('primeball.online.v1', on ? '1' : '0');
    } catch {
      /* this visit only */
    }
  };
  const drawFive = dailyEntry(today);
  // 2026-12-28 (the launch review): nothing that would only say zero to somebody who has just come in.
  const xp = careerStats().xp, lv = levelOf(xp);
  const meta = dailyMeta(dailySeed(today));
  const yesterday = yesterdayJokers(today);
  const draftDay = (mode: DailyDraftMode): DailyDraftDay => {
    const offset = dailyOffset[mode];
    const key = offset ? localDayKey(new Date(Date.now() + offset * 864e5)) : today;
    return { ...dailyDraftDay(mode, key), ...(offset ? { testing: true } : {}) };
  };
  const allTime = (() => {
    const day = draftDay('alltime');
    const played = day.testing ? null : dailyDraftResult('alltime', today);
    const save = day.testing ? null : readDraftSaveSummary('daily'), kept = save?.day === today ? save : null;
    const inProgress = played ? null : kept;
    // the result stays open all day (`GameShell.tsx`): its season can wait till the evening
    const open = !played || DAILY_REPLAY_FOR_TESTING || !!kept;
    return { day, played, inProgress, open };
  })();
  const dailiesDone =
    (drawFive ? 1 : 0) + (['mini', 'alltime'] as DailyDraftMode[]).filter((m) => !draftDay(m).testing && dailyDraftResult(m, today)).length;
  const streak = currentStreak(today).current;
  const yesterdayKey = localDayKey(new Date(Date.now() - 864e5));
  const yesterdayAllTime = dailyDraftResult('alltime', yesterdayKey);
  const stampOn = new Date(`${allTime.day.day}T12:00:00`);
  const stampDay = stampOn.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  const stampDate = stampOn.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();
  const playModes = MODES.map((m) => ({ m, online: onlineFor(m.id) })).filter(({ m, online }) => (playOnline ? online : !m.online));
  const mainEvent = playModes.find(({ m }) => m.id === 'draft');
  const howBtn = (m: (typeof MODES)[number]) => (
    <button
      type="button"
      className="m2-q"
      onClick={() => {
        setHowToMode(m.id);
        setDialog('howto');
      }}
      aria-label={`How ${m.name} works`}
      title={`How ${m.name} works`}
    >
      ?
    </button>
  );
  const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const run = runUnderWay();
  const drawFiveStatus = drawFive?.game ? `✓ ${drawFive.game.you > drawFive.game.them ? 'beat' : 'lost to'} the ${drawFive.game.opponent}` : drawFive ? '✓ played' : `vs ${meta.opponent.short}`;
  const miniCell = (() => {
    const day = draftDay('mini');
    const played = day.testing ? null : dailyDraftResult('mini', today);
    const open = !played || DAILY_REPLAY_FOR_TESTING;
    return { day, played, open, line: played ? `✓ ${ordinal(played.place)} of ${played.field}` : day.testing ? `testing: ${dailyDayLabel(day.day)}` : day.title };
  })();
  if (first && film) return <FirstFilm onStill={onStill} onPlay={() => (filmSeen(), onFirst())} onSkip={() => (filmSeen(), setFilm(false))} />;
  return (
    <div className="nt">
      <div className="game solo">
        <main>
          <div className="m2 f3">
            {/* 2026-12-23, menu F3 (the user's pick): the name; your team, yesterday and the streak; settings */}
            <div className="m2-mast m2-bar f3-bar">
              <b>
                {BRAND.slice(0, 5)}
                <i>{BRAND.slice(5)}</i>
              </b>
              <span className="m2-icons">
                <button type="button" className="m2-ic m2-you f3-you" onClick={() => setDialog('you')} title={`${teamName}${account ? `, ${account.nickname}` : ''}`} aria-label="Your team and account">
                  <TeamLogo name={teamName} size={30} />
                  <span className="f3-you-t">
                    <span className="m2-you-name">{teamName}</span>
                    {xp > 0 && (
                      <span className="f3-xp">
                        Level {lv.level}
                        <i>
                          <i style={{ width: `${Math.round((100 * lv.into) / lv.next)}%` }} />
                        </i>
                      </span>
                    )}
                    {yesterdayAllTime && (
                      <small>
                        yesterday {ordinal(yesterdayAllTime.place)} of {yesterdayAllTime.field}
                      </small>
                    )}
                  </span>
                </button>
                {/* 2026-12-23 (Eryk): on a desktop the bar also shows your level and the XP to the next one */}
                {xp > 0 && (
                  <button type="button" className="f3-lvl" onClick={() => setDialog('you')} title={`${lv.into} / ${lv.next} XP`} aria-label={`Level ${lv.level}, ${lv.into} of ${lv.next} XP`}>
                    <span className="f3-lvl-top">
                      <strong>Level {lv.level}</strong>
                      <span>{levelTitle(lv.level)}</span>
                    </span>
                    <span className="f3-lvl-bar">
                      <i style={{ width: `${Math.round((100 * lv.into) / lv.next)}%` }} />
                    </span>
                    <span className="f3-lvl-xp">
                      {lv.into} / {lv.next} XP
                    </span>
                  </button>
                )}
                {/* 2026-12-23 (Eryk): the streak sits beside the level; on a desktop it shows at 0 too */}
                {streak > 0 && (
                  <span className="f3-streak" title={`Daily streak: ${streak} ${streak === 1 ? 'day' : 'days'}`}>
                    {Array.from({ length: 7 }, (_, i) => (
                      <i key={i} className={i < Math.min(7, streak) ? 'on' : undefined} />
                    ))}
                    <b>
                      {streak}-day streak
                    </b>
                  </span>
                )}
                <button type="button" className="m2-ic" onClick={() => setDialog('settings')} title="Settings" aria-label="Settings">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
                  </svg>
                </button>
              </span>
            </div>
            {sharedSeed !== null && (
              <div className="m2-resume">
                <span>A friend sent you a board for the All-Time Draft</span>
                <button type="button" onClick={() => onMode('draft')}>
                  Play it
                </button>
              </div>
            )}
            {savedDraft && !first && (
              <div className="m2-resume">
                <span>
                  <small>{savedDraft.season ? 'Season in progress' : 'Draft in progress'}</small>
                  <b>
                    {savedDraft.teamName}
                    {!savedDraft.season && `, ${savedDraft.humanPicks} of ${savedDraft.rosterSize} picks`}
                  </b>
                </span>
                <button type="button" onClick={onContinue}>
                  Continue
                </button>
              </div>
            )}
            <div className="f3-cols">
              {first && (
                <div className="f3-today">
                  <div className="f3-poster f3-first">
                    <span className="f3-k">Your first game</span>
                    <strong className="f3-t">Pick your first five</strong>
                    <p className="f3-rule">Every player is here at his best, from Bill Russell to Victor Wembanyama. Choose one of four at each position, then play a game.</p>
                    <div className="f3-foot">
                      <button type="button" className="f3-go" onClick={onFirst}>
                        Play
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {!first && <div className="f3-today" id="f3-today">
                <div className="f3-h">
                  <span>Today</span>
                  <small>
                    {/* the head of a phone has no room for the streak beside a team's name */}
                    {streak > 0 && <em>{streak}-day streak, </em>}
                    {dailiesDone > 0 && <span>{dailiesDone} of 3 done, </span>}new in {untilTomorrow()}
                  </small>
                </div>
                {/* the day's poster: the stamp, the rule, the cap and the button */}
                <div className={`f3-poster${allTime.played ? ' done' : ''}`}>
                  <div className="f3-stamp" aria-hidden>
                    <span>Daily No.</span>
                    <b>{dailyNo(allTime.day.day)}</b>
                    <small>
                      <span className="f3-wd">{stampDay}, </span>
                      {stampDate}
                    </small>
                  </div>
                  <span className="f3-k">All-Time daily{allTime.day.testing ? `, testing ${dailyDayLabel(allTime.day.day)}` : ''}</span>
                  <strong className="f3-t">{allTime.day.title.replace(/\.$/, '')}</strong>
                  <p className="f3-rule">{allTime.played ? `Tomorrow: ${dayTitle('alltime', tomorrowKey())}` : allTime.day.ruleLine}.</p>
                  <div className="f3-foot">
                    <span className="f3-facts">
                      {allTime.day.cap} <i>caps</i> 10 <i>rounds</i>
                    </span>
                    <button type="button" className="f3-go" onClick={() => allTime.open && onDailyDraft(allTime.day)} disabled={!allTime.open}>
                      {allTime.played ? `✓ ${ordinal(allTime.played.place)} of ${allTime.played.field}` : allTime.inProgress ? `Continue, ${allTime.inProgress.humanPicks} of ${allTime.inProgress.rosterSize}` : 'Play the daily'}
                    </button>
                  </div>
                </div>
                <div className="f3-also">
                  <button type="button" className={drawFive ? 'done' : undefined} onClick={onDailyDrawFive}>
                    <span>
                      <small>Draw Five daily</small>
                      <b>{drawFiveStatus}</b>
                    </span>
                    <em>{drawFive ? 'See' : 'Play'}</em>
                  </button>
                  <button type="button" className={miniCell.played ? 'done' : undefined} onClick={() => miniCell.open && onDailyDraft(miniCell.day)} disabled={!miniCell.open}>
                    <span>
                      <small>Mini daily</small>
                      <b>{miniCell.line}</b>
                    </span>
                    <em>{miniCell.played ? '' : 'Play'}</em>
                  </button>
                  {league && (
                    <button type="button" className="f3-day" onClick={() => setCrewView({ at: 'table', code: league.code })}>
                      <span>
                        <small>{league.name}, this week</small>
                        <b>{standing(league)}</b>
                      </span>
                      <em>{league.men.length < 2 ? 'Invite' : 'Table'}</em>
                    </button>
                  )}
                  {tonight && (
                    <button type="button" className="f3-day" onClick={() => setNight(tonight)}>
                      <span>
                        <small>On this day in {tonight[3]}</small>
                        <b>
                          {tonight[1]}, {tonight[2]}
                        </b>
                      </span>
                      <em>His card</em>
                    </button>
                  )}
                </div>
              </div>}
              <div className="f3-play" id="f3-play">
                <div className="f3-h">
                  <span>{first ? 'Then' : 'Play'}</span>
                  {hasOnline && !first && (
                    <span className="m2-sw" role="group" aria-label="Solo or online">
                      <button type="button" aria-pressed={!playOnline} onClick={() => setOnline(false)}>
                        Solo
                      </button>
                      <button type="button" aria-pressed={playOnline} onClick={() => setOnline(true)}>
                        Online
                      </button>
                    </span>
                  )}
                </div>
                {/* the main event first, compact; the other modes as rows under it */}
                {mainEvent && (
                  <div className="f3-main">
                    <b>{mainEvent.m.name}</b>
                    <span className="f3-meta">{playOnline ? 'Up to 8 GMs online, ten rounds, then a season' : '16 GMs, ten rounds, then a season'}</span>
                    {!playOnline && !first && (
                      <span className="f3-lg">
                        <b>{leagueAt(stand.league).name}</b>
                        <LeagueBar stand={stand} />
                      </span>
                    )}
                    <div className="f3-main-go">
                      <button type="button" className={`f3-start${first ? ' line' : ''}`} onClick={() => (playOnline && mainEvent.online ? mainEvent.online() : onMode('draft'))}>
                        Start a draft
                      </button>
                      {howBtn(mainEvent.m)}
                      {!playOnline && files > 0 && (
                        <button type="button" className="lk-inline" onClick={() => setDialog('scouts')}>
                          Scouting files, {files} of {FRANCHISES.length}
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <ol className="f3-modes">
                  {playModes
                    .filter(({ m }) => m.id !== 'draft' && !(first && m.id === 'bestfive'))
                    .map(({ m, online }) => (
                      <li key={m.id}>
                        <button type="button" className="f3-row" onClick={() => (playOnline && online ? online() : onMode(m.id))}>
                          <span className="f3-big">{MODE_BIG[m.id]}</span>
                          <span className="f3-row-t">
                            <b>{m.name}</b>
                            <small>{m.id === 'run' && run ? run : m.line}</small>
                          </span>
                          <span className={m.id === 'run' && run ? 'f3-on' : 'f3-arr'} aria-hidden={!(m.id === 'run' && run)}>
                            {m.id === 'run' && run ? 'Continue' : '→'}
                          </span>
                        </button>
                        {howBtn(m)}
                      </li>
                    ))}
                  {(!first || FULL_COLLECTION_FOR_PREVIEW) && (
                    <li>
                      <button type="button" className="f3-row" onClick={() => openCollection()}>
                        <span className="f3-big">{owned}</span>
                        <span className="f3-row-t">
                          <b>The Collection</b>
                          <small>{owned ? `of ${COLLECTION_SIZE.toLocaleString('en-US')} cards are yours` : 'Every player you draft stays here'}</small>
                        </span>
                        <span className="f3-arr" aria-hidden>
                          →
                        </span>
                      </button>
                    </li>
                  )}
                  {!first && leagues?.length === 0 && (
                    <li>
                      <button type="button" className="f3-row" onClick={() => setCrewView({ at: 'new' })}>
                        <span className="f3-big">20</span>
                        <span className="f3-row-t">
                          <b>League with friends</b>
                          <small>The same three dailies for all of you, one table</small>
                        </span>
                        <span className="f3-arr" aria-hidden>
                          →
                        </span>
                      </button>
                    </li>
                  )}
                  {first && (
                    <li>
                      <button type="button" className="f3-row" onClick={() => (window.scrollTo({ top: 0 }), firstGameOver(), setFresh(false))}>
                        <span className="f3-big">3</span>
                        <span className="f3-row-t">
                          <b>Daily games</b>
                          <small>{hasOnline ? 'The same three for everyone today, and games with friends' : 'The same three for everyone today'}</small>
                        </span>
                        <span className="f3-arr" aria-hidden>
                          →
                        </span>
                      </button>
                    </li>
                  )}
                </ol>
                {/* 2026-12-01: the legal pages and contact (static pages next to the app), and the
                    line that keeps the game clear of any claim to the league's name */}
                <p className="m2-legal f3-legal">
                  <a href={`${import.meta.env.BASE_URL}privacy.html`}>Privacy</a>
                  <span aria-hidden>, </span>
                  <a href={`${import.meta.env.BASE_URL}terms.html`}>Terms</a>
                  <span aria-hidden>, </span>
                  <a href="mailto:hello@primeball.app">hello@primeball.app</a>
                  <br />
                  Not affiliated with or endorsed by the NBA or its teams.
                </p>
              </div>
            </div>
            {onlineEnabled && !first && <Ranks version={synced} onShown={setRanked} />}
            {/* the notes under both columns, so the poster and the modes end level (the user, 2026-12-23) */}
            <div className="f3-notes">
            {yesterday.length > 0 && !first && (
              <p className="m2-note">
                Yesterday’s {yesterday.length > 1 ? 'Jokers' : 'Joker'}:{' '}
                {yesterday.map((j, i) => (
                  <span key={j.slot}>
                    {i > 0 && ', '}
                    <b>{j.name}</b>, {j.legend ? 'a legend' : 'a scrub'}
                  </span>
                ))}
              </p>
            )}
            {/* 2026-12-22 (UX review): the testing reroll only with the testing tools on (`?test=1`), not for every player. */}
            {DAILY_REPLAY_FOR_TESTING && AUTO_FINISH_FOR_TESTING && (
              <p className="m2-note">
                Testing, reroll the day:{' '}
                {(['mini', 'alltime'] as const).map((m, i) => (
                  <span key={m}>
                    {i > 0 && ', '}
                    <button type="button" className="lk-inline" onClick={() => onReroll(m, 1 + Math.floor(Math.random() * 365))}>
                      {m === 'mini' ? 'Mini' : 'All-Time'}
                    </button>
                    {dailyOffset[m] !== 0 && (
                      <>
                        {' '}
                        (
                        <button type="button" className="lk-inline" onClick={() => onReroll(m, 0)}>
                          today
                        </button>
                        )
                      </>
                    )}
                  </span>
                ))}
              </p>
            )}
            <AccountBar menu quiet onSynced={() => setSynced((n) => n + 1)} />
            </div>
            {/* the phone's tab bar (menu F3 phone) */}
            <nav className="f3-tabs" aria-label="Menu">
              <button type="button" className={here === 'home' ? 'on' : undefined} aria-current={here === 'home' || undefined} onClick={() => { setTab('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                Home
              </button>
              {!first && (
                <button type="button" className={here === 'daily' ? 'on' : undefined} aria-current={here === 'daily' || undefined} onClick={() => { setTab('daily'); goTo('f3-today'); }}>
                  Daily
                </button>
              )}
              <button type="button" className={here === 'play' ? 'on' : undefined} aria-current={here === 'play' || undefined} onClick={() => { setTab('play'); goTo('f3-play'); }}>
                Play
              </button>
              {ranked && (
                <button type="button" className={here === 'ranks' ? 'on' : undefined} aria-current={here === 'ranks' || undefined} onClick={() => { setTab('ranks'); goTo('ranks'); }}>
                  Ranks
                </button>
              )}
              <button type="button" className={here === 'you' ? 'on' : undefined} aria-current={here === 'you' || undefined} onClick={() => setDialog('you')}>
                You
              </button>
            </nav>
            {dataStatus}
            {/* 2026-12-04 (Eryk): How to play and Settings left the footer — each mode has its "?", the gear is up top */}
            {(onLiveTest || AS_NEW_FOR_TESTING) && (
              <div className="m2-foot">
                {onBestAi && (
                  <button type="button" onClick={onBestAi}>
                    Draft against the best AI (testing)
                  </button>
                )}
                {onLiveTest && (
                  <button type="button" onClick={onLiveTest}>
                    Live game bench (testing)
                  </button>
                )}
                {AS_NEW_FOR_TESTING && !first && (
                  <button type="button" onClick={() => (asNewcomer(), untell(), window.scrollTo({ top: 0 }), setFilm(true), setFresh(true))}>
                    See it as a new player (testing)
                  </button>
                )}
                {LEAGUES_FOR_PREVIEW && !first && (
                  <button type="button" onClick={() => setCrewView({ at: 'join', code: 'FRIEND' })}>
                    Open a friend’s league link (testing)
                  </button>
                )}
              </div>
            )}
          </div>
        </main>
      </div>
      {dialog === 'you' && (
        <Dialog title="You" small className="m2-you" onClose={() => setDialog(null)}>
          <CrestEditor teamName={teamName} onTeamName={onTeamName} onRandomTeam={onTeamReroll} />
          <AccountBar menu passive />
        </Dialog>
      )}
      {dialog === 'scouts' && <ScoutRoom onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <NightSettings onClose={() => setDialog(null)} />}
      {dialog === 'howto' && (
        <Dialog title="How to play" onClose={() => setDialog(null)}>
          <div className="sw2 howto-tabs">
            {MODES.map((m) => (
              <button key={m.id} type="button" className={howToMode === m.id ? 'on' : undefined} onClick={() => setHowToMode(m.id)}>
                {m.name}
              </button>
            ))}
          </div>
          <ol className="rules">
            {howTo[howToMode].map((r, i) => (
              <li key={r.title}>
                <span>{i + 1}</span>
                <div>
                  <b>{r.title}</b>
                  <p>{r.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <Btn onClick={() => setDialog(null)}>Got it</Btn>
        </Dialog>
      )}
      {night && Day && <Day.Card night={night} day={new Date().toLocaleDateString('sv-SE')} onClose={() => setNight(null)} />}
      {crewView && (
        <CrewDialog
          view={crewView}
          account={account}
          next={
            !drawFive
              ? { name: 'Draw Five', play: onDailyDrawFive }
              : !miniCell.played
                ? { name: 'the Mini daily', play: () => onDailyDraft(miniCell.day) }
                : !allTime.played
                  ? { name: 'the All-Time daily', play: () => onDailyDraft(allTime.day) }
                  : null
          }
          onView={(v) => {
            // who came by a friend's link finds the three dailies on the menu
            if (crewView.at === 'join') setFresh(false);
            setCrewView(v);
          }}
          onClose={() => setCrewView(null)}
        />
      )}
      {confirm}
    </div>
  );
}

