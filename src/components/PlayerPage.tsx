import { useEffect, useMemo } from 'react';
import type { PlayerSpan } from '../data/schema';
import { getHeightInches } from '../data/heightLookup';
import { headshotUrl } from '../data/headshots';
import { surnameOf } from '../data/nicknames';
import { gameThree, type BoxLineStats } from '../engine/liveGame';
import { whereFrom, type Match } from '../engine/planGame';
import { playerFile } from '../engine/playerFile';
import { spanAwards } from '../engine/spanAwards';
import { teamsForSpan } from '../engine/spanTeams';
import '../night/player.css';
import { bandStyle, cx } from '../night/ui';
import { manWords } from './planMan';
import { Heat } from './PlanPieces';

/** A row of his numbers here: the season, or one night of the series. */
export interface PlayerRow {
  name: string;
  line: BoxLineStats;
  /** An average: with one decimal. */
  mean?: boolean;
}
const share = (v: number) => `${Math.round(v * 100)}%`;
/**
 * Everything about one player on a page of his own (2026-12-27, the user: "po kliknięciu w profil gracza może otworzyć się nowa strona"):
 * what he is good and bad at, what he means for this match (`planMan.ts`), how he plays, and what he does in this league.
 */
export default function PlayerPage({ p, rows, match, onClose }: { p: PlayerSpan; rows: PlayerRow[]; match?: Match; onClose: () => void }) {
  useEffect(() => {
    const y = window.scrollY, esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.scrollTo(0, 0);
    window.addEventListener('keydown', esc);
    return () => (window.removeEventListener('keydown', esc), window.scrollTo(0, y));
  }, [onClose]);
  const sheet = useMemo(() => (match ? manWords(match, p) : []), [match, p]);
  const file = playerFile(p), last = surnameOf(p.playerName), first = p.playerName.slice(0, p.playerName.lastIndexOf(last)).trim(), src = headshotUrl(p.playerName), tall = getHeightInches(p.playerName), from = whereFrom(p), three = gameThree(p), awards = spanAwards(p.playerName, p.spanLabel);
  const facts = [p.primaryPosition, tall && `${Math.floor(tall / 12)}′${tall % 12}″`, [...new Set(teamsForSpan(p).map((t) => t.code))].join(', '), p.spanLabel.replace('-', '–')].filter(Boolean), n = (v: number, mean?: boolean) => (mean ? v.toFixed(1) : String(v));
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
      <ul className="pp-traits" aria-label="What he is known for">
        {file.badges.map((x) => (
          <li key={x.text} className={cx(x.bad && 'bad')}>
            {x.text}
          </li>
        ))}
      </ul>
      <article>
        {sheet.length > 0 && (
          <>
            <h2>In this match</h2>
            <dl className="pg-kv">
              {sheet.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
        <h2>How he plays</h2>
        <p>{file.text.join(' ')}</p>
      </article>
      <section>
        <h3>Where he shoots from here</h3>
        <div className="pp-shots">
          <Heat p={p} />
          <dl>
            {(
              [
                ['At the rim', share(from.rim), ''],
                ['Mid-range', share(from.mid), ''],
                ['Threes', share(from.three), from.three >= 0.05 ? `makes ${share(three.pct)}` : ''],
              ] as const
            ).map(([k, v, more]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>
                  {v} {more && <small>{more}</small>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {rows.length > 0 && (
          <>
            <h3>In this league</h3>
            <table>
              <thead>
                <tr>
                  <th />
                  {['Pts', 'Reb', 'Ast', 'FG', '3PT'].map((x) => (
                    <th key={x} scope="col">
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name}>
                    <th scope="row">{r.name}</th>
                    <td>{n(r.line.pts, r.mean)}</td>
                    <td>{n(r.line.reb, r.mean)}</td>
                    <td>{n(r.line.ast, r.mean)}</td>
                    <td>{r.mean ? share(r.line.fgm / Math.max(1, r.line.fga)) : `${r.line.fgm}/${r.line.fga}`}</td>
                    <td>{r.mean ? (r.line.tpa >= 0.5 ? share(r.line.tpm / r.line.tpa) : '–') : `${r.line.tpm}/${r.line.tpa}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </main>
  );
}
