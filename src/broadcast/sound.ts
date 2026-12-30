import type { Cue } from './soundtrack';

/**
 * 2026-12-24: the hall of the drawn highlights. The ball, the rim, the shoes, the crowd and the horn are
 * all made here out of tones and noise; no recordings. `t` is always the context's own time, so the
 * same hall can be rendered offline and measured (`scripts/testSound.ts`).
 */
export interface Hall {
  cue(c: Pick<Cue, 'k' | 'v'>, t: number): void;
  /** The crowd at `level` 0–1 (about .3 is a hall talking), reached over `seconds`. */
  crowd(level: number, t: number, seconds?: number): void;
  /** Up on their feet, or the sound of a hall that wanted something else. */
  roar(size: number, t: number): void;
  groan(size: number, t: number): void;
  horn(t: number): void;
  /** Everybody has gone home. */
  close(): void;
}

const SECONDS = 4;
/** The crowd has nothing above 8 kHz in it: half the usual rate, and half the work when a game opens. */
const CROWD_RATE = 22050;

/** Quick noise from -1 to 1; there are a few million of these. */
let seed = 20261224;
const rnd = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed / 2147483648;
};

/** A stretch of noise that can go round and round: its end runs into its beginning. */
function loop(ac: BaseAudioContext, rate: number, make: (rate: number, n: number) => Float32Array): AudioBuffer {
  const n = SECONDS * rate;
  const fade = Math.floor(0.4 * rate);
  const raw = make(rate, n + fade);
  const buffer = ac.createBuffer(1, n, rate);
  const d = buffer.getChannelData(0);
  let top = 0;
  for (let i = 0; i < n; i++) {
    const u = Math.min(1, i / fade);
    d[i] = raw[i] * Math.sqrt(u) + (i < fade ? raw[n + i] * Math.sqrt(1 - u) : 0);
    top = Math.max(top, Math.abs(d[i]));
  }
  for (let i = 0; i < n; i++) d[i] /= top || 1;
  return buffer;
}

/** A lot of people talking: bands of noise around the pitch of voices, each coming and going. */
const voices = (rate: number, n: number) => {
  const out = new Float32Array(n);
  for (let k = 0; k < 11; k++) {
    const f = 220 * 1.22 ** k;
    const r = 0.97;
    const c = 2 * r * Math.cos((2 * Math.PI * f) / rate);
    const speed = 1.4 + ((k * 37) % 23) / 10;
    let a = 0;
    let b = 0;
    const loud = 1 / (1 + (f / 900) ** 2);
    const rr = r * r;
    let gain = 0;
    for (let i = 0; i < n; i++) {
      // it swells slowly: often enough every 64 samples
      if ((i & 63) === 0) gain = loud * (0.55 + 0.45 * Math.sin((i / rate) * speed * 2 * Math.PI + k * 1.9));
      const y = rnd() + c * a - rr * b;
      b = a;
      a = y;
      out[i] += y * gain;
    }
  }
  return out;
};

/** Hands clapping, a few thousand times. */
const claps = (rate: number, n: number) => {
  const out = new Float32Array(n);
  const count = Math.floor((n / rate) * 420);
  for (let k = 0; k < count; k++) {
    const at = Math.floor(Math.random() * n);
    let loud = 0.2 + Math.random() ** 3;
    const long = Math.floor((0.004 + Math.random() * 0.009) * rate);
    const fade = Math.exp(-1 / long);
    for (let i = 0; i < long * 4 && at + i < n; i++) {
      out[at + i] += rnd() * loud;
      loud *= fade;
    }
  }
  return out;
};

