import type { PlayerSpan } from '../data/schema';
import { franchiseByName } from '../data/franchises';
import { GMS } from '../data/gms';
import { COVER, legendOf, LOADED, MACHINE, ROAD, type Rule, type RunRival, type Twist } from '../engine/run';
import type { Lesson } from '../engine/planGame';
import type { Place, PlaceKind } from '../engine/runMap';
import { BARGAIN, BIG_CAPS, CLUBS, SALARY, SMALL_CAPS, type Reward, type RunState } from '../engine/runState';
import { list } from '../engine/run';
import type { AttackFocus, DefenseFocus } from '../engine/liveGame';
import { SLOT_NAME, phoneSlotForms } from '../night/ui';
import { ATTACK_NAME, DEFENSE_NAME, defenseName } from './planNames';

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
  road: { name: 'On his floor', line: `His crowd never sits down. That’s worth ${ROAD} points to him.` },
  cover: { name: `Win by ${COVER}`, line: `Anything closer than ${COVER} points counts as a loss. Make it hurt.` },
  hidden: { name: 'Face down', line: 'You choose your five first. Then he turns his cards over.' },
  loaded: { name: 'Big spender', line: `Money means nothing to him. He drafted with ${LOADED} caps more.` },
  legends: { name: 'Out of the past', line: 'One of the great fives, just as it played back then.' },
};
export const RULE: Record<Rule, { name: string; line: string }> = {
  nothree: { name: 'No threes', line: 'Nobody shoots threes tonight. The better your shooters, the more it hurts.' },
  read: { name: 'Poker face', line: 'No scouting report. You see his five, and the rest is a prayer.' },
  double: { name: 'Box and one', line: 'One man lives in your best scorer’s shirt all night. The other four play a zone.' },
  legs: { name: 'Heavy legs', line: 'Long flight, bad hotel. Your men lose energy half as fast again.' },
  salary: { name: 'Tight budget', line: `The owner has shut his wallet. Your five may cost ${SALARY} caps less tonight.` },
};
export const PLACE: Record<PlaceKind, { name: string; line: string }> = {
  game: { name: 'Game', line: 'Win it, and a reward of your choice goes home with you.' },
  hard: { name: 'Hard game', line: 'There’s a catch, and it hurts. Win it for 2 caps and a reward from the top shelf.' },
  market: { name: 'Market', line: 'Three coaches and four players for sale. All of it comes out of your cap.' },
  camp: { name: 'Camp', line: 'Rest your men, send one back in time, or drill a way to play.' },
  event: { name: 'Unknown', line: 'Anything can happen in there. You can always walk away.' },
  boss: { name: 'Boss', line: 'The last door of the round. Win it for 3 caps and a coach or the top shelf.' },
};
export const placeTitle = (p: Place): string => (p.team && p.twist !== 'legends' ? rivalName(p.team) : p.kind === 'boss' ? 'A great five' : PLACE[p.kind].name);

export const hides = (r: RunRival): boolean => r.twist === 'hidden';
/** What there is to know of a way to play besides what your own five have for it (`styleTalk.ts`): before that, or after it. */
const LESSON: Partial<Record<Lesson, string>> = {
  'd-paint': 'All five close the lane, and nobody gets in for free.',
  'd-threes': 'Nobody leaves a shooter, not even to save a friend.',
  'd-switch': 'They trade men on every screen, so a screen gets nobody free.',
  'd-box': 'One man lives in their star’s shirt, four play a zone. Against two stars, two men follow and three play a zone.',
  'd-hack': 'You foul the man who can’t make a free throw, and you do it on purpose.',
  'a-iso': 'One man against his man, and the other four get out of the way.',
  'a-move': 'The ball flies around until somebody is all alone.',
  'a-inside': 'The ball goes to the basket, again and again.',
  'a-pick': 'One has the ball, one sets the screen. You choose both.',
  'a-threes': 'Everybody hunts for the three.',
  'a-glass': 'Everybody jumps at your own misses, and nobody hurries back.',
}, AFTER: Partial<Record<Lesson, string>> = {
  'd-drop': 'The price is an open shot from the middle.',
  'd-zone32': 'The price is a wide open middle.',
  'd-zone131': 'The price is two empty corners.',
  'd-trap': 'The price is a free man somewhere.',
  'd-scramble': 'The price is an open three.',
};
export const lessonName = (x: Lesson): string => (x.startsWith('a-') ? ATTACK_NAME[x.slice(2) as AttackFocus] : x === 'd-man' ? DEFENSE_NAME.man : defenseName(x.slice(2) as DefenseFocus));
export const lessonLine = (x: Lesson, own: string): string => [LESSON[x], own, AFTER[x]].filter(Boolean).join(' ');

/** What a reward says on its card: the big sign, the title, one line. */
export function rewardText(r: Reward, run: RunState): { sign: string; title: string; line: string } {
  const his = run.last ? list(run.last.five).map(surname).join(', ') : '';
  switch (r.kind) {
    case 'raid': return { sign: '1', title: 'One of his five', line: his };
    case 'raid2': return { sign: '2', title: 'Two of his five', line: his };
    case 'caps': return { sign: `+${SMALL_CAPS}`, title: `${SMALL_CAPS} more caps`, line: 'Money for a better five, or for the market.' };
    case 'caps7': return { sign: `+${BIG_CAPS}`, title: `${BIG_CAPS} more caps`, line: 'Money for a better five, or for the market.' };
    case 'redraw': return { sign: '×2', title: 'An extra draw', line: 'When a hand makes you sick, throw it back and draw again.' };
    case 'life': return { sign: '2nd', title: 'A second chance', line: 'The next loss doesn’t end the run. Nobody has to know.' };
    case 'coach': return { sign: 'HC', title: 'A coach', line: 'Three are looking for work. One of them comes for free.' };
    case 'draw': return { sign: r.slot, title: `Four ${SLOT_NAME[r.slot].toLowerCase()}s`, line: 'One joins your eight, or you send them all home.' };
    case 'open': return { sign: '6', title: 'Six at any position', line: 'You name the position, and six men show up.' };
    case 'lesson': return { sign: 'XO', title: 'A new way to play', line: 'Three defenses and attacks on the table. One is yours for the whole run.' };
    case 'mate': return { sign: '&', title: 'An old teammate', line: 'Pick one of your men, then call somebody he really played with.' };
    case 'year': return { sign: '’97', title: 'Another year', line: 'Swap one of your men for himself, from another season.' };
    case 'bargain': return { sign: `<${BARGAIN}`, title: 'The bargain bin', line: `Four good men under ${BARGAIN} caps. Somebody priced them wrong.` };
    case 'decade': return { sign: `${String(r.decade).slice(2)}s`, title: `The ${r.decade}s`, line: 'Four cards from the decade.' };
    case 'club': return { sign: r.club, title: `Four from ${CLUBS[r.club]}`, line: 'Any year, any position.' };
    case 'stars': return { sign: '90+', title: 'Four stars', line: 'PRIME 90 or better, every one of them. Good luck choosing.' };
  }
}
export const TOP = new Set<Reward['kind']>(['raid2', 'caps7', 'life', 'open', 'stars']);
