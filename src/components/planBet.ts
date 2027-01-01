import type { PlayerSpan } from '../data/schema';
import { chaser } from '../engine/defenderFile';
import type { Lineup } from '../engine/bestFive';
import { focusFits, goEdge, handlerOf, leftAt, OPEN, openMan, pickEdge, RIM } from '../engine/liveGame';
import { menOf, tripsIn, type Match, type Side } from '../engine/planGame';
import { planOn } from '../engine/planTargets';
import { defenseRating, offenseRating } from '../engine/ratingScale';
import { nightUnder, type Call, type Man, type Spent } from './planAhead';
import { canShoot, deep, hitFrom, one, passes, rimGuard, rimOf, runs, top } from './planFacts';
import { filmOf, type Film } from './planFilm';
import { nameOf } from './planNames';
import { guardSays, say, type SayKey } from './planSays';

/**
 * What a plan is a bet on (2027-01-01, the user: "zamykasz pomalowane. Rzucają więcej za 3. Rzucają słabo, ale ich procent rośnie i jest
 * szansa że dziś im będzie siedziało. Nie powinno być obvious odpowiedzi"): what you close, what that opens, and what has to go well for you.
 * It says what the engine expects (`wholeNight`) and how sure nobody can be of it, never which plan is the better one.
 */
export type Zone = 'rim' | 'mid' | 'three';
export interface Bet {
  closes: string;
  opens: string;
  bet: string;
  /** Where more and where fewer shots come from, if the plan moves them. */
  shots?: Record<Zone, -1 | 0 | 1>;
  /** If it moves no shots: who gets less of the ball, and who gets more. */
  less?: PlayerSpan;
  more?: PlayerSpan;
  /** One trip of it, step by step. */
  film?: Film;
  /** How the bet stands after a part of the game. */
  came: (s: Spent) => Came;
}
export interface Came {
  facts: string;
  night: string;
  /** Good for you, or bad; a normal night is neither. */
  tone?: 'up' | 'dn';
}
const ZONES: Record<Zone, (x: Man['was']) => number> = { rim: (x) => x.rim, mid: (x) => x.fga - x.tpa - x.rim, three: (x) => x.tpa };
const sum = (l: Man[], when: 'was' | 'now', f: (x: Man['was']) => number) => l.reduce((v, x) => v + f(x[when]), 0);
/** So many shots have to move before the floor shows it. */
const MOVES = 2.5;
const shotsOf = (l: Man[]): Bet['shots'] => {
  const d = Object.fromEntries(Object.entries(ZONES).map(([k, f]) => [k, sum(l, 'now', f) - sum(l, 'was', f)])) as Record<Zone, number>;
  return Math.max(Math.abs(d.rim), Math.abs(d.three)) < MOVES ? undefined : (Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Math.abs(v) < MOVES ? 0 : Math.sign(v)])) as Bet['shots']);
};
const pct = (v: number) => Math.round(100 * v);
const best = <T,>(l: T[], f: (x: T) => number) => top(l, f)[0];

/* ------------------------------ how it went ------------------------------ */
/** `way`: 1 when a hot night of theirs is a good one for you. */
const night = (had: number, usual: number, least: number, way: 1 | -1): Pick<Came, 'night' | 'tone'> => {
  const d = Math.abs(had - usual) < Math.max(least, 0.2 * usual) ? 0 : Math.sign(had - usual);
  return { night: say(d > 0 ? 'x.hot' : d < 0 ? 'x.cold' : 'x.usual'), tone: d ? (d * way > 0 ? 'up' : 'dn') : undefined };
};
const way = (side: Side) => (side ? -1 : 1);
const threes = (side: Side, expected: number) => (s: Spent): Came => {
  const made = s.team(side, 'tpm'), all = s.team(side, 'tpa');
  return { facts: say('x.three', { made, all }), ...night(made, expected * all, 1.5, way(side)) };
};
const man = (side: Side, x: Man) => (s: Spent): Came => {
  const l = s.line(side, x.p.id);
  return l && l.min > 0 ? { facts: say('x.man', { n: nameOf(x.p), pts: l.pts, fgm: l.fgm, fga: l.fga }), ...night(l.pts, (x.now.pts * l.min) / 48, 2.5, way(side)) } : { facts: say('x.out', { n: nameOf(x.p) }), night: '' };
};

