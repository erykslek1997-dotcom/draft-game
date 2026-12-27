import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { PlayerSpan } from '../data/schema';
import { defenderProfile, guardQuality } from '../engine/liveDefense';
import { focusFits } from '../engine/liveGame';
import { brief } from '../engine/playerFile';
import { menOf, starOf, weakOf, type Match, type Plan, type Usual } from '../engine/planGame';
import { STARTER_SLOTS } from '../engine/positions';
import { defenseRatingGrade, offenseRatingGrade } from '../engine/ratingScale';
import { buzz, cx } from '../night/ui';
import { Choices, Face, Heat, years, type Draft, type Rival } from './PlanPieces';
import { targetsOf, threatsOf, rested } from './planMan';
import { ordinal, type Scout } from './planScout';
import { levelOf, MOST, nameOf, teamNumbers } from './planWords';
import PlayerPage, { type PlayerRow } from './PlayerPage';
import { TeamLogo } from './TeamLogo';

/**
 * Before the tip: what your scouts know about them, then your plan. Facts, not advice (2026-12-26, the user: "rozszerz scouting report"):
 * how they score, how they defend, who comes in, and how they got here. One of the four at a time.
 */
type Page = 'attack' | 'defense' | 'bench' | 'season';
const PAGE: Record<Page, string> = { attack: 'Attack', defense: 'Defense', bench: 'Bench', season: 'Season' };

