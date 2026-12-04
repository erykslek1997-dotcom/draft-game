import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BRAND } from '../brand';
import { DAILY_REPLAY_FOR_TESTING, dailyEntry, dailySeed, localDayKey, yesterdayJokers } from '../components/dailyProgress';
import { dailyMeta } from '../engine/dailyMeta';
import { dailyDayLabel, dailyDraftDay, type DailyDraftDay, type DailyDraftMode } from '../dailyDraftDay';
import { dailyDraftResult, ordinal } from '../components/dailyDraftProgress';
import { readDraftSaveSummary, type DraftSaveSummary } from '../draftSaveSummary';
import { Btn, Dialog } from './frame';
import { NightSettings } from './Dialogs';
import { LeagueMark, franchiseCode } from './league';
import { AccountBar } from '../components/AccountBar';
import { useAccount } from '../online/account';
import { headshotUrl } from '../data/headshots';

export type MenuMode = 'bestfive' | 'quickfive' | 'draft' | 'duel';

const MODES: { id: MenuMode; name: string; line: string; time: string }[] = [
  { id: 'bestfive', name: 'Draw Five', line: 'Five cards. One cap. Beat the AI.', time: '5 min' },
  { id: 'quickfive', name: 'Mini Draft', line: 'Sixteen GMs. Five rounds. No mercy.', time: '8 min' },
  { id: 'draft', name: 'All-Time Draft', line: 'Nine rounds, a season, a ring.', time: '30 min' },
  { id: 'duel', name: 'Duel', line: 'One on one. Ten picks, one cap, one game.', time: '5 min' },
];

/** Each mode's mark (2026-12-03, "ikony wyglądają na generyczne"): drawn for the game, worn like the
 * reels' print. Draw Five a fan of five cards, the drafts a board with picks crossed off (the Mini a
 * small one), the Duel two jerseys face to face. */
const JERSEY = 'M6 0h3a3 3 0 0 0 6 0h3l1 6 3 3v15H2V9l3-3z';
/** A draft board: `cols`×`rows` cells, the picks before `mine` crossed off, `mine` in gold. */
function board(cols: number, rows: number, w: number, h: number, mine: number): ReactNode {
  const gap = 2;
  const x0 = 22 - (cols * (w + gap) - gap) / 2;
  const y0 = 18 - (rows * (h + gap) - gap) / 2;
  return (
    <g>
      {Array.from({ length: rows * cols }, (_, k) => {
        const x = x0 + (k % cols) * (w + gap);
        const y = y0 + Math.floor(k / cols) * (h + gap);
        if (k === mine) return <rect key={k} x={x} y={y} width={w} height={h} fill="var(--gold)" />;
        return (
          <g key={k}>
            <rect x={x} y={y} width={w} height={h} fill="none" stroke="var(--ink)" strokeWidth="1.1" />
            {k < mine && <path d={`M${x + 1} ${y + 1}l${w - 2} ${h - 2}m0 ${2 - h}l${2 - w} ${h - 2}`} stroke="var(--ink2)" strokeWidth="1" />}
          </g>
        );
      })}
    </g>
  );
}

function ModeMark({ id }: { id: MenuMode }) {
  const ink = 'var(--bg)';
  let art: ReactNode;
  if (id === 'bestfive')
    art = (
      <g stroke={ink} strokeWidth="1.2">
        {[-32, -16, 0, 16, 32].map((r, i) => (
          <rect key={r} x="15.5" y="4" width="13" height="19" rx="1.5" fill={i === 4 ? 'var(--gold)' : 'var(--ink)'} transform={`rotate(${r} 22 30)`} />
        ))}
      </g>
    );
  // 2026-12-03 (Eryk): both drafts are a board; the All-Time one full, the Mini one small
  else if (id === 'draft') art = board(5, 4, 4.4, 3.6, 13);
  else if (id === 'quickfive') art = board(3, 2, 10, 10, 4);
  else
    art = (
      <g strokeLinejoin="round">
        <path d={JERSEY} transform="translate(3 8) scale(.8)" fill="var(--ink)" />
        <path d={JERSEY} transform="translate(41 8) scale(-.8 .8)" fill="var(--gold)" />
        <path d="M20 17h4" stroke="var(--red)" strokeWidth="2" />
      </g>
    );
  return (
    <span className="m2-mk" aria-hidden>
      <svg width="44" height="36" viewBox="0 0 44 36" style={{ filter: 'url(#pb-worn)', overflow: 'visible' }}>
        {art}
      </svg>
    </span>
  );
}


