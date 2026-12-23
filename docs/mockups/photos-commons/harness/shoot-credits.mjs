// node docs/mockups/photos-commons/harness/shoot-credits.mjs <out dir>: Settings and Photo credits on a phone.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:5199/docs/mockups/photos-commons/harness/credits.html');
await p.waitForSelector('.phc-row');
await p.waitForTimeout(500);
await p.screenshot({ path: `${out}/settings.png` });
await p.click('.phc-row');
await p.waitForSelector('.phc img');
await p.waitForTimeout(600);
await p.screenshot({ path: `${out}/credits.png` });
console.log(await p.evaluate(() => ({ wide: document.documentElement.scrollWidth, n: document.querySelectorAll('.phc li').length })));
await b.close();
