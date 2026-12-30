import { careerResults, careerStats, levelOf } from '../online/career';
import { levelTitle } from '../online/careerPoints';
import './leagues.css';

/** What a game added to your level: the bar with its part lit up, and what is left to the next one (2026-12-30: from the very first game). */
export function LevelLine({ careerId }: { careerId: string }) {
  const xp = careerResults().find((r) => r.id === careerId)?.xp, lv = levelOf(careerStats().xp);
  if (!xp) return null;
  const pct = (v: number) => `${(100 * v) / lv.next}%`, now = Math.min(xp, lv.into), up = xp > lv.into;
  return (
    <section className="lvl" aria-label="Your level">
      <b>{up ? `Up to level ${lv.level}` : `Level ${lv.level}`}</b>
      <span>{levelTitle(lv.level)}</span>
      <span className="lgb-bar" aria-hidden>
        <i style={{ width: pct(lv.into - now) }} />
        <em style={{ width: pct(now) }} />
      </span>
      <span className="lgb-t">
        +{xp} XP, {lv.next - lv.into} to level {lv.level + 1}
      </span>
    </section>
  );
}
