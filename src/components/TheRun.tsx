import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import { franchiseByName } from '../data/franchises';
import { GMS, LEAN_TEXT } from '../data/gms';
import { lineupShots, scoreLineup, type Lineup } from '../engine/bestFive';
import type { AttackFocus, DefenseFocus } from '../engine/liveGame';
import { STARTER_SLOTS } from '../engine/positions';
import { primeOf } from '../engine/prime';
import { COVER, draftSoon, legendOf, list, type RunRival } from '../engine/run';
import { isGame, mapAt, reachable, rivalOf, ROUNDS } from '../engine/runMap';
import type { Lesson } from '../engine/planGame';
import { collect, collectGames, collectSigned } from './collectionCards';
import { CollectionNews } from '../night/collectionParts';
import { duosOf, mates } from '../engine/runMates';
import { nightAfter, nightMatch } from '../engine/runNight';
import {
  afterGame, atDoor, averagesOf, BENCH, BET, boardAt, canPay, canPlay, capTonight, coachesFor, dealt, drill, edgesOf, ENERGY, eventOf, FEE, fitsAt, goTo, handOf, hire, incomeOf, knock, learn, lessonsFor, mayGoFor, nameTaken, newRun, onward, paid, place, placeKey, placeOf,
  planKey, oldMates, rested, RUN_CAP, roomFor, shelfOf, takePerk, trade, unionCaps, winsOf, wrote, yearsOf, type Reward, type RunState, type Squad,
} from '../engine/runState';
import { CHAIRS, coach } from '../engine/runStaff';
import { bandInk } from '../night/color';
import { cx } from '../night/frame';
import { NightHowTo, NightSettings } from '../night/Dialogs';
import { leagueColors } from '../night/league';
import { LETTERS as REPORT, PrimeCard, PrimeMini } from '../night/PrimeCard';
import { introSkipped } from '../night/ModeIntro';
import { RunIntro } from '../night/RunIntro';
import { RunMap } from '../night/RunMap';
import '../night/plan.css'; // the lessons are the same tiles as in a match
import '../night/run.css';
import { ShareNight, type PosterData } from '../night/Share';
import { Actions, Btn, ClockBar, H3, Kv, Mast, NightGame, PhoneDock, buzz, fmtCaps, scrollToSection, useStepScroll } from '../night/ui';
import { DeckHand } from './drawTable';
import { begun } from './oneGame';
import { OneMatch, readyMatch } from './matchScreens';
import { Option, rivalNamed } from './PlanPieces';
import { bestRun, keepBest, savedRun, saveRun } from './runSave';
import { RULES } from './runRules';
import { brief, capsWord, codeOf, hides, lessonLine, lessonName, nameOf, noThe, PLACE, placeTitle, rewardText, RULE, signed, TOP, TWIST } from './runWords';
import { styleAttacks, styleDefends } from './styleTalk';
import { TeamLogo } from './TeamLogo';

