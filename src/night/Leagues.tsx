import { LEAGUES, leagueAt } from '../engine/leagues';
import { leaguePoints, needOf, TITLE_POINTS, type Stand } from '../online/ladder';
import { cx } from './frame';
import './leagues.css';

/**
 * 2026-12-25, the leagues on screen: where you stand (`LeagueBar`), the whole way up on the pre-game (`LeagueSteps`) and
 * what a draft did (`LeagueMove`). Light: the menu uses the first.
 */
export const inLeague = (n: number): string => (n === 2 ? 'the NCAA' : n === 9 ? 'the MVP league' : leagueAt(n).name);

/** Your points on the way to the next league; `from` lights up what the last draft added. */
export function LeagueBar({ stand, from }: { stand: Pick<Stand, 'league' | 'points'>; from?: number }) {
  const need = needOf(stand.league);
  const pct = (v: number) => (need ? Math.min(100, (100 * v) / need) : 100);
  const gained = from !== undefined && stand.points > from;
  return (
    <span className="lgb">
      <span className="lgb-bar" aria-hidden>
        <i style={{ width: `${pct(gained ? from : stand.points)}%` }} />
        {gained && <em style={{ width: `${pct(stand.points) - pct(from)}%` }} />}
      </span>
      <span className="lgb-t">{need ? `${stand.points} / ${need} to ${leagueAt(stand.league + 1).name}` : `${stand.points} points`}</span>
    </span>
  );
}

export function LeagueSteps({ stand, mini = false }: { stand: Stand; mini?: boolean }) {
  const lg = leagueAt(stand.league);
  const need = needOf(stand.league);
  return (
    <div className="lgs">
      <div className="lgs-now">
        <small>
          League {stand.league} of {LEAGUES.length}
        </small>
        <b>{lg.name}</b>
        <p>{lg.line}</p>
      </div>
      <ol aria-label="The ladder">
        {LEAGUES.map((l, i) => (
          <li key={l.name} className={cx(i + 1 < stand.league && 'past', i + 1 === stand.league && 'on')}>
            <i />
            <span>{l.name}</span>
          </li>
        ))}
      </ol>
      <div className="lgs-pts">
        <LeagueBar stand={stand} />
        <p>
          First in the Power Ranking is {leaguePoints({ place: 1, field: 16, title: false, mini })} points, the {mini ? 'tournament' : 'ring'} {mini ? Math.round(TITLE_POINTS / 2) : TITLE_POINTS} more. The bottom half loses some.
          {need === null && ' There is nobody above you here but the other names on the leaderboard.'}
        </p>
      </div>
    </div>
  );
}

/** `advice`: one line for who took nothing from it. */
export function LeagueMove({ move, advice }: { move: { before: Stand; after: Stand; gain: number }; advice?: string }) {
  const { before, after, gain } = move;
  const up = after.league > before.league, down = after.league < before.league;
  // 2026-12-29 (the first-game audit): at zero there is nothing to lose, so it says what scores instead of a minus
  const nothing = !up && !down && gain <= 0 && after.points === 0 && before.points === 0;
  const lg = leagueAt(after.league);
  return (
    <section className={cx('lgm', up && 'up', down && 'down')} aria-label="Your league">
      <div>
        <small>{up ? 'Promoted' : down ? 'Sent down' : `League ${after.league}, ${lg.name}`}</small>
        <b>{up ? `Up to ${inLeague(after.league)}` : down ? `Back to ${inLeague(after.league)}` : nothing ? 'The top eight score' : `${gain > 0 ? '+' : gain < 0 ? '−' : ''}${Math.abs(gain)} ${Math.abs(gain) === 1 ? 'point' : 'points'}`}</b>
        {(up || down) && <p>{up ? lg.line : 'Three hard drafts in a row. The rivals there are your size.'}</p>}
        {nothing && advice && <p>{advice}</p>}
      </div>
      <LeagueBar stand={after} from={up || down ? undefined : before.points} />
    </section>
  );
}
