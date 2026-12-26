/**
 * One audio context and one mute for the whole game: the Draw Five table (`components/deckSounds.ts`)
 * and the drawn highlights (`broadcast/sound.ts`). Everything is synthesized, no files. A browser lets
 * it play only once it was started inside a click: call `wakeAudio` there.
 */
const MUTE_KEY = 'draftverse.drawMuted';

let context: AudioContext | null = null;
let muted = (() => {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
})();
const listeners = new Set<() => void>();

export const soundMuted = () => muted;

export function setSoundMuted(value: boolean): void {
  muted = value;
  try {
    window.localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    // storage blocked: the choice lasts for this visit
  }
  if (!value) wakeAudio();
  listeners.forEach((l) => l());
}

export function onSoundMuted(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The context, started if it can be; `null` when the sound is off or the browser has none. */
export function wakeAudio(): AudioContext | null {
  if (muted) return null;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!context && Ctor) context = new Ctor();
    if (context && context.state !== 'running') void context.resume().catch(() => undefined);
    return context;
  } catch {
    return null;
  }
}
