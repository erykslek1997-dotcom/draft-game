import { useState } from 'react';
import type { Lineup } from '../engine/bestFive';
import type { AttackFocus, DefenseFocus, Tempo } from '../engine/liveGame';
import { ATTACKS } from '../engine/planGame';
import { styleKey, type Style } from '../engine/seasonStyle';
import { buzz, cx } from '../night/ui';
import '../night/plan.css';
import { Option } from './PlanPieces';
import { ATTACK_NAME, DEFENSE_NAME, MAN, setOf, TAKES_NAME, TEMPO_NAME, ZONE_NAME, ZONES } from './planNames';
import { styleAttacks, styleDefends, styleNames, styleRuns, type Stretch } from './styleTalk';

/**
 * How your team plays in the season (2026-12-28, the user: "możemy sobie ustawić w sezonie jak gramy, z możliwością zmiany w dowolnym
 * momencie"): one defense, one attack, one tempo. What it brought so far stands above it, in wins and points; what to pick is for you to
 * find out.
 */
export const styleLine = (s: Style) => Object.values(styleNames(s)).map((x) => `${x}.`).join(' ');
export function SoFar({ l }: { l: Stretch[] }) {
  return (
    <ul className="pg-sofar">
      {l.map((x, i) => {
        return (
          <li key={i} className={x.won >= x.lost ? 'up' : 'dn'}>
            <b>
              {x.won}–{x.lost}
            </b>
            <span>{x.style ? styleLine(x.style) : 'Nothing set.'}</span>
            <small>
              {x.points[0].toFixed(1)} to {x.points[1].toFixed(1)} a game. You took {Math.round(x.threes[0])} threes, they took {Math.round(x.threes[1])}.
            </small>
          </li>
        );
      })}
    </ul>
  );
}
const REST = ['zone', 'trap', 'scramble', 'leave'] as const, NAMES: Record<(typeof REST)[number], string> = { zone: DEFENSE_NAME.zone, trap: 'Double the ball', scramble: DEFENSE_NAME.scramble, leave: 'Leave one open' };
function Chips({ of, on, label, onPick }: { of: [string, string][]; on?: string; label: string; onPick: (x: string) => void }) {
  return (
    <div className="pg-chips" role="group" aria-label={label}>
      {of.map(([x, name]) => (
        <button key={x} type="button" className={cx(on === x && 'on')} aria-pressed={on === x} onClick={() => (buzz(8), onPick(x))}>
          {name}
        </button>
      ))}
    </div>
  );
}
function Board({ five, now, set }: { five: Lineup; now: Partial<Style>; set: (s: Partial<Style>) => void }) {
  const [last, setLast] = useState<{ man: DefenseFocus; zone: DefenseFocus }>({ man: 'man', zone: 'zone23' }), of = setOf(now.defense), none = () => {};
  const defend = (d: DefenseFocus) => (setLast({ ...last, ...(setOf(d) === 'man' ? { man: d } : setOf(d) === 'zone' ? { zone: d } : {}) }), set({ ...now, defense: d }));
  const zone = of === 'zone' ? now.defense! : last.zone, man = of === 'man' ? now.defense! : last.man;
  const card = (d: DefenseFocus, name: string, wide?: boolean) => <Option key={d} on={`d-${d}`} name={name} own={styleDefends(five, d)} picked={now.defense === d} wide={wide} onPick={() => (buzz(8), defend(d))} onLook={none} />;
  const attack = (a: AttackFocus, wide?: boolean) => <Option key={a} on={`a-${a}`} name={ATTACK_NAME[a]} own={styleAttacks(five, a)} picked={now.attack === a} wide={wide} onPick={() => (buzz(8), set({ ...now, attack: a }))} onLook={none} />;
  return (
    <div className="pg-board">
      <section>
        <h2>How do you defend?</h2>
        <div className="pg-opts">
          {card(man, DEFENSE_NAME.man, true)}
          {of === 'man' && <Chips of={MAN.map((x) => [x, TAKES_NAME[x]])} on={man} label="Man to man, and" onPick={(x) => defend(x as DefenseFocus)} />}
          {REST.slice(0, 2).map((x) => card(x === 'zone' ? zone : x, NAMES[x]))}
          {of === 'zone' && <Chips of={ZONES.map((x) => [x, ZONE_NAME[x]])} on={zone} label="Which zone" onPick={(x) => defend(x as DefenseFocus)} />}
          {REST.slice(2).map((x) => card(x as DefenseFocus, NAMES[x]))}
        </div>
      </section>
      <section>
        <h2>How do you attack?</h2>
        <div className="pg-opts">{ATTACKS.map((a, i) => attack(a, i === ATTACKS.length - 1 && ATTACKS.length % 2 === 1))}</div>
        <h2 className="pg-pace">How fast?</h2>
        <Chips of={Object.entries(TEMPO_NAME)} on={now.tempo ?? 'usual'} label="How fast do you play?" onPick={(x) => set({ ...now, tempo: x === 'usual' ? undefined : (x as Tempo) })} />
        <p className="pg-legs">{styleRuns(five)}</p>
      </section>
    </div>
  );
}
/** The whole page: what it brought so far, and the three settings. Nothing changes until you say so. */
export default function HowWePlay({ five, now, from, sofar, onKeep, onBack }: { five: Lineup; now: Style | null; /** "Nov 12", or nothing before the first night. */ from?: string; sofar: Stretch[]; onKeep: (s: Style) => Promise<void>; onBack: () => void }) {
  const [s, setS] = useState<Partial<Style>>(now ?? {}), [busy, setBusy] = useState(false), whole = s.defense && s.attack ? (s as Style) : null, same = !!whole && !!now && styleKey(whole) === styleKey(now);
  return (
    <div className="nt pg">
      <main className="pg-before">
        <h1>How we play</h1>
        <p className="pg-seen">{from ? `From ${from} on. The games before that stay as they are.` : 'All season, or until you change it.'}</p>
        {sofar.length > 0 && <SoFar l={sofar} />}
        <Board five={five} now={s} set={setS} />
        <div className="pg-go">
          <button type="button" className="btn go" disabled={!whole || same || busy} onClick={() => (buzz(12), setBusy(true), void onKeep(whole!).finally(() => setBusy(false)))}>
            {busy ? 'Telling the team…' : same ? 'This is how you play' : 'Play like this'}
          </button>
          <button type="button" className="btn line" disabled={busy} onClick={onBack}>
            Back
          </button>
        </div>
      </main>
    </div>
  );
}
