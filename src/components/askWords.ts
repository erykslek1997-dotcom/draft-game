import { getHeightInches } from '../data/heightLookup';
import { PLAYER_TALK } from '../data/playerTalk';
import type { PlayerSpan } from '../data/schema';
import { chaser } from '../engine/defenderFile';
import type { AttackFocus } from '../engine/liveGame';
import { whereFrom } from '../engine/planGame';
import { stoodOut } from '../engine/playerNumbers';
import { defenseRating } from '../engine/ratingScale';
import { canShoot, passes } from './planFacts';
import { nameOf } from './planNames';

/**
 * The words of the questions (`planAsk.ts`). What is said about a man comes from `data/playerTalk.ts`, by hand; for a man without a text of his
 * own, and for what depends on tonight, there are a few lines each here. The rules for all of them: `.claude/skills/game-texts/SKILL.md`.
 */
/** What has been said on this screen; no line comes twice. */
export type Said = Set<string>;
export const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
/** One of these lines, always the same one for the same men, and not one that stands on this screen already. */
export function oneOf(lines: readonly string[], seed: string, said?: Said): string {
  const at = hash(seed) % lines.length, all = lines.map((_, i) => lines[(at + i) % lines.length]), x = all.find((l) => !said?.has(l)) ?? all[0];
  said?.add(x);
  return x;
}
const put = (l: string, names: Record<string, string>) => l.replace(/\{(\w+)\}/g, (_, k: string) => names[k]);

/* ------------------------------ what he does to you ------------------------------ */
const UP = {
  three: [
    'Give him one step and it’s three. Give him two and he takes his time.',
    'Nobody ever put him on a poster, and he doesn’t care. Your defender helps once, and it’s three.',
    'Quiet for minutes. Then your defense falls asleep, and the net moves.',
    'All he wants is half a second and a bit of air. Your defender is about to give him both.',
    'You’ll forget him for a while. He is counting on it.',
    'Comes off the screen with his hands ready, and your defender is still on the other side of it.',
  ],
  rim: [
    'Nothing pretty about it. Goes to the rim, through your big man if he has to, and comes back with two.',
    'Everything near the rim belongs to him. Your center finds out in the first minute.',
    'Needs no play. One loose ball, one lazy box-out, and he is hanging on the rim.',
    'Catches it close, turns, and your big man gets to see how it’s done.',
    'Runs, catches, scores, and your big men are still pointing at each other.',
    'Take your eyes off him for one screen, and it’s a dunk.',
  ],
  pass: [
    'Looks right, throws it left, and the man you forgot has an easy one.',
    'Scores when he feels like it. Until then everybody around him does.',
    'Takes the ball, takes his time and takes your defense apart.',
    'Sees the open man before your defense knows that he is open.',
  ],
  mid: [
    'Two dribbles, fifteen feet, good. Nobody guards that shot anymore, and he is thankful.',
    'Lives between your guards and your big man, and the rent is cheap there.',
    'Pulls up where nobody helps, and does it again until you call a time-out.',
    'Nothing loud. A turn, a jumper, two points, all night.',
  ],
  all: [
    'No one big thing, but a lot of small ones, and you only notice them on the scoreboard.',
    'Not the first name on the report, and that’s how he gets to twenty.',
    'Drives when you come close and shoots when you don’t.',
    'Your defender takes one thing away, and he has another one.',
  ],
};
/** What somebody who has never seen him has to know before he guards him. */
export function whatHeDoes(p: PlayerSpan, said: Said): string {
  const own = PLAYER_TALK[p.playerName]?.[0];
  if (own) return own;
  const w = whereFrom(p), kind = canShoot(p) && w.three >= 0.35 ? 'three' : w.rim >= 0.55 ? 'rim' : passes(p) >= 7 ? 'pass' : w.mid >= 0.47 ? 'mid' : 'all';
  return oneOf(UP[kind], p.id, said);
}

