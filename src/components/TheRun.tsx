import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import { franchiseByName } from '../data/franchises';
import { GMS, LEAN_TEXT } from '../data/gms';
import { lineupShots, scoreLineup, type Lineup } from '../engine/bestFive';
import { leagueAt } from '../engine/leagues';
import { headToHeadMargin, simulateLiveGame } from '../engine/liveGame';
import { STARTER_SLOTS } from '../engine/positions';
import { MACHINE, namesOf, offerAt, rivalAt, roomAt, runHand, RUN_CAPS, RUN_STOPS, type RunRival } from '../engine/run';
import { bandInk } from '../night/color';
import { cx } from '../night/frame';
import { leagueColors } from '../night/league';
import LiveGameNight from '../night/LiveGameNight';
import { PrimeCard, PrimeMini } from '../night/PrimeCard';
import { ShareNight, type PosterData } from '../night/Share';
import { Actions, Btn, CapBar, H3, Kv, Mast, NightGame, PhoneDock, SLOT_NAME, SubNote, buzz, fmtCaps, scrollToSection, useStepScroll } from '../night/ui';
import { DeckHand } from './drawTable';
import { bestRun, keepBest, winsOf, type RunSave } from './runSave';
import { TeamLogo } from './TeamLogo';
import { RunSteps } from '../night/RunSteps';

/**
 * The Run between and through its games (2026-12-25; engine/run.ts has the rules): you won, so take one thing with you, look
 * at who is next, play him. The first five is drafted at Draw Five's own table (BestFive.tsx), against the first rival.
 */
export const rivalName = (team: string): string => GMS[franchiseByName(team)?.code ?? '']?.alias ?? MACHINE;
export const noThe = (name: string): string => name.replace(/^The /, '');
const AXES = [['talent', 'Starpower'], ['offense', 'Offense'], ['defense', 'Defense'], ['spacing', 'Spacing'], ['fit', 'Fit']] as const;
const code = (team: string) => franchiseByName(team)?.code ?? 'MCH';

/** What a game did to the run. */
export function afterGame(run: RunSave, rival: RunRival, final: [number, number]): RunSave {
  const games = [...run.games, { team: rival.team, you: final[0], them: final[1] }];
  const wins = winsOf({ games }), won = final[0] > final[1];
  const base = { ...run, games, last: rival, next: undefined, drawing: undefined };
  if (!won || wins === RUN_STOPS) return { ...base, phase: 'over', best: keepBest(wins) };
  return { ...base, phase: 'reward', next: rivalAt(run.seed, wins + 1, run.start, [...namesOf(run.five), ...namesOf(rival.five)]) };
}
export const playRival = (seed: string, five: Lineup, rival: RunRival) =>
  simulateLiveGame(five, rival.five, headToHeadMargin(five, rival.five), `${seed}:${rival.stop}:${STARTER_SLOTS.map((s) => five[s]?.id).join(',')}`);

const Five = ({ five }: { five: Lineup }) => (
  <div className="five-row">
    {STARTER_SLOTS.map((s) => {
      const p = five[s];
      return p ? <PrimeMini key={p.id} span={p} pos={s} letters openable /> : <div key={s} />;
    })}
  </div>
);

function Rival({ rival, children }: { rival: RunRival; children?: ReactNode }) {
  const gm = GMS[franchiseByName(rival.team)?.code ?? ''];
  const { bg, fg } = gm ? leagueColors(rival.team) : { bg: '#23262d', fg: '#f3eee1' };
  return (
    <section className="rn-rival" style={{ '--c': bg, '--k': bandInk(bg, fg) } as CSSProperties}>
      <header>
        {gm && <TeamLogo name={rival.team} size={64} />}
        <div>
          <small>
            Next · {rival.stop} of {RUN_STOPS} · {leagueAt(rival.stop).name}
          </small>
          <h2>{rivalName(rival.team)}</h2>
          <p>{gm ? `${rival.team}. Wants ${LEAN_TEXT[gm.leans[0][0]].wants}.` : 'Everybody you beat lost to it first.'}</p>
        </div>
        <dl>
          <dt>His cap</dt>
          <dd>{fmtCaps(rival.cap)}</dd>
        </dl>
      </header>
      <Five five={rival.five} />
      {children}
    </section>
  );
}

