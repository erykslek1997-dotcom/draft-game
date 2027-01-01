import type { LiveGameResult } from '../engine/liveGame';
import { happened, type Happened, type Kind } from './highlights';

/** The commentator's line when the ball goes in, short enough for the strip under the court. {N} is the man who does it, {B} the one it is
 * done to, {V} the one who stood in front of him and could do nothing. Only what the moment itself says: nothing made up. */
const LINES: Record<Exclude<Kind, 'ft'> | 'brkDunk' | 'brkLayup', string[]> = {
  three: ['{N} from deep. Splash', '{N} buries the three', '{N} drills it in the face of {V}', 'Three. {N} doesn’t even look', '{V} was there. {N} didn’t care. Three', '{N} lets it fly. Three', 'Nothing but net. {N}, three', '{N} shoots it right over {V}. Three'],
  corner: ['{N} from the corner. Three', 'They forgot the corner. {N} didn’t', '{N} buries it from the corner', '{V} gets to the corner too late. {N}, three'],
  mid: ['{N} hits it right over {V}', '{N} rises up. Good', 'Nothing but net. {N}', '{N} leaves {V} standing there', 'Silk. {N}', '{V} did everything right. {N} scores', '{N} stops, pops, scores'],
  hook: ['{N} with the hook. Good', '{N} drops it in over {V}', 'The hook. {N}, soft as butter'],
  floater: ['{N} floats it over everybody', '{N} floats it over {V}', 'Up high and in. {N}'],
  layup: ['{N} lays it in', '{N} goes right by {V}', '{N} gets to the rim and scores', '{N} walks past {V} and lays it in', '{N}, off the glass. Good', '{N} slips by everybody'],
  dunk: ['{N} throws it down', '{N} dunks it on {V}', '{N} tries to break the rim', 'Poor {V}. {N} throws it down', '{N} hammers it home', 'Hide the kids. {N} dunks it', 'Somebody help {V}. {N} dunks it'],
  lob: ['{N} catches the lob. Goodnight', 'Up top to {N}. Boom', '{N} picks it out of the sky'],
  brkDunk: ['{N} is all alone. Boom', '{N} runs and throws it down', 'Nobody catches {N}'],
  brkLayup: ['{N} beats them all down the floor', '{N} is gone. Two', 'Nobody is back. {N} scores'],
  putback: ['{N} cleans up the mess', '{N} puts it right back in', 'Nobody boxed out {N}', 'Second chance, and {N} eats'],
  block: ['{N} swats {B}', 'Get that out of here. {N}', '{N} sends {B} home', '{N} says no to {B}', '{B} tried it, and {N} got all of it'],
  steal: ['{N} robs {B}', '{N} picks {B}’s pocket', '{B} never saw {N} coming', '{N} takes it and runs', '{N} says thank you to {B}'],
  miss3: ['{N} from deep. No good', '{N} bricks the three', '{N} gets nothing but iron'],
  miss2: ['{N} can’t buy a bucket', '{N} misses', '{N} can’t get it to fall'],
};

export function callOf(game: LiveGameResult, i: number, short: readonly [string, string], names: readonly [string[], string[]]): string {
  const w = happened(game, i);
  if (!w) return '';
  const stopped = w.kind === 'block' || w.kind === 'steal';
  const off = names[w.side][w.by];
  if (w.kind === 'ft') return `${off} ${['bricks both of them.', 'makes one of two.', 'makes them both.'][w.made]}`;
  const hero = stopped ? names[1 - w.side][w.stop!] : off;
  const key = w.brk && w.kind === 'dunk' ? 'brkDunk' : w.brk && w.kind === 'layup' ? 'brkLayup' : w.kind;
  // who stood in front of him: the play knows it when a plan is on, and on the break there was nobody
  const over = stopped || w.brk ? undefined : game.moments[i].over?.slice(-1)[0], victim = over && names[1 - w.side][over[0]];
  const l = LINES[key].filter((x) => victim || !x.includes('{V}'));
  const line = `${l[(i * 7 + hero.length) % l.length].replace('{N}', hero).replace('{B}', off).replace('{V}', victim ?? '')}.`;
  return [line, ...more(game, w, short)].slice(0, 2).join(' ');
}

/** What the basket did besides counting; at most one of these is said. */
function more(game: LiveGameResult, w: Happened, short: readonly [string, string]): string[] {
  if (!w.pts) return [];
  const m = game.moments[w.i];
  const b = game.moments[w.i - 1]?.score ?? [0, 0];
  const before = b[w.side] - b[1 - w.side];
  const after = m.score[w.side] - m.score[1 - w.side];
  const team = short[w.side];
  const buzzer = /buzzer/.test(m.play?.text ?? '');
  const shot = w.kind === 'three' || w.kind === 'corner' ? 3 : 2;
  return [
    ...(buzzer ? ['At the buzzer.'] : []),
    ...(m.quarter >= 3 && before < 0 && after === 0 ? ['Tie game.'] : []),
    ...(m.quarter >= 3 && before <= 0 && after > 0 ? [`${team} ${/s$|^You$/.test(team) ? 'lead' : 'leads'}.`] : []),
    ...(w.pts > shot ? ['And one.'] : []),
  ];
}
