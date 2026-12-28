import { AUTO_FINISH_FOR_TESTING } from '../components/testingFlags';
import { useEffect, useState, type ReactNode } from 'react';
import { BRAND } from '../brand';
import { DAILY_REPLAY_FOR_TESTING, currentStreak, dailyEntry, dailySeed, localDayKey, untilTomorrow, yesterdayJokers } from '../components/dailyProgress';
import { dailyMeta } from '../engine/dailyMeta';
import { dailyDayLabel, dailyDraftDay, type DailyDraftDay, type DailyDraftMode, type DailyRule } from '../dailyDraftDay';
import { dailyDraftResult, ordinal } from '../components/dailyDraftProgress';
import { readDraftSaveSummary, type DraftSaveSummary } from '../draftSaveSummary';
import { Btn, Dialog } from './frame';
import { NightSettings } from './Dialogs';
import { CrestEditor } from './CrestEditor';
import { TeamLogo } from '../components/TeamLogo';
import { AccountBar } from '../components/AccountBar';
import { useAccount } from '../online/account';
import { careerStats, levelOf, myStand } from '../online/career';
import { onlineEnabled } from '../online/supabase';
import { FRANCHISES } from '../data/franchises';
import { leagueAt } from '../engine/leagues';
import { scoutFiles } from '../online/scouting';
import { LeagueBar } from './Leagues';
import { Ranks } from './Ranks';
import { ScoutRoom } from './Scout';
import { levelTitle } from '../online/careerPoints';

export type MenuMode = 'bestfive' | 'run' | 'quickfive' | 'draft' | 'duel';

/** `online`: only against people (the Duel since 2026-12-25, the user: "Duel zostaw jako tryb multiplayer"). */
const MODES: { id: MenuMode; name: string; line: string; time: string; online?: boolean }[] = [
  { id: 'bestfive', name: 'Draw Five', line: 'Five cards. One cap. Beat the Machine.', time: '5 min' },
  { id: 'run', name: 'The Run', line: 'Eight men, three rounds, a boss at the end of each.', time: '15 min' },
  { id: 'quickfive', name: 'Mini Draft', line: 'Sixteen GMs. Five rounds. No mercy.', time: '8 min' },
  { id: 'draft', name: 'All-Time Draft', line: 'Ten rounds, a season, a ring.', time: '30 min' },
  { id: 'duel', name: 'Duel', line: 'One on one. Ten picks, one cap, one game.', time: '5 min', online: true },
];

/** The day's number on the stamp: the dailies started with the new menu, 2026-11-13. */
const DAILY_NO_FROM = Date.UTC(2026, 10, 13);
function dailyNo(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.max(1, Math.round((Date.UTC(y, m - 1, d) - DAILY_NO_FROM) / 864e5) + 1);
}

/** "The room on today's rule" (menu F3): two of the desk's voices on the day's rule, one for it,
 * one against. Written here, light, so the menu still imports no engine. */
