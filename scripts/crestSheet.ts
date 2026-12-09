/** 2026-12-09: a review sheet of every crest part (shapes, patterns, symbols by group, palette, kits). Writes HTML to argv[2]. */
import { writeFileSync } from 'node:fs';
import { CREST_KITS, CREST_PALETTE, CREST_PATTERNS, CREST_SHAPES, LOGO_SYMBOLS, SYMBOL_GROUPS, logoMarkup } from '../src/components/teamLogoKit';
import type { FranchiseLogo } from '../src/data/franchises';

let n = 0;
const crest = (l: FranchiseLogo, label: string, code = 'PB') =>
  `<figure><svg viewBox="0 0 100 100" width="84" height="84">${logoMarkup(l, `c${n++}`, code)}</svg><figcaption>${label}</figcaption></figure>`;
const base: FranchiseLogo = { shape: 'shield', pattern: 'solid', symbol: 'basketball', field: '#1f4d3a', accent: '#e9c46a', rim: '#f1ead8' };
const grouped = new Set(SYMBOL_GROUPS.flatMap((g) => g.symbols));
const missing = LOGO_SYMBOLS.filter((s) => !grouped.has(s));
const unknown = [...grouped].filter((s) => !LOGO_SYMBOLS.includes(s));
const html = `<!doctype html><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Anton&display=swap" rel="stylesheet">
<style>body{background:#0c0d10;color:#e8e1cf;font:14px system-ui;margin:24px}h2{font:700 15px system-ui;letter-spacing:.1em;text-transform:uppercase;color:#e9c46a;margin:28px 0 10px}
.g{display:flex;flex-wrap:wrap;gap:10px}figure{margin:0;width:92px;text-align:center}figcaption{font-size:11px;color:#9a9486}.sw{width:40px;height:40px;border-radius:4px;display:inline-block;margin:3px}</style>
<p>${LOGO_SYMBOLS.length} symbols, ${CREST_SHAPES.length} shapes, ${CREST_PATTERNS.length} patterns. Ungrouped: ${missing.join(', ') || 'none'}. Unknown: ${unknown.join(', ') || 'none'}.</p>
<h2>Shapes (${CREST_SHAPES.length})</h2><div class="g">${CREST_SHAPES.map((s) => crest({ ...base, shape: s, pattern: 'chief' }, s)).join('')}</div>
<h2>Patterns (${CREST_PATTERNS.length})</h2><div class="g">${CREST_PATTERNS.map((p) => crest({ ...base, shape: 'square', pattern: p, symbol: 'star' }, p)).join('')}</div>
${SYMBOL_GROUPS.map((g, gi) => `<h2>${g.label} (${g.symbols.length})</h2><div class="g">${g.symbols.map((s, i) => crest({ ...base, shape: 'circle', symbol: s, ...(() => { const k = CREST_KITS[(i + gi * 3) % CREST_KITS.length]; return { field: k[0], accent: k[1], rim: k[2] }; })() }, s)).join('')}</div>`).join('')}
<h2>Palette (${CREST_PALETTE.length})</h2><div>${CREST_PALETTE.map((c) => `<span class="sw" style="background:${c}" title="${c}"></span>`).join('')}</div>
<h2>Kits (${CREST_KITS.length})</h2><div class="g">${CREST_KITS.map((k, i) => crest({ shape: 'heater', pattern: 'pale', symbol: 'wolf', field: k[0], accent: k[1], rim: k[2] }, `kit ${i + 1}`)).join('')}</div>`;
writeFileSync(process.argv[2], html);
console.log(missing, unknown);
