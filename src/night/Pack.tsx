import { useEffect, useId, useRef, type PointerEvent as Point } from 'react';
import type { Position } from '../data/schema';
import { deckSfx } from '../components/deckSounds';
import { BRAND } from '../brand';
import { buzz, cx } from './frame';
import facePG from './packs/PG.webp';
import goldPG from './packs/PG-gold.webp';
import redPG from './packs/PG-machine.webp';
import faceSG from './packs/SG.webp';
import goldSG from './packs/SG-gold.webp';
import redSG from './packs/SG-machine.webp';
import faceSF from './packs/SF.webp';
import goldSF from './packs/SF-gold.webp';
import redSF from './packs/SF-machine.webp';
import facePF from './packs/PF.webp';
import goldPF from './packs/PF-gold.webp';
import redPF from './packs/PF-machine.webp';
import faceC from './packs/C.webp';
import goldC from './packs/C-gold.webp';
import redC from './packs/C-machine.webp';
import artPG from './packs/art-PG.webp';
import artSG from './packs/art-SG.webp';
import artSF from './packs/art-SF.webp';
import artPF from './packs/art-PF.webp';
import artC from './packs/art-C.webp';
import artGold from './packs/art-gold.webp';
import artMachine from './packs/art-machine.webp';

/**
 * A sealed pack (2026-12-30, the user: "W Draw Five mi brakuje że np otwieramy paczkę z graczami i kontrolujemy kiedy się
 * otwiera"). It tears as far as you pull: stop half way and it stays half open. A tap tears the whole of it.
 */
export interface PackPrint {
  /** What is in it, a word a line. */
  name: string;
  /** Under the name, small. */
  lines: string[];
  /** The daily's pack is black and gold, the Machine's dark with red on it. */
  look?: 'gold' | 'machine';
  /** Whose cards are in it: every position has a colour and a great one of its own. */
  pos?: Position;
}

const W = 220, H = 308, /** Where it tears. */ TEAR = 54, /** The strip over it, with its teeth. */ CAP = 63;
/** The torn edge, the same one on both pieces. */
const EDGE = Array.from({ length: 23 }, (_, i): [number, number] => [(i * W) / 22, TEAR + (i % 2 ? 2.6 : -1.4) + 1.7 * Math.sin(i * 2.1)]);
const teeth = (y: number, d: number) => Array.from({ length: 23 }, (_, i) => `${(i * W) / 22},${y + (i % 2 ? d : 0)}`);
const SHAPE = `M${teeth(4, -4).join(' L')} L${W},${H - 4} L${teeth(H - 4, 4).reverse().join(' L')} Z`;
const px = (x: number, y: number) => `${((x / W) * 100).toFixed(2)}% ${((y / H) * 100).toFixed(2)}%`;
/** The upper piece from x to x, and all that lies under the tear. */
const strip = (a: number, b: number) => `polygon(${[px(a, -20), px(b, -20), px(b, TEAR), ...EDGE.filter(([x]) => x > a && x < b).reverse().map(([x, y]) => px(x, y)), px(a, TEAR)].join(', ')})`;
// a little under the strip: cut on the same line, the two let a dark hair through on pale paper
const BODY = `polygon(${[...EDGE.map(([x, y]) => px(x, y - 1.4)), px(W, H + 10), px(0, H + 10)].join(', ')})`;

/** A great one of each position in points of light, on the three kinds of pack: the same place and size on every one. */
const FACE: Record<Position, { url: string; gold: string; machine: string }> = {
  PG: { url: facePG, gold: goldPG, machine: redPG },
  SG: { url: faceSG, gold: goldSG, machine: redSG },
  SF: { url: faceSF, gold: goldSF, machine: redSF },
  PF: { url: facePF, gold: goldPF, machine: redPF },
  C: { url: faceC, gold: goldC, machine: redC },
};
/** What a pack is made of: one sheet of dark steel, drawn with arithmetic, in the colour of its position (a material of its own for each, fire and lightning
 * and the rest, was "przesadzone"); the daily's in gold, the Machine's in red. And its light: the words, the line, the wall behind the man. */
const LOOKS = {
  PG: { art: artPG, light: '#CFE3F0' },
  SG: { art: artSG, light: '#F0DCBE' },
  SF: { art: artSF, light: '#D2EBDD' },
  PF: { art: artPF, light: '#DFD6F2' },
  C: { art: artC, light: '#E6EAEE' },
  gold: { art: artGold, light: '#F6E3B0' },
  machine: { art: artMachine, light: '#F0A79C' },
};
/** The print of it, as one drawing: every piece is this drawing cut another way, so nothing shows before it tears.
 * 2027-01-01, the user on the packs by position: "twarze graczy mogą być bardziej w tle", "może zamiast PRIMEBALL to tam
 * pozycja?", "Primeball może jeszcze w tle za graczem jakoś?", and after the special cards' grounds: "pokaż te paczki". */
