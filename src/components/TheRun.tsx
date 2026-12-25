import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import { franchiseByName } from '../data/franchises';
import { GMS, LEAN_TEXT } from '../data/gms';
import { lineupShots, scoreLineup, type Lineup } from '../engine/bestFive';
import { leagueAt } from '../engine/leagues';
import { simulateLiveGame } from '../engine/liveGame';
import { STARTER_SLOTS } from '../engine/positions';
import {
  BARGAIN, beaten, BIG_CAPS, CLUBS, COVER, dealt, draftRoads, hisPlan, legendOf, LOADED, MACHINE, namesOf, plansFor, rewardHand, ROAD, roomAt, RUN_CAPS, RUN_STOPS, runMargin, shelfAt, yearsOf,
  type Plan, type Reward, type RunRival, type Twist,
} from '../engine/run';
import { bandInk } from '../night/color';
import { cx } from '../night/frame';
import { leagueColors } from '../night/league';
import LiveGameNight from '../night/LiveGameNight';
import { PrimeCard, PrimeMini } from '../night/PrimeCard';
import { ShareNight, type PosterData } from '../night/Share';
import { Actions, Btn, CapBar, H3, Kv, Mast, NightGame, PhoneDock, SLOT_NAME, buzz, fmtCaps, phoneSlotForms, scrollToSection, useStepScroll } from '../night/ui';
import { DeckHand } from './drawTable';
import { bestRun, keepBest, winsOf, type RunSave } from './runSave';
import { TeamLogo } from './TeamLogo';
import { RunSteps } from '../night/RunSteps';

/**
 * The Run (2026-12-25; engine/run.ts has the rules), one thing a screen: a plan for the game, the game, the reward, the road.
 * The first five is drafted at Draw Five's own table (BestFive.tsx), against the first rival.
 */
