import { useState, type ReactNode } from 'react';
import { FRANCHISES, franchiseByName, franchiseName, type Franchise } from '../data/franchises';
import { GMS } from '../data/gms';
import { headshotUrl } from '../data/headshots';
import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import type { AttackFocus, DefenseFocus } from '../engine/liveGame';
import { ATTACKS, DEFENSES, menOf, whereFrom, type Plan } from '../engine/planGame';
import { bandInk } from '../night/color';
import { bandStyle, buzz, cx } from '../night/ui';
import { talkAttack, talkDefense, type Talk } from './planTalk';
import { ATTACK_NAME, DEFENSE_NAME, looseFact, looseShooter, nameOf, playsHow, stopsWhat, type Fit, type Men, type Report, type Row } from './planWords';

/** The pieces of the match with a plan that more than one of its screens has: a man, the score, half a floor, the two choices. */
export const years = (s: string) => s.replace(/^\d\d(\d\d)[-–](\d\d)$/, '$1–$2');
export interface Rival {
  code: string;
  team: string;
  alias: string;
  bg: string;
  fg: string;
}
const rivalFrom = (f: Franchise): Rival => ({ code: f.code, team: franchiseName(f), alias: GMS[f.code].alias, bg: f.logo.field, fg: bandInk(f.logo.field, f.logo.accent) });
export const rivalOf = (code: string): Rival => rivalFrom(FRANCHISES.find((f) => f.code === code)!);
/** A team of a drafted league, by its name; one with a name of its own has no colours of its own. */
export function rivalNamed(team: string, code: string): Rival {
  const f = franchiseByName(team);
  return f ? { ...rivalFrom(f), code } : { code, team, alias: '', bg: '#2C313C', fg: '#ECE6D7' };
}
export function Face({ p, size }: { p: PlayerSpan; size?: 'sm' | 'lg' }) {
  const src = headshotUrl(p.playerName);
  return (
    <span className={cx('pg-face', size)} style={bandStyle(p)}>
      {src ? <img src={src} alt="" decoding="async" /> : <i>{p.playerName.split(' ').map((w) => w[0]).join('').slice(0, 2)}</i>}
    </span>
  );
}
export function Bug({ score, when, rival }: { score: [number, number]; when: ReactNode; rival: Rival }) {
  return (
    <div className="pg-bug" role="group" aria-label={`You ${score[0]}, ${rival.team} ${score[1]}`}>
      <span>You</span>
      <b key={`a${score[0]}`}>{score[0]}</b>
      <i>{when}</i>
      <b key={`b${score[1]}`} className="him">
        {score[1]}
      </b>
      <span className="him">{rival.code}</span>
    </div>
  );
}
/** Half a floor: the brighter a part of it, the more of his shots come from there. */
export function Heat({ p }: { p: PlayerSpan }) {
  const w = whereFrom(p), hot = (v: number) => Math.min(1, 0.05 + v * 1.35), pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <svg className="pg-heat" viewBox="0 0 64 50" role="img" aria-label={`Shots: ${pct(w.rim)} at the rim, ${pct(w.mid)} mid-range, ${pct(w.three)} threes`}>
      <path className="z" style={{ opacity: hot(w.three) }} d="M1 1h7v11a24 24 0 0 0 48 0V1h7v48H1z" />
      <path className="z" style={{ opacity: hot(w.mid) }} d="M8 1h13v13h22V1h13v11a24 24 0 0 1-48 0z" />
      <path className="z" style={{ opacity: hot(w.rim) }} d="M21 1h22v13H21z" />
      <path className="l" d="M1 1h62v48H1zM8 1v11a24 24 0 0 0 48 0V1M21 1v13h22V1" />
      <circle className="hoop" cx="32" cy="6" r="2.600" />
    </svg>
  );
}
/** A choice drawn on half a floor. */
export function Sketch({ on }: { on: `d-${DefenseFocus}` | `a-${AttackFocus}` }) {
  const dots = (l: [number, number][], c?: string) => l.map(([x, y]) => <circle key={`${x}.${y}`} cx={x} cy={y} r="3.400" className={c} />);
  const art: Record<typeof on, ReactNode> = {
    'd-paint': <><path className="area" d="M19 1h22v20H19z" />{dots([[17, 16], [43, 16], [24, 25], [36, 25], [30, 13]])}</>,
    'd-threes': <><path className="line" d="M8 5v7a22 22 0 0 0 44 0V5" />{dots([[8, 12], [13, 27], [30, 36], [47, 27], [52, 12]])}</>,
    'd-star': <><circle cx="30" cy="26" r="5" className="foe" />{dots([[21, 20], [39, 20]])}<path className="line" d="M24 21.500l3 2M36 21.500l-3 2" /></>,
    'd-breaks': <>{dots([[17, 20], [30, 16], [43, 20]])}<path className="line" d="M17 45V29m-4 4.500 4-4.500 4 4.500M30 45V25m-4 4.500 4-4.500 4 4.500M43 45V29m-4 4.500 4-4.500 4 4.500" /></>,
    'a-inside': <>{dots([[15, 41], [45, 41]])}<path className="line" d="M17 36 27 15m-5 3 5-3 1.500 5.500M43 36 33 15m-1.500 5.500L33 15l5 3" /></>,
    'a-threes': <>{dots([[7, 16], [30, 43], [53, 16]])}<path className="line dash" d="M9 12Q18-1 27 7M51 12Q42-1 33 7M30 37V13" /></>,
    'a-star': <><circle cx="30" cy="34" r="5.500" className="own" /><path className="line" d="M30 27V13m-4 5 4-5 4 5" />{dots([[8, 20], [52, 20], [12, 42], [48, 42]], 'dim')}</>,
    'a-hunt': <><circle cx="30" cy="22" r="5" className="foe" /><circle cx="30" cy="22" r="1.600" />{dots([[10, 42], [30, 45], [50, 42]])}<path className="line" d="M13 38 23.500 27m-5 .5 5-.5-.5 5M30 40V30m-3 3.500 3-3.500 3 3.500M47 38 36.500 27m.5 5-.5-5 5 .5" /></>,
    'a-glass': <>{dots([[19, 27], [41, 27], [30, 34]])}<path className="line" d="M21 23 27 13m-4.500 2.500L27 13l.5 5M39 23 33 13m-.5 5 .5-5 4.500 2.500M30 30V15" /><path className="line dash" d="M8 14Q18 0 28 6" /></>,
    'a-fast': <>{dots([[14, 45], [30, 47], [46, 45]])}<path className="line" d="M14 39V17m-4 5 4-5 4 5M30 41V15m-4 5 4-5 4 5M46 39V17m-4 5 4-5 4 5" /></>,
  };
  return (
    <svg className="pg-sketch" viewBox="0 0 60 52" aria-hidden>
      <path className="floor" d="M1 1h58v50H1zM21 1v18h18V1M6 1v11a24 24 0 0 0 48 0V1" />
      <circle className="hoop" cx="30" cy="7" r="2.800" />
      {art[on]}
    </svg>
  );
}
export const FIT: Record<Fit, string> = { strong: 'Strong', fair: 'Fair', weak: 'Weak' };
/** A plan: what it is, and what your own men have for it. */
export function Option({ on, name, own, picked, onPick, onLook }: { on: Parameters<typeof Sketch>[0]['on']; name: string; own: string; picked: boolean; onPick: () => void; onLook: (at: boolean) => void }) {
  return (
    <button type="button" className={cx('pg-opt', picked && 'on')} aria-pressed={picked} onClick={onPick} onPointerEnter={(e) => e.pointerType === 'mouse' && onLook(true)} onPointerLeave={(e) => e.pointerType === 'mouse' && onLook(false)}>
      <Sketch on={on} />
      <b>{name}</b>
      <small>{own}</small>
    </button>
  );
}
/** What the plan under the mouse gives and what it costs, or the one you picked. */
function Deal({ name, talk }: { name?: string; talk?: Talk }) {
  return (
    <dl className={cx('pg-deal', !talk && 'none')} aria-live="polite">
      {talk ? (
        <>
          <dt>{name}</dt>
          <dd className="up">{talk.up}</dd>
          <dd className="dn">{talk.down}</dd>
        </>
      ) : (
        <dt>Point at a plan to see what you gain and what you give up.</dt>
      )}
    </dl>
  );
}
/** One of five men. */
export function Men5({ men, id, label, on, onPick }: { men: PlayerSpan[]; id?: string; label: string; /** Who is on the floor now, if that is not all of them. */ on?: PlayerSpan[]; onPick: (id: string) => void }) {
  return (
    <div className="pg-five" role="group" aria-label={label}>
      {men.map((p) => (
        <button key={p.id} type="button" className={cx(p.id === id && 'on', on && !on.includes(p) && 'sits')} aria-pressed={p.id === id} onClick={() => (buzz(8), onPick(p.id))}>
          <Face p={p} />
          <b>{nameOf(p)}</b>
          {on && !on.includes(p) && <small>rests</small>}
        </button>
      ))}
    </div>
  );
}
export type Draft = Partial<Plan> & Pick<Plan, 'stop' | 'star' | 'hunt'>;
/** The two choices. Which of them is right is for you to find out: here is what your men have for each, what it gives and what it costs. */
export function Choices({ mine, his, foes = menOf(his), plan, set }: { mine: Lineup; his: Lineup; foes?: PlayerSpan[]; plan: Draft; set: (p: Partial<Plan>) => void }) {
  // who can't stay with whom, with the plan you have picked so far
  const own = menOf(mine), theirs = looseShooter(his, mine, { defense: plan.defense, stop: plan.stop }), ours = looseShooter(mine, his, {});
  const [look, setLook] = useState<{ d?: DefenseFocus; a?: AttackFocus }>({}), d = look.d ?? plan.defense, a = look.a ?? plan.attack;
  const defense = (x: DefenseFocus) => talkDefense(mine, his, x, plan.stop), attack = (x: AttackFocus) => talkAttack(mine, his, x, plan.star, plan.hunt);
  return (
    <div className="pg-choices">
      <section>
        <h2>What do you take away?</h2>
        {theirs && <p className="pg-loose dn">{looseFact(theirs)}</p>}
        <div className="pg-opts">
          {DEFENSES.map((x) => (
            <Option key={x} on={`d-${x}`} name={DEFENSE_NAME[x]} own={defense(x).own} picked={plan.defense === x} onPick={() => (buzz(8), set({ defense: x }))} onLook={(at) => setLook(at ? { d: x } : {})} />
          ))}
        </div>
        <Deal name={d && DEFENSE_NAME[d]} talk={d && defense(d)} />
        {plan.defense === 'star' && <Men5 men={foes} on={menOf(his)} id={plan.stop} label="Whom do you stop?" onPick={(stop) => set({ stop })} />}
      </section>
      <section>
        <h2>How do you play?</h2>
        {ours && <p className="pg-loose up">{looseFact(ours)}</p>}
        <div className="pg-opts">
          {ATTACKS.map((x) => (
            <Option key={x} on={`a-${x}`} name={ATTACK_NAME[x]} own={attack(x).own} picked={plan.attack === x} onPick={() => (buzz(8), set({ attack: x }))} onLook={(at) => setLook(at ? { a: x } : {})} />
          ))}
        </div>
        <Deal name={a && ATTACK_NAME[a]} talk={a && attack(a)} />
        {plan.attack === 'star' && <Men5 men={own} id={plan.star} label="Through whom do you play?" onPick={(star) => set({ star })} />}
        {plan.attack === 'hunt' && <Men5 men={menOf(his)} id={plan.hunt} label="At whom do you go?" onPick={(hunt) => set({ hunt })} />}
      </section>
    </div>
  );
}
export const rows = (l: Row[] | undefined) =>
  l?.map((r) => (
    <tr key={r.what} className={r.tone}>
      <th scope="row">{r.what}</th>
      <td>{r.today}</td>
      <td>{r.usually}</td>
    </tr>
  ));
/** What the plan does: since you chose it, and what is usual here in as many minutes. */
export function Watch({ plan, report, men, since }: { plan: Plan; report: Report | null; men: Men; since?: string }) {
  return (
    <table className="pg-watch">
      <thead>
        <tr>
          <th scope="col">You stop {stopsWhat(plan, men)}</th>
          <th scope="col">{since ? `Since ${since}` : 'Now'}</th>
          <th scope="col">Usually</th>
        </tr>
      </thead>
      <tbody>{rows(report?.defense)}</tbody>
      <thead>
        <tr>
          <th scope="col" colSpan={3}>
            You play {playsHow(plan, men)}
          </th>
        </tr>
      </thead>
      <tbody>{rows(report?.attack)}</tbody>
    </table>
  );
}
