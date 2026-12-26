import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { fouls, guardOf, habitsOf, hisAttack, lastHabits, menOf, points, scorer, usualDefense, type Attack, type Clock, type Defense, type Night, type Played, type Side, type Table } from '../engine/coaches';
import { defenderProfile } from '../engine/liveDefense';
import { gameThree, usualGuard, type BoxLineStats } from '../engine/liveGame';
import { defenseRatingGrade, offenseRating, offenseRatingGrade, playmakingRating, ratingGrade } from '../engine/ratingScale';
import { nicknameIfNeeded, surnameOf } from '../data/nicknames';

/** What the game between two coaches says: the calls by name, what speaks for and against each, and what the other coach says and likes. */
/** As `lastName` of the night edition, without its styles: the tests read these words too. */
export const nameOf = (p: PlayerSpan) => nicknameIfNeeded(p.playerName, surnameOf(p.playerName));
export type Men = Map<string, PlayerSpan>;
export const everybody = (n: Night): Men => new Map(n.clubs.flatMap((c) => c.men.map((p) => [p.id, p])));
const pct = (v: number) => `${Math.round(v * 100)}%`;
const most = <T,>(l: T[], f: (x: T) => number) => [...l].sort((a, b) => f(b) - f(a))[0];
const deep = (five: PlayerSpan[]) => {
  const w = five.map((p) => gameThree(p)), all = w.reduce((v, x) => v + x.rate, 0);
  return w.reduce((v, x) => v + x.pct * x.rate, 0) / Math.max(0.01, all);
};
const team = (t: Table, side: Side, f: (l: BoxLineStats) => number) => Object.values(t.lines[side]).reduce((v, l) => v + f(l), 0);
const tonight = (t: Table, side: Side) => (team(t, side, (l) => l.tpa) > 3 ? `, ${team(t, side, (l) => l.tpm)} of ${team(t, side, (l) => l.tpa)} tonight` : '');
export const legsOf = (t: Table, side: Side, five: PlayerSpan[]) => Math.round(five.reduce((v, p) => v + t.energy[side][p.id], 0) / 5);
const ply = (p: PlayerSpan) => ratingGrade(playmakingRating(p));
const rim = (five: PlayerSpan[]) => most(five, (p) => defenderProfile(p).rim);
const has = (t: Table, side: Side, p: PlayerSpan) => {
  const l = t.lines[side][p.id];
  return l && l.fga > 0 ? `${l.pts} pts on ${l.fgm}/${l.fga}` : null;
};

