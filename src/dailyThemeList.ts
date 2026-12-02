/**
 * 2026-12-02, the daily-draft themes (TODO "Motywy codziennych draftów", the user's list): each one
 * is an "only these players" rule for the player — the CPU drafts from the whole pool, as with the
 * other daily rules. Engine-free so the menu and the build script can read it; the checks against
 * the data live in `engine/dailyThemes.ts`.
 */
export type DailyTheme =
  | 'fg50'
  | 'short'
  | 'clubs4'
  | 'threes'
  | 'fta5'
  | 'second'
  | 'evenFga'
  | 'northwest'
  | 'aughts'
  | 'villain'
  | 'world';

/** The players a "teammates of" day can be built around: careers with 100+ teammates in the pool
 * (pool sizes in TODO), Jeff Green first — the most teammates in league history in our data. */
export const DAILY_HUBS = [
  'Jeff Green',
  'Chris Paul',
  'Vince Carter',
  'Chauncey Billups',
  'Dwight Howard',
  'James Harden',
  'Pau Gasol',
  'Carmelo Anthony',
  'Derrick Rose',
  'Kevin Durant',
  'Al Horford',
  'Kyle Lowry',
  'Shawn Marion',
  "Shaquille O'Neal",
] as const;

export const DAILY_THEMES: DailyTheme[] = ['fg50', 'short', 'clubs4', 'threes', 'fta5', 'second', 'evenFga', 'northwest', 'aughts', 'villain', 'world'];

/** The card's words: title on the menu, the full rule, and the tag on a player you can't take. */
export const THEME_WORDS: Record<DailyTheme, { title: string; ruleLine: string; ruleTag: string }> = {
  fg50: { title: 'Fifty-percent club', ruleLine: 'Only windows shooting over 50% from the field', ruleTag: 'Under 50% FG' },
  short: { title: 'Small ball', ruleLine: 'Only players under 200 cm (6-6 and shorter)', ruleTag: '200 cm or taller' },
  clubs4: { title: 'Journeymen', ruleLine: 'Only players who played for four or more NBA clubs', ruleTag: 'Fewer than four clubs' },
  threes: { title: 'All or nothing from three', ruleLine: 'Only windows with 1.75+ made threes a game (2.25+ from 2016-18 on) or under 0.25', ruleTag: 'In-between from three' },
  fta5: { title: 'No trips to the line', ruleLine: 'Only windows with 5 or fewer free throws a game', ruleTag: 'Over 5 free throws a game' },
  second: { title: 'Second options', ruleLine: "Only windows in which he never led his team in scoring", ruleTag: 'Led his team in scoring' },
  evenFga: { title: 'Even shots only', ruleLine: 'Only windows whose shots a game are all even digits (8.6, 20.4, 6.0…)', ruleTag: 'Odd digit in his shots' },
  northwest: { title: 'Northwest only', ruleLine: 'Only players who played for a Northwest club (Nuggets, Wolves, Thunder/Sonics, Blazers, Jazz)', ruleTag: 'Never in the Northwest' },
  aughts: { title: 'The 2000s', ruleLine: 'Only windows from 1999-01 to 2008-10', ruleTag: 'Outside the 2000s' },
  villain: { title: 'Villains', ruleLine: 'Only windows with 3.5+ fouls a game', ruleTag: 'Not enough fouls' },
  world: { title: 'Team World', ruleLine: 'Only players born outside the USA', ruleTag: 'Born in the USA' },
};