/** The Today card's picture: the day's player on a "teammates of" day, else a big word for the rule. */
function TodayArt({ day }: { day: DailyDraftDay }) {
  const r = day.rule;
  if (r.kind === 'mates') {
    const src = headshotUrl(r.hub);
    if (src)
      return (
        <span className="m2-hero-ph" aria-hidden>
          <img src={src} alt="" />
        </span>
      );
  }
  const word = r.kind === 'team' ? r.code : r.kind === 'era' ? `’${String(r.decade).slice(2)}s` : r.kind === 'stars' ? `${r.max}★` : r.kind === 'open' ? 'Open' : null;
  return word ? (
    <span className="m2-hero-word" aria-hidden>
      {word}
    </span>
  ) : null;
}

/**
 * 2026-12-04 (Eryk: "animacja z naszych inspo", prototype): a wire sphere turning slowly behind the
 * Today card, one tilted orbit and a dot riding it, in front of the sphere and then behind it. Drawn
 * in code (the Outer Rhythm / 70s league line inspirations); still for prefers-reduced-motion.
 */
function HeroOrbit() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const mer = Array.from(svg.querySelectorAll<SVGEllipseElement>('.mer'));
    const front = svg.querySelector<SVGCircleElement>('.dot-f')!;
    const back = svg.querySelector<SVGCircleElement>('.dot-b')!;
    const R = 46, OX = 78, OY = 22, TILT = (-16 * Math.PI) / 180;
    const draw = (t: number) => {
      const spin = (t / 22000) * Math.PI * 2;
      mer.forEach((e, i) => e.setAttribute('rx', String(Math.abs(R * Math.sin(spin + (i * Math.PI) / mer.length)))));
      const a = (t / 9000) * Math.PI * 2;
      const x0 = OX * Math.cos(a), y0 = OY * Math.sin(a);
      const x = x0 * Math.cos(TILT) - y0 * Math.sin(TILT), y = x0 * Math.sin(TILT) + y0 * Math.cos(TILT);
      const inFront = Math.sin(a) > 0 || Math.hypot(x, y) > R;
      for (const d of [front, back]) {
        d.setAttribute('cx', String(x));
        d.setAttribute('cy', String(y));
      }
      front.style.opacity = inFront ? '1' : '0';
      back.style.opacity = inFront ? '0' : '1';
    };
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (still) return void draw(3000);
    let id = 0;
    const loop = (t: number) => {
      draw(t);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
  const R = 46;
  return (
    <svg ref={ref} className="m2-orbit" viewBox="-100 -70 200 140" aria-hidden>
      <g transform="rotate(-16)">
        {/* the far half of the orbit, then the sphere over it, then the near half */}
        <path d="M -78 0 A 78 22 0 0 1 78 0" className="orb back" />
      </g>
      <circle className="dot-b" r="4.5" />
      <g transform="rotate(14)">
        <circle r={R} className="ball" />
        {[-0.5, 0, 0.5].map((k) => (
          <ellipse key={k} cx="0" cy={k * R} rx={Math.sqrt(1 - k * k) * R} ry={Math.sqrt(1 - k * k) * R * 0.22} className="par" />
        ))}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <ellipse key={i} cx="0" cy="0" rx={R} ry={R} className="mer" />
        ))}
      </g>
      <g transform="rotate(-16)">
        <path d="M -78 0 A 78 22 0 0 1 78 0" className="orb" transform="scale(1 -1)" />
      </g>
      <circle className="dot-f" r="4.5" />
    </svg>
  );
}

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
  const [, setSynced] = useState(0);
  const [dialog, setDialog] = useState<'settings' | 'howto' | 'you' | null>(null);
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
  const draftCell = (mode: DailyDraftMode, label: string) => {
    const day = draftDay(mode);
    const played = day.testing ? null : dailyDraftResult(mode, today);
    const saved = mode !== 'mini' && !played && !day.testing ? readDraftSaveSummary(mode === 'bomb' ? 'bomb' : 'daily') : null;
    const inProgress = saved?.day === today ? saved : null;
    const open = !played || DAILY_REPLAY_FOR_TESTING;
    return (
      <button key={mode} type="button" className={`m2-d${played ? ' done' : ''}`} onClick={() => open && onDailyDraft(day)} disabled={!open}>
        <ModeMark id="quickfive" />
        <b>{label}</b>
        <span>
          {played
            ? `✓ ${ordinal(played.place)} of ${played.field}`
            : inProgress
              ? `continue · ${inProgress.humanPicks}/${inProgress.rosterSize}`
              : day.testing
                ? `testing: ${dailyDayLabel(day.day)}`
                : mode === 'bomb' && day.bomb
                  ? `round ${day.bomb.round}`
                  : day.title}
        </span>
      </button>
    );
  };
  const hero = (() => {
    const day = draftDay('alltime');
    const played = day.testing ? null : dailyDraftResult('alltime', today);
    const saved = !played && !day.testing ? readDraftSaveSummary('daily') : null;
    const inProgress = saved?.day === today ? saved : null;
    const open = !played || DAILY_REPLAY_FOR_TESTING;
    const title = day.title.endsWith('.') ? day.title : `${day.title}.`;
    return (
      <div className={`m2-hero${played ? ' done' : ''}`}>
        <HeroOrbit />
        <TodayArt day={day} />
        <span className="m2-hero-k">Today · All-Time daily{day.testing ? ` · testing ${dailyDayLabel(day.day)}` : ''}</span>
        <div className="m2-hero-c">
          <b>{day.cap}</b>
          <span>cap</span>
        </div>
        <strong className="m2-hero-t">{title}</strong>
        <p>{day.ruleLine}.</p>
        <div className="m2-hero-tags">
          <span>9 rounds</span>
          <span>1 try</span>
        </div>
        <button type="button" className="m2-hero-go" onClick={() => open && onDailyDraft(day)} disabled={!open}>
          {played ? `✓ ${ordinal(played.place)} of ${played.field}` : inProgress ? `Continue · ${inProgress.humanPicks}/${inProgress.rosterSize}` : 'Play →'}
        </button>
      </div>
    );
  })();
  const dailiesDone =
    (drawFive && !DAILY_REPLAY_FOR_TESTING ? 1 : 0) + (['mini', 'alltime'] as DailyDraftMode[]).filter((m) => !draftDay(m).testing && dailyDraftResult(m, today)).length;
  return (
    <div className="nt">
      <div className="game solo">
        <main>
          <div className="m2">
            {/* 2026-12-04 (Eryk): the name on the left, no lines under it; your team and the settings
                as two icons on the right (the team's icon rerolls it, as "change" did) */}
            <div className="m2-mast m2-bar">
              <b>
                {BRAND.slice(0, 5)}
                <i>{BRAND.slice(5)}</i>
              </b>
              <span className="m2-icons">
                <button type="button" className="m2-ic" onClick={() => setDialog('you')} title={`${teamName}${account ? ` · ${account.nickname}` : ''}`} aria-label="Your team and account">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
                  </svg>
                </button>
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
                  <small>Draft in progress</small>
                  <b>
                    {savedDraft.teamName} · {savedDraft.humanPicks} of {savedDraft.rosterSize} picks
                  </b>
                </span>
                <button type="button" onClick={onContinue}>
                  Continue →
                </button>
              </div>
            )}
            {/* 2026-12-03 (menu mockup): Today first, a hero card for the All-Time daily and the other
                three as chips; the modes beside it on a desktop, under it on a phone */}
            <div className="m2-cols">
              <div className="m2-col-today">
            {/* 2026-11-13 (menu A + the strip from B): the dailies as a strip of four, a status line over each. */}
            <span className="m2-tl">Today · {dailiesDone} of 3 played</span>
            {hero}
            <div className="m2-today m2-strip m2-chips">
              <button type="button" className={`m2-d${drawFive && !DAILY_REPLAY_FOR_TESTING ? ' done' : ''}`} onClick={onDailyDrawFive}>
                <ModeMark id="bestfive" />
                <b>Draw Five</b>
                <span>{drawFive?.game ? `✓ ${drawFive.game.you > drawFive.game.them ? 'beat' : 'lost to'} the ${drawFive.game.opponent}` : drawFive ? '✓ played' : `vs ${meta.opponent.short}`}</span>
              </button>
              {draftCell('mini', 'Mini Draft')}
            </div>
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
            {DAILY_REPLAY_FOR_TESTING && (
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
              <div className="m2-col-play">
            {/* 2026-12-04 (Eryk, "generalnie minimalizm"): no lines under the modes; one Solo / Online
                switch instead of a "Play online" link under each. Online lists the modes that have it. */}
            <div className="m2-play-head">
              <span className="m2-tl m2-play">Play</span>
              {hasOnline && (
                <span className="m2-sw" role="group" aria-label="Solo or online">
                  <button type="button" aria-pressed={!playOnline} onClick={() => setOnline(false)}>Solo</button>
                  <button type="button" aria-pressed={playOnline} onClick={() => setOnline(true)}>Online</button>
                </span>
              )}
            </div>
            <ol className="m2-modes">
              {MODES.map((m) => ({ m, online: onlineFor(m.id) }))
                .filter(({ online }) => !playOnline || online)
                .map(({ m, online }, i) => (
                  <li key={m.id} className="m2-li">
                    <button type="button" className="m2-row" onClick={() => (playOnline && online ? online() : onMode(m.id))}>
                      <span className="m2-n">{i + 1}</span>
                      <ModeMark id={m.id} />
                      <div>
                        <b>{m.name}</b>
                      </div>
                    </button>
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
                  </li>
                ))}
            </ol>
              </div>
            </div>
            {dataStatus}
            {/* 2026-12-04 (Eryk): How to play and Settings left the footer — each mode has its "?", the gear is up top */}
            {onLiveTest && (
              <div className="m2-foot">
                <button type="button" onClick={onLiveTest}>
                  Live game bench (testing)
                </button>
              </div>
            )}
            {/* 2026-12-01: the legal pages and contact (static pages next to the app), and the
                line that keeps the game clear of any claim to the league's name */}
            <p className="m2-legal">
              <a href={`${import.meta.env.BASE_URL}privacy.html`}>Privacy</a>
              <span aria-hidden> · </span>
              <a href={`${import.meta.env.BASE_URL}terms.html`}>Terms</a>
              <span aria-hidden> · </span>
              <a href="mailto:hello@primeball.app">hello@primeball.app</a>
              <br />
              Not affiliated with or endorsed by the NBA or its teams.
            </p>
          </div>
        </main>
      </div>
      {dialog === 'you' && (
        <Dialog title="You" small className="m2-you" onClose={() => setDialog(null)}>
          <YouTeam teamName={teamName} onTeamName={onTeamName} onTeamReroll={onTeamReroll} />
          <AccountBar menu passive />
        </Dialog>
      )}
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

/** 2026-12-04 (Eryk): your team in the "You" window — any name you like, its crest from the initials
 * (a real club's name is fine; a real crest never shows), or a random franchise from the pool. */
function YouTeam({ teamName, onTeamName, onTeamReroll }: { teamName: string; onTeamName: (name: string) => void; onTeamReroll: () => void }) {
  const [draft, setDraft] = useState(teamName);
  useEffect(() => setDraft(teamName), [teamName]);
  const commit = () => {
    const name = draft.trim().replace(/\s+/g, ' ');
    if (name.length >= 2 && name !== teamName) onTeamName(name);
    else setDraft(teamName);
  };
  const shown = draft.trim() || teamName;
  return (
    <section className="m2-you-team" aria-label="Your team">
      <span className="m2-tl">Your team</span>
      <div className="m2-you-row">
        <LeagueMark name={shown} code={franchiseCode(shown)} />
        <input
          value={draft}
          maxLength={28}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
          aria-label="Team name"
          spellCheck={false}
        />
        <button type="button" className="m2-you-rnd" onClick={onTeamReroll} title="A random team">
          Random
        </button>
      </div>
    </section>
  );
}
