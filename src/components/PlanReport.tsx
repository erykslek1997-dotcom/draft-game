import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { PlayerSpan } from '../data/schema';
import { gameThree, type BoxLineStats } from '../engine/liveGame';
import { assistantPlan, coachOf, freshOf, longestOf, meantFor, menOf, NIGHTS, preyOf, rumorOf, samePlan, starOf, stateOf, weakOf, type Match, type Plan, type Usual } from '../engine/planGame';
import type { Lineup } from '../engine/bestFive';
import { aimOf, surprises } from '../engine/planTargets';
import { chaser } from '../engine/defenderFile';
import { styleOn } from '../engine/seasonStyle';
import type { TeamFact } from '../engine/teamFacts';
import { defenseRatingGrade, offenseRatingGrade } from '../engine/ratingScale';
import { useBack } from '../night/back';
import { buzz, Count, cx } from '../night/ui';
import PlanBoard from './PlanBoard';
import { HomeIn, Face, Heat, Sketch, Tabs, Up, years, type Draft, type Rival } from './PlanPieces';
import { useWide } from './useWide';
import { ordinal, type Scout } from './planScout';
import Subs from './PlanSubs';
import { blocks, getsBack, guardWord, names, runs, top } from './planFacts';
import { reportGuards, reportSays, type Said } from './askWords';
import { coachAttacks, coachDefends } from './planTalk';
import { attacksHow, capital, COACH, defendsHow, everybody, MOST, nameOf, REACTS, teamNumbers, THING } from './planWords';
import PlayerPage, { type End, type PlayerRow } from './PlayerPage';
import { TeamLogo } from './TeamLogo';

/**
 * Before the tip two screens (2026-12-27, the user: "przeglądamy co wiemy o przeciwniku i powinniśmy mieć kolejny ekran gdzie wszystko
 * sobie ustawiamy"). First what your scouts know about them, facts and not advice: how they score, how they defend, who comes in, and how
 * they got here, one of the four at a time on a phone. Then your plan (`PlanBoard.tsx`).
 */
type Page = 'series' | 'attack' | 'defense' | 'bench' | 'coach' | 'season';
const PAGE: Record<Page, string> = { series: 'Series', attack: 'Attack', defense: 'Defense', bench: 'Bench', coach: 'Coach', season: 'Season' };

function Numbers({ of }: { of: [name: string, big: ReactNode, unit: string, more: string][] }) {
  return (
    <dl className="pg-numbers">
      {of.map(([name, big, unit, more]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>
            {big ?? '\u00a0'} {unit && big !== null && <small>{unit}</small>}
          </dd>
          <dd>{more}</dd>
        </div>
      ))}
    </dl>
  );
}
/**
 * A usual night of `usualOf`, where nobody is ever taken out, with the minutes a starter really gets. A dozen nights of three threes each
 * can say 58% of a man who makes 39%: so few tries are weighed against what he makes over a career of them.
 */
