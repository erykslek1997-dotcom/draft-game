import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { BRAND } from '../brand';
import { COLLECTION_SIZE } from '../components/collection';
import { FILM_BEFORE, FILM_FIVE, FILM_GAME, FILM_OWN, FILM_STAR, FILM_WALL, type FilmCard } from '../components/firstFilmCards';
import { headshotUrl } from '../data/headshots';
import { reducedMotion } from '../settings';
import PLAY from './filmPlay.json';
import { finishOf } from './finish';
import { cx, fmtCaps } from './frame';
import { GOLD, flare, useGround } from './groundMood';
import { KindFace } from './kindFace';
import { MODES, type MenuMode } from './modes';
import blue from './packs/art-PG.webp';
import green from './packs/art-SF.webp';
import orange from './packs/art-SG.webp';
import gold from './packs/art-gold.webp';

/**
 * What the game is, for somebody who has just come in (2026-12-30, the user: "zrobienie intro wprowadzającego jak rozpoznaje że ktoś wchodzi
 * pierwszy raz", then "Dopracuj intro", "trochę niedopracowane" and "dużo za szybka"): forty seconds with the game's own cards, once. Four pages
 * (2027-01-01, the user: "Pokazują się karty -> Play in different modes -> Play games -> collect cards"), and the same cards all the way: three
 * men on their way to their best seasons; they turn over, and the other side is the four modes; those turn into a five, and the five into men
 * on the floor of the live game for its last shot; the men into cards of The Collection, which fills up with what each mode brings. Then the
 * button into his own first game. Every line stays long enough to be read beside a card that moves. A tap goes on, Skip goes to the menu. With
 * reduced motion nothing moves and he turns the pages himself.
 */
const OPEN_MS = 1600, TURN = 2800, CLIMB_AT = 700, CLIMB_MS = 1000;
/** On the third page the score runs to the last shot first, the cards go to their places on the floor, the shot in slow motion, a look at it, and back. */
const GAME_MS = 3600, PLAY_AT = GAME_MS + 1600, SLOW = 1.5, SHOT_MS = PLAY.ms * SLOW, LOOK_MS = 2000;
/** The second page shows the modes one by one when all four are there. */
const WAY_AT = 1300, WAY_MS = 2150;
/** On the last one the five come in from the floor, then the men of the other modes, then the card of a night. */
const COME_AT = [1100, 2400, 3500, 4600], STAR_AT = 6000, END_AT = 10000;
const MODE_PAGE = 1, GAME = 2, LAST = 3;
const PAGES = [
  { ms: 3 * TURN + 800, head: 'Every player at his best', steps: [] },
  { ms: WAY_AT + 4 * WAY_MS, head: 'Four ways to play', steps: [0, 1, 2, 3].map((k) => WAY_AT + k * WAY_MS) },
  { ms: PLAY_AT + SHOT_MS + LOOK_MS, head: 'Then play the game', steps: [] },
  { ms: END_AT, head: 'Keep everyone you draft', steps: [...COME_AT, STAR_AT] },
];
/** The first page: who comes, in what order, and where he goes when the next one comes. */
const FAN = [1, 3, 0], SIDE = [-1, 1, 0];
/** The modes, the shortest first. `men`: how many you take, and keep. */
const WAYS: { id: MenuMode; men: number; what: string; art: string; cls: string; line: string }[] = [
  { id: 'bestfive', men: 5, what: 'Five packs', art: orange, cls: 'w-o', line: 'Open five packs, keep one card from each and beat the Machine.' },
  { id: 'quickfive', men: 5, what: 'Five picks', art: blue, cls: 'w-b', line: 'Fifteen other teams want the same five men.' },
  { id: 'run', men: 8, what: 'Eight men', art: green, cls: 'w-g', line: 'Three rounds, and every win makes your team better.' },
  { id: 'draft', men: 10, what: 'Ten men', art: gold, cls: 'w-y', line: 'Draft ten and take them through a whole season.' },
];
const wayOf = (id: MenuMode) => MODES.find((m) => m.id === id)!;
/** How many are yours after each of them. */
const OWNED = WAYS.map((_, k) => WAYS.slice(0, k + 1).reduce((s, w) => s + w.men, 0));
const LETTERS = ['OFF', 'DEF', 'SHT', 'REB', 'PLY'];

