import { useEffect, useRef, useState } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { foulsOf, isOut, type Match, type State } from '../engine/planGame';
import { positionFitMultiplier, STARTER_SLOTS } from '../engine/positions';
import { defenseRatingGrade, offenseRatingGrade } from '../engine/ratingScale';
import { buzz, cx, H3 } from '../night/ui';
import { Face } from './PlanPieces';
import { nameOf } from './planWords';

/** Two taps change two men: one of the five and one of the bench. */
function useSubs(match: Match, five: Lineup, set: (f: Lineup) => void) {
  const [held, setHeld] = useState<string | null>(null), slotOf = (id: string) => STARTER_SLOTS.find((s) => five[s]!.id === id), man = (id: string) => match.teams[0].men.find((p) => p.id === id)!, bench = match.teams[0].men.filter((p) => !slotOf(p.id));
  const tap = (p: PlayerSpan) => {
    buzz(8);
    if (!held || held === p.id) return setHeld(held === p.id ? null : p.id);
    const a = slotOf(held), b = slotOf(p.id);
    if (!a === !b) return setHeld(p.id);
    set({ ...five, [(a ?? b)!]: a ? p : man(held) });
    setHeld(null);
  };
  const hint = held ? (slotOf(held) ? `Tap who comes in for ${nameOf(man(held))}.` : `Tap who sits down for ${nameOf(man(held))}.`) : null;
  return { held, tap, slotOf, man, bench, hint };
}
const foulsWord = (f: number) => (f === 1 ? '1 foul' : `${f} fouls`);
/** In a time-out: who plays from here on. Without `t`, before the tip: who plays the end of a close game. */
export default function Subs({ match, t, five: was, onClose }: { match: Match; t?: State; five: Lineup; onClose: (f: Lineup) => void }) {
  const [five, setFive] = useState(was), { held, tap, slotOf, man, bench, hint } = useSubs(match, five, setFive), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose(was);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const row = (p: PlayerSpan, slot?: Position) => {
    const out = !!t && isOut(t, 0, p.id), l = t?.lines[0][p.id], f = t ? foulsOf(t, 0, p.id) : 0, e = Math.round(t?.energy[0][p.id] ?? 100), target = held && held !== p.id ? (slot ?? slotOf(held)) : slot, mover = held && held !== p.id && slot && !slotOf(held) ? man(held) : p, off = target && positionFitMultiplier(mover, target) < 0.9;
    return (
      <button key={p.id} type="button" className={cx('pg-row', held === p.id && 'on', held && held !== p.id && !slot === !!slotOf(held) && 'can')} disabled={out} aria-pressed={held === p.id} onClick={() => tap(p)}>
        <span className={cx('pos', off && 'dn')}>{slot ?? p.primaryPosition}</span>
        <Face p={p} />
        <span className="mid">
          <b>{nameOf(p)}</b>
          <span>
            OFF <b>{offenseRatingGrade(p)}</b> DEF <b>{defenseRatingGrade(p)}</b>
            {off && <em>out of place</em>}
          </span>
        </span>
        {t && (
          <>
            <span className="num">
              <span>{l?.pts ?? 0} pts</span>
              {out ? <em className="dn">fouled out</em> : f > 0 && <em className={cx(f >= 4 && 'dn')}>{foulsWord(f)}</em>}
            </span>
            <span className={cx('legs', e < 45 ? 'dn' : e < 65 && 'mid')}>
              {e}
              <i>
                <em style={{ width: `${e}%` }} />
              </i>
            </span>
          </>
        )}
      </button>
    );
  };
  return (
    <div className="pg-sheet" role="dialog" aria-modal="true" aria-label={t ? 'Subs' : 'Closing five'} onClick={(e) => e.target === e.currentTarget && onClose(five)}>
      <div ref={box} tabIndex={-1}>
        <header>
          <h2>{t ? 'Subs' : 'Closing five'}</h2>
          {t && <span>Energy</span>}
        </header>
        <p>{hint ?? (t ? 'Your assistant rests tired men by himself. To change it, tap two men.' : 'They play the last six minutes when it is close, tired or not. To change it, tap two men.')}</p>
        <div>{STARTER_SLOTS.map((s) => row(five[s]!, s))}</div>
        <H3>Bench</H3>
        <div>{bench.map((p) => row(p))}</div>
        <button type="button" className="btn go" onClick={() => onClose(five)}>
          Done
        </button>
      </div>
    </div>
  );
}