function PackArt({ name, lines, look, pos = 'PG', top: cap }: PackPrint & { /** Only what lies over the tear, for the strip: a sixth of the drawing to paint again as it tears. */ top?: boolean }) {
  const id = useId(), { art, light } = LOOKS[look ?? pos], face = FACE[pos], two = lines.length > 1, word = look === 'machine' ? 'THE MACHINE' : BRAND.toUpperCase();
  return (
    <svg viewBox={`0 0 ${W} ${cap ? CAP : H}`} style={cap ? { height: `${(CAP / H) * 100}%` } : undefined} aria-hidden>
      <defs>
        {/* the light across it, and down it */}
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="0.06">
          {([[0, '#000', 0.42], [0.07, '#000', 0.08], [0.17, '#fff', 0.16], [0.3, '#fff', 0], [0.74, '#000', 0.03], [0.86, '#fff', 0.08], [0.94, '#000', 0.16], [1, '#000', 0.46]] as const).map(([at, c, o]) => (
            <stop key={at} offset={at} stopColor={c} stopOpacity={o} />
          ))}
        </linearGradient>
        <linearGradient id={`${id}v`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.12" />
          <stop offset="0.1" stopColor="#000" stopOpacity="0.12" />
          <stop offset="0.2" stopColor="#000" stopOpacity="0" />
          <stop offset="0.82" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.34" />
        </linearGradient>
        {/* he goes out into the material under him */}
        <linearGradient id={`${id}o`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.66" stopColor="#fff" />
          <stop offset="0.84" stopColor="#000" />
        </linearGradient>
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
          <rect width={W} height={H} fill={`url(#${id}o)`} />
        </mask>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#07080B" stopOpacity="0" />
          <stop offset="0.5" stopColor="#07080B" stopOpacity="0.82" />
          <stop offset="1" stopColor="#07080B" stopOpacity="0.9" />
        </linearGradient>
        <radialGradient id={`${id}k`}>
          <stop offset="0" stopColor="#fff" stopOpacity="0.14" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}d`}>
          <stop offset="0" stopColor="#000" stopOpacity="0.12" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <pattern id={`${id}c`} width="4" height="22" patternUnits="userSpaceOnUse">
          <rect width="1.6" height="22" fill="#fff" opacity="0.2" />
          <rect x="2" width="1.6" height="22" fill="#000" opacity="0.24" />
        </pattern>
        <clipPath id={`${id}s`}>
          <path d={SHAPE} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}s)`}>
        <image href={art} width={W} height={H} preserveAspectRatio="none" />
        {!cap && (
          <>
            {Array.from({ length: 8 }, (_, i) => (
              <text key={i} x={i % 2 ? -46 : 6} y={78 + i * 24.5} className="pk-wall" fill={light} opacity={i % 2 ? 0.09 : 0.055}>{`${word}\u2003${word}\u2003${word}`}</text>
            ))}
            <image mask={`url(#${id}m)`} opacity="0.85" href={look ? face[look] : face.url} y={H * 0.14} width={W} height={H * 0.7} preserveAspectRatio="none" />
            <rect y="206" width={W} height={H - 206} fill={`url(#${id}b)`} />
            {lines.map((l, i) => (
              <text key={l} x={W / 2} y={two ? 259 + i * 16 : 271} className={two ? 'pk-small' : 'pk-line'} fill={light}>{l}</text>
            ))}
            {/* creases, a light side and a dark one each */}
            {[[34, 88, -16], [184, 92, 12]].map(([x, y, turn]) => (
              <g key={x} transform={`translate(${x} ${y}) rotate(${turn})`}>
                <ellipse rx="7" ry="36" fill={`url(#${id}k)`} />
                <ellipse cx="8" rx="6" ry="32" fill={`url(#${id}d)`} />
              </g>
            ))}
          </>
        )}
        <rect y="22" width={W} height={TEAR - 22} fill="#07080B" opacity="0.8" />
        <rect y="22" width={W} height="1" fill={light} opacity="0.55" />
        <text x={W / 2} y="46" className="pk-name" fill={light}>{name.toUpperCase()}</text>
        <rect width={W} height={H} fill={`url(#${id}f)`} />
        <rect width={W} height={H} fill={`url(#${id}v)`} />
        <rect width={W} height="22" fill={`url(#${id}c)`} />
        {!cap && <rect y={H - 22} width={W} height="22" fill={`url(#${id}c)`} />}
        <path d={`M0 ${TEAR} H${W}`} stroke="#000" strokeOpacity="0.35" strokeWidth="1.2" strokeDasharray="3 4" />
        <path d={`M0 ${TEAR - 5} l7 5 l-7 5 Z M${W} ${TEAR - 5} l-7 5 l7 5 Z`} fill="#0B0D11" />
      </g>
    </svg>
  );
}

