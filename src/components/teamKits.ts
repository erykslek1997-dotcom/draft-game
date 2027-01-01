/**
 * 2027-01-01 (The Collection, the user said yes to the golden page): collect a team's top twelve and its colours and its pattern are
 * yours for your crest. Looks only. The patterns are drawn here, each from what its floor or its shirts once looked like, no marks.
 */
export interface TeamKit {
  field: string;
  accent: string;
  rim: string;
  pattern: TeamPattern;
}
const rows = (n: number, at: (i: number) => string) => Array.from({ length: n }, (_, i) => at(i)).join('');
const line = (d: string, c: string, w: number) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
const fill = (d: string, c: string) => `<path d="${d}" fill="${c}"/>`;
const star = (x: number, y: number, r: number) => `M${rows(10, (i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, k = i % 2 ? r * 0.42 : r; return `${i ? 'L' : ''}${(x + k * Math.cos(a)).toFixed(1)} ${(y + k * Math.sin(a)).toFixed(1)} `; })}Z`;
const zig = (y: number, n: number, h: number) => `M0 ${y} ${rows(n, (i) => `L${((i + 0.5) * 100) / n} ${y - h} L${((i + 1) * 100) / n} ${y} `)}`;

export const TEAM_PATTERNS = {
  'side stripes': (c: string) => rows(3, (i) => `<rect x="${8 + i * 7}" y="0" width="${5 - i}" height="100" fill="${c}"/><rect x="${87 - i * 6}" y="0" width="${5 - i}" height="100" fill="${c}"/>`),
  parquet: (c: string) => rows(36, (i) => { const x = (i % 6) * 17, y = Math.floor(i / 6) * 17; return (i + Math.floor(i / 6)) % 2 ? line(`M${x + 2} ${y + 3}H${x + 15}M${x + 2} ${y + 8}H${x + 15}M${x + 2} ${y + 13}H${x + 15}`, c, 2) : line(`M${x + 3} ${y + 2}V${y + 15}M${x + 8} ${y + 2}V${y + 15}M${x + 13} ${y + 2}V${y + 15}`, c, 2); }),
  pinstripes: (c: string) => rows(11, (i) => `<rect x="${i * 10 - 1}" y="0" width="2" height="100" fill="${c}"/>`),
  fiesta: (c: string) => line(`${zig(30, 3, 16)}${zig(56, 3, 16)}${zig(82, 3, 16)}`, c, 7),
  bridge: (c: string) => line('M0 74H100M30 20V90M70 20V90M0 52Q16 48 30 22Q50 82 70 22Q84 48 100 52', c, 4) + line('M10 50V74M20 42V74M40 46V74M50 52V74M60 46V74M80 42V74M90 50V74', c, 1.6),
  checkers: (c: string) => rows(50, (i) => `<rect x="${(i % 5) * 20 + (Math.floor(i / 5) % 2 ? 10 : 0)}" y="${Math.floor(i / 5) * 10}" width="10" height="10" fill="${c}"/>`),
  sunset: (c: string) => rows(7, (i) => `<rect x="0" y="${28 + i * 10}" width="100" height="${1.5 + i * 1.1}" fill="${c}"/>`),
  skyline: (c: string) => fill('M0 100V60H12V48H22V66H30V36H36V26H42V36H48V58H56V44H66V30H72V44H78V62H88V52H100V100Z', c),
  liftoff: (c: string) => fill(rows(7, (i) => `M50 -6 L${i * 17 - 5} 100 H${i * 17 + 3} Z`), c),
  'thirteen stars': (c: string) => fill(rows(13, (i) => { const a = (i * 2 * Math.PI) / 13; return star(50 + 35 * Math.sin(a), 50 - 35 * Math.cos(a), 6); }), c),
  pines: (c: string) => fill(rows(5, (i) => { const x = i * 24 + 2, y = i % 2 ? 46 : 58; return `M${x} ${y}L${x + 9} ${y + 16}H${x + 5}L${x + 12} ${y + 30}H${x + 4}V100H${x - 4}V${y + 30}H${x - 12}L${x - 5} ${y + 16}H${x - 9}Z`; }), c),
  lightning: (c: string) => fill('M26 -4 L4 52 H20 L8 104 L44 40 H26 L44 -4 Z M74 -4 L54 52 H70 L58 104 L96 40 H76 L94 -4 Z', c),
  rays: (c: string) => fill(rows(12, (i) => { const a = (i * Math.PI) / 6, b = a + Math.PI / 12; return `M50 50L${(50 + 80 * Math.cos(a)).toFixed(1)} ${(50 + 80 * Math.sin(a)).toFixed(1)}L${(50 + 80 * Math.cos(b)).toFixed(1)} ${(50 + 80 * Math.sin(b)).toFixed(1)}Z`; }), c),
  rainbow: (c: string) => line('M-4 50H104M-4 61H104M-4 72H104M-4 83H104', c, 6),
  'five stars': (c: string) => fill([[50, 16], [18, 36], [82, 36], [26, 74], [74, 74]].map(([x, y]) => star(x, y, 12)).join(''), c),
  peaks: (c: string) => fill('M0 100V70L20 42L32 58L52 26L70 54L80 42L100 68V100Z', c),
  'speed lines': (c: string) => line('M-4 22H60M30 34H104M-4 46H44M58 46H104M-4 58H72M24 70H104M-4 82H52', c, 5),
  sash: (c: string) => line('M-10 84L84 -10M-4 90L90 -4M2 96L96 2M8 102L102 8M14 108L108 14', c, 4.6),
  net: (c: string) => line(rows(9, (i) => `M${i * 20 - 60} 0L${i * 20 + 40} 100M${i * 20 - 60} 100L${i * 20 + 40} 0`), c, 2.6),
  'star lines': (c: string) => rows(5, (i) => `<rect x="${i * 20 + 9}" y="0" width="1.8" height="100" fill="${c}"/>`) + fill(rows(8, (i) => star((i % 4) * 20 + 20, i < 4 ? 26 + (i % 2) * 14 : 68 + (i % 2) * 14, 6)), c),
  wings: (c: string) => line(rows(6, (i) => `M-4 ${i * 18 - 6}L50 ${i * 18 + 20}L104 ${i * 18 - 6}`), c, 7),
  herringbone: (c: string) => line(rows(44, (i) => { const x = (i % 4) * 25, y = Math.floor(i / 4) * 10 - 6; return i % 2 ? `M${x} ${y + 12}L${x + 25} ${y}` : `M${x} ${y}L${x + 25} ${y + 12}`; }), c, 3),
  waves: (c: string) => line(rows(5, (i) => `M-10 ${20 + i * 17}q15 -12 30 0t30 0t30 0t30 0`), c, 5),
  honeycomb: (c: string) => line(rows(35, (i) => { const r = Math.floor(i / 5), x = (i % 5) * 23 + (r % 2 ? 11.5 : 0), y = r * 20 - 6; return `M${x} ${y}l11.5 6.6v13.3l-11.5 6.6l-11.5 -6.6v-13.3Z`; }), c, 2.4),
  'three bands': (c: string) => `<rect x="0" y="34" width="100" height="6" fill="${c}"/><rect x="0" y="44" width="100" height="14" fill="${c}"/><rect x="0" y="62" width="100" height="6" fill="${c}"/>`,
  teeth: (c: string) => fill(`M0 0${rows(7, (i) => `L${((i + 0.5) * 100) / 7} 24L${((i + 1) * 100) / 7} 0`)}ZM0 100${rows(7, (i) => `L${((i + 0.5) * 100) / 7} 76L${((i + 1) * 100) / 7} 100`)}Z`, c),
  northern: (c: string) => line('M-6 36Q20 8 46 30T106 18M-6 50Q20 22 46 44T106 32M-6 64Q20 36 46 58T106 46', c, 6) + fill('M0 100V84L8 72L16 84L26 68L36 86L46 74L56 88L66 70L76 86L86 74L100 88V100Z', c),
  claws: (c: string) => fill('M22 2Q40 44 24 98Q56 50 32 2ZM46 2Q66 44 50 98Q82 50 56 2ZM70 2Q90 44 74 98Q106 50 80 2Z', c),
  feathers: (c: string) => line(rows(30, (i) => { const r = Math.floor(i / 5), x = (i % 5) * 24 + (r % 2 ? -12 : 0), y = r * 17; return `M${x} ${y}a12 14 0 0 0 24 0`; }), c, 3),
  crowns: (c: string) => fill('M0 0H100V10L90 30L80 12L70 30L60 12L50 32L40 12L30 30L20 12L10 30L0 10Z', c) + fill('M0 100V88H100V100Z', c),
} as const;
export type TeamPattern = keyof typeof TEAM_PATTERNS;

