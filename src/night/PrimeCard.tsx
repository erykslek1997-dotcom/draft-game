import { useState, type CSSProperties, type ReactNode } from 'react';
import type { PlayerSpan } from '../data/schema';
import { headshotUrl } from '../data/headshots';
import { isBombMasked, maskName, maskYears } from '../components/bombMask';
import { primeOf } from '../engine/prime';
import { defenseRatingGrade, offenseRatingGrade, playmakingRatingGrade, reboundingRatingGrade, shootingGrade } from '../engine/ratingScale';
import { fmtCaps, cx } from './frame';
import { spanBand } from './ui';

/**
 * The Draw Five card (2026-12-23, the user's pick from the card canvas, "najlepsza wersja"): a
 * graded label on top (years, team, position, the name, and his PRIME as the grade), the photo on
 * the team's colour, his scouting letters on the one scale, and the price on a bar that is the same
 * for every card. PRIME 95+ is gold.
 */
const LETTERS: { key: string; grade: (s: PlayerSpan) => string }[] = [
  { key: 'OFF', grade: offenseRatingGrade },
  { key: 'DEF', grade: defenseRatingGrade },
  { key: 'SHT', grade: shootingGrade },
  { key: 'REB', grade: reboundingRatingGrade },
  { key: 'PLY', grade: playmakingRatingGrade },
];
const letterTone = (g: string) => (g[0] === 'S' || g[0] === 'A' ? 'hi' : g[0] === 'D' || g[0] === 'F' ? 'lo' : undefined);

function initials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function PrimeCard({
  span,
  cls,
  over,
  took,
  onClick,
  title,
  cost,
}: {
  span: PlayerSpan;
  cls?: string;
  /** "Over the cap by 0.9" on the price bar. */
  over?: string;
  /** The AI's choice tag. */
  took?: string;
  onClick?: () => void;
  title?: string;
  /** A price other than his shots a game (a turned-over Joker). */
  cost?: number;
}) {
  const band = spanBand(span);
  const prime = primeOf(span);
  const masked = isBombMasked(span.playerName);
  const src = masked ? null : headshotUrl(span.playerName);
  const [failed, setFailed] = useState(false);
  const inner: ReactNode = (
    <>
      <div className="pc-lab">
        <div className="pc-lab-l">
          <span>
            {maskYears(span.playerName, span.spanLabel)} · {band.code} · {span.primaryPosition}
          </span>
          <b>{maskName(span.playerName)}</b>
        </div>
        <div className="pc-lab-r">
          <span>PRIME</span>
          <b>{prime}</b>
        </div>
      </div>
      <div className="pc-win">{src && !failed ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} /> : <span className="pc-ini">{masked ? '?' : initials(span.playerName)}</span>}</div>
      <ul className="pc-rep">
        {LETTERS.map(({ key, grade }) => {
          const g = grade(span);
          return (
            <li key={key}>
              <b className={letterTone(g)}>{g}</b>
              <span>{key}</span>
            </li>
          );
        })}
      </ul>
      <div className={cx('pc-bar', over && 'over')}>
        {over ? (
          <span>{over}</span>
        ) : (
          <>
            <b>{fmtCaps(cost ?? span.fga)}</b>
            <span>CAPS</span>
          </>
        )}
      </div>
      {took && <span className="took">{took}</span>}
    </>
  );
  const style = { '--team': band.color } as CSSProperties;
  const className = cx('card', 'pcard', prime >= 95 && 'gold', cls);
  return onClick ? (
    <button type="button" className={className} style={style} onClick={onClick} title={title}>
      {inner}
    </button>
  ) : (
    <div className={className} style={style} title={title}>
      {inner}
    </div>
  );
}

/** The face-down Joker in the same frame: "PRIME ?", a gold window, his price on the bar. */
export function PrimeJoker({ price, pos, blocked, chosen, onPick }: { price: number; pos: string; blocked: boolean; chosen?: boolean; onPick: () => void }) {
  return (
    <button type="button" className={cx('card', 'pcard', 'pjoker', blocked && 'dim', chosen && 'chosen')} disabled={blocked} onClick={onPick} title="A Joker: even odds a legend or a scrub">
      <div className="pc-lab">
        <div className="pc-lab-l">
          <span>{pos} · face down</span>
          <b>Joker</b>
        </div>
        <div className="pc-lab-r">
          <span>PRIME</span>
          <b>?</b>
        </div>
      </div>
      <div className="pc-win">
        <span className="pc-q">?</span>
      </div>
      <div className="pc-jk">
        <span>
          <b>50%</b> legend
        </span>
        <span>
          <b>50%</b> scrub
        </span>
      </div>
      <div className="pc-bar">
        <b>{fmtCaps(price)}</b>
        <span>CAPS</span>
      </div>
    </button>
  );
}
