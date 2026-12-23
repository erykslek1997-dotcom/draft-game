/** Contrast helpers for team colours on the night screens (AUDIT.md, "Readable team marks"). */

const DARK_INK = '#1E1C18';

function luminance(hex: string): number {
  const v = hex.replace('#', '');
  const full = v.length === 3 ? v.split('').map((c) => c + c).join('') : v.slice(0, 6);
  const [r, g, b] = (full.match(/../g) ?? ['00', '00', '00']).map((c) => {
    const s = Number.parseInt(c, 16) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** The text colour on a team band or mark: the franchise's own text colour, unless it reads below
 * 4.5:1 and dark ink reads better than white — then dark ink. Dark backgrounds keep theirs. */
export function bandInk(bg: string, fg = '#FFFFFF'): string {
  return contrast(bg, fg) < 4.5 && contrast(bg, DARK_INK) > contrast(bg, '#FFFFFF') ? DARK_INK : fg;
}

const PAGE = '#0B0D11';
/** Mixes a hex colour toward white by `k` (0..1). */
function lighten(hex: string, k: number): string {
  const v = hex.replace('#', '');
  const full = v.length === 3 ? v.split('').map((c) => c + c).join('') : v.slice(0, 6);
  return `#${(full.match(/../g) ?? ['00', '00', '00']).map((c) => Math.round(Number.parseInt(c, 16) + (255 - Number.parseInt(c, 16)) * k).toString(16).padStart(2, '0')).join('')}`;
}
/** 2026-12-23: a team's colour as a filled row or panel on the dark page: a near-black franchise is
 * lightened until the panel stands off the page. */
export function panelColor(bg: string): string {
  if (!bg.startsWith('#')) return bg;
  let c = bg;
  for (let k = 0.06; k <= 0.5 && contrast(c, PAGE) < 1.7; k += 0.06) c = lighten(bg, k);
  return c;
}
/** White or dark ink on a panel, whichever reads better. */
export const panelInk = (bg: string) => (!bg.startsWith('#') || contrast(bg, '#FFFFFF') >= Math.min(4.5, contrast(bg, DARK_INK)) ? '#FFFFFF' : DARK_INK);
