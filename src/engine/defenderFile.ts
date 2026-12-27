import type { PlayerSpan, Position } from '../data/schema';
import { defenderProfile, staysWith } from './liveDefense';
import { ratingGrade, defenseRating } from './ratingScale';
import { brief, guarding, knownFor, voted } from './playerFile';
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
  says: string;
}
export interface DefenderFile {
  badges: { text: string; bad: boolean }[];
  text: string;
  guards: Guards[];
  attack: string[];
}
const SLOTS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
/** Who runs after shooters: a guard or a wing. A big man may be as good a defender, but nobody sends him out there. */
export const chaser = (p: PlayerSpan) => defenderProfile(p).perimeter - (p.primaryPosition === 'C' ? 1.5 : p.primaryPosition === 'PF' ? 0.5 : 0);
/** Good, usual, not so good, bad. */
const pick = (v: number, l: [good: string, usual: string, poor: string, bad: string]) => l[v >= 0.5 ? 0 : v > -0.6 ? 1 : v > -1.8 ? 2 : 3];
export function defenderFile(p: PlayerSpan): DefenderFile {
  const d = defenderProfile(p), at = SLOTS.indexOf(p.primaryPosition), tough = (s: Position) => Math.max(-3, Math.min(3, (staysWith(p, s) - 50) / 10)), best = (l: Position[]) => Math.max(...l.map(tough)), big = at >= 3;
  const own = tough(p.primaryPosition), small = at > 0 ? best(SLOTS.slice(0, at)) : null, tall = at < 4 ? best(SLOTS.slice(at + 1)) : null, chase = Math.max(-3, Math.min(3, (chaser(p) + 0.5) * 1.3)), rim = Math.max(-3, Math.min(3, big ? d.rim * 1.4 - 0.3 : d.rim * 1.4));
  const guards: Guards[] = [{ who: 'Men at his position', v: own, says: pick(own, ['Every shot over him is a hard one.', 'He stays with most of them.', 'Good scorers get past him.', 'Whoever he guards has a good night.']) }];
  if (small !== null) guards.push({ who: 'Smaller, quicker men', v: small, says: pick(small, ['He can take a guard and stay with him.', 'He keeps up with most of them.', 'He is a step slow for them.', 'He can’t stay in front of them.']) });
  if (tall !== null) guards.push({ who: 'Bigger men', v: tall, says: pick(tall, ['He gives up size and it doesn’t matter.', 'He holds his ground against most.', 'They shoot over him.', 'He is too small for them.']) });
  guards.push({ who: 'Shooters', v: chase, says: pick(chase, ['He gets over the screen and is there in time.', 'He loses one now and then.', 'He is often late, and late means an open three.', 'He never gets out to them.']) });
  // nobody expects it from a guard: only said when he does it
  if (big || rim >= 0.4) guards.push({ who: 'Drives to the rim', v: rim, says: pick(rim, ['Layups turn into hard shots when he is near.', 'He helps, but he changes few shots.', 'He is there, and they score anyway.', 'The lane is open behind him.']) });
  const steals = Number(p.spanLabel.slice(0, 4)) >= 1973 && p.box.spg >= 1.7, attack: string[] = [];
  if (own <= -1.2) attack.push('Go at him. Whoever he guards gets good shots, and somebody has to come and help.');
  else if (own <= -0.6) attack.push('Go at him with your best scorer. He needs help with a good one.');
  if (rim >= 0.8) attack.push('Stay away from the rim. Threes are the shots he can’t change.');
  if (d.foulIndex >= 1.25) attack.push('Make him defend. He fouls a lot, and with four fouls he has to sit.');
  if (chase <= -1 && !big) attack.push('Put your best shooter on his side. He gets there late.');
  if (big && (small ?? 0) <= -1.8 && own > -0.6) attack.push('Bring him out with a pick and roll. Away from the rim he can’t stay with anybody.');
  if (steals && attack.length < 3) attack.push('Don’t hold the ball in front of him. He takes it.');
  if (own >= 0.5 && attack.length < 3) attack.push('Don’t run your offense at him. Somebody else on that team is easier.');
  if (tall !== null && tall <= -1.8 && own > -0.6 && attack.length < 2) attack.push('Give the ball to somebody taller when he is on him.');
  if (!attack.length && voted(p) && own > -0.6) attack.push('He has no weak spot to go for. Attack somebody else.');
  if (!attack.length) attack.push('There is nothing special to go for. Run your offense and he won’t change much.');
  const known = knownFor(p, 'defense'), badges = known.length ? known.map((k) => ({ text: TRAITS[k].text, bad: !!TRAITS[k].bad })) : [{ text: brief(p, 'defense'), bad: /^(D|F|C-)/.test(ratingGrade(defenseRating(p))) }];
  return { badges, text: guarding(p), guards, attack: attack.slice(0, 3) };
}
