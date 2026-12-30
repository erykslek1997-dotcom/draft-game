import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PlayerSpan } from '../data/schema';
import type { BoxLineStats } from '../engine/liveGame';
import { breakPoints, elapsed, linesOf, secondsOf, type Match, type Plan, type Side, type State } from '../engine/planGame';
import { useBack } from '../night/back';
import { buzz, cx, H3 } from '../night/ui';
import ShotMap from './PlanMap';
import { usIn, type Rival } from './PlanPieces';
import type { Shot } from './planShots';
import { clockOf, nameOf, quarterName, type Mark } from './planWords';

/** The whole game so far (2026-12-26, the user: "powinna być jakaś opcja podglądu co się dzieje w całym spotkaniu"): never more than was played. */
type Live = NonNullable<State['live']>;
const NOTHING: BoxLineStats = { min: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0 };
const sum = (l: BoxLineStats[]) => l.reduce((v, x) => Object.fromEntries(Object.keys(x).map((k) => [k, (v as unknown as Record<string, number>)[k] + (x as unknown as Record<string, number>)[k]])) as unknown as BoxLineStats, NOTHING);
/** The board before the tip. */
const TIP: Pick<Live['moments'][number], 'quarter' | 'left' | 'score'> = { quarter: 0, left: 2880, score: [0, 0] };
const boardAt = (live: Live, upTo: number) => live.moments[upTo - 1] ?? TIP;

