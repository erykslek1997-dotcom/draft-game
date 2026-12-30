import type { Lineup } from './bestFive';
import { type AttackFocus, type DefenseFocus, type Focus, type Tempo } from './liveGame';
import type { Way } from './liveSeason';
import { attacksFor } from './planCoach';
import { BEST_AI, LEAGUES } from './leagues';
import { menOf, type Plan } from './planGame';
import { aimOf, focusOf } from './planTargets';
import { hashSeed } from './rng';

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
 * right. The ones for the season (`HOME_IN` in practice.ts) get a little more here. `worth`: how much of the rest counts. A style that suits the roster well is worth
 * some eight or ten wins a season, a wrong one costs as many; about a fifth is lost when the benches finish decided games.
 */
export const STYLE = {
  worth: 1,
  par: {
    defense: { man: 6.2, paint: 2, threes: 2.9, breaks: 1, switch: 3, drop: 1.6, zone23: -1.8, zone32: -0.2, zone131: -1.3, trap: 3.4, scramble: 0.7, leave: 1.2 } as Partial<Record<DefenseFocus, number>>,
    attack: { hunt: 3.4, iso: 3.5, pick: 2.6, move: -2.6, inside: -0.2, threes: 0.2, glass: 1.9 } as Record<AttackFocus, number>,
    tempo: { slow: 1.6, push: -1.2 },
  },
};
export const parOf = (s: Style) => (STYLE.par.defense[s.defense] ?? 0) + STYLE.par.attack[s.attack] + (s.tempo ? STYLE.par.tempo[s.tempo] : 0);
/** The same style as a plan against these five. */
export const styleOn = (s: Style, own: Lineup, foes: Lineup): Plan => ({ ...attacksFor(own, foes).find((x) => x.attack === s.attack)!, defense: s.defense, ...aimOf(s.defense, menOf(foes)), ...(s.tempo ? { tempo: s.tempo } : {}) });
export const styleKey = (s: Style) => [s.defense, s.attack, s.tempo ?? ''].join('/');
export const styleAt = (l: StyleFrom[] | undefined, round: number): Style | null => l?.reduce<StyleFrom | null>((x, y) => (y.from <= round && (!x || y.from >= x.from) ? y : x), null)?.style ?? null;
/**
 * The league watches (2026-12-28, the user: a season with one attack was too easy, nobody did anything against it): the longer you attack
 * the same way, the more teams come ready for it, and in the higher leagues more of them. Play something else and they forget it again.
 */
export const READ = {
  /**
   * Nights of the calendar (two for every game of yours) with one attack until the first team is ready, and until all of those who get ready
   * are: a month and a bit, and the middle of the season. A night of something else takes `forget` off.
   */
  first: 20,
  all: 76,
  forget: 0.5,
  /** The share of the league that gets ready, in the first league and in the last. Without a league: `other`. */
  most: [0.3, 0.8],
  other: 0.55,
  /** What it costs you, in points a hundred trips: what their defense does on the floor, but never less or more than this. */
  cost: [2, 4],
};
/** What they get ready: each of them one of the two. */
const REPLY: Record<AttackFocus, [DefenseFocus, DefenseFocus]> = { hunt: ['zone32', 'zone131'], iso: ['zone32', 'trap'], pick: ['switch', 'trap'], move: ['switch', 'threes'], inside: ['zone23', 'paint'], threes: ['threes', 'zone32'], glass: ['drop', 'switch'] };
/** What a season needs to know about who watches it: its seed, and how good the league is. */
export interface Watchers {
  seed: string;
  level?: number;
}
/** The share of the league that is ready for this attack on that night. */
function readBy(l: StyleFrom[] | undefined, attack: AttackFocus, round: number, w: Watchers): number {
  let nights = 0;
  for (let r = 0; r < round; r++) nights = styleAt(l, r)?.attack === attack ? nights + 1 : Math.max(0, nights - READ.forget);
  const most = w.level === BEST_AI ? 1 : w.level ? READ.most[0] + ((READ.most[1] - READ.most[0]) * (w.level - 1)) / (LEAGUES.length - 1) : READ.other;
  return most * Math.max(0, Math.min(1, (nights - READ.first) / (READ.all - READ.first)));
}
/** How early a team gets to it, 0 to 1, and which of the two answers it likes. */
const watcher = (w: Watchers, foe: string) => { const h = hashSeed(`${w.seed}|${foe}|watch`); return { at: (h >>> 8) / 2 ** 24, likes: (h & 1) as 0 | 1 }; };
/** The defense this team has ready for the attack you would play against it that night, if it has one. */
export function replyOf(l: StyleFrom[] | undefined, attack: AttackFocus, round: number, foe: string, w: Watchers): DefenseFocus | undefined {
  const { at, likes } = watcher(w, foe);
  return at < readBy(l, attack, round, w) ? REPLY[attack][likes] : undefined;
}
/** For the season engine: what your team is told on that night, and what the other one has ready for it. */
export function wayOf(l: StyleFrom[] | undefined, w: Watchers): ((round: number, foe: string) => Way | null) | undefined {
  if (!l?.length) return undefined;
  return (round, foe) => {
    const s = styleAt(l, round), reply = s && replyOf(l, s.attack, round, foe, w), weigh = (raw: number) => (raw - parOf(s!)) * STYLE.worth;
    return (
      s && {
        key: `${styleKey(s)}${reply ? `|${reply}` : ''}`,
        focus: (own, foes): Focus => focusOf(styleOn(s, own, foes), own, foes),
        weigh,
        ...(reply && {
          reply: {
            focus: (own: Lineup, foes: Lineup): Focus => ({ ...focusOf(styleOn({ defense: reply, attack: 'move' }, foes, own), foes, own), attack: undefined }),
            weigh: (alone: number, raw: number) => alone - Math.max(READ.cost[0], Math.min(READ.cost[1], alone - weigh(raw) - (STYLE.par.defense[reply] ?? 0))),
          },
        }),
      }
    );
  };
}
