/**
 * 2026-12-24: two automatic players in one online room, against a throwaway local server (server.mjs), never the real
 * database. Each story plays to the end on both screens and checks they saw the same draft and the same result.
 *   POSTGREST=… GAME_URL=http://localhost:4174/draft-game/ node e2e/online.mjs mini duel alltime late cut leave refresh
 * The game must be built with VITE_SUPABASE_URL=https://example-project.supabase.co and any key.
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { lookAtScreen } from './check.mjs';
import { startServer } from './server.mjs';
import { ALLOWED } from './allowed.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.GAME_URL ?? 'http://localhost:4174/draft-game/';
const HOST = 'example-project.supabase.co';
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const PLAY = [['button.draft', 1], /Show players that fit/, /^Ready$/, /^(▶ )?Tip.off/, /Lock in|^Submit|Set the rotation|Done with|^Send/, /^Skip to final/, /^Skip to the end of the season/, /^No more month breaks/, /^(See )?the final standings/, /^On to the playoffs/, /^Play (on|December|January|February|March|April)|second half|^Back to the season/, /^See the playoffs/, /^Playoffs →/, /^Lift the trophy/, /^Watch the rest/, /^Sim the (first|round|play|quarter|semi|conf|final)/, /^Skip to the (break|end|month break|All-Star break)/, /Sim to the playoffs/, /^Sim to the end/, /^(▶ )?(The )?Tournament$/, /^Simulate|^Sim |Play the (season|playoffs|tournament)|^Next round|^Show the|^Continue|^Reveal|^(▶ )?(The )?(Season|Playoffs)$/];

async function player(browser, srv, name, device) {
  const ctx = await browser.newContext(device === 'desk' ? { viewport: { width: 1440, height: 900 } } : { ...devices['Pixel 7'], deviceScaleFactor: 1 });
  await ctx.route((u) => !['localhost', HOST].includes(u.hostname), (r) => r.abort());
  await ctx.addInitScript(() => {
    localStorage.setItem('primeball.online.v1', '1');
    localStorage.setItem('draftverse.settings.v1', JSON.stringify({ draftSpeed: 'instant', vibration: 'off', motion: 'full', shareData: 'off' }));
  });
  const link = await srv.attach(ctx, HOST);
  const page = await ctx.newPage();
  const found = new Map();
  const add = (f) => { const k = `${f.kind}|${f.where}|${f.what.replace(/\d+/g, '#').slice(0, 60)}`; if (!found.has(k) && !ALLOWED.some((a) => a.test(f))) found.set(k, f); };
  page.on('pageerror', (e) => add({ kind: 'page error', where: name, what: String(e.stack ?? e).slice(0, 300) }));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/Failed to load resource|WebSocket/.test(m.text())) add({ kind: `console ${m.type()}`, where: name, what: m.text().slice(0, 300) }); });
  let pics = 0;
  const p = {
    name, page, link, found, log: [],
    shot: (label) => page.screenshot({ path: `${OUT}online-${p.story}-${name}-${String(++pics).padStart(2, '0')}-${label}.png` }).catch(() => {}),
    async look() {
      const key = (f) => `${f.kind}|${f.where}|${f.what}`;
      const first = await page.evaluate(lookAtScreen).catch(() => []);
      await page.waitForTimeout(500);
      const again = new Set((await page.evaluate(lookAtScreen).catch(() => [])).map(key));
      for (const f of first) if (again.has(key(f))) add(f);
    },
    /** One move: the first rule with a button on screen. */
    step: (rules = PLAY) => page.evaluate((list) => {
      const vis = [...document.querySelectorAll('button:not(:disabled), a[href], [role="button"]')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0);
      for (const [kind, src, nth] of list) {
        const m = vis.filter((e) => (kind === 'css' ? e.matches(src) : new RegExp(src, 'i').test((e.getAttribute('aria-label') || e.textContent).trim())));
        if (m.length) { const e = m[Math.min(m.length - 1, nth ?? 0)]; e.click(); return `${e.textContent.trim().slice(0, 40)}`; }
      }
      return '';
    }, rules.map((r) => (Array.isArray(r) ? ['css', r[0], r[1]] : ['text', r.source]))).catch(() => ''),
    text: () => page.evaluate(() => document.body.innerText).catch(() => ''),
    async enter(code) {
      await page.goto(URL_ + (code ? `?room=${code}` : '?test=1'));
      if (!code) await page.locator(p.long ? '.f3-start' : '.f3-row', p.long ? {} : { hasText: p.story === 'duel' ? /Duel/ : /Mini/ }).first().click({ timeout: 20000 });
      await page.getByPlaceholder('Name').fill(name);
      await page.locator('button:visible', { hasText: code ? /^Join$/ : /^Make a new room/ }).first().click();
      await page.waitForSelector('.mp-players', { timeout: 20000 });
      return code ?? new URL(await page.locator('.mp-link code').textContent()).searchParams.get('room');
    },
  };
  return p;
}

