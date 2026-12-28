import type { Lineup } from './bestFive';
import { focusFits, type AttackFocus, type DefenseFocus, type Focus, type Tempo } from './liveGame';
import type { Way } from './liveSeason';
import { attacksFor } from './planCoach';
import { menOf, type Plan } from './planGame';
import { aimOf, focusOf } from './planTargets';

/**
 * How your team plays all season (2026-12-28, the user: "możemy sobie ustawić w sezonie jak gramy, z możliwością zmiany w dowolnym
 * momencie", "im lepiej dopasowany tym lepiej gramy"): one defense, one attack, one tempo, the same words as in a match with a plan. The men
 * it is about are found again against every opponent.
 */
export interface Style {
  defense: DefenseFocus;
  attack: AttackFocus;
  tempo?: Tempo;
}
/** From this night on; the nights before stay as they were played. */
export interface StyleFrom {
  from: number;
  style: Style;
}
/** Everything but the tricks for one evening. */
export const STYLE_DEFENSES = ['man', 'paint', 'threes', 'breaks', 'switch', 'drop', 'zone23', 'zone32', 'zone131', 'trap', 'scramble', 'leave'] as const satisfies readonly DefenseFocus[];
/**
 * `par`: what each of them does on the floor for a team drafted by anybody, in points a hundred trips (64 teams of four leagues, whole
 * rotations). That much is nothing: only what your men do better or worse with it counts, so for every roster another one is
 * right. `worth`: how much of the rest counts. A style that suits the roster well is worth
 * some eight or ten wins a season, a wrong one costs as many; about a fifth is lost when the benches finish decided games.
 */
export const STYLE = {
  worth: 1,
  par: {
    defense: { man: 6.2, paint: 2, threes: 2.9, breaks: 1, switch: 3, drop: 1.6, zone23: -1.8, zone32: -0.2, zone131: -1.3, trap: 3.4, scramble: 0.7, leave: 1.2 } as Partial<Record<DefenseFocus, number>>,
    attack: { hunt: 2.8, iso: 3.5, pick: 1.9, move: -1.1, inside: 0.2, threes: 0.8, glass: 2.9 } as Record<AttackFocus, number>,
    tempo: { slow: 1.6, push: -1.2 },
  },
};
export const parOf = (s: Style) => (STYLE.par.defense[s.defense] ?? 0) + STYLE.par.attack[s.attack] + (s.tempo ? STYLE.par.tempo[s.tempo] : 0);
/** The same style as a plan against these five. */
export const styleOn = (s: Style, own: Lineup, foes: Lineup): Plan => ({ ...attacksFor(own, foes).find((x) => x.attack === s.attack)!, defense: s.defense, ...aimOf(s.defense, menOf(foes)), ...(s.tempo ? { tempo: s.tempo } : {}) });
export const styleKey = (s: Style) => [s.defense, s.attack, s.tempo ?? ''].join('/');
export const styleAt = (l: StyleFrom[] | undefined, round: number): Style | null => l?.reduce<StyleFrom | null>((x, y) => (y.from <= round && (!x || y.from >= x.from) ? y : x), null)?.style ?? null;
/** For the season engine: what your team is told on that night. */
export function wayOf(l: StyleFrom[] | undefined): ((round: number) => Way | null) | undefined {
  if (!l?.length) return undefined;
  return (round) => {
    const s = styleAt(l, round);
    return s && { key: styleKey(s), focus: (own, foes): Focus => focusOf(styleOn(s, own, foes), own, foes), weigh: (raw) => (raw - parOf(s)) * STYLE.worth };
  };
}
/** The legs of these five, about -2 to 2: with good ones they run. */
export const legsOfFive = (five: Lineup) => focusFits(menOf(five)).fast;
