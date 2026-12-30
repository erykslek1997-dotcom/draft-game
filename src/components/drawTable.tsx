import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import { headshotUrl } from '../data/headshots';
import { STARTER_SLOTS } from '../engine/positions';
import { primeOf } from '../engine/prime';
import type { Lineup } from '../engine/bestFive';
import { revealHand } from '../night/reveal';
import { Btn, CardBack, H3, NFace, SLOT_NAME, buzz, cx, fmtCaps } from '../night/ui';
import { reducedMotion } from '../settings';
import { maskName } from './bombMask';
import { deckSfx } from './deckSounds';

/** Draw Five's table: the deck, a dealt hand and the two fives face to face. Shared by the game (BestFive.tsx) and The Run (TheRun.tsx). */

/**
 * One tempo for the table (2026-10-22, playtest: "AI bardzo szybko dostaje karty i pickuje, tempo
 * jest rozjechane"). Your hand and the AI's are dealt the same way, card by card; the AI then
 * thinks for a beat and lifts its card, the way yours lifts when you take it.
 */
export const TEMPO = {
  /** Between two cards leaving the deck. */
  step: 580,
  /** One card's flight and turn. */
  flight: 1100,
  /** The AI looking at its hand. */
  think: 1550,
  /** A taken card held up before the table moves on (yours and the AI's). Playtest 2026-12-23:
   * "po wyborze nie widać co wybrało AI" — held longer, and its pick stays named above your next deal. */
  take: 2300,
  /** Your card lifting before the next deal. */
  pick: 900,
};

