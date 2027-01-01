import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { BRAND } from '../brand';
import { FILM_BEFORE, FILM_CAP, FILM_FIVE, FILM_GAME, FILM_SHAQ, type FilmCard } from '../components/firstFilmCards';
import { headshotUrl } from '../data/headshots';
import { reducedMotion } from '../settings';
import PLAY from './filmPlay.json';
import { finishOf } from './finish';
import { cx, fmtCaps } from './frame';
import { GOLD, flare, useGround } from './groundMood';

/**
 * What the game is, for somebody who has just come in (2026-12-30, the user: "zrobienie intro wprowadzającego jak rozpoznaje że ktoś wchodzi
 * pierwszy raz", then "Dopracuj intro", "trochę niedopracowane" and "dużo za szybka"): half a minute with the game's own cards, once. The name of the
 * game. Three men, each on his way to his best seasons. Five who cost too much and five who don't. Their game: the points run under the same
 * five cards, the cards turn into men on the floor of the live game for its last shot, and turn back. Then the button into his own. Every
 * line stays long enough to be read beside a card that moves. A tap goes on, Skip goes to the menu. With reduced motion nothing moves and he turns the pages himself.
 */
const OPEN_MS = 1600, TURN = 2800, CLIMB_AT = 700, CLIMB_MS = 1000;
/** On the third page the score runs to the last shot first, the cards go to their places on the floor, the shot in slow motion, a look at it, and back. */
const GAME_MS = 4200, PLAY_AT = GAME_MS + 1600, SLOW = 1.5, SHOT_MS = PLAY.ms * SLOW, LOOK_MS = 2000;
const PAGES = [{ ms: 3 * TURN + 800, head: 'Every player at his best' }, { ms: 9400, head: `Buy five with ${FILM_CAP} caps` }, { ms: PLAY_AT + SHOT_MS + LOOK_MS, head: 'Then play the game' }], LAST = PAGES.length - 1;
/** The first page: who comes, in what order, and where he goes when the next one comes. */
const FAN = [1, 3, 0], SIDE = [-1, 1, 0];
/** The second page: who has been bought, and when. */
const BOUGHT: { at: number; ids: number[]; shaq?: boolean }[] = [{ at: 0, ids: [] }, { at: 800, ids: [0, 1, 3] }, { at: 2100, ids: [0, 1, 2, 3] }, { at: 3400, ids: [0, 1, 2, 3], shaq: true }, { at: 6400, ids: [0, 1, 2, 3, 4] }];
const SPOTS = ['PG', 'SG', 'SF', 'PF', 'C'], LETTERS = ['OFF', 'DEF', 'SHT', 'REB', 'PLY'];

const over = (cards: FilmCard[]) => cards.reduce((s, c) => s + c.caps, 0) - FILM_CAP;
/** The years of a card, as people say them. */
const spoken = (years: string) => `${years.slice(0, 4)} to ${years.slice(0, 2)}${years.slice(-2)}`;
const SAID = ['two titles, two MVPs', 'a title and an MVP', 'two MVPs, 73 wins'];
const LINES = {
  still: `Jordan is from ${spoken(FILM_FIVE[1].years)}, LeBron from ${spoken(FILM_FIVE[3].years)}, Curry from ${spoken(FILM_FIVE[0].years)}.`,
  one: `Jordan alone costs ${fmtCaps(FILM_FIVE[1].caps)}.`,
  shaq: `With Shaq it is ${fmtCaps(over([...FILM_FIVE.slice(0, 4), FILM_SHAQ]))} too much.`,
  fits: `Ben Wallace fits, with ${fmtCaps(-over(FILM_FIVE))} left.`,
  game: 'You set the defense and the attack, and you call the time-outs.',
  end: `${FILM_FIVE[PLAY.shooter].short} at the buzzer, ${FILM_GAME[4].join(' to ')}.`,
};
const HEAD_END = 'Now pick your own five', LAST_PTS = FILM_GAME[4][0] - FILM_BEFORE[0];
const tone = (g: string) => (g[0] === 'S' || g[0] === 'A' ? 'hi' : g[0] === 'D' || g[0] === 'F' ? 'lo' : undefined);
const Photo = ({ of }: { of: FilmCard }) => <img src={headshotUrl(of.name) ?? undefined} alt="" decoding="async" />;

