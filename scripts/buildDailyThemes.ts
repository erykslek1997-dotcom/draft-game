/**
 * 2026-12-02: the data behind the daily-draft themes (TODO "Motywy codziennych draftów"), written to
 * `src/data/dailyThemes.json` so the game never loads the raw season tables.
 *
 *   players[name] = [heightInches, bornOutsideUsa 0/1/-1 (unknown), clubs, playedForNorthwestClub 0/1]
 *   spans[id]     = [FTA per game ×10, fouls per game ×10, team's top scorer in a window season 0/1]
 *   hubs[hub][name] = seasons (by the year they end) the player shared a club with the hub
 *
 * Names are `normalizePlayerName` keys. Run: npx tsx scripts/buildDailyThemes.ts
 */
import fs from 'node:fs';
import pool from '../src/data/draftPool.json';
import heightJson from '../src/data/awards/height.json';
import { normalizePlayerName as norm } from '../src/data/schema';
import { DAILY_HUBS } from '../src/dailyThemeList';

type Row = Record<string, string>;
const csv = (path: string): Row[] => {
  const [head, ...lines] = fs.readFileSync(path, 'utf8').trim().split('\n');
  const keys = head.split(',');
  return lines.map((l) => {
    const v = l.split(',');
    return Object.fromEntries(keys.map((k, i) => [k, v[i]]));
  });
};
const stats = csv('src/data/raw/playerSeasonStats.csv');
const teams = csv('src/data/raw/playerSeasonTeams.csv');
const bio = csv('src/data/raw/players_bio.csv');

const NORTHWEST = new Set(['Denver Nuggets', 'Minnesota Timberwolves', 'Oklahoma City Thunder', 'Seattle SuperSonics', 'Portland Trail Blazers', 'Utah Jazz', 'New Orleans Jazz']);

// Each player-season's main club (most minutes), each club-season's roster, each player's clubs.
const minutes = new Map<string, number>();
const mainClub = new Map<string, string>();
const roster = new Map<string, Set<string>>();
const clubs = new Map<string, Set<string>>();
for (const r of teams) {
  const n = norm(r.name);
  const key = `${n}|${r.seasonEnd}`;
  const m = Number(r.minutes) || 0;
  if (m >= (minutes.get(key) ?? -1)) {
    minutes.set(key, m);
    mainClub.set(key, r.team);
  }
  const rk = `${r.team}|${r.seasonEnd}`;
  (roster.get(rk) ?? roster.set(rk, new Set()).get(rk)!).add(n);
  (clubs.get(n) ?? clubs.set(n, new Set()).get(n)!).add(r.team);
}

// Season lines and each club-season's top scorer (20+ games, by his main club).
const line = new Map<string, Row>();
const topScorer = new Map<string, { n: string; ppg: number }>();
for (const r of stats) {
  const n = norm(r.name);
  line.set(`${n}|${r.seasonEnd}`, r);
  const g = Number(r.games);
  if (g < 20) continue;
  const club = mainClub.get(`${n}|${r.seasonEnd}`);
  if (!club) continue;
  const ppg = Number(r.points) / g;
  const tk = `${club}|${r.seasonEnd}`;
  const best = topScorer.get(tk);
  if (!best || ppg > best.ppg) topScorer.set(tk, { n, ppg });
}

const country = new Map<string, string>();
for (const b of bio) if (b.country) country.set(norm(`${b.firstName} ${b.lastName}`), b.country);
const height = new Map<string, number>(Object.entries(heightJson as Record<string, number>).map(([k, v]) => [norm(k), v]));

const windowYears = (label: string): number[] => {
  const [a, b] = label.split('-');
  const first = Number(a);
  let last = Number(a.slice(0, 2) + b);
  if (last < first) last += 100;
  const out: number[] = [];
  for (let y = first; y <= last; y++) out.push(y);
  return out;
};

const players: Record<string, [number, number, number, number]> = {};
const spans: Record<string, [number, number, number]> = {};
for (const s of pool as { id: string; playerName: string; spanLabel: string }[]) {
  const n = norm(s.playerName);
  if (!players[n]) {
    const c = country.get(n);
    const cl = clubs.get(n) ?? new Set<string>();
    players[n] = [height.get(n) ?? 0, c ? (c === 'USA' ? 0 : 1) : -1, cl.size, [...cl].some((t) => NORTHWEST.has(t)) ? 1 : 0];
  }
  let g = 0, fta = 0, pf = 0, leader = 0;
  for (const y of windowYears(s.spanLabel)) {
    const r = line.get(`${n}|${y}`);
    if (r) {
      g += Number(r.games);
      fta += Number(r.freeThrowsAttempted);
      pf += Number(r.foulsPersonal);
    }
    const club = mainClub.get(`${n}|${y}`);
    if (club && topScorer.get(`${club}|${y}`)?.n === n) leader = 1;
  }
  spans[s.id] = g ? [Math.round((fta / g) * 10), Math.round((pf / g) * 10), leader] : [-1, -1, leader];
}

const hubs: Record<string, Record<string, number[]>> = {};
for (const hub of DAILY_HUBS) {
  const h = norm(hub);
  const mates: Record<string, number[]> = {};
  for (const [rk, set] of roster) {
    if (!set.has(h)) continue;
    const y = Number(rk.split('|')[1]);
    for (const n of set) if (n !== h && players[n]) (mates[n] ??= []).push(y);
  }
  for (const k of Object.keys(mates)) mates[k] = [...new Set(mates[k])].sort((a, b) => a - b);
  hubs[h] = mates;
}

fs.writeFileSync('src/data/dailyThemes.json', JSON.stringify({ players, spans, hubs }));
console.log(`players ${Object.keys(players).length}, spans ${Object.keys(spans).length}, hubs ${Object.keys(hubs).map((h) => `${h} ${Object.keys(hubs[h]).length}`).join(', ')}`);