/* ------------------------------ the scouting report ------------------------------ */
const sentences = (t: string) => (t.match(/(?:(?:Mr|Dr|St|Jr)\.|[A-Z]\.(?=[A-Z])|[^.])+\.(?=\s|$)/g) ?? [t]).map((x) => x.trim());
/** As much of what he does to you as three short lines hold: from the start if it fits, and without the nickname if only that is too much. */
export function inBrief(text: string, most = 96): string {
  const l = sentences(text), runs = l.flatMap((_, i) => l.slice(i).map((__, k) => [i, l.slice(i, i + k + 1).join(' ')] as const)).filter(([, x]) => x.length >= 20 && x.length <= most);
  const best = (from: boolean) => runs.filter(([i]) => !i === from).sort((a, b) => b[1].length - a[1].length)[0]?.[1];
  return best(true) ?? best(false) ?? (l[0].length >= 20 ? l[0] : l.slice(0, 2).join(' '));
}
/** One line of the report on a man with the ball: by hand, or what he stood out with, or what such men do. */
export const reportSays = (p: PlayerSpan, said: Said): string => {
  const own = PLAYER_TALK[p.playerName]?.[0], fact = own ? null : stoodOut(p, 'attack');
  return own ? inBrief(own) : fact ? `${fact}.` : inBrief(whatHeDoes(p, said));
};
const AWAY = ['Go somewhere else with the ball.', 'He has ruined better nights than yours.', 'Nobody scores on him for free.', 'Leave him alone and he can’t hurt you.', 'Find another door.'];
/** And on him without it: why to stay away, or why to go at him. */
export function reportGuards(p: PlayerSpan, weakest: boolean, said: Said): string {
  const own = PLAYER_TALK[p.playerName]?.[1], fact = stoodOut(p, 'defense');
  if (weakest) return `Their weakest defender. ${own || soft(p, false, said)}`;
  return fact && (/Defen/.test(fact) || defenseRating(p) >= 78) ? `${fact}. ${oneOf(AWAY, p.id, said)}` : own || (defenseRating(p) >= 78 ? oneOf(AWAY, p.id, said) : soft(p, false, said));
}

/* ------------------------------ why you go at him ------------------------------ */
const SOFT = {
  small: ['Everybody can see right over him.', 'Brave, and a head too short for this.', 'He can jump as high as he wants, it isn’t enough.'],
  slow: ['Happy under the rim and lost everywhere else.', 'Big, and he hates to run after people.', 'Make him move his feet and he looks for help.'],
  weak: ['Never much of a defender.', 'Has been hiding on this end for years.', 'His own coach looks away when he defends.'],
  fair: ['An average defender, and he knows it.', 'Good enough on most nights. This is a long one.', 'Not bad, not great, and that will do for you.'],
  good: ['Nobody likes to go at him, so he won’t expect it.', 'A good one, so don’t let him get comfortable.', 'He can defend. He can’t do it 30 times in a row.'],
  rim: ['Swats everything in there, so don’t go in there.', 'The rim is his, so make him leave it.', 'Nobody scores on him inside, and nobody says you have to go inside.'],
};
const GOES = {
  three: ['% needs one screen, and he is a step late.', 'Right over his hand, and % is already running back.', '% lets it go before he gets there.'],
  rim: ['% goes right at him and finishes.', 'Under the rim with him, and % lays it in.', '% puts a shoulder in and gets it up.'],
  all: ['% takes him off the dribble.', 'One fake, one step, and % is past him.', '% pulls up over him and does it again.'],
};
/** With the pick and roll it is not one man who beats him: he has to come out. */
const OUT = ['Now make him chase {n} all the way out to the arc.', '{n} is waiting for him out there.', 'Out at the arc, against {n}, he is just a tall man.', 'Every time {n} comes around the screen, he has to come out.', 'Far from home, with {n} coming at him, he is half the man.', 'Drag him out there and let {n} do the rest.'];
function soft(d: PlayerSpan, pick: boolean, said: Said): string {
  const v = defenseRating(d), tall = getHeightInches(d.playerName) ?? 78;
  return oneOf(SOFT[pick && d.box.bpg >= 1.2 ? 'rim' : v >= 78 ? 'good' : tall <= 73 ? 'small' : tall >= 81 && chaser(d) < 0 ? 'slow' : v < 62 ? 'weak' : 'fair'], d.id, said);
}
export function whyHim(d: PlayerSpan, mine: PlayerSpan, attack: AttackFocus | undefined, ball: PlayerSpan, said: Said): string {
  const pick = attack === 'pick', why = PLAYER_TALK[d.playerName]?.[1] || soft(d, pick, said);
  return `${why} ${pick ? put(oneOf(OUT, d.id + ball.id, said), { n: nameOf(ball) }) : goesAt(mine, said)}`;
}
/** What he does to a defender who isn't good enough; "him" is the defender. */
export function goesAt(p: PlayerSpan, said: Said): string {
  const w = whereFrom(p), own = PLAYER_TALK[p.playerName]?.[2];
  return (own || oneOf(GOES[canShoot(p) && w.three >= 0.35 ? 'three' : w.rim >= 0.5 ? 'rim' : 'all'], p.id, said)).replace('%', nameOf(p));
}

