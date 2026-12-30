import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { BRAND } from '../brand';
import { FILM_BEFORE, FILM_CAP, FILM_FIVE, FILM_GAME, FILM_SHAQ, type FilmCard } from '../components/firstFilmCards';
import { headshotUrl } from '../data/headshots';
import { reducedMotion } from '../settings';
import PLAY from './filmPlay.json';
import { cx, fmtCaps } from './frame';
import { GOLD, flare, useGround } from './groundMood';

/**
 * What the game is, for somebody who has just come in (2026-12-30, the user: "zrobienie intro wprowadzającego jak rozpoznaje że ktoś wchodzi
 * pierwszy raz", then "Dopracuj intro"): fifteen seconds with the game's own cards, once. Three men at their best, one after another. Five who
 * cost too much and five who don't. Their game, with its last shot on the floor of the live game, and the button into his own. A tap goes
 * on, Skip goes to the menu. With reduced motion nothing moves and he turns the pages himself.
 */
const PAGES = [{ ms: 4000, head: 'Every player at his best' }, { ms: 5400, head: `Buy five with ${FILM_CAP} caps` }, { ms: 0, head: 'Then play the game' }];
/** On the third page the score runs to the last shot first, then the shot, and the five with their points after a look at it. */
const LAST = PAGES.length - 1, GAME_MS = 1700, LOOK_MS = 1250;
/** The first page: who comes, in what order, and where he goes when the next one comes. */
const FAN = [1, 3, 0], SIDE = [-1, 1, 0];
/** The second page: who has been bought, and when. */
const BOUGHT: { at: number; ids: number[]; shaq?: boolean }[] = [{ at: 0, ids: [] }, { at: 600, ids: [0, 1, 3] }, { at: 950, ids: [0, 1, 2, 3] }, { at: 1650, ids: [0, 1, 2, 3], shaq: true }, { at: 3500, ids: [0, 1, 2, 3, 4] }];
const SPOTS = ['PG', 'SG', 'SF', 'PF', 'C'], LETTERS = ['OFF', 'DEF', 'SHT', 'REB', 'PLY'];

const over = (cards: FilmCard[]) => cards.reduce((s, c) => s + c.caps, 0) - FILM_CAP;
/** The years of a card, as people say them. */
const spoken = (years: string) => `${years.slice(0, 4)} to ${years.slice(0, 2)}${years.slice(-2)}`;
const LINES = {
  still: `Jordan is from ${spoken(FILM_FIVE[1].years)}, LeBron from ${spoken(FILM_FIVE[3].years)}, Curry from ${spoken(FILM_FIVE[0].years)}.`,
  one: `Jordan alone costs ${fmtCaps(FILM_FIVE[1].caps)}.`,
  shaq: `With Shaq it is ${fmtCaps(over([...FILM_FIVE.slice(0, 4), FILM_SHAQ]))} too much.`,
  fits: `Ben Wallace fits, with ${fmtCaps(-over(FILM_FIVE))} left.`,
  game: 'You set the defense and the attack, and you call the time-outs.',
  yours: 'Now pick your own five.',
};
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