/**
 * The Run (2026-12-25; `engine/runState.ts` has the rules), a mode of its own: build a squad of eight, walk three rounds, beat
 * a boss at the end of each. One thing a screen: the map with your squad on it, the game (`OneMatch.tsx`), the reward, a stop on the road.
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
/** One of your men: a tap picks him up. Under him his energy. */
function Man({ span, pos, legs, state, tag, strict, onClick }: { span: PlayerSpan; pos: string; legs?: number; state?: 'held' | 'can' | 'no' | null; tag?: string; /** A man who can't be picked here doesn't answer a tap. */ strict?: boolean; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag {...(onClick ? { type: 'button' as const, onClick, 'aria-pressed': state === 'held', disabled: strict && state === 'no' } : {})} className={cx('rn-man', state)}>
      <PrimeMini span={span} pos={pos} letters />
      {tag && <em>{tag}</em>}
      {legs !== undefined && (
        <span className={cx('rn-legs', legs < ENERGY.empty ? 'empty' : legs < ENERGY.low && 'low')} title={`Energy ${legs}`}>
          <i style={{ width: `${legs}%` }} />
          <b>{legs}</b>
        </span>
      )}
    </Tag>
  );
}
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
function TeamStats({ five, rival, seen }: { five: Lineup; rival?: RunRival; seen?: boolean }) {
  const mine = scoreLineup(five), his = rival && (seen || !hides(rival)) ? scoreLineup(rival.five) : null, him = rival ? noThe(nameOf(rival)) : '';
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
      <H3 note={his ? `you, ${him}` : undefined}>Your team</H3>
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

/** What stands against you tonight besides his five. */
const catchesOf = (r: RunRival) => [r.rule && RULE[r.rule], r.twist && !(r.rule && legendOf(r)) && TWIST[r.twist]].filter(Boolean) as { name: string; line: string }[];
function Rival({ rival, seen }: { rival: RunRival; /** You are on his floor: nothing is covered any more. */ seen?: boolean }) {
  const old = legendOf(rival), gm = old ? undefined : GMS[franchiseByName(rival.team)?.code ?? ''];
  const { bg, fg } = gm ? leagueColors(rival.team) : { bg: '#23262d', fg: '#f3eee1' };
  const catches = catchesOf(rival);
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
          <p>{gm ? `${rival.team}. Wants ${LEAN_TEXT[gm.leans[0][0]].wants}.` : old ? old.name : 'The last game of the run.'}</p>
        </div>
        <dl>
          <dt>{old ? 'Worth' : 'His cap'}</dt>
          <dd>{fmtCaps(rival.cap)}</dd>
        </dl>
      </header>
      {hides(rival) && !seen ? <Covered /> : <Five five={rival.five} />}
    </section>
  );
}