/** His seasons one after another in the same place, and the best ones stay. The browser runs it by itself. */
const Climb = ({ of, turn, years, still }: { of: FilmCard; turn: number; years?: boolean; still: boolean }) => {
  const steps = still ? of.climb!.slice(-1) : of.climb!, each = CLIMB_MS / (steps.length - 1), from = (k: number) => turn * TURN + (k && CLIMB_AT + (k - 1) * each);
  return (
    <em className="ff-climb">
      {steps.map((s, k) => (
        <u key={s[0]} style={{ animationDelay: `${from(k)}ms`, animationDuration: k < steps.length - 1 ? `${from(k + 1) - from(k)}ms` : undefined }}>
          {years ? (k < steps.length - 1 ? s[0] : `${of.years}, ${of.team}, ${of.pos}`) : s[1]}
        </u>
      ))}
    </em>
  );
};

/** What his card is made of in each of those seasons, never less than it was: the frame and the plate get better with him. */
const Metal = ({ of, turn, plate, still }: { of: FilmCard; turn: number; plate?: boolean; still: boolean }) => {
  const steps = of.climb!, each = CLIMB_MS / (steps.length - 1), from = (k: number) => turn * TURN + (k && CLIMB_AT + (k - 1) * each), best = steps.map((_, k) => finishOf(Math.max(...steps.slice(0, k + 1).map((s) => s[1]))));
  return best.map((m, k) => (still ? k === best.length - 1 : m !== best[k - 1]) && <u key={m} className={cx('ff-metal', m, plate && 'plate')} style={{ animationDelay: `${from(k)}ms` }} />);
};

/** `PrimeCard` without the player data, which is still on its way. */
const Big = ({ of, side, turn, still }: { of: FilmCard; side: number; turn: number; still: boolean }) => (
  <div className={cx('card', 'pcard', 'fin', finishOf(of.prime))} data-spot={of.pos} style={{ '--team': of.colour, '--side': side, '--turn': turn } as CSSProperties}>
    <Metal of={of} turn={turn} still={still} />
    <div className="pc-lab">
      <div className="pc-lab-l">
        <span>
          <Climb of={of} turn={turn} years still={still} />
        </span>
        <b>{of.name}</b>
      </div>
      <div className="pc-lab-r">
        <Metal of={of} turn={turn} plate still={still} />
        <span>PRIME</span>
        <b>
          <Climb of={of} turn={turn} still={still} />
        </b>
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
function useCount(value: number, ms = 700): number {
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

/** Milliseconds since this came up, until `end`. */
function useTime(end: number): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    let f = 0;
    const t0 = performance.now(), tick = () => {
      const now = performance.now() - t0;
      setT(now);
      if (now < end) f = requestAnimationFrame(tick);
    };
    f = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(f);
  }, [end]);
  return t;
}
/** How much of the game before the last shot is over. */
const played = (t: number) => Math.min(1, Math.max(0, (t - 500) / (GAME_MS - 1100)));

