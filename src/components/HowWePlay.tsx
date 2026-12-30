import { useState, type ReactNode } from 'react';
import type { Lineup } from '../engine/bestFive';
import type { AttackFocus, DefenseFocus, Tempo } from '../engine/liveGame';
import { ATTACKS } from '../engine/planGame';
import { HOME_IN, PRACTICE, type Practice } from '../engine/practice';
import { styleKey, type Style } from '../engine/seasonStyle';
import { useBack } from '../night/back';
import { buzz } from '../night/ui';
import '../night/plan.css';
import { Chips, Option, practiced, Tabs, Up } from './PlanPieces';
import { useWide } from './useWide';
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
            <span>{x.style ? styleLine(x.style) : 'As your assistant set it.'}</span>
            <small>
              {x.points[0].toFixed(1)} to {x.points[1].toFixed(1)} a game. You took {Math.round(x.threes[0])} threes, they took {Math.round(x.threes[1])}.
              {x.ready[0] + x.ready[1] > 0 && ` Against teams ready for it ${x.ready[0]}–${x.ready[1]}.`}
            </small>
          </li>
        );
      })}
    </ul>
  );
}
const REST = ['zone', 'trap', 'scramble', 'leave'] as const, NAMES: Record<(typeof REST)[number], string> = { zone: DEFENSE_NAME.zone, trap: 'Double the ball', scramble: DEFENSE_NAME.scramble, leave: 'Leave one open' };
/** How many of the others have a defense ready for this attack by now. */
export const readyLine = (n: number, of: number) => (n ? `${n} of ${of} teams ${n === 1 ? 'is' : 'are'} ready for this attack.` : '');
const BEST = { season: 'Better in the season.', playoffs: 'Better in the playoffs.' };
function Board({ five, now, set, sofar, ready, practice, go }: { go?: ReactNode; five: Lineup; now: Partial<Style>; set: (s: Partial<Style>) => void; sofar: Stretch[]; ready: (a: AttackFocus) => string; practice: Practice }) {
  const wide = useWide(), [page, setPage] = useState<'d' | 'a' | 'so'>('d');
  const [last, setLast] = useState<{ man: DefenseFocus; zone: DefenseFocus }>({ man: 'man', zone: 'zone23' }), of = setOf(now.defense), none = () => {};
  const defend = (d: DefenseFocus) => (setLast({ ...last, ...(setOf(d) === 'man' ? { man: d } : setOf(d) === 'zone' ? { zone: d } : {}) }), set({ ...now, defense: d }));
  const zone = of === 'zone' ? now.defense! : last.zone, man = of === 'man' ? now.defense! : last.man;
  const card = (d: DefenseFocus, name: string, wide?: boolean) => <Option key={d} on={`d-${d}`} name={name} own={styleDefends(five, d)} picked={now.defense === d} wide={wide} games={practice.defense[d] ?? 0} where onPick={() => (buzz(8), defend(d))} onLook={none} />;
  const attack = (a: AttackFocus, wide?: boolean) => <Option key={a} on={`a-${a}`} name={ATTACK_NAME[a]} own={`${styleAttacks(five, a)} ${ready(a)}`} picked={now.attack === a} wide={wide} games={practice.attack[a] ?? 0} where onPick={() => (buzz(8), set({ ...now, attack: a }))} onLook={none} />;
  /** Under the tiles of a phone, for the one you picked: where it is at home, and how far your team is with it. */
  const about = (x: DefenseFocus | AttackFocus, n = 0) => <em>{[HOME_IN[x] && BEST[HOME_IN[x]], practiced(n)].filter(Boolean).join(' ')}</em>;
  const mans = of === 'man' && <Chips of={MAN.map((x) => [x, TAKES_NAME[x]])} on={man} label="Man to man, and" onPick={(x) => defend(x as DefenseFocus)} />, zones = of === 'zone' && <Chips of={ZONES.map((x) => [x, ZONE_NAME[x]])} on={zone} label="Which zone" onPick={(x) => defend(x as DefenseFocus)} />;
  const paces = <Chips of={Object.entries(TEMPO_NAME)} on={now.tempo ?? 'usual'} label="How fast do you play?" onPick={(x) => set({ ...now, tempo: x === 'usual' ? undefined : (x as Tempo) })} />;
  if (!wide)
    return (
      <>
        <Tabs
          label="How we play"
          on={page}
          onPick={setPage}
          of={[
            { k: 'd', name: 'Defense', now: now.defense ? styleNames(now as Style).defense : 'Pick one' },
            { k: 'a', name: 'Attack', now: now.attack ? ATTACK_NAME[now.attack] : 'Pick one' },
            ...(sofar.length ? [{ k: 'so' as const, name: 'So far', now: `${sofar[sofar.length - 1].won}–${sofar[sofar.length - 1].lost} now` }] : []),
          ]}
        />
        <div className="pg-board">
          {page === 'so' ? (
            <SoFar l={sofar} />
          ) : page === 'd' ? (
            <section>
              <div className="pg-opts tiles">
                {card(man, DEFENSE_NAME.man)}
                {REST.map((x) => card(x === 'zone' ? zone : x, NAMES[x]))}
              </div>
              {now.defense && (
                <p className="pg-says">
                  {styleDefends(five, now.defense)} {about(now.defense, practice.defense[now.defense])}
                </p>
              )}
              {mans || zones}
            </section>
          ) : (
            <section>
              <div className="pg-opts tiles">{ATTACKS.map((a) => attack(a))}</div>
              {now.attack && (
                <p className="pg-says">
                  {styleAttacks(five, now.attack)} {ready(now.attack)} {about(now.attack, practice.attack[now.attack])}
                </p>
              )}
              <div className="pg-aim">
                <p>How fast?</p>
                {paces}
                <p className="pg-legs">{styleRuns(five)}</p>
              </div>
            </section>
          )}
        </div>
      </>
    );
  return (
    <div className="pg-board">
      <section>
        <h2>How do you defend?</h2>
        <div className="pg-opts">
          {card(man, DEFENSE_NAME.man, true)}
          {mans}
          {REST.slice(0, 2).map((x) => card(x === 'zone' ? zone : x, NAMES[x]))}
          {zones}
          {REST.slice(2).map((x) => card(x as DefenseFocus, NAMES[x]))}
        </div>
      </section>
      <section>
        <h2>How do you attack?</h2>
        <div className="pg-opts">{ATTACKS.map((a, i) => attack(a, i === ATTACKS.length - 1 && ATTACKS.length % 2 === 1))}</div>
        <h2 className="pg-pace">How fast?</h2>
        {paces}
        <p className="pg-legs">{styleRuns(five)}</p>
        {go}
      </section>
    </div>
  );
}
/** The whole page: what it brought so far, and the three settings. Nothing changes until you say so. */
export default function HowWePlay({ five, now, from, sofar, ready, practice, onKeep, onBack }: { five: Lineup; now: Style | null; /** "Nov 12", or nothing before the first night. */ from?: string; sofar: Stretch[]; ready: (a: AttackFocus) => string; practice: Practice; onKeep: (s: Style) => Promise<void>; onBack: () => void }) {
  const [s, setS] = useState<Partial<Style>>(now ?? {}), [busy, setBusy] = useState(false), whole = s.defense && s.attack ? (s as Style) : null, same = !!whole && !!now && styleKey(whole) === styleKey(now);
  useBack(!busy && onBack);
  const wide = useWide();
  const go = (
    <div className="pg-go">
      <button type="button" className="btn go" disabled={!whole || same || busy} onClick={() => (buzz(12), setBusy(true), void onKeep(whole!).finally(() => setBusy(false)))}>
        {busy ? 'Telling the team…' : same ? 'This is how you play' : 'Play like this'}
      </button>
      {wide && (
        <button type="button" className="btn line" disabled={busy} onClick={onBack}>
          Back
        </button>
      )}
    </div>
  );
  return (
    <div className="nt pg">
      <main className="pg-before">
        <h1>
          {!wide && <Up onBack={onBack} />}
          How we play
        </h1>
        <p className="pg-seen">{from ? `From ${from} on. The games before that stay as they are.` : 'All season, or until you change it.'} After {PRACTICE.full} games your team knows a way to play, and in the playoffs it shows.</p>
        {wide && sofar.length > 0 && <SoFar l={sofar} />}
        <Board five={five} now={s} set={setS} sofar={sofar} ready={ready} practice={practice} go={go} />
        {!wide && go}
      </main>
    </div>
  );
}
