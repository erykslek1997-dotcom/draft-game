import type { PlayerSpan } from '../data/schema';
import { franchiseByName } from '../data/franchises';
import { GMS } from '../data/gms';
import { COVER, legendOf, LOADED, MACHINE, ROAD, type Rule, type RunRival, type Twist } from '../engine/run';
import type { HisCall } from '../engine/runNight';
import { DICE, type CallId, type PlayId, type Stands } from '../engine/runPlays';
import type { Place, PlaceKind } from '../engine/runMap';
import { BARGAIN, BIG_CAPS, CLUBS, SALARY, SMALL_CAPS, type Reward, type RunState } from '../engine/runState';
import { list } from '../engine/run';
import { SLOT_NAME, phoneSlotForms } from '../night/ui';

/** Everything The Run says. */
export const rivalName = (team: string): string => GMS[franchiseByName(team)?.code ?? '']?.alias ?? MACHINE;
export const noThe = (name: string): string => name.replace(/^The /, '');
export const nameOf = (r: Pick<RunRival, 'team' | 'twist'>): string => (legendOf(r) ? `The ${legendOf(r)!.short}` : rivalName(r.team));
export const codeOf = (r: RunRival): string => (legendOf(r)?.short.split(' ').pop() ?? franchiseByName(r.team)?.code ?? 'MCH').slice(0, 3).toUpperCase();
export const surname = (p: PlayerSpan): string => p.playerName.split(' ').slice(1).join(' ') || p.playerName;
/** For a narrow place: the nickname or the shortest form that is still him. */
export const brief = (p: PlayerSpan): string => {
  const s = surname(p);
  return s.length <= 10 ? s : (phoneSlotForms(p.playerName).find((f) => f.length <= 10) ?? s);
};
export const signed = (v: number): string => `${v < 0 ? '−' : v ? '+' : ''}${Math.abs(Math.round(v * 10) / 10)}`;
export const capsWord = (n: number): string => (n === 1 ? '1 cap' : `${n} caps`);

export const TWIST: Record<Twist, { name: string; line: string }> = {
  road: { name: 'On his floor', line: `The crowd is worth ${ROAD} points to him.` },
  cover: { name: `Win by ${COVER}`, line: `Anything closer than ${COVER} points counts as a loss.` },
  hidden: { name: 'Face down', line: 'You see his five at tip-off, not before.' },
  loaded: { name: 'Big spender', line: `He drafted with ${LOADED} caps more.` },
  legends: { name: 'Out of the past', line: 'One of the great fives, as it played.' },
};
export const RULE: Record<Rule, { name: string; line: string }> = {
  nothree: { name: 'No threes', line: 'Nobody shoots threes tonight. The five that shoots better loses more.' },
  read: { name: 'Poker face', line: 'He gives nothing away before a quarter. All you have is his book.' },
  double: { name: 'Two on your star', line: 'Your best scorer sees two defenders all night. Four men who can pass take the sting out.' },
  legs: { name: 'Heavy legs', line: 'A quarter takes half as much energy again.' },
  salary: { name: 'Tight budget', line: `Your five may cost ${SALARY} caps less tonight.` },
};
export const PLACE: Record<PlaceKind, { name: string; line: string }> = {
  game: { name: 'Game', line: 'Win it and choose a reward.' },
  hard: { name: 'Hard game', line: 'There is a catch. Win it for 2 caps and a reward from the top shelf.' },
  market: { name: 'Market', line: 'Three coaches and four players for sale. Everything is paid out of your cap.' },
  camp: { name: 'Camp', line: 'Rest your men, send one back in time, or drill a play.' },
  event: { name: 'Unknown', line: 'Something happens. You can always walk on.' },
  boss: { name: 'Boss', line: 'Win it for 3 caps, a coach or the top shelf, and the next round.' },
};
export const placeTitle = (p: Place): string => (p.team && p.twist !== 'legends' ? rivalName(p.team) : p.kind === 'boss' ? 'A great five' : PLACE[p.kind].name);

