/**
 * The pictures of this version beside the ones of the version that is live: which screens changed, and how
 * much of each. It only tells; it stops nothing (a changed screen is usually the point of the change).
 *   node e2e/compare.mjs <old folder> <new folder>     changed screens land in <new folder>/changed
 */
import { createRequire } from 'node:module';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [, , before, after] = process.argv;
const names = existsSync(before) ? readdirSync(after).filter((f) => f.endsWith('.png') && !/found|stuck|saved/.test(f) && existsSync(`${before}/${f}`)) : [];
const browser = await chromium.launch();
const page = await browser.newPage();
const data = (f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`;
const rows = [];
for (const f of names) {
  const r = await page.evaluate(async ([a, b]) => {
    const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
    const [x, y] = await Promise.all([load(a), load(b)]);
    const w = Math.max(x.width, y.width);
    const h = Math.max(x.height, y.height);
    const px = (i) => { const c = new OffscreenCanvas(w, h).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, w, h).data; };
    const [p, q] = [px(x), px(y)];
    let n = 0;
    for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 60) n++;
    const c = document.createElement('canvas');
    c.width = w * 2 + 12; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#888'; g.fillRect(0, 0, c.width, h); g.drawImage(x, 0, 0); g.drawImage(y, w + 12, 0);
    return { share: n / (w * h), pair: c.toDataURL('image/png') };
  }, [data(`${before}/${f}`), data(`${after}/${f}`)]);
  if (r.share < 0.005) continue;
  mkdirSync(`${after}/changed`, { recursive: true });
  writeFileSync(`${after}/changed/${f}`, Buffer.from(r.pair.split(',')[1], 'base64'));
  rows.push([f.replace(/\.png$/, ''), r.share]);
}
await browser.close();
rows.sort((a, b) => b[1] - a[1]);
const text = names.length
  ? `### Screens that differ from the last version\n${rows.length} of ${names.length}${rows.length ? '\n\n| Screen | Changed |\n|---|---|\n' + rows.map(([n, s]) => `| ${n} | ${(s * 100).toFixed(1)}% |`).join('\n') : ''}\n`
  : 'No pictures of an earlier version to compare with.\n';
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
