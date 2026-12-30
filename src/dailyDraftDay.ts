/**
 * 2026-10-16, daily challenges for the drafts (TODO.md 3.4, mockups `docs/mockups/daily-drafts.html`).
 * One day = one draft for everyone: the same seed (draft slot, rivals, AI), a cap for every team
 * and one rule for the player only. Read off the date alone — no engine — so the menu can show the
 * rules on the mode card without loading the game.
 *
 * The user's decisions (2026-10-15/16): the cap is the same for every team, the CPU's too; bans and
 * other rules are the player's only; rules show on the card; the same draft for everyone, one try.
 * Mini caps 65–80 (below 65 the CPU starts leaving positions empty — the daily AI tests in TODO).
 */
/** 'bomb': the All-Time Draft's second daily (2026-10-16, the user: "osobne daily") — the day's
 * cap and the Bomb, a hidden player who joins you in a known round, no other rule. */
export type DailyDraftMode = 'mini' | 'alltime' | 'bomb';

/** The Bomb's round (1-based) and whether today he is a gem rather than a role player. The player
 * himself is drawn by the engine (`engine/dailyBomb.ts`) from the day's seed. */
export interface DailyBomb {
  round: number;
  gem: boolean;
}

export type DailyRule =
  | { kind: 'open' }
  /** No one who ever played for this franchise. */
  | { kind: 'team'; code: string; name: string; full?: boolean }
  /** No one whose window touches this decade (seasons ending in it). */
  | { kind: 'era'; decade: number }
  /** At most this many MVP-tier players (MVP, Legend, GOAT); from `PRIME_FROM` (`prime`) the stars are PRIME 90+. */
  | { kind: 'stars'; max: number; prime?: boolean }
  /** 2026-12-02: only the players a theme lets in (`dailyThemeList.ts`). */
  | { kind: 'theme'; theme: DailyTheme }
  /** 2026-12-02: only players who shared a club and a season with this one ("Teammates of Chris Paul"). */
  | { kind: 'mates'; hub: string };

export interface DailyDraftDay {
  mode: DailyDraftMode;
  /** Local date, YYYY-MM-DD. */
  day: string;
  /** The draft's seed — the same for everyone today. */
  seed: number;
  cap: number;
  rule: DailyRule;
  /** "No Lakers today". */
  title: string;
  /** "No one who ever played for the Lakers". */
  ruleLine: string;
  /** "Lakers · not today" — on a player you can't take. */
  ruleTag: string;
  /** The Bomb daily only. */
  bomb?: DailyBomb;
  /** Another day's draft rerolled from the menu while testing (`DAILY_REPLAY_FOR_TESTING`): played
   * like the real one, but its result, streak and save are never kept. */
  testing?: boolean;
}

import { DAILY_HUBS, DAILY_THEMES, THEME_WORDS, type DailyTheme } from './dailyThemeList';

