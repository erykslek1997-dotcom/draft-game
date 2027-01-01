import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { silhouette } from '../broadcast/cast';
import type { Highlight } from '../broadcast/highlights';
import { createPlayer } from '../broadcast/player';
import { createStage, type Stage } from '../broadcast/stage';
import type { Side, State } from '../engine/planGame';
import { useBack } from '../night/back';
import { cx } from '../night/ui';
import { reducedMotion } from '../settings';
import { Face, usIn, type Rival } from './PlanPieces';
import { actorOf, clockOf, quarterName, retell, type Line } from './planWords';

/**
 * The game play by play (2026-12-27, the user: "zamiast animacji nie lepiej zostawić normalne play to play z możliwością podglądu
 * niektórych akcji"): the play that just happened on top, everything before it under it, and a drawn replay of the ones you want to see.
 */
type Live = NonNullable<State['live']>;
export const Film = () => (
  <svg viewBox="0 0 14 16" aria-hidden>
    <path d="M1.500 1.500 12.500 8l-11 6.500z" />
  </svg>
);
/** A line that is not a play: a run, a man in trouble, a time-out. */
export interface Note {
  /** After which play. */
  i: number;
  text: string;
  tone?: 'up' | 'dn';
  /** Only who came in. */
  sub?: true;
}
const gotAt = (live: Live, i: number): [number, number] => {
  const m = live.moments[i].score, b = live.moments[i - 1]?.score ?? [0, 0];
  return [m[0] - b[0], m[1] - b[1]];
};

/** The play on top, with his face, in the words of the commentator. */
export function Top({ live, i, line, rival, paused, children }: { live: Live; i: number | null; line: Line; rival: Rival; paused: boolean; children?: ReactNode }) {
  const m = i === null ? null : live.moments[i], side: Side = m?.play?.side ?? 0, k = m?.play ? actorOf(live, i!) : -1;
  return (
    <div className={cx('pg-top', line.tone, m && side === 1 && 'him')}>
      {k >= 0 && <Face p={live.players[side][k]} size="lg" />}
      <div role="status">
        <span>
          {paused ? <em>Paused</em> : m && (side ? rival.code : usIn(rival).code)}
          {m && ` ${quarterName(m.quarter)} ${clockOf(m)}`}
        </span>
        <p key={`${i}${line.text}`}>
          <b>{line.text}</b>
          {line.more && <span>{line.more}</span>}
        </p>
      </div>
      {children}
    </div>
  );
}

