import { useState } from 'react';
import type { ScorePart } from '../engine/scoring';

/**
 * 2026-11-28: a score's bar split into what it is built from (see `offenseParts` / `defenseParts`).
 * The user ("czy da się bardziej estetycznie"): four quiet groups on the bar — talent, team structure,
 * bonuses, penalties — one line of legend, and the full list behind "details".
 */
type Group = 'talent' | 'structure' | 'bonus' | 'penalty';
const GROUP_OF: Record<string, Group> = { otal: 'talent', dtal: 'talent', playmaking: 'structure', spacing: 'structure', mismatch: 'structure' };
const LABEL: Record<Group, string> = { talent: 'Talent', structure: 'Team structure', bonus: 'Bonuses', penalty: 'Penalties' };
const groupOf = (p: ScorePart): Group => (p.points < 0 ? 'penalty' : GROUP_OF[p.key] ?? 'bonus');

/** Whole points that still add up to the score (largest remainder). */
function wholeParts(parts: ScorePart[]): ScorePart[] {
  const total = Math.round(parts.reduce((s, p) => s + p.points, 0));
  const out = parts.map((p) => ({ ...p, points: Math.trunc(p.points) }));
  let left = total - out.reduce((s, p) => s + p.points, 0);
  const order = parts.map((p, i) => ({ i, r: p.points - Math.trunc(p.points) })).sort((a, b) => (left > 0 ? b.r - a.r : a.r - b.r));
  for (const { i } of order) {
    if (left === 0) break;
    out[i].points += Math.sign(left);
    left -= Math.sign(left);
  }
  return out;
}
function groups(parts: ScorePart[]): { g: Group; points: number }[] {
  const sum = new Map<Group, number>();
  for (const p of wholeParts(parts)) sum.set(groupOf(p), (sum.get(groupOf(p)) ?? 0) + p.points);
  return (['talent', 'structure', 'bonus', 'penalty'] as Group[]).map((g) => ({ g, points: sum.get(g) ?? 0 })).filter((x) => x.points !== 0);
}

export function SegBar({ parts }: { parts: ScorePart[] }) {
  const gs = groups(parts);
  const pen = -(gs.find((x) => x.g === 'penalty')?.points ?? 0);
  const pos = gs.filter((x) => x.g !== 'penalty');
  const w = (x: number) => `${Math.max(0, Math.min(100, x))}%`;
  // The penalty is taken off the end: the bar ends at the final score, the lost stretch shown faded after it.
  let left = pen;
  const shown = [...pos].reverse().map((x) => { const cut = Math.min(x.points, left); left -= cut; return { ...x, kept: x.points - cut }; }).reverse();
  return (
    <div className="seg" role="img" aria-label={gs.map((x) => `${LABEL[x.g]} ${x.points > 0 ? '+' : ''}${x.points}`).join(', ')}>
      {shown.map((x) => x.kept > 0 && <i key={x.g} className={`g-${x.g}`} style={{ width: w(x.kept) }} />)}
      {pen > 0 && <i className="g-penalty" style={{ width: w(pen) }} />}
    </div>
  );
}

export function SegLegend({ parts }: { parts: ScorePart[] }) {
  const [open, setOpen] = useState(false);
  const gs = groups(parts);
  const detail = wholeParts(parts).filter((p) => p.points !== 0);
  return (
    <div className="seg-leg">
      <div className="seg-sum">
        {gs.map((x) => (
          <span key={x.g} className={x.g === 'penalty' ? 'neg' : undefined}>
            <b className={`g-${x.g}`} />
            {LABEL[x.g]} <em>{x.points > 0 ? '+' : '−'}{Math.abs(x.points)}</em>
          </span>
        ))}
        <button type="button" className="seg-more" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? 'less ▴' : 'details ▾'}
        </button>
      </div>
      {open && (
        <ul className="seg-detail">
          {detail.map((p) => (
            <li key={p.key} className={p.points < 0 ? 'neg' : undefined}>
              <span>{p.label}</span>
              <em>{p.points > 0 ? '+' : '−'}{Math.abs(p.points)}</em>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
