// 2026-12-30: two players switch spots in the rotation, across positions too ("dajcie mi grać Luką i Shaiem").
import { players } from '../src/data/players';
import type { PlayerSpan, Position } from '../src/data/schema';
import { canSwitch, defaultPairs, pairRotation, pairsFromNames, rotationOf, switchSpots, type Pairs } from '../src/engine/rotation';
import { STARTER_SLOTS } from '../src/engine/positions';

let bad = 0;
const ok = (c: boolean, what: string) => { if (!c) { bad++; console.log('FAIL', what); } else console.log('ok  ', what); };
const get = (n: string, y: string) => players.find((x) => x.playerName.startsWith(n) && x.spanLabel.startsWith(y))!;
const roster = [['Luka Don', '2022-24'], ['Shai Gil', '2024-26'], ['Tomáš Satoransk', '2016-18'], ['Danny Green', '2013-15'], ['Isaac Bonga', '2019-21'], ['Luc Mbah a Moute', '2015-17'], ['OG Anunoby', '2024-26'], ['Pascal Siakam', '2018-20'], ['Rudy Gobert', '2016-18'], ['Marc Gasol', '2011-13']].map(([n, y]) => get(n, y));
ok(roster.every(Boolean), 'the ten exist');
const [luka, shai, sato, green, , , , , gobert, gasol] = roster;
const base = defaultPairs(roster)!;
const spot = (p: Pairs, x: PlayerSpan) => STARTER_SLOTS.find((s) => p[s].includes(x))!;
const minutes = (p: Pairs, x: PlayerSpan) => rotationOf(p).slots[spot(p, x)].find((e) => e.playerId === x.id)!.minutes;
const sane = (p: Pairs) => STARTER_SLOTS.every((s) => p[s].length === 2 && rotationOf(p).slots[s].reduce((a, e) => a + e.minutes, 0) === 48) && new Set(STARTER_SLOTS.flatMap((s) => p[s].map((x) => x.id))).size === 10;

ok(JSON.stringify(rotationOf(base)) === JSON.stringify(pairRotation(roster)), 'untouched, the rotation is the game’s own');
ok(spot(base, luka) === 'PG' && spot(base, shai) === 'PG', 'both point guards share one position at first');
ok(canSwitch(base, luka, sato), 'Doncic can switch with Satoranský (PG and SG both ways)');
ok(!canSwitch(base, luka, gobert) && !canSwitch(base, sato, gobert), 'nobody switches with Gobert from the backcourt');
ok(!canSwitch(base, luka, green), 'not with a guard who doesn’t play the point');
ok(switchSpots(base, luka, gobert) === base, 'a switch that isn’t allowed changes nothing');
const both = switchSpots(base, luka, sato);
ok(sane(both) && spot(both, luka) === 'SG' && spot(both, sato) === 'PG', 'they trade places, ten players, 48 minutes a position');
ok(both.SG[0] === luka && both.PG[0] === shai, 'the better one of each new pair starts');
ok(minutes(base, luka) < 24 && minutes(both, luka) > 28 && minutes(both, shai) > 28, `both stars play starters’ minutes (${minutes(both, shai)} and ${minutes(both, luka)}, was ${minutes(base, shai)} and ${minutes(base, luka)})`);
const bench = switchSpots(base, gobert, gasol);
ok(bench.C[0] === gasol && minutes(bench, gasol) === 24, 'in one pair the starter goes to the bench, and they split it evenly');
const names = Object.fromEntries(STARTER_SLOTS.map((s) => [s, both[s].map((p) => p.playerName)])) as Record<Position, string[]>;
ok(JSON.stringify(pairsFromNames(roster, names)) === JSON.stringify(both), 'saved by name and read back the same');
ok(pairsFromNames(roster, { ...names, PG: [names.C[0], names.PG[1]], C: [names.PG[0], names.C[1]] }) === null, 'a saved order with a centre at the point is dropped');
ok(pairsFromNames(roster, { ...names, PG: [names.PG[0], names.PG[0]] }) === null, 'a saved order with someone twice is dropped');
if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log('All good.');
