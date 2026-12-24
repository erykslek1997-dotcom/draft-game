import { BRAND } from '../brand';
import type { LiveGameResult } from '../engine/liveGame';
import type { Highlight } from './highlights';
import { castFor, clutch, coloursFor, LOUDNESS, planFor } from './scene';
import { createHall } from './sound';
import { soundtrack, type Cue } from './soundtrack';
import { createStage, type Stage } from './stage';

/**
 * 2026-12-24: the best play of a game as a film to send to somebody: 9:16, with the score, the sound of the
 * hall and the final score at the end. It is not recorded off the screen: every picture is drawn for its own
 * moment and handed to the phone's encoder, so a slow phone only takes longer and never drops one.
 */
export interface ClipOf {
  game: LiveGameResult;
  short: [string, string];
  you: 0 | 1;
  /** What the game was: "Game 7", "Duel". */
  title: string;
  quarterOf: (quarter: number) => string;
  clockOf: (left: number, quarter: number) => string;
}

const FPS = 30;
/** How wide the picture is in the page's pixels (it is 9:16); the film has `R` dots for each. */
const W = 412;
const COURT = { y: 128, h: 400 };
/** No longer than this before the ball goes in, and the final score after the play. */
const LEAD_IN = 7;
const END_CARD = 2.4;

/** The play worth sending: loud, late in a close game, a change of the lead, and rather one of yours. */
export function bestPlay(game: LiveGameResult, plan: Highlight[], you: 0 | 1): Highlight | null {
  const worth = ({ i, what }: Highlight) => {
    if (what.kind === 'ft' || what.kind.startsWith('miss')) return -1;
    const [a, b] = [game.moments[i - 1]?.score ?? [0, 0], game.moments[i].score];
    const lead = Math.sign(a[0] - a[1]) !== Math.sign(b[0] - b[1]);
    const good = /block|steal/.test(what.kind) ? 1 - what.side : what.side;
    return LOUDNESS[what.kind] + (clutch(game, i) ? 0.4 : 0) + (lead && game.moments[i].quarter >= 3 ? 0.4 : 0) + (good === you ? 0.5 : 0);
  };
  return plan.reduce<Highlight | null>((best, h) => (worth(h) > (best ? worth(best) : 0) ? h : best), null);
}

interface Line {
  text: string;
  big: boolean;
}