/* ------------------------------ your defense ------------------------------ */
function yourDefense(l: Man[], fives: [Lineup, Lineup], c: Call, house: Match['house']): Bet {
  const own = menOf(fives[0]), mine = planOn({ defense: 'man', attack: 'inside', ...c }, ...fives), d = c.defense;
  const star = best(l, (x) => offenseRating(x.p)), at = l.find((x) => x.p.id === (d === 'trap' ? mine.stop : c.stop)) ?? (d === 'trap' ? l.find((x) => x.p === handlerOf(l.map((y) => y.p))) : undefined), two = l.find((x) => x.p.id === c.also);
  const named = d === 'triangle' ? [at, two] : [at], rest = l.filter((x) => !named.includes(x)), next = best(rest, (x) => x.now.fga - x.was.fga), up = best(l, (x) => x.now.rim - x.was.rim + 0.15 * (x.now.pts - x.was.pts));
  const gun = best(l.filter((x) => canShoot(x.p)), (x) => x.now.tpa * deep(x.p).v), wall = nameOf(best(own, rimGuard)), big = nameOf(best(l, (x) => x.was.rim).p), soft = best(own, (p) => -defenseRating(p));
  const three = { w: sum(l, 'was', (x) => x.inThree) / Math.max(1, sum(l, 'was', (x) => x.tpa)), m: sum(l, 'now', (x) => x.inThree) / Math.max(1, sum(l, 'now', (x) => x.tpa)) };
  const shots = shotsOf(l), less = best(l, (x) => x.was.fga - x.now.fga).p, more = next.p, pic = { shots, less, more };
  const outside = (closes: string): Bet => ({
    closes, opens: gun ? say('b.so.gun', { gun: nameOf(gun.p) }) : say('b.so.three'), ...pic,
    bet: say(pct(three.m) <= pct(three.w) + 1 ? 'b.bet.three.same' : three.w < 0.34 ? 'b.bet.three.poor' : three.w < 0.385 ? 'b.bet.three.fair' : 'b.bet.three.good', { w: pct(three.w), m: pct(three.m) }), came: threes(1, three.m),
  });
  const inside = (closes: string): Bet => ({
    closes, opens: say('b.so.rim', { n: nameOf(up.p) }), ...pic,
    bet: say(offenseRating(up.p) >= 84 ? 'b.bet.rim.star' : offenseRating(up.p) >= 68 ? 'b.bet.rim.fair' : 'b.bet.rim.poor', { n: nameOf(up.p), by: nameOf(up.by) }), came: man(1, up),
  });
  const alone = (x: Man): SayKey => (x.felt >= 0.5 ? 'b.bet.star.held' : x.felt > -0.5 ? 'b.bet.star.even' : 'b.bet.star.lost'), names = { star: nameOf(star.p), a: nameOf(star.by) };
  const other = (closes: string): Bet => ({
    closes, opens: say('b.so.next', { n: nameOf(next.p) }), ...pic, shots: undefined, less: at!.p,
    bet: d === 'trap' && passes(at!.p) >= 5 ? say('b.bet.trap', { him: nameOf(at!.p), k: one(passes(at!.p)), n: nameOf(next.p) }) : say(offenseRating(next.p) >= 82 ? 'b.bet.next.star' : offenseRating(next.p) >= 68 ? 'b.bet.next.fair' : 'b.bet.next.poor', { n: nameOf(next.p) }), came: man(1, next),
  });
  switch (house?.noThrees && (d === 'paint' || d === 'zone23') ? 'man' : d) {
    case 'paint':
      return outside(say('b.paint', { wall, big }));
    case 'zone23':
      return outside(say('b.zone23'));
    case 'threes':
      return inside(say('b.threes'));
    case 'zone32':
      return inside(say('b.zone32'));
    case 'breaks':
      return { closes: say('b.breaks'), opens: say('b.so.home'), bet: say('b.bet.half', names), ...pic, came: man(1, star) };
    case 'switch':
      return { closes: say('b.switch'), opens: say('b.so.soft', { ...names, soft: nameOf(soft) }), bet: say('b.bet.soft', { ...names, G: guardSays(soft) }), ...pic, shots: undefined, more: star.p, less: undefined, came: man(1, star) };
    case 'drop': {
      const shot = best(l.slice(0, 3), (x) => x.now.fga - x.was.fga + 0.02 * x.was.fga), mid = shot.now.inMid / Math.max(1, ZONES.mid(shot.now));
      return { closes: say('b.drop', { wall }), opens: say('b.so.pull', { n: nameOf(shot.p) }), bet: say(mid >= 0.46 ? 'b.bet.pull.good' : 'b.bet.pull.fair', { m: pct(mid) }), ...pic, more: shot.p, came: man(1, shot) };
    }
    case 'zone131':
    case 'scramble':
      return { closes: say(`b.${d as 'zone131' | 'scramble'}`), opens: say('b.so.pass'), bet: say('b.bet.chaos'), ...pic, came: threes(1, three.m) };
    case 'trap':
      return other(say('b.trap', { him: nameOf(at!.p) }));
    case 'box':
      if (at) return other(say('b.box', { by: nameOf(at.by), him: nameOf(at.p) }));
      break;
    case 'triangle':
      if (at && two) return other(say('b.triangle', { x: nameOf(at.p), y: nameOf(two.p) }));
      break;
    case 'leave':
      if (at) {
        const where = leftAt(at.p), k = one(where === 'high' ? passes(at.p) : at.p.box.ppg);
        return { closes: say('b.leave', { by: nameOf(at.by), him: nameOf(at.p) }), opens: say('b.so.free', { him: nameOf(at.p) }), bet: say(where === 'high' && passes(at.p) < 4 ? 'b.bet.free.drop' : `b.bet.free.${where}`, { hit: hitFrom(at.p), k: where === 'high' && passes(at.p) < 4 ? one(at.p.box.ppg) : k }), ...pic, shots: undefined, more: at.p, less: best(l.filter((x) => x !== at), (x) => x.was.pts - x.now.pts).p, came: man(1, at) };
      }
      break;
    case 'hack':
      if (at) {
        const m = pct(at.p.box.ftPct);
        return { closes: say('b.hack', { him: nameOf(at.p) }), opens: say('b.so.ugly'), bet: say(m < 55 ? 'b.bet.line.poor' : 'b.bet.line.fair', { m }), ...pic, shots: undefined, more: at.p, less: undefined, came: (s) => {
          const x = s.line(1, at.p.id);
          return x?.fta ? { facts: say('x.line', { n: nameOf(at.p), made: x.ftm, all: x.fta }), ...night(x.ftm, at.p.box.ftPct * x.fta, 1.5, -1) } : { facts: say('x.line', { n: nameOf(at.p), made: 0, all: 0 }), night: '' };
        } };
      }
      break;
    case 'man':
      return { closes: say('b.man'), opens: say('b.so.star', names), bet: say(alone(star), names), ...pic, shots: undefined, more: star.p, less: undefined, came: man(1, star) };
  }
  return { closes: say('b.usual'), opens: say('b.so.star', names), bet: say('b.bet.usual', names), more: star.p, came: man(1, star) };
}

