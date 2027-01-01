import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PlayerSpan } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { assistantGuard, onWhom, OPEN, openMan, RIM, type AttackFocus, type DefenseFocus } from '../engine/liveGame';
import { ATTACKS, BASICS, foulsOf, freshOf, isOut, menOf, overCap, scorerOf, seated, type Lesson, type Match, type Plan, type Side, type State } from '../engine/planGame';
import { aimOf, BAD_LINE, canDefend, pairOf, planOn, preyIn, scorers, surprises } from '../engine/planTargets';
import { STARTER_SLOTS } from '../engine/positions';
import { buzz, cx, fmtCaps } from '../night/ui';
import { allPlans, showAllPlans } from './firstGame';
import { aheadOf, copes, SURE, threat, type Ahead, type Spent } from './planAhead';
import { Chips, Face, Men5, More, Option, practiced, Tabs, type Draft } from './PlanPieces';
import { talkAttack, talkDefense } from './planTalk';
import { useWide } from './useWide';
import { ATTACK_NAME, DEFENSE_NAME, defenseName, MAN, nameOf, SETS, setOf, TAKES_NAME, TEMPO_NAME, TWO_STARS, ZONE_NAME, ZONES } from './planWords';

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
  /** How they defend, as far as you know: what one sees, or before the tip what their coach always does. */
  theirs?: Plan;
  set: (p: Partial<Plan>) => void;
  /** In a time-out: fouls, points and legs, and with `setFive` who comes in. */
  t?: State;
  setFive?: (f: Lineup) => void;
  /** Opens his page, at the end of the floor it is about here. */
  open?: (p: PlayerSpan, end: 'attack' | 'defense') => void;
}
const foulsWord = (f: number) => (f === 1 ? '1 foul' : `${f} fouls`);

