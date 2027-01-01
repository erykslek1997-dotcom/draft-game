import { useRef, type CSSProperties, type ReactNode } from 'react';
import type { Team } from '../engine/types';
import { ordinal } from '../components/dailyDraftProgress';
import { Btn } from './frame';
import type { Stand } from '../online/ladder';
import { ladderResults } from '../online/career';
import { leagueColors } from './league';
import { LeagueSteps } from './Leagues';
import { bandInk } from './color';
import { useStory } from './story';

/**
 * Every mode's pre-game (2026-12-23, the user: "każdy tryb gry powinien mieć takie pre-game jak Draw Five"; mockup
 * `docs/mockups/pregame`): Draw Five's entry (`DrawFiveIntro.tsx`) for the Mini Draft, the All-Time Draft and the Duel —
 * the goal on its own colour, how you build your team in three steps, what a card says, one button. Light (no player
 * data), so the All-Time lottery can show it before the data loads; the card bands come in `cards`.
 */
export type IntroMode = 'mini' | 'alltime' | 'duel' | 'run';

const KEY = (mode: IntroMode) => `primeball.intro.${mode}`;
export function introSkipped(mode: IntroMode): boolean {
  try {
    return localStorage.getItem(KEY(mode)) === 'skip';
  } catch {
    return false;
  }
}
export function skipIntro(mode: IntroMode) {
  try {
    localStorage.setItem(KEY(mode), 'skip');
  } catch {
    /* private window */
  }
}

/** The day's rule, in the goal band: "No Mavericks today." / "Nobody from Dallas…". */
export type IntroRule = { title: string; line: string; label?: string };

const COLOR: Record<Exclude<IntroMode, 'run'>, string> = { mini: '#5E2750', alltime: '#A3282F', duel: '#1F4D3A' };
const NUMBER = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen'];
const word = (n: number) => NUMBER[n] ?? String(n);
const cap1 = (s: string) => s[0].toUpperCase() + s.slice(1);
const whole = (caps: number) => String(Math.round(caps * 10) / 10);
const each = (caps: number, n: number) => String(Math.round((caps / n) * 2) / 2);

/** The how-you-build pictures. */
const Balls = () => (
  <div className="d5i-pic balls" aria-hidden>
    {Array.from({ length: 10 }, (_, k) => (
      <i key={k} className={k === 3 ? 'on' : undefined} />
    ))}
  </div>
);
const Cap = () => (
  <div className="d5i-pic" aria-hidden>
    <div className="d5i-cap">
      <i />
      <i />
      <i />
      <i />
      <i />
    </div>
  </div>
);
export const Pic = ({ cls, on, n }: { cls: string; on: number[]; n: number }) => (
  <div className={`d5i-pic ${cls}`} aria-hidden>
    {Array.from({ length: n }, (_, k) => (
      <i key={k} className={on.includes(k) ? 'on' : cls === 'order' && k < on[0] ? 'past' : undefined} style={{ '--i': cls === 'order' || cls === 'board' || cls === 'snake' ? k : on.indexOf(k) } as CSSProperties} />
    ))}
  </div>
);