const picksOf = (srv) => Number(srv.sql('-c', "select count(*) from mp_picks p join mp_rooms r on r.id = p.room_id"));
/** What both screens must agree on at the end: a Duel's score, a tournament's or a season's champion. */
const resultOf = (name, text) => {
  const t = text.replace(/\s+/g, ' ');
  if (name === 'duel') return [...t.matchAll(/(?:Bo|Ann|You) (?:\d+ ){4}(\d{2,3})\b/gi)].slice(0, 2).map((m) => m[1]).sort().join('-');
  if (name === 'alltime' || name === 'late') return t.match(/the finals · ([\w' ]+ \d, [\w' ]+ \d)/i)?.[1] ?? '';
  return t.match(/([A-Z][\w' ]{3,40}?) (?:win|wins|won|take|takes) (?:it all|the (?:title|tournament|cup|championship))/i)?.[1] ?? t.match(/champions?:? ([A-Z][\w' ]{2,30})/i)?.[1] ?? '';
};

const STORIES = { mini: {}, duel: {}, alltime: { limit: 420 }, late: { limit: 420 }, cut: { at: 20 }, leave: { at: 20 }, refresh: { at: 20 } };
async function story(name, srv, browser) {
  const started = Date.now();
  const s = () => Math.round((Date.now() - started) / 1000);
  const A = await player(browser, srv, 'Ann', 'phone');
  const B = await player(browser, srv, 'Bo', 'desk');
  const long = name === 'alltime' || name === 'late';
  A.story = B.story = name;
  A.long = B.long = long;
  const problems = [];
  const code = await A.enter();
  await B.enter(code);
  await A.page.waitForFunction(() => document.querySelectorAll('.mp-players li').length === 2, null, { timeout: 8000 }).catch(() => problems.push('the host does not see the friend'));
  await A.shot('lobby'); await B.shot('lobby');
  await A.page.locator('button:visible', { hasText: /^Chat$/i }).or(A.page.getByLabel('Open the room chat')).locator('visible=true').first().click({ timeout: 5000 }).catch(() => problems.push('no chat button'));
  await A.page.getByPlaceholder('Message').fill('hello from Ann').catch(() => problems.push('no chat field'));
  await A.page.keyboard.press('Enter');
  await B.page.getByLabel('Open the room chat').click({ timeout: 5000 }).catch(() => {});
  await B.page.getByText('hello from Ann').first().waitFor({ timeout: 5000 }).catch(() => problems.push('the chat line did not arrive'));
  await A.shot('chat');
  for (const p of [A, B]) await p.page.getByLabel('Close the chat').locator('visible=true').click({ timeout: 3000 }).catch(() => {});
  await A.step([/^Start the draft|^Start$/]);
  const total = name === 'duel' ? 10 : long ? 160 : 80;
  let event = 0; let last = 0; let lastAt = Date.now(); let slowest = 0;
  const limit = (STORIES[name].limit ?? 280) * 1000;
  const drive = async (p, until) => {
    while (!until()) {
      if (p.gone) return;
      const did = await p.step([['button.draft', 1], /Show players that fit/]);
      if (did) p.log.push(`${s()}s ${did}`);
      await p.page.waitForTimeout(did ? 400 : 250).catch(() => {});
    }
  };
  let n = 0;
  const watch = (async () => {
    while (n < total && Date.now() - started < limit) {
      n = picksOf(srv);
      if (n !== last) { slowest = Math.max(slowest, Date.now() - lastAt); last = n; lastAt = Date.now(); }
      if (STORIES[name].at && !event && n >= STORIES[name].at) {
        event = Date.now();
        if (name === 'cut') { B.link.cut(true); setTimeout(() => B.shot('while-cut'), 20_000); setTimeout(() => { B.link.cut(false); B.back = Date.now(); }, 45_000); }
        if (name === 'leave') { B.gone = true; await B.shot('before-leaving'); await B.page.close(); }
        if (name === 'refresh') { await B.page.reload(); await B.page.waitForTimeout(1500); await B.shot('after-refresh'); }
      }
      if (Date.now() - lastAt > 90_000) { problems.push(`the draft stood still at pick ${n}`); break; }
      await new Promise((r) => setTimeout(r, 400));
    }
  })();
  const over = () => n >= total || problems.some((p) => /stood still/.test(p)) || Date.now() - started > limit;
  await Promise.all([drive(A, over), drive(B, over), watch]);
  await A.look(); if (!B.gone) await B.look();
  if (n < total) problems.push(`the draft ended at ${n} of ${total}`);
  console.log(`   ${name}: draft of ${n} in ${s()}s, longest wait ${Math.round(slowest / 1000)}s, Ann clicked ${A.log.length}, Bo ${B.log.length}`);
  if (name === 'cut') {
    while (!B.back) await new Promise((r) => setTimeout(r, 500));
    await B.page.waitForFunction(() => !document.querySelector('.mp-busy'), null, { timeout: 40_000 }).then(() => console.log(`   cut: the live link was back ${Math.round((Date.now() - B.back) / 1000)}s after the internet`)).catch(() => problems.push('the live link never came back'));
  }
  // after the draft: both click on until nothing is left to click
  const here = [A, B].filter((p) => !p.gone);
  await Promise.all(here.map(async (p) => {
    let idle = 0; let i = 0;
    const waits = Date.now() + 10_000;
    if (name === 'late' && p === B) { await p.page.waitForTimeout(70_000); await p.shot('clock-ran-out'); } else if (name === 'late') { p.page.waitForTimeout(8000).then(() => p.shot('waiting')); } // Bo never sends the team: the clock does
    while (idle < 12 && i++ < 190 && Date.now() - started < limit) {
      const did = await p.step(PLAY.slice(2));
      if (did) p.log.push(`${s()}s ${did}`);
      idle = did ? (name === 'late' && p === A && Date.now() < waits ? -80 : 0) : idle + 1;
      await p.page.waitForTimeout(900);
      if (long && !p.top) {
        const t = (await p.text()).replace(/\s+/g, ' ');
        if (/regular season · final/i.test(t)) p.top = (t.match(/took the one seed at (\d+–\d+)/i) ?? t.match(/standings 1 \w{3} .*?(\d+–\d+)/i) ?? t.match(/(\d+–\d+), first/i))?.[1];
      }
      if (i % 12 === 2) await p.shot(`after-${i}`);
    }
    await p.look(); await p.shot('end');
  }));
  const ends = await Promise.all(here.map(async (p) => (p.top ? `${p.top} ` : '') + resultOf(name, await p.text())));
  console.log(`   ${name}: result on screen: ${ends.map((e) => e || '—').join(' | ')}`);
  if (ends.some((e) => !e)) problems.push('a screen never reached the result');
  else if (new Set(ends.map((e) => e.toLowerCase().split(' final')[0])).size > 1) problems.push('the two screens show different results');
  if (process.env.STEPS) for (const p of here) console.log(`   ${p.name} sees: ${(await p.text()).replace(/\s+/g, ' ').slice(0, 420)}`);
  const failedCalls = here.flatMap((p) => p.link.calls.filter((c) => c.status >= 400).map((c) => `${p.name} ${c.what} ${c.status} ${c.said}`));
  console.log(`${problems.length ? '✗' : '✓'} ${name}, ${s()}s`);
  for (const x of problems) console.log(`   ! ${x}`);
  for (const x of [...new Set(failedCalls)].slice(0, 8)) console.log(`   refused: ${x}`);
  for (const p of here) { for (const f of p.found.values()) console.log(`   ${p.name}: ${f.kind} · ${f.where} · ${f.what}`); if (process.env.STEPS) console.log(`   ${p.name} steps: ${p.log.slice(-14).join(' · ')}`); }
  await A.page.context().close(); await B.page.context().close();
  return problems.length + here.reduce((k, p) => k + p.found.size, 0);
}

const srv = await startServer();
const browser = await chromium.launch();
let bad = 0;
try {
  for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(STORIES)) {
    srv.sql('-c', 'truncate mp_rooms cascade');
    try { bad += await story(name, srv, browser); } catch (e) { bad++; console.log(`✗ ${name}: ${e.message.slice(0, 400)}`); }
  }
} finally { await browser.close(); srv.stop(); }
process.exit(bad ? 1 : 0);
