import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Team } from '../engine/types';
import { franchiseByName, initialsCode } from '../data/franchises';
import { teamHue } from '../components/teamLogoKit';
import { teamLabel } from '../engine/teamNames';
import { createLotteryDrum, drumHeight, type LotteryDrum } from '../components/lotteryDrum';
import { ordinal } from '../components/dailyDraftProgress';
import { bandInk } from './color';
import { reducedMotion } from '../settings';

/** How long the drum holds on your ball before the result comes in, ms. */
const LANDED_HOLD_MS = 2100;
import { Actions, Btn, H3, Kv, Mast, NightGame, PhoneDock, Prompt, Tally, fmtCaps, type NavLinks } from './frame';
import { gmAlias, ScoutFile } from './Scout';

/** League team marks and the lottery: light pieces (no player data), so the menu's early lottery
 * can show them before the engine loads. */

/** A league franchise's swatch colours: its logo's field and accent; names outside the pool get
 * the old hash hue. */
export function leagueColors(name: string): { bg: string; fg: string } {
  const f = franchiseByName(name);
  if (f) return { bg: f.logo.field, fg: f.logo.accent };
  return { bg: `hsl(${teamHue(name)} 45% 32%)`, fg: '#FFFFFF' };
}

/** A league team's printed mark (`.tm`): dark ink on light colours (AUDIT.md item 2). */
/** 2026-10-22, playtest ("fajnie jakbym mógł kliknąć w zespół"): a crest given its team id opens
 * that team's window where a screen provides one (the season). */
export const TeamContext = createContext<((teamId: string) => void) | null>(null);

export function LeagueMark({ name, code, lg, id }: { name: string; code: string; lg?: boolean; id?: string }) {
  const { bg, fg } = leagueColors(name);
  const ink = bg.startsWith('#') ? bandInk(bg, fg) : fg;
  const open = useContext(TeamContext);
  const mark = (
    <span className={`tm${lg ? ' lg' : ''}`} style={{ background: bg, color: ink }} title={name}>
      {code}
    </span>
  );
  if (!id || !open) return mark;
  return (
    <button
      type="button"
      className="team-btn"
      title={`${name}: open the team`}
      aria-label={`${name}: open the team`}
      onClick={(e) => {
        e.stopPropagation();
        open(id);
      }}
    >
      {mark}
    </button>
  );
}

/** Overall pick numbers (1-based) a team in `slot` makes in a snake draft. */
export function snakePicks(slot: number, teamCount: number, rounds: number): number[] {
  return Array.from({ length: rounds }, (_, r) => r * teamCount + (r % 2 === 0 ? slot - 1 : teamCount - slot) + 1);
}

/* ------------------------------ the lottery ------------------------------ */

/**
 * The draft lottery (mockup `mini.html#lottery`): the drum spins (2026-09-28, the user's
 * "klasyczne kulki"), then the stage shows your pick on a cream ball, the picks it means in a snake
 * draft and the whole draft order with your row in reverse.
 */
