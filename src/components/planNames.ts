import type { PlayerSpan } from '../data/schema';
import { nicknameFor, surnameOf } from '../data/nicknames';
import { OPEN, RIM, type AttackFocus, type DefenseFocus } from '../engine/liveGame';
import type { Temper } from '../engine/planCoach';
import type { Plan } from '../engine/planTargets';

/** The choices of the match with a plan by name, and as a coach would say them. */
/** As the plays call him: Kareem, SGA, Shaq. */
export const nameOf = (p: PlayerSpan) => nicknameFor(p.playerName) ?? surnameOf(p.playerName);
export type Men = Map<string, PlayerSpan>;

/** The settings, and what man to man may take away on top of guarding everybody. */
export const SETS = ['man', 'trap', 'scramble', 'box', 'triangle', 'leave', 'hack'] as const;
export const MAN = ['man', 'paint', 'threes', 'breaks'] as const;
/** Which setting a defense belongs to. */
export const setOf = (d?: DefenseFocus): (typeof SETS)[number] | undefined => (d && (MAN as readonly string[]).includes(d) ? 'man' : (d as (typeof SETS)[number] | undefined));
export const DEFENSE_NAME: Record<(typeof SETS)[number], string> = { man: 'Man to man', trap: 'Trap the ball', scramble: 'Scramble', box: 'Box and one', triangle: 'Triangle and two', leave: 'Leave him open', hack: 'Hack-a-Shaq' };
export const TAKES_NAME: Record<(typeof MAN)[number], string> = { man: 'Nobody helps', paint: 'Help in the paint', threes: 'Stay on shooters', breaks: 'Get back first' };
export const ATTACK_NAME: Record<AttackFocus, string> = { hunt: 'Hunt the weak spot', iso: 'Iso ball', pick: 'Pick and roll', move: 'Move the ball', inside: 'Go inside', threes: 'Shoot threes', glass: 'Second shots', fast: 'Run' };

const of = (men: Men, id?: string) => {
  const p = id ? men.get(id) : undefined;
  return p ? nameOf(p) : 'their man';
};
/** Your defense and your attack, as in "you ...". */
export const defendsHow = (p: Plan, men: Men): string =>
  ({ man: 'play man to man', paint: 'close the paint', threes: 'stay on the shooters', breaks: 'get back first', trap: 'trap the ball', scramble: 'scramble', box: `play box and one on ${of(men, p.stop)}`, triangle: `play triangle and two on ${of(men, p.stop)} and ${of(men, p.also)}`, leave: `leave ${of(men, p.stop)} open`, hack: `foul ${of(men, p.stop)} on purpose` })[p.defense];
export const attacksHow = (p: Plan, men: Men): string =>
  ({ hunt: p.hunt === RIM ? 'go at the rim' : p.hunt === OPEN ? 'look for the open man' : `go at ${of(men, p.hunt)}`, iso: `clear out for ${of(men, p.star)}`, pick: `run pick and roll with ${of(men, p.star)} and ${of(men, p.roll)}`, move: 'move the ball', inside: 'go inside', threes: 'shoot threes', glass: 'go for second shots', fast: 'run' })[p.attack];
export const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
/** What they do, once you can see it. */
export const defenseSeen = (p: Plan, men: Men): string =>
  ({ man: 'They play man to man, and nobody helps', paint: 'They pack the paint', threes: 'They stay on your shooters', breaks: 'They get back before you can run', trap: 'They trap whoever brings the ball', scramble: 'They double everybody and scramble', box: `They play box and one on ${of(men, p.stop)}`, triangle: `They play triangle and two on ${of(men, p.stop)} and ${of(men, p.also)}`, leave: `They leave ${of(men, p.stop)} open`, hack: `They foul ${of(men, p.stop)} on purpose` })[p.defense];
export const attackSeen = (p: Plan, men: Men): string =>
  ({ hunt: p.hunt === RIM ? 'They go at the rim every time' : p.hunt === OPEN ? 'They look for the man you leave' : `They go at ${of(men, p.hunt)}`, iso: `They clear out for ${of(men, p.star)}`, pick: `${of(men, p.star)} and ${of(men, p.roll)} run pick and roll`, move: 'They move the ball until somebody is free', inside: 'They go inside every time', threes: 'They let it fly from three', glass: 'They go after every miss', fast: 'They run whenever they can' })[p.attack];
/** What their coach always does, in the report. */
export const COACH: { defense: Record<DefenseFocus, string>; attack: Record<AttackFocus, string>; temper: Record<Temper, string> } = {
  defense: { man: 'Man to man, nobody helps', paint: 'Everybody in the paint', threes: 'Nobody leaves a shooter', breaks: 'Gets back before you run', trap: 'Traps whoever brings the ball', scramble: 'Doubles everybody', box: 'Box and one on your best scorer', triangle: 'Triangle and two on your best two', leave: 'Leaves your worst shooter open', hack: 'Fouls your worst free throw shooter' },
  attack: { hunt: 'Goes at your weakest defender', iso: 'The star, one on one', pick: 'Pick and roll', move: 'Moves the ball around', inside: 'Goes inside', threes: 'Shoots threes', glass: 'Sends everybody to the glass', fast: 'Runs' },
  temper: { stubborn: 'Sticks with the plan for long', calm: 'Changes what does not work', restless: 'Changes something almost every time' },
};
/** And what it looks like from your bench. */
export const COACH_SAYS: typeof COACH = {
  defense: { man: 'You get your man one on one, and nobody comes to help him.', paint: 'The lane is full, and your shooters are free.', threes: 'Your shooters are covered, and the lane is open.', breaks: 'You get nothing easy on the run.', trap: 'Two men are on the ball, so somebody else is free.', scramble: 'Two men run at whoever has the ball. Quick passes find the free one.', box: 'One man follows him all night. The other four stand in a zone.', triangle: 'Two of yours are followed all night. The other three have room.', leave: 'That man has all the time he wants, and the lane is full.', hack: 'He goes to the line again and again.' },
  attack: { hunt: 'The man he guards gets the ball every time.', iso: 'The other four clear out and watch.', pick: 'Two of them run it until you stop it.', move: 'Nobody holds the ball, and everybody shoots.', inside: 'Most of their shots come at the rim.', threes: 'Most of their shots come from far out.', glass: 'All of them go after a miss, and nobody is back.', fast: 'They go after every miss of yours.' },
  temper: { stubborn: 'You will see the same thing for a while.', calm: 'What works stays. The rest goes.', restless: 'It will look different after most time-outs.' },
};
