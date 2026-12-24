/** The ways through the game. `t` is play.mjs's hand: at (a named screen), tap, until, open, share. */
const PRE = [/^Skip$/, /Draw the lottery/, /Start the draft/];
/** Your pick: the third player offered (not always the best one; PICK=0 takes the best), or the filter when nobody fits. */
const DRAFT = [['button.draft', Number(process.env.PICK ?? 2)], /Show players that fit/, ...PRE];
/** A live game: the drawn highlights, a few plays of them, then the text to the final. */
const watchGame = async (t, name) => {
  await t.at(`${name}, before`);
  await t.tap(/^Highlights/);
  await t.tap(/^Skip ›/);
  await t.until('.bc-call.big, .bc-call.miss', [], { limit: 45, label: 'a play in the highlights' });
  await t.at(`${name}, highlights`);
  await t.tap(/^(Last 5:00|Q4)/);
  await t.until('.bc-call.big, .bc-call.miss', [], { limit: 45, label: 'a late play in the highlights' });
  await t.at(`${name}, last minutes`);
  await t.tap(/^Text only/);
  await t.at(`${name}, live`);
  await t.tap(/^Skip to final/);
  await t.at(`${name}, final`);
  // once more, to the last buzzer: the winners, and then the final score comes back by itself
  await t.tap(/^Highlights/);
  await t.tap(/^(Last 5:00|Q4)/);
  await t.until('.bc-call p:text-matches("(win|take)s? (it|the title)!$")', [/^Skip ›/], { limit: 150, label: 'the winners' });
  await t.at(`${name}, winners`);
  await t.until('button:visible:text-matches("^Highlights$", "i")', [], { limit: 15, label: 'the final score after the winners' });
  await t.tap(/^Share the best play/);
  await t.until('.clip video', [], { limit: 100, label: 'the video of the best play' });
  await t.at(`${name}, video`);
  await t.tap(/^(Close|✕)$/);
};
const DRAW = [/^Next/, /^Draft [A-Z]/, ['.card.pcard', 1], /^(Draw|Deal) /, /^(▶ )?Submit(?!.* to go)/];

/** Through the season without stopping, and into the playoffs. */
const SEASON_ON = [/final standings/i, /On to the playoffs/, /^Sim to the playoffs/, /See the playoffs/, /^Sim your game/, /^Skip to the (end|break)/, /^No more month breaks/, /^Back to the season/, /^(Play|On) (on|with|to)/, /^▶(?! Play game)|^Continue|^Resume/, /^Playoffs →/, /^Overview/];

const start = (t, mode) => t.tap(mode);
const draftScreens = async (t, name) => {
  await t.until('button.draft', PRE, { label: `${name}, your pick` });
  await t.at(`${name} draft`);
  await t.open(`${name} settings`, /^Settings/);
  await t.open(`${name} how to play`, /^How to play/);
  if (t.phone) {
    for (const tab of [/^Board/, /^Team/]) if (await t.has(tab)) { await t.tap(tab); await t.at(`${name} ${tab.source.slice(1)}`); }
    await t.tap(/^(Your pick|Draft)$/i);
  } else if (await t.has(/Show draft board/)) {
    await t.tap(/Show draft board/);
    await t.at(`${name} draft board`);
    await t.tap(/Hide draft board|Back to (the draft|your pick)/i);
  }
};

