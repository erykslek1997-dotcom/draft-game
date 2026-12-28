import { getHeightInches } from '../data/heightLookup';
import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { handlerOf, leftAt, onWhom, OPEN, openMan, paceOf, RIM, type AttackFocus, type DefenseFocus } from '../engine/liveGame';
import { menOf, preyOf, whereFrom, type Plan } from '../engine/planGame';
import { aimOf, pairOf, planOn } from '../engine/planTargets';
import { chaser } from '../engine/defenderFile';
import { defenseRating, offenseRating } from '../engine/ratingScale';
import { assists, blocks, boards, canShoot, deep, fromField, fromThree, getsBack, guardWord, inTen, names, one, passes, rimGuard, runs, scored, shooters, thefts, top, wordCap } from './planFacts';
import { nameOf } from './planNames';

/**
 * What there is for each plan (2026-12-26, the user: "zamiast fair strong weak może być to bardziej opisowe"; 2026-12-27: "czuć że teksty są
 * generowane"): whom it is about and one or two numbers, and what they mean is for you to say. What to expect is in `planAhead.ts`.
 */
/** Who scores inside: Ben Wallace took nearly all his shots there, and hardly any. */
const inside = (p: PlayerSpan) => whereFrom(p).rim * Math.max(0, offenseRating(p) - 45);
const guns = (l: PlayerSpan[]) => top(l.filter(canShoot), (p) => deep(p).v * Math.min(1, p.box.threePA / 4) + 0.02 * p.box.threePA, 5);
const inches = (p: PlayerSpan) => getHeightInches(p.playerName);
const COUNT = ['None', 'One', 'Two', 'Three', 'Four', 'All five'];
const SITS = 'He sits right now. It starts when he comes in.';
type Aim = Pick<Plan, 'stop' | 'also' | 'guard'>;
/** Two lines on a phone: the whole of it, or what matters more. */
const short = (whole: string, less: string) => (whole.length <= 76 ? whole : less);