export const hides = (r: RunRival): boolean => r.twist === 'hidden';
/** What he calls, short for a list and long for the quarter. */
export const CALL: Record<CallId, { name: string; short: string; line: string }> = {
  star: { name: 'Through his star', short: 'star', line: 'His best scorer gets the ball every time.' },
  rain: { name: 'Raining threes', short: 'threes', line: 'They shoot from everywhere.' },
  paint: { name: 'Pounding the paint', short: 'paint', line: 'Everything goes to the big men.' },
  press: { name: 'Full-court press', short: 'press', line: 'They chase the ball all over the floor.' },
  zone: { name: 'Zone', short: 'zone', line: 'Five men in the paint. Shoot over them.' },
  double: { name: 'Two on one', short: 'double', line: 'Your scorer sees two defenders. Somebody is open.' },
  glass: { name: 'Crashing the boards', short: 'boards', line: 'All five go for the rebound. Nobody gets back.' },
  run: { name: 'On the run', short: 'run', line: 'They push it on every trip, and leave the middle open.' },
};
/** What he does before the quarter, when you can catch him at it, and how often it is the truth. */
export const LOOK: Record<CallId, { name: string; line: string }> = {
  star: { name: 'his star', line: 'His best scorer is asking for the ball.' },
  rain: { name: 'threes', line: 'His shooters are spreading out.' },
  paint: { name: 'the paint', line: 'His big men are setting up under the rim.' },
  press: { name: 'the press', line: 'His guards are creeping up the floor.' },
  zone: { name: 'a zone', line: 'His five are dropping back.' },
  double: { name: 'two on one', line: 'Two of them keep looking at your scorer.' },
  glass: { name: 'the boards', line: 'All five are crowding the rim.' },
  run: { name: 'the run', line: 'They are leaning forward already.' },
};
export const TRUST: Record<number, string> = { 0.9: '9 times in 10', 0.6: '3 times in 5', 0.5: 'every other time', 0.4: '2 times in 5' };
export const callTitle = (c: HisCall): string => (c.id === 'star' ? `Through ${brief(c.you!)}` : c.id === 'double' ? `Two men on ${brief(c.him!)}` : CALL[c.id].name);
/** Your plays: the name on the card and what it does. */
export const PLAY: Record<PlayId, { name: string; line: string }> = {
  attack: { name: 'Run it through your star', line: 'Your best scorer against the man who guards him.' },
  lock: { name: 'Lock up his scorer', line: 'Your best defender on his best scorer.' },
  threes: { name: 'Let it fly', line: 'Your shooters against his guards.' },
  pass: { name: 'Move the ball', line: 'Your passers against his guards.' },
  glass: { name: 'Own the glass', line: 'Your rebounders against his.' },
  pack: { name: 'Pack the paint', line: 'Your whole defense against his big men.' },
  inside: { name: 'Pound it inside', line: 'Your two big men against his.' },
  press: { name: 'Full-court press', line: 'Your guards’ defense against his guards’ passing.' },
  run: { name: 'Seven seconds or less', line: 'Your guards’ passing against his big men.' },
  hot: { name: 'Feed the hot hand', line: 'Worth 1 for every 5 points your top scorer has tonight, 4 at most.' },
  mob: { name: 'Bench mob', line: 'Worth 1.5 for every man on the floor who didn’t start.' },
  again: { name: 'Run it back', line: 'Your last play once more.' },
  time: { name: 'Timeout', line: 'His call is worth nothing, and everybody gets 20 energy back.' },
  dice: { name: 'Trick play', line: `One time in two it is worth ${DICE.win}. The other time it costs ${DICE.lose}.` },
};
export const playTitle = (p: Stands & { id: PlayId }, before?: string): string =>
  p.id === 'attack' ? `Run it through ${brief(p.you!)}` : p.id === 'lock' ? `Put ${brief(p.you!)} on ${brief(p.him!)}` : p.id === 'hot' && p.you ? `Feed ${brief(p.you)}` : p.id === 'again' && before ? `Run it back: ${before}` : PLAY[p.id].name;
/** The two letters of a play, by what they grade. */
export const STANDS: Partial<Record<PlayId, [string, string]>> = {
  attack: ['OFF', 'DEF'], lock: ['DEF', 'OFF'], threes: ['SHT', 'DEF'], pass: ['PLY', 'DEF'], glass: ['REB', 'REB'], pack: ['DEF', 'OFF'], inside: ['OFF', 'DEF'], press: ['DEF', 'PLY'], run: ['PLY', 'DEF'],
};
export const QUARTER = ['first quarter', 'second quarter', 'third quarter', 'fourth quarter', 'last two minutes'];

/** What a reward says on its card: the big sign, the title, one line. */
export function rewardText(r: Reward, run: RunState): { sign: string; title: string; line: string } {
  const his = run.last ? list(run.last.five).map(surname).join(', ') : '';
  switch (r.kind) {
    case 'raid': return { sign: '1', title: 'One of his five', line: his };
    case 'raid2': return { sign: '2', title: 'Two of his five', line: his };
    case 'caps': return { sign: `+${SMALL_CAPS}`, title: `${SMALL_CAPS} more caps`, line: 'For a better five, or for the market.' };
    case 'caps7': return { sign: `+${BIG_CAPS}`, title: `${BIG_CAPS} more caps`, line: 'For a better five, or for the market.' };
    case 'redraw': return { sign: '×2', title: 'An extra draw', line: 'Later, throw one hand back and draw again.' };
    case 'life': return { sign: '2nd', title: 'A second chance', line: 'The next loss doesn’t end the run.' };
    case 'coach': return { sign: 'HC', title: 'A coach', line: 'Three are looking for work. One of them, for free.' };
    case 'draw': return { sign: r.slot, title: `Four ${SLOT_NAME[r.slot].toLowerCase()}s`, line: 'One joins your eight, or nobody.' };
    case 'open': return { sign: '6', title: 'Six at any position', line: 'You name the position, then see the cards.' };
    case 'play': return { sign: 'XO', title: 'A new play', line: 'Three to choose from. One goes into your book for good.' };
    case 'mate': return { sign: '&', title: 'An old teammate', line: 'Pick one of your men, then someone he really played with.' };
    case 'year': return { sign: '’97', title: 'Another year', line: 'Swap one of your men for himself in another season.' };
    case 'bargain': return { sign: `<${BARGAIN}`, title: 'The bargain bin', line: `Four good players under ${BARGAIN} caps.` };
    case 'decade': return { sign: `${String(r.decade).slice(2)}s`, title: `The ${r.decade}s`, line: 'Four cards from the decade.' };
    case 'club': return { sign: r.club, title: `Four from ${CLUBS[r.club]}`, line: 'Any year, any position.' };
    case 'stars': return { sign: '90+', title: 'Four stars', line: 'PRIME 90 or better, every one of them.' };
  }
}
export const TOP = new Set<Reward['kind']>(['raid2', 'caps7', 'life', 'open', 'stars']);