function Numbers({ of }: { of: [name: string, big: ReactNode, unit: string, more: string][] }) {
  return (
    <dl className="pg-numbers">
      {of.map(([name, big, unit, more]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>
            {big} {unit && <small>{unit}</small>}
          </dd>
          <dd>{more}</dd>
        </div>
      ))}
    </dl>
  );
}
type Open = (p: PlayerSpan) => void;
function Man({ p, line, right, heat, open }: { p: PlayerSpan; line: ReactNode; right: [ReactNode, string]; heat?: boolean; open: Open }) {
  return (
    <li>
      <button type="button" onClick={() => (buzz(8), open(p))}>
      <Face p={p} />
      <span>
        <b>{nameOf(p)}</b>
        <small>{years(p.spanLabel)}</small>
        <em>{line}</em>
      </span>
      <strong>
        {right[0]}
        <small>{right[1]}</small>
      </strong>
      {heat && <Heat p={p} />}
      <i className="pg-more" aria-hidden="true" />
      </button>
    </li>
  );
}
function Attack({ match, usual, scout, open }: { match: Match; usual: Usual | null; scout?: Scout; open: Open }) {
  const his = menOf(match.teams[1].five), n = usual && teamNumbers(usual, 1, his), most = (v: number) => `most teams ${v}`;
  const of = (p: PlayerSpan) => (scout ? scout.lines[p.id] : usual?.lines[1][p.id]), all = useMemo(() => threatsOf(match), [match]), show = (v?: number) => (v === undefined ? ' ' : Math.round(v));
  return (
    <>
      <ul className="pg-men">
        {his.map((p, i) => {
          const x = all[i];
          return <Man key={p.id} p={p} line={<>{brief(p, 'attack')}<i>{nameOf(x.by)} guards him: about {Math.round(x.pts)} points{x.plan && `, ${Math.round(x.pts - x.less)} if you guard the ${x.plan}`}</i></>} right={[show(of(p)?.pts), scout ? 'season' : 'usually']} heat open={open} />;
        })}
      </ul>
      <Numbers of={[['At the rim', show(n?.rim), 'shots', most(MOST.rim)], ['From three', show(n?.threes), 'shots', most(MOST.threes)], ['On the break', show(n?.breaks), 'points', most(MOST.breaks)]]} />
    </>
  );
}
function Defense({ match, open }: { match: Match; open: Open }) {
  const his = menOf(match.teams[1].five), all = useMemo(() => targetsOf(match), [match]), weak = weakOf(match.teams[1].five), fit = focusFits(his), best = (f: (p: PlayerSpan) => number) => nameOf(his.reduce((x, p) => (f(p) > f(x) ? p : x)));
  const rim = best((p) => defenderProfile(p).rim), arc = best((p) => guardQuality(p, STARTER_SLOTS[his.indexOf(p)]));
  return (
    <>
      <ul className="pg-men">
        {his.map((p, i) => {
          const x = all[i];
          return <Man key={p.id} p={p} line={<>{p === weak ? 'Their weakest defender' : brief(p, 'defense')}<i>Guards {nameOf(x.p)}: about {Math.round(x.pts)} points, {Math.round(x.hunted)} if you attack him</i></>} right={[defenseRatingGrade(p), 'defense']} open={open} />;
        })}
      </ul>
      <dl className="pg-kv">
        {(
          [
            ['At the rim', { strong: `${rim} closes the lane`, fair: `${rim} helps there, and not much more`, weak: 'Nobody protects it' }[levelOf(fit.paint)]],
            ['On shooters', { strong: `They chase everybody, ${arc} most of all`, fair: `${arc} chases his man, the others less`, weak: 'They lose them' }[levelOf(fit.arc)]],
            ['Getting back', { strong: 'They run back every time', fair: 'Most of the time', weak: 'They take their time' }[levelOf(fit.back)]],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
function Bench({ match, scout, open }: { match: Match; scout?: Scout; open: Open }) {
  const t = match.teams[1], first = menOf(t.five), men = t.men.filter((p) => !first.includes(p) && !t.deep?.includes(p.id));
  return (
    <ul className="pg-men">
      {men.map((p) => {
        const l = scout?.lines[p.id];
        return <Man key={p.id} p={p} line={<>{brief(p, 'attack')}<i>Offense {offenseRatingGrade(p)}, defense {defenseRatingGrade(p)}</i></>} right={l ? [Math.round(l.min), 'min'] : [p.primaryPosition, '']} heat open={open} />;
      })}
    </ul>
  );
}
function Season({ scout, rival }: { scout: Scout; rival: Rival }) {
  const won = scout.met.filter(([a, b]) => a > b).length;
  return (
    <>
      {scout.games.length > 0 && (
        <ol className="pg-series">
          {scout.games.map((g, i) => (
            <li key={i} className={g.us > g.them ? 'up' : 'dn'}>
              <span>Game {i + 1}</span>
              <b>
                {g.us > g.them ? 'You won' : 'You lost'} {Math.max(g.us, g.them)}–{Math.min(g.us, g.them)}
              </b>
              <small>
                {g.top && `${g.top.name} ${g.top.pts} points. `}
                {g.his?.map((x) => `${x}. `)}
              </small>
            </li>
          ))}
        </ol>
      )}
      <dl className="pg-kv">
        {(
          [
            ['Season', `${scout.wins}–${scout.losses}, ${ordinal(scout.seed)} seed`],
            [`${rival.code} score`, `${scout.scores.v.toFixed(1)} a game, ${ordinal(scout.scores.rank)} in the league`],
            [`${rival.code} allow`, `${scout.allows.v.toFixed(1)} a game, ${ordinal(scout.allows.rank)} in the league`],
            ['Against you', scout.met.length ? `You won ${won} of ${scout.met.length}` : 'No games'],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {scout.matchup.map((x) => (
        <p key={x} className="pg-fact">
          {x}
        </p>
      ))}
    </>
  );
}

export default function PlanReport({ match, rival, usual, scout, onStart, other }: { match: Match; rival: Rival; usual: Usual | null; scout?: Scout; onStart: (p: Plan) => void; other: { label: string; go: () => void } }) {
  const [a, b] = match.teams, [step, setStep] = useState<0 | 1>(0), [page, setPage] = useState<Page>('attack');
  // in a series your last plan is still on the board
  const [plan, setPlan] = useState<Draft>({ stop: starOf(menOf(b.five)).id, star: starOf(menOf(a.five)).id, hunt: weakOf(b.five).id, ...match.seen }), ready = plan.defense && plan.attack, to = (s: 0 | 1) => (setStep(s), window.scrollTo(0, 0));
  const pages = (Object.keys(PAGE) as Page[]).filter((k) => k !== 'season' || scout);
  const [who, setWho] = useState<PlayerSpan | null>(null), close = useCallback(() => setWho(null), []);
  if (who) {
    const mean = scout ? scout.lines[who.id] : usual?.lines[b.men.includes(who) ? 1 : 0][who.id];
    const rows: PlayerRow[] = [...(mean ? [{ name: scout ? 'Season' : 'Usually', line: scout ? mean : rested(mean), mean: true }] : []), ...(scout?.nights ?? []).flatMap((g) => g.lines.filter((l) => l.spanId === who.id).map((l) => ({ name: `Game ${g.game}`, line: l.line })))];
    return <PlayerPage p={who} rows={rows} ranks={scout?.ranks[who.id]} match={match} onClose={close} />;
  }
  return (
    <main className="pg-before" data-step={step}>
      <section className="pg-report">
        <header>
          <TeamLogo name={rival.team} size={64} />
          <div>
            <h1>Scouting report</h1>
            <p>
              <b>{rival.team}</b>
              {rival.alias && !scout && `, coached by ${rival.alias}`}
            </p>
            {scout && (
              <p>
                {scout.title}. {scout.status}
              </p>
            )}
          </div>
        </header>
        <div className="pg-tabs" role="tablist" aria-label="Scouting report" style={{ gridTemplateColumns: `repeat(${pages.length}, minmax(0, 1fr))` }}>
          {pages.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={k === page} className={cx(k === page && 'on')} onClick={() => (buzz(8), setPage(k))}>
              {PAGE[k]}
            </button>
          ))}
        </div>
        {page !== 'season' && <p className="pg-tap">Tap a player to open his profile</p>}
        {page === 'attack' ? <Attack match={match} usual={usual} scout={scout} open={setWho} /> : page === 'defense' ? <Defense match={match} open={setWho} /> : page === 'bench' ? <Bench match={match} scout={scout} open={setWho} /> : <Season scout={scout!} rival={rival} />}
      </section>
      <section className="pg-plan">
        <header>
          <h1>Your plan</h1>
          <button type="button" onClick={() => to(0)}>
            Report
          </button>
        </header>
        {match.seen && <p className="pg-seen">They prepare for what you did last.</p>}
        <ul className="pg-own" aria-label="Your five">
          {menOf(a.five).map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => (buzz(8), setWho(p))}>
                <Face p={p} />
                <b>{nameOf(p)}</b>
                <span>
                  OFF <b>{offenseRatingGrade(p)}</b>
                </span>
                <span>
                  DEF <b>{defenseRatingGrade(p)}</b>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <Choices mine={a.five} his={b.five} plan={plan} set={(x) => setPlan((p) => ({ ...p, ...x }))} />
      </section>
      <div className="pg-go">
        <button type="button" className="btn go first" onClick={() => (buzz(8), to(1))}>
          Make the plan
        </button>
        <button type="button" className="btn go second" disabled={!ready} onClick={() => (buzz(12), onStart(plan as Plan))}>
          Tip off
        </button>
        <button type="button" className="btn line" onClick={other.go}>
          {other.label}
        </button>
      </div>
    </main>
  );
}