/** What there is to leave open outside. */
const outsideFact = (his: PlayerSpan[]) => {
  const [gun] = guns(his);
  return gun ? `${fromThree(gun)}.` : `Nobody there is a shooter.`;
};
/** Your defense against these five. `stop`: the one of theirs it is about; `guard`: who has whom, if you said so. */
export function talkDefense(five: Lineup, foes: Lineup, d: DefenseFocus, aim: Aim): string {
  const own = menOf(five), his = menOf(foes), at = his.findIndex((p) => p.id === aim.stop), him = his[at], on = onWhom(his, own, { defense: d, ...aim }), by = (p: PlayerSpan) => on[his.indexOf(p)].by;
  const [star, second] = top(his, offenseRating, 2);
  switch (d) {
    case 'switch': {
      const soft = top(own, (p) => -defenseRating(p))[0];
      return `Everybody guards everybody. ${nameOf(star)} can end up with ${nameOf(soft)}.`;
    }
    case 'drop': {
      const ball = top(his.slice(0, 3), offenseRating)[0];
      return short(`${nameOf(top(own, rimGuard)[0])} stays under the basket. ${nameOf(ball)} can shoot in front of him.`, `${nameOf(top(own, rimGuard)[0])} stays under the basket. ${nameOf(ball)} can shoot.`);
    }
    case 'zone23':
      return `Two up, three under the basket. ${outsideFact(his)}`;
    case 'zone32': {
      const [big] = top(his, inside);
      return short(`Three up, two under the basket. ${nameOf(big)} takes ${inTen(big, 'rim')} of 10 shots at the rim.`, `Three up, two at the rim. ${nameOf(big)} takes ${inTen(big, 'rim')} of 10 shots there.`);
    }
    case 'zone131':
      return short(`One up, three across, one back. ${thefts(own)}`, thefts(own));
    case 'man':
      return `${nameOf(by(star))} has ${nameOf(star)}, ${nameOf(by(second))} has ${nameOf(second)}. Nobody helps them.`;
    case 'trap': {
      const ball = him ?? handlerOf(his);
      return `Two men on ${nameOf(ball)}. ${passes(ball) >= 3 ? `He had ${one(passes(ball))} assists a game.` : thefts(own)}`;
    }
    case 'scramble':
      return thefts(own);
    case 'triangle': {
      const two = [aim.stop, aim.also].flatMap((id) => his.filter((p) => p.id === id));
      return two.length < 2 ? 'One of the two sits right now.' : `${two.map((p) => `${nameOf(by(p))} follows ${nameOf(p)}`).join(', ')}. Three guard three.`;
    }
    case 'leave': {
      if (!him) return SITS;
      const where = leftAt(him), l = nameOf(him), helps = `${nameOf(by(him))} helps the others.`;
      if (where === 'rim') return `${l} takes ${inTen(him, 'rim')} of 10 shots at the rim. ${helps}`;
      if (where === 'high') return `${l} had ${one(passes(him))} assists a game. ${helps}`;
      return where === 'shooter' ? `${fromThree(him)}. ${helps}` : `${scored(him)}. ${helps}`;
    }
    case 'hack':
      return him ? `${nameOf(him)} shot ${Math.round(him.box.ftPct * 100)}% from the line. Most men shoot about 75%.` : SITS;
    case 'paint': {
      const [big] = top(his, inside);
      return `${nameOf(big)} goes inside. ${blocks(own)}`;
    }
    case 'threes': {
      const [gun] = guns(his);
      return gun ? `${fromThree(gun)}. ${nameOf(by(gun))} stays with him.` : `Nobody there is a shooter. ${fromThree(top(his, (p) => deep(p).v)[0])}.`;
    }
    case 'box':
      return him ? `${nameOf(by(him))} follows ${nameOf(him)} everywhere. ${wordCap(guardWord(by(him)))}.` : SITS;
    default:
      return `${names(top(his, runs, 2))} like to run. ${names(top(own, getsBack, 2))} get back first.`;
  }
}