/** Tale of the tape: position by position before Submit. */
export function TaleOfTheTape({ yours, theirs, theirLabel }: { yours: Lineup; theirs: Lineup; theirLabel: string }) {
  const side = (p: PlayerSpan | undefined) =>
    p ? (
      <div className="pl">
        <NFace name={p.playerName} span={p} />
        <div>
          <b>{maskName(p.playerName)}</b>
          <small>
            {p.spanLabel}, {fmtCaps(p.fga)} caps
          </small>
        </div>
      </div>
    ) : null;
  return (
    <section>
      <H3 note={`you, ${theirLabel}`}>Tale of the tape</H3>
      <table className="tape">
        <tbody>
          {STARTER_SLOTS.map((s) => (
            <tr key={s}>
              <td>{side(yours[s])}</td>
              <td className="pos">{s}</td>
              <td className="r">{side(theirs[s])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const DEAL_STEP_MS = TEMPO.step;
const DEAL_FLIGHT_MS = TEMPO.flight;

/** One dealt card (deal animation A, 2026-09-30): it leaves the deck face down, flies to its place
 * and turns over as it lands. */
function DealtCard({ pile, fly, children }: { pile: RefObject<HTMLDivElement | null>; fly: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const from = pile.current;
    if (!fly || !el || !from || typeof el.animate !== 'function') return;
    const a = from.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    const dx = a.left + a.width / 2 - (b.left + b.width / 2);
    const dy = a.top + a.height / 2 - (b.top + b.height / 2);
    const scale = Math.min(1, a.width / Math.max(1, b.width));
    // It flies in face down with a slight turn, settles, then turns over on its own axis: half a
    // turn to edge-on, the face swaps in, the other half (2026-10-22: the flat squash read cheap).
    el.animate(
      [
        { transform: `perspective(900px) translate(${dx}px, ${dy}px) scale(${scale}) rotate(-8deg)`, easing: 'cubic-bezier(0.2, 0.8, 0.25, 1)' },
        { transform: 'perspective(900px) translate(0, -6px) scale(1.02) rotate(0deg)', offset: 0.5, easing: 'ease-out' },
        { transform: 'perspective(900px) translate(0, 0) scale(1) rotate(0deg)', offset: 0.58, easing: 'ease-in' },
        { transform: 'perspective(900px) rotateY(90deg)', offset: 0.74, easing: 'ease-out' },
        { transform: 'perspective(900px) rotateY(0deg)' },
      ],
      { duration: DEAL_FLIGHT_MS },
    );
    el.querySelector<HTMLElement>('.fly-back')?.animate([{ opacity: 1 }, { opacity: 1, offset: 0.739 }, { opacity: 0, offset: 0.74 }, { opacity: 0 }], { duration: DEAL_FLIGHT_MS, fill: 'none' });
    deckSfx.deal();
    const flip = window.setTimeout(() => deckSfx.flip(), DEAL_FLIGHT_MS * 0.66);
    return () => window.clearTimeout(flip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={ref} className="dealt">
      {children}
      {fly && (
        <span className="fly-back" aria-hidden>
          <CardBack />
        </span>
      )}
    </div>
  );
}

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
  open,
  joker,
  jokerId,
  daily,
  note,
  label,
  tip,
  onDone,
  renderCard,
}: {
  slot: Position;
  cards: PlayerSpan[];
  fresh: boolean;
  /** The AI's hand: dealt at once, no Draw button. */
  auto?: boolean;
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
  /** Somebody's first hand: it is dealt to him, no button. */
  open?: boolean;
  onDone: () => void;
  renderCard: (span: PlayerSpan) => ReactNode;
}) {
  const pile = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(fresh ? 0 : cards.length);
  const [drawing, setDrawing] = useState(false);
  useEffect(() => {
    if (!auto || !fresh || reducedMotion()) return;
    deckSfx.shuffle();
    setDrawing(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!open || !fresh || reducedMotion()) return;
    const id = window.setTimeout(() => {
      deckSfx.shuffle();
      if (pile.current) setReveal(pile.current.getBoundingClientRect());
    }, 450);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
  const handEl = useRef<HTMLDivElement>(null);
  const revealing = useRef<{ skip: () => void } | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useLayoutEffect(() => {
    if (!reveal || !handEl.current) return;
    const cells = [...handEl.current.querySelectorAll<HTMLElement>('.hand-f')];
    // A phone brings the whole hand above its bottom bar first, so no card turns out of sight.
    const box = handEl.current.getBoundingClientRect();
    const hidden = Math.min(box.bottom + 72 - window.innerHeight, box.top - 56);
    if (window.innerWidth <= 600 && hidden > 0) window.scrollBy({ top: hidden, behavior: 'smooth' });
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
      setShown(cards.length);
      onDone();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!drawing) return;
    if (shown >= cards.length) {
      const t = window.setTimeout(() => {
        setSettled(true);
        onDone();
        if (!auto) buzz();
      }, DEAL_FLIGHT_MS);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setShown((n) => n + 1), shown === 0 ? 250 : shown === cards.length - 1 ? DEAL_STEP_MS + 350 : DEAL_STEP_MS);
    return () => window.clearTimeout(t);
  }, [drawing, shown, cards.length, onDone, auto]);
  // Six cards stand in two rows: side by side they left a name three letters (2026-12-30, a reward in The Run).
  const n = cards.length, rows = cx(n >= 5 && 'n5', n > 5 && 'two'), cols = { '--n': n > 5 ? Math.ceil(n / 2) : n } as CSSProperties;
  if (settled || reveal) {
    return (
      <div
        ref={handEl}
        className={cx('hand', rows, reveal && 'rv')}
        style={cols}
        onClickCapture={(e) => {
          // a tap while the cards turn shows them all; it never picks one
          if (!revealing.current) return;
          e.stopPropagation();
          e.preventDefault();
          revealing.current.skip();
        }}
      >
        {/* a phone keeps the deck's row over the dealt hand, so the cards don't jump up when it would go */}
        <div className={cx('deal hand-deal', !reveal && tip === null && 'mute')} aria-hidden={tip && !reveal ? undefined : true}>
          <div>
            <CardBack />
          </div>
          <p className="hand-deal-t">{reveal && !open ? 'Tap to turn them all over' : tip === undefined ? "Tap a card to see what's left, again to draft him" : tip}</p>
        </div>
        {cards.map((c) => (
          <div key={c.id} className="hand-c">
            {/* the card and its reveal layers move together; the cell stays put as the empty slot */}
            <div className="hand-f">
              {renderCard(c)}
              {reveal && (
                <>
                  <span className="rv-lift" aria-hidden />
                  <span className="rv-back" aria-hidden>
                    <CardBack />
                  </span>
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
  return (
    <div className={cx('stage', rows, auto && 'auto')} style={cols}>
      {cards.map((c, i) =>
        i < shown ? (
          <DealtCard key={c.id} pile={pile} fly={drawing}>
            {renderCard(c)}
          </DealtCard>
        ) : (
          <div key={c.id} className="ph" aria-hidden>
            ?
          </div>
        ),
      )}
      {/* Once the hand is out, the phone drops the lone deck row (UI audit 2026-11-13). */}
      <div className={cx('deal', drawing && shown >= n && 'dealt', open && 'say')} aria-live="polite">
        <div ref={pile}>
          <CardBack />
        </div>
        {open ? null : !drawing ? (
          <Btn
            onClick={() => {
              deckSfx.shuffle();
              if (pile.current) setReveal(pile.current.getBoundingClientRect());
            }}
          >
            {label ?? `Draw ${n} ${plural}`}
          </Btn>
        ) : (
          <p>Dealing…</p>
        )}
        <p>
          {open ? (
            tip
          ) : note ? (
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
