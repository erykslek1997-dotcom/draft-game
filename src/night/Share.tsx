import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { PlayerSpan } from '../data/schema';
import { BRAND, BRAND_MARK } from '../brand';
import { copyLink, shareFilename, useSaveCardImage } from '../components/shareSave';
import { maskName, maskYears } from '../components/bombMask';
import { primeOf } from '../engine/prime';
import { teamNickname } from '../engine/teamNames';
import { teamPanel } from './seasonPieces';
import { Btn, CapI, NFace, bandStyle, cx, lastName } from './ui';

/**
 * The share poster of every mode. 2026-12-24 (the user: "grafiki do udostępniania wyników do poprawy"): the results'
 * front page (`RankHero`) as a picture — your place or score on your team's colour, your best player, how it ended,
 * the five, the bench, the profile and a strip of numbers. One layout, two sizes: a post (4:5, saved 1080×1350) and a
 * story (9:16, 1080×1920). The old paper poster saved as black text on black: its texture was an SVG filter, which
 * html-to-image drops. So here only plain colours, gradients and pictures (styles in `share.css`).
 */
export interface PosterPlayer {
  span: PlayerSpan;
  /** His number on the poster: caps or points a game. */
  num: number;
}

export interface PosterData {
  mode: string;
  date: Date;
  /** Your league team's full name: the colour of the big tile. None in Draw Five (win green, loss red). */
  team?: string;
  won?: boolean;
  /** The big tile: "5th" / "of 16", "53–29" / "the season". */
  big: { over?: string; value: string; under?: string };
  /** The band under it: a small line, how it ended, and the detail. */
  eb: string;
  head: string;
  line?: string;
  five: PosterPlayer[];
  unit: 'caps' | 'ppg';
  bench?: PosterPlayer[];
  /** Five profile numbers. The highest is marked green and the lowest red: on a picture without the field beside it,
   * a mark on a 76 next to a plain 46 read as a mistake. */
  prof: { label: string; value: number }[];
  strip: [string, ReactNode][];
  foot: string;
  champ?: boolean;
  /** The daily Draw Five hides your five until tomorrow. */
  hidden?: boolean;
  /** The Mini tournament's road, a cell a round: "R16 · W · #12 · 104–97". */
  road?: { label: string; result: 'W' | 'L' | '—'; line: string }[];
}

const shortDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const SLOT_ORDER = ['PG', 'SG', 'SF', 'PF', 'C'];

function Num({ n, unit }: { n: number; unit: PosterData['unit'] }) {
  return unit === 'caps' ? (
    <em>
      <CapI />
      {n.toFixed(1)}
    </em>
  ) : (
    <em>
      {n.toFixed(1)}
      <small>ppg</small>
    </em>
  );
}

