/**
 * 2026-12-24, the launch safeguards: plays the built game like a person, in every mode, on a phone and on a
 * desktop, and looks at every screen on the way (check.mjs). The site is published only when this passes
 * (.github/workflows/deploy.yml).
 *
 *   npx vite build && npx vite preview --port 4173 &
 *   node e2e/play.mjs [journey[:phone|desk|small] ...]     pictures and report.json land in e2e/out
 *
 * SEED=7 plays the same boards again (every run prints its seed); STEPS=1 prints every click.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { lookAtScreen } from './check.mjs';
import { ALLOWED } from './allowed.mjs';
import { JOURNEYS } from './journeys.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.GAME_URL ?? 'http://localhost:4173/draft-game/';
const OUT = new URL('./out/', import.meta.url).pathname;
const SEED = Number(process.env.SEED ?? Math.floor(Math.random() * 1e6));
const AT_ONCE = Number(process.env.AT_ONCE ?? 2);
mkdirSync(OUT, { recursive: true });

const DEVICES = {
  phone: { ...devices['Pixel 7'], deviceScaleFactor: 1 },
  small: { ...devices['Pixel 7'], viewport: { width: 360, height: 640 }, screen: { width: 360, height: 640 }, deviceScaleFactor: 1 },
  desk: { viewport: { width: 1440, height: 900 } },
};

async function run(browser, name, device) {
  const started = Date.now();
  const ctx = await browser.newContext(DEVICES[device]);
  const page = await ctx.newPage();
  const found = new Map();
  const stages = [];
  let stage = 'start';
  const add = (f) => {
    const key = `${f.kind}|${f.where}|${f.what.replace(/\d+/g, '#').slice(0, 60)}`;
    if (ALLOWED.some((a) => a.test(f)) || found.has(key)) return false;
    found.set(key, { ...f, stage });
    return true;
  };
  page.on('pageerror', (e) => add({ kind: 'page error', where: stage, what: String(e.stack ?? e).slice(0, 300) }));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) add({ kind: 'console error', where: stage, what: m.text().slice(0, 300) }); });
  page.on('response', (r) => { if (r.status() >= 400) add({ kind: 'missing file', where: stage, what: `${r.status()} ${r.url()}` }); });
  // nothing leaves this machine: no database, no statistics
  const home = new URL(URL_).origin;
  await ctx.route((u) => u.origin !== home && /^https?:/.test(u.protocol), (r) => r.abort());
  await ctx.route((u) => u.origin !== home && /^wss?:/.test(u.protocol), (r) => r.abort());
  await page.addInitScript(([seed, first, drafted]) => {
    // the game takes its boards from Math.random: a seeded one repeats them
    let a = seed;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let x = Math.imul(a ^ (a >>> 15), 1 | a);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
    if (!localStorage.getItem('draftverse.settings.v1')) localStorage.setItem('draftverse.settings.v1', JSON.stringify({ draftSpeed: 'instant', vibration: 'off', motion: 'full', shareData: 'off' }));
    // everybody but the newcomer has played a game: his menu has them all
    if (!first && !localStorage.getItem('draftverse.path.done')) localStorage.setItem('draftverse.path.done', drafted ? '["bestfive","draft"]' : '["bestfive"]');
    Object.defineProperty(navigator, 'canShare', { value: undefined });
    // a slow phone with the ground moving is never idle (2026-12-28: the season waited for that and never started)
    window.requestIdleCallback = (fn, o) => (o?.timeout ? setTimeout(fn, o.timeout) : 0);
    window.cancelIdleCallback = (x) => clearTimeout(x);
    // a finger on the Machine's pack while it tears (2027-01-01, the user: the game stood still there): it has to open all the same
    setInterval(() => {
      const pk = document.querySelector('.pk-table.auto:not([data-poked]) .pk');
      if (!pk || !(+pk.querySelector('.pk-mouth')?.style.opacity > 0.2)) return;
      pk.parentElement.dataset.poked = '1';
      // on what lies in the button, where a finger lands: the button itself is switched off
      for (const type of ['pointerdown', 'pointerup']) pk.querySelector('.pk-in').dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'touch', clientX: 200, clientY: 300 }));
      setTimeout(() => { if (pk.isConnected) throw new Error("the Machine's pack stopped under a finger"); }, 5000);
    }, 50);
  }, [SEED, name === 'first', device === 'desk']);

  let pics = 0;
  const shot = async (label) => page.screenshot({ path: `${OUT}${name}-${device}-${String(++pics).padStart(2, '0')}-${label.replace(/\W+/g, '-').toLowerCase()}.png` }).catch(() => {});
  const look = async () => {
    const first = await page.evaluate(lookAtScreen).catch(() => []);
    if (!first.length) return;
    await page.waitForTimeout(500);
    // a slow computer can still have the cards in the air: the second look waits for them to land
    await page.waitForFunction(() => !document.getAnimations().some((m) => m.playState === 'running' && m.effect?.getComputedTiming().iterations !== Infinity), null, { timeout: 8000 }).catch(() => {});
    const again = new Set((await page.evaluate(lookAtScreen, true).catch(() => [])).map((f) => JSON.stringify(f)));
    const fresh = first.filter((f) => again.has(JSON.stringify(f))).filter(add);
    if (fresh.length) await shot(`found-${fresh[0].kind}`);
  };
  const t = {
    page, device, url: URL_, look,
    phone: device !== 'desk',
    /** A named screen: looked at, photographed. */
    async at(label) { stage = label; stages.push(`${label} ${Math.round((Date.now() - started) / 1000)}s`); await page.waitForTimeout(700); await look(); await shot(label); },
    seen: (sel) => page.locator(sel).locator('visible=true').count().then((n) => n > 0),
    async tap(what, timeout = 15000) {
      const l = (typeof what === 'string' ? page.locator(what) : page.locator('button, a[href], [role="button"]').filter({ hasText: what })).locator('visible=true').first();
      await l.click({ timeout });
    },
    has: (re) => page.locator('button, a[href], [role="button"]').filter({ hasText: re }).locator('visible=true').count().then((n) => n > 0),
    async fresh(query = '') { await page.goto(URL_ + query); await page.waitForTimeout(500); },
    /** Opens something from the screen, looks at it, closes it again. */
    async open(label, what) {
      const l = typeof what === 'string' ? page.locator(what) : page.getByRole('button', { name: what });
      await l.locator('visible=true').first().click({ timeout: 15000 });
      await t.at(label);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      if (await t.seen('[role="dialog"], [aria-modal="true"]')) {
        await page.locator('[role="dialog"] button, [aria-modal="true"] button').filter({ hasText: /^(×|✕|Close|Done|Got it|Back)/i }).or(page.getByRole('button', { name: /^close/i })).locator('visible=true').first().click({ timeout: 5000 });
        await page.waitForTimeout(400);
      }
    },
    /** The share window: both pictures, and a saved file that is a real picture. */
    async share(label, button = /^Share$/) {
      await t.tap(button);
      await t.at(`${label} share, post`);
      await t.tap(/^Story$/);
      await t.at(`${label} share, story`);
      const [file] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), t.tap(/^Save image/)]);
      const png = readFileSync(await file.path());
      const size = `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}`;
      if (size !== '1080×1920' || png.length < 150_000) add({ kind: 'bad saved picture', where: label, what: `${size}, ${png.length} bytes` });
      writeFileSync(`${OUT}${name}-${device}-saved-${label.replace(/\W+/g, '-')}.png`, png);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      if (await t.seen('.sharem2')) await page.getByRole('button', { name: /^close/i }).locator('visible=true').first().click({ timeout: 5000 });
      await page.waitForTimeout(400);
    },
    /** Goes on like a player: every step clicks the first rule that matches, until `done` shows. */
    async until(done, rules, { limit = 120, label = done } = {}) {
      const end = Date.now() + limit * 1000;
      let last = '';
      while (Date.now() < end) {
        if (await t.seen(done)) return;
        await look();
        const hit = await page.evaluate((list) => {
          const vis = [...document.querySelectorAll('button:not(:disabled), a[href], [role="button"]')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0);
          for (const [kind, src, nth] of list) {
            const m = kind === 'css' ? vis.filter((e) => e.matches(src)) : vis.filter((e) => new RegExp(src, 'i').test((e.getAttribute('aria-label') || e.textContent).trim()));
            if (!m.length) continue;
            const e = m[Math.min(m.length - 1, nth ?? 0)];
            e.click();
            return `${src} → ${e.textContent.trim().slice(0, 30)}`;
          }
          return '';
        }, rules.map((r) => (Array.isArray(r) ? ['css', r[0], r[1]] : r instanceof RegExp ? ['text', r.source] : ['css', r]))).catch(() => '');
        if (hit) last = hit;
        if (hit && process.env.STEPS) console.log(`   ${name}:${device} ${Math.round((Date.now() - started) / 1000)}s ${hit}`);
        await page.waitForTimeout(hit ? 500 : 700);
      }
      throw new Error(`stuck before "${label}"; last step: ${last || 'none'}`);
    },
  };
  let failed = null;
  try {
    await page.goto(URL_);
    await JOURNEYS[name](t);
  } catch (e) {
    failed = String(e.message).split('\n').slice(0, 3).join(' ');
    await shot('stuck');
  }
  await ctx.close();
  return { name, device, seconds: Math.round((Date.now() - started) / 1000), stages, failed, found: [...found.values()] };
}