export const rivalName = (team: string): string => GMS[franchiseByName(team)?.code ?? '']?.alias ?? MACHINE;
export const noThe = (name: string): string => name.replace(/^The /, '');
const nameOf = (r: Pick<RunRival, 'team' | 'twist'>): string => (r.twist === 'legends' ? `The ${legendOf(r)?.short}` : rivalName(r.team));
const code = (r: RunRival) => (r.twist === 'legends' ? (legendOf(r)?.short.split(' ').pop() ?? 'OLD').slice(0, 3).toUpperCase() : (franchiseByName(r.team)?.code ?? 'MCH'));
const surname = (p: PlayerSpan) => p.playerName.split(' ').slice(1).join(' ') || p.playerName;
/** For a narrow place: the nickname or the shortest form that is still him. */
const brief = (p: PlayerSpan) => {
  const s = surname(p);
  return s.length <= 10 ? s : (phoneSlotForms(p.playerName).find((f) => f.length <= 10) ?? s);
};
const signed = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`;
const AXES = [['talent', 'Starpower'], ['offense', 'Offense'], ['defense', 'Defense'], ['spacing', 'Spacing'], ['fit', 'Fit']] as const;

const TWIST: Record<Twist, { name: string; line: string }> = {
  road: { name: 'On his floor', line: `The crowd is worth ${ROAD} points to him.` },
  cover: { name: `Win by ${COVER}`, line: `Anything closer than ${COVER} points counts as a loss.` },
  hidden: { name: 'Face down', line: 'You see his five at tip-off, not before.' },
  loaded: { name: 'Big spender', line: `He drafted with ${LOADED} caps more.` },
  legends: { name: 'Out of the past', line: 'No GM this time: one of the great fives, as it played.' },
};
const TEAM_PLAN = { glass: ['Own the glass', 'REB'], threes: ['Let it fly', 'SHT'], pass: ['Move the ball', 'PLY'] } as const;
const hides = (r: RunRival) => r.twist === 'hidden';

function planText(p: Plan, r: RunRival): { title: string; you: [string, string]; him: [string, string] } {
  const his = p.him && (hides(r) ? 'his man' : brief(p.him));
  if (p.kind === 'attack') return { title: `Run it through ${brief(p.you!)}`, you: ['OFF', brief(p.you!)], him: ['DEF', his!] };
  if (p.kind === 'lock') return { title: `Put ${brief(p.you!)} on ${his}`, you: ['DEF', brief(p.you!)], him: ['OFF', his!] };
  const [title, letter] = TEAM_PLAN[p.kind];
  return { title, you: [letter, 'your five'], him: [letter, 'his five'] };
}
const hisPlanText = (p: Plan) =>
  p.kind === 'attack' ? `run it through ${surname(p.you!)}` : p.kind === 'lock' ? `put ${surname(p.you!)} on ${surname(p.him!)}` : { glass: 'own the glass', threes: 'let it fly', pass: 'move the ball' }[p.kind];

/** What a reward says on its card: the big sign, the title, one line. */
function rewardText(r: Reward, run: RunSave): { sign: ReactNode; title: string; line: string; tone?: string } {
  const last = run.last!, star = STARTER_SLOTS.map((s) => run.five[s]!).reduce((a, b) => (b.fga > a.fga ? b : a));
  switch (r.kind) {
    case 'raid': return { sign: '1', title: 'One of his five', line: STARTER_SLOTS.map((s) => surname(last.five[s]!)).join(', ') };
    case 'raid2': return { sign: '2', title: 'Two of his five', line: STARTER_SLOTS.map((s) => surname(last.five[s]!)).join(', ') };
    case 'caps': return { sign: `+${RUN_CAPS}`, title: `${RUN_CAPS} more caps`, line: 'Same five now, more to spend for the rest of the run.' };
    case 'caps7': return { sign: `+${BIG_CAPS}`, title: `${BIG_CAPS} more caps`, line: 'Same five now, room for a star later.' };
    case 'redraw': return { sign: '×2', title: 'An extra draw', line: 'Same five now. Later, throw one hand back and draw again.' };
    case 'life': return { sign: '2nd', title: 'A second chance', line: 'The next loss doesn’t end the run.' };
    case 'draw': return { sign: r.slot, title: `Four ${SLOT_NAME[r.slot].toLowerCase()}s`, line: `A new one for ${surname(run.five[r.slot]!)}, or nobody.` };
    case 'open': return { sign: '6', title: 'Six at any position', line: 'You name the position, then see the cards.' };
    case 'year': return { sign: `’${yearLabel(star)}`, title: 'Another year', line: 'Swap one of your men for himself in another season.' };
    case 'bargain': return { sign: `<${BARGAIN}`, title: 'The bargain bin', line: `Four good players under ${BARGAIN} caps, any position.` };
    case 'decade': return { sign: `${String(r.decade).slice(2)}s`, title: `The ${r.decade}s`, line: 'Four cards from the decade, any position.' };
    case 'club': return { sign: r.club, title: `Four from ${CLUBS[r.club]}`, line: 'Any year, any position.' };
    case 'stars': return { sign: '90+', title: 'Four stars', line: 'PRIME 90 or better, every one of them. Can you pay?' };
  }
}
const yearLabel = (p: PlayerSpan) => (Number(p.spanLabel.slice(0, 4)) + 1).toString().slice(2);
const SHELF_TOP = new Set<Reward['kind']>(['raid2', 'caps7', 'life', 'open', 'stars']);

/** Who drafts next for you while you play and read: the two rivals after a game against `r`. */
const roadsAfter = (run: RunSave, r: RunRival, won: boolean, games: number) =>
  draftRoads(run.seed, games, r.stop + (won ? 1 : 0), run.start, [...namesOf(run.five), ...namesOf(r.five)]);

const Five = ({ five, out, mark }: { five: Lineup; out?: Position; mark?: Position }) => (
  <div className="five-row">
    {STARTER_SLOTS.map((s) => {
      const p = five[s];
      return p ? (
        <div key={p.id} className={cx('rn-man', s === out && 'out')}>
          <PrimeMini span={p} pos={s} letters openable land={s === mark} />
        </div>
      ) : (
        <div key={s} />
      );
    })}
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

function Rival({ rival, plan, children, badge }: { rival: RunRival; plan?: Plan | null; children?: ReactNode; badge?: boolean }) {
  const gm = rival.twist === 'legends' ? undefined : GMS[franchiseByName(rival.team)?.code ?? ''];
  const old = legendOf(rival);
  const { bg, fg } = gm ? leagueColors(rival.team) : { bg: '#23262d', fg: '#f3eee1' };
  const twist = rival.twist && TWIST[rival.twist];
  return (
    <section className={cx('rn-rival', twist && 'hard')} style={{ '--c': bg, '--k': bandInk(bg, fg) } as CSSProperties}>
      {badge && (
        <p className="rn-twist">
          <b>{twist ? twist.name : 'Straight up'}</b>
          <span>{twist ? twist.line : 'No catch: your five against his.'}</span>
        </p>
      )}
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
      {plan && (
        <p className="rn-his">
          His plan: <b>{hisPlanText(plan)}</b>
        </p>
      )}
      {children}
    </section>
  );
}

export function TheRun({ run, onRun, onNew, onFirst, title, links }: {
  run: RunSave;
  onRun: (r: RunSave) => void;
  onNew: () => void;
  /** The first game is in: the draft goes into your history. */
  onFirst: (won: boolean) => void;
  title: string;
  links: { onMenu?: () => void; onHowTo: () => void; onSettings: () => void };
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [plan, setPlan] = useState<number | null>(null);
  const [share, setShare] = useState(false);
  const wins = winsOf(run), next = run.next, last = run.last, no = run.games.length;
  const stop = wins + 1;
  const used = lineupShots(run.five), left = run.cap - used;
  const key = `${run.seed}:${no + 1}`;
  const plans = useMemo(() => (run.phase === 'ready' && next ? plansFor(run.five, next.five, key) : []), [run, next, key]);
  const his = useMemo(() => (run.phase === 'ready' && next ? hisPlan(run.five, next, key) : null), [run, next, key]);
  const game = useMemo(
    () => (next && run.plan !== undefined && plans[run.plan] ? simulateLiveGame(run.five, next.five, runMargin(run.five, next, plans[run.plan], his), `${key}:${run.plan}`) : null),
    [run, next, key, plans, his],
  );
  const lost = run.games.length > 0 && !run.games[no - 1].won;

  // The next two draft while you read and watch, a slice at a time.
  useEffect(() => {
    if (run.phase === 'ready' && next && next.stop < RUN_STOPS) void roadsAfter(run, next, true, no + 1);
    if ((run.phase !== 'reward' && run.phase !== 'road') || run.roads || !last) return;
    let on = true;
    void roadsAfter(run, last, !lost, no).then((roads) => on && onRun({ ...run, roads }));
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  const hand = run.hand;
  useStepScroll(`${run.phase}|${no}|${hand ? `${hand.i}${hand.slot ?? ''}${hand.n}` : ''}|${run.plan ?? ''}`);
  useEffect(() => {
    setChosen(null);
    setPlan(null);
  }, [run.phase, no]);

  /* ------------------------------ the game ------------------------------ */
  if (run.phase === 'ready' && game && next) {
    const him = nameOf(next), won = beaten(next, game.final[0], game.final[1]), all = won && next.stop === RUN_STOPS;
    const finish = () => {
      const games = [...run.games, { team: next.team, twist: next.twist, you: game.final[0], them: game.final[1], won, plan: plans[run.plan!].points }];
      if (no === 0) onFirst(won);
      const base: RunSave = { ...run, games, last: next, next: undefined, plan: undefined, hand: undefined, roads: undefined, phase: 'reward' };
      if (all || (!won && !run.lives)) return onRun({ ...base, phase: 'over', best: keepBest(winsOf({ games })) });
      return onRun(won ? base : { ...base, phase: 'road', lives: run.lives - 1 });
    };
    return (
      <LiveGameNight
        game={game}
        variant="d5"
        sides={{ names: ['You', him], short: ['You', noThe(him)], codes: ['YOU', code(next)], you: 0 }}
        mast={{ title, sub: `Final · ${next.stop} of ${RUN_STOPS}`, liveSub: next.twist === 'cover' ? `Live · win by ${COVER} or more` : `Live · you vs ${him}` }}
        autoStart
        autoPlay
        links={links}
        done={<Btn onClick={finish}>{all ? 'All ten beaten' : won ? 'Take your reward' : run.lives ? 'Use your second chance' : next.twist === 'cover' && game.final[0] > game.final[1] ? `Not by ${COVER}: see your run` : 'See your run'}</Btn>}
      />
    );
  }

  const aside = (actions: ReactNode) => (
    <>
      <Mast title={title} sub={run.phase === 'over' ? 'The Run · final' : `The Run · game ${Math.min(RUN_STOPS, stop)} of ${RUN_STOPS}`} />
      <RunSteps wins={wins} lost={run.phase === 'over' && wins < RUN_STOPS} />
      <CapBar used={used} cap={run.cap} />
      <p className="rn-stat keep">
        <span>
          <b>{fmtCaps(left)}</b> of {fmtCaps(run.cap)} caps left
        </span>
        {run.lives > 0 && <em>Second chance</em>}
        {run.redraws > 0 && <em>{run.redraws === 1 ? 'Extra draw' : `${run.redraws} extra draws`}</em>}
      </p>
      <section>
        <Kv k="Longest run" v={`${Math.max(bestRun(), wins)} of ${RUN_STOPS}`} />
      </section>
      <Actions links={links}>{actions}</Actions>
    </>
  );
  const yours = (out?: Position, mark?: Position) => (
    <section id="rn-five">
      <H3 note={`${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`}>Your five</H3>
      <Five five={run.five} out={out} mark={mark} />
    </section>
  );
  const top = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  /* ------------------------------ the end ------------------------------ */
  if (run.phase === 'over') {
    const end = run.games[no - 1], enemy = nameOf(end), all = wins === RUN_STOPS;
    const mine = scoreLineup(run.five);
    const head = all ? 'Ten for ten' : `${enemy} ended it`;
    const poster: PosterData = {
      mode: 'Draw Five',
      date: new Date(),
      won: all || undefined,
      big: { over: 'The Run', value: String(wins), under: wins === 1 ? 'win' : wins ? 'in a row' : 'wins' },
      eb: 'Final',
      head,
      line: all ? 'All ten rivals beaten, the Machine last.' : `${end.you}–${end.them} in game ${no}, one step from the ${leagueAt(stop + 1).name} league.`,
      five: STARTER_SLOTS.flatMap((s) => (run.five[s] ? [{ span: run.five[s]!, num: Math.round(run.five[s]!.fga * 10) / 10 }] : [])),
      unit: 'caps',
      hidden: false,
      prof: AXES.map(([k, label]) => ({ label, value: Math.round(mine[k]) })),
      strip: [
        ['Beaten', `${wins} of ${RUN_STOPS}`],
        ['Longest run', bestRun()],
        ['Your five', mine.composite],
        ['Caps', fmtCaps(used)],
      ],
      foot: 'One five, ten rivals, one loss and it’s over.',
    };
    const actions = (
      <>
        <Btn onClick={onNew}>New run</Btn>
        <Btn kind="line" onClick={() => setShare(true)}>
          Share
        </Btn>
      </>
    );
    return (
      <NightGame className="d5" aside={aside(actions)} overlay={share ? <ShareNight d={poster} fileName={`${title} run`} onClose={() => setShare(false)} /> : undefined}>
        <section className={cx('rn-end', all && 'all')}>
          <b>{wins}</b>
          <div>
            <small>{wins === 1 ? 'win' : 'wins'}</small>
            <h2>{head}</h2>
            <p>
              {end.you}–{end.them}
              {end.twist === 'cover' && end.you > end.them && ` · needed ${COVER}`}
              {run.best && wins > 0 && <em>Your longest run</em>}
            </p>
          </div>
        </section>
        <section>
          <H3 note={`${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`}>The five you ended with</H3>
          <Five five={run.five} />
        </section>
        <section>
          <H3>How it went</H3>
          <table className="rn-games">
            <tbody>
              {run.games.map((g, i) => (
                <tr key={g.team + i} className={g.won ? undefined : 'l'}>
                  <td>{i + 1}</td>
                  <td>
                    <b>{nameOf(g)}</b>
                    <small>{[g.twist && TWIST[g.twist].name, g.took].filter(Boolean).join(' · ')}</small>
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

  /* ------------------------------ the plan ------------------------------ */
  if (run.phase === 'ready') {
    if (!next) return null;
    const tip = () => plan !== null && onRun({ ...run, plan });
    return (
      <NightGame className="d5" aside={aside(<Btn kind={plan === null ? 'off' : 'go'} disabled={plan === null} onClick={tip}>{plan === null ? 'Pick a plan first' : 'Tip-off'}</Btn>)}>
        <Rival rival={next} badge={Boolean(next.twist)} plan={hides(next) ? null : his} />
        <section id="rn-pick">
          <H3 note="your letter against his">Your game plan</H3>
          <div className="rn-plans" role="radiogroup" aria-label="Your game plan">
            {plans.map((p, i) => {
              const t = planText(p, next);
              return (
                <button key={p.kind} type="button" role="radio" aria-checked={plan === i} className={cx(plan === i && 'on')} onClick={() => (buzz(8), setPlan(i))}>
                  <b>{t.title}</b>
                  <span className="rn-vs">
                    <i>
                      <strong>{p.grades[0]}</strong>
                      <em>{t.you[0]}</em>
                      {t.you[1]}
                    </i>
                    <i>
                      <strong>{hides(next) ? '?' : p.grades[1]}</strong>
                      <em>{t.him[0]}</em>
                      {t.him[1]}
                    </i>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
        {yours()}
        <PhoneDock
          tabs={[
            { label: 'Rival', onClick: top },
            { label: 'Your five', onClick: () => scrollToSection('rn-five') },
            plan === null ? { label: 'Game plan', go: true, onClick: () => scrollToSection('rn-pick') } : { label: '▶ Tip-off', go: true, onClick: tip },
          ]}
        />
      </NightGame>
    );
  }
  if (!last) return null;
  const g = run.games[no - 1], lastName = nameOf(last);

  /* ------------------------------ the road ------------------------------ */
  if (run.phase === 'road') {
    const take = (r: RunRival) => onRun({ ...run, next: r, roads: undefined, last: undefined, phase: 'ready' });
    return (
      <NightGame className="d5" aside={aside(null)}>
        {lost && (
          <section className="rn-won down">
            <div>
              <h2>{lastName} got you</h2>
              <p>
                {g.you}–{g.them} · your second chance is spent, the run goes on
              </p>
            </div>
          </section>
        )}
        <section>
          <H3 note={`game ${stop} of ${RUN_STOPS} · ${leagueAt(stop).name}`}>{run.roads?.length === 1 ? 'The last one' : 'Who is next?'}</H3>
          {!run.roads && <p className="rn-wait">The next rivals are drafting…</p>}
          <div className="rn-roads">
            {run.roads?.map((r) => (
              <Rival key={r.team} rival={r} badge={run.roads!.length > 1}>
                <div className="rn-go">
                  {run.roads!.length > 1 && <span>{r.twist ? 'Beat him: the top shelf' : 'Beat him: a regular reward'}</span>}
                  <Btn onClick={() => take(r)}>Play {nameOf(r).replace(/^The /, 'the ')}</Btn>
                </div>
              </Rival>
            ))}
          </div>
        </section>
        {yours()}
        <PhoneDock tabs={[{ label: 'Rivals', on: true, onClick: top }, { label: 'Your five', onClick: () => scrollToSection('rn-five') }]} />
      </NightGame>
    );
  }

  /* ------------------------------ the reward ------------------------------ */
  const shelf = shelfAt(run.seed, no, Boolean(last.twist), run.lives);
  const reward = hand && shelf[hand.i];
  const note = (took: string) => run.games.map((x, i) => (i === no - 1 ? { ...x, took: x.took ? `${x.took}, ${took.replace('took ', '')}` : took } : x));
  const onward = (more: Partial<RunSave>) => {
    setChosen(null);
    onRun({ ...run, hand: undefined, phase: 'road', ...more });
  };
  const open = (r: Reward, i: number) => {
    buzz(8);
    if (r.kind === 'caps' || r.kind === 'caps7') return onward({ cap: run.cap + (r.kind === 'caps' ? RUN_CAPS : BIG_CAPS), games: note(rewardText(r, run).title) });
    if (r.kind === 'redraw') return onward({ redraws: run.redraws + 1, games: note('An extra draw') });
    if (r.kind === 'life') return onward({ lives: 1, games: note('A second chance') });
    setChosen(null);
    return onRun({ ...run, hand: { i, n: 0 } });
  };

  if (!reward || !hand)
    return (
      <NightGame className="d5" aside={aside(null)}>
        <section className="rn-won">
          <b>{wins}</b>
          <div>
            <small>{wins === 1 ? 'win' : 'wins'}</small>
            <h2>You beat {lastName.replace(/^The /, 'the ')}</h2>
            <p>
              {g.you}–{g.them} · your plan {signed(g.plan)}
            </p>
          </div>
        </section>
        <section id="rn-pick">
          <H3 note={last.twist ? 'from the top shelf' : 'choose one'}>Your reward</H3>
          <div className="rn-rw">
            {shelf.map((r, i) => {
              const t = rewardText(r, run), idle = dealt(r) && !run.roads;
              return (
                <button key={i} type="button" className={cx(SHELF_TOP.has(r.kind) && 'top')} disabled={idle} onClick={() => open(r, i)}>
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
        {yours()}
        <section id="rn-next">
          <H3 note={`game ${stop} of ${RUN_STOPS}`}>Who is waiting</H3>
          {!run.roads && <p className="rn-wait">The next rivals are drafting…</p>}
          <div className="rn-roads">
            {run.roads?.map((r) => (
              <Rival key={r.team} rival={r} badge={run.roads!.length > 1} />
            ))}
          </div>
        </section>
        <PhoneDock
          tabs={[
            { label: 'Reward', on: true, onClick: top },
            { label: 'Your five', onClick: () => scrollToSection('rn-five') },
            { label: 'Next rivals', onClick: () => scrollToSection('rn-next') },
          ]}
        />
      </NightGame>
    );

  const raid = reward.kind === 'raid' || reward.kind === 'raid2';
  const needs = (reward.kind === 'open' || reward.kind === 'year') && !hand.slot;
  const gone = [...namesOf(last.five), ...(run.roads ?? []).flatMap((r) => namesOf(r.five))];
  const cards: [Position, PlayerSpan][] = raid
    ? STARTER_SLOTS.map((s): [Position, PlayerSpan] => [s, last.five[s]!]).filter(([s, p]) => run.five[s]?.id !== p.id)
    : needs
      ? []
      : rewardHand(reward, `${run.seed}:${no}`, hand.n, run.five, run.cap, gone, hand.slot);
  const pick = cards.find(([, p]) => p.id === chosen), out = pick && run.five[pick[0]];
  const text = rewardText(reward, run);
  const take = ([s, p]: [Position, PlayerSpan]) => {
    const five = { ...run.five, [s]: p }, games = note(`took ${reward.kind === 'year' ? p.playerName + ' ' + p.spanLabel : p.playerName}`);
    setChosen(null);
    if (reward.kind === 'raid2' && !hand.taken) return onRun({ ...run, five, games, hand: { ...hand, taken: 1 } });
    return onward({ five, games });
  };
  const card = (c: [Position, PlayerSpan]) => {
    const [s, p] = c, over = p.fga - roomAt(run.five, s, run.cap), blocked = over > 1e-9;
    return (
      <PrimeCard
        span={p}
        cls={blocked ? 'dim over' : chosen === p.id ? 'chosen' : undefined}
        over={blocked ? `Over the cap by ${over.toFixed(1)}` : undefined}
        onClick={blocked ? undefined : () => (chosen === p.id ? take(c) : (buzz(8), setChosen(p.id)))}
        title={blocked ? `${p.playerName} doesn’t fit under your cap` : `Take ${p.playerName}`}
      />
    );
  };
  const deals = !raid && reward.kind !== 'year', fresh = hand.seen !== hand.n, ready = !deals || !fresh || cards.length === 0;
  const back = () => (setChosen(null), onRun({ ...run, hand: undefined }));
  // A dealt hand has been seen: from there it is one of them or none.
  const free = needs || (raid && !hand.taken) || (reward.kind === 'year' && !needs);
  return (
    <NightGame className="d5" aside={aside(null)}>
      {yours(pick?.[0])}
      <section id="rn-pick">
        <H3 note={needs ? (reward.kind === 'year' ? 'whose?' : 'which one?') : raid ? (hand.taken ? 'one more' : reward.kind === 'raid2' ? 'two of them' : 'one of them') : 'keep one, or none'}>{raid ? `${lastName}’s five` : text.title}</H3>
        {needs && (
          <div className="rn-slots">
            {STARTER_SLOTS.map((s) => {
              const none = reward.kind === 'year' && yearsOf(run.five[s]!, s).length === 0;
              return (
                <button key={s} type="button" disabled={none} onClick={() => onRun({ ...run, hand: { ...hand, slot: s } })}>
                  <b>{s}</b>
                  <span>{none ? 'no other season' : brief(run.five[s]!)}</span>
                </button>
              );
            })}
          </div>
        )}
        {!needs && !deals && (
          <div className="hand n5" style={{ '--n': Math.max(4, cards.length) } as CSSProperties}>
            {cards.map((c) => (
              <div key={c[1].id} className="hand-c">
                <div className="hand-f">{card(c)}</div>
              </div>
            ))}
          </div>
        )}
        {!needs && deals && cards.length > 0 && (
          <DeckHand
            key={`${no}:${hand.n}:${hand.slot ?? ''}`}
            slot={cards[0][0]}
            cards={cards.map(([, p]) => p)}
            label={`Draw ${cards.length} cards`}
            note={hand.n === 0 && !hand.slot ? 'Once they are out, it is one of them or none.' : 'One of them or none.'}
            fresh={fresh}
            joker={false}
            daily={false}
            onDone={() => fresh && onRun({ ...run, hand: { ...hand, seen: hand.n } })}
            renderCard={(p) => card(cards.find(([, q]) => q.id === p.id)!)}
          />
        )}
        {pick && out && (
          <div className="d5-confirm" role="status">
            <p>
              {reward.kind === 'year' ? `${surname(out)} becomes ${pick[1].spanLabel}` : `${surname(pick[1])} in, ${surname(out)} out`}: <b>{fmtCaps(left + out.fga - pick[1].fga)}</b> caps to spare
            </p>
            <Btn onClick={() => take(pick)}>Take {pick[1].playerName}</Btn>
          </div>
        )}
        <div className="rn-back">
          {free && (
            <Btn kind="line" onClick={reward.kind === 'year' && hand.slot ? () => (setChosen(null), onRun({ ...run, hand: { ...hand, slot: undefined } })) : back}>
              Back
            </Btn>
          )}
          {!free && ready && (
            <Btn kind="line" onClick={() => onward({})}>
              {hand.taken ? 'One is enough' : 'Keep your five'}
            </Btn>
          )}
          {deals && !needs && ready && run.redraws > 0 && (
            <Btn kind="line" onClick={() => (setChosen(null), onRun({ ...run, redraws: run.redraws - 1, hand: { ...hand, n: hand.n + 1 } }))}>
              Throw them back, draw again
            </Btn>
          )}
          {deals && !needs && !ready && (
            <Btn kind="line" onClick={back}>
              Back
            </Btn>
          )}
        </div>
      </section>
      <PhoneDock tabs={[{ label: 'Your five', onClick: top }, pick ? { label: `Take ${surname(pick[1])}`, go: true, onClick: () => take(pick) } : { label: 'The cards', go: true, onClick: () => scrollToSection('rn-pick') }]} />
    </NightGame>
  );
}
