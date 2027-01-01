import { franchiseByName, type FranchiseLogo } from '../data/franchises';
import { TEAM_PATTERNS } from './teamKits';

/**
 * 2026-10-14, the franchise logos (data/franchises.ts): a crest shape, a field pattern and a symbol
 * on a 100x100 viewBox, built as SVG strings from these few parts — the whole pool is ~30 KB of
 * code and no image files. TeamLogo.tsx wraps the markup in an <svg>.
 */
type SymbolDraw = (b: string, a: string, code?: string) => string;

const f = (n: number) => +n.toFixed(2);

const SHAPES: Record<FranchiseLogo['shape'], string> = {
  shield: 'M50 4 L90 14 V46 C90 72 72 88 50 97 C28 88 10 72 10 46 V14 Z',
  circle: 'M4 50 A46 46 0 1 0 96 50 A46 46 0 1 0 4 50 Z',
  hexagon: 'M50 3 L91 26.5 V73.5 L50 97 L9 73.5 V26.5 Z',
  diamond: 'M50 2 L98 50 L50 98 L2 50 Z',
  octagon: 'M31 4 H69 L96 31 V69 L69 96 H31 L4 69 V31 Z',
  badge: 'M8 6 H92 V58 L50 96 L8 58 Z',
  square: 'M22 5 H78 Q95 5 95 22 V78 Q95 95 78 95 H22 Q5 95 5 78 V22 Q5 5 22 5 Z',
  crest: 'M10 8 H30 L50 16 L70 8 H90 V50 C90 74 72 89 50 97 C28 89 10 74 10 50 Z',
  // 2026-12-09 (the crest editor)
  pennant: 'M6 6 H94 V24 L50 98 L6 24 Z',
  seal: scallopPath(50, 50, 47, 41, 22),
  heater: 'M8 5 H92 V38 C92 68 74 86 50 97 C26 86 8 68 8 38 Z',
  french: 'M7 5 H93 V64 C93 73 87 79 78 79 H62 C56 79 52 84 50 97 C48 84 44 79 38 79 H22 C13 79 7 73 7 64 Z',
  drop: 'M50 2 C64 26 86 44 86 64 C86 84 70 98 50 98 C30 98 14 84 14 64 C14 44 36 26 50 2 Z',
  star: starPathFor(50, 54, 50, 27),
  triangle: 'M50 3 L98 91 H2 Z',
  arch: 'M8 97 V46 C8 21 27 3 50 3 C73 3 92 21 92 46 V97 Z',
  ticket: 'M3 15 H97 V38 A12 12 0 0 0 97 62 V85 H3 V62 A12 12 0 0 0 3 38 Z',
  patch: scallopPath(50, 50, 48, 44, 36, true),
  oval: 'M50 2 C76 2 92 24 92 50 C92 76 76 98 50 98 C24 98 8 76 8 50 C8 24 24 2 50 2 Z',
  banner: 'M2 12 H98 L88 50 L98 88 H2 L12 50 Z',
  pentagon: 'M50 2 L98 37 L80 95 H20 L2 37 Z',
  kite: 'M50 2 L92 36 L50 98 L8 36 Z',
};
/** Where the symbol sits and how big, per shape (diamond and badge have less room). */
const SYMBOL_FIT: Record<FranchiseLogo['shape'], { s: number; y: number }> = {
  shield: { s: 0.74, y: -1 }, circle: { s: 0.78, y: 0 }, hexagon: { s: 0.74, y: 0 }, diamond: { s: 0.6, y: 0 },
  octagon: { s: 0.8, y: 0 }, badge: { s: 0.68, y: -6 }, square: { s: 0.8, y: 0 }, crest: { s: 0.7, y: 2 },
  pennant: { s: 0.52, y: -14 }, seal: { s: 0.72, y: 0 }, heater: { s: 0.72, y: -4 }, french: { s: 0.7, y: -6 },
  drop: { s: 0.6, y: 10 }, star: { s: 0.4, y: 4 }, triangle: { s: 0.5, y: 18 }, arch: { s: 0.74, y: 4 },
  ticket: { s: 0.62, y: 0 }, patch: { s: 0.74, y: 0 }, oval: { s: 0.72, y: 0 }, banner: { s: 0.66, y: 0 },
  pentagon: { s: 0.7, y: 4 }, kite: { s: 0.56, y: -4 },
};
function scallopPath(cx: number, cy: number, R: number, r: number, n: number, zig = false): string {
  // A round seal (soft bumps) or a stitched patch (sharp teeth).
  let d = '';
  for (let i = 0; i < n; i++) {
    const a0 = (360 / n) * i, a1 = a0 + 180 / n, a2 = a0 + 360 / n;
    const [x0, y0] = polarAt(cx, cy, r, a0), [x1, y1] = polarAt(cx, cy, R, a1), [x2, y2] = polarAt(cx, cy, r, a2);
    d += i === 0 ? `M${x0} ${y0} ` : '';
    d += zig ? `L${x1} ${y1} L${x2} ${y2} ` : `Q${x1} ${y1} ${x2} ${y2} `;
  }
  return `${d}Z`;
}
function polarAt(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [+(cx + r * Math.cos(a)).toFixed(2), +(cy + r * Math.sin(a)).toFixed(2)];
}
function starPathFor(cx: number, cy: number, R: number, r: number): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) pts.push(polarAt(cx, cy, i % 2 ? r : R, 36 * i));
  return `M${pts.map((p) => p.join(' ')).join(' L')} Z`;
}

