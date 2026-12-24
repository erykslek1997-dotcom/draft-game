import { onSoundMuted, soundMuted, wakeAudio } from '../audio/context';
import { createHall, type Hall } from './sound';
import { soundtrack, type Cue } from './soundtrack';
import type { BuiltPlay, Lab } from './stage';

/** The hall while nothing happens, while a play builds, and under the card between two plays. */
const LEVEL = { idle: 0.3, build: 0.62, between: 0.2 };

const LOUD = 0.85;

/** Plays the sounds along with the picture. It follows the stage's own time, so a pause, 2× and slow
 * motion need nothing extra. `yours`: the end of the floor the user's five attacks; the hall is theirs. `more`: how much
 * louder the hall is tonight than on any other night. */
export function createPlayer(lab: Lab, yours: 'a' | 'b', more = 0) {
  let hall: Hall | null = null;
  let master: GainNode | null = null;
  let cues: Cue[] = [];
  let next = 0;
  let play: BuiltPlay | null = null;
  let on = false;
  let level = -1;

  const now = () => {
    const ac = wakeAudio();
    if (!ac) return null;
    if (!hall) {
      master = ac.createGain();
      master.gain.value = LOUD;
      master.connect(ac.destination);
      hall = createHall(ac, master, (make, n) => window.setTimeout(make, 250 * n));
    }
    return { hall, t: ac.currentTime + 0.005, playing: ac.state === 'running' };
  };
  const crowd = (to: number, seconds?: number) => {
    if (to === level) return;
    level = to;
    const a = now();
    if (a) a.hall.crowd(to * (1 + more), a.t, seconds);
  };
  const hush = () => {
    level = -1;
    // not through `now`: that gives nothing when the sound is off
    if (hall && master) hall.crowd(0, master.context.currentTime, 0.12);
  };
  const seen = () => {
    if (document.hidden) hush();
    else if (on) crowd(LEVEL.idle);
  };
  document.addEventListener('visibilitychange', seen);
  const off = onSoundMuted(() => {
    master?.gain.setTargetAtTime(soundMuted() ? 0 : LOUD, master.context.currentTime, 0.03);
    hush();
    if (on) crowd(LEVEL.idle);
  });

  return {
    onPlay(p: BuiltPlay) {
      play = p;
      cues = soundtrack(p, lab);
      next = 0;
    },
    onStep(t0: number, t: number) {
      if (!play) return;
      // a skip jumps over the sounds in between
      while (next < cues.length && cues[next].t < t0) next++;
      const a = next < cues.length && cues[next].t <= t ? now() : null;
      while (next < cues.length && cues[next].t <= t) {
        if (a?.playing) a.hall.cue(cues[next], a.t);
        next++;
      }
      crowd(t < play.hit && t > play.hit - 1.6 ? LEVEL.build : LEVEL.idle, 1.1);
    },
    /** The ball went in, or was blocked or stolen: `side` is the five it was good for. */
    react(side: 'a' | 'b', big: number) {
      const a = now();
      if (!a?.playing) return;
      if (side === yours) a.hall.roar(big + more / 2, a.t);
      else a.hall.groan(0.5 + big * 0.5, a.t);
    },
    /** The teams come out for a big one. */
    intro() {
      const a = now();
      if (a?.playing) a.hall.roar(1, a.t + 0.2);
    },
    /** The end of a quarter, or of the game. */
    horn(final: boolean, won: boolean) {
      const a = now();
      if (!a?.playing) return;
      a.hall.horn(a.t);
      if (final && won) {
        a.hall.roar(1.25 + more / 2, a.t + 0.5);
        a.hall.roar(0.9 + more / 2, a.t + 2.6);
      }
      else if (final) a.hall.groan(0.9, a.t + 0.5);
    },
    run(running: boolean) {
      on = running;
      if (running) crowd(LEVEL.idle);
      else hush();
    },
    between: () => {
      if (on) crowd(LEVEL.between);
    },
    destroy() {
      hush();
      document.removeEventListener('visibilitychange', seen);
      off();
      // the last horn and the cheer after it are heard to the end
      const last = hall;
      window.setTimeout(() => last?.close(), 5000);
      hall = null;
    },
  };
}
