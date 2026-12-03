import type { PlayerSpan } from '../data/schema';
import { normalizePlayerName } from '../data/schema';
import data from '../data/dailyThemes.json';
import type { DailyTheme } from '../dailyThemeList';

/**
 * 2026-12-02: whether a window fits today's theme (`dailyThemeList.ts`). The data comes from
 * `scripts/buildDailyThemes.ts`; a player or window it doesn't know never fits a theme that needs it
 * (the rule says "only", so an unknown height or line is a no).
 */
const themeData = data as unknown as {
  players: Record<string, [number, number, number, number]>;
  spans: Record<string, [number, number, number]>;
  hubs: Record<string, Record<string, number[]>>;
};

function windowYears(label: string): [number, number] {
  const [a, b] = label.split('-');
  const first = Number(a);
  let last = Number(a.slice(0, 2) + b);
  if (last < first) last += 100;
  return [first, last];
}

/** "20.4" → true, "8.9" → false: every digit of his shots a game (one decimal) is even. */
export function evenDigits(value: number): boolean {
  return value
    .toFixed(1)
    .replace('.', '')
    .split('')
    .every((d) => Number(d) % 2 === 0);
}

export function fitsTheme(theme: DailyTheme, span: PlayerSpan): boolean {
  const player = themeData.players[normalizePlayerName(span.playerName)];
  const line = themeData.spans[span.id];
  const [, last] = windowYears(span.spanLabel);
  switch (theme) {
    case 'fg50':
      return span.box.fgPct > 0.5;
    case 'short':
      // under 200 cm: 6-6 (78 inches, 198 cm) and shorter
      return !!player && player[0] > 0 && player[0] <= 78;
    case 'clubs4':
      return !!player && player[2] >= 4;
    case 'threes': {
      const made = span.box.threePA * span.box.threePct;
      return made < 0.25 || made > (last >= 2018 ? 2.25 : 1.75);
    }
    case 'fta5':
      return !!line && line[0] >= 0 && line[0] <= 50;
    case 'second':
      return !!line && line[2] === 0;
    case 'evenFga':
      return evenDigits(span.fga);
    case 'northwest':
      return !!player && player[3] === 1;
    case 'aughts':
      return last >= 2001 && last <= 2010;
    case 'villain':
      return !!line && line[1] >= 35;
    case 'world':
      return !!player && player[1] === 1;
    default:
      return true;
  }
}

/** A "teammates of" day: the window shares a season and a club with the day's player. */
export function isTeammateOf(hub: string, span: PlayerSpan): boolean {
  const seasons = themeData.hubs[normalizePlayerName(hub)]?.[normalizePlayerName(span.playerName)];
  if (!seasons) return false;
  const [first, last] = windowYears(span.spanLabel);
  return seasons.some((y) => y >= first && y <= last);
}
