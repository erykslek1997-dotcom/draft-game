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
import { assists, blocks, boards, canShoot, deep, fromField, fromThree, getsBack, names, passes, rimGuard, runs, scored, shooters, thefts, top } from './planFacts';
import { ATTACK_NAME, defenseName, nameOf, TEMPO_NAME } from './planNames';

/**
 * What your own five have for each way to play a season (2026-12-28, "How we play"): a name and a number, as on the plan of one game
 * (`planTalk.ts`), only without an opponent.
 */
const COUNT = ['None', 'One', 'Two', 'Three', 'Four', 'All five'];
const feet = (p: PlayerSpan) => { const v = getHeightInches(p.playerName); return v ? `${Math.floor(v / 12)}′${v % 12}″` : null; };
const grade = (p: PlayerSpan) => defenseRatingGrade(p);
export function styleDefends(five: Lineup, d: DefenseFocus): string {
  const own = menOf(five), [best] = top(own, defenseRating), [soft] = top(own, (p) => -defenseRating(p));
  switch (d) {
    case 'man':
      return `Every man on his own. ${nameOf(best)} has defense ${grade(best)}, ${nameOf(soft)} ${grade(soft)}.`;
    case 'paint':
      return blocks(own);
    case 'threes':
      return `${names(top(own, chaser, 2))} run after the shooters.`;
    case 'breaks':
      return `${names(top(own, getsBack, 2))} get back first.`;
    case 'switch': {
      const [slow] = top(own, (p) => -chaser(p)), h = feet(slow);
      return `${nameOf(slow)}${h ? `, ${h},` : ''} guards point guards too.`;
    }
    case 'drop':
      return `${nameOf(top(own, rimGuard)[0])} stays under the basket. ${blocks(own)}`;
    case 'zone23':
      return `Two up, three under the basket. ${blocks(own)}`;
    case 'zone32':
      return `Three up, two under the basket. ${names(top(own, chaser, 2))} run after the shooters.`;
    case 'zone131':
      return `One up, three across, one back. ${thefts(own)}`;
    case 'trap':
      return `Two men on whoever brings the ball. ${thefts(own)}`;
    case 'scramble':
      return `All five go for the ball. ${thefts(own)}`;
    case 'leave':
      return `Their worst shooter stands alone. ${nameOf(top(own, rimGuard)[0])} helps the others.`;
    default:
      return '';
  }
}
export function styleAttacks(five: Lineup, a: AttackFocus): string {
  const own = menOf(five), [star] = scorers(own);
  switch (a) {
    case 'hunt':
      return `${scored(star)}. The ball goes to whoever has the weakest man on him.`;
    case 'iso':
      return `${scored(star)}. ${fromField(star, 'He')} from the field.`;
    case 'pick': {
      const [x, y] = pairOf(own, own);
      return `${assists([x])} ${canShoot(y) && whereFrom(y).three >= 0.3 ? fromThree(y) : `${fromField(y)} from the field`}.`;
    }
    case 'move':
      return assists(top(own, passes, 2));
    case 'inside': {
      const [x, y] = top(own, (p) => whereFrom(p).rim * Math.max(0, offenseRating(p) - 45), 2);
      return `${fromField(x)}, ${nameOf(y)} ${Math.round(y.box.fgPct * 100)}%.`;
    }
    case 'threes': {
      const l = top(own.filter(canShoot), (p) => deep(p).v * Math.min(1, p.box.threePA / 4) + 0.02 * p.box.threePA, 5);
      return l.length ? `${COUNT[l.length]} of the five can shoot. ${shooters(l)}` : `None of the five is a shooter. ${fromThree(top(own, (p) => deep(p).v)[0])}.`;
    }
    default:
      return boards(top(own, (p) => p.box.rpg, 2));
  }
}
export function styleRuns(five: Lineup): string {
  const own = menOf(five), l = top(own, runs, 5), last = l[4];
  return `${names(l.slice(0, 2))} like to run${runs(last) < -0.5 ? `, ${nameOf(last)} doesn’t` : ''}.`;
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
