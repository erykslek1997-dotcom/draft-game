import { Fragment, useEffect, useMemo, useState } from 'react';
import type { PlayerSpan } from '../data/schema';
import { getHeightInches } from '../data/heightLookup';
import { headshotUrl } from '../data/headshots';
import { surnameOf } from '../data/nicknames';
import type { BoxLineStats } from '../engine/liveGame';
import { defenderFile } from '../engine/defenderFile';
import { groupOf, ownPlays, ownShots, ownStops, playsLike, type Compared } from '../engine/playerFacts';
import { playerFile } from '../engine/playerFile';
import { attackFacts, defenseFacts, type Fact } from '../engine/playerNumbers';
import { realSpan } from '../engine/realAdvancedLookup';
import { spanAwards } from '../engine/spanAwards';
import { teamsForSpan } from '../engine/spanTeams';
import '../night/player.css';
import { useBack } from '../night/back';
import { bandStyle, buzz, cx } from '../night/ui';
import { Face } from './PlanPieces';
import { ordinal, RANKED, type Scout } from './planScout';
import { nameOf } from './planWords';

/** A row of his numbers here: the season, or one night of the series. */
export interface PlayerRow {
  name: string;
  line: BoxLineStats;
  /** An average: with one decimal. */
  mean?: boolean;
}
const yearsOf = (p: PlayerSpan) => p.spanLabel.replace('-', '–');
const share = (v: number) => `${Math.round(v * 100)}%`;
const per = (a: number, b: number, least = 0.5) => (b >= least ? share(a / b) : '–');
/** His numbers, the season's or a night's, and what he really did in the years on his card. */
const COLUMNS: [name: string, of: (l: BoxLineStats, mean?: boolean) => string, wide?: boolean][] = (() => {
  const n = (k: keyof BoxLineStats) => (l: BoxLineStats, mean?: boolean) => (mean ? l[k].toFixed(1) : String(Math.round(l[k]))), of = (a: keyof BoxLineStats, b: keyof BoxLineStats) => (l: BoxLineStats, mean?: boolean) => (mean ? per(l[a], l[b]) : `${l[a]}/${l[b]}`);
  return [['Min', n('min'), true], ['Pts', n('pts')], ['Reb', n('reb')], ['Ast', n('ast')], ['Stl', n('stl')], ['Blk', n('blk')], ['TO', n('tov'), true], ['FG', of('fgm', 'fga')], ['3PT', of('tpm', 'tpa')], ['FT', of('ftm', 'fta'), true]];
})();
/** Steals and blocks before 1973 and threes before the line were never counted: a dash, as in the books. */
function realRow(p: PlayerSpan): string[] {
  const b = p.box, y = Number(p.spanLabel.slice(0, 4)), min = realSpan(p)?.mpg, f = (v: number) => v.toFixed(1);
  return [min ? f(min) : '–', f(b.ppg), f(b.rpg), f(b.apg), y >= 1973 ? f(b.spg) : '–', y >= 1973 ? f(b.bpg) : '–', '–', share(b.fgPct), b.threePA >= 0.1 && y >= 1979 ? share(b.threePct) : '–', share(b.ftPct)];
}
const CALLED: Record<(typeof RANKED)[number], string> = { pts: 'Points', reb: 'Rebounds', ast: 'Assists', stl: 'Steals', blk: 'Blocks' };
/** The season in five big numbers, and his place in the league where it is worth telling. */
function Season({ line, ranks }: { line: BoxLineStats; ranks?: Scout['ranks'][string] }) {
  const rest: [string, string][] = [['Field goals', per(line.fgm, line.fga)], ['Threes', per(line.tpm, line.tpa)]];
  return (
    <dl className="pp-season">
      <div>
        <dt>Minutes</dt>
        <dd>{line.min.toFixed(1)}</dd>
      </div>
      {RANKED.map((k) => (
        <div key={k}>
          <dt>{CALLED[k]}</dt>
          <dd>{line[k].toFixed(1)}</dd>
          {ranks?.[k] && <small>{ranks[k] === 1 ? 'first in the league' : `${ordinal(ranks[k]!)} in the league`}</small>}
        </div>
      ))}
      {rest.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
/** One row of a scale that is the same for all of them: the middle is a usual man, the dot is he. */
interface Row {
  what: string;
  /** -1 to 1. */
  at: number;
  word: string;
  says?: string;
}
const WORDS = (z: number) => (z >= 1.8 ? 'Far more' : z >= 0.6 ? 'More' : z > -0.6 ? 'Usual' : z > -1.8 ? 'Less' : 'Far less');
const clamp = (v: number) => Math.max(-1, Math.min(1, v));
const compared = (l: Compared[]): Row[] => l.map((x) => ({ what: x.what, at: clamp(x.z / 2.4), word: WORDS(x.z), says: x.says }));
function Scale({ title, ends, rows, judged }: { title?: string; ends: [string, string, string]; rows: Row[]; /** The right end is good and the left one bad: not only more or less. */ judged?: boolean }) {
  if (!rows.length) return null;
  return (
    <div className="pp-scale">
      {title && <h3>{title}</h3>}
      <p aria-hidden>
        {ends.map((x) => (
          <span key={x}>{x}</span>
        ))}
      </p>
      <dl>
        {rows.map((x) => (
          <div key={x.what} className={cx(judged && (x.at >= 0.16 ? 'up' : x.at <= -0.2 && 'dn'))}>
            <dt>{x.what}</dt>
            <dd>{x.word}</dd>
            <i aria-hidden style={{ ['--a' as string]: `${50 + Math.min(0, x.at) * 50}%`, ['--w' as string]: `${Math.abs(x.at) * 50}%`, ['--d' as string]: `${50 + x.at * 50}%` }} />
            {x.says && <dd className="says">{x.says}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}
/** What he really did in those years: a number, what it counts and who was next to him. */
function Facts({ of, years }: { of: Fact[]; years: string }) {
  if (!of.length) return null;
  return (
    <>
      <h3>{`In the NBA, ${years}`}</h3>
      <ul className="pp-facts">
        {of.map((x) => (
          <li key={x.says}>
            <b>{x.n}</b>
            <span>{x.says}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
/** Whom he can guard, and how to attack him. */
function Defends({ p }: { p: PlayerSpan }) {
  const file = useMemo(() => defenderFile(p), [p]), facts = useMemo(() => defenseFacts(p), [p]), stops = useMemo(() => ownStops(p), [p]);
  return (
    <>
      <article>
        <h2>How he defends</h2>
        <Traits of={file.badges} />
        <Facts of={facts} years={yearsOf(p)} />
        <h3>How to attack him</h3>
        <ol className="pp-ways">
          {file.attack.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
      </article>
      <section>
        <h2>Whom he can guard</h2>
        <Scale ends={['trouble', 'usual', 'strong']} judged rows={file.guards.map((x) => ({ what: x.who, at: clamp(x.v / 3), word: x.v >= 0.5 ? 'Strong' : x.v > -0.6 ? 'Usual' : x.v > -1.8 ? 'Some trouble' : 'Big trouble' }))} />
      </section>
      <section className="pp-row">
        <h2>{`Next to other ${groupOf(p)}`}</h2>
        <Scale ends={['less', 'usual', 'more']} rows={compared(stops)} />
      </section>
    </>
  );
}
const Traits = ({ of }: { of: { text: string; bad: boolean }[] }) => (
  <ul className="pp-traits" aria-label="What he is known for">
    {of.map((x) => (
      <li key={x.text} className={cx(x.bad && 'bad')}>
        {x.text}
      </li>
    ))}
  </ul>
);
function Plays({ p }: { p: PlayerSpan }) {
  const file = useMemo(() => playerFile(p), [p]), facts = useMemo(() => attackFacts(p), [p]), shots = useMemo(() => ownShots(p), [p]), plays = useMemo(() => ownPlays(p), [p]), like = useMemo(() => playsLike(p), [p]);
  return (
    <>
      <article>
        <h2>How he plays</h2>
        <Traits of={file.badges} />
        <Facts of={facts} years={yearsOf(p)} />
        <h3>Who played like him</h3>
        <ul className="pp-like">
          {like.map((x) => (
            <li key={x.id}>
              <Face p={x} />
              <b>{nameOf(x)}</b>
              <small>{yearsOf(x)}</small>
            </li>
          ))}
        </ul>
      </article>
      {shots.length + plays.length > 0 && (
        <section>
          <h2>{`Next to other ${groupOf(p)}`}</h2>
          <Scale title="Shots he takes" ends={['less', 'usual', 'more']} rows={compared(shots)} />
          <Scale title="Alone and for the others" ends={['less', 'usual', 'more']} rows={compared(plays)} />
        </section>
      )}
    </>
  );
}
export type End = 'attack' | 'defense';
const ENDS: Record<End, string> = { attack: 'Attack', defense: 'Defense' };
/**
 * Everything about one player on a page of his own (2026-12-27, the user: "po kliknięciu w profil gracza może otworzyć się nowa strona"):
 * his season, how he plays and who plays like him, how he defends and how to attack him, and all his numbers. Who guards him is up to the board of the plan (`PlanBoard.tsx`).
 */
export default function PlayerPage({ p, rows, ranks, first: from = 'attack', onClose }: { p: PlayerSpan; rows: PlayerRow[]; ranks?: Scout['ranks'][string]; /** Which end you came to read about. */ first?: End; onClose: () => void }) {
  const [end, setEnd] = useState<End>(from);
  useBack(onClose);
  useEffect(() => {
    const y = window.scrollY, esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.scrollTo(0, 0);
    window.addEventListener('keydown', esc);
    return () => (window.removeEventListener('keydown', esc), window.scrollTo(0, y));
  }, [onClose]);
  const last = surnameOf(p.playerName), first = p.playerName.slice(0, p.playerName.lastIndexOf(last)).trim(), src = headshotUrl(p.playerName), tall = getHeightInches(p.playerName), awards = spanAwards(p.playerName, p.spanLabel), years = yearsOf(p), line = playerFile(p).line, mean = rows.find((x) => x.mean);
  const facts = [p.primaryPosition, tall && `${Math.floor(tall / 12)}′${tall % 12}″`, [...new Set(teamsForSpan(p).map((t) => t.code))].join(', '), years].filter(Boolean);
  return (
    <main className="pp" style={bandStyle(p)}>
      <header>
        <button type="button" onClick={onClose}>
          ← Back
        </button>
        <div>
          <h1 style={{ ['--n' as string]: Math.max(6, last.length) }}>
            <span>{first}</span> {last}
          </h1>
          <p>{facts.join(' · ')}</p>
          {awards.length > 0 && <p className="won">{awards.map((x, i) => <Fragment key={x}>{i > 0 && ' '}<span>{x}{i < awards.length - 1 && ' ·'}</span></Fragment>)}</p>}
        </div>
        {src && <img src={src} alt="" />}
      </header>
      {line && <p className="pp-line">{line}</p>}
      {mean && <Season line={mean.line} ranks={ranks} />}
      <div className="pg-tabs pp-ends" role="tablist" aria-label="Which end of the floor" style={{ gridTemplateColumns: '1fr 1fr' }}>
        {(Object.keys(ENDS) as End[]).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={k === end} className={cx(k === end && 'on')} onClick={() => (buzz(8), setEnd(k))}>
            {ENDS[k]}
          </button>
        ))}
      </div>
      {end === 'attack' ? <Plays p={p} /> : <Defends p={p} />}
      <section className="pp-all">
        <h2>His numbers</h2>
        <table>
          <thead>
            <tr>
              <th />
              {COLUMNS.map(([x, , wide]) => (
                <th key={x} scope="col" className={cx(wide && 'wide')}>
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.name}>
                <th scope="row">{x.name}</th>
                {COLUMNS.map(([k, of, wide]) => (
                  <td key={k} className={cx(wide && 'wide')}>
                    {of(x.line, x.mean)}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">{`NBA ${years.slice(2)}`}</th>
              {realRow(p).map((v, i) => (
                <td key={COLUMNS[i][0]} className={cx(COLUMNS[i][2] && 'wide')}>
                  {v}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </section>
    </main>
  );
}
