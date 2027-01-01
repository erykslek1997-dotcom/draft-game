/** The Collection: everybody has a page, every special card can be read and earned, and nothing counts twice. `npx tsx scripts/testCollection.ts` */
const store = new Map<string, string>();
(globalThis as Record<string, unknown>).window = Object.assign(new EventTarget(), { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } });
import { teamsForSpan } from '../src/engine/spanTeams';
import { primeOf } from '../src/engine/prime';
import type { BoxLineStats } from '../src/engine/liveGame';
import { COLLECTION_SIZE, hunt, hunting, hunts, joined, newsOf, ownedBy, ownedCount, sought, todays } from '../src/components/collection';
import { cardsOf, collect, dayFace, collectionPool, collectSigned, momentList, momentsToday, nearWords, PAGES, pagesBy, ROOKIE_AFTER, TOP } from '../src/components/collectionCards';
import { momentDays } from '../src/components/momentDays';
import days from '../src/data/momentDays.json';
import twelve from '../src/data/topTwelve.json';
import { TEAM_KITS, TEAM_PATTERNS } from '../src/components/teamKits';
import { contrastRatio, sanitizeCrest } from '../src/components/teamLogoKit';

// an ordinary day, whenever this runs: on the anniversary of a famous night its card takes less
const RealDate = Date, on = (day: string) => void (globalThis.Date = class extends RealDate { constructor(...x: []) { super(...((x.length ? x : [`${day}T12:00:00`]) as [])); } } as DateConstructor);
on('2027-08-01');
todays.clear();

let bad = 0;
const ok = (what: string, yes: boolean, more: unknown = '') => (console.log(yes ? 'PASS' : 'FAIL', what, yes ? '' : more), yes || bad++);
const man = (n: string) => collectionPool.find((p) => p.playerName === n)!;
const line = (x: Partial<BoxLineStats>): BoxLineStats => ({ pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, tov: 0, pf: 0, min: 36, ...x });

ok('the menu knows how many cards there are', collectionPool.length === COLLECTION_SIZE, collectionPool.length);
const pages = pagesBy((p) => teamsForSpan(p)[0]?.code ?? ''), there = [...pages.values()].flat();
ok('everybody is on one page', there.length === collectionPool.length && new Set(there).size === there.length, there.length);
ok('the crest editor knows every top twelve', JSON.stringify(twelve) === JSON.stringify(Object.fromEntries([...pages].map(([c, l]) => [c, l.slice(0, TOP).map((p) => p.playerName)]))), 'run scripts/buildCollectionData.ts');
const kits = PAGES.map((t) => TEAM_KITS[t.code]);
ok('every team has colours you can read and a pattern of its own', kits.every((k) => k && contrastRatio(k.field, k.accent) > 2.2 && sanitizeCrest({ shape: 'shield', symbol: 'star', ...k })) && new Set(kits.map((k) => k.pattern)).size === Object.keys(TEAM_PATTERNS).length && kits.length === 30);
const names = new Set(collectionPool.map((p) => p.playerName));
ok('famous nights belong to men of the game', momentList.every((m) => names.has(m.who)), momentList.filter((m) => !names.has(m.who)).map((m) => m.who));
ok('no night twice', new Set(momentList.map((m) => m.id)).size === momentList.length);
ok('every night says what happened', momentList.every((m) => m.about.length > 20 && !/undefined|NaN/.test(m.about + m.big)));
const all = collectionPool.map((p) => ({ p, l: cardsOf(p) }));
ok('cards can be read', all.every(({ l }) => l.every((c) => c.big && c.sub && c.how && !/undefined|NaN/.test(`${c.big}${c.sub}${c.about}${c.how}${c.prime}`))), all.find(({ l }) => l.some((c) => !c.big || !c.sub))?.p.playerName);
ok('special cards beat his own, the young one does not', all.every(({ p, l }) => l.every((c) => c.kind === 'rookie' || c.kind === 'night' || c.kind === 'regular' || c.prime > primeOf(p))));
ok('ratings stay in reach', all.every(({ l }) => l.every((c) => c.prime <= 130)));

