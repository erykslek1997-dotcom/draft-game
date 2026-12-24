import type { LiveGameResult } from '../engine/liveGame';
import { happened, type Happened, type Kind } from './highlights';

/** The commentator's line when the ball goes in, short enough for the strip under the court. {N} is the
 * man who does it, {B} the one it is done to. Only what the moment itself says: nothing made up. */
const LINES: Record<Exclude<Kind, 'ft'> | 'brkDunk' | 'brkLayup', string[]> = {
  three: ['{N} from deep. Splash!', '{N} for three!', '{N} drills the three!', 'Three ball. {N}!'],
  corner: ['{N}, corner three. Yes!', 'From the corner, {N}!', '{N} buries it from the corner!'],
  mid: ['{N} knocks it down!', '{N} from mid-range. Good!', 'Nothing but net. {N}!'],
  hook: ['{N} with the hook!', 'The hook. {N}, soft touch!'],
  floater: ['{N} floats it in!', 'Up high. {N}, good!'],
  layup: ['{N} lays it in!', '{N} finishes at the rim!', '{N}, off the glass. Good!'],
  dunk: ['{N} throws it down!', '{N} slams it home!', '{N} hammers it!', 'Look out below. {N}!'],
  lob: ['{N} goes up and gets it!', 'Up top. {N}!'],
  brkDunk: ['{N} finishes the break!', '{N} runs and slams it!', 'Nobody catches {N}!'],
  brkLayup: ['{N} beats them down the floor!', '{N} finishes the break!'],
  putback: ['{N} cleans it up!', '{N} puts it back!', 'Second chance. {N}!'],
  block: ['{N} says no!', '{N} blocks {B}!', 'Not in here. {N}!', '{N} gets all of it!'],
  steal: ['{N} steals it!', '{N} takes it from {B}!', '{N} reads it all the way!'],
  miss3: ['{N} misses the three!', '{N} from deep. No good!'],
  miss2: ['{N} misses!', '{N}, no good!'],
};

export function callOf(game: LiveGameResult, i: number, short: readonly [string, string], mask: (name: string) => string = (n) => n): string {
  const w = happened(game, i);
  if (!w) return '';
  const stopped = w.kind === 'block' || w.kind === 'steal';
  const off = mask(game.labels[w.side][w.by]);
  if (w.kind === 'ft') return `${off} ${['misses both.', 'makes one of two.', 'makes them both.'][w.made]}`;
  const hero = stopped ? mask(game.labels[1 - w.side][w.stop!]) : off;
  const key = w.brk && w.kind === 'dunk' ? 'brkDunk' : w.brk && w.kind === 'layup' ? 'brkLayup' : w.kind;
  const l = LINES[key];
  const line = l[(i * 7 + hero.length) % l.length].replace('{N}', hero).replace('{B}', off);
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
    ...(buzzer ? ['At the buzzer!'] : []),
    ...(m.quarter >= 3 && before < 0 && after === 0 ? ['Tie game!'] : []),
    ...(m.quarter >= 3 && before <= 0 && after > 0 ? [`${team} ${/s$|^You$/.test(team) ? 'lead' : 'leads'}!`] : []),
    ...(w.pts > shot ? ['And one!'] : []),
  ];
}