function Poster({ d, story }: { d: PosterData; story: boolean }) {
  // the face: your best player (never a mystery one, whose name is still hidden)
  const star = d.hidden ? undefined : d.five.map((x) => x.span).filter((sp) => maskName(sp.playerName) === sp.playerName).sort((x, y) => primeOf(y) - primeOf(x))[0];
  const tile = d.team ? teamPanel(d.team) : ({ '--tc': d.won === false ? '#8E2A30' : '#24683A', '--ti': '#FFFFFF' } as CSSProperties);
  const bench = d.hidden ? [] : (d.bench ?? []).slice(0, 5);
  // a post with a bench or a road has no room for the profile and keeps the big tile whole; the story shows all of it
  const full = story || (bench.length === 0 && !d.road);
  const top = Math.max(...d.prof.map((p) => p.value));
  const low = Math.min(...d.prof.map((p) => p.value));
  const prof = d.prof.map((p) => ({ ...p, tone: top === low ? undefined : p.value === top ? 'hi' : p.value === low ? 'lo' : undefined }));
  return (
    <div className={cx('shx', story && 'tall', d.champ && 'gold')}>
      <div className="shx-m">
        <span className="shx-mark">{BRAND_MARK}</span>
        <b>{BRAND}</b>
        <span>
          {d.mode}, {shortDate(d.date)}
        </span>
      </div>
      <div className="shx-h">
        <div className="shx-t" style={tile}>
          {d.big.over && <span>{d.big.over}</span>}
          <b className={d.big.value.length > 5 ? 's' : d.big.value.length > 4 ? 'm' : undefined}>{d.big.value}</b>
          {d.big.under && <span>{d.big.under}</span>}
        </div>
        {star ? (
          <div className="shx-star" style={bandStyle(star)}>
            <NFace name={star.playerName} />
          </div>
        ) : (
          <div className="shx-star shx-back">
            <span>?</span>
          </div>
        )}
      </div>
      <div className="shx-s">
        <small>{d.eb}</small>
        <h2 className={d.head.length > 24 ? 's' : undefined}>{d.head}</h2>
        {d.line && <p>{d.line}</p>}
      </div>
      <div className="shx-5">
        {d.hidden
          ? SLOT_ORDER.map((ps) => (
              <div key={ps} className="shx-p">
                <div className="shx-f shx-back">
                  <span>?</span>
                </div>
                <div className="shx-c">
                  <b>{ps}</b>
                  <small>tomorrow</small>
                </div>
              </div>
            ))
          : d.five.map(({ span, num }) => (
              <div key={span.id} className="shx-p" style={bandStyle(span)}>
                <div className="shx-f">
                  <NFace name={span.playerName} />
                </div>
                <div className="shx-c">
                  <b>{lastName(span.playerName)}</b>
                  <small>{maskYears(span.playerName, span.spanLabel)}</small>
                  <Num n={num} unit={d.unit} />
                </div>
              </div>
            ))}
      </div>
      {bench.length > 0 && (
        <div className={cx('shx-b', bench.length > 4 && 'many')}>
          {bench.map(({ span, num }) => (
            <div key={span.id} style={bandStyle(span)}>
              <span className="shx-r">
                <NFace name={span.playerName} />
              </span>
              <span>
                <b>{lastName(span.playerName)}</b>
                <Num n={num} unit={d.unit} />
              </span>
            </div>
          ))}
        </div>
      )}
      {d.road && (
        <div className="shx-road">
          {d.road.map((r) => (
            <div key={r.label} className={r.result === 'W' ? 'w' : r.result === 'L' ? 'l' : undefined}>
              <span>{r.label}</span>
              <b>{r.result}</b>
              <small>{r.line}</small>
            </div>
          ))}
        </div>
      )}
      {full && (
        <div className="shx-prof">
          {prof.map((p) => (
            <div key={p.label} className={p.tone}>
              <span>{p.label}</span>
              <b>
                {p.value}
                {/* red and green always with a sign (the rule; playtest 2026-10-22) */}
                {p.tone && <i>{p.tone === 'lo' ? '▼' : '▲'}</i>}
                {p.tone && <span className="visually-hidden">{p.tone === 'lo' ? ' weak' : ' best'}</span>}
              </b>
            </div>
          ))}
        </div>
      )}
      <div className="shx-n">
        {d.strip.map(([k, v]) => (
          <div key={k}>
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
      {(story || !d.road) && <div className="shx-foot">{d.foot}</div>}
    </div>
  );
}

export interface DuelSide {
  name: string;
  overall: number;
  rank: number;
  fieldSize: number;
  starters: { position: string; name: string }[];
  /** The seven scores in `DUEL_SCORES` order; an older challenge link has none. */
  scores?: number[];
}
export const DUEL_SCORES = ['Talent', 'Bench', 'Offense', 'Defense', 'Spacing', 'Fit', 'Rotation'];

/** Two drafts of one board as a post: both ratings on the teams' colours, the fives slot by slot, the seven scores.
 * 2026-12-24: in place of a second look drawn by hand on a canvas (`shareCardImage.ts`). */
export function DuelCard({ you, friend }: { you: DuelSide; friend: DuelSide }) {
  const sides = [you, friend];
  const won = you.overall === friend.overall ? null : you.overall > friend.overall ? you : friend;
  const scored = you.scores && friend.scores;
  const man = (side: DuelSide, ps: string) => side.starters.find((x) => x.position === ps)?.name;
  return (
    <div className="shx">
      <div className="shx-m">
        <span className="shx-mark">{BRAND_MARK}</span>
        <b>{BRAND}</b>
        <span>All-Time Draft challenge</span>
      </div>
      <div className="shx-h">
        {sides.map((x, i) => (
          <div key={i} className="shx-t" style={teamPanel(x.name)}>
            <span>{teamNickname(x.name)}</span>
            <b>{x.overall}</b>
            <span>
              {x.rank === 1 ? 'Best' : `No. ${x.rank}`} of {x.fieldSize}
            </span>
          </div>
        ))}
      </div>
      <div className="shx-s">
        <small>Same board, two drafts</small>
        <h2 className={won && teamNickname(won.name).length > 14 ? 's' : undefined}>{won ? `${teamNickname(won.name)} win` : 'A tie'}</h2>
      </div>
      <div className="shx-vs">
        {SLOT_ORDER.map((ps) => (
          <div key={ps}>
            {sides.map((x, i) => {
              const name = man(x, ps);
              return (
                <span key={i} className={i ? 'r' : undefined}>
                  <span className="shx-r" style={{ '--team': 'var(--tc)', ...teamPanel(x.name) } as CSSProperties}>
                    {name && <NFace name={name} />}
                  </span>
                  <b>{name ? lastName(name) : '—'}</b>
                </span>
              );
            })}
            <i>{ps}</i>
          </div>
        ))}
      </div>
      {scored && (
        <div className="shx-sc">
          {DUEL_SCORES.map((l) => (
            <span key={l}>{l}</span>
          ))}
          {sides.map((x, i) =>
            x.scores!.map((v, k) => (
              <b key={`${i}${k}`} style={teamPanel(x.name)} className={v > sides[1 - i].scores![k] ? 'w' : undefined}>
                {v}
              </b>
            )),
          )}
        </div>
      )}
    </div>
  );
}

/** The card is laid out at its own size and scaled down as one picture to the room there is, in width and in height
 * (2026-10-29, playtest 13; a story's height too since 2026-12-24). The saved image is taken from the unscaled card. */
const CARD_WIDTH = 540;
const CARD_HEIGHT = { post: 675, story: 960 };
/** The window's own rows around the card: Post / Story, the buttons, the padding. */
const AROUND = 210;
function FitCard({ height, children }: { height: number; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, left: 0 });
  useLayoutEffect(() => {
    const o = outer.current;
    if (!o) return;
    const measure = () => {
      const scale = Math.min(1, o.clientWidth / CARD_WIDTH, Math.max(300, window.innerHeight - AROUND) / height);
      setFit({ scale, left: Math.max(0, (o.clientWidth - CARD_WIDTH * scale) / 2) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [height]);
  return (
    <div ref={outer} className="fit-card" style={{ height: height * fit.scale }}>
      <div style={{ width: CARD_WIDTH, marginLeft: fit.left, transform: `scale(${fit.scale})`, transformOrigin: 'top left' }}>{children}</div>
    </div>
  );
}

/** The share window: Post / Story, the poster, Save image and Copy link. */
export function ShareNight({ d, link, fileName, onClose }: { d: PosterData; link?: string; fileName: string; onClose: () => void }) {
  const [kind, setKind] = useState<'post' | 'story'>('post');
  const ref = useRef<HTMLDivElement>(null);
  const { saveState, saveImage } = useSaveCardImage(ref, shareFilename(fileName, `${d.mode}-${kind}`), `${BRAND} · ${d.mode}`);
  const [copied, setCopied] = useState(false);
  return (
    <>
      <div className="drawer-dim" onClick={onClose} aria-hidden />
      <div className="modal sharem2" role="dialog" aria-modal="true" aria-label="Share">
        <div className="sm-head">
          <span className="sw2">
            {(
              [
                ['post', 'Post'],
                ['story', 'Story'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" className={kind === k ? 'on' : undefined} onClick={() => setKind(k)}>
                {l}
              </button>
            ))}
          </span>
          <button type="button" className="x" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        <FitCard height={CARD_HEIGHT[kind]}>
          <div ref={ref}>
            <Poster d={d} story={kind === 'story'} />
          </div>
        </FitCard>
        <div className="btn2" style={{ marginTop: 14 }}>
          <Btn onClick={saveImage} disabled={saveState === 'building'}>
            {saveState === 'building' ? 'Saving…' : saveState === 'saved' ? '✓ Saved' : saveState === 'error' ? 'Try again' : 'Save image'}
          </Btn>
          {link ? (
            <Btn
              kind="line"
              onClick={async () => {
                if (await copyLink(link)) {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                }
              }}
            >
              {copied ? '✓ Copied' : 'Copy link'}
            </Btn>
          ) : (
            <Btn kind="line" onClick={onClose}>
              Close
            </Btn>
          )}
        </div>
      </div>
    </>
  );
}
