import { useEffect, useMemo } from 'react';
import type { PlayerSpan } from '../data/schema';
import { getHeightInches } from '../data/heightLookup';
import { headshotUrl } from '../data/headshots';
import { surnameOf } from '../data/nicknames';
import type { BoxLineStats } from '../engine/liveGame';
import type { Match } from '../engine/planGame';
import { groupOf, ownPlays, ownShots, playsLike, type Compared } from '../engine/playerFacts';
import { playerFile } from '../engine/playerFile';
import { realSpan } from '../engine/realAdvancedLookup';
import { spanAwards } from '../engine/spanAwards';
import { teamsForSpan } from '../engine/spanTeams';
import '../night/player.css';
import { bandStyle, cx } from '../night/ui';
import PlayerMatch from './PlayerMatch';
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
/** Him and the others at his position in the same years: a bar for him, a line where they are. */
function Bars({ title, rows }: { title: string; rows: Compared[] }) {
  if (!rows.length) return null;
  const top = Math.max(...rows.flatMap((x) => [x.his, x.others])) * 1.04;
  return (
    <div className="pp-bars">
      <h3>{title}</h3>
      <dl>
        {rows.map((x) => (
          <div key={x.what}>
            <dt>{x.what}</dt>
            <dd>
              <b>{share(x.his)}</b> <span>others {share(x.others)}</span>
            </dd>
            <i aria-hidden style={{ ['--v' as string]: x.his / top, ['--o' as string]: x.others / top }} />
          </div>
        ))}
      </dl>
    </div>
  );
}
/**
 * Everything about one player on a page of his own (2026-12-27, the user: "po kliknięciu w profil gracza może otworzyć się nowa strona"):
 * his season, what he means for this match to try out (`PlayerMatch.tsx`), how he plays and who plays like him, and all his numbers.
 */
export default function PlayerPage({ p, rows, ranks, match, onClose }: { p: PlayerSpan; rows: PlayerRow[]; ranks?: Scout['ranks'][string]; match: Match; onClose: () => void }) {
  useEffect(() => {
    const y = window.scrollY, esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.scrollTo(0, 0);
    window.addEventListener('keydown', esc);
    return () => (window.removeEventListener('keydown', esc), window.scrollTo(0, y));
  }, [onClose]);
  const file = useMemo(() => playerFile(p), [p]), shots = useMemo(() => ownShots(p), [p]), plays = useMemo(() => ownPlays(p), [p]), like = useMemo(() => playsLike(p), [p]);
  const last = surnameOf(p.playerName), first = p.playerName.slice(0, p.playerName.lastIndexOf(last)).trim(), src = headshotUrl(p.playerName), tall = getHeightInches(p.playerName), awards = spanAwards(p.playerName, p.spanLabel), years = p.spanLabel.replace('-', '–'), mean = rows.find((x) => x.mean);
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
          {awards.length > 0 && <p className="won">{awards.join(' · ')}</p>}
        </div>
        {src && <img src={src} alt="" />}
      </header>
      {mean && <Season line={mean.line} ranks={ranks} />}
      <PlayerMatch key={p.id} match={match} p={p} />
      <article>
        <h2>How he plays</h2>
        <ul className="pp-traits" aria-label="What he is known for">
          {file.badges.map((x) => (
            <li key={x.text} className={cx(x.bad && 'bad')}>
              {x.text}
            </li>
          ))}
        </ul>
        <p>{file.text.join(' ')}</p>
        <h3>Who played like him</h3>
        <ul className="pp-like">
          {like.map((x) => (
            <li key={x.id}>
              <Face p={x} />
              <b>{nameOf(x)}</b>
              <small>{x.spanLabel.replace('-', '–')}</small>
            </li>
          ))}
        </ul>
      </article>
      {shots.length + plays.length > 0 && (
        <section>
          <h2>{`Next to other ${groupOf(p)}`}</h2>
          <Bars title="Of all his shots" rows={shots} />
          <Bars title="Alone and for the others" rows={plays} />
        </section>
      )}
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