export function attackName(a: Attack, men: Men): string {
  return a.kind === 'go' ? `Go to ${nameOf(men.get(a.id!)!)}` : { usual: 'Usual game', inside: 'Inside', threes: 'Threes', pass: 'Move the ball', run: 'Run' }[a.kind];
}
export function defenseName(d: Defense, men: Men): string {
  if (d.kind === 'double') return `Two on ${nameOf(men.get(d.id!)!)}`;
  if (d.kind === 'lock') return `${nameOf(men.get(d.man!)!)} on ${nameOf(men.get(d.id!)!)}`;
  return { man: 'Man to man', zone: 'Zone', arc: 'Guard the arc', press: 'Press', back: 'Get back' }[d.kind];
}
/** What he shouts from the other bench. */
export function shout(a: Attack, men: Men): string {
  return a.kind === 'go' ? `Get ${nameOf(men.get(a.id!)!)} the ball!` : { usual: 'Play our game.', inside: 'Take it inside!', threes: 'Let it fly!', pass: 'Keep the ball moving!', run: 'Run on them!' }[a.kind];
}
export function reply(d: Defense, men: Men): string {
  if (d.kind === 'double') return `Two men on ${nameOf(men.get(d.id!)!)}!`;
  if (d.kind === 'lock') return `${nameOf(men.get(d.man!)!)}, you take ${nameOf(men.get(d.id!)!)}!`;
  return { man: 'Stay with your man!', zone: 'Into the zone!', arc: 'Out on the shooters!', press: 'Press them, all over!', back: 'Everybody back!' }[d.kind];
}
/** What stands behind his call, for you to weigh. */
export function threat(n: Night, t: Table, mine: Lineup): string {
  const his = hisAttack(n, t, mine), foes = menOf(his.five), five = menOf(mine), a = his.attack;
  if (a.kind === 'go') {
    const p = foes.find((x) => x.id === a.id)!, g = five.find((x) => x.id === usualGuard(foes, five)[p.id])!;
    return `${nameOf(p)}, OFF ${offenseRatingGrade(p)}${has(t, 1, p) ? `, has ${has(t, 1, p)}` : ''}. ${nameOf(g)} guards him, DEF ${defenseRatingGrade(g)}.`;
  }
  if (a.kind === 'inside') return `Your rim: ${nameOf(rim(five))}, DEF ${defenseRatingGrade(rim(five))}.`;
  if (a.kind === 'threes') return `They make ${pct(deep(foes))} of their threes${tonight(t, 1)}.`;
  if (a.kind === 'pass') return `${nameOf(most(foes, playmakingRating))} runs it, PLY ${ply(most(foes, playmakingRating))}. Everybody shoots.`;
  return `Fast breaks at every chance. Energy: them ${legsOf(t, 1, foes)}, you ${legsOf(t, 0, five)}.`;
}
export interface Why {
  plus: string;
  minus: string;
}
/** What speaks for and against an answer to his attack. */
export function whyDefense(n: Night, t: Table, mine: Lineup, d: Defense): Why {
  const { five: his, attack: a } = hisAttack(n, t, mine), foes = menOf(his), five = menOf(mine), held = usualGuard(foes, five), who = (id?: string) => foes.find((p) => p.id === id)!, mate = (id?: string) => five.find((p) => p.id === id)!;
  if (d.kind === 'double') {
    const p = who(d.id);
    return { plus: `${nameOf(p)} gets fewer shots, and worse ones.`, minus: `Somebody is open. ${nameOf(p)} passes, PLY ${ply(p)}.` };
  }
  if (d.kind === 'lock') {
    const man = mate(d.man), old = mate(held[d.id!]), now = guardOf(d, mine, his), left = who(foes.find((p) => now[p.id] === old.id)?.id);
    return { plus: `DEF ${defenseRatingGrade(man)} on him, not ${nameOf(old)}'s ${defenseRatingGrade(old)}.`, minus: `${nameOf(old)} has to take ${nameOf(left)}, OFF ${offenseRatingGrade(left)}.` };
  }
  if (d.kind === 'zone') return { plus: a.kind === 'inside' ? 'Closes the way to the rim.' : a.kind === 'go' ? 'Whoever beats his man meets another one.' : 'Closes the rim and saves legs.', minus: `Threes are open. They make ${pct(deep(foes))}${tonight(t, 1)}.` };
  if (d.kind === 'arc') return { plus: `Fewer and worse threes. They make ${pct(deep(foes))}.`, minus: `Opens the lane for ${nameOf(most([his.PF!, his.C!], offenseRating))}.` };
  if (d.kind === 'press') {
    const p = most([his.PG!, his.SG!], playmakingRating);
    return { plus: `More steals. ${nameOf(p)} brings it up, PLY ${ply(p)}.`, minus: a.kind === 'run' ? 'They run, and nobody of yours is back.' : a.kind === 'pass' ? 'Good passing gets out of it.' : `Opens the rim and costs legs, now ${legsOf(t, 0, five)}.` };
  }
  if (d.kind === 'back') return { plus: 'No easy baskets on the break.', minus: 'Fewer second shots for you.' };
  if (a.kind === 'go') return { plus: 'Nobody else gets an open shot.', minus: `${nameOf(mate(held[a.id!]))} is alone with ${nameOf(who(a.id))}.` };
  return { plus: 'Everybody has his man, nobody is open.', minus: { inside: 'No help at the rim.', threes: 'Shooters get their usual shots.', pass: 'The ball finds your weakest defender.', run: 'They still get their breaks.', usual: 'No surprise in it.' }[a.kind] };
}
/** What speaks for and against an attack: the men, and what the other coach likes to do about it. */
export function whyAttack(n: Night, t: Table, mine: Lineup, a: Attack): Why {
  const { five: his } = hisAttack(n, t, mine), foes = menOf(his), five = menOf(mine), likes = usualDefense(n, t, mine, a)?.kind;
  if (a.kind === 'go') {
    const p = five.find((x) => x.id === a.id)!, g = foes.find((x) => x.id === usualGuard(five, foes)[p.id])!, e = Math.round(t.energy[0][p.id]);
    return {
      plus: `${has(t, 0, p) ? `${has(t, 0, p)}. ` : `OFF ${offenseRatingGrade(p)}. `}${nameOf(g)} guards him, DEF ${defenseRatingGrade(g)}.`,
      minus: likes === 'double' ? 'He likes to send two men.' : likes === 'lock' ? 'He likes to put his stopper there.' : e < 65 ? `He is at energy ${e}, and this costs more.` : 'Everybody sees it coming.',
    };
  }
  if (a.kind === 'inside') return { plus: likes === 'arc' ? 'He watches the arc. The rim is open.' : `${nameOf(most([mine.PF!, mine.C!], offenseRating))} close to the rim, OFF ${offenseRatingGrade(most([mine.PF!, mine.C!], offenseRating))}.`, minus: likes === 'zone' ? 'He likes a zone. It stops this.' : `${nameOf(rim(foes))} waits there, DEF ${defenseRatingGrade(rim(foes))}.` };
  if (a.kind === 'threes') return { plus: likes === 'zone' ? 'He likes a zone. It leaves threes open.' : `You make ${pct(deep(five))} of your threes${tonight(t, 0)}.`, minus: likes === 'arc' ? 'He guards the arc first.' : likes === 'press' ? 'He likes to press. Shots get rushed.' : likes === 'zone' ? `You make ${pct(deep(five))}${tonight(t, 0)}.` : 'A cold spell costs a lot.' };
  if (a.kind === 'pass') return { plus: likes === 'double' ? 'He likes two on one. Find the open man.' : likes === 'press' ? 'He likes to press. Passing beats it.' : `Everybody shoots. ${nameOf(most(five, playmakingRating))} runs it, PLY ${ply(most(five, playmakingRating))}.`, minus: 'A few passes get lost.' };
  return { plus: likes === 'press' ? 'He likes to press. Then nobody is back.' : `Their legs: ${legsOf(t, 1, foes)}. Yours: ${legsOf(t, 0, five)}.`, minus: `Costs legs, now ${legsOf(t, 0, five)}.` };
}