const OPEN_PATTERNS = {
  solid: () => '',
  split: (c) => `<rect x="50" y="0" width="50" height="100" fill="${c}"/>`,
  band: (c) => `<path d="M-10 92 L92 -10" stroke="${c}" stroke-width="24"/>`,
  base: (c) => `<rect x="0" y="66" width="100" height="34" fill="${c}"/>`,
  chief: (c) => `<rect x="0" y="0" width="100" height="32" fill="${c}"/>`,
  chevron: (c) => `<path d="M0 74 L50 50 L100 74 V100 H0 Z" fill="${c}"/>`,
  ring: (c) => `<circle cx="50" cy="50" r="31" fill="none" stroke="${c}" stroke-width="7"/>`,
  quarters: (c) => `<rect x="50" y="0" width="50" height="50" fill="${c}"/><rect x="0" y="50" width="50" height="50" fill="${c}"/>`,
  stripes: (c) => [12, 36, 60, 84].map((x) => `<rect x="${x - 6}" y="0" width="12" height="100" fill="${c}"/>`).join(''),
  hoops: (c) => [14, 42, 70].map((y) => `<rect x="0" y="${y}" width="100" height="14" fill="${c}"/>`).join(''),
  cross: (c) => `<rect x="40" y="0" width="20" height="100" fill="${c}"/><rect x="0" y="40" width="100" height="20" fill="${c}"/>`,
  saltire: (c) => `<path d="M0 0 L100 100 M100 0 L0 100" stroke="${c}" stroke-width="18"/>`,
  dots: (c) => {
    let out = '';
    for (let y = 8; y < 100; y += 14) for (let x = (y / 14) % 2 ? 15 : 8; x < 100; x += 14) out += `<circle cx="${x}" cy="${y}" r="3.2" fill="${c}"/>`;
    return out;
  },
  pale: (c) => `<rect x="34" y="0" width="32" height="100" fill="${c}"/>`,
} satisfies Record<string, (c: string) => string>;
const PATTERNS: Record<FranchiseLogo['pattern'], (c: string) => string> = { ...OPEN_PATTERNS, ...TEAM_PATTERNS };

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [f(cx + r * Math.cos(a)), f(cy + r * Math.sin(a))];
}
function starPath(cx: number, cy: number, R: number, r: number, n = 5): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < n * 2; i++) pts.push(polar(cx, cy, i % 2 ? r : R, (180 / n) * i));
  return `M${pts.map((p) => p.join(' ')).join(' L')} Z`;
}
function gearPath(cx: number, cy: number, R: number, r: number, teeth: number): string {
  const pts: [number, number][] = [];
  const step = 360 / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    pts.push(polar(cx, cy, r, a - step * 0.32), polar(cx, cy, R, a - step * 0.2), polar(cx, cy, R, a + step * 0.2), polar(cx, cy, r, a + step * 0.32));
  }
  return `M${pts.map((p) => p.join(' ')).join(' L')} Z`;
}
const circ = (cx: number, cy: number, r: number) => `M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
function crescent(cx: number, cy: number, R: number, ox: number, oy: number, r: number): string {
  // Big circle minus an offset circle, as one path through their two intersection points.
  const dx = ox - cx, dy = oy - cy, d = Math.hypot(dx, dy);
  const a = (R * R - r * r + d * d) / (2 * d), h = Math.sqrt(R * R - a * a);
  const mx = cx + (a * dx) / d, my = cy + (a * dy) / d;
  const p1 = [f(mx + (h * dy) / d), f(my - (h * dx) / d)], p2 = [f(mx - (h * dy) / d), f(my + (h * dx) / d)];
  return `M${p1.join(' ')} A${R} ${R} 0 1 0 ${p2.join(' ')} A${r} ${r} 0 0 1 ${p1.join(' ')} Z`;
}

/** Plain symbols for names that aren't an animal (and spares for future teams). Each draws in the
 * accent and may cut details in `b`, the field colour. Box ~10..90. */
const GENERIC_SYMBOLS: Record<string, SymbolDraw> = {
  bolt: () => `<path d="M58 10 L26 56 H46 L38 90 L74 40 H54 L64 10 Z"/>`,
  star: () => `<path d="${starPath(50, 53, 40, 16)}"/>`,
  crown: () => `<path d="M18 70 L13 30 L34 48 L50 20 L66 48 L87 30 L82 70 Z"/><rect x="18" y="75" width="64" height="9" rx="2"/><circle cx="13" cy="28" r="5"/><circle cx="50" cy="18" r="5"/><circle cx="87" cy="28" r="5"/>`,
  flame: () => `<path fill-rule="evenodd" d="M50 8 C60 28 80 38 78 62 C76 82 62 92 50 92 C36 92 22 82 22 62 C22 46 33 40 36 26 C43 37 44 46 48 51 C53 38 45 24 50 8 Z M50 56 C57 65 62 71 60 79 C58 86 42 86 40 79 C38 71 44 65 50 56 Z"/>`,
  waves: () => `<g fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"><path d="M14 32 Q23 22 32 32 T50 32 T68 32 T86 32"/><path d="M14 52 Q23 42 32 52 T50 52 T68 52 T86 52"/><path d="M14 72 Q23 62 32 72 T50 72 T68 72 T86 72"/></g>`,
  mountain: (b: string) => `<path d="M6 84 L38 26 L52 50 L64 34 L94 84 Z"/><path d="M38 26 L47 42 L42 39 L38 45 L33 39 L29 42 Z" fill="${b}" opacity=".35"/>`,
  sun: () => {
    let rays = '';
    for (let i = 0; i < 12; i++) {
      const [x1, y1] = polar(50, 50, 24, i * 30 - 7), [x2, y2] = polar(50, 50, 42, i * 30), [x3, y3] = polar(50, 50, 24, i * 30 + 7);
      rays += `M${x1} ${y1} L${x2} ${y2} L${x3} ${y3} Z `;
    }
    return `<path d="${rays}"/><circle cx="50" cy="50" r="19"/>`;
  },
  moon: () => `<path d="${crescent(50, 50, 38, 66, 38, 32)}"/><path d="${starPath(72, 66, 9, 3.6)}"/>`,
  paw: () => `<ellipse cx="50" cy="66" rx="20" ry="17"/><ellipse cx="24" cy="44" rx="8" ry="10" transform="rotate(-20 24 44)"/><ellipse cx="40" cy="28" rx="8" ry="11" transform="rotate(-6 40 28)"/><ellipse cx="60" cy="28" rx="8" ry="11" transform="rotate(6 60 28)"/><ellipse cx="76" cy="44" rx="8" ry="10" transform="rotate(20 76 44)"/>`,
  wing: () => `<path d="M10 34 C28 22 56 18 92 22 C88 28 82 31 72 32 C82 34 86 38 88 43 C78 45 68 44 60 43 C67 47 71 52 71 59 C60 59 51 55 44 50 C46 59 45 68 40 78 C28 66 16 52 10 34 Z"/>`,
  anchor: () => `<g fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"><circle cx="50" cy="20" r="8"/><path d="M50 28 V84"/><path d="M34 40 H66"/><path d="M18 58 Q20 84 50 84 Q80 84 82 58"/></g><path d="M10 62 L18 50 L26 62 Z"/><path d="M74 62 L82 50 L90 62 Z"/>`,
  claw: () => [0, 19, 38].map((dx: number) => `<path d="M${16 + dx} 14 C${34 + dx} 36 ${36 + dx} 62 ${26 + dx} 88 C${50 + dx} 66 ${48 + dx} 34 ${16 + dx} 14 Z"/>`).join(''),
  horns: (b: string) => `<path d="M50 80 C39 80 33 71 33 62 C22 61 10 52 8 28 C17 40 28 46 39 46 C44 41 56 41 61 46 C72 46 83 40 92 28 C90 52 78 61 67 62 C67 71 61 80 50 80 Z"/><circle cx="42" cy="58" r="3.5" fill="${b}"/><circle cx="58" cy="58" r="3.5" fill="${b}"/>`,
  antlers: () => `<g fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M44 60 C40 44 30 36 16 30"/><path d="M33 40 L30 20"/><path d="M24 34 L12 18"/><path d="M40 50 L24 52"/><path d="M56 60 C60 44 70 36 84 30"/><path d="M67 40 L70 20"/><path d="M76 34 L88 18"/><path d="M60 50 L76 52"/></g><path d="M38 56 H62 L56 88 H44 Z"/>`,
  feather: (b: string) => `<path d="M76 10 C44 18 26 48 30 76 L22 90 L27 92 L35 80 C64 78 82 46 76 10 Z"/><path d="M33 78 C44 56 56 36 70 20" fill="none" stroke="${b}" stroke-width="3" stroke-linecap="round"/><path d="M44 60 L60 58 M50 48 L66 44" stroke="${b}" stroke-width="2.5" stroke-linecap="round"/>`,
  fang: () => `<path d="M24 16 C24 48 30 70 42 90 C44 68 46 42 46 16 Z"/><path d="M76 16 C76 48 70 70 58 90 C56 68 54 42 54 16 Z"/><rect x="18" y="10" width="64" height="10" rx="5"/>`,
  tornado: () => `<g fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"><path d="M14 18 H86"/><path d="M22 32 H78"/><path d="M30 46 H72"/><path d="M38 60 H66"/><path d="M46 74 H62"/><path d="M50 88 H56"/></g>`,
  gear: () => `<path fill-rule="evenodd" d="${gearPath(50, 50, 42, 32, 10)} ${circ(50, 50, 13)}"/>`,
  pickaxe: () => `<path d="M10 40 Q50 4 90 40 Q50 22 10 40 Z"/><rect x="45" y="24" width="10" height="66" rx="4"/>`,
  trident: () => `<g fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M50 90 V22"/><path d="M26 28 V44 Q26 56 50 56 Q74 56 74 44 V28"/></g><path d="M50 6 L59 24 H41 Z"/><path d="M26 12 L34 30 H18 Z"/><path d="M74 12 L82 30 H66 Z"/>`,
  fin: () => `<path d="M26 72 C38 50 46 28 74 12 C66 34 66 54 78 72 Z"/><path d="M8 82 Q17 74 26 82 T44 82 T62 82 T80 82 T98 82" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>`,
  snowflake: () => {
    let d = '';
    for (let i = 0; i < 6; i++) {
      const a = i * 60;
      const [x, y] = polar(50, 50, 40, a), [m1x, m1y] = polar(50, 50, 24, a);
      const [l1x, l1y] = polar(m1x, m1y, 12, a - 50), [r1x, r1y] = polar(m1x, m1y, 12, a + 50);
      d += `M50 50 L${x} ${y} M${m1x} ${m1y} L${l1x} ${l1y} M${m1x} ${m1y} L${r1x} ${r1y} `;
    }
    return `<path d="${d}" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><circle cx="50" cy="50" r="8"/>`;
  },
  pine: () => `<path d="M50 8 L70 36 H60 L76 58 H65 L84 80 H16 L35 58 H24 L40 36 H30 Z"/><rect x="44" y="80" width="12" height="12" rx="2"/>`,
  gem: (b: string) => `<path d="M28 20 H72 L90 40 L50 88 L10 40 Z"/><path d="M10 40 H90 M28 20 L38 40 L50 20 L62 40 L72 20 M38 40 L50 88 L62 40" fill="none" stroke="${b}" stroke-width="3" stroke-linejoin="round"/>`,
  eye: () => `<path fill-rule="evenodd" d="M6 50 Q50 6 94 50 Q50 94 6 50 Z ${circ(50, 50, 18)}"/><circle cx="50" cy="50" r="9"/>`,
  comet: () => `<circle cx="66" cy="34" r="16"/><g fill="none" stroke="currentColor" stroke-linecap="round"><path d="M54 46 L16 84" stroke-width="9"/><path d="M50 34 L18 60" stroke-width="6"/><path d="M66 50 L40 86" stroke-width="6"/></g>`,
  cactus: () => `<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M50 90 V16" stroke-width="15"/><path d="M50 62 H32 V38" stroke-width="11"/><path d="M50 52 H68 V26" stroke-width="11"/></g><rect x="22" y="86" width="56" height="6" rx="3"/>`,
  anvil: () => `<path d="M10 28 H76 C84 28 90 32 92 40 C82 40 76 42 72 47 L64 53 V66 H76 V80 H24 V66 H36 V53 C24 49 14 40 10 28 Z"/>`,
  snake: (b: string) => `<path d="M18 84 C40 94 66 84 60 66 C55 52 30 58 30 42 C30 26 50 20 62 26" fill="none" stroke="currentColor" stroke-width="11" stroke-linecap="round"/><path d="M58 18 L80 16 L86 28 L70 38 Z"/><circle cx="74" cy="24" r="2.6" fill="${b}"/><path d="M85 22 L94 18 M85 22 L94 26" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>`,
};

const mirror = (half: string) => `${half}<g transform="translate(100 0) scale(-1 1)">${half}</g>`;
const facet = (b: string, d: string, o = 0.22) => `<path d="${d}" fill="${b}" opacity="${o}"/>`;
const line = (c: string, d: string, w = 3) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

function petals(n: number, r: number, rx: number, ry: number): string {
  let out = '';
  for (let i = 0; i < n; i++) out += `<ellipse cx="50" cy="${50 - r}" rx="${rx}" ry="${ry}" transform="rotate(${(360 / n) * i} 50 50)"/>`;
  return out;
}

/** Mascots: flat, geometric animals (and literal objects) in the accent, details cut in the field
 * colour. Front-facing heads draw the left half and mirror it, so they stay symmetric and short. */
