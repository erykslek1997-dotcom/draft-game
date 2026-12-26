import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { onSoundMuted, setSoundMuted, soundMuted, wakeAudio } from '../audio/context';
import { callOf } from '../broadcast/calls';
import { castOf, silhouette } from '../broadcast/cast';
import type { Floor } from '../broadcast/floor';
import { planHighlights, type Happened } from '../broadcast/highlights';
import { createPlayer } from '../broadcast/player';
import { createStage, type Stage } from '../broadcast/stage';
import { FRANCHISES, franchiseName } from '../data/franchises';
import { GMS } from '../data/gms';
import { headshotUrl } from '../data/headshots';
import { getBodyWeightLbs, getHeightInches } from '../data/heightLookup';
import type { PlayerSpan, Position } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { finishers, fiveNow, fouls, hisAttack, hisDefense, hisLast, isOut, lastThree, linesOf, menOf, OUTS, points, tableOf, worthOf, yourAttacks, yourDefenses, type Attack, type Defense, type Move, type Night, type Played, type Side, type Table, type Worth } from '../engine/coaches';
import { dealNight, HABIT } from '../engine/coachDeal';
import { usualGuard } from '../engine/liveGame';
import { positionFitMultiplier, STARTER_SLOTS } from '../engine/positions';
import { defenseRatingGrade, offenseRatingGrade } from '../engine/ratingScale';
import { bandInk } from '../night/color';
import '../night/coaches.css';
import { reducedMotion } from '../settings';
import { attackName, changes, clockOf, defenseName, endsOf, everybody, foulTrouble, lastHint, legsOf, nameOf, quarterName, reply, scouting, shout, threat, verdict, whyAttack, whyDefense, type Men, type Why } from './coachWords';
import { TeamLogo } from './TeamLogo';
import { bandStyle, buzz, cx, H3 } from '../night/ui';

/**
 * A game between two coaches (2026-12-26, the user: "to ma być rozgrywka dwóch trenerów"): eight times a game he calls an attack and you
 * answer it, then you call yours and he answers. Three time-outs each, and the end of a close game trip by trip. Every tap is a call:
 * nothing to set up, nothing to confirm.
 */
const CREAM = '#ECE6D7';
const years = (s: string) => s.replace(/^\d\d(\d\d)[-–](\d\d)$/, '$1–$2');
const fresh = () => dealNight(`coach-${Date.now().toString(36)}`, HABIT.easy);
/** How long his answer stays before the ball is in play. */
const ANSWER = 1900;
interface Rival {
  code: string;
  team: string;
  alias: string;
  bg: string;
  fg: string;
}
const rivalOf = (code: string): Rival => {
  const f = FRANCHISES.find((x) => x.code === code)!;
  return { code, team: franchiseName(f), alias: GMS[code].alias, bg: f.logo.field, fg: bandInk(f.logo.field, f.logo.accent) };
};

export default function Coaches() {
  const [night, setNight] = useState<Night>(fresh), [moves, setMoves] = useState<Move[]>([]), [phase, setPhase] = useState<'pre' | 'bench' | 'play' | 'end'>('pre'), [since, setSince] = useState(0);
  const table = useMemo(() => tableOf(night, moves), [night, moves]), rival = useMemo(() => rivalOf(night.clubs[1].code), [night]), men = useMemo(() => everybody(night), [night]);
  const go = (p: typeof phase) => (setPhase(p), window.scrollTo(0, 0));
  const start = (n: Night) => {
    setNight(n);
    setMoves([]);
    go('pre');
  };
  const call = (m: Move) => {
    if (m.kind !== 'read') {
      setSince(table.played.length);
      go('play');
    }
    setMoves((l) => [...l, m]);
  };
  const stop = (trip: number) => {
    const next: Move[] = [...moves, { kind: 'timeout', trip }];
    setMoves(next);
    go(tableOf(night, next).phase === 'over' ? 'end' : 'bench');
  };
  return (
    <div className="nt co" style={{ '--c': rival.bg, '--k': rival.fg } as CSSProperties}>
      {phase === 'pre' ? (
        <Before night={night} rival={rival} onStart={() => (wakeAudio(), buzz(12), go('bench'))} onOther={() => start(fresh())} />
      ) : phase === 'end' ? (
        <End night={night} table={table} rival={rival} men={men} onAgain={() => start({ ...night, seed: `${night.seed.split('~')[0]}~${Date.now().toString(36)}` })} onNew={() => start(fresh())} />
      ) : phase === 'play' ? (
        <Play key={moves.length} table={table} since={since} rival={rival} men={men} onStop={stop} onDone={() => go(table.phase === 'over' ? 'end' : 'bench')} />
      ) : table.phase === 'last' ? (
        <Last key={table.trip} night={night} table={table} rival={rival} men={men} onCall={call} />
      ) : (
        <Bench key={moves.length} night={night} moves={moves} table={table} rival={rival} men={men} onCall={call} />
      )}
    </div>
  );
}

