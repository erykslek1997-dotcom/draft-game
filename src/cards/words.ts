import type { Act, Answer, CardId, Ending, Game, Man, Shot, StopId, Trick } from '../engine/possession';

/** Everything the card game says. */
export const ACT: Record<CardId, { name: string; line: (m: string, ball: string) => string }> = {
  screen: { name: 'Screen', line: (m, b) => `${m} screens for ${b}` },
  drive: { name: 'Drive', line: (m) => `${m} goes at the rim` },
  post: { name: 'Post up', line: (m) => `${m} calls for it inside` },
  off: { name: 'Off screen', line: (m) => `${m} runs off a screen` },
  cut: { name: 'Cut', line: (m) => `${m} cuts to the rim` },
  hand: { name: 'Hand-off', line: (m, b) => `${m} hands it to ${b}` },
  iso: { name: 'Isolation', line: (m) => `${m} one on one, everybody else clears out` },
  slip: { name: 'Slip', line: (m) => `${m} fakes the screen and dives to the rim` },
  fake: { name: 'Pump fake', line: (m) => `${m} shows the shot and lets him fly by` },
  spin: { name: 'Spin', line: (m) => `${m} starts one way and spins back` },
};
/** What a trick is a trick on. */
export const FOOLS: Record<Trick, string> = { slip: 'screens and hand-offs', fake: 'shooters coming off screens', spin: 'drives and post-ups' };
export const ANSWER: Record<Answer, { name: string; he: string; you: string }> = {
  switch: { name: 'Switch', he: 'They switch it', you: 'You switch it' },
  drop: { name: 'Drop', he: 'His big man drops back', you: 'Your big man drops back' },
  trap: { name: 'Trap', he: 'Two men on the ball', you: 'You send two at the ball' },
  help: { name: 'Help', he: 'Help comes over', you: 'You send help' },
  stay: { name: 'Stay home', he: 'Nobody helps', you: 'Nobody helps' },
  wall: { name: 'Wall up', he: 'They wall up the rim', you: 'You wall up the rim' },
  double: { name: 'Double', he: 'Here comes the double', you: 'You double him' },
  single: { name: 'One on one', he: 'He gets him one on one', you: 'You play him one on one' },
  front: { name: 'Front him', he: 'They front him', you: 'You front him' },
  chase: { name: 'Chase', he: 'His man chases over the top', you: 'You chase over the top' },
  under: { name: 'Go under', he: 'His man ducks under', you: 'You duck under' },
  jump: { name: 'Switch', he: 'They switch it', you: 'You switch it' },
  asleep: { name: 'Deny', he: 'They deny the pass', you: 'You deny the pass' },
  tag: { name: 'Tag', he: 'Somebody tags the cutter', you: 'You tag the cutter' },
  sag: { name: 'Sag off', he: 'They sag off the ball', you: 'You sag off the ball' },
  shade: { name: 'Shade', he: 'The next man shades over', you: 'You shade over' },
  alone: { name: 'One on one', he: 'He gets him one on one', you: 'You play him one on one' },
  reach: { name: 'Reach', he: 'He reaches for it', you: 'You reach for it' },
};
/** What an answer leaves, said of the man who gets it. */
export const LEAVES: Record<string, string> = {
  'Mismatch inside': 'inside on a small man', 'Past the big man': 'past the big man', 'Pull-up': 'pulls up off the screen', 'Pick and pop': 'pops out, alone', 'Pick and roll': 'rolls to the rim, alone',
  'Drive and kick': 'alone outside', 'All the way': 'all the way to the rim', 'Dump-off': 'under the rim, alone', 'Inside out': 'alone outside', 'Post up': 'backs his man down', 'High-low': 'behind his man, a lob away',
  Curl: 'curls inside', 'Catch and shoot': 'catches and shoots', 'Slip to the rim': 'slips to the rim', 'Back door': 'back door', 'Skip pass': 'alone on the far side', 'Room to shoot': 'has room to shoot',
  'Around the corner': 'turns the corner', 'Hand-off': 'shoots behind the hand-off', 'Roll on the small man': 'rolls on a small man', 'One more pass': 'one pass away, alone', 'Step-back': 'steps back', 'Blow-by': 'blows by him',
};
export const ALBUM = ['Pick and roll', 'Pick and pop', 'Pull-up', 'Mismatch inside', 'Past the big man', 'Slip the screen', 'Drive and kick', 'All the way', 'Dump-off', 'Spin move', 'Inside out', 'Post up', 'High-low', 'Curl', 'Catch and shoot', 'Slip to the rim', 'Pump fake', 'Back door', 'Skip pass', 'Room to shoot', 'Around the corner', 'Hand-off', 'Roll on the small man', 'One more pass', 'Step-back', 'Blow-by', 'Beautiful game'];
export const STOP: Record<StopId, { name: string }> = { wall: { name: 'Protect the rim' }, lock: { name: 'Lock him up' }, fly: { name: 'Fly at him' }, steal: { name: 'Jump the pass' }, charge: { name: 'Take the charge' } };
export const QUARTERS = ['1st quarter', '2nd quarter', '3rd quarter', 'Last minutes'];
export const quarterName = (q: number): string => QUARTERS[q] ?? 'Overtime';
export const pct = (x: number): string => `${Math.round(x * 100)}%`;
export const letterFor = (m: Man, s: Shot): [string, string] => (s.kind === 'three' || s.kind === 'mid' ? ['Shooting', m.letters.shot] : ['Offense', m.letters.inside]);
/** How set the defense is after so many moves. */
export const SET = ['Set', 'Moving', 'Scrambling', 'All over the place'];

/** What came of it, in one line. */
export function told(g: Game, e: Ending): string {
  const off = e.side ? g.setup.him : g.setup.you, def = e.side ? g.setup.you : g.setup.him, n = (i: number) => off[i].name, d = (i: number) => def[i].name;
  const s = e.shot;
  if (e.steal !== undefined) return e.stop === 'steal' ? `${d(e.steal)} jumps the pass` : `${d(e.steal)} steals it`;
  if (e.charge !== undefined) return `${d(e.charge)} takes the charge`;
  if (e.block !== undefined) return `${d(e.block)} blocks ${n(s!.man)}`;
  if (e.putback !== undefined) return `${n(s!.man)} misses, ${n(e.putback)} puts it back`;
  if (!e.good) return `${n(s!.man)} misses`;
  if (e.andOne) return e.extra ? `${n(s!.man)}, and one` : `${n(s!.man)} scores, misses the free throw`;
  return s!.pts === 3 ? `${n(s!.man)} for three` : `${n(s!.man)} scores`;
}
/** The points it set off, seen from your bench. */
export function runLine(e: Ending): string {
  const [a, b] = e.run;
  return a > b ? `Your run, ${a}–${b}` : a < b ? `His run, ${b}–${a}` : `Even, ${a}–${b}`;
}
export const isAct = (c: CardId): c is Act => c !== 'slip' && c !== 'fake' && c !== 'spin';
