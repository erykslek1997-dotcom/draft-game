import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { onSoundMuted, setSoundMuted, soundMuted, wakeAudio } from '../audio/context';
import { isBombMasked, maskName } from '../components/bombMask';
import { headshotUrl } from '../data/headshots';
import { getBodyWeightLbs, getHeightInches } from '../data/heightLookup';
import type { LiveGameResult } from '../engine/liveGame';
import { reducedMotion } from '../settings';
import { callOf } from './calls';
import { castOf, silhouette } from './cast';
import { floors } from './floor';
import { planHighlights, SIDES, type Highlight, type Kind } from './highlights';
import { createPlayer } from './player';
import { createReel } from './reel';
import { createStage, type Stage } from './stage';
import './broadcast.css';

/**
 * 2026-12-24: the drawn highlights of a five-on-five game. The result is already the engine's; this
 * shows its biggest plays (`highlights.ts`) and runs the clock and the score forward between them.
 * `onShown` tells the page how many of the game's moments are out, so the feed, the box score and the
 * quarter table under the stage always say the same as the picture.
 */
const YOURS = '#C94473';
const THEIRS = '#A32B22';
/** How the hall takes a play, 1 for a dunk. */
const LOUDNESS: Record<Kind, number> = { dunk: 1, lob: 1.1, three: 0.8, corner: 0.8, block: 0.9, steal: 0.7, putback: 0.8, floater: 0.6, hook: 0.6, mid: 0.6, layup: 0.6, ft: 0.4, miss3: 0.4, miss2: 0.4 };

/** A night bigger than the others: a Final, a Game 7. */
export interface Stakes {
  title: string;
  note: string;
  /** The trophy goes to the winner of this very game. */
  trophy?: boolean;
}

