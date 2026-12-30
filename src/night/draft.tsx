import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import type { Team } from '../engine/types';
import { naturalPosition } from '../engine/naturalPosition';
import { maskName } from '../components/bombMask';
export { LeagueMark, NightLottery, leagueColors, snakePicks } from './league';
import { CapI, H3, SLOTS, fmtCaps } from './ui';
import { usePhone } from './frame';
import { useSlide } from './motion';
import { PrimeRow, Slot } from './PrimeCard';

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
  /** The position on his card when the draft holds one at a position (Mini): the one he takes, not all he can play. */
  pos?: Position;
  tier: string;
  legal: boolean;
  hot?: boolean;
  title?: string;
  /** A daily rule's tag ("Lakers · not today"). */
  ruleNote?: string;
  /** "taken #33" while a just-taken player keeps his place. */
  taken?: string;
  starred?: boolean;
  /** His letters (All-Time): OFF / DEF / SHT (shooting) / PLY (playmaking) / REB (rebounding). */
  grades?: { off: string; def: string; sht: string; ply: string; reb: string };
  /** His other stretches, for the years button (All-Time). */
  spans?: number;
  /** Costs more than your next pick may spend — his caps show in red. */
  over?: boolean;
  /** Caps left for each of the others after him. */
  then?: { each: number; tight: boolean };
}


/**
 * The player list: the player card laid flat (`PrimeRow`), one under another on a phone, side by side on a
 * desktop (2026-12-23; it was a table there). A desktop card adds the Big Board star and his other stretches.
 */
export function PlayerTable({
  rows,
  variant,
  onDraft,
  onOpen,
  onYears,
  onStar,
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
}) {
  const at = variant === 'alltime';
  const phone = usePhone();
  // A player just taken stays a moment and fades out (ease-in), so you see who went (UI audit
  // 2026-11-13). Only for one or two rows leaving at once: a filter change swaps many.
  const prevRows = useRef<NightRow[]>(rows);
  const [ghosts, setGhosts] = useState<{ row: NightRow; at: number }[]>([]);
  const mine = useRef<string | null>(null);
  const keySig = rows.map((r) => r.key).join('|');
  useEffect(() => {
    const keys = new Set(rows.map((r) => r.key));
    const gone = prevRows.current.flatMap((r, i) => (keys.has(r.key) ? [] : [{ row: r, at: i }]));
    prevRows.current = rows;
    // your own pick is on his way to your team already
    const others = gone.filter((g) => g.row.key !== mine.current);
    mine.current = null;
    if (gone.length > 0) setGhosts(gone.length > 2 ? [] : others);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keySig]);
  // Its own timer: rivals picking within the second used to cancel it, and the row stayed as a hole in the list.
  useEffect(() => {
    if (ghosts.length === 0) return;
    const t = window.setTimeout(() => setGhosts([]), 900);
    return () => window.clearTimeout(t);
  }, [ghosts]);
  const shown: (NightRow & { leaving?: boolean })[] = [...rows];
  for (const g of ghosts) if (!rows.some((r) => r.key === g.row.key)) shown.splice(Math.min(g.at, shown.length), 0, { ...g.row, leaving: true, legal: false });
  const list = useRef<HTMLDivElement>(null);
  useSlide(list, shown.map((r) => r.key));
  // 2026-12-23 (the user: "karty zamiast tabeli na desktopie"): the desktop lists the same cards as a phone, side by side.
  return (
      <div className="prows" ref={list}>
        {shown.map((r) => (
          <PrimeRow
            key={r.key}
            span={r.span}
            pos={r.pos ?? (at ? r.span.primaryPosition : naturalPosition(r.span.playerName))}
            cls={[r.leaving ? 'leaving' : '', r.hot && r.legal ? 'hot' : '', !r.legal && !r.leaving && !waiting ? 'no' : '', r.taken ? 'taken' : ''].filter(Boolean).join(' ') || undefined}
            note={r.ruleNote ?? r.taken}
            over={r.over}
            then={r.then}
            title={r.title}
            onOpen={onOpen ? () => onOpen(r.span.playerName) : undefined}
            onDraft={r.legal ? () => ((mine.current = r.key), onDraft(r.span)) : undefined}
            onYears={!phone && at && onYears ? () => onYears(r.span.playerName) : undefined}
            more={(r.spans ?? 1) - 1}
            starred={r.starred}
            onStar={!phone && onStar && !r.taken ? () => onStar(r.span.playerName) : undefined}
          />
        ))}
      </div>
    );
}

/* ------------------------------ the board and the ticker ------------------------------ */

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
              <td className={r.team.gm ? 'w gm' : 'w'} title={r.team.gm ? `${r.team.gm}, ${r.team.name}` : undefined}>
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