const rested = (l: BoxLineStats, p: PlayerSpan) => {
  const tpm = l.tpa ? (l.tpa * (l.tpm * NIGHTS + SURE * gameThree(p).pct)) / (l.tpa * NIGHTS + SURE) : 0, off = tpm - l.tpm;
  return Object.fromEntries(Object.entries({ ...l, tpm, fgm: l.fgm + off, pts: l.pts + 3 * off }).map(([k, v]) => [k, (v * (meantFor(p) + 2)) / 48])) as unknown as BoxLineStats;
};
const SURE = 150;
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
      {/* a busy phone has their numbers a moment later: the words wait for them */}
      <strong>
        {right[0] ?? ' '}
        <small className={cx(right[0] === null && 'wait')}>{right[1]}</small>
      </strong>
      {heat && <Heat p={p} />}
      <i className="pg-more" aria-hidden="true" />
      </button>
    </li>
  );
}
function Attack({ match, usual, scout, open }: { match: Match; usual: Usual | null; scout?: Scout; open: Open }) {
  const his = menOf(match.teams[1].five), n = usual && teamNumbers(usual, 1, his), most = (v: number) => `most teams ${v}`;
  const said: Said = new Set(), says = his.map((p) => reportSays(p, said));
  const of = (p: PlayerSpan) => (scout ? scout.lines[p.id] : usual ? rested(usual.lines[1][p.id], p) : undefined), show = (v?: number) => (v === undefined ? null : <Count v={v} from={0} ms={600} />);
  return (
    <>
      <ul className="pg-men">
        {his.map((p, i) => (
          <Man key={p.id} p={p} line={says[i]} right={[show(of(p)?.pts), 'points']} heat open={open} />
        ))}
      </ul>
      <Numbers of={[['At the rim', show(n?.rim), 'shots', most(MOST.rim)], ['From three', show(n?.threes), 'shots', most(MOST.threes)], ['On the break', show(n?.breaks), 'points', most(MOST.breaks)]]} />
    </>
  );
}
function Facts({ of }: { of: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="pg-kv">
      {of.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
function Defense({ match, open }: { match: Match; open: Open }) {
  const his = menOf(match.teams[1].five), weak = weakOf(match.teams[1].five), [arc] = top(his, chaser), last = top(his, (p) => -runs(p) - 0.5 * chaser(p))[0], said: Said = new Set(), says = his.map((p) => reportGuards(p, p === weak, said));
  return (
    <>
      <ul className="pg-men">
        {his.map((p, i) => (
          <Man key={p.id} p={p} line={says[i]} right={[defenseRatingGrade(p), 'defense']} open={open} />
        ))}
      </ul>
      <Facts
        of={[
          ['At the rim', blocks(his)],
          ['Best on the ball', `${nameOf(arc)}, ${guardWord(arc)}`],
          ['Getting back', `${names(top(his, getsBack, 2))} first, ${nameOf(last)} last`],
        ]}
      />
    </>
  );
}
function Bench({ match, scout, open }: { match: Match; scout?: Scout; open: Open }) {
  const t = match.teams[1], first = menOf(t.five), men = t.men.filter((p) => !first.includes(p) && !t.deep?.includes(p.id)), said: Said = new Set(), says = men.map((p) => reportSays(p, said));
  return (
    <ul className="pg-men">
      {men.map((p, i) => {
        const l = scout?.lines[p.id];
        return <Man key={p.id} p={p} line={<>{says[i]}<i>Offense {offenseRatingGrade(p)}, defense {defenseRatingGrade(p)}</i></>} right={l ? [Math.round(l.min), 'min'] : [p.primaryPosition, '']} heat open={open} />;
      })}
    </ul>
  );
}
/** What the man on their bench always does. */
function Habits({ match }: { match: Match }) {
  const c = coachOf(match), [a, b] = match.teams, all = match.home?.known ? ' They have played it all season.' : '', rows = [
    ['Opens with', COACH.defense[c.opens], `d-${c.opens}`, match.home?.ready ? 'He has seen how you attack, and he is ready for it.' : `${coachDefends(b.five, a.five, c.opens)}${all}`, c.opens],
    ['Attacks with', `${COACH.attack[c.plays]}${c.tempo ? `. ${COACH.tempo[c.tempo]}` : ''}`, `a-${c.plays}`, `${coachAttacks(b.five, a.five, c.plays)}${all}`, c.plays],
    ['When 8 behind', COACH.defense[c.behind], `d-${c.behind}`, coachDefends(b.five, a.five, c.behind), null],
    ['In a time-out', COACH.temper[c.temper], null, null, null],
  ] as const;
  return (
    <ul className="pg-habits">
      {rows.map(([when, what, sketch, says, way]) => (
        <li key={when} className={cx(!sketch && 'plain')}>
          {sketch && <Sketch on={sketch} />}
          <small>{when}</small>
          <b>
            {what}
            {match.home && way && <HomeIn of={way} />}
          </b>
          {says && <span>{says}</span>}
        </li>
      ))}
    </ul>
  );
}
/** From the second game on: what happened, what he did in the last one, and what he is like after such a game. What he does tonight is for you to guess. */
function Series({ match, scout }: { match: Match; scout?: Scout }) {
  const c = coachOf(match), men = everybody(match), last = match.before?.[match.before.length - 1], won = !!last && last.margin < 0;
  // what they have seen of you, whatever surprises anybody
  const known = [...new Set((match.before ?? []).flatMap((g) => g.plans[0].map((s) => s.plan.defense)))].filter(surprises).map((d) => ({ d, left: freshOf(match, [], 0, d) / Math.max(0.01, freshOf({}, [], 0, d)) }));
  return (
    <>
      <ol className="pg-series">
        {(scout?.games ?? []).map((g, i) => (
          <li key={i} className={g.us > g.them ? 'up' : 'dn'}>
            <span>Game {i + 1}</span>
            <b>
              {g.us > g.them ? 'You won' : 'You lost'} {Math.max(g.us, g.them)}–{Math.min(g.us, g.them)}
            </b>
            <small>{g.top && `${g.top.name} ${g.top.pts} points.`}</small>
          </li>
        ))}
      </ol>
      {last && (
        <>
          <h3 className="pg-stood">What they did last time</h3>
          <ol className="pg-log">
            <li className="head">
              <span>Time</span>
              <span>Defense</span>
              <span>Attack</span>
            </li>
            {(last.plans[1].filter((s) => s.minutes >= 4).length ? last.plans[1].filter((s) => s.minutes >= 4) : last.plans[1]).map((s, i) => (
              <li key={i}>
                <span>{Math.max(1, Math.round(s.minutes))} min</span>
                <b>{capital(defendsHow(s.plan, men))}</b>
                <b>{capital(attacksHow(s.plan, men))}</b>
              </li>
            ))}
          </ol>
        </>
      )}
      <Facts
        of={[
          ...(last ? [[won ? 'After a win' : 'After a loss', REACTS[c.temper][won ? 0 : 1]] as const] : []),
          ['When 8 behind', COACH.defense[c.behind]] as const,
          ...known.map(({ d, left }) => [`Your ${THING[d]}`, left > 0.75 ? 'Still new to them' : left > 0.2 ? 'They have seen it' : 'They know it by now'] as const),
        ]}
      />
    </>
  );
}
/** What a team stood out with in the season, the loudest three: a number and who was next to it. */
function Stood({ l, head }: { l: TeamFact[]; head: string }) {
  return (
    l.length > 0 && (
      <>
        <h3 className="pg-stood">{head}</h3>
        <ul className="pp-facts">
          {l.slice(0, 3).map((x) => (
            <li key={x.key} className={cx(!x.good && 'dn')}>
              <b>{x.n}</b>
              <span>{x.says}</span>
            </li>
          ))}
        </ul>
      </>
    )
  );
}
function Season({ scout, rival }: { scout: Scout; rival: Rival }) {
  const won = scout.met.filter(([a, b]) => a > b).length;
  return (
    <>
      <Facts
        of={[
          ['Season', `${scout.wins}–${scout.losses}, ${ordinal(scout.seed)} seed`],
          [`${rival.code} score`, `${scout.scores.v.toFixed(1)} a game, ${ordinal(scout.scores.rank)} in the league`],
          [`${rival.code} allow`, `${scout.allows.v.toFixed(1)} a game, ${ordinal(scout.allows.rank)} in the league`],
          ['Against you', scout.met.length ? `You won ${won} of ${scout.met.length}` : 'No games'],
        ]}
      />
      <Stood l={scout.facts[1]} head="They stood out with" />
      <Stood l={scout.facts[0]} head="And you with" />
    </>
  );
}

export default function PlanReport({ match, rival, usual, head, scout, first, onStart, other }: { /** From the questions: where to begin, and the plan their answers make. */ first?: { step: 0 | 1; plan: Plan }; match: Match; rival: Rival; usual: Usual | null; head?: string; scout?: Scout; onStart: (p: Plan, close?: string[], sim?: boolean) => void; other: { label: string; go: () => void } }) {
  const [a, b] = match.teams, blind = !!match.house?.blind, own = match.home?.style ?? match.house?.style, [step, setStep] = useState<0 | 1>(blind ? 1 : (first?.step ?? 0)), last1 = match.before?.[match.before.length - 1], later = !!last1 || !!scout?.games.length, [page, setPage] = useState<Page>(later ? 'series' : 'attack'), wide = useWide();
  // in a series your last plan is still on the board, all season the way you play; before that your assistant's. And people talk about what they saw at practice
  const yours = last1?.plans[0][last1.plans[0].length - 1]?.plan ?? (own && styleOn(own, a.five, b.five)), his = useMemo(() => (yours ? null : (first?.plan ?? assistantPlan(match))), [match, !yours]); // eslint-disable-line react-hooks/exhaustive-deps
  const [plan, setPlan] = useState<Draft>({ stop: starOf(menOf(b.five)).id, star: starOf(menOf(a.five)).id, hunt: preyOf(a.five, b.five).id, ...(yours ?? his) }), rumor = useMemo(() => rumorOf(match, stateOf(match, [])), [match]), ready = plan.defense && plan.attack, to = (s: 0 | 1) => (setStep(s), window.scrollTo(0, 0));
  const back = blind || first?.step ? other.go : () => to(0);
  useBack(step === 1 && !blind && back);
  // before the tip you know what their coach always does, or did last time, not what he will do tonight
  const theirs = useMemo((): Plan | undefined => (blind ? undefined : last1 ? longestOf(last1.plans[1]) : { defense: coachOf(match).opens, attack: 'inside', star: '', hunt: '', ...aimOf(coachOf(match).opens, menOf(a.five)) }), [match, a.five, last1, blind]), [last, setLast] = useState<Lineup>(), [subs, setSubs] = useState(false);
  const pages = (Object.keys(PAGE) as Page[]).filter((k) => (k === 'season' ? scout : k === 'series' ? later : k === 'bench' ? b.men.length > 5 : k !== 'coach' || !last1));
  const [read, setRead] = useState<{ p: PlayerSpan; end: End } | null>(null), who = read?.p, close = useCallback(() => setRead(null), []), setWho = (p: PlayerSpan, end: End = 'attack') => setRead({ p, end });
  if (who) {
    const mean = scout ? scout.lines[who.id] : usual?.lines[b.men.includes(who) ? 1 : 0][who.id];
    const rows: PlayerRow[] = [...(mean ? [{ name: scout ? 'Season' : 'Usually', line: scout ? mean : rested(mean, who), mean: true }] : []), ...(scout?.nights ?? []).flatMap((g) => g.lines.filter((l) => l.spanId === who.id).map((l) => ({ name: `Game ${g.game}`, line: l.line })))];
    return <PlayerPage p={who} rows={rows} ranks={scout?.ranks[who.id]} first={read!.end} onClose={close} />;
  }
  const show: Record<Page, () => ReactNode> = { series: () => <Series match={match} scout={scout} />, attack: () => <Attack match={match} usual={usual} scout={scout} open={setWho} />, defense: () => <Defense match={match} open={(p) => setWho(p, 'defense')} />, bench: () => <Bench match={match} scout={scout} open={setWho} />, coach: () => <Habits match={match} />, season: () => <Season scout={scout!} rival={rival} /> };
  const tip = (sim?: boolean) => (buzz(12), onStart(plan as Plan, last && menOf(last).map((p) => p.id), sim));
  const go = (
    <div className="pg-go">
      <button type="button" className="btn go" disabled={!ready} onClick={() => tip()}>
        Tip off
      </button>
      <button type="button" className="btn line" disabled={!ready} onClick={() => tip(true)}>
        Sim
      </button>
      {wide && (
        <button type="button" className="btn line" onClick={back}>
          Back
        </button>
      )}
    </div>
  );
  if (step)
    return (
      <main className="pg-before pg-plan">
        <h1>
          {!wide && <Up onBack={back} />}
          Game plan
        </h1>
        {his && !first && samePlan(plan as Plan, his) && <p className="pg-seen">Your assistant set this plan. Change what you like.</p>}
        {blind && <p className="pg-seen">{rival.team} let nobody near their practice. There is no scouting report.</p>}
        {rumor && (
          <p className="pg-seen">
            {rumor.end === 'both' ? 'Your scout saw their practice: they' : 'Rumor from their practice: they'} {rumor.end !== 'attack' && defendsHow(rumor.plan, everybody(match))}
            {rumor.end === 'both' && ' and '}
            {rumor.end !== 'defense' && attacksHow({ ...rumor.plan, tempo: undefined }, everybody(match))}.
          </p>
        )}
        <PlanBoard
          match={match}
          mine={a.five}
          his={b.five}
          plan={plan}
          theirs={theirs}
          set={(x) => setPlan((p) => ({ ...p, ...x }))}
          open={setWho}
          under={a.men.length > 5 && (
            <button type="button" className="pg-subs" onClick={() => setSubs(true)}>
              {last && <span className="faces">{menOf(last).map((p) => <Face key={p.id} p={p} size="sm" />)}</span>}
              <span>
                <b>Closing five</b>
                <small>{last ? 'The last six minutes, if it is close' : 'Your assistant picks it'}</small>
              </span>
              <u>Change</u>
            </button>
          )}
          go={go}
        />
        {subs && <Subs match={match} five={last ?? a.five} onClose={(f) => (setSubs(false), menOf(f).some((p, i) => p !== menOf(a.five)[i]) || last ? setLast(f) : undefined)} />}
      </main>
    );
  const on = (
    <div className="pg-go">
      <button type="button" className="btn go" onClick={() => (buzz(8), to(1))}>
        Make the plan
      </button>
      {ready && (
        <button type="button" className="btn line" onClick={() => tip()}>
          Tip off
        </button>
      )}
      {wide && (
        <button type="button" className="btn line" onClick={other.go}>
          {other.label}
        </button>
      )}
    </div>
  );
  return (
    <main className="pg-before pg-report">
      <header>
        {!wide && <Up onBack={other.go} />}
        <TeamLogo name={rival.team} size={wide ? 64 : 52} />
        <div>
          <h1>Scouting report</h1>
          <p>
            <b>{rival.team}</b>
            {rival.alias && !head && `, coached by ${rival.alias}`}
          </p>
          {head && <p>{head}</p>}
        </div>
      </header>
      {!wide && (
        <Tabs label="Scouting report" of={pages.map((k) => ({ k, name: PAGE[k] }))} on={page} onPick={setPage} />
      )}
      {(wide || (page !== 'season' && page !== 'coach' && page !== 'series')) && <p className="pg-tap">Tap a player to open his profile</p>}
      {wide ? (
        <div className="pg-all">
          {[pages.filter((_, i) => i === 0 || i === 2), pages.filter((_, i) => i === 1 || i > 2)].map((l, i) => (
            <div key={i}>
              {l.map((k) => (
                <section key={k}>
                  <h2>{PAGE[k]}</h2>
                  {show[k]()}
                </section>
              ))}
              {/* under the shorter column, where the eye ends up (2026-12-30, the user's arrow) */}
              {i === 1 && on}
            </div>
          ))}
        </div>
      ) : (
        <>
          {show[page]()}
          {on}
        </>
      )}
    </main>
  );
}
