import type { PlayerSpan } from '../data/schema';
import { nicknameFor, surnameOf } from '../data/nicknames';
import { OPEN, RIM, type AttackFocus, type DefenseFocus, type Tempo } from '../engine/liveGame';
import type { Temper } from '../engine/planCoach';
import type { Plan } from '../engine/planTargets';

/** The choices of the match with a plan by name, and as a coach would say them. */
/** As the plays call him: Kareem, SGA, Shaq. */
export const nameOf = (p: PlayerSpan) => nicknameFor(p.playerName) ?? surnameOf(p.playerName);
export type Men = Map<string, PlayerSpan>;

/** The settings, what man to man may take away on top of guarding everybody, and the three zones. A box and one with two stars is a triangle and two. */
export const SETS = ['man', 'zone', 'trap', 'scramble', 'box', 'leave', 'hack'] as const;
export const MAN = ['man', 'paint', 'threes', 'breaks', 'switch', 'drop'] as const;
export const ZONES = ['zone23', 'zone32', 'zone131'] as const;
/** Which setting a defense belongs to. */
export const setOf = (d?: DefenseFocus): (typeof SETS)[number] | undefined => (!d ? undefined : (MAN as readonly string[]).includes(d) ? 'man' : (ZONES as readonly string[]).includes(d) ? 'zone' : d === 'triangle' ? 'box' : (d as (typeof SETS)[number]));
export const DEFENSE_NAME: Record<(typeof SETS)[number], string> = { man: 'Man to man', zone: 'Zone', trap: 'Double a man', scramble: 'Scramble', box: 'Box and one', leave: 'Leave him open', hack: 'Hack-a-Shaq' };
export const TWO_STARS = 'Triangle and two';
export const ZONE_NAME: Record<(typeof ZONES)[number], string> = { zone23: '2-3', zone32: '3-2', zone131: '1-3-1' };
export const TAKES_NAME: Record<(typeof MAN)[number], string> = { man: 'Nobody helps', paint: 'Help in the paint', threes: 'Stay on shooters', breaks: 'Get back first', switch: 'Switch screens', drop: 'Drop the big' };
/** One defense in two or three words: on a tab, and in a season's style. */
export const defenseName = (d: DefenseFocus): string => {
  const set = setOf(d)!;
  return set === 'man' && d !== 'man' ? TAKES_NAME[d as keyof typeof TAKES_NAME] : set === 'zone' ? `${ZONE_NAME[d as keyof typeof ZONE_NAME]} zone` : d === 'triangle' ? TWO_STARS : DEFENSE_NAME[set];
};
export const ATTACK_NAME: Record<AttackFocus, string> = { hunt: 'Hunt the weak spot', iso: 'Iso ball', pick: 'Pick and roll', move: 'Move the ball', inside: 'Go inside', threes: 'Shoot threes', glass: 'Second shots' };
export const TEMPO_NAME = { slow: 'Slow it down', usual: 'Usual pace', push: 'Push the ball' } as const;

const of = (men: Men, id?: string) => {
  const p = id ? men.get(id) : undefined;
  return p ? nameOf(p) : 'their man';
};
/** Your defense and your attack, as in "you ...". */
export const defendsHow = (p: Plan, men: Men): string =>
  ({ man: 'play man to man', paint: 'close the paint', threes: 'stay on the shooters', breaks: 'get back first', switch: 'switch every screen', drop: 'keep the big man back', zone23: 'play a 2-3 zone', zone32: 'play a 3-2 zone', zone131: 'play a 1-3-1 zone', trap: `double ${of(men, p.stop)}`, scramble: 'scramble', box: `play box and one on ${of(men, p.stop)}`, triangle: `play triangle and two on ${of(men, p.stop)} and ${of(men, p.also)}`, leave: `leave ${of(men, p.stop)} open`, hack: `foul ${of(men, p.stop)} on purpose` })[p.defense];
