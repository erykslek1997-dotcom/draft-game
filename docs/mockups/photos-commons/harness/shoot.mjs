// node docs/mockups/photos-commons/harness/shoot.mjs <out dir> [names] [jobs.json]: every card and row at phone width.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.addInitScript((list) => { window.PLAYERS = list; }, (process.argv[3] ?? '').split(',').filter(Boolean));
if (process.argv[4]) await p.addInitScript((jobs) => { window.JOBS = jobs; }, JSON.parse(readFileSync(process.argv[4], 'utf8')));
await p.goto('http://localhost:5199/docs/mockups/photos-commons/harness/index.html');
await p.waitForSelector('body[data-ready]', { timeout: 60000 });
await p.evaluate(async () => {
  document.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; });
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
});
await p.waitForTimeout(500);
console.log(await p.evaluate(() => [...document.querySelectorAll('[data-prime]')].map((e) => `${e.dataset.shot.slice(5)} ${e.dataset.prime}`).join('; ')));
for (const e of await p.$$('[data-shot]')) await e.screenshot({ path: `${out}/${await e.getAttribute('data-shot')}.png` });
await b.close();