/** The franchises with the most top players in the pool (TAL 75+, 12–24 each) — a block that bites. */
const BLOCK_TEAMS: { code: string; name: string }[] = [
  { code: 'LAL', name: 'Lakers' },
  { code: 'NYK', name: 'Knicks' },
  { code: 'BOS', name: 'Celtics' },
  { code: 'HOU', name: 'Rockets' },
  { code: 'MIA', name: 'Heat' },
  { code: 'GSW', name: 'Warriors' },
  { code: 'PHI', name: '76ers' },
  { code: 'PHX', name: 'Suns' },
  { code: 'DAL', name: 'Mavericks' },
  { code: 'MIL', name: 'Bucks' },
  { code: 'DEN', name: 'Nuggets' },
  { code: 'DET', name: 'Pistons' },
  { code: 'POR', name: 'Trail Blazers' },
  { code: 'CHI', name: 'Bulls' },
  { code: 'SAS', name: 'Spurs' },
];
const BLOCK_DECADES = [1980, 1990, 2000, 2010, 2020];
/** The first day drawn with the themes (2026-12-02: from tomorrow, so today's draft keeps its rule). */
const THEMES_FROM = '2026-12-03';
/** 2026-12-23 (PRIME replaces the tiers): from this day the 'stars' rule counts PRIME 90+, the number the player sees. */
const PRIME_FROM = '2026-12-24';
/** 2026-12-30: from this day the All-Time daily takes two players at a position, like the regular draft (a day under way keeps its rules). */
export const PAIRS_FROM = '2026-12-31';
/** 2026-12-30: the same for the Mini daily, one player at a position. */
export const MINI_ONE_FROM = '2026-12-31';
const CAPS: Record<DailyDraftMode, number[]> = { mini: [65, 70, 75, 80], alltime: [105, 110, 115.9, 120, 125], bomb: [105, 110, 115.9, 120, 125] }; // 2026-12-04: +15 with the ten-man roster (main cap 120 -> 135)
/** Never in rounds 1-4 (TODO 3.4): rounds 5-8 of nine. */
const BOMB_ROUNDS = [5, 6, 7, 8];
/** A gem about once in five days. */
const BOMB_GEM_CHANCE = 0.18;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rngFor(text: string): () => number {
  let a = hash(text) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weekday(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

const decadeLabel = (decade: number) => (decade < 2000 ? `${String(decade).slice(2)}s` : `${decade}s`);

export function dailyDraftDay(mode: DailyDraftMode, day: string): DailyDraftDay {
  const rng = rngFor(`daily-draft:${mode}:${day}`);
  const seed = hash(`daily-draft-seed:${mode}:${day}`);
  const caps = CAPS[mode];
  const cap = caps[Math.floor(rng() * caps.length)];
  if (mode === 'bomb') {
    const bomb = { round: BOMB_ROUNDS[Math.floor(rng() * BOMB_ROUNDS.length)], gem: rng() < BOMB_GEM_CHANCE };
    return {
      mode,
      day,
      seed,
      cap,
      rule: { kind: 'open' },
      bomb,
      title: 'The Bomb',
      ruleLine: `A hidden player joins you in round ${bomb.round}`,
      ruleTag: '',
    };
  }
  const roll = rng();
  let rule: DailyRule;
  // Sunday is an open day: just the draft and the day's cap.
  if (weekday(day) === 0) rule = { kind: 'open' };
  // Days before the themes keep the rule they were played with (results and the leaderboard check
  // re-read it from the date).
  else if (day < THEMES_FROM) {
    if (roll < 0.5) rule = { kind: 'team', ...BLOCK_TEAMS[Math.floor(rng() * BLOCK_TEAMS.length)] };
    else if (roll < 0.75) rule = { kind: 'era', decade: BLOCK_DECADES[Math.floor(rng() * BLOCK_DECADES.length)] };
    else rule = { kind: 'stars', max: 1 };
  }
  // 2026-12-02: the themes and "teammates of" days join the mix (the user's list, TODO).
  else if (roll < 0.25) rule = { kind: 'team', ...BLOCK_TEAMS[Math.floor(rng() * BLOCK_TEAMS.length)], ...(day >= PRIME_FROM ? { full: true } : {}) };
  else if (roll < 0.38) rule = { kind: 'era', decade: BLOCK_DECADES[Math.floor(rng() * BLOCK_DECADES.length)] };
  else if (roll < 0.48) rule = { kind: 'stars', max: 1, ...(day >= PRIME_FROM ? { prime: true } : {}) };
  else if (roll < 0.62) rule = { kind: 'mates', hub: DAILY_HUBS[Math.floor(rng() * DAILY_HUBS.length)] };
  else rule = { kind: 'theme', theme: DAILY_THEMES[Math.floor(rng() * DAILY_THEMES.length)] };
  return { mode, day, seed, cap, rule, ...dailyRuleWords(rule) };
}

/** The season ending in `end`: 2000 -> "1999-00". A decade is the seasons ending in it, as titles
 * count (2026-11-12, the user on Curry's 2009-10 on a no-2000s day: it is his first 2010s season). */
const seasonLabel = (end: number) => `${end - 1}-${String(end).slice(2)}`;

export function dailyRuleWords(rule: DailyRule): Pick<DailyDraftDay, 'title' | 'ruleLine' | 'ruleTag'> {
  switch (rule.kind) {
    case 'team':
      return { title: `No ${rule.name} today`, ruleLine: `No one who ever played for the ${rule.name}`, ruleTag: `${rule.name}, not today` };
    case 'era':
      return { title: `No ${decadeLabel(rule.decade)} today`, ruleLine: `No one who played in the ${rule.decade}s (seasons ${seasonLabel(rule.decade)} ${rule.decade + 9 > new Date().getFullYear() ? 'on' : `to ${seasonLabel(rule.decade + 9)}`})`, ruleTag: `${decadeLabel(rule.decade)}, not today` };
    case 'stars':
      return rule.prime
        ? { title: 'One superstar, tops', ruleLine: 'At most one player with PRIME 90 or more', ruleTag: 'One PRIME 90+ already' }
        : { title: 'One superstar, tops', ruleLine: 'At most one MVP-tier player', ruleTag: 'One MVP-tier already' };
    case 'theme':
      return THEME_WORDS[rule.theme];
    case 'mates':
      return { title: `Teammates of ${rule.hub}`, ruleLine: `Only players who shared a club and a season with ${rule.hub}`, ruleTag: `Never with ${rule.hub.split(' ').slice(-1)[0]}` };
    default:
      return { title: 'Open day', ruleLine: 'No extra rule today', ruleTag: '' };
  }
}

/** A day's rule as another day calls it: "No Lakers today" is tomorrow's "No Lakers". */
export const dayTitle = (mode: DailyDraftMode, day: string): string => dailyDraftDay(mode, day).title.replace(/ today$/, '');

/** "Thursday · Oct 16". */
export function dailyDayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${date.toLocaleDateString('en-US', { weekday: 'long' })}, ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}
