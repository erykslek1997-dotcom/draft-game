import { traitsFor } from '../engine/traits';
import type { DefensiveRole, OffensiveArchetype, PlayerSpan, Position } from '../data/schema';
import { per36 } from '../engine/minutesPerGame';
import { ballShare } from '../engine/ballHandling';
import { playableMinutesCap } from '../engine/rotationRoleMinutes';
import { MAX_MINUTES_PER_PLAYER } from '../engine/rotation';
import { defenseRatingGrade, playmakingRatingGrade, reboundingRatingGrade, shootingGrade } from '../engine/ratingScale';

/**
 * 2026-10-07, the UI simplification (the user: "dużo graczy ma podobny TAL"): the draft card shows
 * what kind of player a stretch is instead of a TAL that reads 97-99 across the whole top of the
 * board. Style only — the audited offensive archetype and defensive role the engine already uses —
 * never a quality grade (those stay behind a scouting report).
 */
const OFFENSE_LABEL: Record<OffensiveArchetype, string> = {
  'Primary Ball Handler': 'Floor general',
  'Secondary Ball Handler': 'Playmaker',
  'Shot Creator': 'Shot creator',
  Slasher: 'Slasher',
  'Athletic Finisher': 'Finisher',
  'Off Screen Shooter': 'Off-screen shooter',
  'Movement Shooter': 'Movement shooter',
  'Stationary Shooter': 'Spot-up shooter',
  'Versatile Big': 'Playmaking big',
  'Post Scorer': 'Post scorer',
  'Stretch Big': 'Stretch big',
  'Roll & Cut Big': 'Roll man',
};

/** `Helper` / `Low Activity` are fallbacks, not a style worth a line on the card. */
const DEFENSE_LABEL: Partial<Record<DefensiveRole, string>> = {
  'Point of Attack': 'On-ball defender',
  Chaser: 'Ball hawk',
  'Wing Stopper': 'Wing stopper',
  'Anchor Big': 'Rim protector',
  'Mobile Big': 'Shot blocker',
  'Switch Big': 'Switchable big',
  'Post Defender': 'Post defender',
};

/** Rebounds per 36 that earn a "Rebounder" line when no defensive role does. */
const REBOUNDER_PER_36 = 11;
/** 2026-10-08 role audit (the user: "wszystko git"): two engine roles read too wide on a card.
 * A Mobile Big is a "Shot blocker" only with real block numbers (Dirk, Pau and Webber read wrong),
 * otherwise a "Mobile defender"; a Versatile Big is a "Playmaking big" only when he really passes
 * (the engine's 3.5 assists per 36 took in Malone, Carmelo, Siakam), otherwise a "Versatile big". */
const SHOT_BLOCKER_BLK_PER_36 = 1.8;
const PLAYMAKING_BIG_AST_PER_36 = 5;

/** Up to two style labels, offense first, then the window's traits. */
export function cardRoles(span: PlayerSpan): string[] {
  return [...styleRoles(span), ...traitsFor(span)];
}

/**
 * 2026-11-12 (the user: "brakuje mi dopisku hustle, veteran"; the traits sat at the end of a role line
 * the list cuts with an ellipsis): what a row or a card shows beside the name, each its own chip —
 * the window's traits, "On-ball" for a player who holds the ball (`ballShare` ≥ `ON_BALL_SHARE`, the
 * share where a second such player costs a five; Nash, Harden, Westbrook, Jokić), and "Max N min"
 * where his durability or real minutes hold him under `SHORT_MINUTES` (Korver 2016-18, Havlicek 1975-77).
 */
const ON_BALL_SHARE = 0.18;
const SHORT_MINUTES = 28;
export interface CardTags {
  traits: string[];
  onBall: boolean;
  maxMinutes: number | null;
}
export function cardTags(span: PlayerSpan): CardTags {
  const cap = Math.floor(playableMinutesCap(span, MAX_MINUTES_PER_PLAYER));
  return { traits: traitsFor(span), onBall: ballShare(span) >= ON_BALL_SHARE, maxMinutes: cap < SHORT_MINUTES ? cap : null };
}

/** The style labels alone (offense, then defense or "Rebounder"); the traits go on chips. */
export function styleRoles(span: PlayerSpan): string[] {
  let offense = OFFENSE_LABEL[span.offensiveArchetype];
  if (span.offensiveArchetype === 'Versatile Big' && per36(span.box.apg, span) < PLAYMAKING_BIG_AST_PER_36) offense = 'Versatile big';
  const roles = [offense];
  let defense = DEFENSE_LABEL[span.defensiveRole];
  if (span.defensiveRole === 'Mobile Big' && per36(span.box.bpg, span) < SHOT_BLOCKER_BLK_PER_36) defense = 'Mobile defender';
  if (defense) roles.push(defense);
  else if (per36(span.box.rpg, span) >= REBOUNDER_PER_36) roles.push('Rebounder');
  return roles;
}

/** A letter this good makes him one of a kind: B- or better on his card. */
const KIND_FROM = 'B-';
const LETTERS = ['S', 'A+', 'A', 'A-', 'B+', 'B', 'B-'];
const good = (letter: string) => LETTERS.indexOf(letter) >= 0 && LETTERS.indexOf(letter) <= LETTERS.indexOf(KIND_FROM);
/** Blocks a game that make a shot blocker, whatever his role is called. */
const BLOCKS = 1.3;
const styled = (labels: readonly string[]) => (span: PlayerSpan) => cardRoles(span).some((role) => labels.includes(role));
const blocker = styled(['Rim protector', 'Shot blocker']);

/**
 * 2026-10-08 (the user: "po 1-2 rundach na boardzie zostają gracze na których nam nie zależy, i
 * trzeba długo szukać"): role filters for the draft board; they find a kind of player, they don't judge fit.
 * 2026-12-31: the first five read the letters on the card and his blocks. By style labels Curry and Bird were no shooters.
 */
export const ROLE_FILTERS: Record<string, (span: PlayerSpan) => boolean> = {
  Shooter: (s) => good(shootingGrade(s)),
  Passer: (s) => good(playmakingRatingGrade(s)),
  Rebounder: (s) => good(reboundingRatingGrade(s)),
  Defender: (s) => good(defenseRatingGrade(s)),
  Blocker: (s) => s.box.bpg >= BLOCKS || blocker(s),
  Creator: styled(['Shot creator', 'Slasher']),
  'Perimeter D': styled(['On-ball defender', 'Wing stopper', 'Ball hawk']),
  'Big man': styled(['Post scorer', 'Roll man', 'Rebounder', 'Versatile big', 'Post defender', 'Mobile defender', 'Switchable big']),
};
/** What the pick bar counts in your ten (2026-12-31): how many of each you have, no word on whom to take. */
export const TEAM_KINDS = ['Shooter', 'Passer', 'Rebounder', 'Defender', 'Blocker'] as const;

/** The positions a role filter makes sense for; roles not listed fit every position. */
export const ROLE_POSITIONS: Record<string, readonly Position[]> = {
  'Perimeter D': ['PG', 'SG', 'SF'],
  'Big man': ['PF', 'C'],
};

export const matchesRoleFilter = (span: PlayerSpan, filter: string | null): boolean => !filter || !ROLE_FILTERS[filter] || ROLE_FILTERS[filter](span);