const MASCOTS: Record<string, SymbolDraw> = {
  coyote: (b: string) => mirror(`<path d="M50 34 L40 30 L22 4 L14 40 L8 58 L28 72 L40 86 L50 92 Z"/>${facet(b, 'M38 30 L24 12 L20 36 Z', 0.35)}${facet(b, 'M14 40 L8 58 L28 72 L30 54 Z')}<path d="M27 52 L41 55 L37 60 Z" fill="${b}"/>`) + `<path d="M44 84 H56 L50 92 Z" fill="${b}"/>`,
  owl: (b: string, a: string) => mirror(`<path d="M50 30 L30 24 L16 6 L14 34 C8 48 10 66 20 78 C30 88 40 92 50 92 Z"/><circle cx="34" cy="48" r="13" fill="${b}"/><circle cx="34" cy="48" r="6" fill="${a}"/>${facet(b, 'M20 78 C30 88 40 92 50 92 L50 74 C40 74 30 72 20 78 Z')}`) + `<path d="M44 56 H56 L50 70 Z" fill="${b}"/>`,
  raccoon: (b: string, a: string) => mirror(`<path d="M50 28 L34 26 L22 10 L14 30 L6 50 L2 60 L12 62 L8 70 L28 80 L40 88 L50 90 Z"/><path d="M16 30 L22 16 L30 27 Z" fill="${b}" opacity=".35"/><path d="M50 44 L36 40 L10 50 L18 60 L34 62 L44 56 L50 56 Z" fill="${b}"/><circle cx="30" cy="52" r="4" fill="${a}"/>`) + `<path d="M44 80 H56 L50 88 Z" fill="${b}"/>`,
  moose: (b: string) => mirror(`<path d="M42 40 L30 36 L18 38 L8 30 L4 14 L10 20 L12 8 L18 18 L22 6 L26 18 L32 10 L32 24 L40 30 Z"/><path d="M50 36 L40 36 L34 44 L30 52 L38 56 L38 74 C38 84 42 92 50 92 Z"/><path d="M38 46 L32 50 L38 52 Z" fill="${b}"/>`) + `<ellipse cx="44" cy="84" rx="2.4" ry="3.5" fill="${b}"/><ellipse cx="56" cy="84" rx="2.4" ry="3.5" fill="${b}"/>`,
  rooster: (b: string) => `<path d="M40 26 C36 14 44 8 50 16 C52 6 62 6 63 16 C68 8 78 12 72 24 C74 28 74 32 72 36 L88 42 L72 48 C72 54 70 58 66 60 C70 68 70 80 74 92 H34 C38 74 32 54 40 26 Z"/><path d="M64 58 C72 60 74 70 66 76 C60 72 60 64 64 58 Z"/><circle cx="60" cy="38" r="4" fill="${b}"/>${facet(b, 'M40 66 C50 60 64 66 66 80 C56 84 44 80 40 66 Z', 0.3)}${facet(b, 'M40 26 C36 14 44 8 50 16 C52 6 62 6 63 16 C68 8 78 12 72 24 C60 20 48 22 40 26 Z', 0.18)}`,
  walrus: (b: string) => mirror(`<path d="M50 20 C30 20 12 30 10 46 C8 56 14 62 22 64 L50 64 Z"/><ellipse cx="37" cy="58" rx="17" ry="13"/><path d="M30 66 L33 97 L42 68 Z"/><circle cx="30" cy="38" r="3.2" fill="${b}"/>${line(b, 'M24 33 L35 35', 2.5)}${line(b, 'M30 56 L18 52 M30 60 L16 60 M31 64 L19 68', 1.8)}`) + `<ellipse cx="50" cy="47" rx="6" ry="4" fill="${b}"/>${line(b, 'M50 51 V66', 2)}`,
  yeti: (b: string, a: string) => mirror(`<path d="M50 6 L42 12 L36 4 L32 14 L24 8 L22 20 L12 18 L16 30 L4 34 L14 44 L4 52 L16 58 L8 68 L22 72 L18 84 L32 82 L36 94 L44 86 L50 94 Z"/><path d="M50 30 C40 30 26 34 26 50 C26 64 38 72 50 72 Z" fill="${b}"/><circle cx="39" cy="47" r="4.5" fill="${a}"/>${line(a, 'M30 38 L45 42', 4)}<path d="M41 61 L45 61 L43 67 Z" fill="${a}"/>`) + line(a, 'M38 60 Q50 66 62 60', 3.5),
  jackrabbit: (b: string) => mirror(`<path d="M45 40 C42 26 38 10 30 2 C22 10 24 28 33 42 Z"/><path d="M41 34 C38 24 35 14 31 9 C27 15 28 26 34 36 Z" fill="${b}" opacity=".35"/><path d="M50 34 C36 34 22 44 22 60 C22 76 36 88 50 88 Z"/><ellipse cx="37" cy="58" rx="4" ry="5" fill="${b}"/>${line(b, 'M41 74 L24 72 M41 78 L26 82', 2.2)}`) + `<path d="M45 69 H55 L50 75 Z" fill="${b}"/>`,
  jackalope: (b: string) => mirror(`${line('currentColor', 'M44 36 L38 10 M39 18 L28 10 M41 26 L48 14', 6)}<path d="M36 46 C26 36 12 32 4 34 C10 46 24 52 36 52 Z"/><path d="M50 36 C38 36 26 46 26 62 C26 78 38 90 50 90 Z"/><ellipse cx="39" cy="61" rx="4" ry="5" fill="${b}"/>${line(b, 'M42 77 L28 76', 2.2)}`) + `<path d="M45 72 H55 L50 78 Z" fill="${b}"/>`,
  mole: (b: string) => mirror(`<path d="M50 14 C36 14 22 24 20 40 C18 52 26 60 34 66 L46 84 L50 86 Z"/><circle cx="35" cy="42" r="2.6" fill="${b}"/>${facet(b, 'M26 56 C34 54 42 60 46 72 L36 62 Z', 0.3)}<path d="M22 64 C10 66 6 76 8 88 L13 80 L15 92 L20 82 L24 94 L27 84 L33 90 C35 78 31 68 22 64 Z"/>`) + `<path d="M43 80 C43 76 57 76 57 80 C57 86 53 90 50 90 C47 90 43 86 43 80 Z" fill="${b}"/>`,
  manatee: (b: string) => `<path d="M8 54 C8 40 24 32 44 34 C62 36 76 44 84 54 L96 44 L95 70 L84 63 C76 72 60 76 40 74 C22 72 8 68 8 54 Z"/><path d="M40 70 C38 80 46 88 54 86 C52 80 50 74 48 70 Z"/><circle cx="20" cy="48" r="2.8" fill="${b}"/><circle cx="12" cy="57" r="1.6" fill="${b}"/><circle cx="16" cy="60" r="1.6" fill="${b}"/>${facet(b, 'M30 66 C46 72 66 70 80 60 C70 70 56 74 40 74 C34 74 30 70 30 66 Z')}`,
  armadillo: (b: string) => `<path d="M20 68 C20 42 36 28 54 28 C72 28 86 42 86 68 Z"/><path d="M22 60 L4 68 L22 72 Z"/><path d="M18 54 L14 44 L23 51 Z"/><path d="M84 62 C92 64 96 70 98 80 C92 76 88 72 82 70 Z"/><rect x="28" y="66" width="9" height="12" rx="2"/><rect x="68" y="66" width="9" height="12" rx="2"/>${line(b, 'M38 32 Q33 50 35 68 M47 29 Q44 50 45 68 M56 28 Q56 50 56 68 M65 29 Q68 50 66 68 M74 33 Q79 50 77 68', 3)}<circle cx="14" cy="64" r="1.8" fill="${b}"/>`,
  narwhal: (b: string) => `<path d="M10 62 C10 48 24 40 42 42 C58 44 72 52 80 58 L94 48 L93 70 L82 64 C72 74 56 78 40 76 C22 74 10 72 10 62 Z"/><path d="M13 54 L2 14 L19 52 Z"/>${line(b, 'M10 44 L13 42 M8 36 L11 34 M6 28 L9 26', 1.8)}<circle cx="24" cy="58" r="2.8" fill="${b}"/><path d="M42 72 C40 80 46 86 54 86 C52 80 50 76 48 72 Z"/><circle cx="48" cy="50" r="2" fill="${b}"/><circle cx="58" cy="54" r="2.4" fill="${b}"/><circle cx="66" cy="58" r="1.8" fill="${b}"/>`,
  ibex: (b: string) => mirror(`${line('currentColor', 'M43 32 C38 12 22 4 12 12 C4 20 8 34 18 38', 9)}${line(b, 'M36 16 L32 22 M28 10 L27 17 M19 9 L20 16', 2)}<path d="M50 30 L40 30 L33 40 L37 58 L40 80 C42 88 46 92 50 92 Z"/><path d="M34 42 L18 46 L34 50 Z"/><path d="M40 50 L34 52 L40 55 Z" fill="${b}"/>`) + `<path d="M44 88 L50 99 L56 88 Z"/><path d="M46 82 H54 L50 86 Z" fill="${b}"/>`,
  bison: (b: string) => mirror(`<path d="M50 12 L43 17 L37 10 L31 19 L23 14 L21 26 L12 32 L14 44 L9 52 L17 60 L22 72 L28 84 L36 90 L42 88 L46 97 L50 93 Z"/><path d="M22 32 C8 32 1 22 3 6 C9 17 16 22 28 25 Z"/>${facet(b, 'M50 12 L43 17 L37 10 L31 19 L23 14 L21 26 L12 32 C24 30 38 30 50 34 Z', 0.3)}<path d="M38 48 L29 50 L37 54 Z" fill="${b}"/>${facet(b, 'M14 44 L9 52 L17 60 L22 72 L28 84 C24 70 22 56 24 44 Z', 0.25)}<ellipse cx="44" cy="76" rx="2.2" ry="3.2" fill="${b}"/>`),
  yak: (b: string) => mirror(`<path d="M50 28 L34 30 L22 42 L16 70 L10 94 L22 86 L26 96 L32 84 L38 92 L42 80 L50 86 Z"/><path d="M34 34 C20 34 8 26 4 10 C14 18 24 22 38 26 Z"/>${facet(b, 'M50 36 L40 38 L38 64 L44 74 L50 76 Z', 0.28)}<path d="M40 48 L33 50 L39 54 Z" fill="${b}"/>`),
  otter: (b: string) => mirror(`<circle cx="26" cy="32" r="8"/><path d="M50 22 C34 22 20 34 20 54 C20 72 34 84 50 84 Z"/><circle cx="26" cy="32" r="3.5" fill="${b}" opacity=".4"/><circle cx="37" cy="47" r="4" fill="${b}"/>${facet(b, 'M50 56 C40 56 32 60 32 68 C32 76 42 78 50 78 Z', 0.25)}${line(b, 'M38 66 L22 63 M38 70 L24 73', 2.2)}`) + `<path d="M45 57 H55 L50 63 Z" fill="${b}"/>`,
  sealion: (b: string) => `<path d="M30 94 C26 76 30 58 40 46 C44 38 46 30 50 24 C52 20 58 18 62 22 L76 27 L64 31 C62 42 60 56 62 70 C64 80 70 88 80 94 Z"/><path d="M44 64 C34 66 28 72 26 82 C34 80 42 76 48 70 Z"/><circle cx="58" cy="25" r="2.6" fill="${b}"/><circle cx="74" cy="11" r="9"/>${line(b, 'M66 9 Q74 15 82 9', 2.5)}`,
  catfish: (b: string) => `<path d="M10 50 C20 36 40 30 60 36 C70 40 78 44 84 46 L96 34 L94 66 L84 56 C76 60 64 66 48 66 C30 66 18 60 10 50 Z"/><path d="M44 34 L54 22 L60 36 Z"/><path d="M50 64 L58 76 L62 64 Z"/>${line('currentColor', 'M13 52 C8 60 6 66 4 74 M15 55 C15 66 13 72 12 82 M13 47 C8 40 6 34 6 26', 2.6)}<circle cx="23" cy="46" r="2.8" fill="${b}"/>${facet(b, 'M10 50 C30 58 60 58 84 52 L84 56 C76 60 64 66 48 66 C30 66 18 60 10 50 Z')}`,
  gator: (b: string) => `<path d="M2 52 C2 48 6 46 12 46 L58 40 C64 30 80 28 88 38 C96 46 96 54 92 58 L60 57 Z"/><path d="M6 61 L60 61 L91 63 C86 72 74 74 60 72 L8 68 C4 67 4 63 6 61 Z"/><circle cx="74" cy="38" r="3.5" fill="${b}"/>${[14, 24, 34, 44, 54].map((x: number) => `<path d="M${x} 55 L${x + 3} 61 L${x + 6} 55 Z"/>`).join('')}<circle cx="9" cy="49" r="1.6" fill="${b}"/>`,
  wasp: (b: string) => `<g opacity=".55"><ellipse cx="32" cy="36" rx="20" ry="8" transform="rotate(-28 32 36)"/><ellipse cx="68" cy="36" rx="20" ry="8" transform="rotate(28 68 36)"/></g><circle cx="50" cy="16" r="8"/>${line('currentColor', 'M46 10 L38 2 M54 10 L62 2', 2.5)}<ellipse cx="50" cy="35" rx="9" ry="10"/><ellipse cx="50" cy="66" rx="14" ry="22"/>${line(b, 'M34 58 H66 M34 68 H66 M36 78 H64', 5)}<path d="M46 86 L50 98 L54 86 Z"/>`,
  condor: (b: string) => `<path d="M14 94 C14 78 22 68 42 68 C62 68 70 78 70 94 Z"/><path d="M18 72 C18 58 28 50 42 50 C56 50 64 58 64 72 C56 68 50 72 44 68 C36 72 28 68 18 72 Z"/><path d="M40 52 C38 38 44 22 58 20 C68 20 74 26 76 32 L76 42 C68 44 60 48 56 54 Z"/><path d="M74 30 C86 30 93 38 90 48 C86 43 82 41 76 41 Z"/><circle cx="63" cy="30" r="3" fill="${b}"/>${facet(b, 'M18 72 C28 68 36 72 44 68 C50 72 56 68 64 72 L64 76 C50 72 32 72 18 76 Z', 0.3)}`,
  crow: (b: string, a: string) => `<path d="M14 70 C14 44 30 26 52 26 C62 26 70 30 74 36 L96 46 L74 52 C70 64 60 72 50 76 L30 92 L32 76 C20 76 14 74 14 70 Z"/><circle cx="58" cy="40" r="5" fill="${b}"/><circle cx="59" cy="40" r="2" fill="${a}"/>${line(b, 'M26 50 L36 56 M22 60 L34 64 M30 70 L40 70', 2.5)}`,
  flamingo: (b: string) => `<path d="M30 60 C30 50 44 44 60 46 C74 48 86 54 88 60 C80 66 66 70 52 70 C40 70 30 66 30 60 Z"/>${line('currentColor', 'M40 54 C30 44 26 30 36 20 C44 14 54 16 56 24', 7)}<circle cx="53" cy="20" r="7.5"/><path d="M59 20 L68 27 L63 38 L58 27 Z"/><path d="M63 31 L66 30 L63 38 Z" fill="${b}"/><circle cx="54" cy="18" r="1.8" fill="${b}"/>${line('currentColor', 'M58 70 V96 M58 82 L70 76 L66 70', 3)}${facet(b, 'M52 52 C62 50 74 54 80 60 C70 62 60 60 52 52 Z', 0.3)}`,
  squid: (b: string) => mirror(`<path d="M50 4 L34 30 C30 40 34 50 38 54 H50 Z"/><path d="M35 22 L20 34 L36 38 Z"/><circle cx="42" cy="46" r="5" fill="${b}"/>${line('currentColor', 'M40 54 C36 66 44 78 34 92 M46 56 C46 70 40 82 44 96 M34 52 C26 62 30 74 20 84', 6)}`),
  scorpion: (b: string) => `<ellipse cx="50" cy="64" rx="11" ry="15"/><circle cx="50" cy="45" r="7"/><circle cx="50" cy="33" r="6"/><circle cx="55" cy="22" r="5.5"/><circle cx="64" cy="15" r="5"/><path d="M68 10 L80 13 L69 20 Z"/><circle cx="50" cy="80" r="7"/>${line('currentColor', 'M44 82 C34 86 28 90 24 94 M56 82 C66 86 72 90 76 94', 5)}<path d="M24 94 L14 86 L18 98 Z M76 94 L86 86 L82 98 Z"/>${line('currentColor', 'M40 58 L26 52 M39 64 L24 64 M40 70 L26 76 M60 58 L74 52 M61 64 L76 64 M60 70 L74 76', 3)}${line(b, 'M42 60 H58 M41 66 H59', 2)}`,
  crawdad: (b: string) => mirror(`${line('currentColor', 'M43 38 C36 32 30 26 28 20', 6)}<path d="M28 22 C18 22 14 12 18 2 C22 8 26 10 30 10 C34 4 38 4 40 10 C38 18 34 22 28 22 Z"/>${line('currentColor', 'M46 30 C44 18 40 10 34 2', 1.8)}${line('currentColor', 'M40 46 L28 44 M40 52 L28 54 M41 58 L30 62', 3)}`) + `<ellipse cx="50" cy="46" rx="11" ry="15"/><rect x="42" y="61" width="16" height="6" rx="2"/><rect x="43" y="68" width="14" height="6" rx="2"/><rect x="44" y="75" width="12" height="6" rx="2"/><path d="M36 94 L50 82 L64 94 Z"/>${line(b, 'M42 42 H58', 2)}`,
  axes: () => mirror(`${line('currentColor', 'M84 92 L22 22', 7)}<path d="M28 18 L12 6 C4 16 2 30 8 38 L22 28 Z"/>`),
  footprint: () => `<path d="M42 94 C30 94 26 82 28 68 C30 54 26 46 32 36 C38 28 56 28 64 36 C72 44 68 58 66 68 C64 82 58 94 42 94 Z"/><circle cx="31" cy="23" r="7"/><circle cx="43" cy="16" r="6"/><circle cx="54" cy="16" r="5.5"/><circle cx="64" cy="21" r="5"/><circle cx="71" cy="29" r="4.5"/>`,
  boulders: (b: string) => `<path d="M10 86 L16 56 L38 42 L60 50 L66 86 Z"/><path d="M58 86 L64 62 L80 54 L94 68 L92 86 Z"/><path d="M30 46 L40 26 L58 28 L62 48 L38 42 Z"/>${line(b, 'M16 56 L32 64 L38 42 M32 64 L36 86 M64 62 L76 70 L80 54 M76 70 L78 86 M40 26 L46 40', 2.5)}`,
  sunflower: (b: string, a: string) => `${petals(14, 28, 6.5, 14)}<circle cx="50" cy="50" r="18" fill="${b}"/>${[[44, 44], [56, 44], [50, 52], [42, 55], [58, 55], [50, 40], [50, 60]].map(([x, y]: number[]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="${a}" opacity=".7"/>`).join('')}`,
  grapes: () => `${[[32, 38], [46, 38], [60, 38], [74, 38], [39, 51], [53, 51], [67, 51], [46, 64], [60, 64], [53, 77]].map(([x, y]: number[]) => `<circle cx="${x - 3}" cy="${y + 2}" r="8"/>`).join('')}${line('currentColor', 'M50 30 L54 12', 4)}<path d="M54 18 C62 6 76 6 84 12 C76 22 64 24 54 18 Z"/>`,
  snowplow: (b: string) => `<rect x="40" y="18" width="20" height="5" rx="2"/><path d="M30 26 H70 L74 54 H26 Z"/><path d="M34 30 H66 L69 48 H31 Z" fill="${b}"/><rect x="22" y="54" width="56" height="14" rx="2"/><rect x="26" y="68" width="12" height="9" rx="2"/><rect x="62" y="68" width="12" height="9" rx="2"/><path d="M4 74 H96 L88 94 H12 Z"/>${line(b, 'M22 76 L16 92 M40 76 L34 92 M58 76 L52 92 M76 76 L70 92', 3)}`,
};


/** 2026-12-09 (Eryk, the crest editor: "więcej symboli"): sport, more animals, nature, the city and
 * plain marks; the same flat, geometric drawing in the accent, details cut in the field. */
const EXTRA_SYMBOLS: Record<string, SymbolDraw> = {
  // sport
  basketball: (b: string) => `<circle cx="50" cy="50" r="40"/>${line(b, 'M10 50 H90 M50 10 V90 M22 21 Q42 50 22 79 M78 21 Q58 50 78 79', 3.5)}`,
  swish: (b: string) => `<circle cx="50" cy="18" r="13"/>${line(b, 'M37 18 H63 M50 5 V31', 2.2)}<rect x="22" y="40" width="56" height="7" rx="3.5"/>${line('currentColor', 'M26 47 L36 90 M40 47 L44 90 M60 47 L56 90 M74 47 L64 90 M30 62 H70 M34 76 H66', 3.2)}`,
  hoop: () => `<rect x="14" y="8" width="72" height="44" rx="3" fill="none" stroke="currentColor" stroke-width="6"/><rect x="38" y="24" width="24" height="17" fill="none" stroke="currentColor" stroke-width="4"/><rect x="28" y="52" width="44" height="7" rx="3.5"/>${line('currentColor', 'M31 59 L39 92 M44 59 L46 92 M56 59 L54 92 M69 59 L61 92 M34 74 H66 M37 86 H63', 3)}`,
  trophy: () => `<path d="M28 10 H72 V34 C72 50 62 60 50 60 C38 60 28 50 28 34 Z"/>${line('currentColor', 'M30 18 H16 V26 C16 37 22 43 32 44 M70 18 H84 V26 C84 37 78 43 68 44', 6)}<rect x="45" y="58" width="10" height="14"/><rect x="32" y="72" width="36" height="8" rx="2"/><rect x="24" y="82" width="52" height="9" rx="2"/>`,
  sneaker: (b: string) => `<path d="M10 26 H40 L46 48 C60 54 76 56 86 62 C94 67 94 78 88 80 H10 Z"/>${line(b, 'M10 70 H92', 3.5)}${line(b, 'M40 36 L28 38 M43 44 L30 46 M47 52 L34 55', 3)}<circle cx="22" cy="38" r="4" fill="${b}"/>`,
  whistle: (b: string) => `<circle cx="38" cy="60" r="26"/><path d="M38 34 H90 V56 H58 Z"/><circle cx="38" cy="60" r="9" fill="${b}"/>${line('currentColor', 'M20 40 C10 30 12 14 26 12', 5)}`,
  shot: () => {
    // the ball's flight as a row of dots, bigger toward the ball
    let dots = '';
    for (let i = 0; i <= 7; i++) {
      const t = i / 8;
      const x = (1 - t) ** 2 * 12 + 2 * (1 - t) * t * 26 + t * t * 66, y = (1 - t) ** 2 * 90 + 2 * (1 - t) * t * 10 + t * t * 28;
      dots += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.6 + t * 2.4)}"/>`;
    }
    return `${dots}<circle cx="78" cy="24" r="13"/>`;
  },
  jersey: (b: string) => `<path d="M30 6 H41 Q50 24 59 6 H70 Q70 28 88 34 V94 H12 V34 Q30 28 30 6 Z"/>${line(b, 'M12 82 H88', 4)}<path d="M44 44 H56 L52 70 H48 Z" fill="${b}" opacity=".35"/>`,
  medal: (b: string) => `<path d="M28 6 H44 L56 42 H40 Z"/><path d="M72 6 H56 L44 42 H60 Z" opacity=".7"/><circle cx="50" cy="66" r="26"/><path d="${starPath(50, 67, 14, 6)}" fill="${b}"/>`,
  laurel: () => {
    let out = '';
    for (let i = 0; i < 6; i++) {
      const a = 200 + i * 26;
      const [x, y] = polar(50, 52, 36, a);
      out += `<ellipse cx="${x}" cy="${y}" rx="5.5" ry="11" transform="rotate(${a + 40} ${x} ${y})"/>`;
    }
    return mirror(out) + line('currentColor', 'M30 84 Q50 94 70 84', 4);
  },
  court: () => `<g fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"><rect x="12" y="8" width="76" height="84" rx="2"/><path d="M12 50 H88"/><circle cx="50" cy="50" r="12"/><path d="M36 8 V30 H64 V8 M36 92 V70 H64 V92"/></g>`,
  flag: (b: string) => `<rect x="18" y="8" width="7" height="86" rx="3"/><path d="M25 12 H86 L72 32 L86 52 H25 Z"/><path d="${starPath(46, 32, 9, 4)}" fill="${b}"/>`,
  megaphone: (b: string) => `<path d="M14 40 H30 L80 14 V86 L30 60 H14 Z"/><rect x="26" y="60" width="12" height="26" rx="3"/>${line('currentColor', 'M88 36 Q94 50 88 64', 4)}${line(b, 'M30 40 V60', 3)}`,
  // animals
  wolf: (b: string) => mirror(`<path d="M50 30 L40 28 L28 4 L20 30 L8 44 L16 52 L10 62 L26 70 L36 86 L50 94 Z"/>${facet(b, 'M36 28 L28 12 L24 32 Z', 0.35)}${facet(b, 'M8 44 L16 52 L10 62 L26 70 L28 54 Z')}<path d="M28 50 L42 52 L38 57 Z" fill="${b}"/>`) + `<path d="M44 84 H56 L50 92 Z" fill="${b}"/>`,
  bear: (b: string) => mirror(`<circle cx="25" cy="25" r="12"/><circle cx="25" cy="25" r="5" fill="${b}" opacity=".4"/><path d="M50 22 C32 22 16 34 16 54 C16 74 32 90 50 90 Z"/><circle cx="36" cy="50" r="4" fill="${b}"/>`) + `<ellipse cx="50" cy="70" rx="15" ry="12" fill="${b}" opacity=".3"/><path d="M44 63 H56 L50 71 Z" fill="${b}"/>`,
  eagle: (b: string) => `<path d="M10 40 C18 22 40 12 60 14 C74 15 86 24 92 36 L76 38 C80 44 78 52 70 54 L62 46 C54 50 52 60 56 72 L44 94 L38 76 L24 86 L28 66 L12 70 L22 54 L8 50 Z"/><circle cx="62" cy="28" r="4" fill="${b}"/>${line(b, 'M76 38 L66 40', 2.5)}${facet(b, 'M10 40 C18 22 40 12 60 14 C46 20 34 30 28 44 Z', 0.3)}`,
  fox: (b: string) => mirror(`<path d="M50 40 L38 36 L22 6 L14 42 L4 52 L22 66 L50 92 Z"/>${facet(b, 'M4 52 L22 66 L50 92 L50 74 L30 62 Z', 0.4)}${facet(b, 'M36 34 L24 14 L20 38 Z', 0.35)}<path d="M28 50 L40 54 L34 58 Z" fill="${b}"/>`) + `<path d="M45 86 H55 L50 92 Z" fill="${b}"/>`,
  bull: (b: string) => mirror(`<path d="M34 30 C20 30 8 22 4 6 C14 16 24 20 38 22 Z"/><path d="M50 20 L38 22 L30 30 L26 44 L34 50 L34 72 C34 84 42 92 50 92 Z"/><path d="M34 42 L44 45 L40 50 Z" fill="${b}"/><ellipse cx="44" cy="80" rx="2.6" ry="3.6" fill="${b}"/>`) + `<circle cx="50" cy="88" r="6" fill="none" stroke="${b}" stroke-width="2.5"/>`,
  shark: (b: string) => `<path d="M2 46 L14 52 L2 66 C10 62 16 60 22 60 C36 64 56 66 70 62 C80 60 90 56 96 52 C90 46 80 42 70 40 L64 18 L54 38 C40 38 26 42 18 48 Z"/><circle cx="80" cy="48" r="2.8" fill="${b}"/>${line(b, 'M66 46 L64 56 M60 46 L58 56 M54 46 L52 56', 2.2)}${facet(b, 'M22 60 C36 64 56 66 70 62 C80 60 90 56 96 52 C80 54 50 56 22 60 Z', 0.3)}<path d="M40 62 L46 76 L52 63 Z"/>`,
  lion: (b: string, a: string) => mirror(`<path d="M50 4 L40 12 L30 6 L28 18 L14 16 L18 28 L6 34 L14 44 L4 54 L16 60 L10 72 L24 74 L24 88 L36 84 L42 96 L50 90 Z"/><path d="M50 26 C38 26 26 34 26 52 C26 70 38 80 50 80 Z" fill="${b}"/><circle cx="40" cy="48" r="3.5" fill="${a}"/>`) + `<path d="M44 60 H56 L50 68 Z" fill="${a}"/>${line(a, 'M42 72 Q50 78 58 72', 3)}`,
  horse: (b: string) => `<path d="M28 94 H76 V86 C72 72 74 58 78 46 C82 30 76 16 62 12 L58 3 L51 13 C40 15 31 22 25 32 L14 46 C12 53 17 57 24 55 L35 50 C39 50 41 53 39 59 C34 70 29 81 28 94 Z"/><circle cx="51" cy="26" r="3.2" fill="${b}"/>${line(b, 'M64 16 C72 28 72 46 67 62', 3)}<ellipse cx="19" cy="48" rx="1.8" ry="2.4" fill="${b}"/>`,
  ram: (b: string) => mirror(`${line('currentColor', 'M42 30 C36 12 14 12 12 30 C10 46 28 50 31 38', 9)}<path d="M50 26 L42 28 L36 40 L40 70 C42 84 46 90 50 92 Z"/><path d="M38 46 L45 48 L41 52 Z" fill="${b}"/>`),
  // nature
  leaf: (b: string) => `<path d="M50 6 C76 22 86 50 72 76 C64 88 54 92 50 96 C46 92 36 88 28 76 C14 50 24 22 50 6 Z"/>${line(b, 'M50 20 V90 M50 44 L36 34 M50 44 L64 34 M50 62 L34 52 M50 62 L66 52', 3)}`,
  tree: () => `<circle cx="50" cy="36" r="26"/><circle cx="28" cy="50" r="18"/><circle cx="72" cy="50" r="18"/><rect x="44" y="54" width="12" height="38" rx="2"/><rect x="30" y="88" width="40" height="6" rx="3"/>`,
  cloud: () => `<circle cx="36" cy="52" r="18"/><circle cx="58" cy="42" r="22"/><circle cx="76" cy="58" r="14"/><rect x="18" y="56" width="66" height="18" rx="9"/>`,
  storm: (b: string) => `<circle cx="34" cy="40" r="16"/><circle cx="56" cy="32" r="20"/><circle cx="74" cy="46" r="13"/><rect x="18" y="44" width="66" height="16" rx="8"/><path d="M52 58 L38 80 H50 L44 96 L66 70 H54 L60 58 Z" stroke="${b}" stroke-width="2.5" stroke-linejoin="round"/>`,
  drop: (b: string) => `<path d="M50 6 C62 28 80 46 80 64 C80 82 66 94 50 94 C34 94 20 82 20 64 C20 46 38 28 50 6 Z"/>${line(b, 'M34 62 C34 72 40 80 48 82', 4)}`,
  palm: () => `${line('currentColor', 'M46 94 C50 72 54 52 52 32', 8)}<path d="M52 32 C40 18 22 18 10 28 C26 26 38 30 52 32 Z"/><path d="M52 32 C64 16 82 16 92 28 C76 26 64 30 52 32 Z"/><path d="M52 32 C46 18 50 6 60 2 C58 14 58 22 52 32 Z"/><path d="M52 32 C38 34 26 44 22 58 C32 48 42 40 52 32 Z"/><path d="M52 32 C66 34 78 44 80 58 C70 48 62 40 52 32 Z"/>`,
  volcano: (b: string) => `<path d="M4 92 L34 40 H66 L96 92 Z"/><path d="M40 40 L46 58 L50 48 L56 62 L60 40 Z" fill="${b}" opacity=".5"/><circle cx="44" cy="24" r="8"/><circle cx="58" cy="18" r="10"/><circle cx="70" cy="8" r="6"/>`,
  planet: (b: string) => `<circle cx="50" cy="50" r="26"/><ellipse cx="50" cy="50" rx="46" ry="12" transform="rotate(-18 50 50)" fill="none" stroke="currentColor" stroke-width="5"/><path d="M28 46 A23 23 0 0 1 72 40" fill="none" stroke="${b}" stroke-width="3" transform="rotate(-18 50 50)" opacity=".5"/>`,
  orbit: () => `<circle cx="50" cy="50" r="12"/><g fill="none" stroke="currentColor" stroke-width="4.5"><ellipse cx="50" cy="50" rx="42" ry="16" transform="rotate(30 50 50)"/><ellipse cx="50" cy="50" rx="42" ry="16" transform="rotate(-30 50 50)"/><ellipse cx="50" cy="50" rx="42" ry="16" transform="rotate(90 50 50)"/></g><circle cx="86" cy="30" r="6"/>`,
  // the city
  skyline: (b: string) => `<path d="M6 92 V56 H18 V40 H30 V62 H38 V24 H50 V12 H54 V24 H62 V48 H72 V32 H84 V56 H94 V92 Z"/>${[[42, 32], [42, 44], [42, 56], [22, 50], [76, 42], [76, 54], [86, 66]].map(([x, y]: number[]) => `<rect x="${x}" y="${y}" width="5" height="6" fill="${b}"/>`).join('')}`,
  bridge: () => `<rect x="24" y="16" width="8" height="74"/><rect x="68" y="16" width="8" height="74"/>${line('currentColor', 'M4 64 H96', 8)}<path d="M2 34 Q16 60 28 18 Q50 64 72 18 Q84 60 98 34" fill="none" stroke="currentColor" stroke-width="4"/>${line('currentColor', 'M14 46 V64 M40 46 V64 M50 50 V64 M60 46 V64 M86 46 V64', 2.5)}`,
  factory: (b: string) => `<path d="M6 92 V50 L26 62 V50 L46 62 V50 L66 62 V22 H80 V92 Z"/><circle cx="73" cy="14" r="5"/><circle cx="82" cy="7" r="4"/>${[[14, 72], [34, 72], [54, 72]].map(([x, y]: number[]) => `<rect x="${x}" y="${y}" width="10" height="8" fill="${b}"/>`).join('')}`,
  lighthouse: (b: string) => `<path d="M38 30 H62 L68 92 H32 Z"/><rect x="40" y="14" width="20" height="14"/><path d="M36 14 L50 4 L64 14 Z"/>${line(b, 'M36 52 H64 M34 72 H66', 6)}<path d="M60 18 L96 8 V30 Z M40 18 L4 8 V30 Z" opacity=".45"/>`,
  wheel: () => {
    let spokes = '';
    for (let i = 0; i < 8; i++) {
      const [x, y] = polar(50, 50, 44, i * 45);
      spokes += `M50 50 L${x} ${y} `;
    }
    return `<path d="${spokes}" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><circle cx="50" cy="50" r="28" fill="none" stroke="currentColor" stroke-width="8"/><circle cx="50" cy="50" r="10"/>`;
  },
  key: () => `<path fill-rule="evenodd" d="${circ(28, 50, 20)} ${circ(28, 50, 8)}"/><rect x="44" y="45" width="50" height="10" rx="2"/><rect x="78" y="55" width="8" height="16"/><rect x="64" y="55" width="7" height="11"/>`,
  hammer: () => `<g transform="rotate(-35 50 50)"><rect x="45" y="30" width="10" height="66" rx="4"/><path d="M22 12 H70 C78 12 82 18 84 24 H70 V34 H22 Z"/></g>`,
  torch: () => `<path d="M38 46 H62 L56 94 H44 Z"/><rect x="34" y="40" width="32" height="8" rx="2"/><path d="M50 4 C58 16 68 22 66 34 C64 40 58 42 50 42 C42 42 36 40 34 34 C32 24 42 20 50 4 Z"/>`,
  rocket: (b: string) => `<path d="M50 4 C66 18 70 40 66 68 H34 C30 40 34 18 50 4 Z"/><circle cx="50" cy="36" r="8" fill="${b}"/><path d="M34 52 L18 72 V82 L34 70 Z M66 52 L82 72 V82 L66 70 Z"/><path d="M42 72 H58 L50 96 Z" opacity=".7"/>`,
  compass: (b: string) => `<circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-width="5"/><path d="M50 10 L58 50 L50 90 L42 50 Z"/><path d="M10 50 L50 42 L90 50 L50 58 Z" opacity=".6"/><circle cx="50" cy="50" r="5" fill="${b}"/>`,
  watertower: (b: string) => `<path d="M24 30 C24 16 36 8 50 8 C64 8 76 16 76 30 V52 H24 Z"/>${line('currentColor', 'M30 52 L22 94 M70 52 L78 94 M44 52 L42 94 M56 52 L58 94 M26 74 H74', 4)}${line(b, 'M24 38 H76', 3)}`,
  dice: (b: string) => `<rect x="12" y="12" width="76" height="76" rx="14"/>${[[32, 32], [68, 32], [50, 50], [32, 68], [68, 68]].map(([x, y]: number[]) => `<circle cx="${x}" cy="${y}" r="7" fill="${b}"/>`).join('')}`,
  spade: () => `<path d="M50 6 C62 26 90 38 90 60 C90 74 78 82 66 80 C60 79 56 76 53 72 C54 82 58 88 66 94 H34 C42 88 46 82 47 72 C44 76 40 79 34 80 C22 82 10 74 10 60 C10 38 38 26 50 6 Z"/>`,
  // plain marks
  initials: (_b: string, a: string, code = '') =>
    `<text x="50" y="${code.length > 2 ? 64 : 67}" text-anchor="middle" font-family="Anton, Impact, 'Arial Narrow', sans-serif" font-size="${code.length > 2 ? 40 : 50}" letter-spacing="1" fill="${a}">${code.replace(/[<&>]/g, '')}</text>`,
  target: (b: string) => `<circle cx="50" cy="50" r="42"/><circle cx="50" cy="50" r="30" fill="${b}"/><circle cx="50" cy="50" r="19"/><circle cx="50" cy="50" r="8" fill="${b}"/>`,
  chevrons: () => `<path d="M10 30 L50 10 L90 30 V44 L50 24 L10 44 Z"/><path d="M10 56 L50 36 L90 56 V70 L50 50 L10 70 Z"/><path d="M10 82 L50 62 L90 82 V96 L50 76 L10 96 Z"/>`,
  plus: () => `<path d="M38 10 H62 V38 H90 V62 H62 V90 H38 V62 H10 V38 H38 Z"/>`,
  arrow: () => `<path d="M50 6 L88 46 H64 V94 H36 V46 H12 Z"/>`,
  bars: () => [18, 42, 66].map((x) => `<path d="M${x} 90 L${x + 16} 10 H${x + 30} L${x + 14} 90 Z"/>`).join(''),
  burst: () => {
    let d = '';
    for (let i = 0; i < 16; i++) {
      const [x1, y1] = polar(50, 50, 10, i * 22.5 - 6), [x2, y2] = polar(50, 50, i % 2 ? 32 : 44, i * 22.5), [x3, y3] = polar(50, 50, 10, i * 22.5 + 6);
      d += `M${x1} ${y1} L${x2} ${y2} L${x3} ${y3} Z `;
    }
    return `<path d="${d}"/><circle cx="50" cy="50" r="11"/>`;
  },
  diamonds: (b: string) => `<path d="M50 6 L94 50 L50 94 L6 50 Z"/><path d="M50 22 L78 50 L50 78 L22 50 Z" fill="${b}"/><path d="M50 36 L64 50 L50 64 L36 50 Z"/>`,
  dot: () => `<circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-width="7"/><circle cx="50" cy="50" r="20"/>`,
};