/** Draws the film one picture after another. `frames` is known before the first one is drawn. */
export function createClip(of: ClipOf, canvas: HTMLCanvasElement, dots = 1080) {
  const { game, short, you } = of;
  const R = dots / W;
  canvas.width = dots;
  canvas.height = Math.round((dots * 16) / 9 / 2) * 2;
  const g = canvas.getContext('2d')!;
  const { cast, tip, plain } = castFor(game);
  const colours = coloursFor(you);
  let left = 0;
  let hit = -1;
  let done = false;
  let clock = 0;
  let line: Line = { text: '', big: false };
  let cues: Cue[] = [];
  let heard: { t: number; c: Cue }[] = [];
  const show: Stage = createStage({
    flat: { w: W, h: COURT.h, r: R },
    cast: cast.men(tip),
    faces: { plain },
    colours,
    calm: false,
    onClock: (s) => {
      left = s;
    },
    onSay: (text, big) => {
      line = { text, big };
    },
    onHit: () => {
      hit = clock;
    },
    onPlay: (p) => {
      cues = soundtrack(p, show.lab);
    },
    onStep: (t0, t) => cues.forEach((c) => c.t > t0 && c.t <= t && heard.push({ t: clock, c })),
    onDone: () => {
      done = true;
    },
  });
  const play = bestPlay(game, planFor(game, show.lab, cast, short), you);
  if (!play) {
    show.destroy();
    return null;
  }
  const m = game.moments[play.i];
  const p = game.moments[play.i - 1];
  const begin = () => {
    hit = -1;
    done = false;
    clock = 0;
    line = { text: '', big: false };
    heard = [];
    show.play({ ...play.spec }, { from: p && p.quarter === m.quarter ? Math.max(p.left, m.left) : m.left + 14, to: m.left });
  };
  const next = (look: boolean) => {
    show.advance(1 / FPS, look);
    clock += 1 / FPS;
  };
  // once through without drawing: how long it takes with its slow motion, and when each sound is heard
  begin();
  while (!done && clock < 30) next(false);
  const skip = Math.max(0, Math.floor((hit - LEAD_IN) * FPS));
  const action = Math.round(clock * FPS) - skip;
  const frames = action + Math.round(END_CARD * FPS);
  const at = (t: number) => t - skip / FPS;
  const sounds = heard.map(({ t, c }) => ({ t: at(t), c })).filter((x) => x.t >= 0);
  const cheer = at(hit);
  const good = (/block|steal/.test(play.what.kind) ? 1 - play.what.side : play.what.side) === you;

  const font = (size: number, weight = 800) => `${weight} ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  const text = (t: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = 'left', room = Infinity, weight = 800) => {
    g.font = font(size, weight);
    const wide = g.measureText(t).width;
    if (wide > room) g.font = font((size * room) / wide, weight);
    g.fillStyle = colour;
    g.textAlign = align;
    g.fillText(t, x, y);
  };
  /** Two lines at most, smaller letters before a third. */
  const wrap = (t: string, size: number, room: number): { lines: string[]; size: number } => {
    g.font = font(size);
    const lines = [''];
    for (const w of t.split(' ')) {
      const l = lines[lines.length - 1];
      if (l && g.measureText(`${l} ${w}`).width > room) lines.push(w);
      else lines[lines.length - 1] = l ? `${l} ${w}` : w;
    }
    return lines.length > 2 && size > 14 ? wrap(t, size - 2, room) : { lines, size };
  };
  const bar = (score: readonly [number, number], since: number) => {
    const y = 84;
    const h = 44;
    const mid = 92;
    const side = (W - mid) / 2;
    ([0, 1] as const).forEach((k) => {
      g.fillStyle = k ? colours.b : colours.a;
      g.fillRect(k ? W - side : 0, y, side, h);
      text(short[k].toUpperCase(), k ? W - 12 : 12, y + 30, 21, '#fff', k ? 'right' : 'left', side - 74);
      // the board jumps when it moves
      const grew = score[k] !== (p?.score[k] ?? 0) ? Math.max(0, 1 - since * 3) : 0;
      text(String(score[k]), k ? W - side + 10 : side - 10, y + 33, 32 * (1 + grew * 0.35), '#fff', k ? 'left' : 'right');
    });
    g.fillStyle = '#F3EFE2';
    g.fillRect(side, y, mid, h);
    text(`${of.quarterOf(m.quarter)} ${of.clockOf(left, m.quarter)}`, W / 2, y + 29, 20, '#0C0D11', 'center', mid - 10, 700);
  };

  /** Picture number `n`; they have to be asked for in order. */
  const draw = (n: number) => {
    if (n === 0) {
      begin();
      for (let i = 0; i < skip; i++) next(false);
    }
    const over = n - action;
    // the men stand there under the final score
    next(true);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#0B0D11';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(show.canvas, 0, Math.round(COURT.y * R));
    g.setTransform(R, 0, 0, R, 0, 0);
    text(BRAND.toUpperCase(), 12, 70, 28, '#E5C06A');
    text(of.title, W - 12, 69, 18, '#A9A698', 'right', 220, 700);
    const scored = hit >= 0;
    bar(scored ? m.score : (p?.score ?? [0, 0]), clock - hit);
    const y = COURT.y + COURT.h;
    g.fillStyle = line.big ? '#E5C06A' : '#F3EFE2';
    g.fillRect(0, y, W, 84);
    const say = wrap(line.big ? line.text.toUpperCase() : line.text, line.big ? 30 : 22, W - 32);
    say.lines.forEach((l, i) => text(l, 16, y + 42 + say.size * 0.36 + (i - (say.lines.length - 1) / 2) * say.size * 1.08, say.size, '#0C0D11', 'left', W - 32, line.big ? 800 : 600));
    if (over >= 0) {
      const u = Math.min(1, over / (FPS * 0.35));
      g.globalAlpha = u;
      // over everything: the score up there is the one from the play
      g.fillStyle = 'rgba(11,13,17,.93)';
      g.fillRect(0, 0, W, (W * 16) / 9);
      const rise = (1 - u) ** 2 * 18;
      const c = (W * 8) / 9 + rise;
      text(of.title ? `FINAL · ${of.title.toUpperCase()}` : 'FINAL', W / 2, c - 92, 22, '#E5C06A', 'center', W - 80);
      ([0, 1] as const).forEach((k) => {
        const won = game.final[k] > game.final[1 - k];
        const row = c - 34 + k * 66;
        text(short[k].toUpperCase(), 40, row, 44, won ? '#F3EFE2' : '#8A8374', 'left', 230);
        text(String(game.final[k]), W - 40, row, 56, won ? '#F3EFE2' : '#8A8374', 'right');
      });
      text(BRAND.toUpperCase(), W / 2, c + 116, 36, '#E5C06A', 'center');
      g.globalAlpha = 1;
    }
  };

  return {
    play,
    frames,
    seconds: frames / FPS,
    draw,
    /** The letters and the faces are there. */
    async ready() {
      await Promise.all([document.fonts.load(font(20)), document.fonts.load(font(20, 700)), document.fonts.load(font(20, 600))]).catch(() => undefined);
      const end = performance.now() + 6000;
      while (!show.lab.loaded() && performance.now() < end) await new Promise((r) => window.setTimeout(r, 50));
    },
    /** What the hall sounded like, worked out in one go. */
    async sound(): Promise<AudioBuffer | null> {
      try {
        const ac = new OfflineAudioContext(2, Math.ceil((frames / FPS) * 48000), 48000);
        const out = ac.createGain();
        const end = frames / FPS;
        out.gain.setValueAtTime(0.9, Math.max(0, end - 0.6));
        out.gain.linearRampToValueAtTime(0.0001, end);
        out.connect(ac.destination);
        const hall = createHall(ac, out);
        hall.crowd(0.42, 0, 0.01);
        for (const { t, c } of sounds) hall.cue(c, t);
        if (good) hall.roar(LOUDNESS[play.what.kind] + 0.25, cheer);
        else hall.groan(0.9, cheer);
        const made = await ac.startRendering();
        // the loudest moment sits a little under full, so the encoder has room and nothing crackles
        const sides = Array.from({ length: made.numberOfChannels }, (_, i) => made.getChannelData(i));
        const top = sides.reduce((m, d) => d.reduce((x, v) => Math.max(x, Math.abs(v)), m), 0);
        if (top > 0.8) for (const d of sides) for (let i = 0; i < d.length; i++) d[i] *= 0.8 / top;
        return made;
      } catch {
        return null;
      }
    },
    destroy: () => show.destroy(),
  };
}

export class NoFilm extends Error {}

/** The whole film as an MP4. `onDrawn` says how much of it is ready, 0 to 1. */
export async function filmClip(of: ClipOf, canvas: HTMLCanvasElement, onDrawn: (part: number) => void, signal: AbortSignal): Promise<Blob> {
  try {
    return await film(of, canvas, onDrawn, signal, true);
  } catch (e) {
    if (signal.aborted || e instanceof NoFilm) throw e;
    // a phone that says it can write the sound and then cannot still gets its film, a silent one
    console.error('the film with sound', e);
    return film(of, canvas, onDrawn, signal, false);
  }
}

async function film(of: ClipOf, canvas: HTMLCanvasElement, onDrawn: (part: number) => void, signal: AbortSignal, loud: boolean): Promise<Blob> {
  const { AudioBufferSource, BufferTarget, CanvasSource, canEncodeAudio, canEncodeVideo, Mp4OutputFormat, Output } = await import('mediabunny');
  let dots = 1080;
  const can = (d: number) => canEncodeVideo('avc', { width: d, height: (d * 16) / 9, bitrate: 8e6 });
  if (!(await can(dots))) dots = 720;
  if (dots === 720 && !(await can(dots))) throw new NoFilm();
  const clip = createClip(of, canvas, dots);
  if (!clip) throw new NoFilm();
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  try {
    await clip.ready();
    const sound = loud ? await clip.sound() : null;
    let audio: InstanceType<typeof AudioBufferSource> | null = null;
    if (sound) {
      const aac = () => canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 128000 });
      // iPhones before iOS 26 and Firefox have no encoder for the sound: ours, only when it is needed
      if (!(await aac())) await import('@mediabunny/aac-encoder').then((x) => x.registerAacEncoder()).catch(() => undefined);
      if (await aac()) audio = new AudioBufferSource({ codec: 'aac', bitrate: 128000 });
    }
    const video = new CanvasSource(canvas, { codec: 'avc', bitrate: dots === 1080 ? 8e6 : 5e6, keyFrameInterval: 2 });
    output.addVideoTrack(video, { frameRate: FPS });
    if (audio) output.addAudioTrack(audio);
    await output.start();
    if (audio) await audio.add(sound!);
    let rest = performance.now();
    for (let n = 0; n < clip.frames; n++) {
      if (signal.aborted) throw new DOMException('Closed', 'AbortError');
      clip.draw(n);
      await video.add(n / FPS, 1 / FPS);
      onDrawn((n + 1) / clip.frames);
      // let the page breathe: the picture on the screen and the Close button
      if (performance.now() - rest > 40) {
        await new Promise((r) => window.setTimeout(r, 0));
        rest = performance.now();
      }
    }
    await output.finalize();
    return new Blob([target.buffer!], { type: 'video/mp4' });
  } catch (e) {
    await output.cancel().catch(() => undefined);
    throw e;
  } finally {
    clip.destroy();
  }
}
