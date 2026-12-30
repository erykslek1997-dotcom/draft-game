import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { BRAND } from '../brand';
import { FILM_CAP, FILM_FIVE, FILM_GAME, FILM_SHAQ, type FilmCard } from '../components/firstFilmCards';
import { headshotUrl } from '../data/headshots';
import { reducedMotion } from '../settings';
import { cx, fmtCaps } from './frame';
import { GOLD, flare, useGround } from './groundMood';

/**
 * What the game is, for somebody who has just come in (2026-12-30, the user: "zrobienie intro wprowadzającego jak rozpoznaje że ktoś wchodzi
 * pierwszy raz"): twelve seconds with the game's own cards, once. Three men at their best, five who cost too much and five who don't, their
 * game to the last second, and the button into his own. A tap goes on, Skip goes to the menu. With reduced motion nothing moves and he
 * turns the pages himself.
 */
const PAGES = [
  { ms: 3900, head: 'Every player at his best', line: 'Jordan is from 1990 to 1992, LeBron from 2012 to 2014, Curry from 2014 to 2016.' },
  { ms: 5600, head: `Buy five with ${FILM_CAP} caps`, line: `With Shaq they cost ${costOf([...FILM_FIVE.slice(0, 4), FILM_SHAQ])}. With Ben Wallace they cost ${costOf(FILM_FIVE)}.` },
  { ms: 0, head: 'Then play the game', line: 'You set the defense and the attack, and you call the time-outs.' },
];
const LAST = PAGES.length - 1, GAME_MS = 3200;
/** The fan of the first page: who is in it, in the order they come. */
const FAN = [1, 3, 0], SIDE = [0, 1, -1];
/** The second page: who has been bought, and when. */
const BOUGHT: { at: number; ids: number[]; shaq?: boolean }[] = [{ at: 0, ids: [] }, { at: 600, ids: [0, 1, 3] }, { at: 950, ids: [0, 1, 2, 3] }, { at: 1400, ids: [0, 1, 2, 3], shaq: true }, { at: 3450, ids: [0, 1, 2, 3, 4] }];
const SPOTS = ['PG', 'SG', 'SF', 'PF', 'C'], LETTERS = ['OFF', 'DEF', 'SHT', 'REB', 'PLY'];

function costOf(cards: FilmCard[]): string {
  return fmtCaps(cards.reduce((s, c) => s + c.caps, 0));
}
const tone = (g: string) => (g[0] === 'S' || g[0] === 'A' ? 'hi' : g[0] === 'D' || g[0] === 'F' ? 'lo' : undefined);
const Photo = ({ of }: { of: FilmCard }) => <img src={headshotUrl(of.name) ?? undefined} alt="" decoding="async" />;

/** `PrimeCard` without the player data, which is still on its way. */
const Big = ({ of, side, turn }: { of: FilmCard; side: number; turn: number }) => (
  <div className={cx('card', 'pcard', of.prime >= 95 && 'gold')} data-spot={of.pos} style={{ '--team': of.colour, '--side': side, '--turn': turn } as CSSProperties}>
    <div className="pc-lab">
      <div className="pc-lab-l">
        <span>
          {of.years}, {of.team}
          <i>, {of.pos}</i>
        </span>
        <b>{of.name}</b>
      </div>
      <div className="pc-lab-r">
        <span>PRIME</span>
        <b>{of.prime}</b>
      </div>
    </div>
    <div className="pc-win">
      <Photo of={of} />
    </div>
    <ul className="pc-rep">
      {of.letters.map((g, i) => (
        <li key={LETTERS[i]}>
          <b className={tone(g)}>{g}</b>
          <span>{LETTERS[i]}</span>
        </li>
      ))}
    </ul>
    <div className="pc-bar">
      <b>{fmtCaps(of.caps)}</b>
      <span>CAPS</span>
    </div>
  </div>
);

/** `value`, on its way there from what it was. */
function useCount(value: number, ms = 260): number {
  const [shown, setShown] = useState(value), now = useRef(value);
  useEffect(() => {
    const from = now.current, t0 = performance.now();
    if (from === value) return;
    let f = 0;
    const tick = () => {
      const k = reducedMotion() ? 1 : Math.min(1, (performance.now() - t0) / ms);
      now.current = from + (value - from) * k;
      setShown(now.current);
      if (k < 1) f = requestAnimationFrame(tick);
    };
    f = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(f);
  }, [value, ms]);
  return shown;
}