/* ------------------------------ what you do, and what it costs ------------------------------ */
/** What the man who gets something out of it gets: threes, room inside, or simply the ball. */
export type Gets = 'threes' | 'rim' | 'shots';
const DO: Record<'threes' | 'paint' | 'trap' | 'box', string[]> = {
  threes: ['Give him no air out there', 'Chase him off the line', 'Stay in his jersey all night', 'A hand in his face, every time', 'Don’t let him out of your sight'],
  paint: ['Pack the paint', 'Build a wall under the rim', 'Everybody helps inside', 'Close the lane and lock it', 'Put a crowd under the basket'],
  trap: ['Send two at him', 'Double him every time he catches it', 'Two men on him, all night', 'Make him look at four arms', 'Trap him until he gives it up'],
  box: ['{by} sticks to him like gum', '{by} follows him everywhere', 'Let {by} ruin his night', '{by} has one job tonight', 'Send {by} after him'],
};
const COST: Record<Gets, string[]> = {
  threes: ['{do}, and {n} gets open threes.', '{do}. {n} is left alone at the arc.', '{do}, and hope that {n} misses.', '{do}. Then it’s {n} who shoots, wide open.'],
  rim: ['{do}, and {n} has more room at the rim.', '{do}. {n} gets a free road to the rim.', '{do}, and pray that nobody finds {n} inside.', '{do}. The back door is open for {n}.'],
  shots: ['{do}, and make {n} beat you.', '{do}. {n} gets his shots instead.', '{do}, and the ball goes to {n}.', '{do}. Now it’s {n} against you.'],
};
/** "Pack the paint, and pray …": only after something you are told to do. */
const TOLD = /^(Give|Chase|Stay|Don’t|Pack|Build|Close|Put|Send|Double|Make|Trap|Let) /, ORDER = /, and (hope|pray|make) /;
export function stopCost(d: keyof typeof DO, at: PlayerSpan, by: PlayerSpan, next: PlayerSpan, gets: Gets, said: Said): string {
  const way = oneOf(DO[d], at.id, said), ends = TOLD.test(way) ? COST[gets] : COST[gets].filter((l) => !ORDER.test(l));
  return put(oneOf(ends, at.id + next.id, said), { do: put(way, { by: nameOf(by) }), n: nameOf(next) });
}
const GETS: Record<Gets, string[]> = {
  threes: ['{n} gets open threes.', '{n} is left alone at the arc.', 'Hope that {n} misses from out there.'],
  rim: ['{n} has more room at the rim.', '{n} gets a free road to the rim.'],
  shots: ['{n} gets his shots instead.', 'Then {n} has to beat you.', 'The ball goes to {n}.'],
};
export const whoGets = (next: PlayerSpan, gets: Gets, said: Said) => put(oneOf(GETS[gets], next.id, said), { n: nameOf(next) });

const PLAY: Record<'pick' | 'iso' | 'inside' | 'threes' | 'hunt', string[]> = {
  pick: ['{ball} and {roll} drag him out, play after play.', 'Pick and roll, {ball} and {roll}, until he begs for a break.', '{roll} sets the screen, {ball} comes off it, and he has to choose.', 'Run {ball} and {roll} at him all night.'],
  iso: ['Clear the side for {n}.', 'Give {n} the ball and get out of the way.', '{n} gets him alone.'],
  inside: ['Feed {n} until they send help.', 'Throw it in to {n}, every time.', 'Low post, {n}, again and again.'],
  threes: ['Let it fly over him.', 'Shoot right over him, all night.', 'Green light out there for everybody.'],
  hunt: ['{n} gets him every time down.', 'Send {n} at him, again and again.', 'Wherever he hides, {n} finds him.', '{n} against him, all night.'],
};
const LESS = ['{m} gets fewer shots.', '{m} has to wait.', '{m} stands there and watches.', '{m} won’t like it.', 'Less of the ball for {m}.'];
/** Threes have a price of their own. */
export const DRY = 'If the shots don’t fall, there is nothing else.';
/** Who gets the ball less for it; nobody in particular if it is hardly less. */
export const whoWaits = (m: PlayerSpan | undefined, said: Said) => (m ? put(oneOf(LESS, m.id, said), { m: nameOf(m) }) : 'The others mostly watch.');
export function goCost(way: keyof typeof PLAY, d: PlayerSpan, n: PlayerSpan, pair: [ball: PlayerSpan, roll: PlayerSpan], waits: string, said: Said): string {
  return `${put(oneOf(PLAY[way], d.id + n.id, said), { n: nameOf(n), ball: nameOf(pair[0]), roll: nameOf(pair[1]) })} ${way === 'threes' ? DRY : waits}`;
}