/** The scouting report: how he attacks, how he defends, and what he does at the end. */
export function scouting(code: string): { attack: string; defense: string; end: string } {
  const h = habitsOf(code), l = lastHabits(code);
  return {
    attack: { star: 'Gives the ball to his star.', hot: 'Goes to whoever scores tonight.', weak: 'Picks on your weakest defender.', inside: 'Takes it inside.', threes: 'Lives from the three.', pass: 'Shares the ball.', run: 'Runs at every chance.' }[h.attack],
    defense: { double: 'Sends two men at your scorer.', lock: 'Puts his stopper on your scorer.', zone: 'Sits in a zone.', arc: 'Takes away your threes.', press: 'Presses all over the floor.' }[h.defense],
    end: `${{ star: 'To his star', top: 'To his top scorer tonight', soft: 'To the man your weakest defender has', shooter: 'To his best shooter', big: 'To his big man' }[l.pick]}. Takes away your ${l.guess === 'star' ? 'star' : 'top scorer tonight'}.`,
  };
}
export const lastHint = (code: string, ball: Side): string => {
  const l = lastHabits(code);
  return ball ? { star: 'goes to his star', top: 'goes to his top scorer tonight', soft: 'goes at your weakest defender', shooter: 'goes to his best shooter', big: 'goes to his big man' }[l.pick] : `takes away your ${l.guess === 'star' ? 'star' : 'top scorer tonight'}`;
};

/** How the last calls did: points and trips of each end since `p` began. */
export interface Ends {
  /** Yours first. */
  points: [number, number];
  trips: [number, number];
}
export function endsOf(t: Pick<Table, 'live'>, p: Pick<Played, 'from' | 'to'>, upTo = p.to): Ends {
  const m = t.live!.moments, seen = [new Set<number>(), new Set<number>()], was = p.from ? m[p.from - 1].score : [0, 0], now = upTo > p.from ? m[upTo - 1].score : was;
  for (let i = p.from; i < upTo; i++) if (m[i].trip !== undefined && m[i].play) seen[m[i].trip! % 2].add(m[i].trip!);
  return { points: [now[0] - was[0], now[1] - was[1]], trips: [seen[0].size, seen[1].size] };
}
/** Good for you, bad for you, or neither: an average attack makes a point and a quarter a trip. */
export const verdict = (side: Side, pts: number, trips: number): 'up' | 'dn' | undefined => {
  if (trips < 4) return undefined;
  const v = pts / trips;
  return v >= 1.42 ? (side ? 'dn' : 'up') : v <= 1.08 ? (side ? 'up' : 'dn') : undefined;
};
/** Who came in and who sat down since the last part, in one line. */
export function changes(was: Lineup, now: Lineup): string | null {
  const a = menOf(was), b = menOf(now), on = b.filter((p) => !a.some((q) => q.id === p.id)), off = a.filter((p) => !b.some((q) => q.id === p.id));
  return on.length ? `${on.map(nameOf).join(', ')} in for ${off.map(nameOf).join(', ')}` : null;
}
export const foulTrouble = (t: Table, five: PlayerSpan[]): PlayerSpan | undefined => five.find((p) => fouls(t, 0, p.id) === 5);
export const clockOf = (c: Clock) => {
  const s = Math.max(0, Math.ceil(c.quarter < 4 ? c.left - (3 - c.quarter) * 720 : c.left));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const quarterName = (q: number) => (q < 4 ? `Q${q + 1}` : q === 4 ? 'OT' : `${q - 3}OT`);
export const topOf = (t: Table, side: Side, five: Lineup) => {
  const p = scorer(t, side, menOf(five));
  return { p, pts: points(t, side, p.id) };
};