function Caps({ cost }: { cost: number }) {
  const n = useCount(cost), over = n > FILM_CAP;
  return (
    <div className={cx('ff-cap', over && 'over')}>
      <p>
        <b>{fmtCaps(n)}</b> of {FILM_CAP} caps
        <em>{over ? `${fmtCaps(n - FILM_CAP)} over` : `${fmtCaps(FILM_CAP - n)} left`}</em>
      </p>
      <i>
        <u style={{ transform: `scaleX(${Math.min(1, n / FILM_CAP)})` }} />
      </i>
    </div>
  );
}

function Score({ share }: { share: number }) {
  const q = Math.min(3, Math.floor(share * 4)), k = share * 4 - q, [a, b] = FILM_GAME[q], [c, d] = FILM_GAME[q + 1], over = share >= 1;
  const left = Math.ceil(720 * (1 - k)), clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <div className={cx('ff-score', over && 'over')}>
      <p>
        <span>Your five</span>
        <b>{Math.round(a + (c - a) * k)}</b>
      </p>
      <small>{over ? 'Final' : `Q${q + 1} ${clock}`}</small>
      <p>
        <b>{Math.round(b + (d - b) * k)}</b>
        <span>The Machine</span>
      </p>
    </div>
  );
}

export function FirstFilm({ onPlay, onSkip, onStill }: { onPlay: () => void; onSkip: () => void; onStill: () => void }) {
  const [still] = useState(reducedMotion), [page, setPage] = useState(0), [ready, setReady] = useState(still), [bought, setBought] = useState(0), [share, setShare] = useState(0);
  const stage = useRef<HTMLDivElement>(null), play = useRef<HTMLButtonElement>(null), keys = useRef(false);
  const deal = BOUGHT[page === LAST || (still && page === 1) ? BOUGHT.length - 1 : page === 1 ? bought : 0], over = share >= 1;
  const cost = deal.ids.reduce((s, i) => s + FILM_FIVE[i].caps, deal.shaq ? FILM_SHAQ.caps : 0);
  useGround({ seam: over ? GOLD : undefined });
  const next = useCallback(() => (page < LAST ? setPage(page + 1) : setShare(1)), [page]);

  // the first card waits for its photo, not for long
  useEffect(() => {
    if (ready) return;
    let on = true;
    const go = () => on && setReady(true), t = setTimeout(go, 1500);
    Promise.all([...FAN.map((i) => FILM_FIVE[i]), FILM_FIVE[2], FILM_SHAQ, FILM_FIVE[4]].map((c, n) => {
      const src = headshotUrl(c.name), img = new Image();
      if (src) img.src = src;
      return n < FAN.length && src ? img.decode().catch(() => {}) : null;
    })).then(go);
    return () => ((on = false), clearTimeout(t));
  }, [ready]);

  useEffect(() => {
    if (still || !ready || page === LAST) return;
    const timers = [setTimeout(next, PAGES[page].ms), ...(page === 1 ? BOUGHT.map((b, i) => setTimeout(() => setBought((n) => Math.max(n, i)), b.at)) : [])];
    return () => timers.forEach(clearTimeout);
  }, [still, ready, page, next]);

  // the game itself is made ready while nothing moves: all three men are there, Shaq is too expensive, the score is final
  useEffect(() => {
    const wait = page === 0 ? 1850 : page === 1 ? 500 : 60;
    if (!ready || (page === 1 && !still && !BOUGHT[bought].shaq) || (page === LAST && !over)) return;
    const t = setTimeout(onStill, wait);
    return () => clearTimeout(t);
  }, [ready, still, page, bought, over, onStill]);

  // the game: the score runs, the last of it counts slower
  useEffect(() => {
    if (page !== LAST) return;
    if (keys.current) play.current?.focus({ preventScroll: true });
    if (still) return setShare(1);
    let f = 0;
    const t0 = performance.now() + 350;
    const tick = () => {
      const k = Math.max(0, Math.min(1, (performance.now() - t0) / GAME_MS)), s = 1 - (1 - k) ** 1.6;
      setShare((was) => (was >= 1 ? 1 : Math.max(was, s)));
      if (k < 1) f = requestAnimationFrame(tick);
    };
    f = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(f);
  }, [page, still]);
  useEffect(() => void (over && !still && flare()), [over, still]);

  // the three of the fan go to their places in the five
  useLayoutEffect(() => {
    const box = stage.current;
    if (page !== 1 || still || !box || typeof box.animate !== 'function') return;
    for (const el of box.querySelectorAll<HTMLElement>('.ff-fan > .card')) {
      const at = box.querySelector(`.ff-slot[data-spot="${el.dataset.spot}"]`)?.getBoundingClientRect(), a = el.getBoundingClientRect(), look = getComputedStyle(el), m = new DOMMatrixReadOnly(look.transform);
      if (!at || !a.width) continue;
      const x = at.left + at.width / 2 - (a.left + a.width / 2 - m.m41), y = at.top + at.height / 2 - (a.top + a.height / 2 - m.m42), s = at.width / el.offsetWidth;
      const to = { transform: `translate(${x}px, ${y}px) scale(${s})`, opacity: look.opacity };
      // the small card is under him before he fades, on a slow phone too
      el.animate([{ transform: look.transform, opacity: look.opacity }, to], { duration: 440, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)', fill: 'forwards' }).onfinish = () => {
        setBought((n) => Math.max(n, 1));
        el.animate([to, { ...to, opacity: 0 }], { duration: 160, delay: 40, fill: 'both' });
      };
    }
  }, [page, still]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      keys.current = true;
      if (e.key === 'Escape') onSkip();
      else if ((e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') && !(e.target as HTMLElement).closest?.('button')) next();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [next, onSkip]);

  const { head, line } = PAGES[page];
  return (
    <div className="nt">
      <main className={cx('ff', ready && 'on')} onClick={next}>
        <div className="ff-top">
          <b>
            {BRAND.slice(0, 5)}
            <i>{BRAND.slice(5)}</i>
          </b>
          <button type="button" onClick={(e) => (e.stopPropagation(), onSkip())}>
            Skip
          </button>
        </div>
        <div className="ff-pages" aria-hidden>
          {PAGES.map((p, i) => (
            <i key={p.head} className={i < page || (i === page && (still || i === LAST)) ? 'full' : i === page && ready ? 'runs' : undefined}>
              <u style={{ animationDuration: `${p.ms}ms` }} />
            </i>
          ))}
        </div>
        <div className="ff-say" aria-live="polite">
          <div key={page}>
            <h1>{head}</h1>
            <p>{line}</p>
          </div>
        </div>
        <div className="ff-stage" ref={stage} aria-hidden>
          <div className={cx('ff-line', page > 0 && 'on')}>{page === LAST ? <Score share={share} /> : <Caps cost={cost} />}</div>
          <div className={cx('ff-five', page > 0 && 'on')}>
            {SPOTS.map((spot, i) => {
              const c = FILM_FIVE[i], here = deal.ids.includes(i), shaq = i === 4 && page === 1 && (deal.shaq || (here && !still && bought === BOUGHT.length - 1));
              return (
                <div key={spot} className="ff-slot" data-spot={spot}>
                  <span>{spot}</span>
                  {here && <Small of={c} pts={page === LAST ? (over ? c.pts : Math.floor(c.pts * share)) : undefined} />}
                  {shaq && <Small of={FILM_SHAQ} out={here} />}
                </div>
              );
            })}
          </div>
          {(page === 0 || (page === 1 && !still)) && (
            <div className="ff-fan">{ready && FAN.map((i, n) => <Big key={SPOTS[i]} of={FILM_FIVE[i]} side={SIDE[n]} turn={n} />)}</div>
          )}
        </div>
        <div className="ff-foot">
          {page === LAST ? (
            <button type="button" className="f3-go" ref={play} onClick={(e) => (e.stopPropagation(), onPlay())}>
              Play
            </button>
          ) : (
            still && (
              <button type="button" className="f3-go" onClick={(e) => (e.stopPropagation(), next())}>
                Next
              </button>
            )
          )}
        </div>
      </main>
    </div>
  );
}

/** His card in the five: the photo, the name, and what he costs or scores. */
function Small({ of, out, pts }: { of: FilmCard; out?: boolean; pts?: number }) {
  return (
    <div className={cx('ff-small', out && 'out')} style={{ '--team': of.colour } as CSSProperties}>
      <i>
        <Photo of={of} />
      </i>
      <b>{of.short}</b>
      <span key={pts === undefined ? 'caps' : 'pts'}>{pts === undefined ? fmtCaps(of.caps) : `${pts} pts`}</span>
    </div>
  );
}