/* ------------------------------ in a time-out ------------------------------ */
const STOP = {
  /** Play on. */
  ahead: ['It works. Don’t touch anything.', 'They have no answer yet. Let them look for one.', 'Why change a thing. Water, towel, back out there.', 'You are winning. Leave it alone.'],
  behind: ['Same plan. Those shots have to fall at some point.', 'It hasn’t worked. Yet.', 'Nobody panics. It’s the plan you believed in.', 'Trust it a little longer.'],
  level: ['Nobody blinks first. Neither do you.', 'It’s a fight, and your plan is still standing.', 'Same plan. Somebody will crack, and it won’t be you.'],
  close: ['You got here with it. Trust it.', 'No tricks now. Your plan against his.', 'They know what’s coming. Let them try to stop it.', 'Two minutes, same plan, strong nerves.'],
  hot: ['Nobody stays this hot.', 'Let him shoot. His arm gets tired, too.', 'Sooner or later one of those hits the rim.', 'He can’t beat five men alone. Somebody told him that he can.'],
  cold: ['Shooters keep shooting.', 'The next one is good. He knows it.', 'He has missed before, and he always came back.'],
  run: ['Breathe. Every run ends.', 'They had their fun. Now it’s your turn.', 'One basket, and the gym goes quiet.', 'Everybody has a bad two minutes. Those were yours.'],
  /** A star with too many fouls. */
  sit: ['{on} comes in, and you still have {n} when it gets hot.', '{on} gets his minutes. {n} sulks on the bench and comes back for the end.', 'He’ll hate it. {on} plays, and {n} is fresh for the end.'],
  quiet: ['{easy} hardly ever shoots. But {other} gets {his} and a long night.', 'A quiet corner for him. {other} is the one who has to run after {his}.'],
  less: ['{easy} sees the ball less than {his}. But {other} gets {his} and a long night.', 'A little less work than {his}. That one goes to {other} now.'],
  leave: ['{left}, and he watches the rest from the bench.', '{left}, and his night is over.', 'You need him out there. {left}, and he is gone.'],
  /** Plays. */
  alone: ['{d} has to deal with him alone.', 'Everybody else gets out of the way, and {d} has a problem.', 'One on one with {d}, no help coming.'],
  pair: ['{ball} and {roll}, until they crack.', '{roll} sets it, {ball} comes off it, and somebody has to choose.', '{ball} and {roll}, again and again, until they get it wrong.'],
  low: ['Feed {n} until they send help.', '{n} on the block, every time down.', 'Get it to {n} down low and watch.'],
  deep: ['{n} first, and no second thoughts.', '{n} gets the green light, and so does everybody else.'],
  /** The last shot, theirs. */
  hisHot: ['Everything he throws up goes in tonight.', 'He can’t miss tonight. He knows it, and so do you.', 'The hand is on fire. Put some water on it.'],
  hisMost: ['Nobody has more for them tonight. He wants this one.', 'The ball has gone to him all night. Why not now.'],
  hisBest: ['Their best man. He wants this one.', 'The one they all look at when it gets late.'],
  hisOther: ['Forget him here, and you’ll remember him for years.', 'Everybody looks the other way. He is standing there, all alone.', 'The one you’ll be asked about after the game.'],
  /** The last shot, yours. */
  myHot: ['The whole building knows it’s him. They may send two.', 'He can’t miss tonight, and they know it. They may send two.'],
  myBest: ['Your best man. They know that, too.', 'Moments like this are what you drafted him for. They know it, too.'],
  myOther: ['Nobody thinks of him. That’s the idea.', 'They’ll be looking at somebody else. He won’t mind.', 'A surprise. If it goes in, you’re a genius.'],
} as const;
/** One line for this moment of this game. */
export const inStop = (what: keyof typeof STOP, seed: string, names: Record<string, string> = {}, said?: Said): string => put(oneOf(STOP[what], what + seed, said), names);