/* ------------------------------ the pieces ------------------------------ */
function Face({ p, size }: { p: PlayerSpan; size?: 'sm' | 'lg' }) {
  const src = headshotUrl(p.playerName);
  return (
    <span className={cx('co-face', size)} style={bandStyle(p)}>
      {src ? <img src={src} alt="" decoding="async" /> : <i>{p.playerName.split(' ').map((w) => w[0]).join('').slice(0, 2)}</i>}
    </span>
  );
}
/** A coach: a blazer in the colours of his team, and its crest for a head. */
function Bust({ rival }: { rival?: Rival }) {
  return (
    <span className={cx('co-bust', rival && 'him')} aria-hidden>
      <svg viewBox="0 0 100 62">
        <path className="coat" d="M4 62c0-20 9-32 28-37l18-5 18 5c19 5 28 17 28 37z" />
        <path className="shirt" d="m38 23 12-4 12 4-12 27z" />
        <path className="tie" d="m47 27 3-3 3 3-1.6 4L54 45l-4 5-4-5 2.600-14z" />
        <path className="lapel" d="M37 22 50 51 40 62H30l-2-24zM63 22 50 51l10 11h10l2-24z" />
      </svg>
      {rival ? <TeamLogo name={rival.team} size={52} /> : <b>You</b>}
    </span>
  );
}
const Outs = ({ n, who }: { n: number; who: string }) => (
  <span className="co-outs" role="img" aria-label={`${who}: ${n} time-outs left`}>
    {Array.from({ length: OUTS }, (_, i) => (
      <i key={i} className={cx(i < n && 'on')} />
    ))}
  </span>
);
function Bug({ score, when, rival, outs }: { score: [number, number]; when: ReactNode; rival: Rival; outs?: [number, number] }) {
  return (
    <div className="co-bug" role="group" aria-label={`You ${score[0]}, ${rival.team} ${score[1]}`}>
      <span>
        You
        {outs && <Outs n={outs[0]} who="You" />}
      </span>
      <b key={`a${score[0]}`}>{score[0]}</b>
      <i>{when}</i>
      <b key={`b${score[1]}`} className="him">
        {score[1]}
      </b>
      <span className="him">
        {rival.code}
        {outs && <Outs n={outs[1]} who={rival.team} />}
      </span>
    </div>
  );
}
/** A call drawn on half a floor. The ones about a man show the man. */
function Sketch({ call, men }: { call: Attack | Defense; men: Men }) {
  const d = 'man' in call && call.man ? men.get(call.man) : undefined, p = call.id ? men.get(call.id) : undefined;
  if (p)
    return (
      <span className="co-sketch men">
        <Face p={d ?? p} />
        {call.kind === 'double' && <em>2</em>}
      </span>
    );
  const dots = (l: [number, number][], c?: string) => l.map(([x, y]) => <circle key={`${x}.${y}`} cx={x} cy={y} r="3.400" className={c} />);
  const art: Partial<Record<Attack['kind'] | Defense['kind'], ReactNode>> = {
    man: [[12, 22], [48, 22], [18, 38], [42, 38], [30, 24]].map(([x, y]) => <g key={`${x}.${y}`}>{dots([[x, y]], 'foe')}{dots([[x + (30 - x) * 0.24, y - 6]])}</g>),
    zone: <><path className="area" d="M12 8h36v26l-9 8H21l-9-8z" />{dots([[20, 14], [40, 14], [30, 24], [20, 35], [40, 35]])}</>,
    arc: <><path className="line" d="M9 10v3a21 21 0 0 0 42 0v-3" />{dots([[8, 12], [12, 27], [30, 37], [48, 27], [52, 12]])}</>,
    press: <>{dots([[12, 24], [30, 20], [48, 24], [21, 36], [39, 36]])}<path className="line" d="M12 30v12m-3-4 3 4 3-4M48 30v12m-3-4 3 4 3-4M30 26v16m-3-4 3 4 3-4" /></>,
    back: <>{dots([[18, 20], [30, 16], [42, 20]])}<path className="line" d="M14 45V29m-4 5 4-5 4 5M30 45V25m-4 5 4-5 4 5M46 45V29m-4 5 4-5 4 5" /></>,
    inside: <>{dots([[16, 40], [44, 40]])}<path className="line" d="M18 36 27 15m-5 3 5-3 1.500 5.500M42 36l-9-21m-1.500 5.500L33 15l5 3" /></>,
    threes: <>{dots([[8, 14], [30, 42], [52, 14]])}<path className="line dash" d="M10 11Q18-1 27 7M50 11Q42-1 33 7M30 37V13" /></>,
    pass: <>{dots([[10, 16], [16, 38], [44, 38], [50, 16]])}<path className="line" d="M11 20.500l4 13M20 38h19M45 34l4-13.500m-4 3.500 4-3.500 2.500 4.500" /></>,
    run: <>{dots([[14, 44], [30, 47], [46, 44]])}<path className="line" d="M14 38V18m-4 5 4-5 4 5M30 41V16m-4 5 4-5 4 5M46 38V18m-4 5 4-5 4 5" /></>,
  };
  return (
    <span className="co-sketch">
      <svg viewBox="0 0 60 52" aria-hidden>
        <path className="floor" d="M1 1h58v50H1zM21 1v18h18V1M6 1v11a24 24 0 0 0 48 0V1" />
        <circle className="hoop" cx="30" cy="7" r="2.800" />
        {art[call.kind]}
      </svg>
    </span>
  );
}
function Option({ call, name, why, men, now, picked, off, onPick }: { call: Attack | Defense; name: string; why: Why; men: Men; now: boolean; picked: boolean; off: boolean; onPick: () => void }) {
  return (
    <button type="button" className={cx('co-opt', picked && 'on', off && !picked && 'off')} disabled={off} aria-pressed={picked} onClick={onPick}>
      <Sketch call={call} men={men} />
      <span>
        <b>
          {name}
          {now && <em>now</em>}
        </b>
        <span className="up">{why.plus}</span>
        <span className="dn">{why.minus}</span>
      </span>
    </button>
  );
}
const sameCall = (a: Attack | Defense, b?: Attack | Defense) => !!b && a.kind === b.kind && a.id === b.id && ('man' in a ? a.man : undefined) === ('man' in b ? b.man : undefined);

