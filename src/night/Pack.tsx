import { useEffect, useId, useRef, type PointerEvent as Point } from 'react';
import type { Position } from '../data/schema';
import { deckSfx } from '../components/deckSounds';
import { BRAND } from '../brand';
import { buzz, cx } from './frame';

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
  /** Whose cards are in it: every position has a drawing of its own, and a colour of its own on your table. */
  pos?: Position;
}

const W = 220, H = 308, /** Where it tears. */ TEAR = 47, /** The strip over it, with its teeth. */ CAP = 56;
/** The torn edge, the same one on both pieces. */
const EDGE = Array.from({ length: 23 }, (_, i): [number, number] => [(i * W) / 22, TEAR + (i % 2 ? 2.6 : -1.4) + 1.7 * Math.sin(i * 2.1)]);
const teeth = (y: number, d: number) => Array.from({ length: 23 }, (_, i) => `${(i * W) / 22},${y + (i % 2 ? d : 0)}`);
const SHAPE = `M${teeth(4, -4).join(' L')} L${W},${H - 4} L${teeth(H - 4, 4).reverse().join(' L')} Z`;
const px = (x: number, y: number) => `${((x / W) * 100).toFixed(2)}% ${((y / H) * 100).toFixed(2)}%`;
/** The upper piece from x to x, and all that lies under the tear. */
const strip = (a: number, b: number) => `polygon(${[px(a, -20), px(b, -20), px(b, TEAR), ...EDGE.filter(([x]) => x > a && x < b).reverse().map(([x, y]) => px(x, y)), px(a, TEAR)].join(', ')})`;
const BODY = `polygon(${[...EDGE.map(([x, y]) => px(x, y)), px(W, H + 10), px(0, H + 10)].join(', ')})`;

