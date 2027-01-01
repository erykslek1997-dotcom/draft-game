/** The ways through the game. `t` is play.mjs's hand: at (a named screen), tap, until, open, share. */
const PRE = [/^Skip$/, /Draw the lottery/, /Start the draft/];
/** Your pick: the third player offered (not always the best one), or the filter when nobody fits. */
const DRAFT = [['button.draft', 2], /Show players that fit/, ...PRE];
/** A live game: tip off, key moments, to the final. */
const GAME = [/^Skip to final/, /^Tip-off/];
/** Your game, on the bench: the report, a plan, the tip, and then on to the final score. */
const RUNS = [/^Play on/, ['.pg-stop .ask-card:not(.on):not(.off)', 1], ['.pg-ctrl .skip', 0], /^Skip$/, /^Final score/];
const coach = async (t, name) => {
  await t.until('.pg-report', [], { label: `${name}, the report` });
  await t.at(`${name} report`);
  await t.tap(/^Make the plan/);
  await t.at(`${name} plan`);
  await t.tap(t.phone ? '.pg-opts button >> nth=1' : '.pg-board section:first-of-type .pg-opts button >> nth=1');
  if (t.phone) await t.tap(/^Attack/);
  await t.tap(t.phone ? '.pg-opts button >> nth=1' : '.pg-board section:last-of-type .pg-opts button >> nth=1');
  await t.at(`${name} plan, chosen`);
  await t.tap(/^Tip off/);
  await t.page.waitForTimeout(9000);
  await t.at(`${name} live`);
  await t.until('.pg-end', RUNS, { label: `${name}, the final score`, limit: 200 });
  await t.at(`${name} final`);
};
/** The same in Draw Five, where a question or two stand in for the report and the plan. */
const answers = async (t, name) => {
  for (let i = 1; await t.seen('.pg-before.pg-ask .ask-card'); i++) {
    await t.at(`${name} question ${i}`);
    await t.tap('.ask-card >> nth=1');
    await t.page.waitForTimeout(1100);
  }
  await t.page.waitForTimeout(8000);
  await t.at(`${name} live`);
  await t.tap(/^Time-out/);
  await t.until('.pg-stop .ask-card', [], { label: `${name}, the question in a time-out` });
  await t.at(`${name} time-out`);
  await t.until('.pg-end', RUNS, { label: `${name}, the final score`, limit: 200 });
  await t.at(`${name} final`);
};
/** Draw Five: the pack, its cards turned over, the second of them. */
const DRAW = [/^Next/, /^Draft [A-Z]/, '.pk', /^Turn all$/, ['.card.pcard:not([inert])', 1], /^(Draw|Deal|Start with) /, /^(▶ )?Submit(?!.* to go)/];

const start = (t, mode) => t.tap(mode);
const draftScreens = async (t, name) => {
  await t.until('button.draft', PRE, { label: `${name}, your pick` });
  await t.at(`${name} draft`);
  await t.open(`${name} settings`, /^Settings/);
  await t.open(`${name} how to play`, /^How to play/);
  if (t.phone) {
    for (const tab of [/^Board/, /^Team/]) if (await t.has(tab)) { await t.tap(tab); await t.at(`${name} ${tab.source.slice(1)}`); }
    await t.tap(/^(Your pick|Draft)$/i);
  } else if (await t.has(/^Draft board/)) {
    await t.tap(/^Draft board/);
    await t.at(`${name} draft board`);
    await t.tap(/Hide draft board|Back to (the draft|your pick)/i);
  }
};

/** The Collection from a result: the teams, one of them, a man, his next card, and back out. */
async function collection(t) {
  await t.tap('.cl-open');
  await t.until('.cl-tile, .cl-tiles button', [], { label: 'The Collection' });
  await t.at('collection');
  await t.tap('.cl-tile');
  await t.at('collection team');
  await t.tap('.cl .ck:not(.miss)');
  await t.until('.cl-man', [], { label: 'a card in The Collection' });
  await t.at('collection card');
  await t.page.keyboard.press('Escape');
  await t.page.keyboard.press('Escape');
  await t.page.keyboard.press('Escape');
  await t.page.waitForSelector('.nt.cl', { state: 'detached' });
}

