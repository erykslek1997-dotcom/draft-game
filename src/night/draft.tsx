import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import type { Team } from '../engine/types';
import { naturalPosition } from '../engine/naturalPosition';
import { hadThreePointLine, NOT_YET } from '../components/eraNotes';
import { styleRoles } from '../components/cardRoles';
import { maskName, maskYears } from '../components/bombMask';
export { LeagueMark, NightLottery, leagueColors, snakePicks } from './league';
import { CapI, H3, NFace, SLOTS, TagChips, fmtCaps, gradeTone } from './ui';
import { Slot } from './PrimeCard';

/**
 * The draft pieces the Mini and the All-Time Draft share (mockups `mini.html`, `alltime.html`,
 * `draft.css`): league team marks, the lottery, position tabs, the caps bar, the player table, the
 * draft board, the ticker of CPU picks and a printed notice.
 */

/* ------------------------------ filters ------------------------------ */

/** Position tabs with counts (mockup `mini.html#posTabs`), tied to your five: a set position reads
 * "set" and is faded, an open one is bright. */
export function PosTabs({
  counts,
  have,
  on,
  onPick,
  search,
  onSearch,
  extra,
  filled,
}: {
  counts: Record<Position, number>;
  have: Set<Position>;
  /** 2026-12-22 (two per position): how many of the two each position holds — shown instead of "set". */
  filled?: Record<Position, number>;
  on: Position | 'ALL';
  onPick: (p: Position | 'ALL') => void;
  search: string;
  onSearch: (v: string) => void;
  extra?: ReactNode;
}) {
  const all = SLOTS.reduce((s, p) => s + counts[p], 0);
  return (
    <div className="ptabs" role="tablist" aria-label="Position">
      <button type="button" role="tab" aria-selected={on === 'ALL'} className={`pt${on === 'ALL' ? ' on' : ''}`} onClick={() => onPick('ALL')}>
        <b>All</b>
        <span>{all.toLocaleString('en-US')}</span>
      </button>
      {SLOTS.map((p) => (
        <button
          key={p}
          type="button"
          role="tab"
          aria-selected={on === p}
          className={`pt${on === p ? ' on' : ''} ${have.has(p) ? 'have' : 'need'}`}
          onClick={() => onPick(p)}
        >
          <b>{p}</b>
          <span>{filled && on !== p ? `${filled[p]}/2` : have.has(p) && on !== p ? 'set' : counts[p].toLocaleString('en-US')}</span>
        </button>
      ))}
      {extra}
      <input className="search" placeholder="Search players…" value={search} onChange={(e) => onSearch(e.target.value)} aria-label="Search players" />
    </div>
  );
}

/** The caps range (mockup `mini.html#pickCaps`): two handles 0–top, the red "your max" line and
 * the value. */
export function CapsBar({ lo, hi, top, maxPick, onChange }: { lo: number; hi: number; top: number; maxPick: number | null; onChange: (lo: number, hi: number) => void }) {
  const pct = (v: number) => `${(Math.max(0, Math.min(top, v)) / top) * 100}%`;
  const ticks = [0, 5, 10, 15, 20, 25, 30, 35, 40].filter((t) => t <= top);
  const any = lo <= 0 && hi >= top;
  return (
    <div className="capsbar">
      <span className="cb-k">Caps</span>
      <div className="cb-track">
        <i className="cb-range" style={{ left: pct(lo), width: `calc(${pct(hi)} - ${pct(lo)})` }} />
        <b className="cb-h" style={{ left: pct(lo) }} />
        <b className="cb-h" style={{ left: pct(hi) }} />
        {maxPick !== null && maxPick < top && (
          <u className="cb-max" style={{ left: pct(maxPick) }}>
            <em>your max {fmtCaps(maxPick)}</em>
          </u>
        )}
        {ticks.map((t) => (
          <s key={t} style={{ left: pct(t) }}>
            {t}
          </s>
        ))}
        <input className="cb-in" type="range" min={0} max={top} step={1} value={lo} aria-label="Lowest caps" onChange={(e) => onChange(Math.min(Number(e.target.value), hi), hi)} />
        <input className="cb-in" type="range" min={0} max={top} step={1} value={hi} aria-label="Highest caps" onChange={(e) => onChange(lo, Math.max(Number(e.target.value), lo))} />
      </div>
      <span className="cb-v">
        <CapI />
        {any ? 'any' : `${lo}–${hi}`}
      </span>
      <button type="button" className="cb-reset" onClick={() => onChange(0, top)} disabled={any}>
        reset
      </button>
    </div>
  );
}