const ROOM: Record<DailyRule['kind'], [string, string, number, string][]> = {
  stars: [
    ['Lex Superteam', 'SU', 300, 'One superstar? Real GMs draft two and pray nobody checks.'],
    ['Mattia Sosini', 'SO', 200, 'One star and four who defend. That is a title team, Lex.'],
  ],
  team: [
    ['Igor Bannerman', 'BN', 130, 'Take a franchise out and half the history books go with it.'],
    ['Natalie Novacka', 'NN', 350, 'Good. Nobody gets the bargain everyone already knows.'],
  ],
  era: [
    ['Jacob Binash', 'BI', 330, 'A whole decade off the board? There go my favourite players.'],
    ['Mattia Sosini', 'SO', 200, 'Then draft the ones who would play today. Easy.'],
  ],
  theme: [
    ['Bart Moonbat', 'MB', 55, 'Themes are a trap. Draft the best player and dare the rule.'],
    ['Jake Onoffsky', 'ON', 215, 'Read the rule twice. The value is in who it lets in late.'],
  ],
  mates: [
    ['Mikhail Prabuckov', 'PR', 275, 'Somebody had to pass him the ball. Draft those guys.'],
    ['Mark Rotation', 'RO', 260, 'Teammates means depth. The bench wins this one.'],
  ],
  open: [
    ['Bart Moonbat', 'MB', 55, 'No rules today. So no excuses either.'],
    ['Natalie Novacka', 'NN', 350, 'Open day. The cap is the only rule, and it still bites.'],
  ],
};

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
  onFriends,
  onDuel,
  onAllTimeOnline,
}: {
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
}) {
  const [synced, setSynced] = useState(0);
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
  const [howToMode, setHowToMode] = useState<MenuMode>('bestfive');
  const today = localDayKey();
  const { account } = useAccount();
  const onlineFor = (id: MenuMode) => (id === 'quickfive' ? onFriends : id === 'draft' ? onAllTimeOnline : id === 'duel' ? onDuel : undefined);
  const hasOnline = MODES.some((m) => onlineFor(m.id));
  const [playOnline, setPlayOnline] = useState(() => {
    try {
      return localStorage.getItem('primeball.online.v1') === '1';
    } catch {
      return false;
    }
  });
  const setOnline = (on: boolean) => {
    setPlayOnline(on);
    try {
      localStorage.setItem('primeball.online.v1', on ? '1' : '0');
    } catch {
      /* this visit only */
    }
  };
  const drawFive = dailyEntry(today);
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
    const saved = !played && !day.testing ? readDraftSaveSummary('daily') : null;
    const inProgress = saved?.day === today ? saved : null;
    const open = !played || DAILY_REPLAY_FOR_TESTING;
    return { day, played, inProgress, open };
  })();
  const dailiesDone =
    (drawFive && !DAILY_REPLAY_FOR_TESTING ? 1 : 0) + (['mini', 'alltime'] as DailyDraftMode[]).filter((m) => !draftDay(m).testing && dailyDraftResult(m, today)).length;
  const streak = currentStreak(today).current;
  const yesterdayKey = localDayKey(new Date(Date.now() - 864e5));
  const yesterdayAllTime = dailyDraftResult('alltime', yesterdayKey);
  const room = ROOM[allTime.day.rule.kind] ?? ROOM.open;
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
  const drawFiveStatus = drawFive?.game ? `✓ ${drawFive.game.you > drawFive.game.them ? 'beat' : 'lost to'} the ${drawFive.game.opponent}` : drawFive ? '✓ played' : `vs ${meta.opponent.short}`;
  const miniCell = (() => {
    const day = draftDay('mini');
    const played = day.testing ? null : dailyDraftResult('mini', today);
    const open = !played || DAILY_REPLAY_FOR_TESTING;
    return { day, played, open, line: played ? `✓ ${ordinal(played.place)} of ${played.field}` : day.testing ? `testing: ${dailyDayLabel(day.day)}` : day.title };
  })();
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
                <button type="button" className="m2-ic m2-you f3-you" onClick={() => setDialog('you')} title={`${teamName}${account ? ` · ${account.nickname}` : ''}`} aria-label="Your team and account">
                  <TeamLogo name={teamName} size={30} />
                  <span className="f3-you-t">
                    <span className="m2-you-name">{teamName}</span>
                    {yesterdayAllTime && (
                      <small>
                        yesterday {ordinal(yesterdayAllTime.place)} of {yesterdayAllTime.field}
                      </small>
                    )}
                  </span>
                </button>
                {/* 2026-12-23 (Eryk): on a desktop the bar also shows your level and the XP to the next one */}
                {(() => {
                  const lv = levelOf(careerStats().xp);
                  return (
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
                  );
                })()}
                {/* 2026-12-23 (Eryk): the streak sits beside the level; on a desktop it shows at 0 too */}
                {(
                  <span className={`f3-streak${streak > 0 ? '' : ' zero'}`} title={`Daily streak: ${streak} ${streak === 1 ? 'day' : 'days'}`}>
                    {Array.from({ length: 7 }, (_, i) => (
                      <i key={i} className={i < Math.min(7, streak) ? 'on' : undefined} />
                    ))}
                    <b>
                      {streak} {streak === 1 ? 'day' : 'days'} streak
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
                <span>Duel loaded: the All-Time Draft opens on a friend’s board</span>
                <button type="button" onClick={() => onMode('draft')}>
                  Play it →
                </button>
              </div>
            )}
            {savedDraft && (
              <div className="m2-resume">
                <span>
                  <small>{savedDraft.season ? 'Season in progress' : 'Draft in progress'}</small>
                  <b>
                    {savedDraft.teamName}
                    {!savedDraft.season && ` · ${savedDraft.humanPicks} of ${savedDraft.rosterSize} picks`}
                  </b>
                </span>
                <button type="button" onClick={onContinue}>
                  Continue →
                </button>
              </div>
            )}
            <div className="f3-cols">
              <div className="f3-today" id="f3-today">
                <div className="f3-h">
                  <span>Today</span>
                  <small>
                    {dailiesDone} of 3 · new in {untilTomorrow()}
                  </small>
                </div>
                {/* the day's poster: the stamp, the rule, the room on it, the cap and Tip off */}
                <div className={`f3-poster${allTime.played ? ' done' : ''}`}>
                  <div className="f3-stamp" aria-hidden>
                    <span>Daily No.</span>
                    <b>{dailyNo(allTime.day.day)}</b>
                    <small>
                      <span className="f3-wd">{stampDay} · </span>
                      {stampDate}
                    </small>
                  </div>
                  <span className="f3-k">1 of 3 · All-Time daily{allTime.day.testing ? ` · testing ${dailyDayLabel(allTime.day.day)}` : ''}</span>
                  <strong className="f3-t">{allTime.day.title.endsWith('.') ? allTime.day.title : `${allTime.day.title}.`}</strong>
                  <p className="f3-rule">{allTime.day.ruleLine}.</p>
                  <div className="f3-room">
                    <span className="f3-room-k">The room on today’s rule</span>
                    {room.map(([name, mono, hue, line]) => (
                      <p key={name}>
                        <i style={{ background: `hsl(${hue} 40% 38%)` }}>{mono}</i>
                        <span>
                          <b>{name}</b> {line}
                        </span>
                      </p>
                    ))}
                  </div>
                  <div className="f3-foot">
                    <span className="f3-facts">
                      {allTime.day.cap} <i>caps</i> · 10 <i>rds</i>
                    </span>
                    <button type="button" className="f3-go" onClick={() => allTime.open && onDailyDraft(allTime.day)} disabled={!allTime.open}>
                      {allTime.played ? `✓ ${ordinal(allTime.played.place)} of ${allTime.played.field}` : allTime.inProgress ? `Continue · ${allTime.inProgress.humanPicks}/${allTime.inProgress.rosterSize}` : 'Tip off →'}
                    </button>
                  </div>
                </div>
                <div className="f3-also">
                  <button type="button" className={drawFive && !DAILY_REPLAY_FOR_TESTING ? 'done' : undefined} onClick={onDailyDrawFive}>
                    <span>
                      <small>2 of 3 · Draw Five daily</small>
                      <b>{drawFiveStatus}</b>
                    </span>
                    <em>{drawFive && !DAILY_REPLAY_FOR_TESTING ? 'See →' : 'Play →'}</em>
                  </button>
                  <button type="button" className={miniCell.played ? 'done' : undefined} onClick={() => miniCell.open && onDailyDraft(miniCell.day)} disabled={!miniCell.open}>
                    <span>
                      <small>3 of 3 · Mini daily</small>
                      <b>{miniCell.line}</b>
                    </span>
                    <em>{miniCell.played ? '' : 'Play →'}</em>
                  </button>
                </div>
              </div>
              <div className="f3-play" id="f3-play">
                <div className="f3-h">
                  <span>Play</span>
                  {hasOnline && (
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
                    <small>The main event</small>
                    <b>{mainEvent.m.name}</b>
                    <span className="f3-meta">{playOnline ? 'Up to 8 GMs online · 10 rounds · a season' : '16 GMs · 10 rounds · a season'}</span>
                    {!playOnline && (
                      <span className="f3-lg">
                        <b>League {stand.league} · {leagueAt(stand.league).name}</b>
                        <LeagueBar stand={stand} />
                      </span>
                    )}
                    <div className="f3-main-go">
                      <button type="button" className="f3-start" onClick={() => (playOnline && mainEvent.online ? mainEvent.online() : onMode('draft'))}>
                        Start a draft →
                      </button>
                      {howBtn(mainEvent.m)}
                      {!playOnline && (
                        <button type="button" className="lk-inline" onClick={() => setDialog('scouts')}>
                          Scouting files {Object.keys(scoutFiles()).length}/{FRANCHISES.length}
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <ol className="f3-modes">
                  {playModes
                    .filter(({ m }) => m.id !== 'draft')
                    .map(({ m, online }) => (
                      <li key={m.id}>
                        <button type="button" className="f3-row" onClick={() => (playOnline && online ? online() : onMode(m.id))}>
                          <span className="f3-big">{MODE_BIG[m.id]}</span>
                          <span className="f3-row-t">
                            <b>{m.name}</b>
                            <small>{m.line}</small>
                          </span>
                          <span className="f3-arr" aria-hidden>
                            →
                          </span>
                        </button>
                        {howBtn(m)}
                      </li>
                    ))}
                </ol>
                {/* 2026-12-01: the legal pages and contact (static pages next to the app), and the
                    line that keeps the game clear of any claim to the league's name */}
                <p className="m2-legal f3-legal">
                  <a href={`${import.meta.env.BASE_URL}privacy.html`}>Privacy</a>
                  <span aria-hidden> · </span>
                  <a href={`${import.meta.env.BASE_URL}terms.html`}>Terms</a>
                  <span aria-hidden> · </span>
                  <a href="mailto:hello@primeball.app">hello@primeball.app</a>
                  <br />
                  Not affiliated with or endorsed by the NBA or its teams.
                </p>
              </div>
            </div>
            {onlineEnabled && <Ranks version={synced} onShown={setRanked} />}
            {/* the notes under both columns, so the poster and the modes end level (the user, 2026-12-23) */}
            <div className="f3-notes">
            {yesterday.length > 0 && (
              <p className="m2-note">
                Yesterday’s {yesterday.length > 1 ? 'Jokers' : 'Joker'}:{' '}
                {yesterday.map((j, i) => (
                  <span key={j.slot}>
                    {i > 0 && ' · '}
                    <b>{j.name}</b>, {j.legend ? 'a legend' : 'a scrub'}
                  </span>
                ))}
              </p>
            )}
            {/* 2026-12-22 (UX review): the testing reroll only with the testing tools on (`?test=1`), not for every player. */}
            {DAILY_REPLAY_FOR_TESTING && AUTO_FINISH_FOR_TESTING && (
              <p className="m2-note">
                Testing · reroll the day:{' '}
                {(['mini', 'alltime'] as const).map((m, i) => (
                  <span key={m}>
                    {i > 0 && ' · '}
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
              <button type="button" className={tab === 'home' ? 'on' : undefined} aria-current={tab === 'home' || undefined} onClick={() => { setTab('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                Home
              </button>
              <button type="button" className={tab === 'daily' ? 'on' : undefined} aria-current={tab === 'daily' || undefined} onClick={() => { setTab('daily'); goTo('f3-today'); }}>
                Daily
              </button>
              <button type="button" className={tab === 'play' ? 'on' : undefined} aria-current={tab === 'play' || undefined} onClick={() => { setTab('play'); goTo('f3-play'); }}>
                Play
              </button>
              {ranked && (
                <button type="button" className={tab === 'ranks' ? 'on' : undefined} aria-current={tab === 'ranks' || undefined} onClick={() => { setTab('ranks'); goTo('ranks'); }}>
                  Ranks
                </button>
              )}
              <button type="button" onClick={() => setDialog('you')}>
                You
              </button>
            </nav>
            {dataStatus}
            {/* 2026-12-04 (Eryk): How to play and Settings left the footer — each mode has its "?", the gear is up top */}
            {onLiveTest && (
              <div className="m2-foot">
                <button type="button" onClick={onLiveTest}>
                  Live game bench (testing)
                </button>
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
      {confirm}
    </div>
  );
}