const SYMBOLS: Record<string, SymbolDraw> = { ...GENERIC_SYMBOLS, ...MASCOTS, ...EXTRA_SYMBOLS };

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const out = [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt));
  return `#${out.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}
/** The pattern colour, a shade of the field so it always reads: darker on light and mid fields,
 * lighter on near-black ones. */
const patternColor = (field: string) => (luminance(field) < 0.16 ? shade(field, 0.16) : shade(field, -0.3));

/** The inside of one logo's `<svg viewBox="0 0 100 100">`. `clipId` must be unique on the page. */
export function logoMarkup(logo: FranchiseLogo, clipId: string, code = ''): string {
  const { shape, pattern, symbol, field, accent, rim } = logo;
  const fit = SYMBOL_FIT[shape];
  // 'none' is the editor's: a pattern shown with nothing on it
  const draw = symbol === 'none' ? () => '' : (SYMBOLS[symbol] ?? GENERIC_SYMBOLS.star);
  return (
    `<defs><clipPath id="${clipId}"><path d="${SHAPES[shape]}" transform="translate(50 50) scale(.86) translate(-50 -50)"/></clipPath></defs>` +
    `<path d="${SHAPES[shape]}" fill="${rim}"/>` +
    `<g clip-path="url(#${clipId})"><rect width="100" height="100" fill="${field}"/>${PATTERNS[pattern](logo.stripe ?? patternColor(field))}</g>` +
    `<g transform="translate(50 ${50 + fit.y}) scale(${fit.s}) translate(-50 -50)" fill="${accent}" color="${accent}">${draw(field, accent, code)}</g>`
  );
}

/** Every symbol name, so a test can check each franchise's symbol exists. */
export const LOGO_SYMBOLS: readonly string[] = Object.keys(SYMBOLS);

function hueAndSaturation(hex: string): [number, number] {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return [0, 0];
  const l = (max + min) / 2;
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round((h * 60 + 360) % 360), s];
}

/** Hues a team can be shown in, best first: its field, then symbol, then rim — skipping greys and
 * blacks, which have no hue to speak of (Reno's black crest shows as its orange). */
function franchiseHues(logo: FranchiseLogo): number[] {
  const hues = [logo.field, logo.accent, logo.rim].map(hueAndSaturation).filter(([, s]) => s >= 0.25).map(([h]) => h);
  return hues.length ? hues : [hueAndSaturation(logo.field)[0]];
}

function hashHue(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return h;
}

/** A team's hue for the screens that tint by team: its franchise colour, or for names outside the
 * pool the old stable hash of the name. */
export function teamHue(name: string): number {
  const franchise = franchiseByName(name);
  return franchise ? franchiseHues(franchise.logo)[0] : hashHue(name);
}

const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/** Both sides of a game. When the two main colours clash (Boise's green against Tucson's), the
 * second team switches to its next colour, as an away kit would. */
export function matchupHues(a: string, b: string): [number, number] {
  const ha = teamHue(a);
  const franchise = franchiseByName(b);
  const options = franchise ? franchiseHues(franchise.logo) : [hashHue(b)];
  const hb = options.find((h) => hueGap(h, ha) >= 40) ?? (hueGap(options[0], ha) >= 40 ? options[0] : (ha + 180) % 360);
  return [ha, hb];
}

/* ---------------------------------------------------------------------------------------------
 * 2026-12-09 (Eryk, the crest editor in the "You" window): the parts to choose from, the colours,
 * a crest generated from any name, and a contrast check.
 * ------------------------------------------------------------------------------------------- */

export const CREST_SHAPES = Object.keys(SHAPES) as FranchiseLogo['shape'][];
/** The patterns everybody has; a team's own comes with its top twelve (`teamKits.ts`). */
export const CREST_PATTERNS = Object.keys(OPEN_PATTERNS) as FranchiseLogo['pattern'][];

/** Every symbol by kind, for the editor's tabs. Each symbol sits in exactly one. */
export const SYMBOL_GROUPS: { id: string; label: string; symbols: string[] }[] = [
  { id: 'sport', label: 'Sport', symbols: ['basketball', 'swish', 'hoop', 'shot', 'court', 'trophy', 'medal', 'laurel', 'jersey', 'sneaker', 'whistle', 'flag', 'megaphone', 'crown'] },
  {
    id: 'animals',
    label: 'Animals',
    symbols: ['wolf', 'bear', 'lion', 'fox', 'bull', 'ram', 'horse', 'eagle', 'shark', 'coyote', 'owl', 'raccoon', 'moose', 'bison', 'yak', 'ibex', 'rooster', 'walrus', 'yeti', 'jackrabbit', 'jackalope', 'mole', 'otter', 'sealion', 'manatee', 'armadillo', 'narwhal', 'catfish', 'gator', 'wasp', 'condor', 'crow', 'flamingo', 'squid', 'scorpion', 'crawdad', 'snake', 'paw', 'claw', 'fang', 'horns', 'antlers', 'wing', 'feather', 'fin', 'footprint'],
  },
  { id: 'nature', label: 'Nature', symbols: ['sun', 'moon', 'planet', 'orbit', 'comet', 'star', 'cloud', 'storm', 'tornado', 'snowflake', 'drop', 'waves', 'flame', 'volcano', 'mountain', 'boulders', 'tree', 'pine', 'palm', 'leaf', 'cactus', 'sunflower', 'grapes'] },
  { id: 'city', label: 'City', symbols: ['skyline', 'bridge', 'factory', 'lighthouse', 'watertower', 'wheel', 'anchor', 'trident', 'key', 'hammer', 'anvil', 'pickaxe', 'axes', 'gear', 'torch', 'rocket', 'compass', 'snowplow', 'dice', 'spade'] },
  { id: 'marks', label: 'Marks', symbols: ['initials', 'bolt', 'target', 'dot', 'plus', 'arrow', 'chevrons', 'bars', 'burst', 'diamonds', 'gem', 'eye'] },
];

/** The palette: league colours from the franchise pool, sorted light to dark by hue band. */
export const CREST_PALETTE: string[] = [
  '#f9f6ef', '#f1ead8', '#e2d2ad', '#c9ced6', '#6d7880', '#2b2b2b', '#17171c',
  '#fff3b0', '#f8d16c', '#f6c445', '#f2b01e', '#e6a532', '#d4a033', '#c08a4e',
  '#f28b66', '#f08a24', '#d9661f', '#ff5a36', '#d64545', '#b8322a', '#9d1f2f', '#6a1f3a',
  '#f06b9a', '#c2185b', '#7b5cc0', '#4b2a6b', '#3c2f7a',
  '#a7e3e0', '#17a2b8', '#0f7c84', '#2b6f8f', '#3a6ea5', '#1f57a8', '#1b2f5e', '#13294b',
  '#6b8f3a', '#2e7d4f', '#3b6b35', '#1f4d3a', '#1d2b1f',
  '#8c3b1f', '#6b4226', '#5a3d2b', '#3b2618',
];

/** Ready colour kits (field, symbol, rim), one tap each. */
export const CREST_KITS: [string, string, string][] = [
  ['#1f4d3a', '#e9c46a', '#f1ead8'], ['#b8322a', '#fff4dc', '#f6c445'], ['#13294b', '#f2c94c', '#f2eadb'], ['#4b2a6b', '#d8c1f0', '#f2b134'],
  ['#1c1c22', '#ff5a36', '#c9ced6'], ['#0f7c84', '#f4f1e4', '#f28b66'], ['#9d1f2f', '#f8d16c', '#f5efe6'], ['#2b5d7d', '#f3f7fa', '#9fd3e8'],
  ['#5a3d2b', '#e8c07a', '#2b2b2b'], ['#c2185b', '#ffe14d', '#1d1d1d'], ['#2e7d4f', '#f4e3b5', '#c8553d'], ['#1f57a8', '#ffffff', '#d64545'],
  ['#f2c230', '#1d1d1d', '#9d1f2f'], ['#f1ead8', '#1b2f5e', '#b8322a'], ['#3c2f7a', '#ffd166', '#8c3b1f'], ['#17171c', '#f2c12e', '#f9f6ef'],
];

function seeded(name: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
const pick = <T,>(xs: readonly T[], r: () => number): T => xs[Math.floor(r() * xs.length)];

/**
 * 2026-12-24 (the user: "generator logo ulepszenie"): the crest reads the name. "Warsaw Wolves" drew initials and "Night
 * Owls" a narwhal; now a word of the name picks the symbol (the nickname, the last word, first) and a colour word or the
 * symbol's own mood picks the kit. Words are matched without their plural ending.
 */
const NAME_SYMBOLS: Record<string, string> = {};
const nameWords = (list: string) => list.split(' ');
for (const [symbol, words] of Object.entries({
  basketball: 'ball baller basketball dribbler bounce', hoop: 'hoop rim net bucket dunker dunk', swish: 'swish', shot: 'shooter jumper three',
  court: 'court hardwood', trophy: 'champ champion cup title trophy', medal: 'medal medalist', laurel: 'laurel olympian victor',
  jersey: 'jersey', sneaker: 'sneaker kick shoe sole', whistle: 'ref referee whistle', flag: 'patriot nation flag republic',
  megaphone: 'noise hype loud', crown: 'king queen royal royalty crown monarch prince emperor duke baron',
  wolf: 'wolf wolve wolfpack pack lobo timberwolf', bear: 'bear grizzly grizzlie cub bruin kodiak', lion: 'lion pride leo',
  fox: 'fox foxe', bull: 'bull toro ox steer longhorn', ram: 'ram', horse: 'horse stallion mustang bronco colt mare pony',
  eagle: 'eagle hawk falcon raptor bird osprey gull seagull pelican albatross', shark: 'shark', coyote: 'coyote', owl: 'owl', raccoon: 'raccoon bandit',
  moose: 'moose', bison: 'bison buffalo', yak: 'yak', ibex: 'ibex goat', rooster: 'rooster chicken hen cock', walrus: 'walrus walruse',
  yeti: 'yeti bigfoot sasquatch', jackrabbit: 'jackrabbit rabbit bunny bunnie hare', jackalope: 'jackalope', mole: 'mole',
  otter: 'otter', sealion: 'seal sealion', manatee: 'manatee', armadillo: 'armadillo', narwhal: 'narwhal unicorn',
  catfish: 'fish catfish', gator: 'gator alligator croc crocodile', wasp: 'wasp hornet bee yellowjacket stinger',
  condor: 'condor vulture', crow: 'crow raven', flamingo: 'flamingo', squid: 'squid kraken octopus octopuse',
  scorpion: 'scorpion', crawdad: 'crawdad crab lobster', snake: 'snake viper cobra python rattler serpent mamba anaconda',
  paw: 'cat tiger panther cougar puma jaguar leopard lynx wildcat bobcat dog hound', claw: 'claw', fang: 'fang vampire',
  horns: 'devil demon horn', antlers: 'deer stag buck elk reindeer', wing: 'angel wing', feather: 'feather', fin: 'dolphin fin',
  sun: 'sun solar sunshine dawn', moon: 'moon lunar night midnight', planet: 'planet galaxy cosmo space cosmic', orbit: 'atom science',
  comet: 'comet meteor', star: 'star allstar showtime superstar', cloud: 'cloud sky', storm: 'storm thunder hurricane cyclone',
  tornado: 'tornado tornadoe twister whirlwind', snowflake: 'snow ice blizzard frost frozen freeze polar avalanche',
  drop: 'rain drop', waves: 'wave surf tide splash ocean sea bay', flame: 'heat fire flame blaze inferno burn hot phoenix',
  volcano: 'volcano volcanoe lava magma', mountain: 'mountain peak alp summit rockie', boulders: 'rock stone boulder granite',
  tree: 'oak tree timber wood forest', pine: 'pine', palm: 'palm tropic', leaf: 'leaf leave maple', cactus: 'cactus cactuse desert',
  sunflower: 'flower sunflower', grapes: 'grape wine vine',
  skyline: 'city downtown metro tower skyline skyscraper', bridge: 'bridge', factory: 'industry worker steeler factory',
  lighthouse: 'lighthouse keeper harbor harbour', wheel: 'wheel', gear: 'gear piston machine engine mechanic cog process',
  anchor: 'anchor sailor navy mariner pirate', trident: 'trident neptune poseidon', key: 'key', hammer: 'hammer smith builder',
  anvil: 'anvil iron steel forge', pickaxe: 'miner digger prospector', axes: 'axe lumberjack viking warrior',
  torch: 'torch liberty', rocket: 'rocket jet astro launch', compass: 'explorer voyager navigator pioneer',
  snowplow: 'plow plower', dice: 'dice gambler roller vegas', spade: 'ace spade card joker',
  bolt: 'bolt lightning charger spark volt voltage power electric', target: 'target sniper archer', burst: 'blast boom bang',
  gem: 'gem diamond jewel ruby rubie sapphire emerald', eye: 'eye spy',
})) for (const w of nameWords(words)) NAME_SYMBOLS[w] = symbol;
/** Colour words, and the moods some symbols bring, as kits (indexes in `CREST_KITS`). */
const COLOR_WORDS: Record<string, number[]> = {
  fire: [1, 4, 6], heat: [1, 4, 6], flame: [1, 4, 6], blaze: [1, 4], inferno: [4, 6], red: [1, 6, 11], crimson: [6, 1], scarlet: [1, 6],
  ice: [7, 2], snow: [7, 13], frost: [7, 2], blizzard: [7, 2], polar: [7, 13], blue: [11, 2, 7], navy: [2, 13],
  green: [0, 10], forest: [0, 10], emerald: [0, 10], gold: [15, 12, 2], golden: [15, 12, 2], yellow: [12, 9],
  purple: [3, 14], violet: [3, 14], royal: [3, 14, 2], black: [15, 4], night: [15, 2, 14], midnight: [15, 2], shadow: [15, 4], dark: [15, 4],
  orange: [4, 12], sun: [12, 4, 1], pink: [9], rose: [9], silver: [7, 13], white: [13, 7], brown: [8], desert: [8, 12],
  ocean: [5, 7], sea: [5, 7], wave: [5, 7], tide: [5, 7],
};
const SYMBOL_MOOD: Record<string, number[]> = {
  flame: [1, 4, 6], volcano: [4, 6, 1], snowflake: [7, 2], snowplow: [7, 13], waves: [5, 7], drop: [7, 5], sun: [12, 4], moon: [2, 15, 14],
  cactus: [8, 12], coyote: [8, 12], palm: [5, 10], pine: [0, 10], tree: [0, 10], leaf: [0, 10, 6], crown: [3, 15, 14], gem: [3, 9, 14],
  flamingo: [9], shark: [7, 5], narwhal: [7, 2], storm: [2, 14], tornado: [7, 13],
};
/** A word of a name, lower-case and without its plural ending: "Wolves" -> "wolve" (in the list), "Lions" -> "lion". */
const singular = (w: string) => (w.length > 3 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
export function nameTheme(name: string): { symbol?: string; kits?: number[] } {
  const words = name.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').split(/[\s-]+/).filter(Boolean);
  const forms = (w: string) => [w, singular(w), w.replace(/s$/, '')];
  let symbol: string | undefined;
  for (const w of [...words].reverse()) {
    const hit = forms(w).map((f) => NAME_SYMBOLS[f]).find(Boolean);
    if (hit) { symbol = hit; break; }
  }
  let kits: number[] | undefined;
  for (const w of words) {
    const hit = forms(w).map((f) => COLOR_WORDS[f]).find(Boolean);
    if (hit) { kits = hit; break; }
  }
  return { symbol, kits: kits ?? (symbol ? SYMBOL_MOOD[symbol] : undefined) };
}

/** A crest for any name: the same name always draws the same crest. Pool names keep their own. */
export function generateCrest(name: string, rng?: () => number): FranchiseLogo {
  const pool = rng ? undefined : franchiseByName(name);
  if (pool) return { ...pool.logo };
  const r = rng ?? seeded(name.trim().toLowerCase());
  // A name's own crest follows its words; "Shuffle crest" (rng given) keeps the name's symbol and draws the rest.
  const theme = rng ? { symbol: nameTheme(name).symbol } : nameTheme(name);
  const [field, accent, rim] = 'kits' in theme && theme.kits ? CREST_KITS[pick(theme.kits, r)] : pick(CREST_KITS, r);
  const symbols = SYMBOL_GROUPS.filter((g) => g.id !== 'marks').flatMap((g) => g.symbols);
  const shape = pick(CREST_SHAPES, r), pattern = pick(CREST_PATTERNS, r);
  const symbol = theme.symbol ?? (r() < 0.15 ? 'initials' : pick(symbols, r));
  return { shape, pattern, symbol, field, accent, rim };
}
export const randomPart = {
  shape: () => pick(CREST_SHAPES, Math.random),
  pattern: () => pick(CREST_PATTERNS, Math.random),
  symbol: () => pick(SYMBOL_GROUPS.flatMap((g) => g.symbols), Math.random),
  colors: () => pick(CREST_KITS, Math.random),
};

/** WCAG contrast ratio of two colours (1..21). */
export function contrastRatio(a: string, b: string): number {
  const lin = (hex: string) =>
    [0, 1, 2]
      .map((i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const L = (hex: string) => {
    const [r, g, bl] = lin(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [L(a), L(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** The light or dark ink that reads best on a field. */
export function readableOn(field: string): string {
  return contrastRatio(field, '#f9f6ef') >= contrastRatio(field, '#17171c') ? '#f9f6ef' : '#17171c';
}

/** 2026-12-09: a crest from someone else (an online room) checked part by part before it is drawn:
 * only known shapes, patterns and symbols and plain #rrggbb colours get into the SVG. */
export function sanitizeCrest(x: unknown): FranchiseLogo | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null);
  const shape = CREST_SHAPES.find((s) => s === o.shape);
  const pattern = (Object.keys(PATTERNS) as FranchiseLogo['pattern'][]).find((p) => p === o.pattern);
  const symbol = typeof o.symbol === 'string' && Object.prototype.hasOwnProperty.call(SYMBOLS, o.symbol) ? o.symbol : null;
  const field = hex(o.field), accent = hex(o.accent), rim = hex(o.rim), stripe = hex(o.stripe);
  if (!shape || !pattern || !symbol || !field || !accent || !rim) return null;
  return { shape, pattern, symbol, field, accent, rim, ...(stripe ? { stripe } : {}) };
}
