/** The Collection: everybody has a page, every special card can be read and earned, and nothing counts twice. `npx tsx scripts/testCollection.ts` */
const store = new Map<string, string>();
(globalThis as Record<string, unknown>).window = Object.assign(new EventTarget(), { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } });
import { teamsForSpan } from '../src/engine/spanTeams';
import { primeOf } from '../src/engine/prime';
import type { BoxLineStats } from '../src/engine/liveGame';
import { COLLECTION_SIZE, newsOf, ownedBy, ownedCount } from '../src/components/collection';
import { cardsOf, collect, collectionPool, collectSigned, momentList, pagesBy, ROOKIE_AFTER } from '../src/components/collectionCards';

let bad = 0;
const ok = (what: string, yes: boolean, more: unknown = '') => (console.log(yes ? 'PASS' : 'FAIL', what, yes ? '' : more), yes || bad++);
const man = (n: string) => collectionPool.find((p) => p.playerName === n)!;
const line = (x: Partial<BoxLineStats>): BoxLineStats => ({ pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, tov: 0, pf: 0, min: 36, ...x });

ok('the menu knows how many cards there are', collectionPool.length === COLLECTION_SIZE, collectionPool.length);
const pages = pagesBy((p) => teamsForSpan(p)[0]?.code ?? ''), on = [...pages.values()].flat();
ok('everybody is on one page', on.length === collectionPool.length && new Set(on).size === on.length, on.length);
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
console.log(bad ? `${bad} FAILED` : 'all good');
if (bad) process.exit(1);
