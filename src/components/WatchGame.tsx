import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { PlayerSpan } from '../data/schema';
import type { LiveGameResult } from '../engine/liveGame';
import { linesOf, type Side } from '../engine/planGame';
import { teamNickname } from '../engine/teamNames';
import '../night/plan.css';
import { useBack } from '../night/back';
import { cx, H3 } from '../night/ui';
import { GOLD, useGround } from '../night/groundMood';
import { Bug, rivalNamed, seamOf, Tabs, usIn, type Rival } from './PlanPieces';
import Play, { loadView, saveView, type View } from './PlanPlay';
import { BoxTable, Lead, Quarters, Teams } from './PlanStats';
import { everybody } from './planWords';
import { useWide } from './useWide';
import { toldOf, turned } from './watched';

export interface Sides {
  /** Full names, "Tulsa Oilers", and what the board calls them: "TUL". */
  names: [string, string];
  codes: [string, string];
  /** Your side, if one of them is yours: it stands on the left. */
  you?: 0 | 1;
}
/**
 * One match screen for every game (2026-12-28, the user): this one is already decided, so there is no plan and no time-out in it. You
 * see it run, or go to the final score.
 */
export default function WatchGame({ game, sides, seed, status, done, onFinish, onBack, onPlayer }: {
  game: LiveGameResult;
  sides: Sides;
  seed: string;
  /** What the result means: "Tulsa lead the series 2–1". */
  status?: ReactNode;
  /** The buttons under the final score. */
  done: ReactNode;
  /** The final score is on the board. */
  onFinish?: () => void;
  onBack?: () => void;
  /** His own card, from the box score. */
  onPlayer?: (side: 0 | 1, p: PlayerSpan) => void;
}) {
  const flip = sides.you === 1, told = useMemo(() => toldOf(flip ? turned(game) : game, seed, flip ? [sides.codes[1], sides.codes[0]] : sides.codes), [game, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const [l, r] = flip ? [1, 0] : [0, 1], rival = useMemo((): Rival => ({ ...rivalNamed(sides.names[r], sides.codes[r]), ...(/^you$/i.test(sides.names[l]) ? {} : { ours: rivalNamed(sides.names[l], sides.codes[l]).bg }), ...(sides.you === undefined ? { us: { code: sides.codes[l], team: sides.names[l] } } : {}) }), [sides.names[0], sides.names[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const men = useMemo(() => everybody(told.match), [told]), [over, setOver] = useState(false), [view, setView0] = useState(loadView), setView = (v: View) => (saveView(v), setView0(v)), finish = useRef(onFinish);
  finish.current = onFinish;
  useEffect(() => {
    if (!over) return;
    window.scrollTo(0, 0);
    finish.current?.();
  }, [over]);
  return (
    <div className="nt pg" style={{ '--c': rival.bg, '--k': rival.fg } as CSSProperties}>
      {over ? (
        <Final told={told} rival={rival} status={status} done={done} onBack={onBack} onPlayer={onPlayer && ((s, p) => onPlayer((flip ? 1 - s : s) as Side, p))} />
      ) : (
        <Play match={told.match} decided={told} start={[{ kind: 'on' }]} rival={rival} men={men} usual={null} view={view} onView={setView} onLeave={onBack} onStop={() => undefined} onDone={() => setOver(true)} />
      )}
    </div>
  );
}
/** "Comets win", but "Team O'Neal wins". */
const wonBy = (team: string) => (team.startsWith('Team ') ? `${team} wins` : `${teamNickname(team)} win`);
function Final({ told, rival, status, done, onBack, onPlayer }: { told: ReturnType<typeof toldOf>; rival: Rival; status?: ReactNode; done: ReactNode; onBack?: () => void; onPlayer?: (side: Side, p: PlayerSpan) => void }) {
  const live = told.stateOf(told.whole).live!, [a, b] = live.final, us = usIn(rival), lines = linesOf(live), [page, setPage] = useState<'game' | 'us' | 'them'>('game');
  useGround({ seam: !rival.us && a > b ? GOLD : seamOf(rival, [a, b]) });
  useBack(onBack);
  const box = (side: Side) => (
    <section key={side}>
      <H3>{side ? rival.team : us.team}</H3>
      <BoxTable match={told.match} lines={lines} side={side} onPlayer={onPlayer && ((p) => onPlayer(side, p))} />
    </section>
  );
  const wide = useWide(), all = live.moments.length;
  return (
    <main className="pg-end">
      <header className={cx(!rival.us && a > b && 'won')}>
        <h1>{rival.us ? wonBy(a > b ? us.team : rival.team) : a > b ? 'You win' : 'You lose'}</h1>
        <Bug score={[a, b]} when={live.quarters[0].length > 4 ? 'Final OT' : 'Final'} rival={rival} />
        {status && <p>{status}</p>}
      </header>
      {!wide && <Tabs label="The game" of={[{ k: 'game', name: 'The game' }, { k: 'us', name: rival.us ? us.code : 'Your team' }, { k: 'them', name: rival.code }]} on={page} onPick={setPage} />}
      {!wide && page !== 'game' ? (
        box(page === 'us' ? 0 : 1)
      ) : (
        <>
          <Lead live={live} upTo={all} rival={rival} />
          <div className="pg-boxes">
            <Quarters live={live} upTo={all} rival={rival} />
            <Teams live={live} upTo={all} rival={rival} />
          </div>
          {wide && <div className="pg-boxes">{([0, 1] as const).map(box)}</div>}
        </>
      )}
      <div className="pg-go">{done}</div>
    </main>
  );
}
