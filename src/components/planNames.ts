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
  ({ man: 'They play man to man, and nobody helps', paint: 'They pack the paint', threes: 'They stay on your shooters', breaks: 'They get back before you can run', switch: 'They switch every screen', drop: 'Their big man stays under the basket', zone23: 'They play a 2-3 zone', zone32: 'They play a 3-2 zone', zone131: 'They play a 1-3-1 zone', trap: `They double ${of(men, p.stop)}`, scramble: 'They double everybody and scramble', box: `They play box and one on ${of(men, p.stop)}`, triangle: `They play triangle and two on ${of(men, p.stop)} and ${of(men, p.also)}`, leave: `They leave ${of(men, p.stop)} open`, hack: `They foul ${of(men, p.stop)} on purpose` })[p.defense];
export const attackSeen = (p: Plan, men: Men): string =>
  ({ hunt: p.hunt === RIM ? 'They go at the rim every time' : p.hunt === OPEN ? 'They look for the man you leave' : `They go at ${of(men, p.hunt)}`, iso: `They clear out for ${of(men, p.star)}`, pick: `${of(men, p.star)} and ${of(men, p.roll)} run pick and roll`, move: 'They move the ball until somebody is free', inside: 'They go inside every time', threes: 'They let it fly from three', glass: 'They go after every miss' })[p.attack];
export const tempoSeen = (p: Plan): string => (p.tempo === 'push' ? 'They run whenever they can' : p.tempo ? 'They slow the game down' : 'They play at the usual pace again');
/** What he does between two games of a series: after one he won, and after one he lost. */
export const REACTS: Record<Temper, [won: string, lost: string]> = {
  stubborn: ['He plays the same again', 'He changes one thing, if anything'],
  calm: ['He changes little', 'He changes what did not work'],
  restless: ['He still changes something', 'He changes almost everything'],
};
/** What their coach always does, in the report. */
export const COACH: { defense: Record<DefenseFocus, string>; attack: Record<AttackFocus, string>; tempo: Record<Tempo, string>; temper: Record<Temper, string> } = {
  defense: { man: 'Man to man, nobody helps', paint: 'Everybody in the paint', threes: 'Nobody leaves a shooter', breaks: 'Gets back before you run', switch: 'Switches every screen', drop: 'Keeps the big man under the basket', zone23: 'Plays a 2-3 zone', zone32: 'Plays a 3-2 zone', zone131: 'Plays a 1-3-1 zone', trap: 'Doubles whoever brings the ball', scramble: 'Doubles everybody', box: 'Box and one on your best scorer', triangle: 'Triangle and two on your best two', leave: 'Leaves your worst shooter open', hack: 'Fouls your worst free throw shooter' },
  attack: { hunt: 'Goes at your weakest defender', iso: 'The star, one on one', pick: 'Pick and roll', move: 'Moves the ball around', inside: 'Goes inside', threes: 'Shoots threes', glass: 'Sends everybody to the glass' },
  tempo: { slow: 'Slows the game down', push: 'Runs on every rebound' },
  temper: { stubborn: 'Sticks with the plan for long', calm: 'Changes what does not work', restless: 'Changes something almost every time' },
};