export const attacksHow = (p: Plan, men: Men): string =>
  ({ hunt: p.hunt === RIM ? 'go at the rim' : p.hunt === OPEN ? 'look for the open man' : `go at ${of(men, p.hunt)}`, iso: `clear out for ${of(men, p.star)}`, pick: `run pick and roll with ${of(men, p.star)} and ${of(men, p.roll)}`, move: 'move the ball', inside: 'go inside', threes: 'shoot threes', glass: 'go for second shots' })[p.attack] + (p.tempo ? { slow: ', slowly', push: ', and run' }[p.tempo] : '');
export const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
/** What they do, once you can see it. */
export const defenseSeen = (p: Plan, men: Men): string =>
  ({ man: 'Man to man, and everybody is on his own', paint: 'They’ve parked all five under the basket', threes: 'They’re glued to your shooters', breaks: 'They’re back before you can even run', switch: 'They switch every screen you set', drop: 'Their big man won’t leave the basket', zone23: 'It’s a 2-3 zone. The lane is closed', zone32: 'It’s a 3-2 zone, all arms at the arc', zone131: 'It’s a 1-3-1 zone, a trap at every corner', trap: `Two men jump at ${of(men, p.stop)} every time`, scramble: 'They double everybody and run like mad', box: `Box and one, and ${of(men, p.stop)} has a new shadow`, triangle: `They shadow ${of(men, p.stop)} and ${of(men, p.also)}, both of them`, leave: `They don’t even look at ${of(men, p.stop)}`, hack: `They foul ${of(men, p.stop)} on purpose` })[p.defense];
export const attackSeen = (p: Plan, men: Men): string =>
  ({ hunt: p.hunt === RIM ? 'They go at the rim every single time' : p.hunt === OPEN ? 'They keep finding the man you leave' : `They’ve found ${of(men, p.hunt)}, and they won’t stop`, iso: `Everybody clears out for ${of(men, p.star)}`, pick: `${of(men, p.star)} and ${of(men, p.roll)}, pick and roll, all night`, move: 'The ball never stops moving', inside: 'They feed the big man again and again', threes: 'They let it fly from everywhere', glass: 'They send everybody after every miss' })[p.attack];
export const tempoSeen = (p: Plan): string => (p.tempo === 'push' ? 'They run at every chance' : p.tempo ? 'They walk the ball up and kill the clock' : 'They’re back to the usual pace');
/** What he does between two games of a series: after one he won, and after one he lost. */
export const REACTS: Record<Temper, [won: string, lost: string]> = {
  stubborn: ['He won, so he does it all again', 'Too proud to change more than one thing'],
  calm: ['A small change here and there', 'He throws out what didn’t work'],
  restless: ['He won, and he still can’t sit still', 'He tears it all up and starts over'],
};
/** What their coach always does, in the report. */
export const COACH: { defense: Record<DefenseFocus, string>; attack: Record<AttackFocus, string>; tempo: Record<Tempo, string>; temper: Record<Temper, string> } = {
  defense: { man: 'Man to man, nobody helps', paint: 'All five in the paint', threes: 'Glued to your shooters', breaks: 'Back before you can run', switch: 'Switches every screen', drop: 'The big man stays home', zone23: 'A 2-3 zone', zone32: 'A 3-2 zone', zone131: 'A 1-3-1 zone', trap: 'Two men on whoever brings the ball', scramble: 'Doubles everybody', box: 'A shadow for your best scorer', triangle: 'A shadow for each of your best two', leave: 'Dares your worst shooter to shoot', hack: 'Fouls your worst free throw shooter' },
  attack: { hunt: 'Picks on your weakest defender', iso: 'Ball to the star, everybody else away', pick: 'Pick and roll, all night', move: 'The ball never stops', inside: 'Ball inside, every time', threes: 'Bombs away from three', glass: 'Everybody to the glass' },
  tempo: { slow: 'Walks the ball up', push: 'Runs on every rebound' },
  temper: { stubborn: 'Goes down with his plan', calm: 'Changes what doesn’t work', restless: 'Can’t sit still, always changes something' },
};
