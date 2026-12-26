import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import { franchiseByName } from '../data/franchises';
import { GMS, LEAN_TEXT } from '../data/gms';
import { lineupShots, scoreLineup, type Lineup } from '../engine/bestFive';
import { STARTER_SLOTS } from '../engine/positions';
import { primeOf } from '../engine/prime';
import { beaten, COVER, draftSoon, legendOf, list, type RunRival } from '../engine/run';
import { isGame, mapAt, reachable, rivalOf, ROUNDS } from '../engine/runMap';
import { bestCall, bookOf, nightOf, standing } from '../engine/runNight';
import { duosOf, mates, PLAYS, type PlayId } from '../engine/runPlays';
import {
  afterGame, atDoor, averagesOf, BENCH, boardAt, canPay, canPlay, capTonight, cheapest, coachesFor, dealt, drill, edgesOf, eventOf, FEE, fitsAt, goTo, handOf, has, hire, knock, learn, linesOf, mayGoFor, nameTaken, newRun, onward, paid, place, placeKey, placeOf,
  oldMates, playsFor, rested, RUN_CAP, roomFor, shelfOf, takePerk, trade, unionCaps, winsOf, wrote, yearsOf, type Reward, type RunState, type Squad,
} from '../engine/runState';
import { CHAIRS, coach } from '../engine/runStaff';
import { bandInk } from '../night/color';
import { cx } from '../night/frame';
import { NightHowTo, NightSettings } from '../night/Dialogs';
import { leagueColors } from '../night/league';
import LiveGameNight from '../night/LiveGameNight';
import { LETTERS as REPORT, PrimeCard, PrimeMini } from '../night/PrimeCard';
import { RunMap } from '../night/RunMap';
import '../night/run.css';
import { ShareNight, type PosterData } from '../night/Share';
import { Actions, Btn, ClockBar, H3, Kv, Mast, NightGame, PhoneDock, buzz, fmtCaps, scrollToSection, useStepScroll } from '../night/ui';
import { DeckHand } from './drawTable';
import { Calls, Reveal, HisBook, LastCall, Man, NightBar } from './RunCalls';
import { bestRun, keepBest, savedRun, saveRun } from './runSave';
import { RULES } from './runRules';
import { brief, CALL, callTitle, capsWord, codeOf, hides, nameOf, noThe, PLACE, placeTitle, PLAY, playTitle, QUARTER, rewardText, RULE, signed, TOP, TWIST } from './runWords';
import { TeamLogo } from './TeamLogo';

/**
 * The Run (2026-12-25; `engine/runState.ts` has the rules), a mode of its own: build a squad of eight, walk three rounds, beat
 * a boss at the end of each. One thing a screen: the map, the night before a game, the game, the reward, a stop on the road.
 */