/** The score runs through the quarters to the last shot. Then the clock is the one of the play under it. */
function Score({ over }: { over: boolean }) {
  const t = useTime(PLAY_AT + SHOT_MS), share = played(t), q = Math.min(3, Math.floor(share * 4)), k = share * 4 - q, [a, b] = FILM_GAME[q], [c, d] = q === 3 ? FILM_BEFORE : FILM_GAME[q + 1];
  const left = Math.max(PLAY.ms / 1000, 720 * (1 - k)), last = Math.max(0, PLAY.ms - Math.max(0, t - PLAY_AT) / SLOW) / 1000;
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
/** His points, while the score runs. */
function Pts({ of, over }: { of: FilmCard; over: boolean }) {
  const share = played(useTime(GAME_MS)), before = of.pts - (of === FILM_FIVE[PLAY.shooter] ? LAST_PTS : 0);
  return <span>{over ? of.pts : Math.round(before * share)} pts</span>;
}

type Pt = [number, number];
/** Something in the page: where it is without a transform, and where, how much turned and how wide it shows. */
interface Pose {
  el: HTMLElement;
  home: Pt;
  at: Pt;
  tilt: number;
  wide: number;
}
const posed = ({ el, home }: Pose, [x, y]: Pt, tilt: number, wide: number, side: number) => `translate(${x - home[0]}px, ${y - home[1]}px) rotate(${tilt}deg) scale(${wide / el.offsetWidth}) skewY(${(side / 90) * 7}deg) rotateY(${side}deg)`;
const middle = (r: DOMRect): Pt => [r.left + r.width / 2, r.top + r.height / 2];
const AWAY_MS = 380, HERE_MS = 560, APART = 80;
/** A card turns over on its way: `a` leaves and shows its edge halfway, `b` comes round from there to its place. */
function turnOver(a: Pose, b: Pose, delay: number): [Animation, Animation] {
  const half: Pt = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2], wide = Math.sqrt(a.wide * b.wide);
  return [
    a.el.animate([{ transform: posed(a, a.at, a.tilt, a.wide, 0) }, { transform: posed(a, half, a.tilt / 2, wide, 90) }], { duration: AWAY_MS, delay, easing: 'cubic-bezier(0.45, 0, 0.85, 0.7)', fill: 'forwards' }),
    b.el.animate([{ transform: posed(b, half, a.tilt / 2, wide, -90) }, { transform: posed(b, b.at, 0, b.wide, 0) }], { duration: HERE_MS, delay: delay + AWAY_MS, easing: 'cubic-bezier(0.15, 0.4, 0.2, 1)', fill: 'backwards' }),
  ];
}

/** Ours and theirs, in the order of the frames. */
const FACES = [...FILM_FIVE.map((c) => c.name), ...PLAY.foes];
/**
 * The last trip of their game, written down from the floor of the live game (`scripts/recordFirstFilm.ts`). The browser moves the men by
 * itself, so they keep running while the page behind them gets the player's own game ready. The five cards become our men when the score has
 * run, and the men the cards again when he has seen the shot (`back`).
 */