/** The print of it, as one drawing: every piece is this drawing cut another way, so nothing shows before it tears. */
/** Foil, ink, the lines pressed into it, and the ball in the drawing. */
const LOOKS = {
  // 2027-01-01 (the user: "paczka każdej pozycji może powinna wyglądać inaczej"): a colour and a drawing for each position
  PG: { foil: ['#7A2D0C', '#D86C27', '#B14C16', '#F2964A', '#C65C1F', '#79300F'], ink: '#FFF6E6', seam: '#1C0D05', thick: 3, ball: '#E77A2E', line: '#1C0D05' },
  SG: { foil: ['#0B2140', '#1F5FA8', '#16477F', '#4A8FD4', '#1C5496', '#0A1D38'], ink: '#FFF6E6', seam: '#050E1C', thick: 3, ball: '#E77A2E', line: '#1C0D05' },
  SF: { foil: ['#0B3022', '#1F7A55', '#15583D', '#44A37A', '#1B6748', '#09281C'], ink: '#FFF6E6', seam: '#04130D', thick: 3, ball: '#E77A2E', line: '#1C0D05' },
  PF: { foil: ['#281138', '#68359A', '#48236E', '#9560C4', '#572C83', '#210E2F'], ink: '#FFF6E6', seam: '#11061A', thick: 3, ball: '#E77A2E', line: '#1C0D05' },
  C: { foil: ['#1F2329', '#5D6672', '#3E4550', '#87919E', '#4C5460', '#1B1E24'], ink: '#FFF6E6', seam: '#0A0C0F', thick: 3, ball: '#E77A2E', line: '#1C0D05' },
  gold: { foil: ['#0A0B0E', '#2A2C33', '#17181D', '#3A3C45', '#14151A', '#08090B'], ink: '#E5C06A', seam: '#E5C06A', thick: 1.4, ball: '#17181D', line: '#E5C06A' },
  machine: { foil: ['#1B0A0C', '#3A1418', '#1A0C0E', '#4B1A1F', '#220D10', '#120708'], ink: '#F27A80', seam: '#E0525A', thick: 1.6, ball: '#2A0E12', line: '#F27A80' },
};
/** The ball, `r` across its half, turned a little. */
const Ball = ({ x, y, r, turn = 0, fill, line }: { x: number; y: number; r: number; turn?: number; fill: string; line: string }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${r / 40})`}>
    <circle r="40" fill={fill} />
    <circle cx="-12" cy="-14" r="24" fill="#fff" opacity="0.14" />
    <path d="M0 -40 V40 M-40 0 H40 M-28 -28.5 C-9 -14 -9 14 -28 28.5 M28 -28.5 C9 -14 9 14 28 28.5" fill="none" stroke={line} strokeWidth={r > 30 ? 2.6 : 3.6} />
    <circle r="40" fill="none" stroke={line} strokeWidth={r > 30 ? 2.6 : 3.6} />
  </g>
);
/** The same ball on every pack, doing what that man does with it: passed around, shot over the arc, on the wing, on the block, through the rim. */
function Drawing({ pos, ink, fill, line }: { pos: Position; ink: string; fill: string; line: string }) {
  const thin = { fill: 'none', stroke: ink, strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const, way = { ...thin, strokeDasharray: '1 7', strokeWidth: 3 };
  switch (pos) {
    case 'PG':
      return (
        <>
          <path {...way} d="M70 88 C58 76 48 72 36 72 M150 88 C162 76 172 72 184 72 M72 118 C60 130 50 134 40 134 M148 118 C160 130 170 134 180 134" />
          {[[25, 72], [195, 72], [28, 134], [192, 134]].map(([x, y]) => <circle key={x} {...thin} cx={x} cy={y} r="8" />)}
          <Ball x={110} y={102} r={38} turn={-18} fill={fill} line={line} />
        </>
      );
    case 'SG':
      return (
        <>
          <path {...way} d="M22 146 C40 84 82 60 112 62 C142 64 166 80 177 98" />
          <path {...thin} d="M206 62 V112 M160 108 A18 5 0 0 1 196 108 A18 5 0 0 1 160 108 M196 108 H206 M162 111 L168 138 M194 111 L188 138 M171 113 L187 138 M185 113 L169 138" />
          <Ball x={92} y={70} r={19} turn={24} fill={fill} line={line} />
        </>
      );
    case 'SF':
      return (
        <>
          <path {...thin} strokeWidth={3.4} d="M124 66 C92 66 54 74 20 100 M120 84 C92 86 60 96 34 118 M126 101 C102 104 76 114 54 132 M138 115 C120 120 96 130 80 144" />
          <Ball x={156} y={88} r={29} turn={32} fill={fill} line={line} />
        </>
      );
    case 'PF':
      return (
        <>
          <path d="M78 66 H142 L172 146 H48 Z" fill={ink} opacity="0.14" />
          <path {...thin} d="M78 66 H142 L172 146 H48 Z M78 66 A32 11 0 0 1 142 66 M62 86 H50 M55 106 H42 M158 86 H170 M165 106 H178 M14 146 H206" />
          <path {...thin} strokeDasharray="5 6" d="M78 66 A32 11 0 0 0 142 66" />
          <Ball x={146} y={118} r={21} turn={-14} fill={fill} line={line} />
        </>
      );
    default:
      return (
        <>
          <path d="M44 56 H176 V134 H44 Z" fill={ink} opacity="0.12" />
          <path {...thin} d="M44 56 H176 V134 H44 Z M84 84 H136 V122" />
          <path {...thin} d="M84 84 V122" />
          <path {...thin} d="M76 140 L90 192 M144 140 L130 192 M90 143 L122 192 M130 143 L98 192 M83 166 L102 145 M137 166 L118 145 M92 192 L137 166 M128 192 L83 166" />
          <Ball x={110} y={116} r={25} turn={12} fill={fill} line={line} />
          {/* the near half of the rim, over the ball on its way through */}
          <path {...thin} strokeWidth={4} d="M74 136 A36 8 0 0 0 146 136" />
        </>
      );
  }
}
function PackArt({ name, lines, look, pos = 'PG', top: cap }: PackPrint & { /** Only what lies over the tear, for the strip: a sixth of the drawing to paint again as it tears. */ top?: boolean }) {
  const id = useId(), words = name.toUpperCase().split(' '), two = lines.length > 1, size = Math.min(two ? 42 : 50, 372 / Math.max(...words.map((w) => w.length))), { foil, ink, seam, thick, ball, line } = LOOKS[look ?? pos];
  /** The last line of the name stands over the small ones. */
  const foot = H - 62 - (lines.length - 1) * 19;
  return (
    <svg viewBox={`0 0 ${W} ${cap ? CAP : H}`} style={cap ? { height: `${(CAP / H) * 100}%` } : undefined} aria-hidden>
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="0.18">
          {foil.map((c, i) => (
            <stop key={i} offset={[0, 0.16, 0.36, 0.6, 0.82, 1][i]} stopColor={c} />
          ))}
        </linearGradient>
        <linearGradient id={`${id}v`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.2" />
          <stop offset="0.3" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.42" />
        </linearGradient>
        <pattern id={`${id}c`} width="5" height="24" patternUnits="userSpaceOnUse">
          <rect width="2" height="24" fill="#fff" opacity="0.2" />
          <rect x="2.5" width="2" height="24" fill="#000" opacity="0.26" />
        </pattern>
        <clipPath id={`${id}s`}>
          <path d={SHAPE} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}s)`}>
        <rect width={W} height={H} fill={`url(#${id}f)`} />
        {/* the seams of a ball, bigger than the pack */}
        <g fill="none" stroke={seam} strokeWidth={thick} opacity={0.32}>
          {!cap && <path d={`M-10 206 C60 176 160 176 ${W + 10} 206`} />}
          <path d="M110 -10 C92 100 92 210 110 330" />
          <path d="M-6 44 C62 100 62 226 -6 292" />
          <path d={`M${W + 6} 44 C158 100 158 226 ${W + 6} 292`} />
        </g>
        <rect width={W} height={H} fill={`url(#${id}v)`} />
        {!cap && (
          <g transform={two ? 'translate(17.6 8.6) scale(0.84)' : undefined}>
            <Drawing pos={pos} ink={ink} fill={ball} line={line} />
          </g>
        )}
        <rect width={W} height="24" fill={`url(#${id}c)`} />
        {!cap && <rect y={H - 24} width={W} height="24" fill={`url(#${id}c)`} />}
        <path d={`M0 ${TEAR} H${W}`} stroke="#000" strokeOpacity="0.35" strokeWidth="1.2" strokeDasharray="3 4" />
        <path d={`M0 ${TEAR - 5} l7 5 l-7 5 Z M${W} ${TEAR - 5} l-7 5 l7 5 Z`} fill="#0B0D11" />
      </g>
      <text x={W / 2} y="40" className="pk-brand" fill={ink}>
        {look === 'machine' ? 'THE MACHINE' : BRAND.toUpperCase()}
      </text>
      {!cap && words.map((w, i) => (
        <text key={w} x={W / 2} y={foot - (words.length - 1 - i) * size * 1.04} className="pk-name" fontSize={size} fill={ink}>
          {w}
        </text>
      ))}
      {!cap && lines.map((l, i) => (
        <text key={l} x={W / 2} y={H - 38 - (lines.length - 1 - i) * 19} className={i ? 'pk-small' : 'pk-line'} fill={ink}>
          {l}
        </text>
      ))}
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