/** The years of a card, as people say them. */
const spoken = (years: string) => `${years.slice(0, 4)} to ${years.slice(0, 2)}${years.slice(-2)}`;
const SAID = ['two titles, two MVPs', 'a title and an MVP', 'two MVPs, 73 wins'];
const LINES = {
  still: `Jordan is from ${spoken(FILM_FIVE[1].years)}, LeBron from ${spoken(FILM_FIVE[3].years)}, Curry from ${spoken(FILM_FIVE[0].years)}.`,
  game: 'You set the defense and the attack, and you call the time-outs.',
  ways: 'From five minutes to a whole season.',
  wall: 'Draft him once, in any mode, and his card is yours.',
  star: `This one you can’t draft. Kobe has to score ${FILM_STAR.need} for you.`,
  end: 'Your first five are one game away.',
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

/** How many cards he has by now, and which mode they came from. */
function Count({ came }: { came: number }) {
  const n = Math.round(useCount(came ? OWNED[came - 1] : 0, 600)), way = WAYS[came - 1];
  return (
    <p className="ff-count">
      <b>{n}</b> of {COLLECTION_SIZE.toLocaleString('en-US')}
      {way && (
        <em key={way.id}>
          {wayOf(way.id).name} <u>+{way.men}</u>
        </em>
      )}
    </p>
  );
}

/** A face in a circle, in the picture of a mode. */
const Head = ({ at: [x, y], r, who, ring, dim }: { at: [number, number]; r: number; who: number | string; ring?: string; dim?: boolean }) => {
  const [name, colour] = typeof who === 'number' ? [FILM_WALL[who][0], FILM_WALL[who][2]] : [who, '#3A1B20'], id = `ffh-${x}-${y}-${r}`;
  return (
    <g opacity={dim ? 0.42 : undefined}>
      <clipPath id={id}>
        <circle cx={x} cy={y} r={r} />
      </clipPath>
      <circle cx={x} cy={y} r={r} fill={colour} />
      <image href={headshotUrl(name) ?? undefined} x={x - 1.72 * r} y={y - 0.94 * r} width={3.44 * r} height={2.5 * r} clipPath={`url(#${id})`} preserveAspectRatio="xMidYMin meet" />
      <circle cx={x} cy={y} r={r} fill="none" stroke={ring ?? '#F4EFE3'} strokeWidth={ring ? 1.8 : 1} />
    </g>
  );
};
const GILT = '#F0CB74';
/** The trophy of nobody in particular, in the middle of the bracket. */
const Cup = ({ x, y, k }: { x: number; y: number; k: number }) => <path transform={`translate(${x} ${y}) scale(${k})`} d="M-9 -14h18v10a9 9 0 0 1-18 0zM-9 -11h-4.5v3.5a6 6 0 0 0 5.5 6M9 -11h4.5v3.5a6 6 0 0 1-5.5 6M0 5v7M-6.5 15.5h13" fill={`${GILT}2E`} stroke={GILT} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />;
const WANTED = [1, 0, 5, 10, 3, 7, 11, 4, 6, 9, 2, 14, 13, 16, 18], PICKED = [1, 5, 7, 12, 14];
/**
 * What a mode is, drawn with the faces of the film: five against five, the men everybody wants, three rounds, a season to a title. In a low
 * window (a phone has the cards two by two) or a tall one.
 */
const SCENES: Record<string, (tall: boolean) => ReactNode> = {
  bestfive: (tall) => (
    <>
      {[FILM_OWN[0], PLAY.foes].map((team, t) =>
        team.map((who, i) => <Head key={who} at={tall ? [[30, 80, 130, 55, 105][i], t * 110 + (i < 3 ? 27 : 69)] : [20 + i * 30, 27 + t * 48]} r={tall ? 20 : 12.5} who={who} ring={t ? '#E0525A' : GILT} />),
      )}
      <path d={tall ? 'M14 102H60M100 102H146' : 'M14 50H62M98 50H146'} stroke="#F4EFE355" strokeWidth="1" />
      <text x="80" y={tall ? 108 : 55.5}>
        VS
      </text>
    </>
  ),
  quickfive: (tall) => WANTED.map((who, i) => <Head key={who} at={tall ? [33 + (i % 3) * 47, 23 + Math.floor(i / 3) * 40.5] : [20 + (i % 5) * 30, 19 + Math.floor(i / 5) * 31]} r={tall ? 17.5 : 12.5} who={who} {...(PICKED.includes(i) ? { ring: GILT } : { dim: true })} />),
  run: (tall) => {
    const at: [number, number][] = tall ? [[56, 166], [112, 108], [60, 42]] : [[28, 68], [80, 48], [132, 27]], r = tall ? [20, 24, 30] : [14, 15.5, 18];
    return (
      <>
        <path d={tall ? 'M56 166C94 166 112 150 112 108S92 42 60 42' : 'M28 70C52 70 54 50 80 50S108 27 132 27'} fill="none" stroke={GILT} strokeWidth="2.4" strokeDasharray="1 5" strokeLinecap="round" />
        {[22, 19, 10].map((who, i) => (
          <g key={who}>
            <Head at={at[i]} r={r[i]} who={who} ring={i === 2 ? GILT : undefined} />
            <text x={at[i][0] + (tall ? [-33, -36, 44][i] : 0)} y={at[i][1] + (tall ? 7 : [28, 31, 34][i])} className={tall ? 'big' : undefined}>
              {i + 1}
            </text>
          </g>
        ))}
      </>
    );
  },
  draft: (tall) => {
    const ys = tall ? [26, 75, 128, 177] : [16, 39, 62, 85], r = tall ? 19 : 10, mid = [(ys[0] + ys[1]) / 2, (ys[2] + ys[3]) / 2], [a, b, c] = tall ? [22, 50, 62] : [22, 44, 58];
    return (
      <>
        {[0, 1].map((side) => (
          <g key={side}>
            <path d={`M${a} ${ys[0]}H${b}V${ys[1]}H${a}M${a} ${ys[2]}H${b}V${ys[3]}H${a}M${b} ${mid[0]}H${c}V${mid[1]}H${b}M${c} ${(mid[0] + mid[1]) / 2}H${c + 7}`} transform={side ? 'translate(160 0) scale(-1 1)' : undefined} fill="none" stroke="#F4EFE38C" strokeWidth="1.3" />
            {ys.map((y, i) => (
              <Head key={y} at={[side ? 160 - a + 2 : a - 2, y]} r={r} who={[[1, 14, 8, 2], [13, 7, 20, 23]][side][i]} ring={side && i === 1 ? GILT : undefined} />
            ))}
          </g>
        ))}
        <Cup x={80} y={(mid[0] + mid[1]) / 2 - 2} k={tall ? 0.86 : 1} />
      </>
    );
  },
};
/** A mode as a card: its name, its minutes where a man has his PRIME, and its picture. */
const Way = ({ k, on }: { k: number; on: boolean }) => {
  const w = WAYS[k], m = wayOf(w.id), tall = window.innerWidth > 760;
  return (
    <div className={cx('card', 'pcard', 'fin', 'ff-way', w.cls, on && 'on')} style={{ '--art': `url(${w.art})`, '--turn': k } as CSSProperties}>
      <div className="pc-lab">
        <div className="pc-lab-l">
          <span>{w.what}</span>
          <b>{m.name}</b>
        </div>
        <div className="pc-lab-r">
          <span>MIN</span>
          <b>{parseInt(m.time)}</b>
        </div>
      </div>
      <div className="pc-win">
        <svg viewBox={`0 0 160 ${tall ? 205 : 100}`}>{SCENES[w.id](tall)}</svg>
      </div>
    </div>
  );
};

/** A page of The Collection: everybody missing, and who has come in. Kobe’s night leaves his empty pocket, larger. */
function Wall({ came, star, still }: { came: number; star: boolean; still: boolean }) {
  const box = useRef<HTMLDivElement>(null), at = FILM_WALL[FILM_STAR.at];
  useLayoutEffect(() => {
    const el = box.current!;
    if (!star || still || !el.animate) return;
    turnOver(poseOf(el.querySelector<HTMLElement>('.ff-his')!), poseOf(el.querySelector<HTMLElement>('.ff-star')!), 0);
  }, [star, still]);
  return (
    <div className={cx('ff-wall', star && 'low')} ref={box}>
      {[false, true].map((mine) => (
        <div key={String(mine)} className={cx('ff-pockets', mine ? 'mine' : 'dark')}>
          {FILM_WALL.map(([name, prime, colour], i) => {
            const wave = FILM_OWN.findIndex((l) => l.includes(i)), here = !mine || wave === 0 || (wave > 0 && came > wave);
            return (
              <div key={name} className="ff-pocket" style={{ '--team': colour, '--turn': wave >= 0 ? FILM_OWN[wave].indexOf(i) : 0 } as CSSProperties}>
                {here && (
                  <div className={cx('ck', finishOf(prime), mine ? (wave ? 'ff-new' : 'ff-mine') : 'miss', !mine && i === FILM_STAR.at && 'ff-his')}>
                    <span className="ck-ph">
                      <img src={headshotUrl(name) ?? undefined} alt="" loading="lazy" decoding="async" />
                    </span>
                    <b className="ck-pr">{prime}</b>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
      {star && (
        <div className="ff-star">
          <KindFace kind="moment" color={at[2]} forms={[at[0]]} prime={FILM_STAR.prime} big={FILM_STAR.big} sub={FILM_STAR.sub} src={headshotUrl(at[0])} face={null} />
        </div>
      )}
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
/** Where it is now. */
const poseOf = (el: HTMLElement): Pose => {
  const at = middle(el.getBoundingClientRect()), m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  return { el, home: [at[0] - m.m41, at[1] - m.m42], at, tilt: (Math.atan2(m.b, m.a) * 180) / Math.PI, wide: Math.hypot(m.a, m.b) * el.offsetWidth };
};
const AWAY_MS = 380, HERE_MS = 560, APART = 80;
/** A card turns over on its way: `a` leaves and shows its edge halfway, `b` comes round from there to its place. */
function turnOver(a: Pose, b: Pose, delay: number): [Animation, Animation] {
  const half: Pt = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2], wide = Math.sqrt(a.wide * b.wide);
  return [
    a.el.animate([{ transform: posed(a, a.at, a.tilt, a.wide, 0) }, { transform: posed(a, half, a.tilt / 2, wide, 90) }], { duration: AWAY_MS, delay, easing: 'cubic-bezier(0.45, 0, 0.85, 0.7)', fill: 'forwards' }),
    b.el.animate([{ transform: posed(b, half, a.tilt / 2, wide, -90) }, { transform: posed(b, b.at, 0, b.wide, 0) }], { duration: HERE_MS, delay: delay + AWAY_MS, easing: 'cubic-bezier(0.15, 0.4, 0.2, 1)', fill: 'backwards' }),
  ];
}

/** Which pocket of the wall this card is in. */
const slotOf = (card: HTMLElement) => [...card.closest('.ff-pockets')!.children].indexOf(card.parentElement!);

const fade = (box: HTMLElement, what: string, delay: number) => box.querySelectorAll(what).forEach((x) => x.animate?.({ opacity: 0 }, { duration: 350, delay, fill: 'forwards' }));

/** Ours and theirs, in the order of the frames. */
const FACES = [...FILM_FIVE.map((c) => c.name), ...PLAY.foes];
/**
 * The last trip of their game, written down from the floor of the live game (`scripts/recordFirstFilm.ts`). The browser moves the men by
 * itself, so they keep running while the page behind them gets the player's own game ready. The five cards become our men when the score has
 * run, and the men cards of The Collection when he has seen the shot (`back`).
 */
const Floor = memo(function Floor({ over, back, onOver }: { over: boolean; back: boolean; onOver: () => void }) {
  const box = useRef<HTMLDivElement>(null), left = useRef<Animation[]>([]), fell = useRef(false);
  // who taps on before the shot has no basket over The Collection
  if (over && !back) fell.current = true;
  /** The cards in their places and our men where they are now. */
  const poses = () => {
    const el = box.current!, r = el.getBoundingClientRect(), home: Pt = [r.left + el.clientLeft, r.top + el.clientTop];
    const cards = [...el.closest('.ff-body')!.querySelectorAll<HTMLElement>('.ff-slot')].map((slot): Pose => {
      const card = slot.querySelector<HTMLElement>('.ff-small')!, at = middle(slot.getBoundingClientRect());
      return { el: card, home: at, at, tilt: 0, wide: card.offsetWidth };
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
    if (over) fade(box.current!, '.ff-ball', 60);
  }, [over]);
  useLayoutEffect(() => {
    if (!back) return;
    const el = box.current!;
    fade(el, '.ff-lines, .foe, .ff-two, .ff-ball, .ff-shade', 0);
    const { cards, men } = poses(), went = left.current.some((a) => Number(a.currentTime ?? 0) > GAME_MS);
    const pockets = [...el.closest('.ff-body')!.querySelectorAll<HTMLElement>('.ff-mine')].map(poseOf).sort((a, b) => FILM_OWN[0].indexOf(slotOf(a.el)) - FILM_OWN[0].indexOf(slotOf(b.el)));
    pockets.forEach((pocket, i) => turnOver((went ? men : cards)[i], pocket, i * APART));
    if (!went) fade(el, '.ff-man', 0);
  }, [back]);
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
        {fell.current && <i className="ff-rim" />}
        {fell.current && <strong className="ff-two">+{LAST_PTS}</strong>}
      </div>
    </div>
  );
});

export function FirstFilm({ onPlay, onSkip, onStill }: { onPlay: () => void; onSkip: () => void; onStill: () => void }) {
  const [still] = useState(reducedMotion), [page, setPage] = useState(0), [step, setStep] = useState(0), [ready, setReady] = useState(still), [begun, setBegun] = useState(still), [over, setOver] = useState(false), [shown, setShown] = useState(false);
  const stage = useRef<HTMLDivElement>(null), play = useRef<HTMLButtonElement>(null), name = useRef<HTMLElement>(null), opening = useRef<Animation | undefined>(undefined), keys = useRef(false);
  /** Which mode is in the light, and how much of the wall has come in. */
  const way = page === MODE_PAGE && !still ? step - 1 : -1, came = still ? WAYS.length : Math.min(step, WAYS.length), star = still || step > WAYS.length;
  useGround({ seam: over ? GOLD : undefined });
  const next = useCallback(() => (!begun ? (opening.current?.finish(), setBegun(true)) : page < LAST ? (setPage(page + 1), setStep(0)) : (setStep(PAGES[LAST].steps.length), setShown(true))), [begun, page]);
  const fell = useCallback(() => setOver(true), []);

  // the name waits for its letters and the first card for its photo, not for long
  useEffect(() => {
    if (ready) return;
    let on = true;
    const go = () => on && setReady(true), t = setTimeout(go, 1500);
    Promise.all([...FAN.map((i) => FILM_FIVE[i].name), FILM_FIVE[2].name, FILM_FIVE[4].name, ...PLAY.foes].map((name, n) => {
      const src = headshotUrl(name), img = new Image();
      if (src) img.src = src;
      return n < FAN.length && src ? img.decode().catch(() => {}) : null;
    }).concat(['400 40px Anton', '700 17px "Barlow Condensed"', '500 19px Inter'].map((font) => document.fonts?.load(font).then(() => {}, () => {}) ?? null))).then(go);
    return () => ((on = false), clearTimeout(t));
  }, [ready]);

  // the pictures of a page load while the one before it runs
  useEffect(() => {
    if (!begun) return;
    for (const src of page ? FILM_WALL.map(([who]) => headshotUrl(who)) : WAYS.map((w) => w.art)) if (src) new Image().src = src;
  }, [begun, page > 0]);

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
    if (still || !begun) return;
    const timers = [setTimeout(next, PAGES[page].ms), ...PAGES[page].steps.map((at, i) => setTimeout(() => setStep((n) => Math.max(n, i + 1)), at))];
    return () => timers.forEach(clearTimeout);
  }, [still, begun, page, next]);

  // the game itself is made ready while the browser moves things by itself, or nothing moves: the three men, a mode in the light, the score is final
  useEffect(() => {
    const wait = page === 0 ? 600 : page === MODE_PAGE ? 700 : 60;
    if (!begun || page === LAST || (page === MODE_PAGE && !still && step !== 2) || (page === GAME && !over && !still)) return;
    const t = setTimeout(onStill, wait);
    return () => clearTimeout(t);
  }, [begun, still, page, step, over, onStill]);

  // the floor says when the shot fell; the button into his game is there from the last page on
  useEffect(() => {
    if (page < GAME) return;
    if (still || page === LAST) setOver(true);
    if (page !== LAST) return;
    if (keys.current) play.current?.focus({ preventScroll: true });
    if (still) setShown(true);
  }, [page, still]);
  useEffect(() => void (over && !still && flare()), [over, still]);

  // the other side of the three men is the modes, and theirs is the five
  useLayoutEffect(() => {
    const box = stage.current;
    if (still || !box || typeof box.animate !== 'function') return;
    const all = (what: string) => [...box.querySelectorAll<HTMLElement>(what)], ways = all('.ff-way').map(poseOf), one = ways.length && ways[2].at[1] > ways[0].at[1] + 20;
    if (page === MODE_PAGE) all('.ff-fan > .card').map(poseOf).forEach((a, n) => turnOver(a, ways[(one ? [0, 1, 2] : [0, 2, 1])[n]], n * 110));
    if (page === GAME) {
      const five = all('.ff-small').map(poseOf);
      ways.forEach((a, n) => turnOver(a, five[[0, 2, 3, 4][n]], n * 110));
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

  const end = shown && !still, head = end ? HEAD_END : PAGES[page].head;
  const line = end ? LINES.end : page === LAST ? (star ? LINES.star : LINES.wall) : page === GAME ? LINES.game : page === MODE_PAGE ? (still ? LINES.ways : WAYS[Math.max(0, way)].line) : LINES.still;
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
          <div className={cx('ff-line', page >= GAME && 'on')}>{page === GAME ? <Score over={over} /> : page === LAST && <Count came={came} />}</div>
          <div className="ff-body">
            {page >= GAME && !(still && page === LAST) && (
              <div className={cx('ff-five', page === LAST && 'left')}>
                {FILM_FIVE.map((c) => (
                  <div key={c.pos} className="ff-slot" data-spot={c.pos}>
                    <Small of={c} dealt={!still && c.pos === 'SG'}>
                      <Pts of={c} over={over} />
                    </Small>
                  </div>
                ))}
              </div>
            )}
            {page >= GAME && !still && <Floor over={over} back={page === LAST} onOver={fell} />}
            {page === LAST && <Wall came={came} star={star} still={still} />}
          </div>
          {(page === MODE_PAGE || (page === GAME && !still)) && (
            <div className={cx('ff-ways', way >= 0 && 'one', page === GAME && 'left')}>
              {WAYS.map((w, k) => (
                <Way key={w.id} k={k} on={k === way} />
              ))}
            </div>
          )}
          {(page === 0 || (page === MODE_PAGE && !still)) && <div className="ff-fan">{begun && FAN.map((i, n) => <Big key={FILM_FIVE[i].pos} of={FILM_FIVE[i]} side={SIDE[n]} turn={n} still={still} />)}</div>}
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

/** His card in the five: the photo, the name, and what he scores. */
function Small({ of, dealt, children }: { of: FilmCard; /** The fifth: there are only four modes to turn over. */ dealt: boolean; children: ReactNode }) {
  return (
    <div className={cx('ff-small', finishOf(of.prime), dealt && 'dealt')} style={{ '--team': of.colour } as CSSProperties}>
      <i>
        <Photo of={of} />
      </i>
      <b>{of.short}</b>
      {children}
    </div>
  );
}
