import { STAR_LINES, type Speaker } from '../data/starLines';
import type { TeamFact, TeamKey } from './teamFacts';

/**
 * What the experts say around a playoff series: something that happened, with a name and a number (2026-12-27, the user: "czuć że teksty są
 * generowane"). Before it a line by hand about a star, or what the season says; after a game what decided it; in the series what goes on.
 * The man at the microphone chooses what he talks about, and that is most of his character.
 */
export type { Speaker };
export type Topic = 'man' | 'flat' | 'arc' | 'cold' | 'boards' | 'lost' | 'line' | 'inside' | 'bench' | 'close' | 'easy' | 'two' | 'blocks' | 'passes';
/** What he looks at first, and what he reads in a season. */
export const LENS: Record<Speaker, { night: Topic[]; season: TeamKey[] }> = {
  sosini: { night: ['arc', 'cold', 'passes', 'man'], season: ['threes', 'pct', 'pts'] },
  shyman: { night: ['flat', 'blocks', 'close', 'lost'], season: ['allow', 'took', 'blocks'] },
  solin: { night: ['man', 'boards', 'two', 'inside'], season: ['boards', 'line', 'pts'] },
  binash: { night: ['two', 'passes', 'inside', 'man'], season: ['pts', 'assists', 'boards'] },
  jert: { night: ['bench', 'cold', 'flat', 'lost'], season: ['pct', 'bench', 'lost'] },
  rotation: { night: ['bench', 'boards', 'blocks', 'close'], season: ['bench', 'boards', 'lost'] },
  batt: { night: ['blocks', 'flat', 'man', 'inside'], season: ['allow', 'took', 'assists'] },
  prab: { night: ['man', 'close', 'two', 'flat'], season: ['pts', 'line', 'boards'] },
  onoffsky: { night: ['cold', 'line', 'inside', 'arc'], season: ['pct', 'lost', 'line'] },
  bannerman: { night: ['boards', 'close', 'passes', 'bench'], season: ['allow', 'boards', 'assists'] },
  natalie: { night: ['line', 'bench', 'cold', 'arc'], season: ['threes', 'line', 'bench'] },
  jeremy: { night: ['man', 'blocks', 'two', 'boards'], season: ['blocks', 'boards', 'allow'] },
  lex: { night: ['man', 'flat', 'two', 'easy'], season: ['pts', 'blocks', 'threes'] },
  zoran: { night: ['passes', 'lost', 'two', 'arc'], season: ['assists', 'pct', 'lost'] },
  rightwing: { night: ['lost', 'line', 'boards', 'close'], season: ['lost', 'line', 'took'] },
  moonbat: { night: ['man', 'easy', 'cold', 'flat'], season: ['blocks', 'pts', 'bench'] },
};
export const SPEAKERS = Object.keys(LENS) as Speaker[];
/** How some of them open their mouth, not every time. The rest just talk. */
const OPENS: Partial<Record<Speaker, string[]>> = {
  prab: ['My friend, '],
  batt: ['Amici, '],
  zoran: ['Listen to me. '],
  moonbat: ['i watched it standing up. ', 'my horse saw it, too. ', 'i was in the bath but i heard it. '],
};
/** In his mouth. Moonbat has no capitals, and nobody talks longer than a caption. `roll`: 0 to 1. */
export function spoken(who: Speaker, text: string, roll: number, most = 118): string {
  const l = OPENS[who], open = l && roll < 0.35 ? l[Math.floor((roll / 0.35) * l.length)] : '';
  const s = !open || open.length + text.length > most ? text : open + (open.endsWith(', ') ? text.replace(/^(You|Your|The|They|Their|Only|Nobody|It|That|Two|Three)\b/, (x) => x.toLowerCase()) : text);
  return who === 'moonbat' ? s.toLowerCase() : s;
}
export const hasLine = (name: string) => !!STAR_LINES[name];
/** His line about one of these men, if somebody wrote him one. */
export const starLine = (who: Speaker, names: string[]) => names.map((n) => STAR_LINES[n]).find((x) => x?.[0].includes(who))?.[1];

const DID: Record<TeamKey, (n: string) => string> = {
  pts: (n) => `scored ${n} a game this season`,
  allow: (n) => `gave up ${n} a game this season`,
  threes: (n) => `made ${n} threes a game`,
  pct: (n) => `shot ${n} from three this season`,
  boards: (n) => (n.startsWith('−') ? `lost the boards by ${n.slice(1)} a game` : `won the boards by ${n.replace('+', '')} a game`),
  lost: (n) => `lost the ball ${n} times a game`,
  took: (n) => `forced ${n} turnovers a game`,
  line: (n) => `took ${n} free throws a game`,
  assists: (n) => `had ${n} assists a game`,
  blocks: (n) => `blocked ${n} shots a game`,
  bench: (n) => `got ${n} points a game from the bench`,
};
/** "The Moles made 14.2 threes a game. Only the Ravens made more." `team`: as a sentence begins. */
export const seasonLine = (team: string, f: TeamFact) => `${team} ${DID[f.key](f.n)}. ${f.next}`;
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const wordOf = (n: number) => WORDS[n] ?? String(n);
export const listed = (l: (string | number)[]) => (l.length < 2 ? String(l[0]) : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
