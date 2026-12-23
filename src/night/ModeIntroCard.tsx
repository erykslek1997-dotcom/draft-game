import { useMemo } from 'react';
import { headshotUrl } from '../data/headshots';
import { primeOf } from '../engine/prime';
import { pairStarterMinutes } from '../engine/rotation';
import { CardRead, sampleStar } from './DrawFiveIntro';
import { spanBand } from './ui';
import type { CSSProperties } from 'react';

/**
 * The pre-game's player-data bands (mockup `docs/mockups/pregame`), apart from `ModeIntro.tsx` so the All-Time lottery
 * can show its pre-game before the player data has loaded: the sample card and, in the All-Time Draft, a pair's minutes.
 */
const surname = (name: string) => name.split(' ').slice(-1)[0];
const SAMPLE: Record<'mini' | 'alltime' | 'duel', string> = { mini: 'Kevin Durant', alltime: 'Tim Duncan', duel: 'Stephen Curry' };

export default function ModeIntroCard({ mode, cap }: { mode: 'mini' | 'alltime' | 'duel'; cap: number }) {
  const star = useMemo(() => sampleStar(new Set(), [SAMPLE[mode]]), [mode]);
  return (
    <>
      {star && <CardRead span={star} cap={cap} years={mode === 'alltime'} />}
      {mode === 'alltime' && <IntroPairs />}
    </>
  );
}

/** Two at a position share its 48 minutes, by their PRIME gap (`pairStarterMinutes`). */
function IntroPairs() {
  const [a, b] = useMemo(() => [sampleStar(new Set(), ['Magic Johnson']), sampleStar(new Set(), ['Kyle Lowry'])], []);
  if (!a || !b) return null;
  const mins = pairStarterMinutes(a, b);
  const gap = primeOf(a) - primeOf(b);
  const row = (s: typeof a, lo: boolean) => {
    const src = headshotUrl(s.playerName);
    return (
      <div className="pg-pl" style={{ '--team': spanBand(s).color } as CSSProperties}>
        {src ? <img alt="" src={src} /> : <span />}
        <div>
          <b>{s.playerName}</b>
          <small>
            {s.spanLabel} · {spanBand(s).code} · {s.primaryPosition}
          </small>
        </div>
        <em className={lo ? 'lo' : undefined}>{primeOf(s)}</em>
      </div>
    );
  };
  return (
    <div className="pg-pairs">
      <div>
        <h3>Who plays: two at a position</h3>
        <p>
          The two players at a position share its <b>48 minutes</b>. Each point of PRIME between them is a minute more for the better one. A star barely needs a backup; two alike split it.
        </p>
        <div className="pg-scale">
          <span>0 apart: 24–24</span>
          <span>8 apart: 32–16</span>
          <span>14+ apart: 38–10</span>
        </div>
      </div>
      <div className="pg-pair">
        {row(a, false)}
        {row(b, true)}
        <div className="pg-min">
          <i style={{ flex: mins }}>{mins} min</i>
          <i style={{ flex: 48 - mins }}>{48 - mins}</i>
        </div>
        <div className="pg-min-l">
          <span>{surname(a.playerName)}</span>
          <span>{gap} points apart</span>
          <span>{surname(b.playerName)}</span>
        </div>
      </div>
    </div>
  );
}