const kit = (field: string, accent: string, rim: string, pattern: TeamPattern): TeamKit => ({ field, accent, rim, pattern });
export const TEAM_KITS: Record<string, TeamKit> = {
  LAL: kit('#552583', '#fdb927', '#fdb927', 'side stripes'), BOS: kit('#007a33', '#f9f6ef', '#ba9653', 'parquet'), CHI: kit('#b8112f', '#f9f6ef', '#d5d9de', 'pinstripes'), SAS: kit('#17171c', '#c4ced4', '#c4ced4', 'fiesta'), GSW: kit('#1d428a', '#ffc72c', '#ffc72c', 'bridge'),
  DET: kit('#1d42ba', '#f9f6ef', '#c8102e', 'checkers'), MIA: kit('#98002e', '#f9a01b', '#f9a01b', 'sunset'), NYK: kit('#006bb6', '#ff9a4d', '#f58426', 'skyline'), HOU: kit('#ba0c2f', '#f9f6ef', '#fdb927', 'liftoff'), PHI: kit('#1d4f9c', '#f9f6ef', '#d1182e', 'thirteen stars'),
  MIL: kit('#00471b', '#eee1c6', '#eee1c6', 'pines'), OKC: kit('#0072ce', '#f9f6ef', '#ef3b24', 'lightning'), PHX: kit('#2b1a5a', '#e56020', '#f9ad1b', 'rays'), DEN: kit('#0e2240', '#fec524', '#8b2131', 'rainbow'), DAL: kit('#0b4fa0', '#f9f6ef', '#8d9093', 'five stars'),
  UTA: kit('#3b2a74', '#79d1dc', '#f9f6ef', 'peaks'), IND: kit('#002d62', '#fdbb30', '#fdbb30', 'speed lines'), POR: kit('#17171c', '#f9f6ef', '#e03a3e', 'sash'), CLE: kit('#6f263d', '#ffb81c', '#ffb81c', 'net'), ORL: kit('#0a6fb8', '#f9f6ef', '#c4ced4', 'star lines'),
  ATL: kit('#c8102e', '#fdb927', '#f9f6ef', 'wings'), BKN: kit('#17171c', '#f9f6ef', '#f9f6ef', 'herringbone'), LAC: kit('#12346d', '#f9f6ef', '#c8102e', 'waves'), CHA: kit('#00788c', '#f9f6ef', '#3b2a8f', 'honeycomb'), WAS: kit('#002b5c', '#f9f6ef', '#e31837', 'three bands'),
  TOR: kit('#753bbd', '#f9f6ef', '#ce1141', 'teeth'), MIN: kit('#0c2340', '#78be20', '#78be20', 'northern'), MEM: kit('#12173f', '#7d9bc1', '#f5b112', 'claws'), NOP: kit('#0c2340', '#c8a464', '#c8102e', 'feathers'), SAC: kit('#4b2a86', '#f9f6ef', '#9ea2a2', 'crowns'),
};
