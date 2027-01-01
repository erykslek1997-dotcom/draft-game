import { dailiesOf, fivePoints, placeOf, standing, tableOf, todayOf, type Crew, type CrewMan } from '../src/components/crewTable';

/** 2027-01-01, a league with friends: the points of Draw Five's daily, the table and the line on the menu. The server's half is in scripts/testDatabase.sql. */
const ok = (good: boolean, what: string) => {
  if (!good) throw new Error(`FAIL: ${what}`);
  console.log(`PASS: ${what}`);
};
const man = (id: number, name: string, week: number, x: Partial<CrewMan> = {}): CrewMan => ({ id, name, me: name === 'Me', day: {}, week, crown: false, titles: 0, ...x });
const crew = (...men: CrewMan[]): Crew => ({ code: 'AAAAAA', name: 'Hoops', host: true, last: null, men });

ok(fivePoints({ grade: 'eagle', composite: 95, best: 95, game: { you: 120, them: 90 } }).draft === 50, 'the best five the cards had is 50 points');
ok(fivePoints({ grade: 'par', composite: 88, best: 95 }).draft === 29 && fivePoints({ grade: 'par', composite: 20, best: 95 }).draft === 10, 'three points off for each point under it, never below ten');
ok(fivePoints({ grade: 'eagle', composite: 97, best: 95 }).draft === 50, 'never more than 50');
ok(fivePoints({ grade: 'par', composite: 80 }).draft === 36, 'a day kept before the best five was: by its grade');
const game = (you: number, them: number) => fivePoints({ grade: 'par', composite: 80, best: 90, game: { you, them } }).later;
ok(game(100, 99) === 31 && game(130, 90) === 50 && game(99, 100) === 19 && game(80, 120) === 0, 'a win is 30 and its margin, a close loss under 20, a rout nothing');
ok(game(100, 99) > game(99, 100), 'a win is always worth more than a loss');

const five = crew(man(1, 'Me', 120), man(2, 'Kuba', 128), man(3, 'Ola', 90), man(4, 'Maks', 128.4), man(5, 'Zuza', 0));
ok(tableOf(five, 'week').map((m) => m.name).join() === 'Kuba,Maks,Me,Ola,Zuza', 'most points first, level points by who is here longer');
ok(placeOf(tableOf(five, 'week'), five.men[3], 'week') === 1 && placeOf(tableOf(five, 'week'), five.men[0], 'week') === 3, 'level points share a place, as they read');
ok(standing(five) === '3rd of 5, 8 points behind Maks', `the one to catch: ${standing(five)}`);
ok(standing(crew(man(1, 'Me', 91), man(2, 'Kuba', 90))) === '1st of 2, 1 point ahead of Kuba', 'the one behind you');
ok(standing(crew(man(1, 'Me', 90), man(2, 'Kuba', 90), man(3, 'Ola', 10))) === 'Level with Kuba at the top', 'level at the top');
ok(standing(crew(man(1, 'Me', 0))) === 'Only you so far', 'a league of one');
ok(standing(crew(man(1, 'Me', 0), man(2, 'Kuba', 0))) === 'New week, nobody has played', 'Monday morning');
ok(standing(crew(man(1, 'Me', 0, { crown: true }), man(2, 'Kuba', 0))) === 'You won last week', 'Monday morning, with the crown');
ok(todayOf(man(1, 'Me', 0, { day: { five: 81, mini: 28 } })) === 109, 'today is the sum of its dailies');

const store = new Map<string, string>();
Object.assign(globalThis, { window: { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } } });
store.set('draftverse.dailyDraft.v1', JSON.stringify({ mini: { days: { '2027-01-01': { place: 2, field: 16, overall: 80, median: 75 } }, streak: { current: 9, best: 9, lastDay: '2027-01-01' } }, alltime: { days: { '2026-12-31': { place: 1, field: 16, overall: 90, season: { wins: 82, losses: 0, place: 1, playoffs: 'Champions' } } }, streak: { current: 1, best: 1, lastDay: '2026-12-31' } } }));
const rows = dailiesOf(['2026-12-31', '2027-01-01'], (day) => (day === '2027-01-01' ? { grade: 'par', composite: 90, best: 95, game: { you: 101, them: 95 } } : null));
ok(JSON.stringify(rows) === JSON.stringify([
  { day: '2026-12-31', mode: 'alltime', place: 1, field: 16, draft: 40, later: 60 },
  { day: '2027-01-01', mode: 'five', draft: 35, later: 36 },
  { day: '2027-01-01', mode: 'mini', place: 2, field: 16, draft: 78, later: 0 },
]), 'what goes up: the dailies played here, without the streak');
ok(rows.every((r) => r.draft + r.later <= 100), 'a daily is at most 100');
console.log('PASS: a league with friends');