/** Your men beside theirs. Two taps on yours and they change men; with a bench one of the taps can be on somebody who sits. */
export function Pairs({ match, mine, his, plan, set, t, setFive, open }: Board) {
  const [held, setHeld] = useState<PlayerSpan | null>(null), [dear, setDear] = useState<string | null>(null), cap = match.teams[0].cap, own = menOf(mine), theirs = menOf(his), call = planOn({ defense: 'paint', attack: 'inside', ...plan }, mine, his), on = onWhom(theirs, own, call), bench = setFive ? match.teams[0].men.filter((p) => !own.includes(p)) : [];
  const now = held && (own.includes(held) || bench.includes(held)) ? held : null, can = (p: PlayerSpan) => !!now && now !== p && (own.includes(p) || own.includes(now));
  const tap = (p: PlayerSpan) => {
    buzz(8);
    setDear(null);
    if (!now || !can(p)) return setHeld(now === p ? null : p);
    if (setFive && own.includes(p) !== own.includes(now)) {
      const [out, comes] = own.includes(p) ? [p, now] : [now, p], over = overCap(match, own.map((q) => (q === out ? comes : q)));
      if (over) return setDear(`${nameOf(comes)} for ${nameOf(out)} is ${fmtCaps(over)} over the cap`);
    }
    const guard = Object.fromEntries(theirs.map((foe, i) => [foe.id, (on[i].by === p ? now : on[i].by === now ? p : on[i].by).id])), usual = assistantGuard(theirs, own, { ...call, guard: undefined });
    if (own.includes(p) && own.includes(now)) set({ guard: theirs.every((foe) => guard[foe.id] === usual[foe.id]) ? undefined : guard });
    else {
      // he who comes in takes the man of the one who sits down, if you said who has whom; all five play where they belong
      const [out, comes] = own.includes(p) ? [p, now] : [now, p];
      setFive!(seated({ ...mine, [STARTER_SLOTS.find((s) => mine[s] === out)!]: comes }));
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
  const hint = dear ?? (now ? (own.includes(now) ? `Now tap who takes ${nameOf(theirs[on.findIndex((x) => x.by === now)])}` : `Now tap who sits down for ${nameOf(now)}`) : `To change it, tap two of your men${cap && setFive ? `. ${fmtCaps(cap - own.reduce((v, p) => v + p.fga, 0))} caps left` : ''}`);
  return (
    <div className="pg-whom">
      <h2>Who guards whom</h2>
      <p>
        {hint}
        {now && open && (
          <button type="button" className="who" onClick={() => open(now, 'defense')}>
            About {nameOf(now)}
          </button>
        )}
      </p>
      {theirs.map((foe, i) => {
        const p = on[i].by, says = copes(p, foe, on[i]);
        return (
          <div key={foe.id}>
            <button key={p.id} type="button" className={cx(now === p && 'on', can(p) && 'can')} aria-pressed={now === p} onClick={() => tap(p)}>
              {half(0, p, <em className={says.tone}>{says.text}</em>)}
            </button>
            <u aria-hidden />
            {open ? (
              <button type="button" className="him" aria-label={`About ${nameOf(foe)}`} onClick={() => (buzz(8), open(foe, 'attack'))}>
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
                  {cap && !out && <small>{fmtCaps(p.fga)} caps</small>}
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
function Expect({ l, about, more }: { l: Ahead[]; about: string; more?: string }) {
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
      {more && <p>{more}</p>}
    </section>
  );
}
/** The same on a phone: always in sight over the buttons, a line each. A tap, and it says why. */
function Short({ l }: { l: Ahead[] }) {
  const [why, setWhy] = useState(false);
  return (
    <button type="button" className={cx('pg-ahead short', why && 'why')} aria-expanded={why} onClick={() => setWhy(!why)}>
      <ul aria-live="polite">
        {l.map((x) => (
          <li key={x.key + x.text} className={x.sure}>
            <i>{SURE[x.sure]}</i>
            <b>{x.text}</b>
            {why && <span>{x.why}</span>}
          </li>
        ))}
      </ul>
      <u aria-hidden />
    </button>
  );
}
type Aim = Pick<Plan, 'stop' | 'also'>;
type Way = Pick<Plan, 'star' | 'roll' | 'hunt'>;
/** Two cards in a row, and right under the row whom the picked one is about. */
function Rows({ l, under }: { l: { key: string; card: (wide: boolean) => ReactNode; picked: boolean }[]; under: ReactNode }) {
  const at = l.findIndex((x) => x.picked), row = at < 0 ? -1 : Math.min(l.length - 1, at | 1);
  return l.map((x, i) => (
    <Fragment key={x.key}>
      {x.card(i === l.length - 1 && l.length % 2 === 1)}
      {i === row && under}
    </Fragment>
  ));
}
/**
 * All of it: your defense, then your attack. A setting first, then whom it is about, right under it (2026-12-27, the user: "więcej opcji
 * tutaj powinno być"). Which plan is right is for you to find out. `apart`: the pairs lie somewhere else on the screen; `under`: what
 * comes right after them.
 */
export default function PlanBoard({ apart, under, first, five, go, ...b }: Board & { apart?: boolean; under?: ReactNode; /** On a phone: a page before the others, what to say of the five, and the buttons, which lie under what to expect. */ first?: ReactNode; five?: { name: string; now?: string; warn?: boolean }; go?: ReactNode }) {
  const wide = useWide(), [page, setPage] = useState<'so' | 'd' | 'a' | 'five'>(first ? 'so' : 'd');
  const { match, mine, his, foes = menOf(his), plan, theirs, t } = b, own = menOf(mine), here = menOf(his), [look, setLook] = useState<{ d?: DefenseFocus; a?: AttackFocus; t?: keyof typeof TEMPO_NAME }>({}), [all, setAll] = useState(allPlans), pace = (t: string | undefined): Pick<Plan, 'tempo'> => ({ tempo: t === 'slow' || t === 'push' ? t : undefined });
  /** In somebody's first match so many of them, the one that is set and then the simple ones; the rest is a tap away. */
  const few = <T extends string>(l: T[], on: T | undefined, first: T[], n = 3): T[] => {
    if (all || l.length <= n + 1) return l;
    const l1 = [...new Set([on, ...first])].filter((x): x is T => !!x && l.includes(x)).slice(0, n);
    return l.filter((x) => l1.includes(x));
  };
  const more = (what: string, shown: number, of: number) => shown < of && <More what={what} n={of - shown} onMore={() => (buzz(8), showAllPlans(), setAll(true))} />;
  // whom you named for a plan stays with it while you look at the others
  const aims = useRef<Partial<Record<DefenseFocus, Aim>>>({}), ways = useRef<Partial<Record<AttackFocus, Way>>>({});
  const set = (x: Partial<Plan>) => {
    const now = { ...plan, ...x };
    if (now.defense) aims.current[now.defense] = { stop: now.stop, also: now.also };
    if (now.attack) ways.current[now.attack] = { star: now.star, roll: now.roll, hunt: now.hunt };
    b.set(x);
  };
  const aim = (d: DefenseFocus): Aim => {
    if (plan.defense === d) return { stop: plan.stop, also: plan.also };
    return aims.current[d] ?? { also: undefined, ...aimOf(d, foes), ...(t && d === 'box' ? { stop: scorerOf(t, 1, foes).id } : {}) };
  };
  const free = theirs && openMan(own, planOn(theirs, his, mine));
  const way = (a: AttackFocus): Way => {
    if (plan.attack === a) return { star: plan.star, roll: plan.roll, hunt: plan.hunt };
    const [one, two] = a === 'pick' ? pairOf(own, here) : [];
    return ways.current[a] ?? { star: one?.id ?? (own.some((p) => p.id === plan.star) && plan.attack !== 'pick' ? plan.star : scorers(own)[0].id), roll: two?.id, hunt: preyIn(own, here, theirs).id };
  };
  const call = (d?: DefenseFocus, a?: AttackFocus): Draft => ({ ...plan, ...(d ? { defense: d, ...aim(d) } : {}), ...(a ? { attack: a, ...way(a) } : {}) });
  const [their, your] = useMemo(() => aheadOf(match, [mine, his], { ...call(look.d, look.a), ...(look.t ? pace(look.t) : {}), theirs }), [match, mine, his, plan, look, theirs]); // eslint-disable-line react-hooks/exhaustive-deps
  // a defense they have not seen tonight works best in its first minutes; then it is time for another one
  const about = look.d ?? plan.defense, left = about && surprises(about) ? freshOf(match, t?.parts ?? [], 0, about) : null, news = left === null ? undefined : left > 0.75 * (about === 'leave' || about === 'switch' ? 0.5 : 1) ? 'New to them. It works best in its first minutes.' : left > 0 ? `They have seen it ${t ? 'tonight' : 'in this series'}. It works less and less.` : 'They know it by now, and they wait for it.';
  // what your team has played in the season it knows, and in the playoffs so does everybody else
  const home = match.home, house = match.house, can = (x: Lesson) => !house || house.book.includes(x), drilled = (x: Lesson) => (house?.drilled?.includes(x) ? 'Drilled' : undefined), learned = ATTACKS.filter((x) => can(`a-${x}`)), attacksAll = learned.length, ATTACK = few(learned, plan.attack, ['pick', 'threes', 'inside']), knows = home?.practice, attacks = look.a ?? plan.attack, seen = home?.known && !t ? 'They have seen it all season.' : undefined, say = (l: (string | false | undefined)[]) => l.filter(Boolean).join(' ') || undefined;
  const known1 = say([about && about === home?.style?.defense && seen, news, !wide && about && knows && practiced(knows.defense[about] ?? 0)]), known2 = say([attacks && attacks === home?.style?.attack && (home.ready && !t ? 'They are ready for it.' : seen), !wide && attacks && knows && practiced(knows.attack[attacks] ?? 0)]);
  const onlyZone = (x: DefenseFocus, name: string) => (house && x === 'zone23' && !can('d-zone32') && !can('d-zone131') ? defenseName(x) : name);
  const defense = (x: DefenseFocus, name: string, wide: boolean) => <Option key={x} on={`d-${x}`} name={onlyZone(x, name)} own={talkDefense(mine, his, x, { ...aim(x), guard: plan.guard })} picked={plan.defense === x} wide={wide} games={knows && (knows.defense[x] ?? 0)} where={!!home} note={drilled(`d-${x}`)} onPick={() => (buzz(8), set({ defense: x, ...aim(x) }))} onLook={(at) => setLook(at ? { d: x } : {})} />;
  const attack = (x: AttackFocus, wide: boolean) => <Option key={x} wide={wide} on={`a-${x}`} name={ATTACK_NAME[x]} own={talkAttack(mine, his, x, way(x), theirs)} picked={plan.attack === x} games={knows && (knows.attack[x] ?? 0)} where={!!home} note={drilled(`a-${x}`)} onPick={() => (buzz(8), set({ attack: x, ...way(x) }))} onLook={(at) => setLook(at ? { a: x } : {})} />;
  const paces = <Chips of={Object.entries(TEMPO_NAME)} on={plan.tempo ?? 'usual'} label="How fast do you play?" onPick={(x) => set(pace(x))} onLook={(x) => setLook(x ? { t: x as keyof typeof TEMPO_NAME } : {})} />;
  const as = (of: (typeof SETS)[number], first: DefenseFocus) => (setOf(plan.defense) === of ? plan.defense! : first), man = as('man', 'man'), zone = as('zone', 'zone23'), box = as('box', 'box');
  const sets = SETS.filter((x) => x !== 'man' && (x === 'zone' || can(`d-${x}`)) && (x !== 'hack' || canDefend(x, foes)));
  const others = few(sets, setOf(plan.defense), BASICS.slice(1).map((x) => setOf(x)!), 2).map((x): { x: DefenseFocus; name: string } => ({ x: x === 'zone' ? zone : x === 'box' ? box : x, name: x === 'box' && box === 'triangle' ? TWO_STARS : DEFENSE_NAME[x] }));
  /** One star or two: a tap adds the second one, or takes him away; with two of them a third one takes the place of the first. */
  const stars = (id: string) => (box === 'box' ? id !== plan.stop && set({ defense: 'triangle', also: id }) : set(id === plan.stop ? { defense: 'box', stop: plan.also!, also: undefined } : id === plan.also ? { defense: 'box', also: undefined } : { stop: plan.also ?? plan.stop, also: id }));
  const picks = (
    <>
      <p>One of them, or two</p>
      <Men5 men={foes} on={here} id={[plan.stop, plan.defense === 'triangle' ? plan.also : undefined]} label="Whom does a man of yours follow everywhere?" onPick={stars} />
    </>
  );
  const mans = <Chips of={MAN.filter((x) => can(`d-${x}`)).map((x) => [x, TAKES_NAME[x]])} on={man} label="Man to man, and" onPick={(x) => set({ defense: x as DefenseFocus })} onLook={(x) => setLook(x ? { d: x as DefenseFocus } : {})} />;
  const zoned = ZONES.filter((x) => can(`d-${x}`)), zones = zoned.length > 1 && <Chips of={zoned.map((x) => [x, ZONE_NAME[x]])} on={zone} label="Which zone" onPick={(x) => set({ defense: x as DefenseFocus })} onLook={(x) => setLook(x ? { d: x as DefenseFocus } : {})} />;
  const whom: Partial<Record<DefenseFocus, ReactNode>> = {
    zone23: zones,
    zone32: zones,
    zone131: zones,
    trap: <Men5 men={foes} on={here} id={plan.stop} label="Whom do two men jump at?" onPick={(stop) => set({ stop })} />,
    box: picks,
    triangle: picks,
    leave: <Men5 men={foes} on={here} id={plan.stop} label="Whom do you leave open?" onPick={(stop) => set({ stop })} />,
    hack: <Men5 men={foes.filter((p) => p.box.ftPct < BAD_LINE)} on={here} id={plan.stop} label="Whom do you foul?" say={(p) => `${Math.round(p.box.ftPct * 100)}% FT`} onPick={(stop) => set({ stop })} />,
  };
  const who: Partial<Record<AttackFocus, ReactNode>> = {
    iso: <Men5 men={own} id={plan.star} label="Who plays one on one?" onPick={(star) => set({ star })} />,
    pick: (
      <>
        <p>With the ball</p>
        <Men5 men={own} id={plan.star} label="Who has the ball?" onPick={(star) => set(star === plan.roll ? { star, roll: plan.star } : { star })} />
        <p>Sets the screen</p>
        <Men5 men={own} id={plan.roll} label="Who sets the screen?" onPick={(roll) => set(roll === plan.star ? { roll, star: plan.roll } : { roll })} />
      </>
    ),
    hunt: (
      <>
        <Men5 men={here} id={plan.hunt} label="At whom do you go?" onPick={(hunt) => set({ hunt })} />
        <Chips of={[[RIM, 'The rim'], ...(free || plan.hunt === OPEN ? [[OPEN, free ? `Who is open: ${nameOf(free)}` : 'Who is open'] as [string, string]] : [])]} on={plan.hunt} label="Or not at a man" onPick={(hunt) => set({ hunt })} />
      </>
    ),
  };
  if (!wide) {
    // one half at a time (2026-12-28, the user: "popracował nad ux na telefonie"; the whole of it was four screens long)
    const chosen = plan.defense && setOf(plan.defense) === 'man' ? man : plan.defense, says = { d: chosen && talkDefense(mine, his, chosen, { ...aim(chosen), guard: plan.guard }), a: plan.attack && talkAttack(mine, his, plan.attack, way(plan.attack), theirs) }, note = { d: known1, a: known2 };
    const half = (at: 'd' | 'a', cards: ReactNode, more: ReactNode) => (
      <section>
        <div className="pg-opts tiles">{cards}</div>
        {says[at] && (
          <p className="pg-says" aria-live="polite">
            {says[at]} {note[at] && <em>{note[at]}</em>}
          </p>
        )}
        {more}
      </section>
    );
    return (
      <>
        <Tabs
          label="Your plan"
          on={page}
          onPick={setPage}
          of={[
            ...(first ? [{ k: 'so' as const, name: 'So far' }] : []),
            { k: 'd', name: 'Defense', now: plan.defense ? defenseName(plan.defense) : 'Pick one' },
            { k: 'a', name: 'Attack', now: plan.attack ? ATTACK_NAME[plan.attack] : 'Pick one' },
            { k: 'five', ...(five ?? { name: 'Matchups', now: plan.guard ? 'Your own' : 'As usual' }) },
          ]}
        />
        <div className="pg-board">
          {page === 'so' ? (
            first
          ) : page === 'five' ? (
            <section>
              <Pairs {...b} />
              {under}
            </section>
          ) : page === 'd' ? (
            half(
              'd',
              <>
                {defense(man, DEFENSE_NAME.man, false)}
                {others.map(({ x, name }) => defense(x, name, false))}
                {more('defenses', others.length, sets.length)}
              </>,
              setOf(plan.defense) === 'man' ? mans : plan.defense && whom[plan.defense] && <div className="pg-aim">{whom[plan.defense]}</div>,
            )
          ) : (
            half(
              'a',
              <>
                {ATTACK.map((x) => attack(x, false))}
                {more('attacks', ATTACK.length, attacksAll)}
              </>,
              <div className="pg-aim">
                {plan.attack && who[plan.attack]}
                <p>How fast?</p>
                {paces}
              </div>,
            )
          )}
        </div>
        <div className="pg-dock">
          {page !== 'so' && <Short l={page === 'a' ? your : their} />}
          {go}
        </div>
      </>
    );
  }
  return (
    <div className="pg-board">
      <section>
        {!apart && <Pairs {...b} />}
        {under}
        <h2>How do you defend?</h2>
        <div className="pg-opts">
          {defense(man, DEFENSE_NAME.man, true)}
          {plan.defense === man && mans}
          <Rows l={others.map(({ x, name }) => ({ key: setOf(x)!, picked: plan.defense === x, card: (wide) => defense(x, name, wide) }))} under={plan.defense && whom[plan.defense] && <div className="pg-aim">{whom[plan.defense]}</div>} />
          {more('defenses', others.length, sets.length)}
        </div>
        <Expect l={their} about="when they attack" more={known1} />
      </section>
      <section>
        <h2>How do you attack?</h2>
        <div className="pg-opts">
          <Rows
            l={ATTACK.map((x) => ({
              key: x,
              picked: plan.attack === x,
              card: (wide) => attack(x, wide),
            }))}
            under={plan.attack && who[plan.attack] && <div className="pg-aim">{who[plan.attack]}</div>}
          />
          {more('attacks', ATTACK.length, attacksAll)}
        </div>
        <h2 className="pg-pace">How fast?</h2>
        {paces}
        <Expect l={your} about="when you attack" more={known2} />
        {go}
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