/* ------------------------------ before the tip ------------------------------ */
function Before({ night, rival, onStart, onOther }: { night: Night; rival: Rival; onStart: () => void; onOther: () => void }) {
  const s = scouting(rival.code), [a, b] = night.clubs;
  return (
    <main className="co-pre">
      <header className="co-face2face">
        <div>
          <Bust />
          <b>Your bench</b>
        </div>
        <i>vs</i>
        <div className="him">
          <Bust rival={rival} />
          <b>{rival.alias}</b>
          <span>{rival.team}</span>
        </div>
      </header>
      <dl className="co-scout">
        <div>
          <dt>He attacks</dt>
          <dd>{s.attack}</dd>
        </div>
        <div>
          <dt>He defends</dt>
          <dd>{s.defense}</dd>
        </div>
        <div>
          <dt>Last ball</dt>
          <dd>{s.end}</dd>
        </div>
      </dl>
      <ol className="co-fives">
        {STARTER_SLOTS.map((slot) => (
          <li key={slot}>
            <Man p={a.five[slot]!} />
            <i>{slot}</i>
            <Man p={b.five[slot]!} him />
          </li>
        ))}
      </ol>
      <div className="co-go">
        <button type="button" className="btn go" onClick={onStart}>
          Tip off
        </button>
        <button type="button" className="btn line" onClick={onOther}>
          Other teams
        </button>
      </div>
    </main>
  );
}
const Man = ({ p, him }: { p: PlayerSpan; him?: boolean }) => (
  <span className={cx('co-man', him && 'him')}>
    <Face p={p} />
    <span>
      <b>{nameOf(p)}</b>
      <small>{years(p.spanLabel)}</small>
      <span>
        OFF <b>{offenseRatingGrade(p)}</b> DEF <b>{defenseRatingGrade(p)}</b>
      </span>
    </span>
  </span>
);

