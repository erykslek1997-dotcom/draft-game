import type { PlayerSpan, Position } from '../data/schema';
import { fmtCaps } from '../night/frame';
import { cx, lastName, NFace } from '../night/ui';

/** The dearest cards cost about this much: a limit above it stops nobody. */
const DEAR = 24;
/**
 * 2026-12-28 (a newcomer spent the caps on three big names and finished 12th of 16 on average): beside the caps left, what
 * an even share of them comes to, and the limit of this pick once it is one.
 */
export function capsHint(b: { capLeft: number; slotsLeft: number; maxThisPick: number }): string {
  if (b.slotsLeft < 2) return '';
  return `${fmtCaps(b.capLeft / b.slotsLeft)} a pick${b.maxThisPick < DEAR ? `, max ${fmtCaps(b.maxThisPick)}` : ''}`;
}

/**
 * 2026-12-22 (the user picked mock-up A2: "A2 klasa"): the on-the-clock bar of the All-Time Draft — one scoreboard row of
 * round/pick, caps (left, an even share a pick) and the five positions as filters (n of 2), and under it the last picks around the
 * league with your next pick. It replaces the big "Your pick" heading and its empty right side.
 */
export interface Gone {
  n: number;
  code: string;
  /** As the page may call him. */
  name: string;
  span: PlayerSpan;
  starred: boolean;
}
export interface PickBarProps {
  round: number;
  pick: number;
  clock?: string;
  capsLeft: string;
  hint: string;
  positions: { pos: Position; n: number }[];
  slots: number;
  selected: Position | null;
  onPosition: (pos: Position) => void;
  /** Who went since your last pick, the ones you starred first, then the best. */
  gone: Gone[];
  /** How many of each kind you have, once you have anybody; the one the list shows now. */
  kinds?: { kind: string; n: number }[];
  kind: string | null;
  onKind: (kind: string) => void;
  next: { pick: number; away: number } | null;
  /** How much of the cap is spent, 0 to 1. */
  full?: number;
  /** Men whose cards you hunt and who are still there; pressing one finds him in the list. */
  hunted?: string[];
  onHunted?: (name: string) => void;
}

export function PickBar({ round, pick, clock, capsLeft, hint, positions, slots, selected, onPosition, gone, kinds, kind, onKind, next, full, hunted = [], onHunted }: PickBarProps) {
  return (
    <section className="pickbar stick" aria-label="Your pick">
      <div className="pb-top">
        <div className="pb-clock">
          <span className="pb-eb">Round {round}, pick {pick}{clock ? `, ${clock}` : ''}</span>
          <span className="pb-title">Your pick</span>
        </div>
        <div className="pb-caps">
          <span className="pb-k">Caps left</span>
          <span className="pb-v">
            {capsLeft} <i>{hint}</i>
          </span>
          {full !== undefined && (
            <span className="pb-full" aria-hidden>
              <i style={{ width: `${Math.max(0, Math.min(1, full)) * 100}%` }} />
            </span>
          )}
        </div>
        <div className="pb-pos">
          {positions.map(({ pos, n }) => {
            const full = n >= slots;
            return (
              <button
                key={pos}
                type="button"
                className={`pb-p${full ? ' full' : ''}${selected === pos ? ' sel' : ''}`}
                aria-pressed={selected === pos}
                aria-label={`${pos}: ${full ? 'full' : `${n} of ${slots}`}, show ${pos}s`}
                onClick={() => onPosition(pos)}
              >
                {pos}
                <small>{full ? 'full' : `${n} of ${slots}`}</small>
              </button>
            );
          })}
        </div>
      </div>
      {kinds && (
        <div className="pb-kinds" role="group" aria-label="Your team so far">
          <span className="pb-k">Your team</span>
          {kinds.map((k) => (
            <button key={k.kind} type="button" className={cx(!k.n && 'none', kind === k.kind && 'sel')} aria-pressed={kind === k.kind} title={`Show ${k.kind.toLowerCase()}s you can take`} onClick={() => onKind(k.kind)}>
              <b>{k.n}</b> {k.n === 1 ? k.kind : `${k.kind}s`}
            </button>
          ))}
        </div>
      )}
      {hunted.length > 0 && (
        <div className="pb-kinds pb-hunt" role="group" aria-label="Your hunt">
          <span className="pb-k">Your hunt</span>
          {hunted.map((name) => (
            <button key={name} type="button" title={`Find ${name} in the list`} onClick={() => onHunted?.(name)}>
              {lastName(name)}
            </button>
          ))}
        </div>
      )}
      {(gone.length > 0 || next) && (
        <div className="pb-foot">
          {gone.length > 0 && <GoneRow gone={gone} />}
          {next && (
            <span className="pb-next">
              Your next pick: <b>#{next.pick}</b>, {next.away} {next.away === 1 ? 'pick' : 'picks'} away
            </span>
          )}
        </div>
      )}
    </section>
  );
}

/** As many as fit; on a phone the last ones are left out (`draw5.css`). */
const GONE_SHOWN = 8;
function GoneRow({ gone }: { gone: Gone[] }) {
  const l = gone.slice(0, GONE_SHOWN);
  return (
    <div className="pb-gone">
      <span className="pb-k">Gone</span>
      <ul>
        {l.map((g, i) => (
          <li key={g.n} className={cx(g.starred && 'star')} style={{ animationDelay: `${i * 80}ms` }} title={`#${g.n}, ${g.code}`}>
            <NFace name={g.name} span={g.span} />
            <span>{lastName(g.name)}</span>
          </li>
        ))}
      </ul>
      {/* one of the two shows, by the width */}
      {gone.length > GONE_SHOWN && <em className="wide">+{gone.length - GONE_SHOWN}</em>}
      {gone.length > 5 && <em className="narrow">+{gone.length - 5}</em>}
    </div>
  );
}
