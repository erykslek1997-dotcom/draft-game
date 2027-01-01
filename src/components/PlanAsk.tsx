import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { headshotUrl } from '../data/headshots';
import type { PlayerSpan } from '../data/schema';
import type { Match, Plan } from '../engine/planGame';
import '../night/ask.css';
import { useBack } from '../night/back';
import { bandStyle, buzz, cx } from '../night/ui';
import { reducedMotion } from '../settings';
import { asked, firstPlan, type Answer, type Did, type Reaction } from './planAsk';
import { Face, Sketch, Up, years } from './PlanPieces';

/**
 * A question in place of a page of tables (2026-12-30): the whole card is the answer, a tap on it is the only thing to do. What it is made
 * of is in `planAsk.ts`; the full report and every setting stay a link away.
 */
/** How long the card you took stays before the screen goes on. */
const STAYS = 560;
function useTaken<T>(then: (x: T) => void): [T | null, (x: T) => void] {
  const [took, setTook] = useState<T | null>(null);
  useEffect(() => {
    if (!took) return;
    const id = window.setTimeout(() => (setTook(null), then(took)), reducedMotion() ? 160 : STAYS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [took]);
  return [took, (x) => !took && (buzz(14), setTook(x))];
}
function Portrait({ p }: { p: PlayerSpan }) {
  const src = headshotUrl(p.playerName);
  return <span className="ask-ph">{src ? <img src={src} alt="" decoding="async" /> : <i>{p.playerName.split(' ').map((w) => w[0]).join('').slice(0, 2)}</i>}</span>;
}
/** `n`: which card it is, for the way they come in. */
function Card({ man, art, tint, name, sub, says, price, n, state, onTake }: { man?: PlayerSpan; art?: ReactNode; /** Whose face the drawing is. */ tint?: PlayerSpan; name: string; sub?: string; says?: string; price: string; n: number; state?: 'on' | 'off'; onTake: () => void }) {
  return (
    <button type="button" className={cx('ask-card', !man && 'plain', state)} style={{ ...(man || tint ? bandStyle((man ?? tint)!) : {}), animationDelay: `${120 + n * 90}ms` }} aria-pressed={state === 'on'} onClick={onTake}>
      {man ? (
        <span className="who">
          <Portrait p={man} />
          <span>
            <b>{name}</b>
            <small>{sub}</small>
          </span>
        </span>
      ) : (
        art
      )}
      <span className="tx">
        {!man && <b>{name}</b>}
        {says && <span>{says}</span>}
        <em>{price}</em>
      </span>
    </button>
  );
}
export function Links({ of }: { of: [string, () => void][] }) {
  return (
    <div className="ask-links">
      {of.map(([name, go]) => (
        <button key={name} type="button" onClick={go}>
          {name}
        </button>
      ))}
    </div>
  );
}
/** Before the tip. `n`: how many questions. `onFull`: the report, or every setting, with what you have answered on the board. */
export default function PlanAsk({ match, n, head, onStart, onFull, onBack }: { match: Match; n: number; head?: string; onStart: (p: Plan) => void; onFull: (step: 0 | 1, p: Plan) => void; onBack: () => void }) {
  const [so, setSo] = useState<Answer[]>([]), base = useMemo(() => firstPlan(match), [match]), q = useMemo(() => asked(match, n, base, so), [match, n, base, so]), plan = (l: Answer[]) => l.reduce((p, a) => ({ ...p, ...a.plan }), base);
  const back = so.length ? () => setSo(so.slice(0, -1)) : onBack;
  useBack(so.length > 0 && back);
  // (a newer Chrome gives a promise back, which React would take for its clean-up)
  useEffect(() => void window.scrollTo(0, 0), []);
  const [took, take] = useTaken<Answer>((a) => {
    const l = [...so, a];
    if (l.length < n) (setSo(l), window.scrollTo(0, 0));
    else onStart(plan(l));
  });
  return (
    <main className="pg-before pg-ask" key={so.length}>
      <div className="ask-top">
        <Up onBack={back} />
        <p>{head}</p>
        {n > 1 && (
          <span>
            {so.length + 1} of {n}
          </span>
        )}
      </div>
      <header>
        <h1>{q.ask}</h1>
        <p>{q.under}</p>
      </header>
      <div className={cx('ask-cards', `n${q.of.length}`)} role="group" aria-label={q.ask}>
        {q.of.map((a, i) => (
          <Card key={a.key} n={i} man={a.man} name={a.man.playerName} sub={`${years(a.man.spanLabel)}, ${a.man.primaryPosition}`} says={a.says} price={a.price} state={took ? (took === a ? 'on' : 'off') : undefined} onTake={() => take(a)} />
        ))}
      </div>
      <Links of={[...(match.home?.style ? [['Our usual game', () => onStart(plan(so))] as [string, () => void]] : []), ['Full report', () => onFull(0, plan(so))], ['Full settings', () => onFull(1, plan(so))]]} />
    </main>
  );
}
/** In a time-out. */
export function StopAsk({ ask, of, onTake }: { ask: string; of: Reaction[]; onTake: (r: Reaction) => void }) {
  const [took, take] = useTaken<Reaction>(onTake);
  return (
    <section className="ask-stop">
      <h2>{ask}</h2>
      <div className={cx('ask-cards', `n${of.length}`)} role="group" aria-label={ask}>
        {of.map((r, i) => (
          <Card key={r.key} n={i} {...(r.last ? { man: r.man, sub: r.says, price: r.more! } : { art: r.man ? <Portrait p={r.man} /> : r.on ? <Sketch on={r.on} /> : <Keep />, tint: r.man, price: r.says })} name={r.name} state={took ? (took === r ? 'on' : 'off') : undefined} onTake={() => take(r)} />
        ))}
      </div>
    </section>
  );
}
/** Nothing changes: the ball goes on. */
const Keep = () => (
  <svg className="pg-sketch" viewBox="0 0 60 52" aria-hidden>
    <path className="floor" d="M1 1h58v50H1zM21 1v18h18V1M6 1v11a24 24 0 0 0 48 0V1" />
    <circle className="hoop" cx="30" cy="7" r="2.800" />
    <path className="line" d="M23 24v16l15-8z" />
  </svg>
);
/** While the game runs: what your last answer does, against what is usual by now. */
export function Since({ l, first }: { l: Did[]; /** Nothing was changed since the tip. */ first: boolean }) {
  return (
    <div className="pg-since" role="group" aria-label={first ? 'Your plan so far' : 'Since your call'}>
      <span>{first ? 'Your plan' : 'Since your call'}</span>
      {l.map((d) => (
        <p key={d.key} className={d.tone}>
          <Face p={d.man} size="sm" />
          <b>{d.now[0]}</b>
          <span key={d.now[1]}>{d.now[1]}</span>
          <small>{d.now[2]}</small>
        </p>
      ))}
    </div>
  );
}
/** What your answers did, a man and his numbers each. */
export function WhatItDid({ l }: { l: Did[] }) {
  return (
    <ul className="ask-did">
      {l.map((d) => (
        <li key={d.key} className={d.tone} style={bandStyle(d.man)}>
          <Portrait p={d.man} />
          <span className="tx">
            <b>{d.what}</b>
            <span>{d.facts}</span>
            {d.more && <em>{d.more}</em>}
          </span>
        </li>
      ))}
    </ul>
  );
}