/* ------------------------------ two calls ------------------------------ */
const WHY: Record<Table['why'], string> = { tip: 'Tip-off', clock: '', you: 'Your time-out', him: 'Time-out', overtime: 'Overtime', last: '' };
function Bench({ night, moves, table, rival, men, onCall }: { night: Night; moves: Move[]; table: Table; rival: Rival; men: Men; onCall: (m: Move) => void }) {
  const auto = useMemo(() => fiveNow(night, table, 0), [night, table]), [mine, setMine] = useState<Lineup>(auto), [subs, setSubs] = useState(false);
  const [defense, setDefense] = useState<Defense | null>(null), [attack, setAttack] = useState<Attack | null>(null), alive = useRef(0);
  const his = hisAttack(night, table, mine), defenses = useMemo(() => yourDefenses(night, table, mine), [night, table, mine]), attacks = useMemo(() => yourAttacks(night, table, mine), [night, table, mine]);
  const last = [...table.played].reverse().find((p) => p.kind === 'plan'), answer = useMemo(() => (attack ? hisDefense(night, table, mine, attack) : null), [night, table, mine, attack]);
  useEffect(() => () => window.clearTimeout(alive.current), []);
  const call = (a: Attack) => {
    buzz(12);
    setAttack(a);
    const m: Move = { kind: 'plan', five: mine, defense: defense!, attack: a };
    // his answer is on the screen while the next minutes are worked out
    window.setTimeout(() => tableOf(night, [...moves, m]), 60);
    alive.current = window.setTimeout(() => onCall(m), ANSWER);
  };
  const c = table.clock, atBreak = table.why === 'clock' && c.quarter < 4 && Math.round(c.left) % 720 > 700, when = WHY[table.why] || (atBreak ? (c.quarter === 2 ? 'Half time' : `End of Q${c.quarter}`) : `${quarterName(c.quarter)} ${clockOf(c)}`);
  const tired = last && changes(last.plans[0].five, mine), five6 = foulTrouble(table, menOf(mine)), step = defense ? 1 : 0;
  return (
    <main className="co-bench">
      <Bug score={table.score} when={when} rival={rival} outs={table.outs} />
      {last && !defense && <Did table={table} last={last} men={men} rival={rival} />}
      <section className={cx('co-says', answer && 'answers')} aria-live="polite">
        <Bust rival={rival} />
        <div key={answer ? 'd' : 'a'}>
          <small>{answer ? `${rival.alias} answers` : `${rival.alias} attacks`}</small>
          <b>{answer ? reply(answer, men) : shout(his.attack, men)}</b>
          <span>{answer ? defenseName(answer, men) : threat(night, table, mine)}</span>
        </div>
      </section>
      <section className="co-ask">
        <h2>
          {step ? 'Your ball. What do you run?' : 'How do you stop it?'}
          <small>
            <i className="on" />
            <i className={cx(!!step && 'on')} />
          </small>
        </h2>
        <div className="co-opts" key={step}>
          {step
            ? attacks.map((x) => <Option key={x.kind + x.id} call={x} name={attackName(x, men)} why={whyAttack(night, table, mine, x)} men={men} now={sameCall(x, last?.plans[0].attack)} picked={x === attack} off={!!attack} onPick={() => call(x)} />)
            : defenses.map((x) => <Option key={x.kind + x.id + x.man} call={x} name={defenseName(x, men)} why={whyDefense(night, table, mine, x)} men={men} now={sameCall(x, last?.plans[0].defense)} picked={false} off={false} onPick={() => (buzz(8), setDefense(x))} />)}
        </div>
        {defense && (
          <button type="button" className="co-back" disabled={!!attack} onClick={() => setDefense(null)}>
            Your defense: <b>{defenseName(defense, men)}</b> <u>Change</u>
          </button>
        )}
      </section>
      <button type="button" className="co-subs" disabled={!!attack} onClick={() => setSubs(true)}>
        <span className="faces">{menOf(mine).map((p) => <Face key={p.id} p={p} size="sm" />)}</span>
        <span>
          <b>{five6 ? `${nameOf(five6)}: five fouls` : (tired ?? 'Your five')}</b>
          <small>Energy {legsOf(table, 0, menOf(mine))}</small>
        </span>
        <u>Subs</u>
      </button>
      {subs && (
        <Subs
          night={night}
          table={table}
          five={mine}
          onClose={(f) => {
            setSubs(false);
            if (menOf(f).some((p, i) => p !== menOf(mine)[i])) {
              setMine(f);
              setDefense(null);
            }
          }}
        />
      )}
    </main>
  );
}
/** How the last two calls did. */
function Did({ table, last, men, rival }: { table: Table; last: Played; men: Men; rival: Rival }) {
  const e = endsOf(table, last), row = (side: Side) => {
    const own = last.plans[side], foe = last.plans[side ? 0 : 1], v = verdict(side, e.points[side], e.trips[side]);
    return (
      <li className={v}>
        <span>
          {side ? (
            <>
              <b>{defenseName(foe.defense, men)}</b> against {attackName(own.attack, men)}
            </>
          ) : (
            <>
              <b>{attackName(own.attack, men)}</b> against {defenseName(foe.defense, men)}
            </>
          )}
        </span>
        <em>{side ? `${rival.code} ${e.points[1]}` : `You ${e.points[0]}`}</em>
        <small>in {e.trips[side]} trips</small>
      </li>
    );
  };
  return (
    <ul className="co-did" aria-label="How your last calls did">
      {row(0)}
      {row(1)}
    </ul>
  );
}

