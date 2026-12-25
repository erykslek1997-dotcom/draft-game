import type { PlayerSpan, Position } from '../data/schema';
import { DEAL_SIZE, dailyPool, dealFor, lineupShots, scoreLineup, slotFloor, type DailyPool, type Lineup } from './bestFive';
import { fullFiveRating, leanOf, nameValue, quickFiveRating, type Taste } from './leagueAi';
import { leagueAt } from './leagues';
import { STARTER_SLOTS } from './positions';
import { hashSeed, mulberry32 } from './rng';

/**
 * The Machine in Draw Five, by league (2026-12-25, the user: rivals at the player's level, the top one hard "nie sztucznie
 * utrudnione, tylko realnie AI powinno być tak mocne"). In every league the same dealer deals it four cards from what you
 * left, by the rules your own hand is dealt by, under your cap; what grows is how it chooses. Low down it takes the biggest name it can pay for. Higher up it asks
 * what each card leaves it with: it deals itself hands from other decks for the positions still open and sees how good a five
 * comes out on average. It never looks at the cards still to come on this board.
 */
/** How many of those imagined deals it plays through for each card, by league. */
const LOOKS = [0, 2, 3, 4, 6, 8, 12, 20, 32, 48];
/** The first picks have the most to play through: at most this many there, for a phone. */
const MOST: Record<number, number> = { 4: 16, 3: 36 };
/** Other decks it has seen: the cards that could come. */
const DECKS = 6;

let decks: DailyPool[] | null = null;
const seen = () => (decks ??= Array.from({ length: DECKS }, (_, k) => dailyPool(`machine-${k}`)));

/** Its four cards: dealt from what is left of the position once you took `yours`, the way yours are. */
export const machineHand = (pool: DailyPool, slot: Position, five: Lineup, cap: number, yours: PlayerSpan): PlayerSpan[] => dealFor(pool, slot, five, cap, DEAL_SIZE, yours);

export function machinePick({ pool, cap, slot, hand, five, open, league, taste = [] }: {
  pool: DailyPool;
  cap: number;
  slot: Position;
  /** The cards on its side of the table. */
  hand: PlayerSpan[];
  /** Its five so far. */
  five: Lineup;
  /** The positions still to come after this one, in order. */
  open: Position[];
  league: number;
  /** What its GM drafts for (data/gms.ts). */
  taste?: Taste;
}): PlayerSpan {
  const rng = mulberry32(hashSeed(`${pool.key}:machine:${league}:${slot}:${hand.map((c) => c.id).join()}`));
  const left = cap - lineupShots(five);
  const cheapest = [...hand].sort((a, b) => a.fga - b.fga)[0];
  const floor = open.reduce((v, s) => v + slotFloor(s), 0);
  // It keeps a normal cheap card's price for every position to come; what a position costs is known from the other decks.
  const usual = open.reduce((v, s) => v + seen().reduce((sum, d) => sum + d.bySlot[s].map((c) => c.fga).sort((a, b) => a - b)[2], 0) / DECKS, 0);
  const can = hand.filter((c) => c.fga <= left - floor + 1e-9);
  const safe = can.filter((c) => c.fga <= left - usual);
  const options = safe.length ? safe : [cheapest];
  if (options.length === 1) return options[0];
  if (rng() < leagueAt(league).byName) return options.reduce((a, b) => (nameValue(taste, b) > nameValue(taste, a) ? b : a));

  const grade = (roster: PlayerSpan[], rate: (r: PlayerSpan[]) => number) => rate(roster) + (taste.length ? leanOf(taste, roster) : 0);
  const have = STARTER_SLOTS.map((s) => five[s]).filter((p): p is PlayerSpan => Boolean(p));
  if (!open.length) return options.reduce((a, b) => (grade([...have, b], fullFiveRating) > grade([...have, a], fullFiveRating) ? b : a));
  const deals = Array.from({ length: Math.min(LOOKS[league - 1], MOST[open.length] ?? 99) }, () => {
    const deck = seen()[Math.floor(rng() * DECKS)];
    return open.map((s) => {
      const cards = [...deck.bySlot[s]];
      for (let i = 0; i < DEAL_SIZE; i++) {
        const j = i + Math.floor(rng() * (cards.length - i));
        [cards[i], cards[j]] = [cards[j], cards[i]];
      }
      return cards.slice(0, DEAL_SIZE);
    });
  });
  const value = (card: PlayerSpan) => {
    let sum = 0;
    for (const hands of deals) {
      let best = -Infinity;
      const walk = (k: number, roster: PlayerSpan[], room: number) => {
        if (k === hands.length) {
          best = Math.max(best, grade(roster, quickFiveRating));
          return;
        }
        for (const c of hands[k]) if (c.fga <= room) walk(k + 1, [...roster, c], room - c.fga);
      };
      walk(0, [...have, card], left - card.fga);
      // Nothing it could pay for: the scrubs a broke five ends up with.
      sum += best === -Infinity ? 45 : best;
    }
    return sum / deals.length;
  };
  let best = options[0], top = -Infinity;
  for (const c of options) {
    const v = value(c);
    if (v > top) [best, top] = [c, v];
  }
  return best;
}

/** Its five's grade, for the screens that show it. */
export const machineGrade = (five: Lineup): number => scoreLineup(five).composite;
