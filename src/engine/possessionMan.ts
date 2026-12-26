import { getBodyWeightLbs, getHeightInches } from '../data/heightLookup';
import type { PlayerSpan } from '../data/schema';
import type { Man } from './possession';
import { defenseRating, defenseRatingGrade, offenseRating, offenseRatingGrade, playmakingRating, playmakingRatingGrade, shootingGrade } from './ratingScale';

const LETTER: Record<string, number> = { S: 0.99, 'A+': 0.96, A: 0.92, 'A-': 0.88, 'B+': 0.83, B: 0.78, 'B-': 0.73, 'C+': 0.67, C: 0.6, 'C-': 0.52, 'D+': 0.45, D: 0.39, 'D-': 0.33, F: 0.2 };
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Two men with the same surname on a floor are for the page to tell apart. */
const surname = (n: string) => n.split(' ').slice(1).join(' ') || n;

/** A season of a player as the card game knows him: his own shooting, his ratings, his size. */
export function manOf(p: PlayerSpan): Man {
  const b = p.box, L = LETTER[shootingGrade(p)] ?? 0.5, O = (offenseRating(p) - 60) / 40, D = defenseRating(p) / 100, A = playmakingRating(p) / 100;
  const height = getHeightInches(p.playerName) ?? { PG: 75, SG: 77, SF: 79, PF: 81, C: 83 }[p.primaryPosition], weight = getBodyWeightLbs(p.playerName) ?? 215;
  const a = p.offensiveArchetype, r = p.defensiveRole, big = p.primaryPosition === 'PF' || p.primaryPosition === 'C';
  // few attempts say little: his letter speaks for the rest
  const three = (b.threePct * b.threePA + (0.15 + L * 0.21) * 1.2) / (b.threePA + 1.2) - 0.045;
  const has = (l: string[]) => l.includes(a);
  return {
    id: p.id, name: surname(p.playerName), full: p.playerName, season: p.spanLabel, pos: p.primaryPosition, height, weight,
    three: clamp(0.345 + (three - 0.345) * 1.35, 0.06, 0.43),
    mid: clamp(0.2 + 0.2 * L + 0.07 * O, 0.16, 0.5),
    rim: clamp(0.38 + 0.13 * O + (b.fgPct - 0.48) * 0.5 + (has(['Slasher', 'Athletic Finisher', 'Roll & Cut Big']) ? 0.03 : 0) + (height - 79) * 0.006, 0.3, 0.64),
    post: clamp(0.29 + 0.14 * O + (height - 79) * 0.009 + (a === 'Post Scorer' ? 0.06 : a === 'Versatile Big' ? 0.04 : a === 'Roll & Cut Big' ? -0.03 : 0) - (big ? 0 : 0.05), 0.16, 0.6),
    ft: b.ftPct,
    pass: clamp(A + (has(['Primary Ball Handler']) ? 0.08 : 0)),
    screen: clamp((weight - 190) / 130 + (a === 'Roll & Cut Big' ? 0.3 : a === 'Stretch Big' || a === 'Versatile Big' ? 0.18 : 0.05)),
    drive: clamp(0.35 + 0.35 * O + (has(['Slasher', 'Athletic Finisher']) ? 0.3 : has(['Primary Ball Handler', 'Shot Creator']) ? 0.2 : has(['Secondary Ball Handler']) ? 0.1 : -0.1)),
    cut: clamp(0.3 + (has(['Athletic Finisher', 'Roll & Cut Big']) ? 0.45 : has(['Slasher']) ? 0.3 : has(['Movement Shooter', 'Off Screen Shooter', 'Stationary Shooter']) ? 0.12 : 0) + (b.fgPct - 0.45)),
    move: has(['Movement Shooter', 'Off Screen Shooter']) ? 1 : has(['Stationary Shooter']) ? 0.6 : 0.2,
    perim: clamp(D - (p.primaryPosition === 'C' ? (r === 'Switch Big' ? 0.02 : r === 'Mobile Big' ? 0.1 : 0.22) : p.primaryPosition === 'PF' ? 0.06 : 0), 0.12, 1),
    paint: clamp(D - (big ? 0 : 0.2) + (r === 'Anchor Big' ? 0.03 : 0) + (height - 81) * 0.01, 0.12, 1),
    hands: clamp((b.spg - 0.6) / 1.9),
    letters: { shot: shootingGrade(p), inside: offenseRatingGrade(p), def: defenseRatingGrade(p), pass: playmakingRatingGrade(p) },
  };
}