const asked = process.argv.slice(2);
const all = Object.keys(JOURNEYS).flatMap((n) => (JOURNEYS[n].devices ?? ['phone', 'desk']).map((d) => [n, d]));
const list = asked.length ? asked.flatMap((a) => { const [n, d] = a.split(':'); if (!JOURNEYS[n]) throw new Error(`no journey "${n}"`); return d ? [[n, d]] : all.filter(([x]) => x === n); }) : all;
console.log(`seed ${SEED}`);
const browser = await chromium.launch();
const results = [];
const queue = [...list];
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let j = queue.shift(); j; j = queue.shift()) {
    let r = await run(browser, ...j);
    if (r.failed && !r.found.length && process.env.CI) {
      console.log(`  ${r.name} on ${r.device} got stuck (${r.failed}); once more`);
      r = await run(browser, ...j);
    }
    results.push(r);
    console.log(`${r.failed || r.found.length ? '✗' : '✓'} ${r.name} on ${r.device}, ${r.seconds}s: ${r.stages.join(' · ')}`);
    if (r.failed) console.log(`    STUCK: ${r.failed}`);
    for (const f of r.found) console.log(`    ${f.kind} [${f.stage}] ${f.where}: ${f.what}`);
  }
}));
await browser.close();
writeFileSync(`${OUT}report.json`, JSON.stringify(results, null, 1));
const bad = results.filter((r) => r.failed || r.found.length);
console.log(bad.length ? `\n${bad.length} of ${results.length} journeys have something to fix.` : `\nAll ${results.length} journeys passed.`);
process.exit(bad.length ? 1 : 0);