/* ------------------------------ your attack ------------------------------ */
function yourAttack(l: Man[], them: Man[], fives: [Lineup, Lineup], c: Call): Bet {
  const own = l.map((x) => x.p), foes = them.map((x) => x.p), star = l.find((x) => x.p.id === c.star) ?? best(l, (x) => offenseRating(x.p)), rim = rimOf(foes), shots = shotsOf(l), less = best(l, (x) => x.was.fga - x.now.fga).p;
  const wall = say(`b.bet.wall.${rim.how}`, { wall: nameOf(rim.p), k: one(rim.p.box.bpg) }), pace = c.tempo ? ` ${say(`b.${c.tempo}`)}` : '', m = sum(l, 'now', (x) => x.inThree) / Math.max(1, sum(l, 'now', (x) => x.tpa));
  const bet = (closes: string, opens: string, what: string, who: Man, came: Bet['came'] = man(0, who), pic?: Partial<Bet>): Bet => ({ closes, opens, bet: what + pace, shots, more: who.p, less: less === who.p ? undefined : less, came, ...pic });
  const s = nameOf(star.p), people = { shots: undefined };
  switch (c.attack) {
    case 'iso': {
      const edge = goEdge(star.p, star.tough);
      return bet(say('b.a.iso', { s }), say('b.a.iso.so'), say(edge >= 0.8 ? 'b.bet.iso.good' : edge >= -0.2 ? 'b.bet.iso.even' : 'b.bet.iso.bad', { s, by: nameOf(star.by) }), star, undefined, people);
    }
    case 'pick': {
      const p = planOn({ defense: 'man', ...c, attack: 'pick' }, ...fives), [a, b] = [p.star, p.roll].map((id) => l.find((x) => x.p.id === id)!), edge = pickEdge(a.p, b.p, foes), [x, y] = top(foes, chaser, 2), n = { s: nameOf(a.p), b: nameOf(b.p), x: nameOf(x), y: nameOf(y) };
      return bet(say('b.a.pick', n), say('b.a.pick.so', n), say(edge >= 0.6 ? 'b.bet.pick.good' : focusFits(foes).arc >= 0.6 ? 'b.bet.pick.switch' : 'b.bet.pick.fair', n), b, undefined, people);
    }
    case 'move': {
      const a = best(own, passes), gets = best(l, (x) => x.now.fga - x.was.fga);
      return bet(say('b.a.move'), say('b.a.move.so', { s: nameOf(less) }), passes(a) >= 5.5 ? say('b.bet.move.good', { a: nameOf(a), k: one(passes(a)) }) : say('b.bet.move.poor'), gets, undefined, people);
    }
    case 'inside': {
      const [a, b] = top(l, (x) => x.now.rim, 2);
      return bet(say('b.a.inside', { a: nameOf(a.p), b: nameOf(b.p) }), say('b.a.inside.so'), wall, a);
    }
    case 'threes': {
      const gun = best(l, (x) => x.now.inThree);
      return bet(say('b.a.threes', { gun: nameOf(gun.p) }), say('b.a.threes.so'), say(m >= 0.37 ? 'b.bet.own.good' : 'b.bet.own.poor', { m: pct(m) }), gun, threes(0, m));
    }
    case 'glass': {
      const a = best(l, (x) => x.p.box.rpg);
      return bet(say('b.a.glass', { a: nameOf(a.p) }), say('b.a.glass.so'), say('b.bet.glass', { r: nameOf(best(foes, runs)) }), a, (x) => {
        const [now, was] = x.seconds(0);
        return { facts: `${now} second ${now === 1 ? 'shot' : 'shots'}.`, ...night(now, was * 1.3, 2, 1) };
      });
    }
    case 'hunt': {
      if (c.hunt === RIM) return bet(say('b.a.rim'), say('b.a.inside.so'), wall, best(l, (x) => x.now.rim));
      const free = c.hunt === OPEN ? c.theirs && openMan(own, planOn(c.theirs, fives[1], fives[0])) : undefined, x = free ? l.find((y) => y.p === free)! : l.find((y) => y.by.id === c.hunt);
      if (c.hunt === OPEN) return x && free ? bet(say('b.a.open', { free: nameOf(free) }), say('b.a.hunt.so'), say('b.bet.open', { k: one(free.box.ppg) }), x, undefined, people) : bet(say('b.a.open.none'), say('b.a.hunt.so'), say('b.bet.open.none'), star, undefined, people);
      if (x) {
        const n = { m: nameOf(x.p), prey: nameOf(x.by) };
        return bet(say('b.a.hunt', n), say('b.a.hunt.so'), say(x.felt <= -0.5 ? 'b.bet.hunt.good' : x.felt < 0.5 ? 'b.bet.hunt.even' : 'b.bet.hunt.bad', n), x, undefined, people);
      }
    }
  }
  return bet(say('b.a.usual'), say('b.bet.own.usual', { s, by: nameOf(star.by) }), '', star, undefined, people);
}

/** What you bet on when they attack, and when you do. */
export function betsOf(m: Match, fives: [Lineup, Lineup], c: Call): [Bet, Bet] {
  const trips = tripsIn(m), d = nightUnder(trips, fives, { ...c, attack: undefined, tempo: undefined }), a = nightUnder(trips, fives, { ...c, defense: undefined, guard: undefined });
  const films = [m.house?.noThrees ? undefined : filmOf(1, d, fives, c), filmOf(0, a, fives, c)];
  return [yourDefense(d.men[1], fives, c, m.house), yourAttack(a.men[0], a.men[1], fives, c)].map((x, i) => (films[i] ? { ...x, film: films[i], came: films[i]!.came } : x)) as [Bet, Bet];
}