export default function Broadcast({
  game,
  short,
  you,
  from = 0,
  stakes,
  quarterOf,
  clockOf,
  onShown,
  onOver,
  onText,
}: {
  game: LiveGameResult;
  short: [string, string];
  /** The user's side: its shirts are the pink ones in every mode. */
  you: 0 | 1;
  /** Start with the first play at or after this moment. */
  from?: number;
  stakes?: Stakes;
  quarterOf: (quarter: number) => string;
  /** The game clock as a quarter's clock. */
  clockOf: (left: number, quarter: number) => string;
  onShown: (n: number) => void;
  /** The last buzzer and what came after it have been seen. The final moment is out a little before. */
  onOver: () => void;
  /** Leave for the text play-by-play. */
  onText: () => void;
}) {
  const colours = you === 1 ? { a: THEIRS, b: YOURS } : { a: YOURS, b: THEIRS };
  const court = useRef<HTMLDivElement>(null);
  const clockEl = useRef<HTMLElement>(null);
  const scoreA = useRef<HTMLElement>(null);
  const scoreB = useRef<HTMLElement>(null);
  const stage = useRef<Stage | null>(null);
  const reel = useRef<ReturnType<typeof createReel> | null>(null);
  const sound = useRef<ReturnType<typeof createPlayer> | null>(null);
  const muted = useSyncExternalStore(onSoundMuted, soundMuted);
  const [list, setList] = useState<Highlight[]>([]);
  const [k, setK] = useState(-1);
  const [run, setRun] = useState(true);
  const [fast, setFast] = useState(false);
  const [say, setSay] = useState({ text: '', big: false, miss: false });
  const [ahead, setAhead] = useState<{ title: string; note: string } | null>({ title: stakes?.title ?? 'Highlights', note: stakes?.note ?? 'The biggest plays of the game' });
  const [big, setBig] = useState(Boolean(stakes));
  const out = useRef({ onShown, onOver });
  useEffect(() => {
    out.current = { onShown, onOver };
  }, [onShown, onOver]);

  useEffect(() => {
    const plain = silhouette();
    const photo = (name: string) => (!isBombMasked(name) && headshotUrl(name)) || plain;
    const cast = castOf(game, { height: getHeightInches, weight: getBodyWeightLbs, mask: maskName, photo });
    const tip = floors(game).find((f) => f) ?? [[0, 1, 2, 3, 4], [0, 1, 2, 3, 4]];
    // the clock and the score change many times a second: written straight into the page
    const write = (e: HTMLElement | null, t: string) => {
      if (e && e.textContent !== t) e.textContent = t;
    };
    const show = createStage({
      root: court.current!,
      cast: cast.men(tip),
      faces: { plain },
      colours,
      calm: reducedMotion(),
      onClock: (s) => reel.current?.clock(s),
      onSay: (text, big, miss) => setSay({ text, big, miss }),
      onHit: () => reel.current?.hit(),
      onPlay: (p) => sound.current?.onPlay(p),
      onStep: (t0, t) => sound.current?.onStep(t0, t),
      onDone: () => reel.current?.done(),
    });
    stage.current = show;
    const hall = createPlayer(show.lab, you === 1 ? 'b' : 'a', stakes ? 0.35 : 0);
    sound.current = hall;
    hall.run(true);
    if (stakes) hall.intro();
    const plan = planHighlights(game, show.lab, { heights: cast.heights, men: cast.men, words: (i) => callOf(game, i, short, cast.names) });
    show.preload([...new Set(plan.flatMap((h) => Object.values(h.spec.men!).map((m) => m[4]!)))]);
    setList(plan);
    const at = clockOf;
    const r = createReel(
      game,
      plan,
      show,
      {
        score: (s) => {
          write(scoreA.current, String(s[0]));
          write(scoreB.current, String(s[1]));
        },
        clock: (left, q) => write(clockEl.current, `${quarterOf(q)} ${at(left, q)}`),
        ahead: (x) => {
          if (x) {
            setSay({ text: '', big: false, miss: false });
            hall.between();
          }
          setBig(false);
          setAhead(x && { title: `${quarterOf(x.quarter)} · ${at(x.left, x.quarter)}`, note: x.note });
        },
        playing: setK,
        hit: ({ what: w, i }) => {
          const stop = w.kind === 'block' || w.kind === 'steal' || w.kind.startsWith('miss');
          const end = game.moments[i];
          // the last two minutes of a close game are louder
          const late = end.quarter >= 3 && end.left <= 120 && Math.abs(end.score[0] - end.score[1]) <= 6 ? 0.25 : 0;
          hall.react((stop ? 1 - w.side : w.side) === 0 ? 'a' : 'b', LOUDNESS[w.kind] * (w.kind === 'ft' ? w.made / 2 : 1) + late);
        },
        horn: (final) => hall.horn(final, game.final[you] > game.final[1 - you]),
        joy: () => {
          const won = game.final[0] > game.final[1] ? 0 : 1;
          const floor = floors(game).findLast((f) => f) ?? tip;
          const lines = game.moments[game.moments.length - 1].lines[won];
          // the top scorer of the five who finished it
          const place = floor[won].reduce((best, m, j) => (lines[m].pts > lines[floor[won][best]].pts ? j : best), 0);
          const who = short[won];
          const s = /s$|^You$/.test(who) ? '' : 's';
          const text = stakes?.trophy ? `${who} take${s} the title!` : `${who} win${s} it!`;
          setAhead(null);
          show.joy({ s: won ? 'b' : 'a', hero: SIDES[won][place], say: [text, won !== you], men: cast.men(floor), title: Boolean(stakes?.trophy) });
        },
        shown: (n) => out.current.onShown(n),
        over: () => out.current.onOver(),
        scored: (side) => {
          const e = (side ? scoreB : scoreA).current;
          if (!e) return;
          e.classList.remove('hit');
          void e.offsetWidth;
          e.classList.add('hit');
        },
      },
      (s) => {
        const lead = s[0] - s[1];
        const who = short[lead > 0 ? 0 : 1];
        return lead === 0 ? 'All square' : `${who} ${/s$|^You$/.test(who) ? 'lead' : 'leads'} by ${Math.abs(lead)}`;
      },
    );
    reel.current = r;
    r.start(from, stakes ? 2600 : 900);
    return () => {
      r.destroy();
      show.destroy();
      hall.destroy();
      sound.current = null;
      reel.current = null;
      stage.current = null;
    };
    // one stage per game: everything else it reads is fixed for the game
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  useEffect(() => {
    reel.current?.pause(!run);
    sound.current?.run(run);
  }, [run]);
  useEffect(() => stage.current?.speed(fast ? 2 : 1), [fast]);

  // where the parts of the game begin in the list
  const parts = Array.from({ length: Math.max(4, game.quarters[0].length) }, (_, q) => ({ q, at: list.findIndex((h) => game.moments[h.i].quarter === q) }));
  const here = k >= 0 && list[k] ? game.moments[list[k].i].quarter : 0;

  return (
    <section className="bc" aria-label="Highlights">
      <div className="bc-bug">
        <span className="bc-tm" style={{ background: colours.a }}>
          <em style={{ '--n': short[0].length } as CSSProperties}>{short[0]}</em>
          <b ref={scoreA}>0</b>
        </span>
        <i ref={clockEl} />
        <span className="bc-tm r" style={{ background: colours.b }}>
          <em style={{ '--n': short[1].length } as CSSProperties}>{short[1]}</em>
          <b ref={scoreB}>0</b>
        </span>
      </div>
      <div className="bc-court">
        <div className="bc-stage" ref={court} role="img" aria-label={`${short[0]} against ${short[1]}, the plays drawn on the court`} />
        {ahead && (
          <div className={`bc-ahead${big ? ' stakes' : ''}`}>
            <b>{ahead.title}</b>
            <span>{ahead.note}</span>
          </div>
        )}
      </div>
      <div className={`bc-call${say.big ? (say.miss ? ' miss' : ' big') : ''}`}>
        <p aria-live="polite">{say.text}</p>
      </div>
      <div className="bc-ctl">
        <button type="button" className="main" onClick={() => { wakeAudio(); setRun((r) => !r); }}>
          {run ? 'Pause' : 'Play'}
        </button>
        <button type="button" onClick={() => { setRun(true); reel.current?.skip(); }}>
          Skip ›
        </button>
        <button type="button" className={fast ? 'on' : undefined} aria-pressed={fast} onClick={() => setFast((f) => !f)}>
          2×
        </button>
        <button type="button" className="snd" aria-pressed={!muted} aria-label={muted ? 'Turn the sound on' : 'Turn the sound off'} onClick={() => setSoundMuted(!muted)}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 9.5v5h3.5L12 18.5v-13l-4.5 4z" fill="currentColor" />
            {muted ? <path d="M16 9.5l5 5m0-5l-5 5" /> : <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}
          </svg>
        </button>
      </div>
      <div className="bc-parts" role="group" aria-label="Part of the game">
        {parts.map((p) => (
          // overtime is not given away before it comes
          p.q > Math.max(3, here) ? null : <button key={p.q} type="button" className={k >= 0 && p.q === here ? 'on' : undefined} disabled={p.at < 0} onClick={() => { setRun(true); reel.current?.jump(p.at); }}>
            {p.q === 3 ? 'Last 5:00' : quarterOf(p.q)}
          </button>
        ))}
        <button type="button" onClick={onText}>
          Text only
        </button>
      </div>
    </section>
  );
}