export function NightLottery({
  teams,
  rounds,
  title,
  sub,
  codeOf,
  capLimit,
  howItWorks,
  onDone,
  onStudy,
  onRevealed,
  links,
  intro,
  daily,
  scouts,
}: {
  teams: Team[];
  rounds: number;
  title: string;
  sub: string;
  codeOf: (t: Team) => string;
  capLimit: number;
  howItWorks: [string, ReactNode][];
  onDone: () => void;
  /** 2026-10-22, playtest ("brakuje tego żeby przejrzeć board"): into the draft with the clock held,
   * to read the pool and star players before anyone picks. */
  onStudy?: () => void;
  onRevealed?: () => void;
  links: NavLinks;
  /** The mode's pre-game (`ModeIntro.tsx`) before the drum; its button draws the lottery. */
  intro?: (start: () => void) => ReactNode;
  /** The masthead in the daily's gold. */
  daily?: boolean;
  /** A league draft: each rival's line opens his scouting file. */
  scouts?: boolean;
}) {
  const human = teams.find((t) => t.isHuman) ?? teams[0];
  const teamCount = teams.length;
  const slot = human.draftSlot;
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState(false);
  const [scout, setScout] = useState<Team | null>(null);
  const [showIntro, setShowIntro] = useState(Boolean(intro));
  // The pre-game's "Draw the lottery" spins the drum as soon as it is on screen.
  const autoStart = useRef(false);
  const [status, setStatus] = useState('Your ball is the red one.');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drumRef = useRef<LotteryDrum | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const drum = createLotteryDrum(canvas, {
      slot,
      teamCount,
      onStatus: (text) => setStatus(text),
      // 2026-10-22 (playtest: "bardzo szybko przeskakuje"): the drum holds on your ball for a beat
      // before the result comes in.
      onLanded: () => {
        setStarted(true);
        window.setTimeout(() => setDone(true), reducedMotion() ? 0 : LANDED_HOLD_MS);
      },
    });
    drumRef.current = drum;
    if (autoStart.current) {
      autoStart.current = false;
      setStarted(true);
      drum.start();
    }
    return () => {
      drum.destroy();
      drumRef.current = null;
    };
  }, [slot, teamCount, showIntro]);
  useEffect(() => {
    if (!done || !onRevealed) return;
    const id = window.setTimeout(onRevealed, 350);
    return () => window.clearTimeout(id);
  }, [done, onRevealed]);
  const picks = useMemo(() => snakePicks(slot, teamCount, rounds), [slot, teamCount, rounds]);
  const order = [...teams].sort((a, b) => a.draftSlot - b.draftSlot);
  const half = Math.ceil(order.length / 2);
  // Two columns read down: 1–8 on the left, 9–16 on the right.
  const columns = [order.slice(0, half), order.slice(half)];
  if (showIntro && intro)
    return (
      <NightGame
        className="d5"
        aside={
          <>
            <Mast title={title} sub={sub} daily={daily} />
            <Actions links={links} />
          </>
        }
      >
        {intro(() => {
          autoStart.current = true;
          setShowIntro(false);
        })}
      </NightGame>
    );
  return (
    <NightGame
      overlay={scout && <ScoutFile teamName={scout.name} onClose={() => setScout(null)} />}
      aside={
        <>
          <Mast title={title} sub={sub} daily={daily} />
          <Tally you={fmtCaps(capLimit)} mid={teamCount} ai={rounds} youK="Cap" midK="Teams" aiK="Rounds" plain />
          <section>
            <H3>How it works</H3>
            {howItWorks.map(([k, v]) => (
              <Kv key={k} k={k} v={v} />
            ))}
          </section>
          <Actions links={links}>
            {done ? (
              <>
                <Btn onClick={onDone}>Start the draft</Btn>
                {onStudy && (
                  <Btn kind="line" onClick={onStudy}>
                    Study the board first
                  </Btn>
                )}
              </>
            ) : !started ? (
              <Btn
                onClick={() => {
                  setStarted(true);
                  drumRef.current?.start();
                }}
              >
                Draw the lottery
              </Btn>
            ) : (
              <Btn kind="line" onClick={() => drumRef.current?.finish()}>
                Skip
              </Btn>
            )}
          </Actions>
        </>
      }
    >
      <Prompt eb="Draft lottery" title={done ? `You pick ${ordinal(slot)}` : started ? 'The balls are out' : 'The lottery'}>
        {done ? (
          <>
            {teamLabel(human)}. In a snake draft that’s picks <b className="w">{picks.join(' · ')}</b>.
          </>
        ) : (
          status
        )}
      </Prompt>
      <canvas
        ref={canvasRef}
        className={`drum${done ? ' is-done' : ''}`}
        width={800}
        height={drumHeight(teamCount) * 2}
        aria-label={`Lottery drum: ${teamCount} team balls, yours in red`}
      />
      {done && (
        <div className="lot">
          <div>
            <div className="ball">
              <div>
                <b>{slot}</b>
                <span>your pick</span>
              </div>
            </div>
            {picks.length > 0 && (
              <p className="lot-note">
                <span className="lot-k">Your picks:</span>{' '}
                {picks.map((p, i) => (
                  <span key={i}>
                    {i > 0 && <i className="lot-sep"> · </i>}
                    {/* the round, on a phone only, where the picks stand in a grid beside the ball (2026-12-24) */}
                    <em className="lot-rd">Rd {i + 1}</em>
                    <b>{p}</b>
                  </span>
                ))}
              </p>
            )}
          </div>
          <section>
            <H3 note="round 1 · reverses each round">Draft order</H3>
            <div className="order16-cols">
              {columns.map((col, c) => (
                <ol key={c} className="order16 one">
                  {col.map((t) => (
                    <li key={t.id} className={t.isHuman ? 'you' : undefined} style={{ '--i': t.draftSlot } as CSSProperties}>
                      <span className="n">{t.draftSlot}</span>
                      <LeagueMark name={t.name} code={codeOf(t)} />
                      {scouts && !t.isHuman ? (
                        <button type="button" onClick={() => setScout(t)}>
                          <b>{teamLabel(t)}</b>
                          <small>{gmAlias(t.name)}</small>
                        </button>
                      ) : (
                        <b>{teamLabel(t)}</b>
                      )}
                    </li>
                  ))}
                </ol>
              ))}
            </div>
          </section>
        </div>
      )}
      {/* The phone's bottom bar (UI audit 2026-11-13): the lottery's one action under the thumb. */}
      <PhoneDock
        tabs={
          done
            ? [
                ...(onStudy ? [{ label: 'Study the board', onClick: onStudy }] : [{ label: 'Menu', onClick: () => links.onMenu?.() }]),
                { label: '▶ Start the draft', go: true, onClick: onDone },
              ]
            : !started
              ? [
                  { label: 'Menu', onClick: () => links.onMenu?.() },
                  {
                    label: '▶ Draw the lottery',
                    go: true,
                    onClick: () => {
                      setStarted(true);
                      drumRef.current?.start();
                    },
                  },
                ]
              : [{ label: 'Skip', onClick: () => drumRef.current?.finish() }]
        }
      />
    </NightGame>
  );
}


/** A franchise's three-letter code from its full name ("Tulsa Twisters" → "TUL"). */
export function franchiseCode(name: string): string {
  return franchiseByName(name)?.code ?? initialsCode(name);
}
