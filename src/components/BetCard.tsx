import { cx } from '../night/ui';
import type { Bet, Came, Zone } from './planBet';
import { nameOf } from './planNames';
import PlanFilm from './PlanFilm';
import { Face } from './PlanPieces';

/** A half floor of 132 by 104, and where the word of each part of it stands. */
const AREA: Record<Zone, { d: string; at: [number, number] }> = {
  rim: { d: 'M42 1h48v40H42z', at: [66, 33] },
  mid: { d: 'M15 1h27v40h48V1h27v14a51 51 0 0 1-102 0z', at: [66, 56] },
  three: { d: 'M1 1h14v14a51 51 0 0 0 102 0V1h14v102H1z', at: [66, 89] },
};
const SAYS = { '-1': 'fewer', '0': '', '1': 'more' };
/** Where the shots go, or who gets the ball. */
function Picture({ shots, less, more }: Bet) {
  if (shots)
    return (
      <svg viewBox="0 0 132 104" role="img" aria-label={(Object.keys(AREA) as Zone[]).flatMap((z) => (shots[z] ? `${SAYS[shots[z]]} ${{ rim: 'shots at the rim', mid: 'jump shots', three: 'threes' }[z]}` : [])).join(', ')}>
        {(Object.keys(AREA) as Zone[]).map((z) => (
          <path key={z} className={cx('z', shots[z] > 0 && 'more', shots[z] < 0 && 'less')} d={AREA[z].d} />
        ))}
        <path className="l" d="M1 1h130v102H1zM15 1v14a51 51 0 0 0 102 0V1M42 1v40h48V1" />
        <circle className="hoop" cx="66" cy="10" r="4" />
        {(Object.keys(AREA) as Zone[]).map((z) => (
          <text key={z} x={AREA[z].at[0]} y={AREA[z].at[1]} className={cx(shots[z] > 0 && 'more')}>
            {SAYS[shots[z]]}
          </text>
        ))}
      </svg>
    );
  return (
    <div className="men">
      {more && (
        <figure className="more">
          <Face p={more} size="lg" />
          <figcaption>
            {nameOf(more)} <i>more</i>
          </figcaption>
        </figure>
      )}
      {less && (
        <figure>
          <Face p={less} size="sm" />
          <figcaption>
            {nameOf(less)} <i>less</i>
          </figcaption>
        </figure>
      )}
    </div>
  );
}
/** One half of the plan: what you close, what that opens, and what you bet on. */
export default function BetCard({ of, x, more, still }: { of: string; x: Bet; more?: string; still?: boolean }) {
  if (x.film) return <PlanFilm key={x.film.key} film={x.film} more={more} still={still} />;
  return (
    <section className="pg-bet" aria-live="polite" aria-label={of}>
      <Picture {...x} />
      <div key={x.closes + x.opens}>
        <b>{x.closes}</b>
        <b>{x.opens}</b>
        <p>{x.bet}</p>
        {more && <p className="new">{more}</p>}
      </div>
    </section>
  );
}
/** How both bets stand, in the middle of the game or after it. */
export function HowItGoes({ l }: { l: { x: Bet; came: Came }[] }) {
  return (
    <ul className="pg-goes">
      {l.map(({ x, came }) => (
        <li key={x.closes} className={came.tone}>
          <b>{x.film?.name ?? x.opens}</b>
          <span>
            {x.film ? <i>{came.facts}</i> : came.facts} {came.night && <i>{came.night}</i>}
          </span>
        </li>
      ))}
    </ul>
  );
}
