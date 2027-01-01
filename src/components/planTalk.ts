import { getHeightInches } from '../data/heightLookup';
import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { handlerOf, leftAt, onWhom, OPEN, openMan, RIM, type AttackFocus, type DefenseFocus } from '../engine/liveGame';
import { menOf, preyOf, whereFrom, type Plan } from '../engine/planGame';
import { aimOf, pairOf, planOn } from '../engine/planTargets';
import { chaser } from '../engine/defenderFile';
import { defenseRating, offenseRating } from '../engine/ratingScale';
import { canShoot, deep, getsBack, hitFrom, inTen, one, passes, rimGuard, rimOf, runs, steals, top } from './planFacts';
import { nameOf } from './planNames';
import { guardSays, say } from './planSays';

/**
 * What there is for each plan (2026-12-26, the user: "zamiast fair strong weak może być to bardziej opisowe"): whom it is about and what it
 * costs, and whether it is worth it is for you to say. The words are in `planSays.ts`, what to expect is in `planAhead.ts`.
 */
/** Who scores inside: Ben Wallace took nearly all his shots there, and hardly any. */
const inside = (p: PlayerSpan) => whereFrom(p).rim * Math.max(0, offenseRating(p) - 45);
export const guns = (l: PlayerSpan[]) => top(l.filter(canShoot), (p) => deep(p).v * Math.min(1, p.box.threePA / 4) + 0.02 * p.box.threePA, 5);
const inches = (p: PlayerSpan) => getHeightInches(p.playerName) ?? 78;
const WORD = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
type Aim = Pick<Plan, 'stop' | 'also' | 'guard'>;
/** Two lines on a phone. */
const MOST = 76;
const made = (p: PlayerSpan) => Math.round(p.box.ftPct * 100);

/** Your defense against these five. `stop`: the one of theirs it is about; `guard`: who has whom, if you said so. */
export function talkDefense(five: Lineup, foes: Lineup, d: DefenseFocus, aim: Aim): string {
  const own = menOf(five), his = menOf(foes), at = his.findIndex((p) => p.id === aim.stop), him = his[at], on = onWhom(his, own, { defense: d, ...aim }), by = (p: PlayerSpan) => on[his.indexOf(p)].by;
  const [star, second] = top(his, offenseRating, 2), thief = nameOf(top(own, steals)[0]), wall = nameOf(top(own, rimGuard)[0]), [gun] = guns(his), [big] = top(his, inside);
  switch (d) {
    case 'switch':
      return say('d.switch', { star: nameOf(star), soft: nameOf(top(own, (p) => -defenseRating(p))[0]) }, MOST);
    case 'drop':
      return say('d.drop', { wall, ball: nameOf(top(his.slice(0, 3), offenseRating)[0]) }, MOST);
    case 'zone23':
      return gun ? say('d.zone23', { gun: nameOf(gun), hit: hitFrom(gun) }, MOST) : say('d.zone23.none');
    case 'zone32':
      return say('d.zone32', { big: nameOf(big), n: inTen(big, 'rim') }, MOST);
    case 'zone131':
      return say('d.zone131', { thief }, MOST);
    case 'man':
      return say('d.man', { a: nameOf(by(star)), star: nameOf(star), b: nameOf(by(second)), two: nameOf(second) }, MOST);
    case 'trap': {
      const ball = him ?? handlerOf(his);
      return say(passes(ball) >= 3.5 ? 'd.trap.pass' : 'd.trap.blind', { ball: nameOf(ball), n: one(passes(ball)) }, MOST);
    }
    case 'scramble':
      return say('d.scramble', { thief }, MOST);
    case 'triangle': {
      const two = [aim.stop, aim.also].flatMap((id) => his.filter((p) => p.id === id));
      return two.length < 2 ? say('d.triangle.sits') : say('d.triangle', { a: nameOf(by(two[0])), x: nameOf(two[0]), b: nameOf(by(two[1])), y: nameOf(two[1]) }, MOST);
    }
    case 'leave': {
      if (!him) return say('d.sits');
      const where = leftAt(him);
      return say(where === 'high' && passes(him) < 4 ? 'd.leave.big' : `d.leave.${where}`, { l: nameOf(him), by: nameOf(by(him)), hit: hitFrom(him), n: one(where === 'high' ? passes(him) : him.box.ppg) }, MOST);
    }
    case 'hack':
      return him ? say(made(him) >= 70 ? 'd.hack.good' : 'd.hack', { l: nameOf(him), n: made(him) }, MOST) : say('d.sits');
    case 'paint':
      return say('d.paint', { big: nameOf(big), wall }, MOST);
    case 'threes':
      return gun ? say('d.threes', { gun: nameOf(gun), by: nameOf(by(gun)), hit: hitFrom(gun) }, MOST) : say('d.threes.none');
    case 'box':
      return him ? say('d.box', { by: nameOf(by(him)), him: nameOf(him) }, MOST) : say('d.sits');
    default: {
      const [a, b] = top(own, getsBack, 2);
      return say('d.breaks', { r: nameOf(top(his, runs)[0]), a: nameOf(a), b: nameOf(b) }, MOST);
    }
  }
}

