import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import { headshotUrl } from '../data/headshots';
import { STARTER_SLOTS } from '../engine/positions';
import { primeOf } from '../engine/prime';
import type { Lineup } from '../engine/bestFive';
import { Pack, EmptyPack, type PackPrint } from '../night/Pack';
import { openHand, outOfPack, revealHand, type OpenHand } from '../night/reveal';
import { PrimeMini } from '../night/PrimeCard';
import { Btn, CardBack, H3, SLOT_NAME, buzz, cx } from '../night/ui';
import { reducedMotion } from '../settings';
import { deckSfx } from './deckSounds';

/** Draw Five's table: the deck, a dealt hand and the two fives face to face. Shared by the game (BestFive.tsx) and The Run (TheRun.tsx). */

/**
 * One tempo for the table (2026-10-22, playtest: "AI bardzo szybko dostaje karty i pickuje, tempo
 * jest rozjechane"). Your hand and the AI's come out of a pack the same way; the AI then thinks for a beat and lifts
 * its card, the way yours lifts when you take it.
 */
export const TEMPO = {
  /** The AI looking at its hand: its eyes go over the cards once, one after another. */
  think: 2200,
  /** A taken card held up before the table moves on (yours and the AI's). Playtest 2026-12-23:
   * "po wyborze nie widać co wybrało AI": held longer, and its pick stays named above your next deal.
   * 2026-12-30 (the cards go too fast, "zwłaszcza AI"): longer still, then the card flies to its row. */
  take: 2300,
  /** Your card lifting before the next deal. */
  pick: 800,
  /** Its pack and its cards take about 7 seconds; after this long something is wrong with them. */
  stuck: 15000,
};

/** Tale of the tape: position by position before Submit. Yours land face up, and theirs turn over one after another across from them. */
export function TaleOfTheTape({ yours, theirs, theirLabel }: { yours: Lineup; theirs: Lineup; theirLabel: string }) {
  useEffect(() => {
    if (reducedMotion()) return;
    const turns = STARTER_SLOTS.map((_, i) => window.setTimeout(() => deckSfx.flip(), 2000 + i * 420));
    return () => turns.forEach((t) => window.clearTimeout(t));
  }, []);
  const five = (x: Lineup, side: 'you' | 'them') =>
    STARTER_SLOTS.map((s, i) => (
      <div key={side + s} className={`vs-c ${side}`} style={{ '--i': i } as CSSProperties}>
        {x[s] && <PrimeMini span={x[s]!} pos={s} letters openable />}
        {side === 'them' && <CardBack />}
      </div>
    ));
  return (
    <section className="vs">
      <H3>Tale of the tape</H3>
      <p className="vs-who">Your five</p>
      <div className="vs-b">
        {five(yours, 'you')}
        {STARTER_SLOTS.map((s, i) => (
          <b key={s} className="vs-pos" style={{ '--i': i } as CSSProperties}>
            {s}
          </b>
        ))}
        {five(theirs, 'them')}
      </div>
      <p className="vs-who">{theirLabel}</p>
    </section>
  );
}

/** He has a mouse: he clicks, everybody else taps. */
const MOUSE = typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches;
/** A card face down leans towards the mouse, and its foil shines where the mouse is. */
function tilt(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return;
  const el = e.currentTarget, r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  for (const [k, v] of [['--ty', `${((x - 0.5) * 22).toFixed(1)}deg`], ['--tx', `${((0.5 - y) * 14).toFixed(1)}deg`], ['--mx', `${(x * 100).toFixed(0)}%`], ['--my', `${(y * 100).toFixed(0)}%`]]) el.style.setProperty(k, v);
}
const flat = (e: PointerEvent<HTMLElement>) => ['--tx', '--ty'].forEach((k) => e.currentTarget.style.removeProperty(k));
/** Which way it turns: the edge under the finger goes down first. */
const sideOf = (e: MouseEvent<HTMLElement>) => {
  const r = e.currentTarget.getBoundingClientRect();
  return e.clientX && e.clientX < r.left + r.width / 2 ? -1 : 1;
};
/**
 * A position's cards (mockups `#start` / `#pick`): face down until "Draw", then each card flies from
 * the deck and turns over, and the hand opens. A position seen before shows its cards face up.
 * Reduced motion deals them face up at once.
 */
