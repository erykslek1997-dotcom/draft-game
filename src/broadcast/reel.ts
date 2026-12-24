import type { LiveGameResult } from '../engine/liveGame';
import type { Highlight } from './highlights';
import type { BuiltPlay, Stage } from './stage';

/** How long the clock takes to run on to the next play, and between two plays close together. */
const RUN_MS = 1300;
const SHORT_RUN_MS = 700;

export interface ReelView {
  score(s: readonly [number, number]): void;
  clock(left: number, quarter: number): void;
  /** The card over the court while the game runs on; `null` takes it away. */
  ahead(next: { left: number; quarter: number; note: string } | null): void;
  /** Play number `k` of the list is on. */
  playing(k: number): void;
  /** So many of the game's moments are out. */
  shown(n: number): void;
  scored(side: 0 | 1): void;
  /** What the play was about has just happened. */
  hit(h: Highlight): void;
  /** A quarter ran out while the clock ran on, or the game is over. */
  horn(final: boolean): void;
  /** The game is over: draw the winners. */
  joy(): void;
  /** They have been seen, there is nothing more to show. */
  over(): void;
}

/** Plays the highlights one after another: the clock and the score run on to a play, the stage draws
 * it, the board moves when the ball goes in, and the next one follows or grows out of it. */
export function createReel(game: LiveGameResult, plan: Highlight[], stage: Stage, view: ReelView, leads: (score: readonly [number, number]) => string) {
  const { moments } = game;
  const total = moments.length;
  let at = -1;
  let raf = 0;
  let timer = 0;
  let paused = false;
  let over = false;
  // the first play stands on the floor and waits
  let ready: (() => void) | null = null;
  let now = { left: game.gameSeconds, quarter: 0 };
  let board: [number, number] = [0, 0];
  let finishRun: (() => void) | null = null;

  const stop = () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(timer);
    finishRun = null;
    ready = null;
  };
  const end = () => {
    if (over) return;
    over = true;
    // the last play may have been skipped before its ball went in
    const last = moments[total - 1];
    board = [...game.final];
    now = { left: last.left, quarter: last.quarter };
    view.score(board);
    view.clock(last.left, last.quarter);
    view.shown(total);
    view.horn(true);
    view.joy();
    stage.run(!paused);
  };
  const leave = () => {
    stage.run(false);
    view.over();
  };
  /** The clock and the score run on until the first `n` moments are out. */
  const runOn = (n: number, note: string, then: () => void) => {
    const m = moments[Math.max(0, n - 1)];
    const later = (x: { left: number; quarter: number }, y: { left: number; quarter: number }) => x.quarter > y.quarter || (x.quarter === y.quarter && x.left < y.left);
    const steps = moments.slice(0, n).filter((x) => later(x, now));
    const long = steps.length > 2 ? RUN_MS : SHORT_RUN_MS;
    view.ahead({ left: m.left, quarter: m.quarter, note });
    let gone = 0;
    let quarter = now.quarter;
    let last = performance.now();
    finishRun = () => {
      stop();
      now = { left: m.left, quarter: m.quarter };
      board = n > 0 ? m.score : [0, 0];
      view.score(board);
      if (n > 0) view.clock(m.left, m.quarter);
      view.shown(n);
      view.ahead(null);
      then();
    };
    const frame = (t: number) => {
      if (!paused) gone += t - last;
      last = t;
      if (gone >= long) return finishRun?.();
      const x = steps[Math.floor((gone / long) * steps.length)];
      if (x) {
        view.score(x.score);
        view.clock(x.left, x.quarter);
        if (x.quarter !== quarter && gone > 0) view.horn(false);
        quarter = x.quarter;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  };
  const draw = (k: number, flow: boolean) => {
    const h = plan[k];
    const m = moments[h.i];
    const p = moments[h.i - 1];
    at = k;
    now = { left: m.left, quarter: m.quarter };
    view.playing(k);
    stage.play(h.spec, { from: p && p.quarter === m.quarter ? Math.max(p.left, m.left) : m.left + 14, to: m.left, flow });
    stage.run(!paused);
  };
  const show = (k: number, cut: boolean) => {
    window.clearTimeout(timer);
    if (k >= plan.length) {
      const seen = plan.length ? plan[plan.length - 1].i + 1 : 0;
      if (seen >= total) timer = window.setTimeout(end, 900);
      else runOn(total, 'To the final buzzer', end);
      return;
    }
    const h = plan[k];
    if (h.flow && !cut) return draw(k, true);
    runOn(h.i, h.i === 0 ? 'Tip-off' : leads(moments[h.i - 1].score), () => draw(k, false));
  };

  return {
    /** The floor with the first play waiting on it, then the reel from the first play at or after `from`. */
    start(from: number, wait = 900) {
      const k = Math.max(0, plan.findIndex((h) => h.i >= from));
      if (!plan.length) return runOn(total, 'To the final buzzer', end);
      stage.play(plan[k].spec, { from: 0, to: 0 });
      view.clock(game.gameSeconds, 0);
      ready = () => {
        stop();
        show(k, true);
      };
      timer = window.setTimeout(ready, wait);
    },
    hit() {
      const h = plan[at];
      // a play somebody has already jumped away from no longer counts
      if (!h || finishRun || over) return;
      board = moments[h.i].score;
      view.score(board);
      if (h.what.pts > 0) view.scored(h.what.side);
      view.shown(h.i + 1);
      view.hit(h);
    },
    done: () => {
      if (over) leave();
      else if (!finishRun) show(at + 1, false);
    },
    clock: (left: number) => {
      if (at >= 0 && !finishRun && !over) view.clock(left, now.quarter);
    },
    /** On to the finish of this play, or to the next one. */
    skip() {
      // somebody tapping through the plays does not mean the winners as well
      if (over) {
        if (stage.state.t > 0.8) leave();
        return;
      }
      if (ready) return ready();
      if (finishRun) return finishRun();
      const { t, over: seen, play } = stage.state;
      const last = (play as (BuiltPlay & { last?: number }) | null)?.last ?? 0;
      if (play && !seen && t < last - 1.7) stage.skip();
      else {
        if (!seen) stage.run(false);
        // after the last play every tap would only put the end off again
        if (at + 1 >= plan.length && plan[at] && plan[at].i + 1 >= total) {
          stop();
          end();
        } else show(at + 1, false);
      }
    },
    jump(k: number) {
      stop();
      over = false;
      stage.run(false);
      const h = plan[k];
      const q = moments[h.i].quarter;
      // the score runs again from the start of that part of the game
      const q0 = moments.findIndex((m) => m.quarter === q);
      board = q0 > 0 ? moments[q0 - 1].score : [0, 0];
      now = { quarter: q, left: moments[q0].left + 1 };
      view.score(board);
      show(k, true);
    },
    pause(on: boolean) {
      paused = on;
      stage.run(!on && !finishRun && (at >= 0 || over));
    },
    destroy: stop,
  };
}