export const JOURNEYS = {
  /** Somebody's first visit: the film, one button, five picks, the game with the plan his assistant set, and on to the big draft. */
  async first(t) {
    // a tap while the name is still on the screen only ends the opening
    await t.page.waitForSelector('.ff.on', { timeout: 15000 });
    for (const page of ['players', 'modes', 'game', 'collection']) {
      await t.at(`first film, the ${page}`);
      if (page !== 'collection') await t.tap('.ff-say');
    }
    if (!(await t.has(/^Play$/))) throw new Error('the film has no Play at the end');
    await t.tap(/^Skip$/);
    await t.at('first menu');
    await t.page.reload();
    await t.until('.f3-first', [], { label: 'the film again after a reload' });
    await t.tap(/^Play$/);
    await t.until('.card.pcard:not([inert])', DRAW, { label: 'the first cards' });
    await t.at('first cards');
    await t.until('.pg-ask', DRAW, { limit: 150, label: 'the first game' });
    await t.at('first question');
    await t.tap(/^Full settings/);
    await t.at('first plan');
    await t.tap('.pg-rest');
    await t.at('first plan, all of it');
    await t.tap(t.phone ? '.pg-up' : /^Back$/);
    await t.until('.pg-ask', [], { label: 'the question again' });
    await t.tap('.ask-card >> nth=0');
    await t.until('.pg-end', RUNS, { label: 'the first final score', limit: 200 });
    await t.at('first final');
    await t.tap(/^See the result/);
    await t.until('button:has-text("All-Time Draft")', [], { label: 'the first result' });
    await t.at('first result');
    await t.tap(/^All-Time Draft$/);
    await t.until('button:has-text("Start the draft")', [], { label: 'the All-Time Draft' });
    await t.fresh();
    await t.until('button:has-text("Play the daily")', [], { label: 'the whole menu' });
    await t.at('menu after the first game');
  },
  async menu(t) {
    await t.at('menu');
    await t.open('settings', /^Settings/);
    await t.open('team and account', /^Your team and account/);
    for (const m of ['All-Time Draft', 'Draw Five', 'The Run', 'Mini Draft']) await t.open(`how ${m} works`, new RegExp(`^How ${m} works`));
    if (t.phone) for (const tab of ['Daily', 'Play', 'You']) { await t.tap(new RegExp(`^${tab}$`)); await t.at(`menu, ${tab}`); }
  },
  async drawfive(t) {
    await start(t, /^\d*\s*Draw Five(?! daily)/); // the real game: in the daily the Machine opens no packs
    await t.until('.btn.go', [], { label: 'Draw Five pre-game' });
    await t.at('draw five pre-game');
    await t.until('.hand .card.pcard:not([inert])', DRAW);
    await t.at('draw five cards');
    await t.until('.pg-ask', DRAW, { limit: 150, label: 'the game against the Machine' });
    await answers(t, 'draw five');
    await t.tap(/^See the result/);
    await t.until('button:has-text("Share")', [], { label: 'the result' });
    await t.at('draw five result');
    await t.share('draw five');
    // the same game again, now without a coach
    await t.tap(/^Watch the game again/);
    await t.page.waitForTimeout(6000);
    await t.at('draw five again');
    await t.tap(/^Final score/);
    await t.at('draw five again, final');
    await t.tap(/^Back to the result/);
  },
  async mini(t) {
    await start(t, /^\d*Mini Draft/);
    await t.until('button:has-text("Draw the lottery")', [], { label: 'Mini pre-game' });
    await t.at('mini pre-game');
    await draftScreens(t, 'mini');
    await t.until('.sx-rank', DRAFT, { label: 'Mini results' });
    await t.at('mini results');
    await t.open('player card', 'button.face-btn');
    if (t.phone) { await t.tap(/^Standings/); await t.at('mini standings'); await t.tap(/^Result/); }
    await t.share('mini');
    await t.tap(/^(Play )?(The )?tournament/i);
    await t.at('mini tournament');
    await t.tap(/^Play the Round of 16/);
    await coach(t, 'mini game');
    await t.tap(/^Back to the bracket/);
    await t.at('mini tournament, after a game');
  },
  async alltime(t) {
    await start(t, /^Start a draft/);
    // a first draft (the phone) has no lottery
    await t.until('button:has-text("Draw the lottery"), button:has-text("Start the draft")', [], { label: 'All-Time pre-game' });
    await t.at('all-time pre-game');
    await draftScreens(t, 'all-time');
    await t.until('button:has-text("Play the season"), .ph-dock button.go:has-text("Season")', DRAFT, { limit: 400, label: 'the full roster' });
    await t.at('all-time rotation');
    await t.tap(/^(Play the season|Season$)/);
    await t.until('.sx-rank', [], { label: 'All-Time results' });
    await t.at('all-time results');
    await t.open('results settings', /^Settings/);
    await t.open('results how to play', /^How to play/);
    await t.open('player card', 'button.face-btn');
    await t.share('all-time');
    await t.tap(/Play the season/);
    await t.until('button:has-text("Skip to the "), button:has-text("Sim to the ")', [], { label: 'the season', limit: 60 });
    await t.at('season under way');
    // the tab was closed: the season waits in the menu; and a phone's Back goes one screen back
    await t.page.reload();
    await t.until('button:has-text("Skip to the "), button:has-text("Sim to the ")', [/^Continue/], { label: 'the season again', limit: 60 });
    if (await t.has(/^Play game 1/)) {
      await t.tap(/^Play game 1/);
      await t.until('.pg-before.pg-ask .ask-card', [], { label: 'the first question' });
      await t.page.evaluate(() => history.back());
      await t.until('button:has-text("Sim to the ")', [], { label: 'the season, one step back', limit: 10 });
      // the report is one tap further, and then the game in its key moments: a question before each half of the plan, one in every stop
      await t.tap(/^Play game 1/);
      await t.tap(/^Full report/);
      await t.until('.pg-report', [], { label: 'the report' });
      await t.at('season report');
      await t.page.evaluate(() => history.back());
      await t.until('.pg-before.pg-ask .ask-card', [], { label: 'the question again', limit: 10 });
      await answers(t, 'season game');
      await t.tap(/^Back to the season/);
      await t.until('button:has-text("Sim to the ")', [], { label: 'the season after a game', limit: 20 });
    }
    await t.open('season how to play', /^How to play/);
    await t.open('season settings', /^Settings/);
    await t.at('season after the windows');
    await t.until('button:has-text("final standings")', [/^Skip to the (end|break)/, /^Sim to the (?!playoffs)/, /^No more month breaks/, /^Back to the season/, /^(Play|On) (on|with|to)/, /^Continue|^Resume/, /^Play [A-Z]/], { label: 'the end of the season' });
    await t.at('season over');
    await t.tap(/final standings/i);
    await t.at('season overview');
    for (const tab of ['Standings', 'Stats', 'Awards', 'Playoffs']) if (await t.has(new RegExp(`^${tab}`))) { await t.tap(new RegExp(`^${tab}`)); await t.at(`season ${tab}`); }
    await t.until('button:has-text("Share your season")', [/^Sim to the end/, /On to the |^Play the (first round|conf|semi|quarter|final)/i, /^Sim the /, /^Sim (your game|game \d)/, /^Sim to the playoffs/, /^Lift the trophy/, /^See who wins it/, /See the playoffs|Back to the playoffs/, /^Playoffs/], { label: 'the end of the playoffs' });
    await t.at('playoffs over');
    await t.share('season', /^Share your season/);
    if (t.phone) await t.page.evaluate(() => history.back()); // its bar goes to the menu from here
    else await t.tap(/^Back to the results/);
    await t.at('results after the season');
    await collection(t);
  },
  /** The Run: a squad built from the board, the map, the first game; then on until the run is over. */
  async run(t) {
    await start(t, /^\d*The Run/);
    await t.until('.d5i-go .btn', [], { label: 'The Run pre-game' });
    await t.at('run pre-game');
    await t.tap(/^Build your squad/);
    await t.until('#rn-coach', [], { label: 'the board' });
    await t.at('run board');
    await t.open('run how to play', /^How to play/);
    await t.tap('#rn-coach .rn-list button');
    // the second dearest he can pay at every position, then the bench
    for (const s of ['PG', 'SG', 'SF', 'PF', 'C']) { const men = t.page.locator(`#rn-${s} button.rn-man`); await men.nth(Math.min(1, (await men.count()) - 1)).click(); }
    for (let i = 0; i < 3; i++) await t.page.locator('#rn-bench button.rn-man:not(.held)').first().click();
    await t.at('run squad');
    await t.tap(/Start the run/);
    await t.until('.rn-map', [], { label: 'the map' });
    await t.at('run map');
    await t.until('.rn-rival', [], { label: 'the rival' });
    await t.at('run rival');
    // The report, the plan and the game as everywhere else.
    await t.tap(/^Play( the|$)/);
    await coach(t, 'run');
    const ROAD = [/^Take your reward/, /^Back to your squad/, /^See your run/, /^Sim$/, /^Make the plan/, ['.rn-lessons button', 0], /^Keep your eight/, /^Leave$/, /^Walk on/, /^(Take|Sign) (?!this)/, /^Make the switch/, ['.rn-rw button', 2], ['.rn-slots button', 0], /^Draw /, ['.hand .card.pcard', 0], ['.rn-list button:not([disabled])', 0], /^(Play|Go|See what|Back to the game)/, ['.rn-man:not([disabled])', 5], /^None of them/];
    for (let night = 0; night < 12 && !(await t.seen('.rn-end')); night++) {
      await t.until('.rn-end, .rn-tip.bad', ROAD, { limit: 200, label: 'the end of the run' });
      // over the cap (you paid for a coach, or a boss took caps away): change men until the five fits
      for (let i = 0; i < 40 && (await t.seen('.rn-tip.bad')); i++) {
        await t.page.locator('.rn-row2 button.rn-man').nth(i % 3).click();
        const can = t.page.locator('button.rn-man.can'), n = await can.count();
        await (n ? can.nth(Math.floor(i / 3) % n) : t.page.locator('button.rn-man.held')).click();
      }
    }
    await t.at('run end');
    await t.share('run');
  },
  /** The day's three drafts: each opens and takes its first pick. */
  async dailies(t) {
    await t.tap(/^Play the daily/);
    await t.until('button.draft', PRE, { label: 'the All-Time daily' });
    await t.at('all-time daily');
    await t.fresh();
    await t.tap(/Draw Five daily/);
    await t.until('.hand .card.pcard:not([inert])', DRAW, { label: 'the Draw Five daily' });
    await t.at('draw five daily');
    await t.fresh();
    await t.tap(/Mini daily/);
    await t.until('button.draft', PRE, { label: 'the Mini daily' });
    await t.at('mini daily');
    await t.until('.sx-rank', DRAFT, { label: 'the Mini daily results' });
    await t.at('mini daily results');
  },
  /** A friend's All-Time link: the board, then the two teams side by side (the CPU finishes the draft here). */
  async challenge(t) {
    const five = [['PG', 'Shai Gilgeous-Alexander'], ['SG', 'Klay Thompson'], ['SF', 'Giannis Antetokounmpo'], ['PF', 'Karl-Anthony Towns'], ['C', 'Dikembe Mutombo']];
    await t.fresh(`?test=1&${new URLSearchParams({ draftSeed: '4242', cn: 'Shreveport Catfish', co: '82', cr: '9', cf: '16', cs: JSON.stringify(five), cv: '[84,66,80,79,83,70,88]' })}`);
    await t.until('.duel-t', [/Auto-finish/, ...PRE, /^Start a draft/], { limit: 200, label: 'the duel card' });
    await t.at('challenge result');
  },
};
