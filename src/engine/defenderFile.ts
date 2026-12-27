import type { PlayerSpan, Position } from '../data/schema';
import { defenderProfile, staysWith } from './liveDefense';
import { ratingGrade, defenseRating } from './ratingScale';
import { brief, knownFor, voted } from './playerFile';
import { TRAITS } from './playerTalk';

/**
 * A player on defense (2026-12-27, the user: "nie mam analizy defensywnej klikając gracza w defense"): whom he can guard and with whom he
 * has trouble, how he helps, and how to attack him. All of it is what this game makes of him: the same numbers decide who gets a hard shot
 * against him, who gets open threes and what a drive to the rim is worth.
 */
export interface Guards {
  who: string;
  /** -3 to 3: 0 is what a usual starter does there. */
  v: number;
}
export interface DefenderFile {
  badges: { text: string; bad: boolean }[];
  guards: Guards[];
  attack: string[];
}
const SLOTS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
/** Who runs after shooters: a guard or a wing. A big man may be as good a defender, but nobody sends him out there. */
export const chaser = (p: PlayerSpan) => defenderProfile(p).perimeter - (p.primaryPosition === 'C' ? 1.5 : p.primaryPosition === 'PF' ? 0.5 : 0);
export function defenderFile(p: PlayerSpan): DefenderFile {
  const d = defenderProfile(p), at = SLOTS.indexOf(p.primaryPosition), tough = (s: Position) => Math.max(-3, Math.min(3, (staysWith(p, s) - 50) / 10)), best = (l: Position[]) => Math.max(...l.map(tough)), big = at >= 3;
  const own = tough(p.primaryPosition), small = at > 0 ? best(SLOTS.slice(0, at)) : null, tall = at < 4 ? best(SLOTS.slice(at + 1)) : null, chase = Math.max(-3, Math.min(3, (chaser(p) + 0.5) * 1.3)), rim = Math.max(-3, Math.min(3, big ? d.rim * 1.4 - 0.3 : d.rim * 1.4));
  const guards: Guards[] = [{ who: 'Men at his position', v: own }];
  if (small !== null) guards.push({ who: 'Smaller, quicker men', v: small });
  if (tall !== null) guards.push({ who: 'Bigger men', v: tall });
  guards.push({ who: 'Shooters', v: chase });
  // nobody expects it from a guard: only said when he does it
  if (big || rim >= 0.4) guards.push({ who: 'Drives to the rim', v: rim });
  const steals = Number(p.spanLabel.slice(0, 4)) >= 1973 && p.box.spg >= 1.7, attack: string[] = [];
  if (own <= -1.2) attack.push('Go at him one on one.');
  else if (own <= -0.6) attack.push('Go at him with your best scorer.');
  if (rim >= 0.8) attack.push('Stay away from the rim.');
  if (d.foulIndex >= 1.25) attack.push('Drive at him and draw fouls.');
  if (chase <= -1 && !big) attack.push('Put your best shooter on his side.');
  if (big && (small ?? 0) <= -1.8 && own > -0.6) attack.push('Pull him out with a pick and roll.');
  if (steals && attack.length < 3) attack.push('Protect the ball.');
  if ((own >= 0.5 && attack.length < 3) || (!attack.length && voted(p) && own > -0.6)) attack.push('Attack somebody else.');
  if (tall !== null && tall <= -1.8 && own > -0.6 && attack.length < 2) attack.push('Post him up with a bigger man.');
  if (!attack.length) attack.push('Nothing special. Run your offense.');
  const known = knownFor(p, 'defense'), badges = known.length ? known.map((k) => ({ text: TRAITS[k].text, bad: !!TRAITS[k].bad })) : [{ text: brief(p, 'defense'), bad: /^(D|F|C-)/.test(ratingGrade(defenseRating(p))) }];
  return { badges, guards, attack: attack.slice(0, 3) };
}
