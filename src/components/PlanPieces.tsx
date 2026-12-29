import type { CSSProperties, ReactNode } from 'react';
import { FRANCHISES, franchiseByName, franchiseName, type Franchise } from '../data/franchises';
import { GMS } from '../data/gms';
import { headshotUrl } from '../data/headshots';
import type { PlayerSpan } from '../data/schema';
import type { AttackFocus, DefenseFocus } from '../engine/liveGame';
import { HOME_IN, known, PRACTICE } from '../engine/practice';
import { whereFrom, type Plan } from '../engine/planGame';
import { bandInk } from '../night/color';
import { leagueColors } from '../night/league';
import { bandStyle, buzz, cx } from '../night/ui';
import { attacksHow, defendsHow, nameOf, type Men, type Report, type Row } from './planWords';

/** The pieces of the match with a plan that more than one of its screens has: a man, the score, half a floor, the two choices. */
export const years = (s: string) => s.replace(/^\d\d(\d\d)[-–](\d\d)$/, '$1–$2');
export interface Rival {
  code: string;
  team: string;
  alias: string;
  bg: string;
  fg: string;
  /** The team on the left, when it is not yours. */
  us?: { code: string; team: string };
  /** The colour of the team on the left, for the line in the ground behind it all. */
  ours?: string;
}
/** Your own team's colour, by the name it has on the first screen. */
const yours = (): string => {
  let name = '';
  try {
    name = localStorage.getItem('primeball.team.v1') ?? '';
  } catch {
    // private mode: the colour of the paper it is
  }
  return name ? leagueColors(name).bg : '#ECE6D7';
};
/** Whose night it is, in the ground: the team in front wears the line, nobody when it is level. */
export const seamOf = (r: Rival, score: readonly number[]): string | undefined => (score[0] === score[1] ? undefined : score[0] < score[1] ? r.bg : (r.ours ?? yours()));
const YOU = { code: 'You', team: 'Your team' };
export const usIn = (r: Rival) => r.us ?? YOU;
const rivalFrom = (f: Franchise): Rival => ({ code: f.code, team: franchiseName(f), alias: GMS[f.code].alias, bg: f.logo.field, fg: bandInk(f.logo.field, f.logo.accent) });
export const rivalOf = (code: string): Rival => rivalFrom(FRANCHISES.find((f) => f.code === code)!);
/** A team of a drafted league, by its name; one with a name of its own has no colours of its own. */
export function rivalNamed(team: string, code: string): Rival {
  const f = franchiseByName(team);
  return f ? { ...rivalFrom(f), code } : { code, team, alias: '', bg: leagueColors(team).bg, fg: '#ECE6D7' };
}
export function Face({ p, size }: { p: PlayerSpan; size?: 'sm' | 'lg' }) {
  const src = headshotUrl(p.playerName);
  return (
    <span className={cx('pg-face', size)} style={bandStyle(p)}>
      {src ? <img src={src} alt="" decoding="async" /> : <i>{p.playerName.split(' ').map((w) => w[0]).join('').slice(0, 2)}</i>}
    </span>
  );
}
export function Bug({ score, when, rival }: { score: [number, number]; when: ReactNode; rival: Rival }) {
  return (
    <div className="pg-bug" role="group" aria-label={`${rival.us?.team ?? 'You'} ${score[0]}, ${rival.team} ${score[1]}`}>
      <span>{usIn(rival).code}</span>
      <b key={`a${score[0]}`}>{score[0]}</b>
      <i>{when}</i>
      <b key={`b${score[1]}`} className="him">
        {score[1]}
      </b>
      <span className="him">{rival.code}</span>
    </div>
  );
}
/** Half a floor: the brighter a part of it, the more of his shots come from there. */
export function Heat({ p }: { p: PlayerSpan }) {
  const w = whereFrom(p), hot = (v: number) => Math.min(1, 0.05 + v * 1.35), pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <svg className="pg-heat" viewBox="0 0 64 50" role="img" aria-label={`Shots: ${pct(w.rim)} at the rim, ${pct(w.mid)} mid-range, ${pct(w.three)} threes`}>
      <path className="z" style={{ opacity: hot(w.three) }} d="M1 1h7v11a24 24 0 0 0 48 0V1h7v48H1z" />
      <path className="z" style={{ opacity: hot(w.mid) }} d="M8 1h13v13h22V1h13v11a24 24 0 0 1-48 0z" />
      <path className="z" style={{ opacity: hot(w.rim) }} d="M21 1h22v13H21z" />
      <path className="l" d="M1 1h62v48H1zM8 1v11a24 24 0 0 0 48 0V1M21 1v13h22V1" />
      <circle className="hoop" cx="32" cy="6" r="2.600" />
    </svg>
  );
}
/** A choice drawn on half a floor. */
export function Sketch({ on }: { on: `d-${DefenseFocus}` | `a-${AttackFocus}` }) {
  const dots = (l: [number, number][], c?: string) => l.map(([x, y]) => <circle key={`${x}.${y}`} cx={x} cy={y} r="3.400" className={c} />);
  const foes = (l: [number, number][], r = 4) => l.map(([x, y]) => <circle key={`f${x}.${y}`} cx={x} cy={y} r={r} className="foe" />);
  const art: Record<typeof on, ReactNode> = {
    'd-paint': <><path className="area" d="M19 1h22v20H19z" />{dots([[17, 16], [43, 16], [24, 25], [36, 25], [30, 13]])}</>,
    'd-threes': <><path className="line" d="M8 5v7a22 22 0 0 0 44 0V5" />{dots([[8, 12], [13, 27], [30, 36], [47, 27], [52, 12]])}</>,
    'd-man': <>{foes([[12, 18], [48, 18], [14, 38], [46, 38], [30, 42]])}{dots([[18.500, 15], [41.500, 15], [19.500, 33], [40.500, 33], [30, 33]])}</>,
    'd-trap': <>{foes([[30, 38]], 5)}{dots([[21, 34], [39, 34]])}<path className="line" d="M24 35.200l2 .8M36 35.200l-2 .8" />{dots([[15, 16], [30, 13], [45, 16]], 'dim')}</>,
    'd-scramble': <>{foes([[13, 30], [47, 30]])}{dots([[30, 14], [20, 23], [40, 23], [23, 41], [37, 41]])}<path className="line dash" d="M27 18 18 26M33 18l9 8M27 40 17 33M33 40l10-7" /></>,
    'd-box': <>{dots([[20, 13], [40, 13], [20, 28], [40, 28]])}<path className="line dash" d="M20 13h20v15H20z" />{foes([[30, 42]], 5)}{dots([[36.500, 36.500]])}</>,
    'd-triangle': <>{dots([[30, 13], [20, 27], [40, 27]])}<path className="line dash" d="M30 13 20 27h20z" />{foes([[12, 42], [48, 42]])}{dots([[17.500, 36.500], [42.500, 36.500]])}</>,
    'd-switch': <>{foes([[17, 30], [40, 36]])}{dots([[22, 24], [36, 29]])}<path className="line" d="M25 25.500 33 33.500m-4.500-.5 5 .8-.5-5M32.500 27.500 24 31.500" /></>,
    'd-drop': <>{foes([[19, 40]], 4.500)}{dots([[30, 13]])}<path className="line" d="M24 35 30 24m-4.500 2.500L30.300 23l.8 5" /><circle cx="33" cy="33" r="3.400" className="dim" /></>,
    'd-zone23': <>{dots([[21, 30], [39, 30], [13, 15], [30, 14], [47, 15]])}<path className="line dash" d="M21 30h18M13 15h34" /></>,
    'd-zone32': <>{dots([[30, 37], [14, 29], [46, 29], [21, 13], [39, 13]])}<path className="line dash" d="M14 29 30 37l16-8M21 13h18" /></>,
    'd-zone131': <>{dots([[30, 42], [13, 27], [30, 27], [47, 27], [30, 13]])}<path className="line dash" d="M13 27h34M30 13v29" /></>,
    'd-leave': <>{foes([[50, 34]], 5)}<circle cx="50" cy="34" r="8.200" className="line dash" />{dots([[17, 14], [30, 12], [16, 28], [28, 34], [36, 22]])}</>,
    'd-hack': <>{foes([[30, 21]], 5)}<path className="line dash" d="M30 15V10" />{dots([[36.500, 27.500]])}<path className="line" d="M42 24.500l4-2M42.500 28.500h4.500M40.500 32.500l3.500 2.500" /></>,
    'd-breaks': <>{dots([[17, 20], [30, 16], [43, 20]])}<path className="line" d="M17 45V29m-4 4.500 4-4.500 4 4.500M30 45V25m-4 4.500 4-4.500 4 4.500M43 45V29m-4 4.500 4-4.500 4 4.500" /></>,
    'a-inside': <>{dots([[15, 41], [45, 41]])}<path className="line" d="M17 36 27 15m-5 3 5-3 1.500 5.500M43 36 33 15m-1.500 5.500L33 15l5 3" /></>,
    'a-threes': <>{dots([[7, 16], [30, 43], [53, 16]])}<path className="line dash" d="M9 12Q18-1 27 7M51 12Q42-1 33 7M30 37V13" /></>,
    'a-iso': <><circle cx="30" cy="34" r="5.500" className="own" /><path className="line" d="M30 27V13m-4 5 4-5 4 5" />{dots([[8, 20], [52, 20], [12, 42], [48, 42]], 'dim')}</>,
    'a-pick': <><circle cx="19" cy="38" r="4.200" className="own" />{dots([[33, 33]])}<path className="line" d="M27.500 29.500v8M35 29 32 16m-2.800 4.300L32 16l4.500 2.800" /><path className="line dash" d="M22 42Q38 50 43 34" /></>,
    'a-move': <>{dots([[8, 18], [16, 40], [44, 40], [52, 18], [30, 20]])}<path className="line dash" d="M9 23 14 35M21 41h18M46 35l5-12M47 18.500 35 20" /></>,
    'a-hunt': <><circle cx="30" cy="22" r="5" className="foe" /><circle cx="30" cy="22" r="1.600" />{dots([[10, 42], [30, 45], [50, 42]])}<path className="line" d="M13 38 23.500 27m-5 .5 5-.5-.5 5M30 40V30m-3 3.500 3-3.500 3 3.500M47 38 36.500 27m.5 5-.5-5 5 .5" /></>,
    'a-glass': <>{dots([[19, 27], [41, 27], [30, 34]])}<path className="line" d="M21 23 27 13m-4.500 2.500L27 13l.5 5M39 23 33 13m-.5 5 .5-5 4.500 2.500M30 30V15" /><path className="line dash" d="M8 14Q18 0 28 6" /></>,
  };
  return (
    <svg className="pg-sketch" viewBox="0 0 60 52" aria-hidden>
      <path className="floor" d="M1 1h58v50H1zM21 1v18h18V1M6 1v11a24 24 0 0 0 48 0V1" />
      <circle className="hoop" cx="30" cy="7" r="2.800" />
      {art[on]}
    </svg>
  );
}
/** How far your team is with a way to play: so many of the games it takes. */
export const practiced = (n: number) => `Practice: ${Math.min(n, PRACTICE.full)} of ${PRACTICE.full} games.`;
const WHERE = { season: 'Season', playoffs: 'Playoffs' };
/** Where a way to play is at home. */
export function HomeIn({ of }: { of: DefenseFocus | AttackFocus }) {
  const at = HOME_IN[of];
  return at ? <i className={cx('pg-home', at)}>{WHERE[at]}</i> : null;
}
/** A plan: what it is, and what your own men have for it. `games`: how often they have played it, in a season. `where`: is it one for the season or for the playoffs. */
export function Option({ on, name, own, picked, wide, games, where, note, onPick, onLook }: { on: Parameters<typeof Sketch>[0]['on']; name: string; own: string; picked: boolean; wide?: boolean; games?: number; where?: boolean; /** A word beside the name. */ note?: string; onPick: () => void; onLook: (at: boolean) => void }) {
  return (
    <button type="button" className={cx('pg-opt', picked && 'on', wide && 'wide')} aria-pressed={picked} onClick={onPick} onPointerEnter={(e) => e.pointerType === 'mouse' && onLook(true)} onPointerLeave={(e) => e.pointerType === 'mouse' && onLook(false)}>
      <Sketch on={on} />
      <b>
        {name}
        {where && <HomeIn of={on.slice(2) as DefenseFocus | AttackFocus} />}
        {note && <i className="pg-home playoffs">{note}</i>}
      </b>
      <small>{own}</small>
      {games !== undefined && (
        <span className={cx('pg-know', games >= PRACTICE.full && 'full')} role="img" aria-label={practiced(games)}>
          <i style={{ '--know': known(games) } as CSSProperties} />
          {Math.min(games, PRACTICE.full)}
        </span>
      )}
    </button>
  );
}
/** The rest of the plans, for who wants them already. */
export function More({ what, n, onMore }: { what: string; n: number; onMore: () => void }) {
  return (
    <button type="button" className="pg-opt pg-rest" onClick={onMore}>
      <i aria-hidden>+{n}</i>
      <b>More</b>
      <small>
        {n} other {what}
      </small>
    </button>
  );
}
/** The parts of a screen that is too narrow to show them side by side. `now`: what is set there. */
export function Tabs<K extends string>({ of, on, label, onPick }: { of: { k: K; name: string; now?: string; warn?: boolean }[]; on: K; label: string; onPick: (k: K) => void }) {
  return (
    <div className="pg-tabs" role="tablist" aria-label={label} style={{ gridTemplateColumns: `repeat(${of.length}, minmax(0, 1fr))` }}>
      {of.map(({ k, name, now, warn }) => (
        <button key={k} type="button" role="tab" aria-selected={k === on} className={cx(k === on && 'on')} onClick={() => (buzz(8), onPick(k))}>
          <b>{name}</b>
          {now && <small className={cx(warn && 'dn')}>{now}</small>}
        </button>
      ))}
    </div>
  );
}
/** On a phone the way back lies at the top, as everywhere else in the game. */
export function Up({ onBack }: { onBack: () => void }) {
  return (
    <button type="button" className="pg-up" aria-label="Back" onClick={onBack}>
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M15 6l-6 6 6 6" />
      </svg>
    </button>
  );
}
/** Small choices in a row. */
export function Chips({ of, on, label, onPick, onLook }: { of: [string, string][]; on?: string; label: string; onPick: (x: string) => void; onLook?: (x: string | null) => void }) {
  return (
    <div className="pg-chips" role="group" aria-label={label}>
      {of.map(([x, name]) => (
        <button key={x} type="button" className={cx(on === x && 'on')} aria-pressed={on === x} onClick={() => (buzz(8), onPick(x))} onPointerEnter={(e) => e.pointerType === 'mouse' && onLook?.(x)} onPointerLeave={(e) => e.pointerType === 'mouse' && onLook?.(null)}>
          {name}
        </button>
      ))}
    </div>
  );
}
/** One of five men, or two of them. */
export function Men5({ men, id, label, on, say, onPick }: { men: PlayerSpan[]; id?: string | (string | undefined)[]; label: string; /** Who is on the floor now, if that is not all of them. */ on?: PlayerSpan[]; /** What matters of him here. */ say?: (p: PlayerSpan) => string; onPick: (id: string) => void }) {
  return (
    <div className="pg-five" role="group" aria-label={label}>
      {men.map((p) => {
        const picked = Array.isArray(id) ? id.includes(p.id) : p.id === id, sits = on && !on.includes(p);
        return (
          <button key={p.id} type="button" className={cx(picked && 'on', sits && 'sits')} aria-pressed={picked} onClick={() => (buzz(8), onPick(p.id))}>
            <Face p={p} />
            <b>{nameOf(p)}</b>
            {(sits || say) && <small>{sits ? 'rests' : say!(p)}</small>}
          </button>
        );
      })}
    </div>
  );
}
/** A plan nobody has finished yet. */
export type Draft = Partial<Plan> & Pick<Plan, 'stop' | 'star' | 'hunt'>;
export const rows = (l: Row[] | undefined) =>
  l?.map((r) => (
    <tr key={r.what} className={r.tone}>
      <th scope="row">{r.what}</th>
      <td>{r.today}</td>
      <td>{r.usually}</td>
    </tr>
  ));
/** What the plan does: since you chose it, and what is usual here in as many minutes. */
export function Watch({ plan, report, men, since }: { plan: Plan; report: Report | null; men: Men; since?: string }) {
  return (
    <table className="pg-watch">
      <thead>
        <tr>
          <th scope="col">You {defendsHow(plan, men)}</th>
          <th scope="col">{since ? `Since ${since}` : 'Now'}</th>
          <th scope="col">Usually</th>
        </tr>
      </thead>
      <tbody>{rows(report?.defense)}</tbody>
      <thead>
        <tr>
          <th scope="col" colSpan={3}>
            You {attacksHow(plan, men)}
          </th>
        </tr>
      </thead>
      <tbody>{rows(report?.attack)}</tbody>
    </table>
  );
}
