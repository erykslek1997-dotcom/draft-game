import { getHeightInches } from '../data/heightLookup';
import { spanById } from './bestFive';
import type { CoachMan, CoachMind, Skill } from './coachDuel';
import { per36 } from './minutesPerGame';
import { defenseRating, offenseRating } from './ratingScale';

/** The preview's three squads, each with one man somebody has to cover for. */
export const SQUADS = [
  { id: 'arc', name: 'Seven seconds', line: 'Nash and Miller score on anybody. Now hide them on defense.', ids: ['nash-04-06', 'miller-93-95', 'pippen-94-96', 'kirilan01-2003-2004', 'waltobi01-1977-1978'] },
  { id: 'paint', name: 'Feed the beast', line: 'Points from all five. Gervin and Barkley do not like to guard.', ids: ['thomais01-cw-1984-1985', 'drexlcl01-cw-1991-1992', 'gervige01-1978-1979', 'barkley-92-94', 'shaq-99-01'] },
  { id: 'lock', name: 'Nothing easy', line: 'Four stoppers and Carmelo. He gets the points, and he gives some back.', ids: ['kidd-01-03', 'dumarjo01-1989-1990', 'anthoca01-2013-2014', 'draymond-15-17', 'gobert-16-18'] },
];
/** Four rivals (the managers of `data/gms.ts`) in the order you meet them. scripts/simCoach.ts: every squad can beat every one of them. */
export const RIVALS: { code: string; ids: string[]; mind: CoachMind; scout: string; boss?: true }[] = [
  { code: 'LBC', ids: ['frazier-70-72', 'whitede01-2024-2025', 'barryri01-1974-1975', 'mchalke01-1986-1987', 'howardw01-2009-2010'], mind: 'late', scout: 'Gives it to his best scorer and leaves it there. Changes nothing until the same man has hurt him twice.' },
  { code: 'SFE', ids: ['west-65-67', 'ginobma01-2007-2008', 'hill-96-98', 'grantho01-1992-1993', 'wembavi01-2025-2026'], mind: 'trap', scout: 'Two men on whoever you go at, every time. Somebody else is open then.' },
  { code: 'RAL', ids: ['paytoga01-cw-1995-1996', 'jonesed02-2000-2001', 'baylor-60-62', 'odomla01-2009-2010', 'embiijo01-cw-2022-2023'], mind: 'answer', scout: 'Has the right defender for every man you go at. Then he looks for your weak spot.' },
  { code: 'RIC', ids: ['johnsma02-cw-1989-1990', 'bryanko01-cw-2009-2010', 'piercpa01-2008-2009', 'wallara01-2001-2002', 'mutomdi01-cw-1997-1998'], mind: 'ahead', scout: 'Already thinks about what you will do next.', boss: true },
];
/** The family name, which Yao carries in front. */
const surname = (n: string) => (n === 'Yao Ming' ? 'Yao' : n.split(' ').slice(1).join(' ') || n);
/** From his real numbers: threes he made (free throws, before there was a line), assists, and blocks or the job of the last man. */
function skills(p: NonNullable<ReturnType<typeof spanById>>): Skill[] {
  const { threePA, threePct, ftPct, apg, bpg } = p.box, old = Number(p.spanLabel.slice(0, 4)) < 1979, out: Skill[] = [];
  if (p.offensiveArchetype === 'Stretch Big' || (old ? ftPct >= 0.86 : threePA >= 3 && threePct >= 0.365)) out.push('shooter');
  if (per36(apg, p) >= 6) out.push('passer');
  if (p.defensiveRole === 'Anchor Big' || per36(bpg, p) >= 2) out.push('rim');
  return out;
}
export const coachMen = (ids: string[]): CoachMan[] =>
  ids.map((id) => {
    const p = spanById(id)!;
    return { id, name: surname(p.playerName), full: p.playerName, season: p.spanLabel, off: Math.round(offenseRating(p)), def: Math.round(defenseRating(p)), height: getHeightInches(p.playerName) ?? { PG: 75, SG: 77, SF: 79, PF: 81, C: 83 }[p.primaryPosition], can: skills(p) };
  });