/** A printed notice: the red mark for a problem, one sentence, one action. */
export function Notice({ children, action, onAction }: { children: ReactNode; action?: string; onAction?: () => void }) {
  return (
    <div className="notice">
      <i>!</i>
      <p>{children}</p>
      {action && (
        <button type="button" className="na" onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}

/* ------------------------------ the player table ------------------------------ */

export interface NightRow {
  key: string;
  span: PlayerSpan;
  tier: string;
  legal: boolean;
  hot?: boolean;
  title?: string;
  /** A daily rule's tag ("Lakers · not today"). */
  ruleNote?: string;
  /** "taken #33" while a just-taken player keeps his place. */
  taken?: string;
  starred?: boolean;
  /** Scouted grades (All-Time): OFF / DEF / SHT (shooting) / PLY (playmaking) / REB (rebounding). */
  grades?: { off: string; def: string; sht: string; ply: string; reb: string };
  /** His other stretches, for the years button (All-Time). */
  spans?: number;
  /** Costs more than your next pick may spend — his caps show in red. */
  over?: boolean;
}

import { primeClass } from '../engine/prime';

/**
 * The player list (mockups `mini.html#pick` `plist`, `alltime.html#draft` `plist2`): fixed columns,
 * one number per cell. Mini: tier, pts, reb, ast, 3PA, caps, Draft. All-Time adds the years, the
 * scouting report and the Big Board star.
 */
export function PlayerTable({
  rows,
  variant,
  onDraft,
  onOpen,
  onYears,
  onStar,
  scoutsLeft = 0,
  waiting = false,
}: {
  rows: NightRow[];
  /** Someone else is on the clock: the list stays bright, only the Draft buttons go (UI audit 2026-11-13). */
  waiting?: boolean;
  variant: 'mini' | 'alltime';
  onDraft: (span: PlayerSpan) => void;
  onOpen?: (playerName: string) => void;
  onYears?: (playerName: string) => void;
  onStar?: (playerName: string) => void;
  scoutsLeft?: number;
}) {
  const at = variant === 'alltime';
  // A player just taken stays a moment and fades out (ease-in), so you see who went (UI audit
  // 2026-11-13). Only for one or two rows leaving at once: a filter change swaps many.
  const prevRows = useRef<NightRow[]>(rows);
  const [ghosts, setGhosts] = useState<{ row: NightRow; at: number }[]>([]);
  const keySig = rows.map((r) => r.key).join('|');
  useEffect(() => {
    const keys = new Set(rows.map((r) => r.key));
    const gone = prevRows.current.flatMap((r, i) => (keys.has(r.key) ? [] : [{ row: r, at: i }]));
    prevRows.current = rows;
    if (gone.length === 0 || gone.length > 2) return;
    setGhosts(gone);
    const t = window.setTimeout(() => setGhosts([]), 900);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keySig]);
  const shown: (NightRow & { leaving?: boolean })[] = [...rows];
  const anyScouted = rows.some((r) => !!r.grades);
  for (const g of ghosts) if (!rows.some((r) => r.key === g.row.key)) shown.splice(Math.min(g.at, shown.length), 0, { ...g.row, leaving: true, legal: false });
  return (
    <table className="plist">
      <colgroup>
        {/* 2026-11-25 (UX review): the fixed columns were 826px of an ~884px list at 1280, so a name
            got ~60px ("Tra…", "Stev…"); they are trimmed so the name keeps ~170px */}
        <col style={{ width: 48 }} />
        <col />
        {at && <col className="c-hide" style={{ width: 100 }} />}
        <col className="c-hide" style={{ width: at ? 76 : 110 }} />
        <col className="c-hide c-mid" style={{ width: 48 }} />
        <col className="c-hide c-mid" style={{ width: 48 }} />
        <col className="c-hide c-mid" style={{ width: 48 }} />
        {!at && <col className="c-hide" style={{ width: 52 }} />}
        <col style={{ width: 78 }} />
        {at && anyScouted && <col className="c-hide c-mid" style={{ width: 166 }} />}
        {(at || onStar) && <col className="c-hide" style={{ width: 30 }} />}
        <col style={{ width: 84 }} />
      </colgroup>
      {/* 2026-12-22 (UX review): the five grade columns show only once someone is scouted */}
      <thead>
        <tr>
          <th />
          <th>Player</th>
          {at && <th className="c-hide">Years</th>}
          <th className="c-hide">PRIME</th>
          <th className="num c-hide c-mid">Pts</th>
          <th className="num c-hide c-mid">Reb</th>
          <th className="num c-hide c-mid">Ast</th>
          {!at && <th className="num c-hide">3PA</th>}
          <th className="num">Caps</th>
          {at && anyScouted && (
            <th className="c-hide c-mid g">
              {/* the scouting letters, one column each (2026-11-12: "A · B- · B" didn't hold its columns) */}
              <span className="cols g5">
                <span title="Offense">Off</span>
                <span title="Defense">Def</span>
                <span title="Shooting: threes, and the midrange that spaces the floor">Sht</span>
                <span title="Playmaking">Ply</span>
                <span title="Rebounding">Reb</span>
              </span>
            </th>
          )}
          {(at || onStar) && <th className="c-hide" />}
          <th />
        </tr>
      </thead>
      <tbody>
        {shown.map((r) => {
          const s = r.span;
          const roles = styleRoles(s);
          const name = maskName(s.playerName);
          return (
            <tr
              key={r.key}
              className={
                [r.leaving ? 'leaving' : '', r.hot && r.legal ? 'hot' : '', !r.legal && !r.leaving ? (waiting ? 'wait' : 'no') : '', r.taken ? 'taken' : '', onOpen ? 'clk' : '']
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              title={r.title}
              // 2026-11-05, the playtest ("muszę wejść w zdjęcie gracza i dopiero wtedy wyskakuje profil"):
              // a tap anywhere on the row opens his profile; the row's own buttons keep their jobs.
              onClick={onOpen ? (e) => { if (!(e.target as HTMLElement).closest('button, a, input, select')) onOpen(s.playerName); } : undefined}
            >
              <td className="f">
                <NFace name={s.playerName} span={s} />
              </td>
              <td>
                {onOpen ? (
                  <button type="button" className="nm nm-btn" onClick={() => onOpen(s.playerName)} title="Open his scouting window">
                    {name}
                  </button>
                ) : (
                  <div className="nm">{name}</div>
                )}
                {/* 2026-10-28: on a phone the grade column hides, so a scouted player keeps his three
                    letters as chips by the name (OFF · DEF · SHT) */}
                {r.grades && (
                  <span className="lt-chips">
                    {[r.grades.off, r.grades.def, r.grades.sht].map((v, i) => (
                      <i key={i} className={gradeTone(v)}>
                        {v}
                      </i>
                    ))}
                  </span>
                )}
                <div className="mt">
                  <b>
                    {/* 2026-12-22 (one position a player): All-Time shows the one he drafts at */}{at ? s.primaryPosition : naturalPosition(s.playerName)}
                    {!at && <span className="mt-y"> · {maskYears(s.playerName, s.spanLabel)}</span>}
                  </b>{' '}
                  {r.ruleNote ? <i className="rule-tag">· {r.ruleNote}</i> : r.taken ? <i className="rule-tag">· {r.taken}</i> : roles.length > 0 && <i title={roles.join(' · ')}>· {roles[0]}</i>}
                  {/* the phone's one line under the name: position · years · pts / reb / ast */}
                  {/* the phone's line under the name, in three even columns: position · years · his line */}
                  <span className="mst">
                    <span className="ms-y">{maskYears(s.playerName, s.spanLabel)}</span>
                    <span className="ms-s">
                      {s.box.ppg.toFixed(1)}/{s.box.rpg.toFixed(1)}/{s.box.apg.toFixed(1)}
                    </span>
                    {/* 2026-12-23 (UI audit: the phone list showed no value at all): his tier, where the line was */}
                    <span className={`ms-t ${primeClass(r.tier)}`}>{r.tier ? `PRIME ${r.tier}` : ''}</span>
                  </span>
                  {/* 2026-11-13 (UI audit): the chips ride the meta line, so every row is the same height */}
                  <TagChips span={s} className="tagc-row" />
                </div>
              </td>
              {at && (
                <td className="yrs c-hide">
                  {onYears && (r.spans ?? 0) > 1 ? (
                    <button type="button" className="yrs-btn" onClick={() => onYears(s.playerName)} title="His other stretches">
                      {maskYears(s.playerName, s.spanLabel)}
                      {/* how many other stretches he has (it was a lone ▾ that read as a stray dot) */}
                      <small>+{(r.spans ?? 1) - 1}</small>
                    </button>
                  ) : (
                    <span className="yrs-plain">{maskYears(s.playerName, s.spanLabel)}</span>
                  )}
                </td>
              )}
              <td className="tier c-hide"><span className={primeClass(r.tier)}>{r.tier}</span></td>
              <td className="num c-hide c-mid">{s.box.ppg.toFixed(1)}</td>
              <td className="num c-hide c-mid">{s.box.rpg.toFixed(1)}</td>
              <td className="num c-hide c-mid">{s.box.apg.toFixed(1)}</td>
              {!at && <td className="num c-hide">{hadThreePointLine(s) ? s.box.threePA.toFixed(1) : NOT_YET}</td>}
              <td className={`cap num${r.over ? ' over' : ''}`} title={r.over ? 'More than your next pick can spend' : undefined}>{fmtCaps(s.fga)}</td>
              {at && anyScouted && (
                <td className="g c-hide c-mid">
                  {/* a dash in each column until a scout opens the cards (the user, 2026-11-12: "„–” zanim
                      wciśniemy scouta"); the row opens his window, where the scout is */}
                  {/* 2026-11-25 (UX review): five dashes read as five empty columns; one word says why */}
                  {!r.grades ? (
                    <span className="unsc" title={scoutsLeft > 0 ? `Not scouted yet · open him to scout (${scoutsLeft} left)` : 'Not scouted'}>not scouted</span>
                  ) : (
                  <span
                    className="cols g5"
                    title={r.grades ? undefined : scoutsLeft > 0 ? `Not scouted yet · open him to scout (${scoutsLeft} left)` : 'Not scouted'}
                  >
                    {(r.grades ? [r.grades.off, r.grades.def, r.grades.sht, r.grades.ply, r.grades.reb] : ['–', '–', '–', '–', '–']).map((v, i) => (
                      <span key={i} className={r.grades ? gradeTone(v) : undefined}>
                        {v}
                      </span>
                    ))}
                  </span>
                  )}
                </td>
              )}
              {(at || onStar) && (
                <td className="c c-hide">
                  {onStar && !r.taken && (
                    <button
                      type="button"
                      className={`star${r.starred ? ' on' : ''}`}
                      aria-pressed={!!r.starred}
                      aria-label={r.starred ? `Remove ${name} from your Big Board` : `Add ${name} to your Big Board`}
                      onClick={() => onStar(s.playerName)}
                    >
                      ★
                    </button>
                  )}
                </td>
              )}
              <td className="act">
                {!r.taken && (
                  <button type="button" className="draft" disabled={!r.legal} onClick={() => onDraft(s)} aria-label={`Draft ${name}`}>
                    Draft
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/* ------------------------------ the board and the ticker ------------------------------ */

export interface BoardPick {
  pickNumber: number;
  teamId: string;
  span: PlayerSpan;
}

export interface TickerRow {
  n: number;
  team: Team;
  code: string;
  span: PlayerSpan;
}

/** The aside's log of the latest picks around the league (`.log` with team codes). */
export function PickLog({ rows, title = 'The draft so far', note, newestFirst }: { rows: TickerRow[]; title?: string; note?: string; newestFirst?: boolean }) {
  const shown = newestFirst ? [...rows].reverse() : rows;
  return (
    <section className={newestFirst ? 'latest-picks' : undefined}>
      <H3 note={note}>{title}</H3>
      <table className="log">
        <tbody>
          {shown.map((r, i) => (
            <tr key={r.n} className={`${r.team.isHuman ? 'y' : 'a'}${(newestFirst ? i === 0 : i === shown.length - 1) ? ' latest' : ''}`}>
              <td className="n">{r.n}</td>
              <td className={r.team.gm ? 'w gm' : 'w'} title={r.team.gm ? `${r.team.gm} · ${r.team.name}` : undefined}>
                {r.team.gm ?? r.code}
              </td>
              <td className="p">
                {maskName(r.span.playerName)}, {r.span.primaryPosition}
              </td>
              <td className="c">{fmtCaps(r.span.fga)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Your five as slots: filled cards by position, open ones; `sel` marks the open slot the list
 * shows (tap one to filter). */
export function FiveSlots({
  title = 'Your five',
  note,
  lineup,
  sel,
  onSlot,
  compact = true,
  emptyLabel,
}: {
  title?: string;
  note?: ReactNode;
  lineup: Partial<Record<Position, PlayerSpan>>;
  sel?: Position | null;
  onSlot?: (p: Position) => void;
  compact?: boolean;
  emptyLabel?: (p: Position) => ReactNode;
}) {
  return (
    <section>
      <H3 note={note}>{title}</H3>
      <div className={`slots${compact ? ' compact' : ''}`}>
        {SLOTS.map((p) => {
          const s = lineup[p];
          if (s)
            return <Slot key={p} pos={p} span={s} />;
          return (
            <button key={p} type="button" className={`slot empty${sel === p ? ' sel' : ''}`} onClick={onSlot ? () => onSlot(p) : undefined} disabled={!onSlot}>
              {p}
              <small>{emptyLabel ? emptyLabel(p) : 'open'}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * 2026-11-13, the playtest ("płynny scroll przy przeglądaniu graczy"): the list grows as you
 * scroll — this sentinel at its end asks for more once it comes near the screen.
 */
export function LoadMore({ onMore, active }: { onMore: () => void; active: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const more = useRef(onMore);
  more.current = onMore;
  useEffect(() => {
    const el = ref.current;
    if (!el || !active || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && more.current(), { rootMargin: '400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [active]);
  return <div ref={ref} className="load-more" aria-hidden />;
}