const Floor = memo(function Floor({ over, back, onOver }: { over: boolean; back: boolean; onOver: () => void }) {
  const box = useRef<HTMLDivElement>(null), left = useRef<Animation[]>([]);
  /** The cards in their places and our men where they are now. */
  const poses = () => {
    const el = box.current!, r = el.getBoundingClientRect(), home: Pt = [r.left + el.clientLeft, r.top + el.clientTop];
    const cards = [...el.closest('.ff-body')!.querySelectorAll<HTMLElement>('.ff-slot')].flatMap((slot): Pose[] => {
      const card = slot.querySelector<HTMLElement>('.ff-small'), at = middle(slot.getBoundingClientRect());
      return card ? [{ el: card, home: at, at, tilt: 0, wide: card.offsetWidth }] : [];
    });
    return { cards, men: [...el.querySelectorAll<HTMLElement>('.ff-man:not(.foe)')].map((x): Pose => ({ el: x, home, at: middle(x.getBoundingClientRect()), tilt: 0, wide: x.offsetWidth })) };
  };
  useLayoutEffect(() => {
    const el = box.current!, ft = el.clientWidth / 50, wide = window.innerWidth, f = PLAY.frames, all: Animation[] = [];
    const run = (x: Element | null, frames: Keyframe[], delay: number, duration: number, fill: FillMode = 'both') => x && all.push(x.animate(frames, { duration, delay, fill, easing: duration === SHOT_MS ? 'linear' : 'ease-out' }));
    const move = (x: Element | null, at: (p: number[]) => Keyframe, fill?: FillMode) => run(x, f.map((p, k) => ({ ...at(p), offset: Math.min(1, k === f.length - 1 ? 1 : (k * 100) / PLAY.ms) })), PLAY_AT, SHOT_MS, fill);
    if (!el.animate) return onOver();
    const { cards, men } = poses();
    el.querySelectorAll('.ff-man').forEach((x, i) => {
      move(x, (p) => ({ transform: `translate(${p[4 + 2 * i] * ft}px, ${p[5 + 2 * i] * ft}px)` }));
      if (i < 5) move(x.querySelector('em'), (p) => ({ opacity: p[3] === i ? 1 : 0 }), 'forwards');
      else run(x.querySelector('i'), [{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'scale(1)' }], GAME_MS + 600 + (i - 5) * APART, 400);
    });
    move(el.querySelector('.ff-ball'), (p) => ({ transform: `translate(${p[0] * ft}px, ${(p[1] - 1.6 * p[2]) * ft}px) scale(${1 + p[2]})` }));
    move(el.querySelector('.ff-shade'), (p) => ({ transform: `translate(${p[0] * ft}px, ${(p[1] + 0.9 * p[2]) * ft}px)`, opacity: Math.min(1, p[2]) }));
    run(el.querySelector('.ff-lines'), [{ opacity: 0 }, { opacity: 1 }], GAME_MS + 100, 600);
    run(el.querySelector('.ff-ball i'), [{ opacity: 0 }, { opacity: 1 }], PLAY_AT - 400, 300);
    cards.forEach((card, i) => {
      const flip = turnOver(card, { ...men[i], at: [men[i].home[0] + f[0][4 + 2 * i] * ft, men[i].home[1] + f[0][5 + 2 * i] * ft] }, GAME_MS + i * APART);
      all.push(flip[1]);
      left.current.push(flip[0]);
    });
    const t = setTimeout(onOver, PLAY_AT + SHOT_MS);
    // the window has another width: the end of it, not men beside the floor
    const size = () => window.innerWidth !== wide && onOver();
    window.addEventListener('resize', size);
    return () => (clearTimeout(t), window.removeEventListener('resize', size), [...all, ...left.current].forEach((a) => a.cancel()));
  }, [onOver]);
  useLayoutEffect(() => {
    const el = box.current!, gone = (what: string, delay: number) => el.querySelectorAll(what).forEach((x) => x.animate?.({ opacity: 0 }, { duration: 350, delay, fill: 'forwards' }));
    if (over) gone('.ff-ball', 60);
    if (!back) return;
    gone('.ff-lines, .foe, .ff-two', 0);
    const { cards, men } = poses(), went = left.current.some((a) => Number(a.currentTime ?? 0) > GAME_MS);
    if (went) cards.forEach((card, i) => turnOver(men[i], card, i * APART));
    else gone('.ff-man', 0);
    left.current.forEach((a) => a.cancel());
  }, [over, back]);
  return (
    <div className="ff-floor">
      <div className="ff-court" ref={box}>
        <svg className="ff-lines" viewBox="0 0 50 35">
          <rect x="17" width="16" height="19" />
          <path d="M17 0V19H33V0M31 19A6 6 0 0 1 19 19M3 0V14A23.75 23.75 0 0 0 47 14V0M21 4V5.25A4 4 0 0 0 29 5.25V4M22 4H28" />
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
        <u className="ff-shade" />
        <u className="ff-ball">
          <i />
        </u>
        {over && <i className="ff-rim" />}
        {over && <strong className="ff-two">+{LAST_PTS}</strong>}
      </div>
    </div>
  );
});