/* ------------------------------ the same with an opponent and without one (`styleTalk.ts`) ------------------------------ */
export function shootersSay(own: PlayerSpan[]): string {
  const [a, b, ...more] = guns(own);
  if (!a) return say('a.threes.none');
  if (!b) return say('a.threes.one', { a: nameOf(a), hit: hitFrom(a) }, MOST);
  const count = more.length + 2;
  return more.length ? say('a.threes.many', { Count: count === 5 ? 'All five' : WORD[count][0].toUpperCase() + WORD[count].slice(1), a: nameOf(a), hit: hitFrom(a), k: WORD[count - 1] }, MOST) : say('a.threes.two', { a: nameOf(a), b: nameOf(b) }, MOST);
}
export const pairSays = (x: PlayerSpan, y: PlayerSpan): string => say(canShoot(y) && whereFrom(y).three >= 0.3 ? 'a.pick.pop' : passes(x) >= 7 ? 'a.pick.pass' : 'a.pick.roll', { x: nameOf(x), y: nameOf(y), n: one(passes(x)) }, MOST);
export function passersSay(own: PlayerSpan[]): string {
  const [x, y] = top(own, passes, 2);
  return say(passes(x) >= 5 ? 'a.move.good' : 'a.move.weak', { x: nameOf(x), y: nameOf(y), n: one(passes(x)) }, MOST);
}

/** Your attack against these five, with the men you would name for it. `theirs`: how they defend, if you know it. */
export function talkAttack(five: Lineup, foes: Lineup, a: AttackFocus, { star, roll, hunt }: Pick<Plan, 'star' | 'roll' | 'hunt'>, theirs?: Plan): string {
  const own = menOf(five), his = menOf(foes), on = onWhom(own, his, theirs ?? {}), man = (id?: string) => own.find((p) => p.id === id), rim = rimOf(his), at = { wall: nameOf(rim.p), n: one(rim.p.box.bpg) };
  switch (a) {
    case 'inside': {
      const [x, y] = top(own, inside, 2);
      return say(`a.inside.${rim.how}`, { x: nameOf(x), y: nameOf(y), ...at }, MOST);
    }
    case 'threes':
      return shootersSay(own);
    case 'iso': {
      const s = man(star) ?? top(own, offenseRating)[0], g = on[own.indexOf(s)].by;
      return say('a.iso', { s: nameOf(s), by: nameOf(g), G: guardSays(g) }, MOST);
    }
    case 'pick': {
      const p = planOn({ defense: 'man', attack: 'pick', stop: '', star, roll, hunt }, five, foes);
      return pairSays(man(p.star)!, man(p.roll)!);
    }
    case 'move':
      return passersSay(own);
    case 'glass': {
      const [mine] = top(own, (p) => p.box.rpg), [big] = top(his, (p) => p.box.rpg);
      return say('a.glass', { a: nameOf(mine), n: one(mine.box.rpg), big: nameOf(big), m: one(big.box.rpg) }, MOST);
    }
    default: {
      if (hunt === RIM) return say(`a.rim.${rim.how}`, at);
      if (hunt === OPEN) {
        const free = theirs && openMan(own, planOn(theirs, foes, five));
        return free ? say('a.open', { free: nameOf(free), n: one(free.box.ppg) }, MOST) : say('a.open.none');
      }
      // the game goes at the weakest one there while the one you named sits, and so does this line
      const prey = his.find((p) => p.id === hunt) ?? preyOf(five, foes), m = own[Math.max(0, on.findIndex((x) => x.by.id === prey.id))], less = inches(m) - inches(prey);
      return say(less >= 3 ? 'a.prey.small' : 'a.prey', { prey: nameOf(prey), m: nameOf(m), n: WORD[less] ?? less, G: guardSays(prey) }, MOST);
    }
  }
}
/** What their coach always does, with the men it is about. */
export function coachDefends(foes: Lineup, five: Lineup, d: DefenseFocus): string {
  const his = menOf(foes), own = menOf(five), { stop, also } = aimOf(d, own), [him, two] = [stop, also].map((id) => own.find((p) => p.id === id)), [gun] = guns(own), pair = (l: PlayerSpan[]) => ({ a: nameOf(l[0]), b: nameOf(l[1]) }), wall = nameOf(top(his, rimGuard)[0]);
  switch (d) {
    case 'threes':
      return gun ? say('c.threes', { by: nameOf(onWhom(own, his, { defense: d })[own.indexOf(gun)].by), gun: nameOf(gun) }) : say('c.threes.none');
    case 'breaks':
      return say('c.breaks', pair(top(his, getsBack, 2)));
    case 'switch':
      return say('c.switch', pair(top(his, chaser, 2)));
    case 'zone131':
      return say('c.zone131', { thief: nameOf(top(his, steals)[0]) });
    case 'trap':
      return say('c.trap', { ball: nameOf(handlerOf(own)) });
    case 'box':
    case 'leave':
      return say(`c.${d}`, { him: nameOf(him!) });
    case 'triangle':
      return say('c.triangle', { him: nameOf(him!), two: nameOf(two!) });
    case 'hack':
      return say('c.hack', { him: nameOf(him!), n: made(him!) });
    default:
      return say(`c.${d}`, { wall });
  }
}
export function coachAttacks(foes: Lineup, five: Lineup, a: AttackFocus): string {
  const his = menOf(foes), own = menOf(five);
  if (a === 'hunt') {
    const prey = preyOf(foes, five);
    return say('c.a.hunt', { prey: nameOf(prey), G: guardSays(prey) });
  }
  if (a === 'iso') return say('c.a.iso', { s: nameOf(top(his, offenseRating)[0]) });
  if (a === 'pick') {
    const [x, y] = pairOf(his, own);
    return say('c.a.pick', { a: nameOf(x), b: nameOf(y) });
  }
  if (a === 'threes') {
    const [gun] = guns(his);
    return gun ? say('c.a.threes', { gun: nameOf(gun), hit: hitFrom(gun) }) : say('c.a.threes.none');
  }
  if (a === 'inside') return say('c.a.inside', { big: nameOf(top(his, inside)[0]) });
  const [x] = top(his, a === 'move' ? passes : (p) => p.box.rpg);
  return say(a === 'move' ? 'c.a.move' : 'c.a.glass', { a: nameOf(x), n: one(a === 'move' ? passes(x) : x.box.rpg) });
}