/* ------------------------------ who plays ------------------------------ */
function Subs({ night, table, five: was, onClose }: { night: Night; table: Table; five: Lineup; onClose: (f: Lineup) => void }) {
  const [five, setFive] = useState(was), [held, setHeld] = useState<string | null>(null), on = new Set(menOf(five).map((p) => p.id)), bench = night.clubs[0].men.filter((p) => !on.has(p.id)), box = useRef<HTMLDivElement>(null);
  const slotOf = (id: string) => STARTER_SLOTS.find((s) => five[s]!.id === id), man = (id: string) => night.clubs[0].men.find((p) => p.id === id)!;
  useEffect(() => {
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose(was);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tap = (p: PlayerSpan) => {
    buzz(8);
    if (!held || held === p.id) return setHeld(held === p.id ? null : p.id);
    const a = slotOf(held), b = slotOf(p.id);
    if (!a && !b) return setHeld(p.id);
    const now: Lineup = { ...five };
    if (a) now[a] = p;
    if (b) now[b] = man(held);
    setFive(now);
    setHeld(null);
  };
  const row = (p: PlayerSpan, slot?: Position) => {
    const out = isOut(table, 0, p.id), l = table.lines[0][p.id], f = fouls(table, 0, p.id), e = Math.round(table.energy[0][p.id]), target = held && held !== p.id ? (slot ?? slotOf(held)) : slot, mover = held && held !== p.id && slot && !slotOf(held) ? man(held) : p, off = target && positionFitMultiplier(mover, target) < 0.9;
    return (
      <button key={p.id} type="button" className={cx('co-row', held === p.id && 'on', held && held !== p.id && (slot || slotOf(held)) && 'can')} disabled={out} aria-pressed={held === p.id} onClick={() => tap(p)}>
        <span className={cx('pos', off && 'dn')}>{slot ?? p.primaryPosition}</span>
        <Face p={p} />
        <span className="mid">
          <b>{nameOf(p)}</b>
          <span>
            OFF <b>{offenseRatingGrade(p)}</b> DEF <b>{defenseRatingGrade(p)}</b>
            {off && <em>out of place</em>}
          </span>
        </span>
        <span className="num">
          <span>{l?.pts ?? 0} pts</span>
          {out ? <em className="dn">fouled out</em> : f > 0 && <em className={cx(f >= 4 && 'dn')}>{f === 1 ? '1 foul' : `${f} fouls`}</em>}
        </span>
        <span className={cx('legs', e < 45 ? 'dn' : e < 65 && 'mid')}>
          {e}
          <i>
            <em style={{ width: `${e}%` }} />
          </i>
        </span>
      </button>
    );
  };
  return (
    <div className="co-sheet" role="dialog" aria-modal="true" aria-label="Subs" onClick={(e) => e.target === e.currentTarget && onClose(five)}>
      <div ref={box} tabIndex={-1}>
        <header>
          <h2>Subs</h2>
          <span>Energy</span>
        </header>
        <p>{held ? (slotOf(held) ? `Tap who comes in for ${nameOf(man(held))}.` : `Tap who sits down for ${nameOf(man(held))}.`) : 'Your assistant rests tired men by himself. To change it, tap two men.'}</p>
        <div>{STARTER_SLOTS.map((s) => row(five[s]!, s))}</div>
        <H3>Bench</H3>
        <div>{bench.map((p) => row(p))}</div>
        <button type="button" className="btn go" onClick={() => onClose(five)}>
          Done
        </button>
      </div>
    </div>
  );
}

/* ------------------------------ the last two minutes ------------------------------ */
function Last({ night, table, rival, men, onCall }: { night: Night; table: Table; rival: Rival; men: Men; onCall: (m: Move) => void }) {
  const [mine, setMine] = useState<string | null>(null), his = hisLast(night, table), three = lastThree(night, table), ball = table.ball, fives = finishers(night, table), held = usualGuard(menOf(fives[ball]), menOf(fives[ball ? 0 : 1])), timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const lead = table.score[0] - table.score[1], shown = mine !== null || table.read, prev = table.played[table.played.length - 1];
  const pick = (id: string) => {
    buzz(12);
    setMine(id);
    timer.current = window.setTimeout(() => onCall({ kind: 'last', id }), 1500);
  };
  const says = mine === null ? null : ball ? (mine === his ? 'You read him. Two men are there.' : `He goes to ${nameOf(men.get(his)!)}. Your second man is elsewhere.`) : mine === his ? 'He saw it coming. Two men are there.' : `He sent two men at ${nameOf(men.get(his)!)}. ${nameOf(men.get(mine)!)} is alone.`;
  return (
    <main className="co-bench co-last">
      <Bug score={table.score} when={`${quarterName(table.clock.quarter)} ${clockOf(table.clock)}`} rival={rival} outs={table.outs} />
      {prev.kind === 'last' && <p className="co-prev">{lastTold(table, prev, men, rival)}</p>}
      <section className="co-says">
        <Bust rival={rival} />
        <div>
          <small>{rival.alias}</small>
          <span className="habit">
            At the end he usually <b>{lastHint(rival.code, ball)}</b>.
          </span>
          {table.read && <span className="told">{ball ? `Now: the ball goes to ${nameOf(men.get(his)!)}.` : `Now: two men go at ${nameOf(men.get(his)!)}.`}</span>}
        </div>
      </section>
      <section className="co-ask">
        <h2>
          {ball ? 'His ball. Whom do you stop?' : 'Your ball. Who takes it?'}
          <span>{lead === 0 ? 'Tied' : `${lead > 0 ? 'Up' : 'Down'} ${Math.abs(lead)}`}</span>
        </h2>
        <div className="co-three" key={table.trip}>
          {three.map((p) => {
            const l = table.lines[ball][p.id], g = men.get(held[p.id])!;
            return (
              <button key={p.id} type="button" className={cx(mine === p.id && 'on', shown && his === p.id && 'his', mine !== null && mine !== p.id && 'off')} disabled={mine !== null} aria-pressed={mine === p.id} onClick={() => pick(p.id)}>
                <Face p={p} size="lg" />
                <b>{nameOf(p)}</b>
                <strong>{l?.pts ?? 0}</strong>
                <span>pts, {l?.fgm ?? 0}/{l?.fga ?? 0}</span>
                <span>
                  OFF <b>{offenseRatingGrade(p)}</b>
                </span>
                <span>
                  {nameOf(g)}, DEF <b>{defenseRatingGrade(g)}</b>
                </span>
                {shown && his === p.id && <em>{ball ? 'His pick' : 'Two men'}</em>}
              </button>
            );
          })}
        </div>
        <p className="co-tell" role="status">
          {says ?? (ball ? 'Stop the right man and he has to shoot over two.' : 'He sends two men at one of them. Pick another one.')}
        </p>
      </section>
      {mine === null && !table.read && table.outs[0] > 0 && (
        <button type="button" className="btn line co-read" onClick={() => (buzz(8), onCall({ kind: 'read' }))}>
          Time-out: see his plan <Outs n={table.outs[0]} who="You" />
        </button>
      )}
    </main>
  );
}
/** What came out of the last trip, in one line. */
function lastTold(t: Table, p: Played, men: Men, rival: Rival): string {
  const pick = nameOf(men.get(p.pick!)!), right = p.pick === p.guess, pts = p.score[p.ball!], who = p.ball ? rival.code : 'you';
  return `${pick} against ${right ? 'two men' : 'one man'}: ${pts ? `${who} ${pts > 1 ? `score ${pts}` : 'get one'}` : 'nothing'}.${t.outs[0] ? '' : ' No time-outs left.'}`;
}

/* ------------------------------ on the floor ------------------------------ */
const TICK = 190, SPEED = 1.25, PLAYS = 3;
function Play({ table, since, rival, men, onStop, onDone }: { table: Table; since: number; rival: Rival; men: Men; onStop: (trip: number) => void; onDone: () => void }) {
  const game = table.live!, parts = table.played.slice(since), from = parts[0].from, to = parts[parts.length - 1].to, calm = reducedMotion();
  const box = useRef<HTMLDivElement>(null), alive = useRef(true), over = useRef(false), [at, setAt] = useState(from - 1), [says, setSays] = useState<string | null>(null), [muted, setMuted] = useState(soundMuted), [done, setDone] = useState(false);
  const finish = useRef(onDone);
  finish.current = onDone;
  useEffect(() => {
    alive.current = true;
    over.current = false;
    const index = game.players.map((l) => new Map(l.map((x, k) => [x.id, k])));
    const orders = parts.map((p) => p.plans.map((c, side) => menOf(c.five).map((x) => index[side].get(x.id)!)) as Floor);
    // the men stand where their coach put them; after a foul-out, in the order of the roster
    const seats = (f: Floor): Floor => f.map((l, side) => orders.map((o) => o[side]).find((o) => o.every((k) => l.includes(k))) ?? l) as Floor;
    // the plays worth watching are the ones the two coaches talked about
    const like = (w: Happened): number => {
      const p = parts.find((x) => w.i >= x.from && w.i < x.to)!, a = p.plans[w.side].attack, d = p.plans[w.side ? 0 : 1].defense, by = game.players[w.side][w.by]?.id;
      if (p.kind === 'last') return 6;
      return (a.id && a.id === by ? 1.6 : 0) + (d.id && d.id === by ? 0.8 : 0) + (a.kind === 'threes' && /three|corner/.test(w.kind) ? 1.2 : 0) + (a.kind === 'inside' && /dunk|layup|hook|putback/.test(w.kind) ? 1.2 : 0) + (a.kind === 'pass' && w.assist !== null ? 1 : 0) + (a.kind === 'run' && w.brk ? 1.8 : 0) + (d.kind === 'press' && w.kind === 'steal' ? 1.4 : 0) + (d.kind === 'zone' && w.kind === 'block' ? 1 : 0);
    };
    const cast = castOf(game, { height: getHeightInches, weight: getBodyWeightLbs, photo: (n) => headshotUrl(n) ?? silhouette() });
    let ready: (() => void) | null = null;
    const s: Stage = createStage({ root: box.current!, cast: cast.men(orders[0]), faces: { plain: silhouette() }, colours: { a: CREAM, b: rival.bg }, calm, onPlay: (x) => h.onPlay(x), onStep: (a, b) => h.onStep(a, b), onHit: () => ready?.(), onDone: () => ready?.() });
    const h = createPlayer(s.lab, 'a', 0), off = onSoundMuted(() => setMuted(soundMuted()));
    h.run(true);
    s.speed(SPEED);
    const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
    (async () => {
      const plan = calm ? [] : planHighlights(game, s.lab, { heights: cast.heights, words: (i) => callOf(game, i, ['You', rival.code], cast.names), men: cast.men, part: { from, to, n: parts[0].kind === 'last' ? 1 : PLAYS, seats, like } });
      let k = 0;
      const set = (n: number) => {
        // everybody takes his place for the next one while the clock runs
        if (plan[n]) s.play(plan[n].spec, { from: 0, to: 0 });
        s.run(false);
      };
      set(0);
      for (let i = from; i < to && alive.current && !over.current; i++) {
        if (plan[k]?.i === i) {
          await sleep(250);
          if (!alive.current || over.current) break;
          const w = plan[k].what, hit = new Promise<void>((r) => (ready = r));
          s.run(true);
          await hit;
          ready = null;
          if (!alive.current) return;
          setAt(i);
          setSays(plan[k].spec.big);
          h.react((w.pts ? w.side === 0 : w.side === 1) ? 'a' : 'b', 0.6);
          await sleep(950);
          setSays(null);
          k++;
          if (alive.current && !over.current) set(k);
        } else {
          setAt(i);
          const told = game.moments[i].play;
          // a last trip that cannot be shown (a lost ball, free throws) is told
          if (told && !told.minor && parts[0].kind === 'last' && i < parts[0].to && !plan.length) {
            setSays(told.text);
            await sleep(1100);
          } else await sleep(told ? TICK : TICK / 3);
        }
      }
      if (!alive.current) return;
      s.run(false);
      setAt(to - 1);
      setSays(table.why === 'him' ? `${rival.alias} takes a time-out` : null);
      const end = game.moments[to - 1].quarter !== table.clock.quarter || table.phase === 'over';
      if (end) h.horn(table.phase === 'over', table.score[0] > table.score[1]);
      if (!over.current) await sleep(table.why === 'him' ? 1500 : 900);
      if (alive.current) setDone(true);
      if (alive.current) finish.current();
    })();
    return () => {
      alive.current = false;
      off();
      h.destroy();
      s.destroy();
    };
    // one part, one mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const m = at >= 0 ? game.moments[at] : null, score: [number, number] = m ? [m.score[0], m.score[1]] : [0, 0], now = parts.find((p) => at < p.to) ?? parts[parts.length - 1], clock = at < from ? now.began : { quarter: m!.quarter, left: m!.left };
  const feed = [];
  // trip by trip, what happened before stays in sight
  for (let i = at, end = now.kind === 'last' ? 0 : from; i >= end && feed.length < 8; i--) if (game.moments[i].play) feed.push({ i, play: game.moments[i].play! });
  // a time-out has something to stop: your own call is running and trips are left in it
  const lastTrip = game.moments[to - 1].trip ?? 0, trip = at < from ? -1 : (m!.trip ?? -1), can = !done && parts.length === 1 && now.kind === 'plan' && table.before!.outs[0] > 0 && trip >= 0 && trip < lastTrip - 3 && !says;
  return (
    <main className="co-play">
      <Bug score={score} when={`${quarterName(clock.quarter)} ${clockOf(clock)}`} rival={rival} outs={table.before?.outs} />
      <div className="co-hall">
        <div className="co-floor" ref={box} />
        <p className={cx('co-big', says && 'says')} role="status">
          {says}
        </p>
      </div>
      {now.kind === 'plan' ? (
        <ul className="co-duels">
          <Duel table={table} p={now} side={0} at={at + 1} men={men} rival={rival} />
          <Duel table={table} p={now} side={1} at={at + 1} men={men} rival={rival} />
        </ul>
      ) : (
        <p className="co-lastline">{now.kind === 'last' ? `${now.ball ? `${rival.code} ball` : 'Your ball'}: ${nameOf(men.get(now.pick!)!)} against ${now.pick === now.guess ? 'two men' : 'one man'}` : 'The rest is played out.'}</p>
      )}
      <ol className="co-feed" aria-label="Play by play">
        {feed.map(({ i, play }) => (
          <li key={i} className={cx(play.side === 1 && 'him', play.minor && 'quiet')}>
            <span>{clockOf(game.moments[i])}</span>
            {play.text}
          </li>
        ))}
      </ol>
      <div className="co-go">
        {now.kind === 'plan' && (
          <button type="button" className="btn go" disabled={!can} onClick={() => ((alive.current = false), buzz(12), onStop(trip + 1))}>
            Time-out <Outs n={table.before!.outs[0]} who="You" />
          </button>
        )}
        <button type="button" className="btn line" disabled={done} onClick={() => ((over.current = true), (alive.current = false), finish.current())}>
          Skip
        </button>
        <button type="button" className="co-mute" aria-label={muted ? 'Sound on' : 'Sound off'} onClick={() => setSoundMuted(!muted)}>
          <Speaker off={muted} />
        </button>
      </div>
    </main>
  );
}
/** One end of the floor: a call against a call, and what comes out of it, live. */
function Duel({ table, p, side, at, men, rival }: { table: Table; p: Played; side: Side; at: number; men: Men; rival: Rival }) {
  const upTo = Math.max(p.from, Math.min(p.to, at)), e = endsOf(table, p, upTo), a = p.plans[side].attack, d = p.plans[side ? 0 : 1].defense, man = a.id ?? d.id;
  const pts = (i: number) => (i > 0 && man ? points({ lines: linesOf(table.live, i) }, side, man) : 0), his = man ? pts(upTo) - pts(p.from) : 0;
  return (
    <li className={cx(!!side && 'him', verdict(side, e.points[side], e.trips[side]))}>
      <span>
        <b>{attackName(a, men)}</b>
        <small>
          vs {side ? 'your' : 'his'} {defenseName(d, men)}
        </small>
      </span>
      {man && (
        <span className="who">
          <Face p={men.get(man)!} size="sm" />
          <em>{his}</em>
        </span>
      )}
      <strong>{e.points[side]}</strong>
      <small>
        {side ? rival.code : 'you'}, {e.trips[side]} trips
      </small>
    </li>
  );
}
const Speaker = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d="M4 9.5v5h3.6L12 18.6V5.4L7.6 9.5z" fill="currentColor" />
    {off ? <path d="m15.5 9.5 5 5m0-5-5 5" /> : <path d="M15.4 9a4.4 4.4 0 0 1 0 6m2.4-8.4a7.8 7.8 0 0 1 0 10.8" />}
  </svg>
);

/* ------------------------------ after the game ------------------------------ */
const signed = (v: number) => (Math.round(v) === 0 ? '0' : `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v))}`);
function End({ night, table, rival, men, onAgain, onNew }: { night: Night; table: Table; rival: Rival; men: Men; onAgain: () => void; onNew: () => void }) {
  const [a, b] = table.score, won = a > b, worth = useMemo(() => worthOf(night, table), [night, table]), lines = linesOf(table.live), total = (side: Side) => worth.reduce((v, x) => v + (x.side === side ? x.points : 0), 0);
  const calls = (side: Side) => {
    const l = worth.filter((x) => x.side === side).sort((x, y) => y.points - x.points), bad = l[l.length - 1];
    return [...l.slice(0, 2), ...(bad && bad.points < -0.5 && !l.slice(0, 2).includes(bad) ? [bad] : [])];
  };
  const name = (x: Worth) => (x.attack ? attackName(x.attack, men) : defenseName(x.defense!, men)), quarters = table.live!.quarters;
  return (
    <main className="co-end">
      <header className={cx(won && 'won')}>
        <h1>{won ? 'You win' : 'You lose'}</h1>
        <Bug score={table.score} when={quarters[0].length > 4 ? 'Final OT' : 'Final'} rival={rival} />
      </header>
      <section>
        <H3>Coach against coach</H3>
        <p className="co-hint">What the calls were worth in points, next to playing the usual game.</p>
        <div className="co-vs">
          {([0, 1] as const).map((side) => (
            <div key={side} className={cx(!!side && 'him')}>
              <Bust rival={side ? rival : undefined} />
              <strong className={total(side) >= 0.5 ? 'up' : total(side) <= -0.5 ? 'dn' : undefined}>{signed(total(side))}</strong>
              <span>{side ? rival.alias : 'You'}</span>
              <ul>
                {calls(side).map((x) => (
                  <li key={`${x.began.left}${x.attack ? 'a' : 'd'}`}>
                    <b>{name(x)}</b>
                    <small>
                      {quarterName(x.began.quarter)}, {x.attack ? 'attack' : 'defense'}
                    </small>
                    <em className={x.points >= 0.5 ? 'up' : x.points <= -0.5 ? 'dn' : undefined}>{signed(x.points)}</em>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
      <div className="co-boxes">
        {([0, 1] as const).map((side) => (
          <section key={side}>
            <H3>{side ? rival.team : 'Your team'}</H3>
            <table className="co-box">
              <thead>
                <tr>
                  <th />
                  <th>Min</th>
                  <th>Pts</th>
                  <th>FG</th>
                  <th>3P</th>
                  <th>Reb</th>
                  <th>Ast</th>
                </tr>
              </thead>
              <tbody>
                {night.clubs[side].men.filter((p) => (lines[side][p.id]?.min ?? 0) > 0).sort((x, y) => (lines[side][y.id]?.min ?? 0) - (lines[side][x.id]?.min ?? 0)).map((p) => {
                  const l = lines[side][p.id]!;
                  return (
                    <tr key={p.id}>
                      <th scope="row">{nameOf(p)}</th>
                      <td>{Math.round(l.min)}</td>
                      <td>
                        <b>{l.pts}</b>
                      </td>
                      <td>{`${l.fgm}/${l.fga}`}</td>
                      <td>{`${l.tpm}/${l.tpa}`}</td>
                      <td>{l.reb}</td>
                      <td>{l.ast}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}
      </div>
      <div className="co-go">
        <button type="button" className="btn go" onClick={onNew}>
          New teams
        </button>
        <button type="button" className="btn line" onClick={onAgain}>
          Rematch
        </button>
      </div>
    </main>
  );
}