export const JOURNEYS = {
  async menu(t) {
    await t.at('menu');
    await t.open('settings', /^Settings/);
    await t.open('team and account', /^Your team and account/);
    for (const m of ['All-Time Draft', 'Draw Five', 'Mini Draft', 'Duel']) await t.open(`how ${m} works`, new RegExp(`^How ${m} works`));
    if (t.phone) for (const tab of ['Daily', 'Play', 'You']) { await t.tap(new RegExp(`^${tab}$`)); await t.at(`menu, ${tab}`); }
  },
  async drawfive(t) {
    await start(t, /^\d*Draw Five/);
    await t.until('.btn.go', [], { label: 'Draw Five pre-game' });
    await t.at('draw five pre-game');
    await t.until('.card.pcard', DRAW);
    await t.at('draw five cards');
    await t.until('button:has-text("Play-by-play")', DRAW, { limit: 90, label: 'the game against the Machine' });
    await watchGame(t, 'draw five game');
    await t.tap(/^See the result/);
    await t.until('button:has-text("Share")', [], { label: 'the result' });
    await t.at('draw five result');
    await t.share('draw five');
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
    await t.tap(/^▶ (The )?tournament/i);
    await t.at('mini tournament');
    await t.tap(/^▶ Play the Round of 16/);
    await watchGame(t, 'mini game');
    for (const tab of [/^Box score/, /^Team stats/]) { await t.tap(tab); await t.at(`mini ${tab.source.slice(1)}`); }
    await t.tap(/^Back to the bracket/);
    await t.at('mini tournament, after a game');
  },
  async alltime(t) {
    await start(t, /^Start a draft/);
    await t.until('button:has-text("Draw the lottery")', [], { label: 'All-Time pre-game' });
    await t.at('all-time pre-game');
    await draftScreens(t, 'all-time');
    await t.until('button:has-text("Play the season"), button:has-text("▶ Season")', DRAFT, { limit: 400, label: 'the full roster' });
    await t.at('all-time rotation');
    await t.tap(/^(Play the season|▶ Season)/);
    await t.until('.sx-rank', [], { label: 'All-Time results' });
    await t.at('all-time results');
    await t.open('player card', 'button.face-btn');
    await t.share('all-time');
    await t.tap(/Play the season/);
    await t.until('button:has-text("Skip to the end of the season"), button:has-text("Skip to the ")', [], { label: 'the season', limit: 60 });
    await t.at('season under way');
    await t.tap(/^Watch (the next game|it$)/, 30000);
    await watchGame(t, 'season game');
    await t.tap(/^Back to the (season|calendar)/);
    await t.until('button:has-text("final standings")', [/^Skip to the (end|break)/, /^No more month breaks/, /^Back to the season/, /^(Play|On) (on|with|to)/, /^▶|^Continue|^Resume/, /^Play [A-Z]/], { label: 'the end of the season' });
    await t.at('season over');
    await t.tap(/final standings/i);
    await t.at('season overview');
    for (const tab of ['Standings', 'Stats', 'Awards', 'Playoffs']) if (await t.has(new RegExp(`^${tab}`))) { await t.tap(new RegExp(`^${tab}`)); await t.at(`season ${tab}`); }
    const PO = [/On to the playoffs/, /^Sim to the playoffs/, /See the playoffs/, /^Sim your game/, /^Playoffs →/, /^Playoffs →/, /^Overview/];
    await t.until('button:has-text("Play game 1"), button:has-text("Sim to the end"), button:has-text("Share your season")', PO, { label: 'the playoffs' });
    if (await t.has(/Play game 1/)) {
      await t.tap(/Play game 1/);
      await watchGame(t, 'playoff game');
      await t.tap(/^Back to the series/);
      await t.at('playoff series');
    }
    await t.until('button:has-text("Share your season")', [/^Sim to the end/, /^Sim the (rest|series)/, /^On to the/, /^Lift the trophy/, /^Watch the rest/, /On to the playoffs/, /^Sim to the playoffs/, /See the playoffs/, /^Sim your game/, /^Playoffs →/, /^Overview/], { label: 'the end of the playoffs' });
    await t.at('playoffs over');
    await t.share('season', /^Share your season/);
  },
  /** A playoff game with the CPU's own draft for you: the first of these seasons that gets you there. */
  async playoffs(t) {
    for (const seed of ['4242', '7', '11', '23', '31', '42']) {
      await t.fresh(`?test=1&draftSeed=${seed}`);
      await t.until('.sx-rank', [/Auto-finish/, ...PRE, /^Start a draft/], { limit: 200, label: 'the results' });
      await t.tap(/Play the season/);
      await t.until('button:has-text("Play game 1"), button:has-text("Sim to the end"), button:has-text("Share your season")', SEASON_ON, { limit: 90, label: 'the playoffs' });
      if (!(await t.has(/Play game 1/))) continue;
      await t.tap(/Play game 1/);
      await watchGame(t, 'playoff game');
      await t.tap(/^Back to the series/);
      await t.at('playoff series');
      return;
    }
    throw new Error('no playoffs in six seasons');
  },
  async duel(t) {
    await start(t, /^1v1\s*Duel/);
    await t.until('.btn.go', [], { label: 'Duel pre-game' });
    await t.at('duel pre-game');
    await draftScreens(t, 'duel');
    await t.until('button:has-text("Play the game")', DRAFT, { label: 'both fives' });
    await t.at('duel fives');
    await t.tap(/Play the game/);
    await watchGame(t, 'duel game');
    for (const tab of [/^Box score/, /^Team stats/]) { await t.tap(tab); await t.at(`duel ${tab.source.slice(1)}`); }
  },
  /** The day's three drafts: each opens and takes its first pick. */
  async dailies(t) {
    await t.tap(/^Tip off/);
    await t.until('button.draft', PRE, { label: 'the All-Time daily' });
    await t.at('all-time daily');
    await t.fresh();
    await t.tap(/Draw Five daily/);
    await t.until('.card.pcard', DRAW, { label: 'the Draw Five daily' });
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
