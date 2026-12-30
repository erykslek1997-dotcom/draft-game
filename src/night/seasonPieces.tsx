import { useState, type CSSProperties, type ReactNode } from 'react';
import { initialAndSurname } from '../data/nicknames';
import type { PlayerSpan } from '../data/schema';
import { panelColor, panelInk } from './color';
import { leagueColors } from './league';
import { FitName, NFace, bandStyle, cx, fitForms } from './ui';

/**
 * 2026-12-23, the pieces the season screens share (mock-ups docs/mockups/season-2026-12-23; the
 * user on the old ones: "taki martwy ten ekran jest"): faces on the player's real team colour, rows
 * and panels in a league team's colour. Styles in `season.css`, all `sx-`.
 */

/** A league team's colour for a filled row (`--yc`, `--yi`) or panel (`--tc`, `--ti`). */
export function teamPanel(name: string): CSSProperties {
  const c = panelColor(leagueColors(name).bg);
  const ink = panelInk(c);
  return { '--yc': c, '--yi': ink, '--yt': c.startsWith('#') ? `${c}40` : 'rgba(236, 230, 215, 0.12)', '--tc': c, '--ti': ink } as CSSProperties;
}

/** A face in a round (or, `l`, square) frame of his real team's colour. */
export function SeasonFace({ span, size }: { span: PlayerSpan; size?: 'm' | 'l' }) {
  return (
    <span className={cx('sx-fc', size)} style={bandStyle(span)}>
      <NFace name={span.playerName} span={span} />
    </span>
  );
}

/** A player's name in the room there is: whole, then "A. Edwards", then "Edwards" (or the nickname). */
export function SeasonName({ span }: { span: PlayerSpan }) {
  return <FitName forms={fitForms(span.playerName, (shown) => [shown, initialAndSurname(shown), initialAndSurname(shown).replace(/^\S\. /, '')])} />;
}

export interface BoardRow {
  key: string;
  span: PlayerSpan;
  value: number;
  text: string;
  you: boolean;
  /** His name, opening his season card. */
  name: ReactNode;
  /** His league team's mark. */
  team: ReactNode;
}
export interface Board {
  title: string;
  /** What it takes to be on it: "400 shots up". */
  note?: string;
  rows: BoardRow[];
}

function Row({ row, i, top }: { row: BoardRow; i: number; top: number }) {
  return (
    <div className={cx('sx-rw', row.you && 'you')}>
      <span className="sx-i">{i}</span>
      <SeasonFace span={row.span} />
      <span className="sx-n">{row.name}</span>
      {row.team}
      <span className="sx-x">{row.text}</span>
      <i className="sx-bar" style={{ width: `${top > 0 ? Math.round((row.value / top) * 100) : 0}%` }} />
    </div>
  );
}

/** The leader boards: the first three as posters of their leader with four behind him, the rest as
 * a card of the leader with two behind. `you` colours your players' rows. */