const TITLE = 'The Run';
const AXES = [['talent', 'Starpower'], ['offense', 'Offense'], ['defense', 'Defense'], ['spacing', 'Spacing'], ['fit', 'Fit']] as const;
const freshSeed = () => `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const top = () => window.scrollTo({ top: 0, behavior: 'smooth' });
interface NavLinks { onMenu?: () => void; onHowTo: () => void; onSettings: () => void }

const Five = ({ five }: { five: Lineup }) => (
  <div className="five-row">
    {STARTER_SLOTS.map((s) => (five[s] ? <PrimeMini key={s} span={five[s]!} pos={s} letters openable /> : <div key={s} />))}
  </div>
);
const Covered = () => (
  <div className="five-row rn-covered">
    {STARTER_SLOTS.map((s) => (
      <div key={s}>
        <b>{s}</b>
      </div>
    ))}
  </div>
);
/** A coach: his name, what he pays for, and what he is worth or costs. */
const Coach = ({ id, right }: { id: string; right?: ReactNode }) => (
  <div className="rn-coach">
    <div>
      <b>{coach(id).name}</b>
      <span>{coach(id).line}</span>
    </div>
    {right != null && <em>{right}</em>}
  </div>
);

/** The bar over every screen (2026-12-26, the user: "wzrok nie wie gdzie ma szukać"): what to do, the caps, the button. Beside it the side is a menu. */
function CapsBar({ eb, title, used, cap, tags, action, children }: { eb: string; title: ReactNode; used: number; cap: number; tags?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  const left = cap - used, over = left < -1e-9;
  return (
    <ClockBar
      stick
      eb={eb}
      title={title}
      capsK={over ? 'Over the cap' : 'Caps left'}
      caps={
        <>
          {fmtCaps(Math.abs(left))} <i>of {fmtCaps(cap)}</i>
        </>
      }
      full={cap > 0 ? used / cap : 0}
      tags={tags}
      action={action}
    >
      {children}
    </ClockBar>
  );
}

/** What your five is worth, axis by axis; with a rival, his number beside yours and a tick on the bar. */
function TeamStats({ five, rival }: { five: Lineup; rival?: RunRival }) {
  const mine = scoreLineup(five), his = rival && !hides(rival) ? scoreLineup(rival.five) : null, him = rival ? noThe(nameOf(rival)) : '';
  const row = (label: string, v: number, h?: number) => (
    <tr key={label} className={h === undefined || v === h ? undefined : v > h ? 'good' : 'weak'}>
      <td className="l">{label}</td>
      <td className="v">{v}</td>
      {h !== undefined && <td className="b">{h}</td>}
      <td>
        <div className="bar">
          <i style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
          {h !== undefined && <u style={{ left: `${Math.max(0, Math.min(100, h))}%` }} />}
        </div>
      </td>
    </tr>
  );
  return (
    <section className="rn-team">
      <H3 note={his ? `you · ${him}` : undefined}>Your team</H3>
      <table className="profile">
        <tbody>
          {row('Team rating', Math.round(mine.composite), his ? Math.round(his.composite) : undefined)}
          {AXES.map(([k, label]) => row(label, Math.round(mine[k]), his ? Math.round(his[k]) : undefined))}
        </tbody>
      </table>
    </section>
  );
}
/** What your men have done this run, a game on average. */
function Averages({ run }: { run: RunState }) {
  const all = averagesOf(run);
  if (!all.length) return null;
  return (
    <section>
      <H3 note="a game">Averages this run</H3>
      <table className="rn-avg">
        <thead>
          <tr>
            <th>Player</th>
            <th title="Games">G</th>
            <th title="Points">PTS</th>
            <th title="Rebounds">REB</th>
            <th title="Assists">AST</th>
          </tr>
        </thead>
        <tbody>
          {all.map((a) => (
            <tr key={a.name} className={nameTaken(run).includes(a.name) ? undefined : 'gone'}>
              <td>{a.name}</td>
              <td>{a.games}</td>
              <td>{a.pts.toFixed(1)}</td>
              <td>{a.reb.toFixed(1)}</td>
              <td>{a.ast.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Rival({ rival }: { rival: RunRival }) {
  const old = legendOf(rival), gm = old ? undefined : GMS[franchiseByName(rival.team)?.code ?? ''];
  const { bg, fg } = gm ? leagueColors(rival.team) : { bg: '#23262d', fg: '#f3eee1' };
  const catches = [rival.rule && RULE[rival.rule], rival.twist && !(rival.rule && old) && TWIST[rival.twist]].filter(Boolean) as { name: string; line: string }[];
  return (
    <section className={cx('rn-rival', catches.length > 0 && 'hard')} style={{ '--c': bg, '--k': bandInk(bg, fg) } as CSSProperties}>
      {catches.map((t) => (
        <p key={t.name} className="rn-twist">
          <b>{t.name}</b>
          <span>{t.line}</span>
        </p>
      ))}
      <header>
        {gm && <TeamLogo name={rival.team} size={56} />}
        <div>
          <h2>{nameOf(rival)}</h2>
          <p>{gm ? `${rival.team}. Wants ${LEAN_TEXT[gm.leans[0][0]].wants}.` : old ? old.name : 'Everybody you beat lost to it first.'}</p>
        </div>
        <dl>
          <dt>{old ? 'Worth' : 'His cap'}</dt>
          <dd>{fmtCaps(rival.cap)}</dd>
        </dl>
      </header>
      {hides(rival) ? <Covered /> : <Five five={rival.five} />}
    </section>
  );
}

export default function TheRun({ onBack }: { onBack?: () => void }) {
  const [run, setRun] = useState<RunState | null>(savedRun);
  const [seed, setSeed] = useState(freshSeed);
  const [dialog, setDialog] = useState<'howto' | 'settings' | null>(null);
  const links: NavLinks = { onMenu: onBack, onHowTo: () => setDialog('howto'), onSettings: () => setDialog('settings') };
  const keep = (r: RunState | null) => {
    saveRun(r);
    setRun(r);
  };
  const dialogs = dialog && (
    <div className="nt dlg-host">
      {dialog === 'howto' && <NightHowTo lead="The Run · eight men, three rounds, a boss at the end of each." rules={RULES} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <NightSettings onClose={() => setDialog(null)} />}
    </div>
  );
  return (
    <>
      {run ? (
        <Night run={run} onRun={keep} links={links} onNew={() => (setSeed(freshSeed()), keep(null), window.scrollTo(0, 0))} />
      ) : (
        <Start seed={seed} links={links} onPick={(s) => (keep(newRun(seed, s)), window.scrollTo(0, 0))} />
      )}
      {dialogs}
    </>
  );
}

const SPOT: Record<Position, string> = { PG: 'Point guard', SG: 'Shooting guard', SF: 'Small forward', PF: 'Power forward', C: 'Center' };
/** You build it yourself, everything face up: five starters under the cap, three for the bench, a coach. */
function Start({ seed, links, onPick }: { seed: string; links: NavLinks; onPick: (s: Squad) => void }) {
  const board = useMemo(() => boardAt(seed), [seed]), most = bestRun();
  const [five, setFive] = useState<Lineup>({});
  const [bench, setBench] = useState<PlayerSpan[]>([]);
  const [staff, setStaff] = useState<string | null>(null);
  const used = lineupShots(five), cap = RUN_CAP + unionCaps(staff ? [staff] : [], five), open = STARTER_SLOTS.find((s) => !five[s]);
  // What is still to do, in the order of the screen.
  const todo = !staff ? { id: 'rn-coach', short: 'Coach', long: 'Pick a coach' } : open ? { id: `rn-${open}`, short: SPOT[open], long: `Pick a ${SPOT[open].toLowerCase()}` } : bench.length < BENCH ? { id: 'rn-bench', short: 'Bench', long: `Pick ${BENCH - bench.length} more for the bench` } : null;
  const over = cap - used < -1e-9;
  const go = () => !todo && !over && onPick({ coach: staff!, five, bench });
  const mine5 = [...list(five), ...bench];
  const worth = (id: string) => coach(id).points?.({ five, bench, cap: RUN_CAP }) ?? 0;
  const said = (p?: PlayerSpan) => p && (
    <p className="rn-said">
      <b>{p.playerName}</b> {p.spanLabel}
      {duosOf(mine5).filter((d) => d.includes(p)).map(([a, b]) => (
        <em key={a.id + b.id}>Played with {(a === p ? b : a).playerName}</em>
      ))}
      <span>
        {REPORT.map(({ key, grade }) => (
          <i key={key}>
            {key} <b>{grade(p)}</b>
          </i>
        ))}
      </span>
    </p>
  );
  return (
    <NightGame
      className="d5 rn sidemenu"
      aside={
        <>
          <Mast title={TITLE} sub="Three rounds, three bosses" />
          <Actions links={links} />
          {most > 0 && (
            <section>
              <Kv k="Most wins" v={most} />
            </section>
          )}
        </>
      }
    >
      <section className="rn-head">
        <h2>Build your squad</h2>
        <p>Five starters under {RUN_CAP} caps, three men for the bench, one coach. Old teammates are worth 2 points a game each pair.</p>
      </section>
      <CapsBar
        eb={todo ? `Step ${1 + (staff ? 1 : 0) + list(five).length} of 7` : 'All set'}
        title={todo?.long ?? (over ? 'Over the cap' : 'Your squad is in')}
        used={used}
        cap={cap}
        action={
          <Btn kind={todo || over ? 'off' : 'go'} disabled={Boolean(todo) || over} onClick={go}>
            Start the run
          </Btn>
        }
      />
      <section id="rn-coach">
        <H3 note="one of three">Your coach</H3>
        <div className="rn-list three" role="radiogroup" aria-label="Your coach">
          {board.coaches.map((id) => (
            <button key={id} type="button" role="radio" aria-checked={staff === id} className={cx(staff === id && 'on')} onClick={() => (buzz(8), setStaff(id))}>
              <Coach id={id} right={worth(id) > 0 ? `+${worth(id)}` : undefined} />
            </button>
          ))}
        </div>
      </section>
      {STARTER_SLOTS.map((s) => {
        const room = roomFor(board, five, s, staff ? [staff] : []);
        return (
          <section key={s} id={`rn-${s}`}>
            <H3 note={five[s] ? undefined : `up to ${fmtCaps(room)} caps`}>{SPOT[s]}</H3>
            <div className="five-row">
              {board.at[s].map((p) => {
                const mine = five[s] === p, can = fitsAt(board, five, s, p, staff ? [staff] : []);
                return <Man key={p.id} span={p} pos={s} tag={!mine && mine5.some((q) => mates(p, q)) ? 'Duo' : undefined} state={mine ? 'held' : can ? null : 'no'} onClick={mine || can ? () => (buzz(8), setFive({ ...five, [s]: mine ? undefined : p })) : undefined} />;
              })}
            </div>
            {said(five[s])}
          </section>
        );
      })}
      <section id="rn-bench">
        <H3 note={`${bench.length} of ${BENCH} · free of caps`}>The bench</H3>
        <div className="five-row rn-six">
          {board.bench.map((p) => {
            const mine = bench.includes(p);
            return <Man key={p.id} span={p} pos={p.primaryPosition} tag={!mine && mine5.some((q) => mates(p, q)) ? 'Duo' : undefined} state={mine ? 'held' : bench.length < BENCH ? null : 'no'} onClick={mine || bench.length < BENCH ? () => (buzz(8), setBench(mine ? bench.filter((q) => q !== p) : [...bench, p])) : undefined} />;
          })}
        </div>
      </section>
      {!open && <TeamStats five={five} />}
      <PhoneDock tabs={[...(staff ? [{ label: 'Coach', onClick: () => scrollToSection('rn-coach') }] : []), todo ? { label: todo.short, go: true, onClick: () => scrollToSection(todo.id) } : { label: '▶ Start the run', go: true, onClick: go }]} />
    </NightGame>
  );
}

function Night({ run, onRun, onNew, links }: { run: RunState; onRun: (r: RunState) => void; onNew: () => void; links: NavLinks }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [play, setPlay] = useState<PlayId | null>(null);
  /** The quarter you just called is on. */
  const [watching, setWatching] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [all, setAll] = useState(false);
  const [hired, setHired] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [rivals, setRivals] = useState<Record<string, RunRival>>({});
  const next = run.next, last = run.last, hand = run.hand, wins = winsOf(run), door = run.door?.[0];
  const map = useMemo(() => mapAt(run.seed, run.round), [run.seed, run.round]);
  const go = (r: RunState) => {
    setChosen(null);
    setHeld(null);
    setPlay(null);
    setAll(false);
    setHired(null);
    onRun(r);
  };
  const where = `${run.phase}|${run.round}|${run.step}|${run.games.length}|${hand ? `${hand.i}${hand.slot ?? ''}${hand.man ?? ''}${hand.n}${hand.taken}` : ''}|${door?.span.id ?? ''}|${run.tonight?.length ?? ''}${run.closer ?? ''}${watching ? (reveal ? 'both' : 'on') : ''}`;
  useStepScroll(where);
  useEffect(() => {
    if (window.innerWidth <= 600) window.scrollTo(0, 0);
  }, [where]);

  // Both calls stay on the table long enough to read; then the quarter starts by itself.
  useEffect(() => {
    if (!reveal) return;
    const t = window.setTimeout(() => setReveal(false), 3600);
    return () => window.clearTimeout(t);
  }, [reveal]);
  // Tonight, from the tip-off: what was called, how it stands, what he calls next.
  const night = useMemo(() => (run.phase === 'ready' && next && run.tonight ? nightOf(run) : null), [run, next]);
  // Whoever you can reach drafts while you look at the map.
  const names = nameTaken(run).join('|');
  useEffect(() => {
    if (run.phase !== 'map') return;
    let on = true;
    setRivals({});
    void (async () => {
      for (const p of reachable(map, run.step, run.lane)) {
        if (!on || !isGame(p)) continue;
        const r = await draftSoon(rivalOf(run.seed, p, RUN_CAP, names.split('|')));
        if (on) setRivals((x) => ({ ...x, [`${p.step}:${p.lane}`]: r }));
      }
    })();
    return () => {
      on = false;
    };
  }, [run.phase, run.seed, run.round, run.step, run.lane, names, map]);

  /* ------------------------------ the game ------------------------------ */
  if (night?.live && next && (watching || night.at === 5)) {
    const live = night.live, { final } = live, him = nameOf(next), won = beaten(next, final[0], final[1]), over = night.at === 5, now = night.called[night.called.length - 1];
    const best = bestCall(night), after = over ? afterGame(run, final[0], final[1], `${playTitle(best.mine)} ${best.score[0]}–${best.score[1]}`, linesOf(live)) : null;
    const finish = () => (setWatching(false), go(after!.phase === 'over' ? { ...after!, best: keepBest(winsOf(after!)) } : after!));
    const bench = () => (setWatching(false), go({ ...run, five: standing(run, run.five, night.out) }));
    const ball = now.quarter === 4 ? night.finishers.find((f) => f.span.id === run.closer)! : null, two = night.finishers.find((f) => f.doubled);
    const mine = ball ? `The ball to ${brief(ball.span)}` : playTitle(now.mine), hisCall = ball ? `Two men on ${brief(two!.span)}` : callTitle(now.his), his = CALL[now.his.id].name.toLowerCase();
    if (watching && reveal) {
      const tone = ball ? (ball.doubled ? 'dn' : 'up') : now.net > 0 ? 'up' : now.net < 0 ? 'dn' : 'even';
      const line = ball ? (ball.doubled ? 'He knew where it was going.' : ball.odds ? 'He guessed wrong. Your man has only one to beat.' : 'Nobody expected him.')
        : now.dice !== undefined ? (now.dice ? 'They fell for it.' : 'Nobody was fooled.')
        : now.mine.id === 'time' ? 'You took his call off the board.'
        : now.mine.fit > 0 ? 'You read him.' : now.mine.fit < 0 ? 'You walked into it.' : 'Neither call beats the other. The men decide.';
      return (
        <NightGame className="d5" aside={<Mast title={TITLE} sub={ball ? 'The last two minutes' : `The ${QUARTER[now.quarter]}`} />}>
          <Reveal mine={mine} his={hisCall} rival={next} tone={tone} verdict={ball ? (ball.doubled ? 'Covered' : 'Open') : signed(now.net)} line={now.all ? `${line} All in.` : line} />
          <div className="rn-back">
            <Btn onClick={() => setReveal(false)}>Watch it</Btn>
          </div>
        </NightGame>
      );
    }
    return (
      <LiveGameNight
        key={`${run.tonight!.length}${run.closer ?? ''}`}
        game={live}
        variant="d5"
        sides={{ names: ['You', him], short: ['You', noThe(him)], codes: ['YOU', codeOf(next)], you: 0 }}
        mast={{ title: TITLE, sub: over ? `Final · round ${run.round} of ${ROUNDS}` : `You vs ${him}`, liveSub: next.twist === 'cover' ? `Live · win by ${COVER} or more` : `Live · you vs ${him}` }}
        part={{ from: now.from, over, eb: `End of the ${QUARTER[now.quarter]}`, title: `You ${final[0]}, ${noThe(him)} ${final[1]}`, line: night.at === 4 ? 'Two minutes left, and it is close.' : `${mine} against ${his}: ${now.score[0]}–${now.score[1]} in the quarter.` }}
        autoStart={watching}
        autoPlay={watching}
        links={links}
        asideExtra={
          <section>
            <H3>{now.quarter === 4 ? 'The last call' : `Q${now.quarter + 1}, the calls`}</H3>
            <Kv k="You" v={mine} />
            <Kv k="He" v={hisCall} />
          </section>
        }
        done={over ? <Btn onClick={finish}>{after!.phase === 'reward' ? 'Take your reward' : after!.won ? 'You did it' : !won && run.lives ? 'Use your second chance' : 'See your run'}</Btn> : <Btn onClick={bench}>{night.at === 4 ? 'Make the last call' : `Call the ${QUARTER[night.at]}`}</Btn>}
      />
    );
  }

  const used = lineupShots(run.five), cap = capTonight(run), left = cap - used;
  /** The side: a menu, and what you look up now and then. */
  const side = (more?: ReactNode) => (
    <>
      <Mast title={TITLE} sub={`Round ${run.round} of ${ROUNDS} · ${wins} ${wins === 1 ? 'win' : 'wins'}`} />
      <Actions links={links} />
      {(run.lives > 0 || run.redraws > 0) && (
        <section>
          <H3>In your pocket</H3>
          {run.lives > 0 && <Kv k={run.lives > 1 ? 'Second chances' : 'Second chance'} v={run.lives} />}
          {run.redraws > 0 && <Kv k={run.redraws > 1 ? 'Extra draws' : 'Extra draw'} v={run.redraws} />}
        </section>
      )}
      {more}
      <section>
        <H3 note={`${run.staff.length} of ${CHAIRS}`}>Your staff</H3>
        {run.staff.map((id) => (
          <Coach key={id} id={id} />
        ))}
      </section>
    </>
  );
  const bar = (title: ReactNode, o: { eb?: string; action?: ReactNode; foot?: ReactNode } = {}) => (
    <CapsBar eb={o.eb ?? `Round ${run.round} of ${ROUNDS}`} title={title} used={used} cap={cap} tags={run.bet && <em>The bet is on</em>} action={o.action}>
      {o.foot}
    </CapsBar>
  );
  const benched = run.men.filter((m) => !list(run.five).includes(m.span));
  const legsOf = (p: PlayerSpan) => night?.legs[p.playerName] ?? run.men.find((m) => m.span === p)?.legs ?? 100;
  const pointsOf = (p: PlayerSpan) => {
    const g = night?.live, l = g?.box[0][g.labels[0][g.players[0].findIndex((q) => q.id === p.id)]];
    return !l ? undefined : l.pf >= 6 ? '6 fouls' : `${l.pts} pts`;
  };
  /** The eight: five on the floor, three beside it. `pickUp` makes them movable. */
  const squad = (title: string, note: ReactNode, on?: (p: PlayerSpan, slot?: Position) => void, state?: (p: PlayerSpan, slot?: Position) => 'held' | 'can' | 'no' | null, strict = false) => (
    <section id="rn-five">
      <H3 note={note}>{title}</H3>
      <div className="five-row">
        {STARTER_SLOTS.map((s) => (
          <Man key={run.five[s]!.id} span={run.five[s]!} pos={s} legs={legsOf(run.five[s]!)} points={pointsOf(run.five[s]!)} state={state?.(run.five[s]!, s)} strict={strict} onClick={on && (() => on(run.five[s]!, s))} />
        ))}
      </div>
      <div className="five-row rn-row2">
        {benched.map(({ span }) => (
          <Man key={span.id} span={span} pos={span.primaryPosition} legs={legsOf(span)} points={pointsOf(span)} state={state?.(span)} strict={strict} onClick={on && (() => on(span))} />
        ))}
        <span className="rn-row2-l">Bench</span>
      </div>
    </section>
  );
  const staff = (
    <section className="rn-staff">
      <H3 note={`${run.staff.length} of ${CHAIRS}`}>Your staff</H3>
      {run.staff.map((id) => (
        <Coach key={id} id={id} />
      ))}
    </section>
  );
  const staffPick = (into: string, note: string, take: (out?: string) => void, back: () => void) => (
    <section id="rn-pick">
      <H3 note={note}>{coach(into).name} needs a chair</H3>
      <div className="rn-list">
        {run.staff.map((id) => (
          <button key={id} type="button" onClick={() => take(id)}>
            <Coach id={id} right="Let him go" />
          </button>
        ))}
      </div>
      <div className="rn-back">
        <Btn kind="line" onClick={back}>
          Back
        </Btn>
      </div>
    </section>
  );

  /* ------------------------------ the end ------------------------------ */
  if (run.phase === 'over') {
    const end = run.games[run.games.length - 1], head = run.won ? 'Three for three' : `${nameOf(end)} ended it`, mine = scoreLineup(run.five);
    const poster: PosterData = {
      mode: TITLE,
      date: new Date(),
      won: run.won || undefined,
      big: { over: TITLE, value: String(wins), under: wins === 1 ? 'win' : 'wins' },
      eb: 'Final',
      head,
      line: run.won ? 'Three rounds, three bosses, the Machine last.' : `${end.you}–${end.them} in round ${run.round} of ${ROUNDS}.`,
      five: STARTER_SLOTS.map((s) => ({ span: run.five[s]!, num: Math.round(run.five[s]!.fga * 10) / 10 })),
      unit: 'caps',
      hidden: false,
      prof: AXES.map(([k, label]) => ({ label, value: Math.round(mine[k]) })),
      strip: [['Round', `${run.round} of ${ROUNDS}`], ['Most wins', bestRun()], ['Your five', mine.composite], ['Cap', fmtCaps(run.cap)]],
      foot: 'Eight men, three rounds, a boss at the end of each.',
    };
    return (
      <NightGame className="d5 rn sidemenu" aside={side()} overlay={share ? <ShareNight d={poster} fileName="The Run" onClose={() => setShare(false)} /> : undefined}>
        <section className={cx('rn-end', run.won && 'all')}>
          <b>{wins}</b>
          <div>
            <small>{wins === 1 ? 'win' : 'wins'}</small>
            <h2>{head}</h2>
            <p>
              {end.you}–{end.them}
              {end.twist === 'cover' && !end.won && end.you > end.them && ` · needed ${COVER}`}
              {run.best && wins > 0 && <em>Your best run</em>}
            </p>
          </div>
        </section>
        <div className="rn-back rn-desk">
          <Btn onClick={onNew}>New run</Btn>
          <Btn kind="line" onClick={() => setShare(true)}>
            Share
          </Btn>
        </div>
        {squad('The squad you ended with', `${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`)}
        <div className="rn-two">
          <TeamStats five={run.five} />
          <Averages run={run} />
        </div>
        <section>
          <H3>How it went</H3>
          <table className="rn-games">
            <tbody>
              {run.games.map((g, i) => (
                <tr key={i} className={g.won ? undefined : 'l'}>
                  <td>{g.round}</td>
                  <td>
                    <b>{nameOf(g)}</b>
                    <small>{[g.rule && RULE[g.rule].name, g.twist && !(g.rule && g.twist === 'legends') && TWIST[g.twist].name, g.note, g.took && `took ${g.took}`].filter(Boolean).join(' · ')}</small>
                  </td>
                  <td>
                    {g.you}–{g.them}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <PhoneDock tabs={[{ label: 'Share', onClick: () => setShare(true) }, { label: '▶ New run', go: true, onClick: onNew }]} />
      </NightGame>
    );
  }

  /* ------------------------------ someone at the door ------------------------------ */
  if (door) {
    const p = door.span, out = run.men.find((m) => m.span.id === chosen)?.span;
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar('Who makes room?')}
        <section className="rn-door">
          <PrimeCard span={p} />
          <div>
            <h2>{p.playerName} is at the door</h2>
            <p>You have eight already. Tap the man who leaves, or send {brief(p)} away.</p>
            {out && <Btn onClick={() => go(atDoor(run, out.playerName))}>{`${brief(p)} in, ${brief(out)} out`}</Btn>}
            <Btn kind="line" onClick={() => go(atDoor(run, null))}>
              Keep your eight
            </Btn>
          </div>
        </section>
        {squad('Your eight', 'tap one', (m) => (buzz(8), setChosen(m.id)), (m) => (m.id === chosen ? 'held' : mayGoFor(run, p, m.playerName) ? null : 'no'), true)}
        {out && <PhoneDock tabs={[{ label: 'Keep your eight', onClick: () => go(atDoor(run, null)) }, { label: `${brief(out)} out`, go: true, onClick: () => go(atDoor(run, out.playerName)) }]} />}
      </NightGame>
    );
  }

  /* ------------------------------ the map ------------------------------ */
  if (run.phase === 'map') {
    const can = reachable(map, run.step, run.lane), at = map.find((p) => `${p.step}:${p.lane}` === picked) ?? can[0], open = can.includes(at), rival = open ? rivals[`${at.step}:${at.lane}`] : undefined;
    const enter = () => (!isGame(at) || rival) && (setPicked(null), go(goTo(run, at, rival)));
    const label = isGame(at) ? `Play ${rival ? nameOf(rival).replace(/^The /, 'the ') : placeTitle(at).replace(/^The /, 'the ')}` : at.kind === 'market' ? 'Go to the market' : at.kind === 'camp' ? 'Go to camp' : 'See what it is';
    const idle = isGame(at) && !rival;
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar('Where to?')}
        <section>
          <RunMap map={map} step={run.step} lane={run.lane} walked={run.walked ?? []} picked={at} onPick={(p) => (buzz(8), setPicked(`${p.step}:${p.lane}`))} />
        </section>
        <section className="rn-place">
          <div className="rn-place-h">
            <div>
              <h2>{PLACE[at.kind].name}{isGame(at) && !rival && at.kind !== 'boss' ? `: ${placeTitle(at)}` : ''}</h2>
              <p>{PLACE[at.kind].line}</p>
            </div>
            {open && (
              <Btn kind={idle ? 'off' : 'go'} disabled={idle} onClick={enter}>
                {idle ? 'He is still drafting…' : label}
              </Btn>
            )}
          </div>
          {rival ? (
            <Rival rival={rival} />
          ) : (
            isGame(at) && (at.rule || at.twist) && (
              <div className="rn-rival hard">
                {[at.rule && RULE[at.rule], at.twist && !at.rule && TWIST[at.twist]].filter(Boolean).map((t) => (
                  <p key={(t as { name: string }).name} className="rn-twist">
                    <b>{(t as { name: string }).name}</b>
                    <span>{(t as { line: string }).line}</span>
                  </p>
                ))}
              </div>
            )
          )}
        </section>
        {squad('Your squad', `${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`)}
        <div className="rn-two">
          <TeamStats five={run.five} rival={rival} />
          <Averages run={run} />
        </div>
        {staff}
        <PhoneDock tabs={[{ label: 'Your squad', onClick: () => scrollToSection('rn-five') }, open ? { label: idle ? 'Drafting…' : `▶ ${isGame(at) ? 'Play' : 'Go'}`, go: true, onClick: enter } : { label: 'The map', go: true, onClick: top }]} />
      </NightGame>
    );
  }

  /* ------------------------------ before the game ------------------------------ */
  if (run.phase === 'ready') {
    if (!next) return null;
    // Whoever still can play might not fit under tonight's cap: then the cap waits.
    const out = night?.out ?? [], broke = out.length > 0 && cheapest(run.men.filter((m) => !out.includes(m.span.playerName))) > cap + 1e-9;
    const over = left < -1e-9 && !broke, edges = edgesOf(run), lost = run.games.length > 0 && !run.games[run.games.length - 1].won, at = night?.at ?? -1, iron = Boolean(night) && has(run, 'iron');
    const ready = !over && (!night || Boolean(play || chosen)), quarter = night ? QUARTER[at] : '';
    const tip = () => {
      if (!ready) return;
      if (!night) return go({ ...run, tonight: [] });
      setWatching(true);
      setReveal(true);
      go(at === 4 ? { ...run, closer: chosen! } : { ...run, tonight: [...run.tonight!, { play: play!, five: run.five, ...(all ? { all } : {}) }] });
    };
    const slotOf = (p: PlayerSpan) => STARTER_SLOTS.find((s) => run.five[s] === p);
    /** What happens when the man you hold meets `p`: they change places, if both can play there. */
    const swap = (p: PlayerSpan): RunState | null => {
      if (!held || p.playerName === held) return null;
      const mine = run.men.find((m) => m.span.playerName === held)!.span, a = slotOf(mine), b = slotOf(p);
      if (out.includes(p.playerName) || (iron && !(a && b))) return null;
      return b ? place(run, held, b) : a ? place(run, p.playerName, a) : null;
    };
    const tap = (p: PlayerSpan) => {
      buzz(8);
      const done = swap(p);
      if (out.includes(p.playerName)) return;
      if (!done) return setHeld(held === p.playerName ? null : p.playerName);
      setHeld(null);
      onRun(done);
    };
    const mine = held ? run.men.find((m) => m.span.playerName === held)!.span : null;
    const spots = mine ? STARTER_SLOTS.filter((s) => canPlay(mine, s)).join(', ') : '';
    const label = over ? `${fmtCaps(-left)} over the cap` : !night ? 'Tip-off' : at === 4 ? (chosen ? 'Give him the ball' : 'Pick a man') : play ? `Play the ${quarter}` : 'Pick a play';
    const men = (
      <>
        {squad(night ? 'On the floor' : 'Who starts', `${fmtCaps(used)} / ${fmtCaps(cap)} caps`, tap, (p) => (out.includes(p.playerName) ? 'no' : p.playerName === held ? 'held' : held ? (swap(p) ? 'can' : 'no') : null))}
        <p className={cx('rn-tip', over && 'bad')} role="status">
          {mine ? `${mine.playerName} plays ${spots}. Tap the man he changes places with.` : over ? `This five costs ${fmtCaps(-left)} caps too many. Put someone cheaper in.` : iron ? 'The Iron Man lets nobody off the bench.' : 'Tap a man, then the one he changes places with. The bar is his energy: under 50 he costs you points.'}
        </p>
      </>
    );
    const extra = edges.length > 0 && (
      <section>
        <H3 note="points in tonight’s game">What else counts</H3>
        <div className="rn-edges">
          {edges.map((e) => (
            <span key={e.label} className={e.points < 0 ? 'bad' : undefined}>
              <b>{signed(e.points)}</b> {e.label}
            </span>
          ))}
        </div>
      </section>
    );
    const go2 = { label: over ? 'Over the cap' : ready ? `▶ ${!night ? 'Tip-off' : at === 4 ? 'Play it out' : `Play Q${at + 1}`}` : at === 4 ? 'Who?' : 'Your play', go: true, onClick: over ? () => scrollToSection('rn-five') : ready ? tip : () => scrollToSection('rn-pick') };
    const action = (
      <Btn kind={ready ? 'go' : 'off'} disabled={!ready} onClick={tip}>
        {label}
      </Btn>
    );
    if (night)
      return (
        <NightGame
          className="d5 rn sidemenu"
          aside={side(
            night.called.length > 0 && (
              <section>
                <H3 note="you · him">So far</H3>
                {night.called.map((c) => (
                  <div key={c.quarter} className="rn-far">
                    <span>
                      <b>Q{c.quarter + 1}</b> {playTitle(c.mine)}
                      <small>{callTitle(c.his)}</small>
                    </span>
                    <em className={c.score[0] > c.score[1] ? 'up' : c.score[0] < c.score[1] ? 'dn' : undefined}>
                      {c.score[0]}–{c.score[1]}
                    </em>
                  </div>
                ))}
              </section>
            ),
          )}
        >
          <NightBar night={night} rival={next} title={at === 4 ? 'Who gets the ball?' : 'Your play'} eb={at === 4 ? 'The last two minutes' : `The ${quarter}`} action={action} />
          {at === 4 ? <LastCall night={night} picked={chosen} onPick={setChosen} /> : <Calls night={night} rival={next} picked={play} all={all} onPick={setPlay} onAll={() => setAll(!all)} />}
          {at < 4 && men}
          {at < 4 && (
            <section>
              <H3>His five</H3>
              <Five five={next.five} />
            </section>
          )}
          {extra}
          <PhoneDock tabs={[...(at < 4 ? [{ label: 'Your men', onClick: () => scrollToSection('rn-five') }] : [{ label: 'Score', onClick: top }]), go2]} />
        </NightGame>
      );
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar(lost ? 'Once more' : 'Before the tip-off', {
          action,
          foot: lost && `He beat you ${run.games[run.games.length - 1].them}–${run.games[run.games.length - 1].you}. This is your second chance.`,
        })}
        <Rival rival={next} />
        <HisBook book={bookOf(run)} run={run} />
        {men}
        <TeamStats five={run.five} rival={next} />
        {extra}
        <PhoneDock tabs={[{ label: 'Rival', onClick: top }, { label: 'Your five', onClick: () => scrollToSection('rn-five') }, go2]} />
      </NightGame>
    );
  }

  /** A row of cards you may take one of. */
  const cards = (l: PlayerSpan[], tag?: (p: PlayerSpan) => string | undefined) => (
    <div className={cx('hand', l.length > 4 && 'n5')} style={{ '--n': Math.max(4, l.length) } as CSSProperties}>
      {l.map((p) => (
        <div key={p.id} className="hand-c">
          <div className="hand-f">{card(p, tag?.(p))}</div>
          {friend(p)}
        </div>
      ))}
    </div>
  );
  /** Who of your eight he really played with. */
  const friend = (p: PlayerSpan) => {
    const m = run.men.find(({ span }) => mates(span, p))?.span;
    return m && <span className="rn-friend">Played with {brief(m)}</span>;
  };
  const card = (p: PlayerSpan, gone?: string) => (
    <PrimeCard span={p} cls={gone ? 'dim over' : chosen === p.id ? 'chosen' : undefined} over={gone} onClick={gone ? undefined : () => (buzz(8), setChosen(chosen === p.id ? null : p.id))} title={gone ?? `Pick ${p.playerName}`} />
  );
  const years = (title: string, back: () => void, pick: (p: PlayerSpan) => void) => {
    const man = run.men.find((m) => m.span.playerName === hand?.man)?.span, all = man ? yearsOf(man) : [], one = all.find((p) => p.id === chosen);
    return (
      <>
        {!man && squad(title, 'whose?', (p) => (buzz(8), go({ ...run, hand: { i: hand?.i ?? -1, n: 0, taken: 0, man: p.playerName } })), (p) => (yearsOf(p).length ? null : 'no'), true)}
        {man && (
          <section id="rn-pick">
            <H3 note={`now ${man.spanLabel}, PRIME ${primeOf(man)}`}>{man.playerName}, another year</H3>
            {cards(all)}
          </section>
        )}
        {one && man && (
          <div className="d5-confirm" role="status">
            <p>
              {man.spanLabel} becomes {one.spanLabel}: <b>{signed(one.fga - man.fga)}</b> caps
            </p>
            <Btn onClick={() => pick(one)}>Make the switch</Btn>
          </div>
        )}
        <div className="rn-back">
          <Btn kind="line" onClick={man ? () => go({ ...run, hand: { i: hand!.i, n: 0, taken: 0 } }) : back}>
            Back
          </Btn>
        </div>
        {one && <PhoneDock tabs={[{ label: 'Back', onClick: () => setChosen(null) }, { label: 'Make the switch', go: true, onClick: () => pick(one) }]} />}
      </>
    );
  };

  /** Your plays, or plays you could learn, to choose one of. */
  const plays = (title: string, note: string, all: PlayId[], pick: (p: PlayId) => void, back?: () => void) => (
    <section id="rn-pick">
      <H3 note={note}>{title}</H3>
      <div className="rn-list">
        {all.map((p) => (
          <button key={p} type="button" onClick={() => (buzz(8), pick(p))}>
            <div className="rn-coach">
              <div>
                <b>{PLAY[p].name}</b>
                <span>{PLAY[p].line}</span>
                {PLAYS[p].strong.length > 0 && <span className="rn-for">+2 against: {PLAYS[p].strong.map((c) => CALL[c].name.toLowerCase()).join(', ')}</span>}
              </div>
            </div>
          </button>
        ))}
      </div>
      {back && (
        <div className="rn-back">
          <Btn kind="line" onClick={back}>
            Back
          </Btn>
        </div>
      )}
    </section>
  );

  /* ------------------------------ the market ------------------------------ */
  if (run.phase === 'market' && run.stock) {
    const sold = run.sold ?? [], man = run.stock.men.find((p) => p.id === chosen && !sold.includes(p.id)), leave = () => go(onward(run));
    const buy = (id: string, out?: string) => go({ ...paid(hire(run, id, out), coach(id).cost), sold: [...sold, id] });
    if (hired) return <NightGame className="d5 rn sidemenu" aside={side()}>{bar('The market')}{staffPick(hired, `costs ${capsWord(coach(hired).cost)}`, (out) => buy(hired, out), () => setHired(null))}</NightGame>;
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar('The market', { action: <Btn onClick={leave}>Leave</Btn>, foot: 'Everything here is paid out of your cap, for the rest of the run.' })}
        <section>
          <H3 note={`${run.staff.length} of ${CHAIRS} chairs taken`}>Coaches</H3>
          <div className="rn-list">
            {run.stock.coaches.map((id) => {
              const c = coach(id), done = sold.includes(id), poor = !canPay(run, c.cost);
              return (
                <button key={id} type="button" disabled={done || poor} onClick={() => (buzz(8), run.staff.length < CHAIRS ? buy(id) : setHired(id))}>
                  <Coach id={id} right={done ? 'Hired' : poor ? 'Too expensive' : `Hire for ${capsWord(c.cost)}`} />
                </button>
              );
            })}
          </div>
        </section>
        <section id="rn-pick">
          <H3 note={`${capsWord(FEE)} to sign one`}>Players</H3>
          {cards(run.stock.men, (p) => (sold.includes(p.id) ? 'Signed' : canPay(run, FEE) ? undefined : 'No caps left'))}
          {man && (
            <div className="d5-confirm" role="status">
              <p>
                {man.playerName} joins your eight for <b>{FEE}</b> cap
              </p>
              <Btn onClick={() => go(knock(run, man, 'market'))}>Sign {brief(man)}</Btn>
            </div>
          )}
        </section>
        {squad('Your squad', `${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`)}
        {staff}
        <PhoneDock tabs={[{ label: 'Your squad', onClick: () => scrollToSection('rn-five') }, man ? { label: `Sign ${brief(man)}`, go: true, onClick: () => go(knock(run, man, 'market')) } : { label: '▶ Leave', go: true, onClick: leave }]} />
      </NightGame>
    );
  }

  /* ------------------------------ the camp ------------------------------ */
  if (run.phase === 'camp') {
    const tired = run.men.filter((m) => m.legs < 100).length;
    if (hand && hand.i === -2)
      return (
        <NightGame className="d5 rn sidemenu" aside={side()}>
          {bar('Camp')}
          {plays('Which play do you drill?', 'worth 1 more from now on', run.book, (p) => go(onward(drill(run, p))), () => go({ ...run, hand: undefined }))}
        </NightGame>
      );
    if (hand) return <NightGame className="d5 rn sidemenu" aside={side()}>{bar('Camp')}{years('The film room', () => go({ ...run, hand: undefined }), (p) => go(onward(trade(run, p.playerName, p))))}</NightGame>;
    const picks: [string, string, string, () => void][] = [
      ['Zzz', 'Rest', tired ? `Everybody back to 100 energy. ${tired} of your men are short of it.` : 'Everybody is fresh already.', () => go(onward(rested(run)))],
      ['’97', 'Film room', 'One of your men goes back to another season of his career.', () => go({ ...run, hand: { i: -1, n: 0, taken: 0 } })],
      ['+1', 'Drill a play', 'One of your plays is worth 1 more for the rest of the run.', () => go({ ...run, hand: { i: -2, n: 0, taken: 0 } })],
    ];
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar('Camp', { foot: 'There is time for one thing.' })}
        <div className="rn-rw">
          {picks.map(([sign, name, line, on]) => (
            <button key={name} type="button" onClick={() => (buzz(8), on())}>
              <i aria-hidden>{sign}</i>
              <div>
                <b>{name}</b>
                <span>{line}</span>
              </div>
            </button>
          ))}
        </div>
        {squad('Your squad', `${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`)}
      </NightGame>
    );
  }

  /* ------------------------------ something happens ------------------------------ */
  if (run.phase === 'event') {
    const e = eventOf(run), yes = () => go(onward((e.joins ?? []).reduce((r, p) => knock(r, p, 'event'), e.go(run)))), no = () => go(onward(run));
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar('On the road')}
        <section className="rn-event">
          <div>
            <h2>{e.title}</h2>
            <p>{e.line}</p>
            <div className="rn-event-b">
              <Btn kind={e.can ? 'go' : 'off'} disabled={!e.can} onClick={yes}>
                {e.can ? e.yes : 'You can’t afford it'}
              </Btn>
              <Btn kind="line" onClick={no}>
                Walk on
              </Btn>
            </div>
          </div>
          {e.men && (
            <div className="rn-event-m">
              {e.men.map((p) => (
                <PrimeCard key={p.id} span={p} />
              ))}
            </div>
          )}
        </section>
        {squad('Your squad', `${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`)}
      </NightGame>
    );
  }
  if (!last) return null;

  /* ------------------------------ the reward ------------------------------ */
  const g = run.games[run.games.length - 1], here = placeOf(run), shelf = shelfOf(run), reward = hand && shelf[hand.i], onto = (r: RunState) => go(onward(r));
  const back = () => go({ ...run, hand: undefined });
  const open = (r: Reward, i: number) => {
    buzz(8);
    return dealt(r) || r.kind === 'coach' || r.kind === 'play' ? go({ ...run, hand: { i, n: 0, taken: 0 } }) : onto(wrote(takePerk(run, r), rewardText(r, run).title.toLowerCase()));
  };
  if (!reward || !hand)
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        <section className="rn-won">
          <b>{wins}</b>
          <div>
            <small>{wins === 1 ? 'win' : 'wins'}</small>
            <h2>You beat {nameOf(last).replace(/^The /, 'the ')}</h2>
            <p>
              {g.you}–{g.them} · {g.note}
            </p>
          </div>
        </section>
        {bar(here?.kind === 'game' ? 'Pick your reward' : 'From the top shelf', { eb: here?.kind === 'boss' ? `Round ${run.round} is yours` : undefined })}
        <section id="rn-pick">
          <div className={cx('rn-rw', shelf.length > 3 && 'four')}>
            {shelf.map((r, i) => {
              const t = rewardText(r, run);
              return (
                <button key={i} type="button" className={cx(TOP.has(r.kind) && 'top')} onClick={() => open(r, i)}>
                  <i aria-hidden>{t.sign}</i>
                  <div>
                    <b>{t.title}</b>
                    <span>{t.line}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
        {squad('Your squad', `${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`)}
        <div className="rn-two">
          <TeamStats five={run.five} />
          <Averages run={run} />
        </div>
        <PhoneDock tabs={[{ label: 'Reward', on: true, onClick: top }, { label: 'Your squad', onClick: () => scrollToSection('rn-five') }]} />
      </NightGame>
    );

  const text = rewardText(reward, run), raid = reward.kind === 'raid' || reward.kind === 'raid2';
  if (reward.kind === 'play')
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar(text.title, { eb: 'Your reward' })}
        {plays('A new play', 'one goes into your book', playsFor(run), (p) => onto(wrote(learn(run, p), PLAY[p].name)), back)}
      </NightGame>
    );
  if (reward.kind === 'mate' && !hand.man)
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar(text.title, { eb: 'Your reward' })}
        {squad('Whose old teammate?', 'tap one', (p) => (buzz(8), go({ ...run, hand: { ...hand, man: p.playerName } })), (p) => (oldMates(run, p).length ? null : 'no'), true)}
        <div className="rn-back">
          <Btn kind="line" onClick={back}>
            Back
          </Btn>
        </div>
      </NightGame>
    );
  if (reward.kind === 'coach') {
    const take = (id: string, out?: string) => onto(wrote(hire(run, id, out), coach(id).name));
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar(text.title, { eb: 'Your reward' })}
        {hired ? (
          staffPick(hired, 'who goes?', (out) => take(hired, out), () => setHired(null))
        ) : (
          <section id="rn-pick">
            <H3 note="one of them, for free">Looking for work</H3>
            <div className="rn-list">
              {coachesFor(run).map((id) => (
                <button key={id} type="button" onClick={() => (buzz(8), run.staff.length < CHAIRS ? take(id) : setHired(id))}>
                  <Coach id={id} right="Hire" />
                </button>
              ))}
            </div>
            <div className="rn-back">
              <Btn kind="line" onClick={back}>
                Back
              </Btn>
            </div>
          </section>
        )}
        {staff}
        {squad('Your squad', `${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`)}
      </NightGame>
    );
  }
  if (reward.kind === 'year')
    return <NightGame className="d5 rn sidemenu" aside={side()}>{bar(text.title, { eb: 'Your reward' })}{years('Another year', back, (p) => onto(wrote(trade(run, p.playerName, p), `${p.playerName} ${p.spanLabel}`)))}</NightGame>;

  const needs = reward.kind === 'open' && !hand.slot, deal = needs ? [] : handOf(run, reward), one = deal.find((p) => p.id === chosen), fresh = !raid && hand.seen !== hand.n;
  const take = (p: PlayerSpan) => {
    const r = knock(run, p, 'win');
    // The second man of two is chosen once the first has found his place.
    go(reward.kind === 'raid2' && !hand.taken ? { ...r, hand: { ...hand, taken: 1 } } : onward(r));
  };
  return (
    <NightGame className="d5 rn sidemenu" aside={side()}>
      {bar(raid ? `${nameOf(last)}’s five` : text.title, { eb: 'Your reward', foot: needs ? 'Which one?' : raid ? (hand.taken ? 'One more of them.' : reward.kind === 'raid2' ? 'Two of them are yours.' : 'One of them is yours.') : 'Take one, or none.' })}
      <section id="rn-pick">
        {needs && (
          <div className="rn-slots">
            {STARTER_SLOTS.map((s) => (
              <button key={s} type="button" onClick={() => go({ ...run, hand: { ...hand, slot: s } })}>
                <b>{s}</b>
                <span>{brief(run.five[s]!)}</span>
              </button>
            ))}
          </div>
        )}
        {raid && cards(deal)}
        {!raid && deal.length > 0 && (
          <DeckHand
            key={`${placeKey(run)}:${hand.n}:${hand.slot ?? ''}`}
            slot={deal[0].primaryPosition}
            cards={deal}
            label={`Draw ${deal.length} cards`}
            note="One of them joins your eight, or nobody."
            tip="Tap a card to pick him"
            fresh={fresh}
            joker={false}
            daily={false}
            onDone={() => fresh && onRun({ ...run, hand: { ...hand, seen: hand.n } })}
            renderCard={(p) => (
              <div className="rn-with">
                {card(p)}
                {friend(p)}
              </div>
            )}
          />
        )}
        {one && (
          <div className="d5-confirm" role="status">
            <p>
              {one.playerName} costs <b>{fmtCaps(one.fga)}</b> caps on the floor, nothing on the bench
            </p>
            <Btn onClick={() => take(one)}>Take {brief(one)}</Btn>
          </div>
        )}
        <div className="rn-back">
          {(needs || (raid && !hand.taken) || (!raid && fresh)) ? (
            <Btn kind="line" onClick={back}>
              Back
            </Btn>
          ) : (
            <Btn kind="line" onClick={() => onto(run)}>
              {hand.taken ? 'One is enough' : 'None of them'}
            </Btn>
          )}
          {!raid && !needs && !fresh && run.redraws > 0 && (
            <Btn kind="line" onClick={() => go({ ...run, redraws: run.redraws - 1, hand: { ...hand, n: hand.n + 1 } })}>
              Throw them back, draw again
            </Btn>
          )}
        </div>
      </section>
      {squad('Your squad', `${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`)}
      <PhoneDock tabs={[{ label: 'Your squad', onClick: () => scrollToSection('rn-five') }, one ? { label: `Take ${brief(one)}`, go: true, onClick: () => take(one) } : { label: 'The cards', on: true, onClick: () => scrollToSection('rn-pick') }]} />
    </NightGame>
  );
}