/** A sealed one to look at. */
export const PackPicture = ({ print }: { print: PackPrint }) => (
  <span className="pk-empty" aria-hidden>
    <span>
      <PackArt {...print} />
    </span>
  </span>
);

/** Torn open already, small, beside the cards that came out of it. */
export function EmptyPack({ print, light }: { print: PackPrint; /** It has just been opened, and the light in it goes out. */ light?: 'plain' | 'star' }) {
  return (
    <span className="pk-empty" aria-hidden>
      {light && <i className={cx('pk-after', light)} />}
      <span style={{ clipPath: BODY }}>
        <PackArt {...print} />
      </span>
    </span>
  );
}

/** The torn strip, thrown off the pack: a copy over the page, because the pack itself is gone two frames later. */
function toss(strip: HTMLElement, from: DOMRect, dir: number) {
  const layer = document.createElement('div'), copy = strip.cloneNode(true) as HTMLElement;
  layer.className = 'nt pk-off';
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  layer.append(copy);
  document.body.append(layer);
  // not `visibility`: the copy still takes its cut and its colours from this one
  strip.style.opacity = '0';
  const a = layer.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.35 }, { transform: `translate(${dir * 120}px, -170px) rotate(${dir * 70}deg)`, opacity: 0 }], { duration: 820, easing: 'cubic-bezier(0.15, 0.65, 0.4, 1)', fill: 'forwards' });
  a.onfinish = a.oncancel = () => layer.remove();
  window.setTimeout(() => layer.remove(), 1700);
}

