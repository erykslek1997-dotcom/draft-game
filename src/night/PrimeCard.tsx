import { useContext, useState, type CSSProperties, type ReactNode } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import { headshotUrl } from '../data/headshots';
import { isBombMasked, maskName, maskYears } from '../components/bombMask';
import { isNewTo, sought } from '../components/collection';
import { primeOf } from '../engine/prime';
import { defenseRatingGrade, offenseRatingGrade, playmakingRatingGrade, reboundingRatingGrade, shootingGrade } from '../engine/ratingScale';
import { initialAndSurname } from '../data/nicknames';
import { finishOf } from './finish';
import { FaceContext, FitName, cx, fmtCaps } from './frame';
import { NFace, fitForms, phoneSlotForms, spanBand } from './ui';

/**
 * The Draw Five card (2026-12-23, the user's pick from the card canvas, "najlepsza wersja"): a
 * graded label on top (years, team, position, the name, and his PRIME as the grade), the photo on
 * the team's colour, his scouting letters on the one scale, and the price on a bar that is the same
 * for every card. What its frame is made of: `finish.css`.
 */
export const LETTERS: { key: string; grade: (s: PlayerSpan) => string }[] = [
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
  /** A man to choose whose card you are after, or who is not in The Collection yet. */
  const tag = !!onClick && !masked && (sought(span.playerName) ?? (isNewTo(span.playerName) && 'NEW'));
  const inner: ReactNode = (
    <>
      <div className="pc-lab">
        <div className="pc-lab-l">
          <span>
            {maskYears(span.playerName, span.spanLabel)}, {band.code}
            <i>, {span.primaryPosition}</i>
          </span>
          <FitName as="b" forms={fitForms(span.playerName, (n) => [n, initialAndSurname(n), initialAndSurname(n).replace(/^\S+\. /, '')])} />
        </div>
        <div className="pc-lab-r">
          <span>PRIME</span>
          <b>{masked ? '?' : prime}</b>
        </div>
      </div>
      <div className="pc-win">{tag && <em className={cx('nw', tag !== 'NEW' && 'ht')}>{tag}</em>}{src && !failed ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} /> : <span className="pc-ini">{masked ? '?' : initials(span.playerName)}</span>}</div>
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
  const className = cx('card', 'pcard', 'fin', masked ? 'paper' : finishOf(prime), cls);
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

/**
 * The card laid flat for a phone's draft list (2026-12-23, the user's pick "B1 ale bez kreski w
 * środku"): the photo on the team's colour, the label with his PRIME, the letters, and the price
 * block that holds the Draft button.
 */
export function PrimeRow({
  span,
  pos,
  cls,
  note,
  over,
  then,
  foot,
  title,
  onOpen,
  onDraft,
  onYears,
  more = 0,
  starred,
  onStar,
}: {
  span: PlayerSpan;
  pos: string;
  cls?: string;
  /** Why he can't be yours: "taken #33", "Lakers · not today". */
  note?: string;
  /** Costs more than the next pick may spend: the price in red. */
  over?: boolean;
  /** What is left for each of the others once you take him; `tight`: not much. */
  then?: { each: number; tight: boolean };
  /** Under the price where the button would be: his minutes (the rotation). */
  foot?: string;
  title?: string;
  onOpen?: () => void;
  /** Absent: no button (someone else's turn, or he doesn't fit). */
  onDraft?: () => void;
  /** 2026-12-23 (the desktop list as cards): his other stretches, `more` of them; the years become a button. */
  onYears?: () => void;
  more?: number;
  /** The Big Board star. */
  starred?: boolean;
  onStar?: () => void;
}) {
  const band = spanBand(span);
  const masked = isBombMasked(span.playerName);
  const tag = !!onDraft && !masked && (sought(span.playerName) ?? (isNewTo(span.playerName) && 'NEW'));
  const prime = primeOf(span);
  const name = maskName(span.playerName);
  const label = <FitName as="b" forms={fitForms(span.playerName, (n) => [n, initialAndSurname(n)])} />;
  return (
    <div
      data-id={span.id}
      className={cx('prow', 'fin', masked ? 'paper' : finishOf(prime), onOpen && 'clk', cls)}
      style={{ '--team': band.color } as CSSProperties}
      title={title}
      onClick={onOpen ? (e) => { if (!(e.target as HTMLElement).closest('button')) onOpen(); } : undefined}
    >
      <div className="pr-ph">
        {tag && <em className={cx('nw', tag !== 'NEW' && 'ht')}>{tag}</em>}
        <NFace name={span.playerName} />
      </div>
      <div className="pr-bd">
        <div className="pr-lab">
          <div>
            {note || !onYears || more < 1 ? (
              <span className={note ? 'nt-why' : undefined}>{note ?? `${maskYears(span.playerName, span.spanLabel)}, ${band.code}, ${pos}`}</span>
            ) : (
              <span>
                <button type="button" className="pr-yrs" onClick={onYears} title="His other stretches">
                  {maskYears(span.playerName, span.spanLabel)}
                  <small>+{more}</small>
                </button>
                {`, ${band.code}, ${pos}`}
              </span>
            )}
            {onOpen ? (
              <button type="button" onClick={onOpen} title="Open his card">
                {label}
              </button>
            ) : (
              label
            )}
          </div>
          {onStar && (
            <button type="button" className={cx('star', starred && 'on')} aria-pressed={!!starred} aria-label={starred ? `Remove ${name} from your Big Board` : `Add ${name} to your Big Board`} onClick={onStar}>
              ★
            </button>
          )}
          <div className="pr-pr">
            <span>PRIME</span>
            <b>{masked ? '?' : prime}</b>
          </div>
        </div>
        <ul className="pc-rep">
          {LETTERS.map(({ key, grade }) => {
            const g = masked ? '?' : grade(span);
            return (
              <li key={key}>
                <b className={letterTone(g)}>{g}</b>
                <span>{key}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className={cx('pr-ct', over && 'over')}>
        {/* 2026-12-23 (the user's red line): the price is as tall as the label, so the label's bottom edge meets the top of Draft */}
        <div className={cx('pr-cap', then && 'has-then')}>
          <b>{fmtCaps(span.fga)}</b>
          <span>CAPS</span>
          {then && (
            <i className={cx(then.tight && 'tight')} title={`Take him and you have ${fmtCaps(then.each)} caps a player for the rest`}>
              then {fmtCaps(then.each)}
            </i>
          )}
        </div>
        {foot && <em>{foot}</em>}
        {onDraft && (
          <button type="button" className="draft" onClick={onDraft} aria-label={`Draft ${name}`}>
            Draft
          </button>
        )}
      </div>
    </div>
  );
}

/** The face-down Joker in the same frame: "PRIME ?", a gold window, his price on the bar. */
export function PrimeJoker({ price, pos, blocked, chosen, onPick }: { price: number; pos: string; blocked: boolean; chosen?: boolean; onPick: () => void }) {
  return (
    <button type="button" className={cx('card', 'pcard', 'fin', 'paper', 'pjoker', blocked && 'dim', chosen && 'chosen')} disabled={blocked} onClick={onPick} title="A Joker: even odds a legend or a scrub">
      <div className="pc-lab">
        <div className="pc-lab-l">
          <span>{pos}, face down</span>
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

/**
 * The same card, small (2026-12-23, the user: one card everywhere): a slot of your five, a results
 * five, a rival's five. A wide one adds the years and, with `letters`, the scouting report; a phone's
 * keeps the position, PRIME, the face, the name and the price.
 */
export function PrimeMini({
  span,
  pos,
  mark,
  land,
  letters,
  openable,
  bench,
  title,
}: {
  span: PlayerSpan;
  pos: string;
  /** He's in the best five too: a gold ring and a tick. */
  mark?: boolean;
  /** Just landed in the slot. */
  land?: boolean;
  letters?: boolean;
  /** A tap on the face opens his card. */
  openable?: boolean;
  /** The backups' row: no photo, a tap anywhere opens his card. */
  bench?: boolean;
  title?: string;
}) {
  const masked = isBombMasked(span.playerName);
  const prime = primeOf(span);
  const open = useContext(FaceContext);
  const onClick = bench && open && !masked ? () => open(span) : undefined;
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={cx('pmini', 'filled', 'fin', masked ? 'paper' : finishOf(prime), (land || mark) && 'ring', land && 'lands', bench && 'bn')}
      style={{ '--team': spanBand(span).color } as CSSProperties}
      title={title ?? maskName(span.playerName)}
    >
      <div className="pm-in">
        <div className="pm-lab">
          <span className="pm-meta">
            {mark && <i aria-label="matches the best five">✓ </i>}
            {pos}
            <em>, {maskYears(span.playerName, span.spanLabel)}</em>
          </span>
          <span className="pm-pr" title="PRIME">
            {masked ? '?' : prime}
          </span>
          <span className="pm-nm">
            <FitName className="pm-l" forms={fitForms(span.playerName, (shown) => [initialAndSurname(shown)])} />
            <FitName className="pm-s" forms={fitForms(span.playerName, phoneSlotForms)} />
          </span>
          {/* the narrow card has no room for the line over the name; where seasons matter it says them under it */}
          <span className="pm-yr" aria-hidden>
            {maskYears(span.playerName, span.spanLabel)}
          </span>
        </div>
        {!bench && (
          <div className="pm-win">
            <NFace name={span.playerName} span={openable ? span : undefined} />
          </div>
        )}
        {letters && !masked && (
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
        )}
        <div className="pm-bar">
          <b>{fmtCaps(span.fga)}</b>
          <span>CAPS</span>
        </div>
      </div>
    </Tag>
  );
}

/** A slot of your five: filled (the small card), the active one (red), an empty one. */
export function Slot({ pos, span, state, small, land }: { pos: Position; span?: PlayerSpan; state?: 'active' | 'empty'; small?: ReactNode; land?: boolean }) {
  if (span) return <PrimeMini span={span} pos={pos} land={land} />;
  return (
    <div className={cx('slot', state === 'active' ? 'active' : 'empty')}>
      {pos}
      {small != null && <small>{small}</small>}
    </div>
  );
}
