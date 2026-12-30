import type { Position } from '../data/schema';
import { fmtCaps } from '../night/frame';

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
  recent: { n: number; code: string; name: string }[];
  next: { pick: number; away: number } | null;
  /** How much of the cap is spent, 0 to 1. */
  full?: number;
}

export function PickBar({ round, pick, clock, capsLeft, hint, positions, slots, selected, onPosition, recent, next, full }: PickBarProps) {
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
      {(recent.length > 0 || next) && (
        <div className="pb-foot">
          {recent.length > 0 && <span className="pb-k">Just taken</span>}
          {recent.map((r) => (
            <span key={r.n} className="pb-r">
              <b>#{r.n}</b> {r.code}, {r.name}
            </span>
          ))}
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