export function DeckHand({
  slot,
  cards,
  fresh,
  auto,
  onSkip,
  pack,
  onOpen,
  joker,
  jokerId,
  daily,
  note,
  label,
  tip,
  ask,
  onDone,
  renderCard,
}: {
  slot: Position;
  cards: PlayerSpan[];
  fresh: boolean;
  /** The Machine's hand: its pack opens and its cards turn by themselves; `onSkip` is its button. */
  auto?: 'deal' | 'think' | 'take';
  onSkip?: () => void;
  joker: boolean;
  /** The face-down Joker's card: he turns at a fixed moment, so the order never gives him away. */
  jokerId?: string;
  daily: boolean;
  /** The line under the deck in place of the caps note. */
  note?: ReactNode;
  /** What the button draws, when it isn't one position. */
  label?: string;
  /** The line beside the open hand; null: there is nothing to say. */
  tip?: ReactNode;
  /** The card you picked out: what is left after him, and the button. Beside the cards on a computer, where it moves nothing. */
  ask?: ReactNode;
  /** The cards come in a pack that you tear open, and you turn them over yourself; `onOpen` when they are out of it. */
  pack?: PackPrint;
  onOpen?: () => void;
  onDone: () => void;
  renderCard: (span: PlayerSpan) => ReactNode;
}) {
  const pile = useRef<HTMLDivElement>(null);
  const [settled, setSettled] = useState(!fresh);
  // The photos load and decode while the cards still lie face down, so none arrives mid-flight
  // (2026-12-23, the user on Android: "przycina / szarpie").
  const photos = useRef<HTMLImageElement[]>([]);
  useEffect(() => {
    if (!fresh) return;
    photos.current = cards.flatMap((c) => {
      const src = c.id === jokerId ? null : headshotUrl(c.playerName);
      if (!src) return [];
      const img = new Image();
      img.src = src;
      img.decode?.().catch(() => undefined);
      return [img];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Your own hand is revealed (`night/reveal.ts`); the AI's is dealt as before.
  const [reveal, setReveal] = useState<DOMRect | null>(null);
  /** Somebody at 95 or more; who hides behind the Joker stays his secret. */
  const star = cards.some((c) => c.id !== jokerId && primeOf(c) >= 95);
  const handEl = useRef<HTMLDivElement>(null);
  const revealing = useRef<{ skip: () => void } | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  /** Out of the pack, and so many of them still lie face down (-1: still on their way). */
  const [down, setDown] = useState(-1);
  const yours = useRef<OpenHand | null>(null), dragged = useRef(false);
  useLayoutEffect(() => {
    if (!reveal || !handEl.current) return;
    const cells = [...handEl.current.querySelectorAll<HTMLElement>('.hand-f')];
    // A phone brings the whole hand above its bottom bar first, so no card turns out of sight.
    const box = handEl.current.getBoundingClientRect();
    const hidden = Math.min(box.bottom + 60 - window.innerHeight, box.top - 56);
    if (window.innerWidth <= 600 && hidden > 12) window.scrollBy({ top: hidden, behavior: 'smooth' });
    if (pack) {
      const torn = handEl.current.querySelector<HTMLElement>('.pk-empty'), to = torn?.getBoundingClientRect();
      // the empty pack goes to the side, where the deck lies in other games
      if (torn && to?.width) {
        const at = `translate(${reveal.left + reveal.width / 2 - to.left - to.width / 2}px, ${reveal.top + reveal.height / 2 - to.top - to.height / 2}px)`, k = reveal.width / to.width, stay = outOfPack(cards.length), ms = stay + 860;
        // it gives under them as they jump, then goes
        torn.animate(
          [
            { transform: `${at} scale(${k})`, easing: 'ease-out' },
            { transform: `${at} scale(${k * 0.97}, ${k * 0.985})`, offset: 130 / ms, easing: 'ease-in-out' },
            { transform: `${at} scale(${k})`, offset: 420 / ms },
            { transform: `${at} scale(${k})`, offset: stay / ms, easing: 'cubic-bezier(0.5, 0, 0.14, 1)' },
            { transform: 'none' },
          ],
          { duration: ms, fill: 'backwards' },
        );
      }
      for (const el of cells) for (const b of el.querySelectorAll<HTMLElement>('.card')) b.inert = true;
      const run = openHand(
        cells.map((el, i) => ({ el, prime: cards[i].id === jokerId ? null : primeOf(cards[i]) })),
        reveal,
        setDown,
        () => {
          for (const el of cells) for (const b of el.querySelectorAll<HTMLElement>('.card')) b.inert = false;
          yours.current = null;
          setReveal(null);
          setSettled(true);
          done.current();
          if (!auto) buzz();
        },
        !!auto,
      );
      yours.current = run;
      // Enter goes on from the pack to its cards
      if (!auto) handEl.current.querySelector<HTMLElement>('.rv-back')?.focus({ preventScroll: true });
      return () => run.cancel();
    }
    const deck = handEl.current.querySelector<HTMLElement>('.hand-deal .back');
    const run = revealHand(
      cells.map((el, i) => ({ el, prime: cards[i].id === jokerId ? null : primeOf(cards[i]) })),
      // the deck stays beside the hand (over it on a phone); its last place stands in if it's hidden
      () => (deck?.offsetParent ? deck.getBoundingClientRect() : reveal),
      deck?.offsetParent ? deck : null,
      () => {
        revealing.current = null;
        setReveal(null);
        setSettled(true);
        done.current();
        buzz();
      },
    );
    revealing.current = run;
    return () => run.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);
  useEffect(() => {
    if (fresh && reducedMotion()) {
      setSettled(true);
      onDone();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // skipped before its cards were out: they lie there face up
  useEffect(() => {
    if (!auto || auto === 'deal' || settled) return;
    yours.current?.cancel();
    yours.current = null;
    setReveal(null);
    setSettled(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);
  // Six cards stand in two rows: side by side they left a name three letters (2026-12-30, a reward in The Run).
  const n = cards.length, rows = cx(n >= 5 && 'n5', n > 5 && 'two'), cols = { '--n': n > 5 ? Math.ceil(n / 2) : n } as CSSProperties;
  if (settled || reveal) {
    return (
      <div
        ref={handEl}
        className={cx('hand', rows, reveal && 'rv', pack && 'packed', reveal && pack && 'yours', auto && 'ai-hand', auto === 'think' && 'think')}
        style={cols}
        onPointerDown={() => (dragged.current = false)}
        onPointerMove={(e) => {
          // a finger or a mouse held down over them turns each one it passes
          if (auto || !yours.current || !e.buttons) return;
          const c = document.elementFromPoint(e.clientX, e.clientY)?.closest('.hand-c'), i = c ? [...handEl.current!.querySelectorAll('.hand-c')].indexOf(c) : -1;
          if (i >= 0 && yours.current.turn(i, Math.sign(e.movementX) || 1)) dragged.current = true;
        }}
        onClickCapture={(e) => {
          // only its button skips: a second click on your own card landed here and jumped over the Machine's whole turn
          if (onSkip) return void ((e.target as Element).closest('.btn') && onSkip());
          // a tap while the cards turn shows them all; it never picks one
          if (!revealing.current) return;
          e.stopPropagation();
          e.preventDefault();
          revealing.current.skip();
        }}
      >
        {/* a phone keeps the deck's row over the dealt hand, so the cards don't jump up when it would go */}
        <div className={cx('deal hand-deal', !reveal && !onSkip && tip === null && !ask && 'mute', !!ask && 'asks')} aria-hidden={onSkip || (reveal ? pack : tip) ? undefined : true}>
          <div>{pack ? <EmptyPack print={pack} light={reveal ? (star ? 'star' : 'plain') : undefined} /> : <CardBack />}</div>
          {onSkip ? (
            <>
              <p className="hand-deal-t">{tip}</p>
              <Btn kind="line">Skip</Btn>
            </>
          ) : reveal && pack ? (
            <>
              <p className="hand-deal-t">{MOUSE ? 'Click a card to turn it over' : 'Tap a card to turn it over'}</p>
              <Btn kind="line" disabled={down < 0} onClick={() => yours.current?.all()}>
                Turn all
              </Btn>
            </>
          ) : (
            <>
            {ask && <div className="hand-ask">{ask}</div>}
            <p className="hand-deal-t">{reveal ? 'Tap to turn them all over' : tip === undefined ? "Tap a card to see what's left, again to draft him" : tip}</p>
            </>
          )}
        </div>
        {cards.map((c, i) => (
          <div key={c.id} className="hand-c" style={{ '--i': i } as CSSProperties}>
            {/* the card and its reveal layers move together; the cell stays put as the empty slot */}
            <div className="hand-f">
              {renderCard(c)}
              {reveal && (
                <>
                  <span className="rv-lift" aria-hidden />
                  {pack ? (
                    <button type="button" className="rv-back" tabIndex={auto ? -1 : undefined} aria-label={`Turn over card ${i + 1} of ${n}`} onPointerMove={tilt} onPointerLeave={flat} onClick={(e) => !dragged.current && yours.current?.turn(i, sideOf(e))}>
                      <CardBack />
                    </button>
                  ) : (
                    <span className="rv-back" aria-hidden>
                      <CardBack />
                    </span>
                  )}
                  {pack && (
                    <span className="rv-gleam" aria-hidden>
                      <i />
                    </span>
                  )}
                  <span className="rv-shade" aria-hidden />
                  <span className="rv-shine" aria-hidden>
                    <i />
                  </span>
                  <span className="rv-flash" aria-hidden />
                  <span className="rv-ring" aria-hidden />
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }
  const plural = SLOT_NAME[slot].toLowerCase() + 's';
  if (pack)
    return (
      <Pack
        print={pack}
        star={star}
        label={auto ? 'The Machine’s pack' : `Open the pack, ${n} ${plural}`}
        auto={!!auto}
        onOpen={(from) => {
          onOpen?.();
          setReveal(from);
        }}
      />
    );
  return (
    <div className={cx('stage', rows)} style={cols}>
      {cards.map((c) => (
        <div key={c.id} className="ph" aria-hidden>
          ?
        </div>
      ))}
      <div className="deal">
        <div ref={pile}>
          <CardBack />
        </div>
        <Btn
          onClick={() => {
            deckSfx.shuffle();
            if (pile.current) setReveal(pile.current.getBoundingClientRect());
          }}
        >
          {label ?? `Draw ${n} ${plural}`}
        </Btn>
        <p>
          {note ? (
            note
          ) : daily && joker ? (
            <>
              A gold Joker hides in this hand: <b>50% legend, 50% scrub</b>.
            </>
          ) : daily ? (
            <>
              A gold Joker may hide in today’s hands: <b>50% legend, 50% scrub</b>.
            </>
          ) : (
            'Every player costs his shots a game in caps.'
          )}
        </p>
      </div>
    </div>
  );
}
