import { getHeightInches } from '../data/heightLookup';
import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { chaser } from '../engine/defenderFile';
import type { AttackFocus, DefenseFocus } from '../engine/liveGame';
import type { LiveSeasonResult } from '../engine/liveSeason';
import { menOf, whereFrom } from '../engine/planGame';
import { pairOf, scorers } from '../engine/planTargets';
import { defenseRating, defenseRatingGrade, offenseRating } from '../engine/ratingScale';
import { styleAt, styleKey, type Style, type StyleFrom } from '../engine/seasonStyle';
import { getsBack, one, rimGuard, rimOf, runs, steals, top } from './planFacts';
import { ATTACK_NAME, defenseName, nameOf, TEMPO_NAME } from './planNames';
import { say } from './planSays';
import { pairSays, passersSay, shootersSay } from './planTalk';

/** What your own five have for each way to play a season (2026-12-28, "How we play"): as on the plan of one game (`planTalk.ts`), without an opponent. */
const feet = (p: PlayerSpan) => { const v = getHeightInches(p.playerName); return v ? `, ${Math.floor(v / 12)}′${v % 12}″,` : ''; };
export function styleDefends(five: Lineup, d: DefenseFocus): string {
  const own = menOf(five), [best] = top(own, defenseRating), [soft] = top(own, (p) => -defenseRating(p)), rim = rimOf(own), wall = nameOf(top(own, rimGuard)[0]), thief = nameOf(top(own, steals)[0]), pair = ([a, b]: PlayerSpan[]) => ({ a: nameOf(a), b: nameOf(b) });
  switch (d) {
    case 'man':
      return say('SAB'.includes(defenseRatingGrade(soft)[0]) ? 's.man.fine' : 's.man', { best: nameOf(best), soft: nameOf(soft) });
    case 'paint':
      return say(`s.paint.${rim.how}`, { wall: nameOf(rim.p), n: one(rim.p.box.bpg) });
    case 'threes':
      return say('s.threes', pair(top(own, chaser, 2)));
    case 'breaks':
      return say('s.breaks', pair(top(own, getsBack, 2)));
    case 'switch': {
      const [slow] = top(own, (p) => -chaser(p));
      return say('s.switch', { slow: nameOf(slow), tall: feet(slow) });
    }
    case 'drop':
    case 'zone23':
    case 'zone32':
    case 'leave':
      return say(`s.${d}`, { wall });
    case 'zone131':
    case 'trap':
    case 'scramble':
      return say(`s.${d}`, { thief });
    default:
      return '';
  }
}
export function styleAttacks(five: Lineup, a: AttackFocus): string {
  const own = menOf(five), [star] = scorers(own);
  switch (a) {
    case 'hunt':
      return say('s.hunt', { star: nameOf(star) });
    case 'iso':
      return say('s.iso', { star: nameOf(star), n: one(star.box.ppg) });
    case 'pick':
      return pairSays(...pairOf(own, own));
    case 'move':
      return passersSay(own);
    case 'inside': {
      const [x, y] = top(own, (p) => whereFrom(p).rim * Math.max(0, offenseRating(p) - 45), 2);
      return say('s.inside', { x: nameOf(x), y: nameOf(y) });
    }
    case 'threes':
      return shootersSay(own);
    default: {
      const [x] = top(own, (p) => p.box.rpg);
      return say('s.glass', { a: nameOf(x), n: one(x.box.rpg) });
    }
  }
}
export function styleRuns(five: Lineup): string {
  const own = menOf(five), l = top(own, runs, 5);
  return say(runs(l[4]) < -0.5 ? 's.runs.not' : 's.runs', { a: nameOf(l[0]), b: nameOf(l[1]), c: nameOf(l[4]) });
}
/** The three settings in a word or two. */
export const styleNames = (s: Style): { defense: string; attack: string; tempo: string } => ({
  defense: s.defense === 'trap' ? 'Double the ball' : s.defense === 'leave' ? 'Leave one open' : defenseName(s.defense),
  attack: ATTACK_NAME[s.attack],
  tempo: TEMPO_NAME[s.tempo ?? 'usual'],
});
/** What a way to play brought: the games you played with it. */
export interface Stretch {
  style: Style | null;
  won: number;
  lost: number;
  /** Points a game, and threes taken a game: yours and theirs. */
  points: [number, number];
  threes: [number, number];
  /** Of those, against teams that were ready for the attack (`READ`). */
  ready: [number, number];
}
/** Your season so far, one row for every way you played, in the order you played them. Rounds `from` to `to`, the last one not counted. */
export function stretchesOf(season: LiveSeasonResult, teamId: string, styles: StyleFrom[] | undefined, to: number, from = 0, ready?: (attack: AttackFocus, round: number, foe: string) => unknown): Stretch[] {
  const by = new Map<string, Stretch & { n: number }>();
  for (const g of season.games) {
    if ((g.aId !== teamId && g.bId !== teamId) || g.round < from || g.round >= to) continue;
    const at: 0 | 1 = g.aId === teamId ? 0 : 1;
    const style = styleAt(styles, g.round), key = style ? styleKey(style) : '', row = by.get(key) ?? { style, won: 0, lost: 0, points: [0, 0], threes: [0, 0], ready: [0, 0], n: 0 };
    by.set(key, row);
    row.n++;
    const won = g.final[at] > g.final[at ? 0 : 1];
    if (won) row.won++;
    else row.lost++;
    if (style && ready?.(style.attack, g.round, at ? g.aId : g.bId)) row.ready[won ? 0 : 1]++;
    for (const k of [0, 1] as const) {
      const side = (k ? 1 - at : at) as 0 | 1;
      row.points[k] += g.final[side];
      row.threes[k] += g.lines[side].reduce((v, x) => v + x.line.tpa, 0);
    }
  }
  return [...by.values()].map(({ n, ...x }) => ({ ...x, points: [x.points[0] / n, x.points[1] / n], threes: [x.threes[0] / n, x.threes[1] / n] }));
}