/** The score runs through the quarters to the last shot. Then the clock is the one of the play under it. */
function Score({ over }: { over: boolean }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (over) return;
    let f = 0;
    const t0 = performance.now(), tick = () => (setT(performance.now() - t0), (f = requestAnimationFrame(tick)));
    f = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(f);
  }, [over]);
  const share = Math.min(1, Math.max(0, (t - 200) / (GAME_MS - 500))), q = Math.min(3, Math.floor(share * 4)), k = share * 4 - q, [a, b] = FILM_GAME[q], [c, d] = q === 3 ? FILM_BEFORE : FILM_GAME[q + 1];
  const left = Math.max(PLAY.ms / 1000, 720 * (1 - k)), last = Math.max(0, PLAY.ms - Math.max(0, t - GAME_MS)) / 1000;
  const clock = share < 1 ? `Q${q + 1} ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : `Q4 ${last.toFixed(1)}`;
  const [ours, theirs] = over ? FILM_GAME[4] : [Math.round(a + (c - a) * k), Math.round(b + (d - b) * k)];
  return (
    <div className={cx('ff-score', over && 'over')}>
      <p>
        <span>Your five</span>
        <b>{ours}</b>
      </p>
      <small className={cx(!over && share >= 1 && 'late')}>{over ? 'Final' : clock}</small>
      <p>
        <b>{theirs}</b>
        <span>The Machine</span>
      </p>
    </div>
  );
}

/** Ours and theirs, in the order of the frames. */
const FACES = [...FILM_FIVE.map((c) => c.name), ...PLAY.foes];
/**
 * The last trip of their game, written down from the floor of the live game (`scripts/recordFirstFilm.ts`). The browser moves the men by
 * itself, so they keep running while the page behind them gets the player's own game ready.
 */
const Floor = memo(function Floor({ over, onOver }: { over: boolean; onOver: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!, ft = el.clientWidth / 50, f = PLAY.frames, all: Animation[] = [], when: KeyframeAnimationOptions = { duration: PLAY.ms, delay: GAME_MS, fill: 'both' };
    const move = (x: Element | null, at: (p: number[]) => Keyframe) => x?.animate && all.push(x.animate(f.map((p, k) => ({ ...at(p), offset: Math.min(1, k === f.length - 1 ? 1 : (k * 100) / PLAY.ms) })), when));
    el.querySelectorAll('.ff-man').forEach((x, i) => {
      move(x, (p) => ({ transform: `translate(${p[4 + 2 * i] * ft}px, ${p[5 + 2 * i] * ft}px)` }));
      if (i < 5) move(x.querySelector('em'), (p) => ({ opacity: p[3] === i ? 1 : 0 }));
    });
    move(el.querySelector('.ff-ball'), (p) => ({ transform: `translate(${p[0] * ft}px, ${(p[1] - 1.6 * p[2]) * ft}px) scale(${1 + 0.8 * p[2]})` }));
    const t = setTimeout(onOver, GAME_MS + PLAY.ms);
    // the window has another size: the end of it, not men beside the floor
    window.addEventListener('resize', onOver);
    return () => (clearTimeout(t), window.removeEventListener('resize', onOver), all.forEach((a) => a.cancel()));
  }, [onOver]);
  return (
    <div className="ff-court" ref={box}>
      <svg viewBox="0 0 50 47">
        <path d="M17 0V19H33V0M31 19A6 6 0 0 1 19 19M3 0V14A23.75 23.75 0 0 0 47 14V0M22 4H28M31 47A6 6 0 0 0 19 47" />
        <circle cx="25" cy="5.25" r="0.75" />
      </svg>
      {FACES.map((name, i) => (
        <div key={name} className={cx('ff-man', i > 4 && 'foe')} style={i < 5 ? ({ '--team': FILM_FIVE[i].colour } as CSSProperties) : undefined}>
          {i < 5 && (
            <em>
              <b>{FILM_FIVE[i].short}</b>
            </em>
          )}
          <i>
            <img src={headshotUrl(name) ?? undefined} alt="" decoding="async" />
          </i>
        </div>
      ))}
      <u className="ff-ball" />
      {over && <i className="ff-rim" />}
      {over && <strong className="ff-two">+2</strong>}
    </div>
  );
});

export function FirstFilm({ onPlay, onSkip, onStill }: { onPlay: () => void; onSkip: () => void; onStill: () => void }) {
  const [still] = useState(reducedMotion), [page, setPage] = useState(0), [ready, setReady] = useState(still), [bought, setBought] = useState(0), [over, setOver] = useState(false), [shown, setShown] = useState(false);
  const stage = useRef<HTMLDivElement>(null), play = useRef<HTMLButtonElement>(null), keys = useRef(false);
  const deal = BOUGHT[page === LAST || (still && page === 1) ? BOUGHT.length - 1 : page === 1 ? bought : 0];
  const cost = deal.ids.reduce((s, i) => s + FILM_FIVE[i].caps, deal.shaq ? FILM_SHAQ.caps : 0);
  useGround({ seam: over ? GOLD : undefined });
  const next = useCallback(() => (page < LAST ? setPage(page + 1) : (setOver(true), setShown(true))), [page]);
  const fell = useCallback(() => setOver(true), []);

  // the first card waits for its photo, not for long
  useEffect(() => {
    if (ready) return;
    let on = true;
    const go = () => on && setReady(true), t = setTimeout(go, 1500);
    Promise.all([...FAN.map((i) => FILM_FIVE[i].name), FILM_FIVE[2].name, FILM_SHAQ.name, FILM_FIVE[4].name, ...PLAY.foes].map((name, n) => {
      const src = headshotUrl(name), img = new Image();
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

  // the game itself is made ready while the browser moves things by itself, or nothing moves: the three men, Shaq is too expensive, the score is final
  useEffect(() => {
    const wait = page === 0 ? 600 : page === 1 ? 500 : 60;
    if (!ready || (page === 1 && !still && !BOUGHT[bought].shaq) || (page === LAST && !over)) return;
    const t = setTimeout(onStill, wait);
    return () => clearTimeout(t);
  }, [ready, still, page, bought, over, onStill]);

  // the last page: the floor says when the shot fell, and after a look at it they get their points
  useEffect(() => {
    if (page !== LAST) return;
    if (keys.current) play.current?.focus({ preventScroll: true });
    if (still) (setOver(true), setShown(true));
  }, [page, still]);
  useEffect(() => {
    if (!over || shown) return;
    const t = setTimeout(() => setShown(true), LOOK_MS);
    return () => clearTimeout(t);
  }, [over, shown]);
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

  const { head } = PAGES[page], line = page === LAST ? (shown ? LINES.yours : LINES.game) : page === 1 ? (still ? `${LINES.shaq} Ben Wallace fits.` : deal.shaq ? LINES.shaq : deal.ids.length === 5 ? LINES.fits : LINES.one) : LINES.still, floor = page === LAST && !shown;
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
            {page === 0 && !still ? (
              <p className="ff-turns">
                {FAN.map((i, n) => (
                  <span key={i} style={{ '--turn': n } as CSSProperties}>
                    {FILM_FIVE[i].name}, {spoken(FILM_FIVE[i].years)}
                  </span>
                ))}
              </p>
            ) : (
              <p key={line}>{line}</p>
            )}
          </div>
        </div>
        <div className="ff-stage" ref={stage} aria-hidden>
          <div className={cx('ff-line', page > 0 && 'on')}>{page === LAST ? <Score over={over} /> : <Caps cost={cost} />}</div>
          <div className="ff-body">
            {floor && (
              <div className={cx('ff-floor', over && 'over')}>
                <Floor over={over} onOver={fell} />
              </div>
            )}
            {!floor && (
              <div key={page === LAST ? 'pts' : 'caps'} className={cx('ff-five', page > 0 && 'on', page === LAST && 'pts')}>
                {SPOTS.map((spot, i) => {
                  const c = FILM_FIVE[i], here = deal.ids.includes(i), shaq = i === 4 && page === 1 && (deal.shaq || (here && !still && bought === BOUGHT.length - 1));
                  return (
                    <div key={spot} className="ff-slot" data-spot={spot} style={{ '--turn': i } as CSSProperties}>
                      <span>{spot}</span>
                      {here && <Small of={c} pts={page === LAST ? c.pts : undefined} />}
                      {shaq && <Small of={FILM_SHAQ} out={here} over={!here} />}
                    </div>
                  );
                })}
              </div>
            )}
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
function Small({ of, out, over, pts }: { of: FilmCard; out?: boolean; over?: boolean; pts?: number }) {
  return (
    <div className={cx('ff-small', out && 'out', over && 'over')} style={{ '--team': of.colour } as CSSProperties}>
      <i>
        <Photo of={of} />
      </i>
      <b>{of.short}</b>
      <span key={pts === undefined ? 'caps' : 'pts'}>{pts === undefined ? fmtCaps(of.caps) : `${pts} pts`}</span>
    </div>
  );
}
