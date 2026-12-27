import { useMemo, useState, type ReactNode } from 'react';
import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { assistantGuard, onWhom, type AttackFocus, type DefenseFocus } from '../engine/liveGame';
import { ATTACKS, DEFENSES, foulsOf, isOut, menOf, type Match, type Plan, type Side, type State } from '../engine/planGame';
import { positionFitMultiplier, STARTER_SLOTS } from '../engine/positions';
import { buzz, cx } from '../night/ui';
import { aheadOf, copes, SURE, threat, type Ahead, type Spent } from './planAhead';
import { Face, Men5, Option, type Draft } from './PlanPieces';
import { talkAttack, talkDefense } from './planTalk';
import { ATTACK_NAME, DEFENSE_NAME, nameOf } from './planWords';

/**
 * The game plan on one screen (2026-12-27, the user: "powinniśmy mieć kolejny ekran gdzie wszystko sobie ustawiamy. I to powinno bardziej
 * pokazywać predykcje"): who guards whom, what you take away and how you play, and under each half what to expect of it. The same board
 * lies there before the tip and in every time-out.
 */
export interface Board {
  match: Match;
  mine: Lineup;
  his: Lineup;
  /** Their five who play most, if one of them sits now. */
  foes?: PlayerSpan[];
  plan: Draft;
  set: (p: Partial<Plan>) => void;
  /** In a time-out: fouls, points and legs, and with `setFive` who comes in. */
  t?: State;
  setFive?: (f: Lineup) => void;
  /** Opens his page. */
  open?: (p: PlayerSpan) => void;
}
const foulsWord = (f: number) => (f === 1 ? '1 foul' : `${f} fouls`);