export function Pack({ print, star, label, auto, onOpen }: { print: PackPrint; /** The Machine's: it opens by itself, and a stray second click on your card does not hurry it. */ auto?: boolean; /** The light in it is gold: somebody at 95 or more. */ star: boolean; label: string; onOpen: (from: DOMRect) => void }) {
  const box = useRef<HTMLButtonElement>(null), left = useRef<HTMLSpanElement>(null), rest = useRef<HTMLSpanElement>(null), rays = useRef<HTMLSpanElement>(null), glow = useRef<HTMLSpanElement>(null), mouth = useRef<HTMLSpanElement>(null), it = useRef({ p: 0, dir: 1, from: 0, base: 0, down: false, moved: false, heard: 0, over: false, runs: false, ran: false, raf: 0 }), open = useRef(onOpen);
  const mouse = typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches;
  open.current = onOpen;
  // the faces of the packs still to come, and of the Machine's: they are there before the pack is
  useEffect(() => {
    const t = window.setTimeout(() => (Object.keys(FACE) as Position[]).forEach((k) => [print.look ? FACE[k][print.look] : FACE[k].url, FACE[k].machine, LOOKS[print.look ?? k].art, LOOKS.machine.art].forEach((url) => (new Image().src = url))), 300);
    return () => window.clearTimeout(t);
  }, [print.look]);
  /** On the element itself: a render here cost the first move of the finger three frames. */
  const touch = () => box.current?.parentElement?.classList.add('touched');
  /** Torn so far, 0 to 1. */
  const tear = (p: number) => {
    const s = it.current, el = box.current;
    if (!el || !left.current || !rest.current) return;
    s.p = p;
    const x = s.dir > 0 ? p * W : (1 - p) * W, turn = s.dir * -(4 + 15 * p) * Math.min(1, p * 5);
    if (mouth.current && glow.current) {
      mouth.current.style.opacity = String(Math.min(1, p * 3));
      glow.current.style.opacity = String(p * 0.85);
      glow.current.style.transform = `scale(${0.55 + p * 0.45})`;
    }
    if (rays.current) rays.current.style.opacity = String(Math.max(0, (p - 0.45) * 1.6));
    left.current.style.clipPath = s.dir > 0 ? strip(0, x) : strip(x, W);
    left.current.style.transformOrigin = px(x, TEAR);
    left.current.style.transform = `rotate(${turn.toFixed(2)}deg) translateY(${(-5 * Math.min(1, p * 4)).toFixed(1)}px)`;
    rest.current.style.clipPath = s.dir > 0 ? strip(x, W) : strip(0, x);
    // a crackle every few millimetres
    if (p - s.heard > 0.07) {
      s.heard = p;
      deckSfx.tear();
      if (!auto) buzz(6);
    }
  };
  const done = () => {
    const s = it.current, el = box.current;
    if (s.over || !el) return;
    s.over = true;
    cancelAnimationFrame(s.raf);
    tear(1);
    if (rest.current) rest.current.style.visibility = 'hidden';
    deckSfx.open(star);
    if (!auto) buzz(star ? [15, 40, 30] : 18);
    el.classList.add('open');
    const from = el.getBoundingClientRect();
    if (left.current) toss(left.current, from, s.dir);
    // two frames for the strip to be on its way before the hand is built; a star's light stands a moment longer
    window.setTimeout(() => open.current(from), star && !auto ? 520 : 34);
  };
  /** The rest of it by itself. */
  const run = () => {
    const s = it.current;
    if (s.runs || s.over) return;
    s.runs = true;
    const a = s.p, t0 = performance.now(), ms = 620 * (1 - a) + 80;
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      tear(a + (1 - a) * k * k * (3 - 2 * k));
      if (k < 1) s.raf = requestAnimationFrame(step);
      else done();
    };
    s.raf = requestAnimationFrame(step);
  };
  useEffect(() => {
    tear(0);
    const s = it.current, id = auto ? window.setTimeout(run, 900) : 0;
    return () => (window.clearTimeout(id), cancelAnimationFrame(s.raf));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const down = (e: Point<HTMLButtonElement>) => {
    const s = it.current;
    // (2027-01-01, the user: the game stood still on the Machine's pick) a button switched off still hears a finger: a touch on the
    // Machine's pack stopped it half way, and nothing tore the rest
    if (auto || s.over || e.button) return;
    cancelAnimationFrame(s.raf);
    deckSfx.ready();
    Object.assign(s, { down: true, moved: false, ran: s.runs, runs: false, from: e.clientX, base: s.p });
    box.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: Point<HTMLButtonElement>) => {
    const s = it.current, el = box.current!, r = el.getBoundingClientRect(), dx = e.clientX - s.from;
    if (mouse && !auto && !s.over) (el.style.setProperty('--rx', `${((e.clientX - r.left) / r.width - 0.5) * 14}deg`), el.style.setProperty('--ry', `${(0.5 - (e.clientY - r.top) / r.height) * 10}deg`));
    if (!s.down || s.over || (!s.moved && Math.abs(dx) < 6)) return;
    if (!s.moved) (touch(), s.p === 0 && (s.dir = Math.sign(dx)));
    s.moved = true;
    // it never closes again
    tear(Math.max(s.p, Math.min(1, s.base + Math.abs(dx) / (r.width * 0.92))));
    if (s.p > 0.94) done();
  };
  const up = () => {
    const s = it.current;
    // it was tearing by itself when the finger came down: it goes on
    if (s.down && !s.over && (s.ran || (s.moved && s.p > 0.72))) run();
    s.down = false;
  };
  return (
    <div className={cx('pk-table', auto && 'auto', star && 'star')}>
      <button
        ref={box}
        type="button"
        className="pk"
        disabled={auto}
        aria-label={label}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => (box.current?.style.setProperty('--rx', '0deg'), box.current?.style.setProperty('--ry', '0deg'))}
        onClick={() => {
          const s = it.current;
          // a pull ends with a click too
          if (s.over || s.moved) return void (s.moved = false);
          touch();
          run();
        }}
      >
        <span className="pk-in">
          {star && <span ref={rays} className="pk-rays" aria-hidden />}
          <span ref={glow} className="pk-glow" aria-hidden />
          <span ref={mouth} className="pk-mouth" aria-hidden />
          <span className="pk-body" style={{ clipPath: BODY }}>
            <PackArt {...print} />
            <i className="pk-sheen" />
          </span>
          <span ref={rest} className="pk-strip">
            <PackArt {...print} top />
          </span>
          <span ref={left} className="pk-strip">
            <PackArt {...print} top />
          </span>
          <i className="pk-hint" aria-hidden />
        </span>
      </button>
      <p className="pk-say">{auto ? 'The Machine opens its pack' : mouse ? 'Drag across it to tear it open, or click' : 'Swipe across it to tear it open, or tap'}</p>
    </div>
  );
}
