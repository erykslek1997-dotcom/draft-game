import { reducedMotion, subscribeSettings } from '../settings';
import { moodNow, onMood, takeGlint } from './groundMood';
import { paintGround, type Word } from './groundPaint';

/** The ground's canvas, and what it needs to know of the page: its size, the game's mood, whether anyone is looking. `groundPaint.ts` draws it. */
export function layGround(alone = true): void {
  const canvas = document.createElement('canvas'), off = new AbortController(), page = { signal: off.signal };
  let say: ((word: Word) => void) | null = null, quit = () => {};
  const gone = (again?: boolean) => {
    off.abort();
    quit();
    canvas.remove();
    // a browser whose workers cannot do it may still do it here
    if (again) layGround(false);
  };
  // it comes up out of the black once there is a picture
  const there = () => canvas.classList.add('there');
  canvas.className = 'ground';
  canvas.setAttribute('aria-hidden', 'true');
  if (alone && 'transferControlToOffscreen' in canvas && typeof Worker !== 'undefined') {
    try {
      const worker = new Worker(new URL('./ground.worker.ts', import.meta.url), { type: 'module' }), sheet = canvas.transferControlToOffscreen();
      worker.onmessage = ({ data }) => (data === 'there' ? there() : gone(data === 'none'));
      worker.onerror = () => gone(true);
      quit = () => worker.terminate();
      worker.postMessage(sheet, [sheet]);
      say = (word) => worker.postMessage(word);
    } catch {
      return layGround(false);
    }
  } else say = paintGround(canvas, () => gone(), there);
  if (!say) return;
  document.body.prepend(canvas);

  const tell = say, size = () => {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    tell({ size: { w: Math.round(canvas.clientWidth * scale), h: Math.round(canvas.clientHeight * scale), scale } });
  };
  const mood = () => tell({ mood: moodNow(), glint: takeGlint() }), run = () => tell({ run: document.hidden ? 'off' : reducedMotion() ? 'still' : 'on' });
  const ends = [onMood(mood), subscribeSettings(run)];
  off.signal.addEventListener('abort', () => ends.forEach((end) => end()));
  document.addEventListener('visibilitychange', run, page);
  window.addEventListener('resize', size, page);
  size();
  mood();
  run();
}