const Row = memo(function Row({ live, i, who, film, onWatch }: { live: Live; i: number; who: string; film: boolean; onWatch: (i: number) => void }) {
  const m = live.moments[i], p = m.play!, got = gotAt(live, i), k = actorOf(live, i), { text, more } = retell(live, i), scored = got[0] + got[1] > 0, stop = / blocks | steals /.test(p.text);
  const inside = (
    <>
      <i>{clockOf(m)}</i>
      {(scored || stop) && k >= 0 ? <Face p={live.players[p.side][k]} size="sm" /> : <u />}
      <span>
        <b>{text}</b>
        {more && <small>{more}</small>}
      </span>
      {scored && (
        <strong className={cx(got[1] > got[0] && 'him')}>
          {m.score[0]}:{m.score[1]}
        </strong>
      )}
    </>
  );
  const c = cx('row', p.side === 1 && 'him', scored ? 'got' : !stop && 'quiet');
  return film ? (
    <button type="button" className={c} title="Watch this play" onClick={() => onWatch(i)}>
      <span className="visually-hidden">{who}</span>
      {inside}
      <Film />
    </button>
  ) : (
    <div className={c}>
      <span className="visually-hidden">{who}</span>
      {inside}
    </div>
  );
});
/** Everything before the play on top, the newest first. It makes room for the next one by moving down. */
export function Tape({ live, upTo, rival, notes, films, only, calm, onWatch }: { live: Live; upTo: number; rival: Rival; notes: Note[]; films: (i: number) => boolean; /** The plays worth a line, when the others were run over. */ only?: Set<number>; calm: boolean; onWatch: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null), list = useRef<HTMLOListElement>(null), high = useRef(0), was = useRef(upTo);
  useLayoutEffect(() => {
    const l = list.current!, h = l.offsetHeight, d = h - high.current;
    if (!calm && upTo === was.current + 1 && d > 0 && d < 200 && box.current!.scrollTop < 4) l.animate([{ transform: `translateY(${-d}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.3,1)' });
    high.current = h;
    was.current = upTo;
  }, [upTo, notes, calm]);
  const rows: ReactNode[] = [];
  for (let i = upTo - 1; i >= 0; i--) {
    const m = live.moments[i], next = live.moments[i + 1];
    if (next && next.quarter !== m.quarter) rows.push(<li key={`q${m.quarter}`} className="quarter">{`End of ${quarterName(m.quarter)}`}<b>{m.score.join(':')}</b></li>);
    // what was said after a play stands over it
    for (const n of notes) if (n.i === i) rows.push(<li key={`n${i}${n.text}`} className={cx('note', n.tone, n.sub && 'sub')}>{n.text}</li>);
    if (m.play && (!only || only.has(i))) rows.push(<li key={i}><Row live={live} i={i} who={m.play.side ? rival.code : usIn(rival).code} film={films(i)} onWatch={onWatch} /></li>);
  }
  return (
    <div className="pg-tape" ref={box} tabIndex={0} role="region" aria-label="The plays so far">
      <ol ref={list}>{rows}</ol>
    </div>
  );
}

/** One play, drawn. The game waits. `auto`: the last shot of a close game shows itself, and the score comes after it. */
export function Replay({ x, when, score, colours, line, before, auto, onClose }: { x: Highlight; when: string; /** On the board before it and after it. */ score: [string, string]; colours: { a: string; b: string }; line: Line; before?: string; auto?: boolean; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), floor = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), close = useRef(onClose), [seen, setSeen] = useState(!auto), [done, setDone] = useState(false);
  close.current = onClose;
  useBack(onClose);
  useEffect(() => {
    let alive = true;
    const s: Stage = createStage({ root: floor.current!, cast: x.spec.men!, faces: { plain: silhouette() }, colours, calm: reducedMotion(), onPlay: (p) => h.onPlay(p), onStep: (a, b) => h.onStep(a, b), onHit: () => (setSeen(true), h.react((x.what.pts ? x.what.side === 0 : x.what.side === 1) ? 'a' : 'b', auto ? 1 : 0.6)), onDone: () => alive && setDone(true) }), h = createPlayer(s.lab, 'a', 0);
    stage.current = s;
    s.play(x.spec, { from: 0, to: 0 });
    h.run(true);
    // the faces first, but nobody waits long for them
    const t0 = performance.now(), wait = window.setInterval(() => {
      if (!s.lab.loaded() && performance.now() - t0 < 1500) return;
      window.clearInterval(wait);
      s.run(true);
    }, 40);
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', key);
    return () => {
      alive = false;
      window.clearInterval(wait);
      window.removeEventListener('keydown', key);
      h.destroy();
      s.destroy();
    };
    // one play, one stage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x]);
  useEffect(() => {
    if (!auto || !done) return;
    const t = window.setTimeout(() => close.current(), 2200);
    return () => window.clearTimeout(t);
  }, [auto, done]);
  return (
    <div className="pg-sheet" role="dialog" aria-modal="true" aria-label="The play" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} tabIndex={-1} className="pg-replay">
        <div className="floor" ref={floor} />
        <p className={cx(seen && line.tone)} role="status">
          <span>
            {when}, {score[seen ? 1 : 0]}
          </span>
          <b>{seen ? line.text : before}</b>
        </p>
        <div className="pg-go">
          <button type="button" className="btn go" onClick={onClose}>
            {seen ? 'Back to the game' : 'Skip'}
          </button>
          {!auto && (
            <button type="button" className="btn line" onClick={() => (setDone(false), stage.current!.play(x.spec, { from: 0, to: 0 }), stage.current!.run(true))}>
              Again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