export function FirstFilm({ onPlay, onSkip, onStill }: { onPlay: () => void; onSkip: () => void; onStill: () => void }) {
  const [still] = useState(reducedMotion), [page, setPage] = useState(0), [ready, setReady] = useState(still), [begun, setBegun] = useState(still), [bought, setBought] = useState(0), [over, setOver] = useState(false), [shown, setShown] = useState(false);
  const stage = useRef<HTMLDivElement>(null), play = useRef<HTMLButtonElement>(null), name = useRef<HTMLElement>(null), opening = useRef<Animation | undefined>(undefined), keys = useRef(false);
  const deal = BOUGHT[page === LAST || (still && page === 1) ? BOUGHT.length - 1 : page === 1 ? bought : 0];
  const cost = deal.ids.reduce((s, i) => s + FILM_FIVE[i].caps, deal.shaq ? FILM_SHAQ.caps : 0);
  useGround({ seam: over ? GOLD : undefined });
  const next = useCallback(() => (!begun ? (opening.current?.finish(), setBegun(true)) : page < LAST ? setPage(page + 1) : (setOver(true), setShown(true))), [begun, page]);
  const fell = useCallback(() => setOver(true), []);

  // the name waits for its letters and the first card for its photo, not for long
  useEffect(() => {
    if (ready) return;
    let on = true;
    const go = () => on && setReady(true), t = setTimeout(go, 1500);
    Promise.all([...FAN.map((i) => FILM_FIVE[i].name), FILM_FIVE[2].name, FILM_SHAQ.name, FILM_FIVE[4].name, ...PLAY.foes].map((name, n) => {
      const src = headshotUrl(name), img = new Image();
      if (src) img.src = src;
      return n < FAN.length && src ? img.decode().catch(() => {}) : null;
    }).concat(['400 40px Anton', '700 17px "Barlow Condensed"', '500 19px Inter'].map((font) => document.fonts?.load(font).then(() => {}, () => {}) ?? null))).then(go);
    return () => ((on = false), clearTimeout(t));
  }, [ready]);

  // the name of the game in the middle, and up to its place
  useLayoutEffect(() => {
    if (!ready || still) return;
    const el = name.current!, r = el.getBoundingClientRect(), [x, y] = middle(r), s = Math.min(window.innerWidth * 0.8, 780) / r.width, big = (k: number) => `translate(${window.innerWidth / 2 - x}px, ${window.innerHeight * 0.46 - y}px) scale(${s * k})`;
    opening.current = el.animate?.([{ transform: big(0.9), opacity: 0, easing: 'cubic-bezier(0.2, 0.8, 0.25, 1)' }, { transform: big(1), opacity: 1, offset: 0.25 }, { transform: big(1.02), opacity: 1, offset: 0.6, easing: 'cubic-bezier(0.6, 0, 0.15, 1)' }, { transform: 'translate(0px, 0px) scale(1)', opacity: 1 }], { duration: OPEN_MS + 500, fill: 'backwards' });
    flare();
    const t = setTimeout(() => setBegun(true), OPEN_MS);
    return () => clearTimeout(t);
  }, [ready, still]);

  useEffect(() => {
    if (still || !begun || page === LAST) return;
    const timers = [setTimeout(next, PAGES[page].ms), ...(page === 1 ? BOUGHT.map((b, i) => setTimeout(() => setBought((n) => Math.max(n, i)), b.at)) : [])];
    return () => timers.forEach(clearTimeout);
  }, [still, begun, page, next]);

  // the game itself is made ready while the browser moves things by itself, or nothing moves: the three men, Shaq is too expensive, the score is final
  useEffect(() => {
    const wait = page === 0 ? 600 : page === 1 ? 500 : 60;
    if (!begun || (page === 1 && !still && !BOUGHT[bought].shaq) || (page === LAST && !over)) return;
    const t = setTimeout(onStill, wait);
    return () => clearTimeout(t);
  }, [begun, still, page, bought, over, onStill]);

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

  // the three of the fan turn over on the way to their places in the five
  useLayoutEffect(() => {
    const box = stage.current;
    if (page !== 1 || still || !box || typeof box.animate !== 'function') return;
    box.querySelectorAll<HTMLElement>('.ff-fan > .card').forEach((el, n) => {
      const slot = box.querySelector<HTMLElement>(`.ff-slot[data-spot="${el.dataset.spot}"]`)!, small = slot.querySelector<HTMLElement>('.ff-small')!, at = middle(slot.getBoundingClientRect());
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform), here = middle(el.getBoundingClientRect());
      turnOver({ el, home: [here[0] - m.m41, here[1] - m.m42], at: here, tilt: (Math.atan2(m.b, m.a) * 180) / Math.PI, wide: Math.hypot(m.a, m.b) * el.offsetWidth }, { el: small, home: at, at, tilt: 0, wide: small.offsetWidth }, n * 110);
    });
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

  const end = shown && !still, head = end ? HEAD_END : PAGES[page].head, line = end ? LINES.end : page === LAST ? LINES.game : page === 1 ? (still ? `${LINES.shaq} Ben Wallace fits.` : deal.shaq ? LINES.shaq : deal.ids.length === 5 ? LINES.fits : LINES.one) : LINES.still;
  return (
    <div className="nt">
      <main className={cx('ff', ready && 'ready', begun && 'on')} style={{ '--each': `${TURN}ms` } as CSSProperties} onClick={next}>
        <div className="ff-top">
          <b ref={name}>
            {BRAND.slice(0, 5)}
            <i>{BRAND.slice(5)}</i>
          </b>
          <button type="button" onClick={(e) => (e.stopPropagation(), onSkip())}>
            Skip
          </button>
        </div>
        <div className="ff-pages" aria-hidden>
          {PAGES.map((p, i) => (
            <i key={p.head} className={i < page || (i === page && (still || shown)) ? 'full' : i === page && begun ? 'runs' : undefined}>
              <u style={{ animationDuration: `${p.ms}ms` }} />
            </i>
          ))}
        </div>
        <div className="ff-say" aria-live="polite">
          {begun && (
            <div key={end ? 'end' : page}>
              <h1>{head}</h1>
              {page === 0 && !still ? (
                <p className="ff-turns">
                  {FAN.map((i, n) => (
                    <span key={i} style={{ '--turn': n } as CSSProperties}>
                      {FILM_FIVE[i].short}, {spoken(FILM_FIVE[i].years)}: {SAID[n]}
                    </span>
                  ))}
                </p>
              ) : (
                <p key={line}>{line}</p>
              )}
            </div>
          )}
        </div>
        <div className="ff-stage" ref={stage} aria-hidden>
          <div className={cx('ff-line', page > 0 && 'on')}>{page === LAST ? <Score over={over} /> : <Caps cost={cost} />}</div>
          <div className="ff-body">
            <div className={cx('ff-five', page > 0 && 'on', page === 1 && deal.ids.length === 5 && 'all', page === LAST && 'ff-late')}>
              {SPOTS.map((spot, i) => {
                const c = FILM_FIVE[i], paid = deal.ids.includes(i), here = paid || (page === 1 && FAN.includes(i)), shaq = i === 4 && page === 1 && !still && (deal.shaq || (paid && bought === BOUGHT.length - 1));
                return (
                  <div key={spot} className="ff-slot" data-spot={spot} style={{ '--turn': i } as CSSProperties}>
                    <span>{spot}</span>
                    {here && (
                      <Small of={c} next={i === 4 && !still && page > 0}>
                        {page === LAST ? <Pts of={c} over={over} /> : <span>{fmtCaps(c.caps)}</span>}
                      </Small>
                    )}
                    {shaq && (
                      <Small of={FILM_SHAQ} out={here} over>
                        <span>{fmtCaps(FILM_SHAQ.caps)}</span>
                      </Small>
                    )}
                  </div>
                );
              })}
            </div>
            {page === LAST && !still && <Floor over={over} back={shown} onOver={fell} />}
          </div>
          {(page === 0 || (page === 1 && !still)) && <div className="ff-fan">{begun && FAN.map((i, n) => <Big key={SPOTS[i]} of={FILM_FIVE[i]} side={SIDE[n]} turn={n} still={still} />)}</div>}
        </div>
        <div className="ff-foot">
          {page === LAST ? (
            <button type="button" className={cx('f3-go', end && 'now')} ref={play} onClick={(e) => (e.stopPropagation(), onPlay())}>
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
function Small({ of, out, over, next, children }: { of: FilmCard; out?: boolean; over?: boolean; next?: boolean; children: ReactNode }) {
  return (
    <div className={cx('ff-small', finishOf(of.prime), out && 'out', over && 'over', next && 'next')} style={{ '--team': of.colour } as CSSProperties}>
      <i>
        <Photo of={of} />
      </i>
      <b>{of.short}</b>
      {children}
    </div>
  );
}