const five = ['Kobe Bryant', "Shaquille O'Neal", 'Ray Allen', 'Robert Horry', 'Derek Fisher'].map(man), kobe = five[0];
collect('a', five);
collect('a', five);
ok('a draft counts once', ownedCount() === 5 && ownedBy('Kobe Bryant')!.n === 1 && newsOf('a')!.fresh.length === 5);
collect('a', five, { won: true }, [{ lines: { [kobe.id]: line({ pts: 52, fgm: 20, fga: 35, reb: 7, ast: 5 }) }, by: 1 }]);
collect('a', five, { won: true }, [{ lines: { [kobe.id]: line({ pts: 52, fgm: 20, fga: 35, reb: 7, ast: 5 }) }, by: 1 }]);
const k = ownedBy('Kobe Bryant')!;
ok('so does its win', k.w === 1 && k.n === 1);
ok('a great night is kept and earns its cards once', k.b![0] === 52 && !!k.x?.night && Object.keys(k.x!).some((x) => x.startsWith('m:')) && newsOf('a')!.cards!.length === new Set(newsOf('a')!.cards!.map(String)).size, JSON.stringify(k));
collect('b', five, { title: true });
ok('a title gives the champion card', !!ownedBy('Ray Allen')!.x?.champion && ownedBy('Ray Allen')!.t === 1 && newsOf('b')!.fresh.length === 0);
collect('b', five, {}, [], { 'Kobe Bryant': ['mvp'] }, true);
ok('an MVP season gives the award', !!ownedBy('Kobe Bryant')!.x?.award);
for (let i = 0; i < ROOKIE_AFTER; i++) collect(`r${i}`, [kobe]);
ok('ten drafts give the young one', !!ownedBy('Kobe Bryant')!.x?.rookie);
collectSigned('run', five);
collectSigned('run', five);
ok('a run counts a man once', ownedBy('Derek Fisher')!.n === 3, ownedBy('Derek Fisher')!.n);
// the hunt: up to three cards, marked and counted until they are his
const of = (who: string, big: string) => cardsOf(man(who)).find((c) => c.big === big)!.key, k81 = of('Ray Allen', 'The corner three'), klay = man('Klay Thompson'), k37 = cardsOf(klay).filter((c) => c.kind === 'moment' && /scores/.test(c.how) && !/playoff/.test(c.how)).at(-1)!;
hunt('Ray Allen', k81, true);
hunt('Klay Thompson', k37.key, true);
hunt('Mark Madsen', 'regular', true);
hunt('Derek Fisher', 'rookie', true);
ok('three at a time', hunts().length === 3 && !hunting('Derek Fisher', 'rookie') && sought('Klay Thompson') === 'HUNT');
collect('h', [klay, man('Mark Madsen')], {}, [{ lines: { [klay.id]: line({ pts: 21 }) }, by: 4 }, { lines: { [klay.id]: line({ pts: 33 }) }, by: 4 }, { lines: { [klay.id]: line({ pts: 9 }) }, by: 4 }]);
ok('the closest is kept and said', newsOf('h')!.near?.[0][2] === 33 && hunts().find((h) => h.who === 'Klay Thompson')!.best === 33 && /got to 33 points\. The card takes \d+\.$/.test(nearWords('Klay Thompson', k37.key, 33)), newsOf('h'));
ok('a man you wanted is off the list once he is yours', !hunting('Mark Madsen', 'regular') && newsOf('h')!.caught?.[0][0] === 'Mark Madsen');
collect('h2', [klay], {}, [{ lines: { [klay.id]: line({ pts: 66 }) }, by: 4 }]);
ok('so is a card', !hunting('Klay Thompson', k37.key) && newsOf('h2')!.caught?.some(([, x]) => x === k37.key) && !newsOf('h2')!.near?.length);
hunt('Ray Allen', k81, false);
ok('and one you let go', hunts().length === 0);
// two devices of one player
const a = ownedBy('Kobe Bryant')!, b2 = { ...a, d: '2026-01-01', n: 1, b: [70, 1, 1, 1, 1, 60, '2026-01-01'] as typeof a.b, x: { night: '2026-01-01', 'm:x': '2026-01-01' } }, both = joined(a, b2);
ok('two copies keep the best of both', both.d === '2026-01-01' && both.n === a.n && both.b![0] === 70 && Object.keys(both.x!).length === new Set([...Object.keys(a.x!), 'night', 'm:x']).size && JSON.stringify(joined(both, a)) === JSON.stringify(both));
// the anniversary: every famous night, on its own day, takes less
ok('the menu knows the same days', JSON.stringify(days) === JSON.stringify(momentDays(momentList, dayFace)));
const easier = momentList.filter((m) => {
  on(`2027-${m.date.slice(5)}`);
  return momentsToday().some((x) => x.id === m.id);
});
on('2027-01-22');
todays.set('Kobe Bryant', ['m:200601220lalant']);
const today81 = cardsOf(man('Kobe Bryant')).find((c) => c.big === '81 points')!;
ok('a fifth less on its day', /scores 40 for you in a game/.test(today81.how) && /scores 50 for you/.test(today81.usual ?? ''), today81);
ok('and every night has one', easier.length === momentList.length - momentList.filter((m) => m.date.endsWith('02-29')).length, easier.length);
console.log(bad ? `${bad} FAILED` : 'all good');
if (bad) process.exit(1);
