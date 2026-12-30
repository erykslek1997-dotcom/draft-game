import { useMemo, useRef, type CSSProperties } from 'react';
import { mapAt } from '../engine/runMap';
import { BENCH, RUN_CAP } from '../engine/runState';
import { TeamLogo } from '../components/TeamLogo';
import { PLACE } from '../components/runWords';
import { Btn } from './frame';
import { Pic, skipIntro } from './ModeIntro';
import { SIGN } from './RunMap';
import { useStory } from './story';

/**
 * The Run's pre-game (2026-12-30, the user: "każdy tryb taka animacja"): the other modes had one, and The Run began with its whole
 * board at once. The three rounds, how a run works and what waits on the road, part by part (`story.ts`).
 */
const KINDS = ['game', 'hard', 'market', 'camp', 'event', 'boss'] as const;
/** The road of the second step's picture: a round's places, and the way through them. */
const ROAD: [number, number, boolean?][] = [[8, 26, true], [30, 10], [30, 26], [30, 42, true], [52, 10], [52, 26, true], [52, 42], [74, 10, true], [74, 26], [74, 42]], BOSS = [96, 26];

export function RunIntro({ onStart }: { onStart: () => void }) {
  const box = useRef<HTMLElement>(null);
  useStory(box, 'run');
  const teams = useMemo(() => mapAt('the road', 1).flatMap((p) => (p.kind === 'game' || p.kind === 'hard' ? [p.team!] : [])), []);
  const way = [...ROAD.filter((d) => d[2]), BOSS];
  return (
    <section ref={box} className="d5i pg rn-in" style={{ '--opp': '#24426B', '--opp-ink': '#FFFFFF' } as CSSProperties}>
      <div className="d5i-goal">
        <h2>Win all three rounds</h2>
        <div className="pg-path">
          <div>
            <b data-from="0">{5 + BENCH}</b>
            <span>Your squad</span>
            <small>five starters, three for the bench</small>
          </div>
          <div>
            <b>1</b>
            <span>Round one</span>
            <small>the last game is the hardest</small>
          </div>
          <div>
            <b>2</b>
            <span>Round two</span>
            <small>a great five waits at the end</small>
          </div>
          <div className="ring">
            <b>3</b>
            <span>Round three</span>
            <small>the Machine waits at the end</small>
          </div>
        </div>
        <p>You can lose one game and play it again. A second loss ends the run.</p>
      </div>
      <div className="d5i-how">
        <h3>How a run works</h3>
        <ol>
          <li>
            <Pic cls="slots2" n={8} on={[0, 1, 2, 3, 4, 5, 6, 7]} />
            <b>1. Build a squad</b>
            <span>eight men and a coach, with your five under {RUN_CAP} caps</span>
          </li>
          <li>
            <div className="d5i-pic road" aria-hidden>
              <svg viewBox="0 0 104 52">
                {way.slice(1).map(([x, y], i) => (
                  <line key={x} x1={way[i][0]} y1={way[i][1]} x2={x} y2={y} style={{ '--i': i + 0.5 } as CSSProperties} />
                ))}
                {ROAD.filter((d) => !d[2]).map(([x, y]) => (
                  <circle key={`${x}:${y}`} cx={x} cy={y} r="3.5" />
                ))}
                {way.map(([x, y], i) => (
                  <circle key={x} className={i === way.length - 1 ? 'on boss' : 'on'} cx={x} cy={y} r={i === way.length - 1 ? 6.5 : 5} style={{ '--i': i } as CSSProperties} />
                ))}
              </svg>
            </div>
            <b>2. Choose a road</b>
            <span>you see the whole round, and walk it a place at a time</span>
          </li>
          <li>
            <Pic cls="up" n={5} on={[0, 1, 2, 3, 4]} />
            <b>3. Get stronger</b>
            <span>every win brings caps and a reward you choose</span>
          </li>
        </ol>
      </div>
      <div className="d5i-card">
        <h3>What waits on the road</h3>
        <dl className="rn-in-l">
          {KINDS.map((k, i) => (
            <div key={k} style={{ '--i': i } as CSSProperties}>
              <dt className={`k-${k}`}>{k === 'game' || k === 'hard' ? <TeamLogo name={teams[i]} size={30} /> : <svg viewBox="0 0 24 24" aria-hidden>{SIGN[k]}</svg>}</dt>
              <dd>
                <b>{PLACE[k].name}</b>
                {PLACE[k].line}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="d5i-go">
        <Btn onClick={onStart}>Build your squad</Btn>
        <button type="button" className="lk-inline" onClick={() => (skipIntro('run'), onStart())}>
          Don’t show this again
        </button>
      </div>
    </section>
  );
}