/** Points by quarter. */
export function Quarters({ live, upTo, rival }: { live: Live; upTo: number; rival: Rival }) {
  const last = boardAt(live, upTo), n = Math.max(4, last.quarter + 1), ends = Array.from({ length: n }, (_, q) => live.moments.slice(0, upTo).filter((m) => m.quarter <= q).pop()?.score ?? ([0, 0] as [number, number]));
  return (
    <table className="pg-quarters">
      <thead>
        <tr>
          <td />
          {ends.map((_, q) => (
            <th key={q} scope="col">
              {q < 4 ? q + 1 : quarterName(q)}
            </th>
          ))}
          <th scope="col">Total</th>
        </tr>
      </thead>
      <tbody>
        {([0, 1] as const).map((s) => (
          <tr key={s}>
            <th scope="row">{s ? rival.code : usIn(rival).code}</th>
            {ends.map((e, q) => (
              <td key={q}>{q > last.quarter ? '–' : e[s] - (q ? ends[q - 1][s] : 0)}</td>
            ))}
            <td>
              <b>{last.score[s]}</b>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
/** How far ahead you were, minute by minute: above the line you lead. Touch it, and it says when and how much. */
export function Lead({ live, upTo, rival }: { live: Live; upTo: number; rival: Rival }) {
  const [at, setAt] = useState<number | null>(null), box = useRef<SVGSVGElement>(null), W = 600, H = 190, pad = 16;
  const l = useMemo(() => [{ i: -1, t: 0, v: 0 }, ...live.moments.slice(0, upTo).map((m, i) => ({ i, t: elapsed({ quarter: m.quarter, left: m.left }), v: m.score[0] - m.score[1] }))], [live, upTo]);
  const whole = Math.max(2880, 2880 + 300 * Math.max(0, boardAt(live, upTo).quarter - 3)), most = Math.max(8, ...l.map((x) => Math.abs(x.v))), X = (t: number) => (t / whole) * W, Y = (v: number) => H / 2 - (v / most) * (H / 2 - pad);
  let d = `M0 ${H / 2}`;
  for (const x of l) d += `H${X(x.t).toFixed(1)}V${Y(x.v).toFixed(1)}`;
  const end = X(l[l.length - 1].t).toFixed(1), area = `${d}V${H / 2}H0Z`, best = l.reduce((a, b) => (b.v > a.v ? b : a)), worst = l.reduce((a, b) => (b.v < a.v ? b : a));
  const x = at === null ? null : (l[at] ?? null), m = x && (live.moments[x.i] ?? TIP), say = (v: number) => (v ? `${v > 0 ? usIn(rival).code : rival.code} by ${Math.abs(v)}` : 'Tied');
  const find = (px: number) => {
    const r = box.current!.getBoundingClientRect(), t = ((px - r.left) / r.width) * whole;
    let k = 0;
    while (k + 1 < l.length && l[k + 1].t <= t) k++;
    setAt(k);
  };
  return (
    <figure className="pg-lead">
      <figcaption>
        {m ? (
          <>
            <b>{say(x!.v)}</b> {quarterName(m.quarter)} {clockOf(m)}, {m.score[0]}:{m.score[1]}
          </>
        ) : (
          <>
            {best.v || worst.v ? 'Biggest lead: ' : 'Nobody has led yet'}
            {best.v > 0 && <b>{rival.us?.code ?? 'you'} by {best.v}</b>}
            {best.v > 0 && worst.v < 0 && ', '}
            {worst.v < 0 && `${rival.code} by ${-worst.v}`}
          </>
        )}
      </figcaption>
      <span>{usIn(rival).code} lead</span>
      <svg
        ref={box}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`The lead through the game. The biggest of ${rival.us?.team ?? 'yours'}: ${Math.max(0, best.v)}. ${rival.team}: ${Math.max(0, -worst.v)}.`}
        onPointerDown={(e) => find(e.clientX)}
        onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && find(e.clientX)}
        onPointerLeave={() => setAt(null)}
      >
        <clipPath id="pg-over"><rect width={W} height={H / 2} /></clipPath>
        <clipPath id="pg-under"><rect y={H / 2} width={W} height={H / 2} /></clipPath>
        {[1, 2, 3].map((q) => <path key={q} className="q" d={`M${X(720 * q)} 0V${H}`} />)}
        {whole > 2880 && <path className="q" d={`M${X(2880)} 0V${H}`} />}
        <path className="up" clipPath="url(#pg-over)" d={area} />
        <path className="dn" clipPath="url(#pg-under)" d={area} />
        <path className="l up" clipPath="url(#pg-over)" d={d} />
        <path className="l dn" clipPath="url(#pg-under)" d={d} />
        <path className="zero" d={`M0 ${H / 2}H${W}`} />
        <path className="now" d={`M${x ? X(x.t).toFixed(1) : end} 0V${H}`} />
      </svg>
      <span>{rival.code} lead</span>
    </figure>
  );
}
/** Both teams, one number against the other. What your plan is about stands on top, with what is usual here by now. */
export function Teams({ live, upTo, rival, marks = [] }: { live: Live; upTo: number; rival: Rival; marks?: Mark[] }) {
  const [a, b] = linesOf(live, upTo).map((l) => sum(Object.values(l))), of = (made: number, all: number) => `${made}/${all}`, pct = (x: number, y: number) => (y ? x / y : 0);
  const both = (f: (s: Side) => number): [number, number, number] => [f(0), f(1), f(0) - f(1)];
  const rows: [string, string | number, string | number, number][] = [
    ['Shots', of(a.fgm, a.fga), of(b.fgm, b.fga), pct(a.fgm, a.fga) - pct(b.fgm, b.fga)],
    ['Threes', of(a.tpm, a.tpa), of(b.tpm, b.tpa), a.tpm - b.tpm],
    ['Free throws', of(a.ftm, a.fta), of(b.ftm, b.fta), a.ftm - b.ftm],
    ['Rebounds', a.reb, b.reb, a.reb - b.reb],
    ['Second shots', ...both((s) => secondsOf(live, s, 0, upTo))],
    ['On the break', ...both((s) => breakPoints(live, s, 0, upTo))],
    ['Assists', a.ast, b.ast, a.ast - b.ast],
    ['Balls lost', a.tov, b.tov, b.tov - a.tov],
    ['Steals', a.stl, b.stl, a.stl - b.stl],
    ['Blocks', a.blk, b.blk, a.blk - b.blk],
  ];
  // the inside shots have no row of their own unless somebody's plan is about them
  const twos: (typeof rows)[number] = ['Twos', of(a.fgm - a.tpm, a.fga - a.tpa), of(b.fgm - b.tpm, b.fga - b.tpa), pct(a.fgm - a.tpm, a.fga - a.tpa) - pct(b.fgm - b.tpm, b.fga - b.tpa)];
  const named = [...new Set(marks.map((m) => m.what))].map((what) => ({ what, marks: marks.filter((m) => m.what === what), row: [twos, ...rows].find((r) => r[0] === what) }));
  const cell = (side: Side, v: string | number, d: number, m?: Mark) => <td className={cx((side ? d < 0 : d > 0) && 'best', m?.tone)}>{v}</td>;
  return (
    <table className="pg-teams">
      <thead>
        <tr>
          <th scope="col">{usIn(rival).code}</th>
          <td />
          <th scope="col">{rival.code}</th>
        </tr>
      </thead>
      {named.map(({ what, marks: l, row }) => {
        const mine = l.find((m) => m.side === 0), his = l.find((m) => m.side === 1);
        return (
          <tbody key={what} className="plan">
            <tr>
              {cell(0, row?.[1] ?? mine?.today ?? '', row?.[3] ?? 1, mine)}
              <th scope="row">{what}</th>
              {cell(1, row?.[2] ?? his?.today ?? '', row?.[3] ?? -1, his)}
            </tr>
            <tr>
              <td colSpan={3}>
                <div>
                  {mine && <span>{mine.note}</span>}
                  {his && <span className="his">{his.note}</span>}
                </div>
              </td>
            </tr>
          </tbody>
        );
      })}
      <tbody>
        {rows
          .filter((r) => !named.some((n) => n.what === r[0]))
          .map(([k, p, q, d]) => (
            <tr key={k}>
              {cell(0, p, d)}
              <th scope="row">{k}</th>
              {cell(1, q, d)}
            </tr>
          ))}
      </tbody>
    </table>
  );
}
/** One side's box score. The last columns need a wider screen. */
export function BoxTable({ match, lines, side, onPlayer }: { match: Match; lines: State['lines']; side: Side; onPlayer?: (p: PlayerSpan) => void }) {
  const men = match.teams[side].men.filter((p) => (lines[side][p.id]?.min ?? 0) > 0).sort((x, y) => lines[side][y.id]!.min - lines[side][x.id]!.min);
  return (
    <table className="pg-box">
      <thead>
        <tr>
          <th />
          {['Min', 'Pts', 'FG', '3P', 'Reb', 'Ast', 'TO'].map((k) => <th key={k} scope="col">{k}</th>)}
          {['Stl', 'Blk', 'PF'].map((k) => <th key={k} scope="col" className="w">{k}</th>)}
        </tr>
      </thead>
      <tbody>
        {men.map((p) => {
          const l = lines[side][p.id]!;
          return (
            <tr key={p.id}>
              <th scope="row">{onPlayer ? <button type="button" onClick={() => onPlayer(p)}>{nameOf(p)}</button> : nameOf(p)}</th>
              <td>{Math.round(l.min)}</td>
              <td>
                <b>{l.pts}</b>
              </td>
              <td>{`${l.fgm}/${l.fga}`}</td>
              <td>{`${l.tpm}/${l.tpa}`}</td>
              <td>{l.reb}</td>
              <td>{l.ast}</td>
              <td>{l.tov}</td>
              <td className="w">{l.stl}</td>
              <td className="w">{l.blk}</td>
              <td className="w">{l.pf}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
/** Everything that happened, the newest first. */
function Plays({ live, upTo, rival }: { live: Live; upTo: number; rival: Rival }) {
  const l = live.moments.slice(0, upTo).flatMap((m, i) => (m.play ? [{ i, m, got: m.score[0] + m.score[1] - (i ? live.moments[i - 1].score[0] + live.moments[i - 1].score[1] : 0) }] : [])).reverse();
  return (
    <ol className="pg-plays">
      {l.map(({ i, m, got }, k) => (
        <li key={i} className={cx(m.play!.side === 1 && 'him', !got && 'quiet', (!k || l[k - 1].m.quarter !== m.quarter) && 'first')} data-q={quarterName(m.quarter)}>
          <span>{clockOf(m)}</span>
          <i>{m.play!.side ? rival.code : usIn(rival).code}</i>
          <p>{m.play!.text.replace(/ — /g, ', ')}</p>
          <b>{got > 0 && `${m.score[0]}:${m.score[1]}`}</b>
        </li>
      ))}
    </ol>
  );
}

type Page = 'game' | 'shots' | 'players' | 'plays';
const PAGE: Record<Page, string> = { game: 'Game', shots: 'Shots', players: 'Players', plays: 'Plays' };
interface Seen {
  match: Match;
  live: Live;
  upTo: number;
  rival: Rival;
  /** What your plan is about. */
  marks?: Mark[];
  shots: Shot[];
  plan?: Plan;
}
/** The pages, wherever they are shown; `beside`: the shots and the plays have a place of their own. */
function Pages({ match, live, upTo, rival, marks, shots, plan, beside, children }: Seen & { beside?: boolean; children?: ReactNode }) {
  const [page, setPage] = useState<Page>('game'), box = useRef<HTMLDivElement>(null), lines = useMemo(() => linesOf(live, upTo), [live, upTo]);
  return (
    <>
      <div className="pg-tabs" role="tablist" aria-label="The game so far" style={{ gridTemplateColumns: `repeat(${beside ? 2 : 4}, minmax(0, 1fr))` }}>
        {(beside ? (['game', 'players'] as const) : (Object.keys(PAGE) as Page[])).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={k === page} className={cx(k === page && 'on')} onClick={() => (buzz(8), setPage(k), box.current?.scrollTo(0, 0))}>
            {PAGE[k]}
          </button>
        ))}
      </div>
      <div className="pg-page" data-page={page} ref={box}>
        {page === 'game' ? (
          <>
            <section>
              <Quarters live={live} upTo={upTo} rival={rival} />
              <Lead live={live} upTo={upTo} rival={rival} />
            </section>
            <Teams live={live} upTo={upTo} rival={rival} marks={marks} />
          </>
        ) : page === 'shots' ? (
          <ShotMap live={live} shots={shots} upTo={upTo} rival={rival} plan={plan} />
        ) : page === 'players' ? (
          ([0, 1] as const).map((side) => (
            <section key={side}>
              <H3>{side ? rival.team : usIn(rival).team}</H3>
              <BoxTable match={match} lines={lines} side={side} />
            </section>
          ))
        ) : (
          <Plays live={live} upTo={upTo} rival={rival} />
        )}
      </div>
      {children}
    </>
  );
}
/** Beside the plays on a wide screen, while the game runs: where the shots come from, and the numbers. It changes with the score, never before it. */
export const LiveStats = memo(function LiveStats({ floor, ...x }: Seen & { floor: ReactNode }) {
  return (
    <div className="pg-live" role="complementary" aria-label="The game so far">
      {floor}
      <Pages {...x} beside />
    </div>
  );
});
/** Over the plays, while the game waits. */
export default function PlanStats({ onClose, ...x }: Seen & { onClose: () => void }) {
  useBack(onClose);
  const box = useRef<HTMLDivElement>(null), m = boardAt(x.live, x.upTo);
  useEffect(() => {
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="pg-sheet" role="dialog" aria-modal="true" aria-label="The game so far" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} tabIndex={-1} className="pg-whole">
        <header>
          <h2>
            {m.score[0]}:{m.score[1]}
          </h2>
          <span>
            {quarterName(m.quarter)} {clockOf(m)}, the game waits
          </span>
        </header>
        <Pages {...x}>
          <button type="button" className="btn go" onClick={onClose}>
            Back to the game
          </button>
        </Pages>
      </div>
    </div>
  );
}
