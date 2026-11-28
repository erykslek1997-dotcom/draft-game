import type { ScorePart } from '../engine/scoring';

/** 2026-11-28: a score's bar split into its parts (see `offenseParts` / `defenseParts`). */
const FIXED: Record<string, string> = { otal: '#C9C2B2', dtal: '#C9C2B2', playmaking: '#6AA9FF', spacing: '#5FC98A', mismatch: '#B48CFF', real: '#6E6A62', glass: '#8FA3B8' };
const EXTRA = ['#F0B45A', '#5FD0D0', '#E58ACB', '#D9D36A', '#FF8F6B'];

export function partsColor(parts: ScorePart[]): Map<string, string> {
  const m = new Map<string, string>();
  let i = 0;
  for (const p of parts) if (p.points > 0) m.set(p.key, FIXED[p.key] ?? EXTRA[i++ % EXTRA.length]);
  return m;
}

export function SegBar({ parts }: { parts: ScorePart[] }) {
  const color = partsColor(parts);
  const pos = parts.filter((p) => p.points >= 0.5);
  const top = pos.reduce((s, p) => s + p.points, 0);
  const neg = -parts.filter((p) => p.points < 0).reduce((s, p) => s + p.points, 0);
  const w = (x: number) => `${Math.max(0, Math.min(100, x))}%`;
  return (
    <div className="seg" role="img" aria-label={parts.map((p) => `${p.label} ${p.points > 0 ? '+' : ''}${Math.round(p.points)}`).join(', ')}>
      {pos.map((p) => (
        <i key={p.key} style={{ width: w(p.points), background: color.get(p.key) }} title={`${p.label} +${Math.round(p.points)}`} />
      ))}
      {neg >= 0.5 && <em style={{ left: w(top - neg), width: w(neg) }} title={`Penalties −${Math.round(neg)}`} />}
    </div>
  );
}

/** Whole points that still add up to the score (largest remainder). */
function wholeParts(parts: ScorePart[]): ScorePart[] {
  const total = Math.round(parts.reduce((s, p) => s + p.points, 0));
  const floor = parts.map((p) => ({ ...p, points: Math.trunc(p.points) }));
  let left = total - floor.reduce((s, p) => s + p.points, 0);
  const order = parts.map((p, i) => ({ i, r: p.points - Math.trunc(p.points) })).sort((a, b) => (left > 0 ? b.r - a.r : a.r - b.r));
  for (const { i } of order) {
    if (left === 0) break;
    floor[i].points += Math.sign(left);
    left -= Math.sign(left);
  }
  return floor;
}

export function SegLegend({ parts }: { parts: ScorePart[] }) {
  const color = partsColor(parts);
  const shown = wholeParts(parts).filter((p) => p.points !== 0);
  return (
    <div className="seg-leg">
      {shown.map((p) => (
        <span key={p.key} className={p.points < 0 ? 'neg' : undefined}>
          <b style={{ background: p.points < 0 ? 'var(--red)' : color.get(p.key) }} />
          {p.label} <em>{p.points > 0 ? '+' : '−'}{Math.abs(p.points)}</em>
        </span>
      ))}
    </div>
  );
}