/** Your attack against these five, with the men you would name for it. `theirs`: how they defend, if you know it. */
export function talkAttack(five: Lineup, foes: Lineup, a: AttackFocus, { star, roll, hunt }: Pick<Plan, 'star' | 'roll' | 'hunt'>, theirs?: Plan): string {
  const own = menOf(five), his = menOf(foes), on = onWhom(own, his, theirs ?? {}), man = (id?: string) => own.find((p) => p.id === id);
  switch (a) {
    case 'inside': {
      const [x, y] = top(own, inside, 2);
      return short(`${fromField(x)}, ${nameOf(y)} ${Math.round(y.box.fgPct * 100)}%. ${blocks(his)}`, `${fromField(x)}. ${blocks(his)}`);
    }
    case 'threes': {
      const l = guns(own);
      return l.length ? short(`${COUNT[l.length]} of your men can shoot. ${shooters(l)}`, shooters(l)) : `None of your five is a shooter. ${fromThree(top(own, (p) => deep(p).v)[0])}.`;
    }
    case 'iso': {
      const s = man(star) ?? top(own, offenseRating)[0], g = on[own.indexOf(s)].by;
      return `${scored(s)}. ${nameOf(g)} guards him, ${guardWord(g)}.`;
    }
    case 'pick': {
      const p = planOn({ defense: 'man', attack: 'pick', stop: '', star, roll, hunt }, five, foes), x = man(p.star)!, y = man(p.roll)!;
      return `${assists([x])} ${canShoot(y) && whereFrom(y).three >= 0.3 ? fromThree(y) : `${fromField(y)} from the field`}.`;
    }
    case 'move':
      return assists(top(own, passes, 2));
    case 'glass': {
      const mine = top(own, (p) => p.box.rpg, 2), [big] = top(his, (p) => p.box.rpg);
      return `${boards(mine)} ${nameOf(big)} had ${one(big.box.rpg)} for them.`;
    }
    case 'fast': {
      const [x, y] = top(own, runs, 2), slow = own.filter((p) => paceOf(p) <= -0.3).length;
      return `${names([x, y])} like to run.${slow > 2 ? ` ${COUNT[slow]} of your men played on slow teams.` : ''}`;
    }
    default: {
      if (hunt === RIM) return blocks(his);
      if (hunt === OPEN) {
        const free = theirs && openMan(own, planOn(theirs, foes, five));
        return free ? `They leave ${nameOf(free)} alone. ${scored(free, 'He')}.` : 'They guard all five of yours.';
      }
      // the game goes at the weakest one there while the one you named sits, and so does this line
      const prey = his.find((p) => p.id === hunt) ?? preyOf(five, foes), m = own[Math.max(0, on.findIndex((x) => x.by.id === prey.id))], less = (inches(m) ?? 78) - (inches(prey) ?? 78);
      return `${nameOf(prey)} guards ${nameOf(m)}. ${wordCap(guardWord(prey))}${less >= 3 ? `, and ${less} inches shorter` : ''}.`;
    }
  }
}
/** What their coach always does, with the men it is about. */
export function coachDefends(foes: Lineup, five: Lineup, d: DefenseFocus): string {
  const his = menOf(foes), own = menOf(five), { stop, also } = aimOf(d, own), [him, two] = [stop, also].map((id) => own.find((p) => p.id === id)), [gun] = guns(own);
  switch (d) {
    case 'man':
      return 'Everybody has his own man. No double teams.';
    case 'paint':
      return blocks(his);
    case 'threes':
      return gun ? `${nameOf(onWhom(own, his, { defense: d })[own.indexOf(gun)].by)} stays with ${nameOf(gun)}.` : 'Everybody stays with his man outside.';
    case 'breaks':
      return `${names(top(his, getsBack, 2))} run back first.`;
    case 'switch':
      return `${names(top(his, chaser, 2))} can guard anybody.`;
    case 'drop':
      return blocks(his);
    case 'zone23':
      return `Two up, three under the basket. ${blocks(his)}`;
    case 'zone32':
      return 'Three up, two under the basket.';
    case 'zone131':
      return `One up, three across, one back. ${thefts(his)}`;
    case 'trap':
      return `Two men on ${nameOf(handlerOf(own))} at half court.`;
    case 'scramble':
      return 'Two men on whoever has the ball.';
    case 'box':
      return `One man on ${nameOf(him!)} all night, the other four in a zone.`;
    case 'triangle':
      return `One man each on ${nameOf(him!)} and ${nameOf(two!)} all night, the other three in a zone.`;
    case 'leave':
      return `Nobody goes out to ${nameOf(him!)}.`;
    default:
      return `${nameOf(him!)} shot ${Math.round(him!.box.ftPct * 100)}% from the line.`;
  }
}
export function coachAttacks(foes: Lineup, five: Lineup, a: AttackFocus): string {
  const his = menOf(foes), own = menOf(five);
  if (a === 'hunt') {
    const prey = preyOf(foes, five);
    return `That is ${nameOf(prey)}, ${guardWord(prey)}.`;
  }
  if (a === 'iso') return `${scored(top(his, offenseRating)[0])}.`;
  if (a === 'pick') return `${names(pairOf(his, own))} run it.`;
  if (a === 'threes') return guns(his).length ? shooters(guns(his)) : `${fromThree(top(his, (p) => deep(p).v)[0])}.`;
  if (a === 'inside') return `${nameOf(top(his, inside)[0])} takes ${inTen(top(his, inside)[0], 'rim')} of 10 shots at the rim.`;
  return a === 'move' ? assists(top(his, passes, 2)) : a === 'glass' ? boards(top(his, (p) => p.box.rpg, 2)) : `${names(top(his, runs, 2))} like to run.`;
}