export function TheRun({ run, onRun, onNew, title, links }: { run: RunSave; onRun: (r: RunSave) => void; onNew: () => void; title: string; links: { onMenu?: () => void; onHowTo: () => void; onSettings: () => void } }) {
  const [playing, setPlaying] = useState(false);
  const [raid, setRaid] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [fresh, setFresh] = useState(true);
  const [share, setShare] = useState(false);
  const wins = winsOf(run), next = run.next, offer = offerAt(run.seed, wins);
  const used = lineupShots(run.five), left = run.cap - used;
  const game = useMemo(() => (run.phase === 'ready' && next ? playRival(run.seed, run.five, next) : null), [run, next]);
  const hand = useMemo(
    () => (run.drawing === undefined || !next ? [] : runHand(`${run.seed}:draw:${wins}:${run.drawing}`, offer.draw, run.five, run.cap, [...namesOf(next.five), ...namesOf(run.last.five)])),
    [run, next, wins, offer.draw],
  );
  useStepScroll(`${run.phase}|${wins}|${raid}|${run.drawing ?? ''}|${playing}`);

  if (playing && game && next) {
    const him = rivalName(next.team);
    return (
      <LiveGameNight
        game={game}
        variant="d5"
        sides={{ names: ['You', him], short: ['You', noThe(him)], codes: ['YOU', code(next.team)], you: 0 }}
        mast={{ title, sub: `Final · ${next.stop} of ${RUN_STOPS}`, liveSub: `Live · you vs ${him}`, preSub: `${next.stop} of ${RUN_STOPS} · you vs ${him}` }}
        autoStart
        links={links}
        pregame={{ eb: `Game ${next.stop} of ${RUN_STOPS}`, now: true, title: him, line: `${wins} in a row on the line.`, tally: [scoreLineup(run.five).composite, scoreLineup(next.five).composite] }}
        done={
          <Btn
            onClick={() => {
              setPlaying(false);
              setFresh(true);
              onRun(afterGame(run, next, game.final));
            }}
          >
            {game.final[0] > game.final[1] ? (next.stop === RUN_STOPS ? 'All ten beaten' : 'Take your reward') : 'See your run'}
          </Btn>
        }
      />
    );
  }

  const aside = (actions: ReactNode) => (
    <>
      <Mast title={title} sub={run.phase === 'over' ? 'The Run · final' : `The Run · ${wins} in a row`} />
      <RunSteps wins={wins} lost={run.phase === 'over' && wins < RUN_STOPS} />
      <CapBar used={used} cap={run.cap} />
      <SubNote>
        <b>{fmtCaps(left)} caps</b> under your cap of {fmtCaps(run.cap)}
      </SubNote>
      <section>
        <Kv k="Longest run" v={`${Math.max(bestRun(), wins)} of ${RUN_STOPS}`} />
        {run.redraws > 0 && <Kv k="Extra draws" v={run.redraws} />}
      </section>
      <Actions links={links}>{actions}</Actions>
    </>
  );
  const last = run.games[run.games.length - 1], lastName = rivalName(last.team);

  /* ------------------------------ the end ------------------------------ */
  if (run.phase === 'over') {
    const all = wins === RUN_STOPS;
    const mine = scoreLineup(run.five);
    const head = all ? 'Ten for ten' : `${lastName} ended it`;
    const poster: PosterData = {
      mode: 'Draw Five',
      date: new Date(),
      won: all || undefined,
      big: { over: 'The Run', value: String(wins), under: wins === 1 ? 'win' : 'in a row' },
      eb: 'Final',
      head,
      line: all ? 'All ten rivals beaten, the Machine last.' : `${last.you}–${last.them} in game ${run.games.length}, the ${leagueAt(run.games.length).name} rival.`,
      five: STARTER_SLOTS.flatMap((s) => (run.five[s] ? [{ span: run.five[s]!, num: Math.round(run.five[s]!.fga * 10) / 10 }] : [])),
      unit: 'caps',
      hidden: false,
      prof: AXES.map(([key, label]) => ({ label, value: Math.round(mine[key]) })),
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
            <small>{wins === 1 ? 'win' : wins ? 'wins in a row' : 'wins'}</small>
            <h2>{head}</h2>
            <p>
              {last.you}–{last.them}
              {run.best && wins > 0 && <em>Your longest run</em>}
            </p>
          </div>
        </section>
        <section>
          <H3 note={`${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`}>The five you ended with</H3>
          <Five five={run.five} />
        </section>
        <section>
          <H3>Game by game</H3>
          <table className="rn-games">
            <tbody>
              {run.games.map((g, i) => (
                <tr key={g.team} className={g.you > g.them ? undefined : 'l'}>
                  <td>{i + 1}</td>
                  <td>
                    <b>{rivalName(g.team)}</b>
                    <small>{leagueAt(i + 1).name}</small>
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
  if (!next) return null;

  /* ------------------------------ the next game ------------------------------ */
  if (run.phase === 'ready') {
    const tip = () => setPlaying(true);
    return (
      <NightGame className="d5" aside={aside(<Btn onClick={tip}>Tip-off</Btn>)}>
        <Rival rival={next} />
        <section>
          <H3 note={`${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`}>Your five</H3>
          <Five five={run.five} />
        </section>
        <PhoneDock tabs={[{ label: `Game ${next.stop} of ${RUN_STOPS}`, on: true, onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) }, { label: '▶ Tip-off', go: true, onClick: tip }]} />
      </NightGame>
    );
  }

  /* ------------------------------ the reward ------------------------------ */
  const done = (five: Lineup, more?: Partial<RunSave>) => {
    setRaid(false);
    setChosen(null);
    onRun({ ...run, ...more, five, drawing: undefined, phase: 'ready' });
  };
  // Where he played for the other five, or the position you drew at; not always his own first one.
  const slotOf = (p: PlayerSpan): Position => (raid ? STARTER_SLOTS.find((s) => run.last.five[s]?.id === p.id)! : offer.draw);
  const swap = (p: PlayerSpan): Lineup => ({ ...run.five, [slotOf(p)]: p });
  const cards = raid ? STARTER_SLOTS.map((s) => run.last.five[s]!) : hand;
  const pick = cards.find((c) => c.id === chosen);
  const out = pick && run.five[slotOf(pick)];
  const surname = (p: PlayerSpan) => p.playerName.split(' ').slice(1).join(' ') || p.playerName;
  const card = (p: PlayerSpan) => {
    const over = p.fga - roomAt(run.five, slotOf(p), run.cap), blocked = over > 1e-9;
    return (
      <PrimeCard
        span={p}
        cls={blocked ? 'dim over' : chosen === p.id ? 'chosen' : undefined}
        over={blocked ? `Over the cap by ${over.toFixed(1)}` : undefined}
        onClick={blocked ? undefined : () => (chosen === p.id ? done(swap(p)) : (buzz(8), setChosen(p.id)))}
        title={blocked ? `${p.playerName} doesn’t fit under your cap` : `Take ${p.playerName}`}
      />
    );
  };
  const drawing = run.drawing !== undefined;
  const choosing = raid || drawing;
  const confirm = pick && out && (
    <div className="d5-confirm" role="status">
      <p>
        {surname(pick)} in, {surname(out)} out: <b>{fmtCaps(left + out.fga - pick.fga)}</b> caps to spare
      </p>
      <Btn onClick={() => done(swap(pick))}>Take {pick.playerName}</Btn>
    </div>
  );
  const keep = drawing && !(fresh && hand.length > 0);
  return (
    <NightGame className="d5" aside={aside(null)}>
      <section className="rn-won">
        <b>{wins}</b>
        <div>
          <small>{wins === 1 ? 'win' : wins ? 'wins in a row' : 'wins'}</small>
          <h2>You beat {lastName}</h2>
          <p>
            {last.you}–{last.them}
          </p>
        </div>
      </section>
      <Rival rival={next} />
      <section id="rn-five">
        <H3 note={`${fmtCaps(used)} / ${fmtCaps(run.cap)} caps`}>Your five</H3>
        <Five five={run.five} />
      </section>
      <section id="rn-pick">
        <H3 note={raid ? 'one of them can be yours' : drawing ? 'keep one, or none' : 'one, then the next game'}>
          {raid ? `${lastName}’s five` : drawing ? `Four cards at ${offer.draw}` : 'Take one thing with you'}
        </H3>
        {!choosing && (
          <div className="rn-rw">
            <button type="button" onClick={() => setRaid(true)}>
              <b>One of his five</b>
              <span>{STARTER_SLOTS.map((s) => surname(run.last.five[s]!)).join(', ')}</span>
            </button>
            <button type="button" onClick={() => (setFresh(true), onRun({ ...run, drawing: 0 }))}>
              <b>Four cards at {offer.draw}</b>
              <span>
                A new {SLOT_NAME[offer.draw].toLowerCase()} for {surname(run.five[offer.draw]!)}, or nobody. No way back to the others.
              </span>
            </button>
            {offer.perk === 'caps' ? (
              <button type="button" onClick={() => done(run.five, { cap: run.cap + RUN_CAPS })}>
                <b>+{RUN_CAPS} caps</b>
                <span>Same five now, more to spend for the rest of the run.</span>
              </button>
            ) : (
              <button type="button" onClick={() => done(run.five, { redraws: run.redraws + 1 })}>
                <b>An extra draw</b>
                <span>Same five now. Later, throw one hand back and draw again.</span>
              </button>
            )}
          </div>
        )}
        {raid && (
          <div className="hand n5" style={{ '--n': 5 } as CSSProperties}>
            {cards.map((c) => (
              <div key={c.id} className="hand-c">
                <div className="hand-f">{card(c)}</div>
              </div>
            ))}
          </div>
        )}
        {drawing && <DeckHand key={`${wins}:${run.drawing}`} slot={offer.draw as Position} cards={hand} fresh={fresh} joker={false} daily={false} onDone={() => setFresh(false)} renderCard={card} />}
        {confirm}
        {(raid || keep) && (
          <div className="rn-back">
            {raid && (
              <Btn kind="line" onClick={() => (setRaid(false), setChosen(null))}>
                Back to the rewards
              </Btn>
            )}
            {keep && (
              <Btn kind="line" onClick={() => done(run.five)}>
                Keep your five
              </Btn>
            )}
            {keep && run.redraws > 0 && (
              <Btn kind="line" onClick={() => (setFresh(true), setChosen(null), onRun({ ...run, drawing: run.drawing! + 1, redraws: run.redraws - 1 }))}>
                Throw it back, draw four more
              </Btn>
            )}
          </div>
        )}
      </section>
      <PhoneDock
        tabs={[
          { label: 'Next rival', onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) },
          { label: 'Your five', onClick: () => scrollToSection('rn-five') },
          pick ? { label: `Take ${surname(pick)}`, go: true, onClick: () => done(swap(pick)) } : { label: 'Reward', go: true, onClick: () => scrollToSection('rn-pick') },
        ]}
      />
    </NightGame>
  );
}
