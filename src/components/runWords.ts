import type { PlayerSpan } from '../data/schema';
import { franchiseByName } from '../data/franchises';
import { GMS } from '../data/gms';
import { COVER, legendOf, LOADED, MACHINE, ROAD, type Plan, type Rule, type RunRival, type Twist } from '../engine/run';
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
export const signed = (v: number): string => `${v < 0 ? '−' : '+'}${Math.abs(Math.round(v * 10) / 10)}`;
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
  read: { name: 'He read your playbook', line: 'Your best plan is gone. Win with another.' },
  double: { name: 'Two on your star', line: 'Your best scorer sees two defenders all night. Four men who can pass take the sting out.' },
  legs: { name: 'Heavy legs', line: 'Tired men cost twice as much.' },
  salary: { name: 'Tight budget', line: `Your five may cost ${SALARY} caps less tonight.` },
};
export const PLACE: Record<PlaceKind, { name: string; line: string }> = {
  game: { name: 'Game', line: 'Win it and choose a reward.' },
  hard: { name: 'Hard game', line: 'There is a catch. Win it for 2 caps and a reward from the top shelf.' },
  market: { name: 'Market', line: 'Three coaches and four players for sale. Everything is paid out of your cap.' },
  camp: { name: 'Camp', line: 'Rest your men, send one back in time, or work for caps.' },
  event: { name: 'Unknown', line: 'Something happens. You can always walk on.' },
  boss: { name: 'Boss', line: 'Win it for 3 caps, a coach or the top shelf, and the next round.' },
};
export const placeTitle = (p: Place): string => (p.team && p.twist !== 'legends' ? rivalName(p.team) : p.kind === 'boss' ? 'A great five' : PLACE[p.kind].name);

const TEAM_PLAN = { glass: ['Own the glass', 'REB'], threes: ['Let it fly', 'SHT'], pass: ['Move the ball', 'PLY'] } as const;
export const hides = (r: RunRival): boolean => r.twist === 'hidden';
export function planText(p: Plan, r: RunRival): { title: string; you: [string, string]; him: [string, string] } {
  const his = p.him && (hides(r) ? 'his man' : brief(p.him));
  if (p.kind === 'attack') return { title: `Run it through ${brief(p.you!)}`, you: ['OFF', brief(p.you!)], him: ['DEF', his!] };
  if (p.kind === 'lock') return { title: `Put ${brief(p.you!)} on ${his}`, you: ['DEF', brief(p.you!)], him: ['OFF', his!] };
  const [title, letter] = TEAM_PLAN[p.kind];
  return { title, you: [letter, 'your five'], him: [letter, 'his five'] };
}
export const hisPlanText = (p: Plan): string =>
  p.kind === 'attack' ? `run it through ${surname(p.you!)}` : p.kind === 'lock' ? `put ${surname(p.you!)} on ${surname(p.him!)}` : { glass: 'own the glass', threes: 'let it fly', pass: 'move the ball' }[p.kind];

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
    case 'year': return { sign: '’97', title: 'Another year', line: 'Swap one of your men for himself in another season.' };
    case 'bargain': return { sign: `<${BARGAIN}`, title: 'The bargain bin', line: `Four good players under ${BARGAIN} caps.` };
    case 'decade': return { sign: `${String(r.decade).slice(2)}s`, title: `The ${r.decade}s`, line: 'Four cards from the decade.' };
    case 'club': return { sign: r.club, title: `Four from ${CLUBS[r.club]}`, line: 'Any year, any position.' };
    case 'stars': return { sign: '90+', title: 'Four stars', line: 'PRIME 90 or better, every one of them.' };
  }
}
export const TOP = new Set<Reward['kind']>(['raid2', 'caps7', 'life', 'open', 'stars']);

export const RULES: [string, string][] = [
  ['The road', 'Three rounds, each with a boss at the end. You see the whole round; from a place you reach only the ones next to it. You survive one loss, not two.'],
  ['Eight men, five on the floor', 'Your five has to fit under your cap; the bench costs nothing. A man who plays his third game in a row is tired and costs points, more with every game after it. One game on the bench and he is fresh.'],
  ['Your cap is your money', 'Every win adds caps. Coaches, signings and favors are paid out of the same cap your five has to fit under.'],
  ['Coaches', 'Three chairs. Each coach pays for a certain kind of five, so what you hire decides who you look for.'],
  ['The game plan', 'It stands on two letters, yours against his: the bigger the gap, the more it is worth. The game plays it: the man you lock up shoots less and misses more. From the second round he has a plan too.'],
];