/** What your five have for it: a name and a number. */
const ownFor = (five: Lineup, x: Lesson): string => (x.startsWith('a-') ? styleAttacks(five, x.slice(2) as AttackFocus) : styleDefends(five, x.slice(2) as DefenseFocus));
export default function TheRun({ onBack }: { onBack?: () => void }) {
  useEffect(readyMatch, []);
  const [run, setRun] = useState<RunState | null>(savedRun);
  const [seed, setSeed] = useState(freshSeed);
  const [told, setTold] = useState(() => introSkipped('run'));
  const [dialog, setDialog] = useState<'howto' | 'settings' | null>(null);
  const links: NavLinks = { onMenu: onBack, onHowTo: () => setDialog('howto'), onSettings: () => setDialog('settings') };
  const keep = (r: RunState | null) => {
    saveRun(r);
    setRun(r);
    if (r) collectRun(r);
  };
  const dialogs = dialog && (
    <div className="nt dlg-host">
      {dialog === 'howto' && <NightHowTo lead="Eight players, three rounds, and no mercy at the end." rules={RULES} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <NightSettings onClose={() => setDialog(null)} />}
    </div>
  );
  return (
    <>
      {run ? (
        <Night run={run} onRun={keep} links={links} onNew={() => (setTold(true), setSeed(freshSeed()), keep(null), window.scrollTo(0, 0))} />
      ) : !told ? (
        <NightGame
          className="d5 rn sidemenu"
          aside={
            <>
              <Mast title={TITLE} sub="Three rounds" />
              <Actions links={links} />
            </>
          }
        >
          <RunIntro onStart={() => (setTold(true), window.scrollTo(0, 0))} />
        </NightGame>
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
          <Mast title={TITLE} sub="Three rounds" />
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
        <p>Pick five starters under {RUN_CAP} caps, three players for the bench and a coach. Every pair of old teammates is worth 2 points a game.</p>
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
        <H3 note={`${bench.length} of ${BENCH}, free of caps`}>The bench</H3>
        <div className="five-row rn-six">
          {board.bench.map((p) => {
            const mine = bench.includes(p);
            return <Man key={p.id} span={p} pos={p.primaryPosition} tag={!mine && mine5.some((q) => mates(p, q)) ? 'Duo' : undefined} state={mine ? 'held' : bench.length < BENCH ? null : 'no'} onClick={mine || bench.length < BENCH ? () => (buzz(8), setBench(mine ? bench.filter((q) => q !== p) : [...bench, p])) : undefined} />;
          })}
        </div>
      </section>
      {!open && <TeamStats five={five} />}
      <PhoneDock tabs={[...(staff ? [{ label: 'Coach', onClick: () => scrollToSection('rn-coach') }] : []), todo ? { label: todo.short, go: true, onClick: () => scrollToSection(todo.id) } : { label: 'Start the run', go: true, onClick: go }]} />
    </NightGame>
  );
}

/** Whoever you sign is in The Collection, and with all three rounds won he has a title with you. */
function collectRun(r: RunState) {
  const id = `run:${r.seed}`, men = r.men.map((m) => m.span);
  collectSigned(id, men);
  if (r.phase === 'over') collect(id, men, { title: !!r.won });
}

/** A game of the run, from the scouting report to the last minute, on the screen every game has. `run`: with the rival in it, and before the tip-off not kept yet. */
function Game({ run, over, onTip, onOver, onBack }: { run: RunState; /** The run after it. */ over?: RunState; onTip: () => void; onOver: (r: RunState) => void; onBack: () => void }) {
  const rival = run.next!, code = codeOf(rival), old = legendOf(rival), [match] = useState(() => nightMatch(run, code)), g = over?.games[over.games.length - 1], bet = run.bet && g && (g.you - g.them >= BET.by ? `The bet gives you ${BET.win} more.` : `The bet costs you ${BET.lose}.`);
  const after = !g || !over ? '' : [over.won ? 'All three rounds are yours.' : g.won ? `${capsWord(incomeOf(run, placeOf(run)))} for the win.` : over.phase === 'over' ? 'The run ends here.' : 'Your second chance is gone. You play them again.', !over.won && over.phase !== 'over' && bet].filter(Boolean).join(' ');
  return (
    <OneMatch
      match={match}
      rival={old || !franchiseByName(rival.team) ? { ...rivalNamed('', code), team: old?.name ?? nameOf(rival) } : rivalNamed(rival.team, code)}
      head={[`Round ${run.round} of ${ROUNDS}`, ...catchesOf(rival).map((c) => c.name)].map((x) => `${x}.`).join(' ')}
      after={after}
      back={over?.phase === 'reward' ? 'Take your reward' : over?.phase === 'over' ? 'See your run' : 'Back to your squad'}
      needs={rival.twist === 'cover' ? COVER : undefined}
      onBegin={onTip}
      onBack={onBack}
      onOver={(t) => {
        const r = afterGame(run, nightAfter(match, t));
        collectGames(`run:${run.seed}`, run.men.map((m) => m.span), [{ lines: t.lines[0], by: t.score[0] - t.score[1] }]);
        onOver(r.phase === 'over' ? { ...r, best: keepBest(winsOf(r)) } : r);
      }}
    />
  );
}

function Night({ run, onRun, onNew, links }: { run: RunState; onRun: (r: RunState) => void; onNew: () => void; links: NavLinks }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  /** The game on the screen, and the run after it. */
  const [tonight, setTonight] = useState<{ run: RunState; over?: RunState } | null>(null);
  const [hired, setHired] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [rivals, setRivals] = useState<Record<string, RunRival>>({});
  const last = run.last, hand = run.hand, wins = winsOf(run), door = run.door?.[0];
  const map = useMemo(() => mapAt(run.seed, run.round), [run.seed, run.round]);
  const go = (r: RunState) => {
    setChosen(null);
    setHeld(null);
    setHired(null);
    onRun(r);
  };
  const where = `${run.phase}|${run.round}|${run.step}|${run.games.length}|${hand ? `${hand.i}${hand.slot ?? ''}${hand.man ?? ''}${hand.n}${hand.taken}` : ''}|${door?.span.id ?? ''}|${tonight ? 'on' : ''}`;
  useStepScroll(where);
  useEffect(() => {
    if (window.innerWidth <= 600) window.scrollTo(0, 0);
  }, [where]);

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
  if (tonight)
    return (
      <Game
        key={planKey(tonight.run)}
        {...tonight}
        onTip={() => onRun(tonight.run)}
        onOver={(over) => {
          setTonight({ run: tonight.run, over });
          onRun(over);
        }}
        onBack={() => {
          setTonight(null);
          setHeld(null);
          window.scrollTo(0, 0);
        }}
      />
    );

  const used = lineupShots(run.five);
  /** The side: a menu, and what you look up now and then. */
  const side = (more?: ReactNode) => (
    <>
      <Mast title={TITLE} sub={`Round ${run.round} of ${ROUNDS}, ${wins} ${wins === 1 ? 'win' : 'wins'}`} />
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
  const bar = (title: ReactNode, o: { eb?: string; action?: ReactNode; foot?: ReactNode; cap?: number } = {}) => (
    <CapsBar eb={o.eb ?? `Round ${run.round} of ${ROUNDS}`} title={title} used={used} cap={o.cap ?? capTonight(run)} tags={run.bet && <em>The bet is on</em>} action={o.action}>
      {o.foot}
    </CapsBar>
  );
  const benched = run.men.filter((m) => !list(run.five).includes(m.span));
  const legsOf = (p: PlayerSpan) => run.men.find((m) => m.span === p)?.legs ?? 100;
  /** The eight: five on the floor, three beside it. `pickUp` makes them movable. */
  const squad = (title: string, note: ReactNode, on?: (p: PlayerSpan, slot?: Position) => void, state?: (p: PlayerSpan, slot?: Position) => 'held' | 'can' | 'no' | null, strict = false) => (
    <section id="rn-five">
      <H3 note={note}>{title}</H3>
      <div className="five-row">
        {STARTER_SLOTS.map((s) => (
          <Man key={run.five[s]!.id} span={run.five[s]!} pos={s} legs={legsOf(run.five[s]!)} state={state?.(run.five[s]!, s)} strict={strict} onClick={on && (() => on(run.five[s]!, s))} />
        ))}
      </div>
      <div className="five-row rn-row2">
        {benched.map(({ span }) => (
          <Man key={span.id} span={span} pos={span.primaryPosition} legs={legsOf(span)} state={state?.(span)} strict={strict} onClick={on && (() => on(span))} />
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
      line: run.won ? 'You won all three rounds.' : `${end.you}–${end.them} in round ${run.round} of ${ROUNDS}.`,
      five: STARTER_SLOTS.map((s) => ({ span: run.five[s]!, num: Math.round(run.five[s]!.fga * 10) / 10 })),
      unit: 'caps',
      hidden: false,
      prof: AXES.map(([k, label]) => ({ label, value: Math.round(mine[k]) })),
      strip: [['Round', `${run.round} of ${ROUNDS}`], ['Most wins', bestRun()], ['Your five', mine.composite], ['Cap', fmtCaps(run.cap)]],
      foot: 'Eight players, three rounds of games.',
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
              {end.twist === 'cover' && !end.won && end.you > end.them && `, needed ${COVER}`}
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
        <CollectionNews id={`run:${run.seed}`} />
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
                    <small>{[g.rule && RULE[g.rule].name, g.twist && !(g.rule && g.twist === 'legends') && TWIST[g.twist].name, g.note, g.took && `took ${g.took}`].filter(Boolean).join(', ')}</small>
                  </td>
                  <td>
                    {g.you}–{g.them}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <PhoneDock tabs={[{ label: 'Share', onClick: () => setShare(true) }, { label: 'New run', go: true, onClick: onNew }]} />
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

  /* ------------------------------ the map, with your squad under it ------------------------------ */
  if (run.phase === 'map' || run.phase === 'ready') {
    // At the door of a game: it is on, or you play it once more, or you couldn't see his five from the road.
    const home = run.phase === 'map', before = run.games[run.games.length - 1], again = !home && !!before && !before.won, on = !home && begun(planKey(run)), set = on || (!home && !again);
    const can = home ? reachable(map, run.step, run.lane) : [], at = home ? (map.find((p) => `${p.step}:${p.lane}` === picked) ?? can[0]) : placeOf(run)!, open = !home || can.includes(at), rival = home ? (open ? rivals[`${at.step}:${at.lane}`] : undefined) : run.next;
    const ahead = home && rival ? goTo(run, at, rival) : run, cap = rival ? capTonight(ahead) : run.cap + unionCaps(run.staff, run.five), left = cap - used, over = !!rival && left < -1e-9, idle = isGame(at) && !rival, edges = rival ? edgesOf(ahead) : [];
    const enter = () => {
      if (idle || over) return;
      setPicked(null);
      if (!isGame(at)) return go(goTo(run, at));
      // whoever hides his five shows it when you are there, and then yours is set
      if (home && hides(rival!)) onRun(ahead);
      setHeld(null);
      setTonight({ run: ahead });
    };
    const slotOf = (p: PlayerSpan) => STARTER_SLOTS.find((s) => run.five[s] === p);
    /** What happens when the man you hold meets `p`: they change places, if both can play there. */
    const swap = (p: PlayerSpan): RunState | null => {
      if (!held || p.playerName === held) return null;
      const mine = run.men.find((m) => m.span.playerName === held)!.span, a = slotOf(mine), b = slotOf(p);
      return b ? place(run, held, b) : a ? place(run, p.playerName, a) : null;
    };
    const tap = (p: PlayerSpan) => {
      buzz(8);
      const done = swap(p);
      if (!done) return setHeld(held === p.playerName ? null : p.playerName);
      setHeld(null);
      onRun(done);
    };
    const mine = held ? run.men.find((m) => m.span.playerName === held)!.span : null, spots = mine ? STARTER_SLOTS.filter((s) => canPlay(mine, s)).join(', ') : '';
    const label = over ? `${fmtCaps(-left)} over the cap` : idle ? 'He is still drafting' : on ? 'Back to the game' : isGame(at) ? `Play ${nameOf(rival!).replace(/^The /, 'the ')}` : at.kind === 'market' ? 'Go to the market' : at.kind === 'camp' ? 'Go to camp' : 'See what it is';
    const catches = (at.rule || at.twist) && [at.rule && RULE[at.rule], at.twist && !at.rule && TWIST[at.twist]].filter(Boolean) as { name: string; line: string }[];
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar(home ? 'Where to?' : on ? 'The game is on' : again ? 'Once more' : 'You are there', { cap, foot: again && !on && `They beat you ${before.them}–${before.you}. This is your second chance.` })}
        {home && (
          <section>
            <RunMap map={map} step={run.step} lane={run.lane} walked={run.walked ?? []} picked={at} onPick={(p) => (buzz(8), setPicked(`${p.step}:${p.lane}`))} />
          </section>
        )}
        <section className="rn-place">
          <div className="rn-place-h">
            <div>
              <h2>{PLACE[at.kind].name}{isGame(at) && !rival && at.kind !== 'boss' ? `: ${placeTitle(at)}` : ''}</h2>
              <p>{at.kind === 'boss' && at.round === ROUNDS ? 'Win it and the run is yours.' : PLACE[at.kind].line}</p>
            </div>
            {open && (
              <div className="rn-back rn-desk">
                <Btn kind={idle || over ? 'off' : 'go'} disabled={idle || over} onClick={enter}>
                  {label}
                </Btn>
              </div>
            )}
          </div>
          {rival ? (
            <Rival rival={rival} seen={!home} />
          ) : (
            isGame(at) && catches && (
              <div className="rn-rival hard">
                {catches.map((t) => (
                  <p key={t.name} className="rn-twist">
                    <b>{t.name}</b>
                    <span>{t.line}</span>
                  </p>
                ))}
              </div>
            )
          )}
        </section>
        {squad(rival ? 'Who starts' : 'Your squad', `${fmtCaps(used)} / ${fmtCaps(cap)} caps`, set ? undefined : tap, set ? undefined : (p) => (p.playerName === held ? 'held' : held ? (swap(p) ? 'can' : 'no') : null))}
        <p className={cx('rn-tip', over && 'bad')} role="status">
          {mine ? `${mine.playerName} plays ${spots}. Tap the man he changes places with.` : over ? `This five costs ${fmtCaps(-left)} caps too many. Put someone cheaper in.` : set ? 'Your five is set for this game.' : `Tap a man, then the one he changes places with. The bar is his energy: under ${ENERGY.low} he plays worse.`}
        </p>
        <div className="rn-two">
          <TeamStats five={run.five} rival={rival} seen={!home} />
          <Averages run={run} />
        </div>
        {edges.length > 0 && (
          <section>
            <H3 note="points in this game">What else counts</H3>
            <div className="rn-edges">
              {edges.map((e) => (
                <span key={e.label} className={e.points < 0 ? 'bad' : undefined}>
                  <b>{signed(e.points)}</b> {e.label}
                </span>
              ))}
            </div>
          </section>
        )}
        {staff}
        <PhoneDock tabs={[{ label: 'Your squad', onClick: () => scrollToSection('rn-five') }, over ? { label: 'Over the cap', go: true, onClick: () => scrollToSection('rn-five') } : open ? { label: idle ? 'Drafting' : on ? 'Back to the game' : isGame(at) ? 'Play' : 'Go', go: true, onClick: enter } : { label: 'The map', go: true, onClick: top }]} />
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

  /** Ways to play, to learn one or to drill one: what it is, and what your five have for it. */
  const lessons = (title: string, note: string, all: Lesson[], pick: (x: Lesson) => void, back: () => void) => (
    <section id="rn-pick">
      <H3 note={note}>{title}</H3>
      <div className="pg-opts rn-lessons">
        {all.map((x, i) => (
          <Option key={x} wide={i === all.length - 1 && all.length % 2 === 1} on={x} name={lessonName(x)} own={lessonLine(x, ownFor(run.five, x))} picked={false} note={run.drilled?.includes(x) ? 'Drilled' : undefined} onPick={() => (buzz(8), pick(x))} onLook={() => undefined} />
        ))}
      </div>
      <div className="rn-back">
        <Btn kind="line" onClick={back}>
          Back
        </Btn>
      </div>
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
        <PhoneDock tabs={[{ label: 'Your squad', onClick: () => scrollToSection('rn-five') }, man ? { label: `Sign ${brief(man)}`, go: true, onClick: () => go(knock(run, man, 'market')) } : { label: 'Leave', go: true, onClick: leave }]} />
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
          {lessons('What do you drill?', '3 points a game while you play it', run.book.filter((x) => !run.drilled?.includes(x)), (x) => go(onward(drill(run, x))), () => go({ ...run, hand: undefined }))}
        </NightGame>
      );
    if (hand) return <NightGame className="d5 rn sidemenu" aside={side()}>{bar('Camp')}{years('The film room', () => go({ ...run, hand: undefined }), (p) => go(onward(trade(run, p.playerName, p))))}</NightGame>;
    const picks: [string, string, string, () => void][] = [
      ['Zzz', 'Rest', tired ? `Everybody back to 100 energy. ${tired} of your men are short of it.` : 'Everybody is fresh already.', () => go(onward(rested(run)))],
      ['’97', 'Film room', 'One of your men goes back to another season of his career.', () => go({ ...run, hand: { i: -1, n: 0, taken: 0 } })],
      ['+3', 'Practice', 'Drill one defense or attack. While you play it, it is worth 3 points a game more.', () => go({ ...run, hand: { i: -2, n: 0, taken: 0 } })],
    ];
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar('Camp', { foot: 'Pick one.' })}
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
    return dealt(r) || r.kind === 'coach' || r.kind === 'lesson' ? go({ ...run, hand: { i, n: 0, taken: 0 } }) : onto(wrote(takePerk(run, r), rewardText(r, run).title.toLowerCase()));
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
              {g.you}–{g.them}, {g.note}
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
  if (reward.kind === 'lesson')
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar(text.title, { eb: '' })}
        {lessons('What do you learn?', 'one of them', lessonsFor(run), (x) => onto(wrote(learn(run, x), lessonName(x))), back)}
      </NightGame>
    );
  if (reward.kind === 'mate' && !hand.man)
    return (
      <NightGame className="d5 rn sidemenu" aside={side()}>
        {bar(text.title, { eb: '' })}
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
        {bar(text.title, { eb: '' })}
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
    return <NightGame className="d5 rn sidemenu" aside={side()}>{bar(text.title, { eb: '' })}{years('Another year', back, (p) => onto(wrote(trade(run, p.playerName, p), `${p.playerName} ${p.spanLabel}`)))}</NightGame>;

  const needs = reward.kind === 'open' && !hand.slot, deal = needs ? [] : handOf(run, reward), one = deal.find((p) => p.id === chosen), fresh = !raid && hand.seen !== hand.n;
  const take = (p: PlayerSpan) => {
    const r = knock(run, p, 'win');
    // The second man of two is chosen once the first has found his place.
    go(reward.kind === 'raid2' && !hand.taken ? { ...r, hand: { ...hand, taken: 1 } } : onward(r));
  };
  return (
    <NightGame className="d5 rn sidemenu" aside={side()}>
      {bar(raid ? `${nameOf(last)}’s five` : text.title, { eb: '', foot: needs ? 'Which one?' : raid ? (hand.taken ? 'One more of them.' : reward.kind === 'raid2' ? 'Two of them are yours.' : 'One of them is yours.') : 'Take one, or none.' })}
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