export function ModeIntro({
  mode,
  cap,
  rounds,
  teams,
  codeOf,
  daily,
  stand,
  rules = [],
  board,
  rivalLeague,
  cards,
  place,
  room,
  onStart = () => undefined,
}: {
  mode: Exclude<IntroMode, 'run'>;
  cap: number;
  /** Rounds in the draft (All-Time: ten, a daily nine). */
  rounds: number;
  /** The league (Mini Draft: the sixteen marks, yours "YOU"). */
  teams?: Team[];
  codeOf?: (t: Team) => string;
  /** One try today: the day's rule in the goal, and no "skip next time" (the rule changes every day). */
  daily?: boolean;
  /** All-Time and Mini: where you are on the ladder (this draft counts on it). */
  stand?: Stand;
  rules?: IntroRule[];
  /** The Duel's board size. */
  board?: number;
  /** The league the Duel's Machine plays at. */
  rivalLeague?: string;
  /** The sample card band (and All-Time's pairs), from `ModeIntroCard.tsx`. */
  cards?: ReactNode;
  /** No lottery: your place in the order is set. */
  place?: number;
  /** An online room's lobby: the same while you wait for the host, with the room's pick clock ("2 minutes") and, in a Duel, your friend.
   * No button, because the host starts the draft. */
  room?: { clock: string; rival?: string };
  onStart?: () => void;
}) {
  const start = (skip: boolean) => {
    if (skip) skipIntro(mode);
    onStart();
  };
  const box = useRef<HTMLElement>(null);
  useStory(box, mode);
  const field = teams ?? [];
  const n = field.length || 16;
  const goal =
    mode === 'mini' ? (
      <>
        <h2>Finish first of {n}</h2>
        <RuleChips rules={rules} />
        {/* a room has no league yet */}
        {field.length > 0 && <div className="pg-field" aria-hidden>
          {field.map((t, i) => {
            if (t.isHuman) return <i key={t.id} className="you" style={{ '--i': i } as CSSProperties}>YOU</i>;
            const { bg, fg } = leagueColors(t.name);
            return (
              <i key={t.id} style={{ '--i': i, '--c': bg, '--k': bg.startsWith('#') ? bandInk(bg, fg) : fg } as CSSProperties}>
                {codeOf?.(t) ?? ''}
              </i>
            );
          })}
        </div>}
        <p>
          {room
            ? `You, your friends and CPU GMs in the empty seats, ${word(n)} in all. After the last pick all ${word(n)} are ranked, then they play a tournament. You have ${room.clock} for a pick.`
            : daily
            ? `Everyone gets the same board today, and one try. After the last pick all ${word(n)} fives are ranked.`
            : `${cap1(word(n))} GMs draft a starting five each. After the last pick all ${word(n)} are ranked, then they play a tournament.`}
        </p>
      </>
    ) : mode === 'alltime' ? (
      <>
        <h2>Win the ring</h2>
        <RuleChips rules={rules} />
        {/* The season's 82 games and the playoffs' eight (`REGULAR_SEASON_GAMES`, playoffSimulation.ts), written here so
            the screen needs no engine. */}
        <div className="pg-path">
          <div>
            <b data-from="0">{rounds}</b>
            <span>The draft</span>
            <small>
              {word(rounds)} rounds, {word(n)} GMs
            </small>
          </div>
          <div>
            <b data-from={n}>#1</b>
            <span>Power Ranking</span>
            <small>your place after the draft</small>
          </div>
          <div>
            <b data-from="0">82</b>
            <span>The season</span>
            <small>games</small>
          </div>
          <div className="ring">
            <b data-from={n}>8</b>
            <span>The playoffs</span>
            <small>teams, best of seven</small>
          </div>
        </div>
        {room && <p>The whole room plays one season. You have {room.clock} for a pick.</p>}
        {daily && <p>Up to 100 points: 40 for your place after the draft, 60 for the season and the playoffs. You get one try.</p>}
      </>
    ) : (
      <>
        <h2>Beat {room ? (room.rival ?? 'your friend') : 'the Machine'}</h2>
        <div className="pg-vs">
          <div className="you">
            <h4>You</h4>
            <div className="five">
              {['PG', 'SG', 'SF', 'PF', 'C'].map((p) => (
                <i key={p}>{p}</i>
              ))}
            </div>
          </div>
          <div className="vs">VS</div>
          <div className="them">
            <h4>{room ? (room.rival ?? 'Your friend') : `The Machine${rivalLeague ? `, ${rivalLeague}` : ''}`}</h4>
            <div className="five">
              {[0, 1, 2, 3, 4].map((k) => (
                <i key={k} />
              ))}
            </div>
          </div>
        </div>
        <p>Five picks each from the same board, then your five plays theirs.{room && ` You have ${room.clock} for a pick.`}</p>
      </>
    );
  const steps: [ReactNode, string, string][] =
    mode === 'duel'
      ? [
          [<Pic key="b" cls="board" n={27} on={[1, 6, 12, 23]} />, `1. ${board ?? 90} players`, 'stars, starters and cheap ones'],
          [<Pic key="s" cls="snake" n={10} on={[1, 2, 5, 6, 9]} />, '2. Take turns', 'one pick first, then two each'],
          [<Cap key="c" />, `3. Stay under ${whole(cap)}`, `for all five, about ${each(cap, 5)} each`],
        ]
      : mode === 'mini'
        ? [
            [<Balls key="l" />, '1. Draw the lottery', 'it sets when you pick, and the order turns around every round'],
            [<Pic key="s" cls="slots" n={5} on={[0, 1]} />, '2. One a round', 'until you have a starter at every position'],
            [<Cap key="c" />, `3. Stay under ${whole(cap)}`, `for all five, about ${each(cap, 5)} each`],
          ]
        : [
            place
              ? [<Pic key="o" cls="order" n={n} on={[place - 1]} />, `1. You pick ${ordinal(place)}`, 'and the order turns around every round']
              : [<Balls key="l" />, '1. Draw the lottery', 'it sets when you pick, and the order turns around every round'],
            [<Pic key="s" cls="slots2" n={10} on={[0, 1, 3, 5]} />, `2. ${cap1(word(rounds))} rounds`, rounds >= 10 ? 'until you have two players at every position' : 'one player a round, up to two at a position'],
            [<Cap key="c" />, `3. Stay under ${whole(cap)}`, `for all ${word(rounds)}, about ${each(cap, rounds)} each`],
          ];
  return (
    <section ref={box} className="d5i pg" style={{ '--opp': COLOR[mode], '--opp-ink': '#FFFFFF' } as CSSProperties}>
      <div className="d5i-goal">
        {goal}
      </div>
      <div className="d5i-how">
        <h3>How the draft works</h3>
        <ol>
          {steps.map(([pic, b, s]) => (
            <li key={b}>
              {pic}
              <b>{b}</b>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </div>
      {cards}
      {/* 2026-12-30 (the audit): under what a draft is, and only once there is a result behind it */}
      {stand && ladderResults().length > 0 && <LeagueSteps stand={stand} />}
      {!room && <div className="d5i-go">
        <Btn onClick={() => start(false)}>{mode === 'duel' || place ? 'Start the draft' : 'Draw the lottery'}</Btn>
        {!daily && (
          <button type="button" className="lk-inline" onClick={() => start(true)}>
            Don’t show this again
          </button>
        )}
      </div>}
    </section>
  );
}

function RuleChips({ rules }: { rules: IntroRule[] }) {
  return (
    <>
      {rules.map((r) => (
        <div key={r.title} className="pg-rule">
          <small>{r.label ?? 'Today’s rule'}</small>
          <b>{r.title}</b>
          <span>{r.line}</span>
        </div>
      ))}
    </>
  );
}
