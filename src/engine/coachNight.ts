import { getHeightInches } from '../data/heightLookup';
import { spanById } from './bestFive';
import type { CoachMan, CoachMind } from './coachDuel';
import { defenseRating, offenseRating } from './ratingScale';

/** The preview's three squads, each with one man somebody has to cover for. */
export const SQUADS = [
  { id: 'arc', name: 'Seven seconds', line: 'Nash and Miller score on anybody. Now hide them on defense.', ids: ['nash-04-06', 'miller-93-95', 'pippen-94-96', 'kirilan01-2003-2004', 'waltobi01-1977-1978'] },
  { id: 'paint', name: 'Feed the beast', line: 'Points from all five. Gervin and Barkley do not like to guard.', ids: ['thomais01-cw-1984-1985', 'drexlcl01-cw-1991-1992', 'gervige01-1978-1979', 'barkley-92-94', 'shaq-99-01'] },
  { id: 'lock', name: 'Nothing easy', line: 'Four stoppers and Carmelo. He gets the points, and he gives some back.', ids: ['kidd-01-03', 'dumarjo01-1989-1990', 'anthoca01-2013-2014', 'draymond-15-17', 'gobert-16-18'] },
];
/** Four rivals (the managers of `data/gms.ts`) in the order you meet them. scripts/simCoach.ts: every squad can beat every one of them. */
export const RIVALS: { code: string; ids: string[]; mind: CoachMind; scout: string; boss?: true }[] = [
  { code: 'LBC', ids: ['doncilu01-cw-2023-2024', 'whitede01-2024-2025', 'barryri01-1974-1975', 'mchalke01-1986-1987', 'wallace-b'], mind: 'late', scout: 'Gives it to his best scorer and leaves it there. Changes nothing until the same man has hurt him twice.' },
  { code: 'SFE', ids: ['west-65-67', 'ginobma01-2007-2008', 'hill-96-98', 'dirk-05-07', 'mingya01-2008-2009'], mind: 'trap', scout: 'Two men on whoever you go at, every time. Somebody else is open then.' },
  { code: 'RAL', ids: ['paytoga01-cw-1995-1996', 'jonesed02-2000-2001', 'worthja01-1987-1988', 'antetgi01-cw-2019-2020', 'mournal01-1999-2000'], mind: 'answer', scout: 'Has the right defender for every man you go at. Then he looks for your weak spot.' },
  { code: 'RIC', ids: ['johnsma02-cw-1989-1990', 'mitchdo01-2024-2025', 'piercpa01-2008-2009', 'duncati01-cw-2002-2003', 'russell-61-63'], mind: 'ahead', scout: 'Already thinks about what you will do next.', boss: true },
];
/** The family name, which Yao carries in front. */
const surname = (n: string) => (n === 'Yao Ming' ? 'Yao' : n.split(' ').slice(1).join(' ') || n);
export const coachMen = (ids: string[]): CoachMan[] =>
  ids.map((id) => {
    const p = spanById(id)!;
    return { id, name: surname(p.playerName), full: p.playerName, season: p.spanLabel, off: Math.round(offenseRating(p)), def: Math.round(defenseRating(p)), height: getHeightInches(p.playerName) ?? { PG: 75, SG: 77, SF: 79, PF: 81, C: 83 }[p.primaryPosition] };
  });