export function LeaderBoards({ boards, you }: { boards: Board[]; you: string }) {
  // 2026-12-24 (the user, phone: "brakuje możliwości sprawdzenia więcej"): every board opens to its top 20 in place.
  const [open, setOpen] = useState<string[]>([]);
  const notes = boards.filter((b) => b.note).map((b, i) => `${i ? b.title.toLowerCase() : b.title} from ${b.note}`);
  return (
    <>
    <div className="sx-ldr" style={teamPanel(you)}>
      {boards.map(({ title, rows }, b) => {
        const lead = rows[0];
        const big = b < 3;
        const few = big ? 5 : 3;
        const all = open.includes(title);
        if (!lead)
          return (
            <section key={title}>
              <div className="sx-hd">
                <span className="sx-fc l" />
                <span>
                  <span className="sx-k">{title}</span>
                  <span className="sx-w">Nobody yet</span>
                </span>
                <span className="sx-v">–</span>
              </div>
            </section>
          );
        return (
          <section key={title}>
            {big ? (
              <div className="sx-po" style={bandStyle(lead.span)}>
                <span className="sx-k">{title}</span>
                <span className="sx-v">{lead.text}</span>
                <NFace name={lead.span.playerName} span={lead.span} />
                <span className="sx-nm">
                  {lead.name}
                  {lead.team}
                </span>
              </div>
            ) : (
              <div className="sx-hd">
                <SeasonFace span={lead.span} size="l" />
                <span style={{ minWidth: 0 }}>
                  <span className="sx-k">
                    {title}
                  </span>
                  <span className="sx-w">
                    {lead.name}
                    {lead.team}
                  </span>
                </span>
                <span className="sx-v">{lead.text}</span>
              </div>
            )}
            {rows.slice(1, all ? rows.length : few).map((r, i) => (
              <Row key={r.key} row={r} i={i + 2} top={lead.value} />
            ))}
            {rows.length > few && (
              <button type="button" className="sx-more" aria-expanded={all} aria-label={`${title}: ${all ? 'show less' : `top ${rows.length}`}`} onClick={() => setOpen(all ? open.filter((t) => t !== title) : [...open, title])}>
                {all ? 'Show less' : `Top ${rows.length}`}
              </button>
            )}
          </section>
        );
      })}
    </div>
    {notes.length > 0 && <p className="sx-foot">{notes.join(', ')}.</p>}
    </>
  );
}

/** A player's poster: a label, the number that matters, his face on his team's colour, his name under. */
export function PlayerPoster({ span, label, value, name, sub, team, children }: { span: PlayerSpan; label: ReactNode; value: ReactNode; name?: ReactNode; sub?: ReactNode; team?: ReactNode; children?: ReactNode }) {
  return (
    <div className={cx('sx-po', sub != null && 'two')} style={bandStyle(span)}>
      <span className="sx-k">{label}</span>
      <span className="sx-v">{value}</span>
      <NFace name={span.playerName} />
      <span className="sx-nm">
        <span className="sx-nm-t">
          {name ?? <SeasonName span={span} />}
          {sub != null && <small>{sub}</small>}
        </span>
        {team}
      </span>
      {children}
    </div>
  );
}

/** One starter in the starting fives: his face on his team colour, the points large, the rest under. */
export function FiveCard({ span, name, pts, lines }: { span: PlayerSpan; name: ReactNode; pts: string; lines: string[] }) {
  return (
    <div className="sx-mc" style={bandStyle(span)}>
      <div className="sx-win">
        <NFace name={span.playerName} span={span} />
      </div>
      <span className="sx-n">{name}</span>
      <strong>{pts}</strong>
      {lines.map((l) => (
        <small key={l}>{l}</small>
      ))}
    </div>
  );
}

/**
 * 2026-12-24 (the user on the results: "mało estetyczny w porównaniu do całej reszty"): the draft's result as the
 * season's front page — your place on your team's colour, your best player, the verdict, and the numbers.
 */
export function RankHero({ team, rank, suffix, field, star, eb, title, children, nums }: { team: { name: string; nick: string }; rank: number; suffix: string; field: number; star?: PlayerSpan; eb: ReactNode; title: ReactNode; children?: ReactNode; nums: { k: string; v: ReactNode; you?: boolean }[] }) {
  return (
    <section className="sx-hero sx-rank">
      <div className="sx-tm" style={teamPanel(team.name)}>
        <span>{team.nick}</span>
        <b>
          {rank}
          <sup>{suffix}</sup>
        </b>
        <small>of {field}</small>
      </div>
      <div className="sx-star" style={star ? bandStyle(star) : undefined}>
        {star && <NFace name={star.playerName} span={star} />}
      </div>
      <div className="sx-say">
        <small>{eb}</small>
        <h2>{title}</h2>
        {children}
      </div>
      <div className="sx-nums">
        {nums.map((n) => (
          <div key={n.k} className={cx(n.you && 'on')}>
            <span>{n.k}</span>
            <b>{n.v}</b>
          </div>
        ))}
      </div>
    </section>
  );
}