/** Your men beside theirs. Two taps on yours and they change men; with a bench one of the taps can be on somebody who sits. */
export function Pairs({ match, mine, his, plan, set, t, setFive, open }: Board) {
  const [held, setHeld] = useState<PlayerSpan | null>(null), own = menOf(mine), theirs = menOf(his), on = onWhom(theirs, own, { defense: plan.defense, stop: plan.stop, guard: plan.guard }), bench = setFive ? match.teams[0].men.filter((p) => !own.includes(p)) : [];
  const now = held && (own.includes(held) || bench.includes(held)) ? held : null, can = (p: PlayerSpan) => !!now && now !== p && (own.includes(p) || own.includes(now));
  const tap = (p: PlayerSpan) => {
    buzz(8);
    if (!now || !can(p)) return setHeld(now === p ? null : p);
    const guard = Object.fromEntries(theirs.map((foe, i) => [foe.id, (on[i].by === p ? now : on[i].by === now ? p : on[i].by).id])), usual = assistantGuard(theirs, own, { defense: plan.defense, stop: plan.stop });
    if (own.includes(p) && own.includes(now)) set({ guard: theirs.every((foe) => guard[foe.id] === usual[foe.id]) ? undefined : guard });
    else {
      // he who comes in takes the place, and the man, of the one who sits down
      const [out, comes] = own.includes(p) ? [p, now] : [now, p];
      setFive!({ ...mine, [STARTER_SLOTS.find((s) => mine[s] === out)!]: comes });
      if (plan.guard) set({ guard: Object.fromEntries(Object.entries(plan.guard).map(([foe, by]) => [foe, by === out.id ? comes.id : by])) });
    }
    setHeld(null);
  };
  const legs = (side: Side, p: PlayerSpan) => {
    const e = Math.round(t!.energy[side][p.id]);
    return (
      <i className={cx('legs', e < 45 ? 'dn' : e < 65 && 'mid')} role="img" aria-label={`Energy ${e}`} title={`Energy ${e}`}>
        <em style={{ width: `${e}%` }} />
      </i>
    );
  };
  const half = (side: Side, p: PlayerSpan, says: ReactNode) => {
    const f = t ? foulsOf(t, side, p.id) : 0;
    return (
      <>
        <Face p={p} size="sm" />
        <span>
          <b>{nameOf(p)}</b>
          <small>
            {says}
            {f > 0 && <em className={cx(f >= 4 && 'dn')}>, {foulsWord(f)}</em>}
          </small>
          {t && legs(side, p)}
        </span>
      </>
    );
  };
  const slot = (p: PlayerSpan) => STARTER_SLOTS.find((s) => mine[s] === p)!, hint = now ? (own.includes(now) ? `Now tap who takes ${nameOf(theirs[on.findIndex((x) => x.by === now)])}` : `Now tap who sits down for ${nameOf(now)}`) : 'To change it, tap two of your men';
  return (
    <div className="pg-whom">
      <h2>Who guards whom</h2>
      <p>
        {hint}
        {now && open && (
          <button type="button" className="who" onClick={() => open(now)}>
            About {nameOf(now)}
          </button>
        )}
      </p>
      {theirs.map((foe, i) => {
        const p = on[i].by, says = copes(p, foe, on[i].tough), lost = positionFitMultiplier(p, slot(p)) < 0.9;
        return (
          <div key={foe.id}>
            <button key={p.id} type="button" className={cx(now === p && 'on', can(p) && 'can')} aria-pressed={now === p} onClick={() => tap(p)}>
              {half(0, p, lost ? <em className="dn">out of place</em> : <em className={says.tone}>{says.text}</em>)}
            </button>
            <u aria-hidden />
            {open ? (
              <button type="button" className="him" aria-label={`About ${nameOf(foe)}`} onClick={() => (buzz(8), open(foe))}>
                {half(1, foe, threat(foe, theirs))}
              </button>
            ) : (
              <div className="him">{half(1, foe, t ? `${t.lines[1][foe.id]?.pts ?? 0} pts` : threat(foe, theirs))}</div>
            )}
          </div>
        );
      })}
      {bench.length > 0 && (
        <div className="bench" role="group" aria-label="Your bench">
          {bench.map((p) => {
            const out = isOut(t!, 0, p.id);
            return (
              <button key={p.id} type="button" className={cx(now === p && 'on', can(p) && 'can')} disabled={out} aria-pressed={now === p} onClick={() => tap(p)}>
                <Face p={p} size="sm" />
                <span>
                  <b>{nameOf(p)}</b>
                  {out ? <small>fouled out</small> : legs(0, p)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** What to expect of one half of the plan. A line that is new comes in, the others stay where they are. */
function Expect({ l, about }: { l: Ahead[]; about: string }) {
  return (
    <section className="pg-ahead" aria-live="polite">
      <h3>
        What to expect <span>{about}</span>
      </h3>
      <ul>
        {l.map((x) => (
          <li key={x.key + x.text} className={x.sure}>
            <i>{SURE[x.sure]}</i>
            <b>{x.text}</b>
            <span>{x.why}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
/**
 * All of it: your defense, then your attack. Which plan is right is for you to find out. `apart`: the pairs lie somewhere else on the
 * screen; `under`: what comes right after them.
 */
export default function PlanBoard({ apart, under, ...b }: Board & { apart?: boolean; under?: ReactNode }) {
  const { match, mine, his, foes = menOf(his), plan, set } = b, [look, setLook] = useState<{ d?: DefenseFocus; a?: AttackFocus }>({});
  const [their, your] = useMemo(() => aheadOf(match, [mine, his], { ...plan, defense: look.d ?? plan.defense, attack: look.a ?? plan.attack }), [match, mine, his, plan, look]);
  return (
    <div className="pg-board">
      <section>
        {!apart && <Pairs {...b} />}
        {under}
        <h2>What do you take away?</h2>
        <div className="pg-opts">
          {DEFENSES.map((x) => (
            <Option key={x} on={`d-${x}`} name={DEFENSE_NAME[x]} own={talkDefense(mine, his, x, plan)} picked={plan.defense === x} onPick={() => (buzz(8), set({ defense: x }))} onLook={(at) => setLook(at ? { d: x } : {})} />
          ))}
        </div>
        {plan.defense === 'star' && <Men5 men={foes} on={menOf(his)} id={plan.stop} label="Whom do you stop?" onPick={(stop) => set({ stop })} />}
        <Expect l={their} about="when they attack" />
      </section>
      <section>
        <h2>How do you play?</h2>
        <div className="pg-opts">
          {ATTACKS.map((x) => (
            <Option key={x} on={`a-${x}`} name={ATTACK_NAME[x]} own={talkAttack(mine, his, x, plan)} picked={plan.attack === x} onPick={() => (buzz(8), set({ attack: x }))} onLook={(at) => setLook(at ? { a: x } : {})} />
          ))}
        </div>
        {plan.attack === 'star' && <Men5 men={menOf(mine)} id={plan.star} label="Through whom do you play?" onPick={(star) => set({ star })} />}
        {plan.attack === 'hunt' && <Men5 men={menOf(his)} id={plan.hunt} label="At whom do you go?" onPick={(hunt) => set({ hunt })} />}
        <Expect l={your} about="when you attack" />
      </section>
    </div>
  );
}

/** Afterwards, or in the middle of it: which of them came true. */
export function CameTrue({ l, spent }: { l: Ahead[]; spent: Spent }) {
  return (
    <ul className="pg-came">
      {l.map((x) => {
        const { yes, facts } = x.check(spent);
        return (
          <li key={x.key} className={yes === (x.sure !== 'risk') ? 'up' : 'dn'}>
            <i>{yes ? 'Yes' : 'No'}</i>
            <b>{x.text}</b>
            <span>{facts}</span>
          </li>
        );
      })}
    </ul>
  );
}
