import { useMemo, useRef, type CSSProperties } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import { draftPool } from '../data/draftPool';
import { STARTER_SLOTS } from '../engine/positions';
import { primeOf } from '../engine/prime';
import type { Lineup } from '../engine/bestFive';
import { maskName } from '../components/bombMask';
import { Btn, fmtCaps } from './frame';
import { CardBack, FitShortName, NFace, SLOT_NAME, spanBand } from './ui';
import { PackPicture } from './Pack';
import { PrimeCard } from './PrimeCard';
import { useStory } from './story';

/** The card the entry screen explains: a gold star who isn't in today's game, so nothing is given away. */
const STARS = ['Stephen Curry', 'Magic Johnson', 'Larry Bird', 'Kevin Durant'];
export function sampleStar(taken: Set<string>, stars: string[] = STARS): PlayerSpan | undefined {
  for (const name of [...stars.filter((n) => !taken.has(n)), ...stars]) {
    const best = draftPool.filter((s) => s.playerName === name).sort((a, b) => primeOf(b) - primeOf(a))[0];
    if (best) return best;
  }
  return undefined;
}

const whole = (caps: number) => String(Number(fmtCaps(caps)));

/** "What’s on a card" (the entry's third band): a sample card and what its numbers mean. Every mode's pre-game shows it
 * (`ModeIntroCard.tsx`); All-Time adds the years, the stretch of his career you draft. */
export function CardRead({ span, cap, years }: { span: PlayerSpan; cap: number; years?: boolean }) {
  const [a, b] = span.spanLabel.split('-');
  return (
    <div className="d5i-card">
      <h3>What’s on a card</h3>
      <div className="d5i-read">
        <PrimeCard span={span} />
        <dl>
          <div>
            <dt className="au">{primeOf(span)}</dt>
            <dd>
              <b>PRIME</b>
              {years ? 'how good he was in these years, in today’s game' : 'how good he was at his best, in today’s game'}
            </dd>
          </div>
          <div>
            <dt>S–F</dt>
            <dd>
              <b>Scouting report</b>S is the best, F the worst
            </dd>
          </div>
          <div>
            <dt className="pr">{fmtCaps(span.fga)}</dt>
            <dd>
              <b>Price</b>
              out of your {whole(cap)} caps
            </dd>
          </div>
          {years && b && (
            <div>
              <dt className="yr">{`${a.slice(2)}-${b.slice(-2)}`}</dt>
              <dd>
                <b>Years</b>
                his best ones, and you can pick other years of his career
              </dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  );
}

/**
 * The entry to Draw Five (2026-12-23, the user on two poster drafts: "brakuje czytelnego podziału co gdzie
 * jak dlaczego"): three bands, each its own ground and one question — what you play for, how you build
 * the five, what a card says. The same for the daily, with the day's team in place of the AI.
 */
export function DrawFiveIntro({
  cap,
  cards,
  first,
  jokers,
  opponent,
  board,
  onStart,
}: {
  cap: number;
  /** Cards dealt a position. */
  cards: number;
  first: Position;
  /** The daily deals a face-down Joker in some rounds. */
  jokers?: boolean;
  /** The day's team; the AI without it. */
  opponent?: { short: string; lineup: Lineup | null };
  /** Everyone on the board, so the sample isn't one of them. */
  board: PlayerSpan[];
  onStart: (skipNextTime: boolean) => void;
}) {
  const star = useMemo(() => sampleStar(new Set([...board, ...Object.values(opponent?.lineup ?? {})].flatMap((s) => (s ? [s.playerName] : [])))), [board, opponent]);
  const box = useRef<HTMLElement>(null);
  useStory(box, 'five');
  const theirs = STARTER_SLOTS.flatMap((s) => (opponent?.lineup?.[s] ? [opponent.lineup[s]!] : []));
  const band = theirs.length ? spanBand(theirs[0]) : null;
  return (
    <section ref={box} className="d5i" style={band ? ({ '--opp': band.color, '--opp-ink': band.ink } as CSSProperties) : undefined}>
      <div className="d5i-goal">
        <h2>Beat {opponent ? `the ${opponent.short}` : 'the Machine'}</h2>
        <div className="d5i-five">
          {theirs.length
            ? theirs.map((s) => (
                <div key={s.id} className="d5i-face" title={maskName(s.playerName)}>
                  <NFace name={s.playerName} />
                  <FitShortName name={s.playerName} />
                </div>
              ))
            : STARTER_SLOTS.map((s) => <CardBack key={s} />)}
        </div>
        <p>{opponent ? 'Your five plays theirs. You get one try today.' : 'It builds a five out of the cards you don’t get. Then the two fives play one game.'}</p>
      </div>
      <div className="d5i-how">
        <h3>How it works</h3>
        <ol>
          <li>
            <div className="d5i-pic pack" aria-hidden>
              <PackPicture print={{ name: SLOT_NAME[first], lines: [`${cards} cards`], look: jokers ? 'gold' : undefined, pos: first }} />
            </div>
            <b>1. Open a pack</b>
            <span>{cards} players at one position{jokers ? ', sometimes a Joker' : ''}</span>
          </li>
          <li>
            <div className="d5i-pic keep" aria-hidden>
              <i />
              <i className="on" />
              <i />
            </div>
            <b>2. Keep one</b>
            <span>and pay his price in caps</span>
          </li>
          <li>
            <div className="d5i-pic" aria-hidden>
              <div className="d5i-cap">
                <i />
                <i />
                <i />
                <i />
                <i />
              </div>
            </div>
            <b>3. Stay under {whole(cap)}</b>
            <span>for all five, about {Math.round(cap / 5)} each</span>
          </li>
        </ol>
      </div>
      {star && <CardRead span={star} cap={cap} />}
      <div className="d5i-go">
        <Btn onClick={() => onStart(false)}>Start with the {SLOT_NAME[first].toLowerCase()}s</Btn>
        <button type="button" className="lk-inline" onClick={() => onStart(true)}>
          Don’t show this again
        </button>
      </div>
    </section>
  );
}
