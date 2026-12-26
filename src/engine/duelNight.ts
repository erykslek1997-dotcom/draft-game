import { spanById } from './bestFive';
import type { DuelMind, FiveMan } from './fiveDuel';
import { defenseRating, offenseRating } from './ratingScale';

/** The preview's three squads and four rivals (the managers of `data/gms.ts`), in the order you meet them. */
export const SQUADS = [
  { id: 'arc', name: 'Seven seconds', line: 'Nash and Miller score on anybody. Somebody has to stop them, too.', ids: ['nash-04-06', 'miller-93-95', 'pippen-94-96', 'wallara01-2004-2005', 'waltobi01-1977-1978'] },
  { id: 'paint', name: 'Feed the beast', line: 'Points from all five. Who does the dirty work?', ids: ['thomais01-cw-1984-1985', 'drexlcl01-cw-1991-1992', 'gervige01-1978-1979', 'mchalke01-1986-1987', 'shaq-99-01'] },
  { id: 'lock', name: 'Nothing easy', line: 'Stoppers. Only Kawhi scores on everybody.', ids: ['kidd-01-03', 'dumarjo01-1989-1990', 'kawhi-15-17', 'kirilan01-2003-2004', 'gobert-16-18'] },
];
/** Chosen by scripts/simDuel.ts so that every squad can beat every rival, and any card at all beats fewer of them the further you get. */
export const RIVALS: { code: string; ids: string[]; mind: DuelMind; scout: string; boss?: true }[] = [
  { code: 'LBC', ids: ['doncilu01-cw-2023-2024', 'ginobma01-2007-2008', 'butler-20-22', 'horfoal01-2017-2018', 'embiijo01-cw-2022-2023'], mind: 'any', scout: 'Sends out whoever stands closest.' },
  { code: 'SFE', ids: ['harden-17-19', 'wadedw01-cw-2009-2010', 'wilkido01-1986-1987', 'malone-96-98', 'mournal01-1999-2000'], mind: 'best', scout: 'Biggest number first, nearly every time.' },
  { code: 'RAL', ids: ['paytoga01-cw-1995-1996', 'whitede01-2024-2025', 'iguodan01-cw-2013-2014', 'kukocto01-1996-1997', 'robinda01-cw-1994-1995'], mind: 'pest', scout: 'Looks at your hand and sends the man you have least against.' },
  { code: 'RIC', ids: ['johnsma02-cw-1989-1990', 'bryanko01-cw-2009-2010', 'tatumja01-cw-2022-2023', 'antetgi01-cw-2019-2020', 'russell-61-63'], mind: 'plan', scout: 'Has the whole game in his head before the first card.', boss: true },
];
const surname = (n: string) => n.split(' ').slice(1).join(' ') || n;
export const duelMen = (ids: string[]): FiveMan[] =>
  ids.map((id) => {
    const p = spanById(id)!;
    return { id, name: surname(p.playerName), full: p.playerName, season: p.spanLabel, off: Math.round(offenseRating(p)), def: Math.round(defenseRating(p)) };
  });