/** `later` puts off the slow parts, so that a phone does not stand still while a game opens. */
export function createHall(ac: BaseAudioContext, out: AudioNode, later: (make: () => void, n: number) => void = (make) => make()): Hall {
  const noise = loop(ac, ac.sampleRate, (_, n) => {
    const d = new Float32Array(n);
    for (let i = 0; i < n; i++) d[i] = rnd();
    return d;
  });
  // nothing gets louder than the phone can play
  const limit = ac.createDynamicsCompressor();
  limit.threshold.value = -10;
  limit.ratio.value = 12;
  limit.attack.value = 0.002;
  limit.release.value = 0.2;
  limit.connect(out);
  const dry = ac.createGain();
  dry.connect(limit);
  // the size of the room: what happens on the floor comes back from the stands
  const room = ac.createConvolver();
  const tail = ac.createBuffer(2, Math.floor(ac.sampleRate * 1.3), ac.sampleRate);
  const fade = Math.exp(-1 / (0.3 * ac.sampleRate));
  for (let ch = 0; ch < 2; ch++) {
    const d = tail.getChannelData(ch);
    let fall = 1;
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      low += (rnd() - low) * 0.35;
      d[i] = i < 0.012 * ac.sampleRate ? 0 : low * fall;
      fall *= fade;
    }
  }
  room.buffer = tail;
  const wet = ac.createGain();
  wet.gain.value = 0.32;
  dry.connect(room).connect(wet).connect(limit);

  const env = (t: number, peak: number, attack: number, decay: number, to: AudioNode = dry) => {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(to);
    return g;
  };
  const tone = (t: number, f: number, dur: number, vol: number, type: OscillatorType = 'sine', slide?: number, attack = 0.002) => {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    o.connect(env(t, vol, attack, dur));
    o.start(t);
    o.stop(t + attack + dur + 0.02);
  };
  const hiss = (t: number, f: number, dur: number, vol: number, q = 1, type: BiquadFilterType = 'bandpass', slide?: number, attack = 0.002, source = noise, to?: AudioNode) => {
    const s = ac.createBufferSource();
    s.buffer = source;
    s.loop = true;
    const b = ac.createBiquadFilter();
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f, t);
    if (slide) b.frequency.exponentialRampToValueAtTime(slide, t + attack + dur);
    s.connect(b).connect(env(t, vol, attack, dur, to));
    s.start(t, Math.random() * (SECONDS - 0.5));
    s.stop(t + attack + dur + 0.02);
  };
  // never twice exactly the same
  const near = (x: number, by = 0.06) => x * (1 + (Math.random() * 2 - 1) * by);

  // the crowd: always there, louder and quieter
  const bed = ac.createGain();
  bed.gain.value = 0;
  bed.connect(limit);
  let talk = noise;
  let hands = noise;
  let gone = false;
  const s = ac.createBufferSource();
  s.loop = true;
  s.connect(bed);
  later(() => {
    if (gone) return;
    s.buffer = talk = loop(ac, CROWD_RATE, voices);
    s.start();
  }, 1);
  later(() => {
    hands = loop(ac, CROWD_RATE, claps);
  }, 2);

  return {
    cue({ k, v }, t) {
      if (k === 'bounce') {
        // the thump, and the slap a phone's small speaker can play
        tone(t, near(140), 0.1, 0.5 * v, 'sine', 70);
        tone(t, near(470), 0.065, 0.55 * v, 'triangle', 280);
        hiss(t, near(1100), 0.04, 0.95 * v, 0.7);
      } else if (k === 'catch') {
        hiss(t, near(1000, 0.15), 0.05, 0.8 * v, 0.8);
        tone(t, near(330), 0.05, 0.16 * v, 'triangle', 210);
      } else if (k === 'swish') {
        hiss(t, near(4200), 0.26, 0.85 * v, 0.8, 'bandpass', 1900, 0.03);
        hiss(t + 0.05, 6800, 0.14, 0.26 * v, 0.7, 'bandpass', 3600, 0.02);
      } else if (k === 'rim') {
        for (const [f, d, a] of [[392, 0.34, 0.24], [1046, 0.26, 0.13], [1730, 0.18, 0.08]]) tone(t, near(f, 0.02), d, a * v, 'triangle');
        tone(t, 150, 0.09, 0.3 * v, 'sine', 90);
      } else if (k === 'slam') {
        tone(t, 96, 0.22, 0.8 * v, 'sine', 46);
        hiss(t, 1500, 0.09, 0.55 * v, 0.6);
        // the rim snaps back and rattles
        [0, 0.09, 0.19, 0.31].forEach((d, i) => {
          for (const [f, a] of [[318, 0.26], [742, 0.16], [1390, 0.1]]) tone(t + d, near(f, 0.03), 0.2, (a * v) / (1 + i * 0.7), 'triangle');
        });
        hiss(t + 0.03, 3600, 0.24, 0.3 * v, 0.8, 'bandpass', 1800, 0.03);
      } else if (k === 'block') {
        hiss(t, 1250, 0.08, 1.4 * v, 0.6);
        tone(t, 210, 0.09, 0.42 * v, 'triangle', 110);
      } else if (k === 'steal') {
        hiss(t, 1500, 0.06, 1.5 * v, 0.8);
        hiss(t + 0.07, 1100, 0.05, 0.8 * v, 0.8);
        tone(t, 360, 0.06, 0.2 * v, 'triangle', 220);
      } else {
        const f = near(2150, 0.2);
        tone(t, f, 0.075, 0.085 * v, 'triangle', f * near(1.24, 0.1), 0.012);
        hiss(t, f * 1.1, 0.08, 0.16 * v, 9, 'bandpass', f * 1.35, 0.01);
      }
    },
    crowd(level, t, seconds = 0.6) {
      const g = bed.gain;
      // hold what it is right now, then go: not every browser has cancelAndHoldAtTime
      const now = g.value;
      g.cancelScheduledValues(t);
      g.setValueAtTime(now, t);
      g.linearRampToValueAtTime(level * 0.42, t + seconds);
    },
    roar(size, t) {
      const long = 1.3 + size * 1.5;
      hiss(t, 620, long, 0.85 * size, 0.5, 'bandpass', 900, 0.16, talk, limit);
      hiss(t, 1300, long * 0.8, 0.5 * size, 0.6, 'bandpass', 1000, 0.22, noise, limit);
      hiss(t + 0.25, 1900, long * 1.25, 0.6 * size, 0.4, 'bandpass', undefined, 0.4, hands, limit);
      // a few whistles in the big ones
      if (size > 0.8) for (let i = 0; i < 3; i++) tone(t + 0.4 + Math.random() * 1.1, near(2300, 0.12), 0.32, 0.028, 'sine', near(2900, 0.1), 0.05);
    },
    groan(size, t) {
      hiss(t, 520, 0.9, 0.5 * size, 0.9, 'bandpass', 300, 0.14, talk, limit);
    },
    horn(t) {
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.15, t + 0.03);
      g.gain.setValueAtTime(0.15, t + 0.95);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
      const b = ac.createBiquadFilter();
      b.type = 'lowpass';
      b.frequency.value = 1500;
      for (const f of [233, 294, 349.5]) {
        const o = ac.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.connect(b);
        o.start(t);
        o.stop(t + 1.2);
      }
      b.connect(g).connect(dry);
    },
    close() {
      gone = true;
      if (s.buffer) s.stop();
      limit.disconnect();
    },
  };
}
