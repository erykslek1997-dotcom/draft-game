import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { CREW_MODES, placeOf, pointsOf, tableOf, type Crew, type CrewMode } from '../components/crewTable';
import { copyLink } from '../components/shareSave';
import type { Account } from '../online/account';
import { CREW_ERROR, crewGuest, crewLink, crewName, crews, joinCrew, leaveCrew, lookAt, lookedAt, onCrews, readCrews, signInFor, startCrew, type CrewError, type CrewLook } from '../online/crews';
import { onlineEnabled } from '../online/supabase';
import { Btn, cx, Dialog } from './frame';
import './crew.css';

/**
 * 2027-01-01, a league with friends, over the menu: start one, take the place a friend's link offers, and the table. One table for the
 * day and the week: who has played what today, and the points that decide.
 */
export type CrewView = { at: 'new' } | { at: 'join'; code: string } | { at: 'table'; code?: string };
export const useCrews = (): Crew[] | null => useSyncExternalStore(onCrews, crews);

export function CrewDialog({ view, account, next, onView, onClose }: { view: CrewView; account: Account | null | undefined; /** The daily you haven't played yet. */ next: { name: string; play: () => void } | null; onView: (v: CrewView) => void; onClose: () => void }) {
  const mine = useCrews() ?? [];
  useEffect(() => void readCrews(), []);
  const crew = view.at === 'table' ? mine.find((c) => c.code === view.code) ?? mine[0] : undefined, code = crew?.code;
  useEffect(() => void (code && lookedAt(code)), [code]);
  if (view.at === 'new') return <Start account={account} onDone={(c) => onView({ at: 'table', code: c })} onClose={onClose} />;
  if (view.at === 'join') return <Join code={view.code} account={account} onDone={(c) => onView({ at: 'table', code: c })} onClose={onClose} />;
  return crew ? <Table key={crew.code} crew={crew} all={mine} next={next} onView={onView} onClose={onClose} /> : null;
}

/** A guest says who he is; who has an account goes by its name. */
function useEntry(account: Account | null | undefined, go: (nick: string) => Promise<{ code: string } | { error: CrewError }>, onDone: (code: string) => void, code?: string) {
  const [nick, setNick] = useState(crewName), [busy, setBusy] = useState(false), [error, setError] = useState<CrewError | null>(null);
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    void go(account ? '' : nick.trim()).then((r) => ('code' in r ? onDone(r.code) : (setError(r.error), setBusy(false))));
  };
  const name = account ? (
    <p className="cw-as">
      You play as <b>{account.nickname}</b>.
    </p>
  ) : (
    <label>
      Your name
      <input value={nick} maxLength={24} autoComplete="nickname" onChange={(e) => setNick(e.target.value)} />
    </label>
  );
  const trouble = error && (
    <p className="cw-err" role="alert">
      {CREW_ERROR[error]}{' '}
      {error === 'guests' && (
        <button type="button" className="lk-inline" onClick={() => signInFor(code)}>
          Sign in
        </button>
      )}
    </p>
  );
  return { send, busy, name, trouble, ready: !!account || nick.trim().length > 1 };
}

const RULE = 'Everybody plays the same three dailies. Most points from Monday to Sunday wins the week.';

function Start({ account, onDone, onClose }: { account: Account | null | undefined; onDone: (code: string) => void; onClose: () => void }) {
  const [name, setName] = useState(''), { send, busy, name: who, trouble, ready } = useEntry(account, (nick) => startCrew(name.trim(), nick), onDone);
  return (
    <Dialog title="Start a league" small className="cw" onClose={onClose}>
      <form onSubmit={send}>
        <p className="lead">{RULE}</p>
        <label>
          Name of the league
          <input value={name} maxLength={24} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </label>
        {who}
        {trouble}
        <button type="submit" className="btn go" disabled={busy || !ready || name.trim().length < 2}>
          {busy ? 'One moment' : 'Start the league'}
        </button>
      </form>
    </Dialog>
  );
}

function Join({ code, account, onDone, onClose }: { code: string; account: Account | null | undefined; onDone: (code: string) => void; onClose: () => void }) {
  const [look, setLook] = useState<CrewLook | CrewError | null>(null), { send, busy, name, trouble, ready } = useEntry(account, (nick) => joinCrew(code, nick), onDone, code);
  useEffect(() => {
    let on = true;
    // a player of it opens his own link
    void readCrews().then(() => (crews()?.some((c) => c.code === code) ? onDone(code) : lookAt(code).then((r) => on && setLook(r))));
    return () => void (on = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);
  const shut = typeof look === 'string' ? look : look && look.players >= 20 ? 'full' : null;
  return (
    <Dialog title={look && typeof look === 'object' ? look.name : 'A league with friends'} small className="cw" onClose={onClose}>
      {shut ? (
        <p className="lead">{CREW_ERROR[shut]}</p>
      ) : !look || typeof look === 'string' ? (
        <p className="lead">One moment</p>
      ) : (
        <form onSubmit={send}>
          <p className="lead">
            {look.host} wants you in. {look.players === 1 ? 'Nobody else is there yet.' : `${look.players} players so far.`} {RULE}
          </p>
          {name}
          {trouble}
          <button type="submit" className="btn go" disabled={busy || !ready || account === undefined}>
            {busy ? 'One moment' : 'Join the league'}
          </button>
        </form>
      )}
    </Dialog>
  );
}

const Crown = () => (
  <svg className="cw-crown" viewBox="0 0 20 14" width="17" height="12" role="img" aria-label="Won last week">
    <path d="M1 1l4.4 4.6L10 0l4.6 5.6L19 1l-1.7 10H2.7z M2.9 12.2h14.2V14H2.9z" fill="currentColor" />
  </svg>
);

function Table({ crew, all, next, onView, onClose }: { crew: Crew; all: Crew[]; next: { name: string; play: () => void } | null; onView: (v: CrewView) => void; onClose: () => void }) {
  const [by, setBy] = useState<'week' | 'day'>('week'), [sent, setSent] = useState<'copied' | 'shown' | null>(null), [off, setOff] = useState(false), [ask, setAsk] = useState<{ id?: number; name: string } | null>(null), [busy, setBusy] = useState(false);
  const rows = tableOf(crew, by), alone = crew.men.length < 2, link = crewLink(crew.code);
  const send = () => {
    const words = { title: crew.name, text: `${crew.name} on Primeball: the same three drafts for all of us every day, one table.`, url: link };
    // a phone has its own list of friends; a computer gets the link to paste
    if (window.matchMedia('(pointer: coarse)').matches && navigator.share) return void navigator.share(words).catch(() => {});
    void copyLink(link).then((ok) => setSent(ok ? 'copied' : 'shown'));
  };
  const gone = (id?: number) => {
    setBusy(true);
    void leaveCrew(crew.code, id).then(() => (setBusy(false), setAsk(null), setOff(false), id === undefined && (crews()?.length ? onView({ at: 'table' }) : onClose())));
  };
  if (ask)
    return (
      <Dialog title={ask.id === undefined ? 'Leave the league' : `Remove ${ask.name}`} small className="cw" onClose={() => setAsk(null)}>
        <p className="lead">{ask.id === undefined ? `You and your points go off the table of ${crew.name}. You can join again with the link.` : `${ask.name} and the points go off the table of ${crew.name}. Anyone with the link can join again.`}</p>
        <div className="cw-do">
          <Btn disabled={busy} onClick={() => gone(ask.id)}>
            {ask.id === undefined ? 'Leave' : 'Remove'}
          </Btn>
          <Btn kind="line" onClick={() => setAsk(null)}>
            Back
          </Btn>
        </div>
      </Dialog>
    );
  const points = (m: CrewMode, x: Crew['men'][number]) => (x.day[m] === undefined ? <i className="no" /> : Math.round(x.day[m]!));
  return (
    <Dialog title={crew.name} className="cw cw-t" onClose={onClose}>
      {all.length > 1 && (
        <div className="cw-all" role="tablist" aria-label="Your leagues">
          {all.map((c) => (
            <button key={c.code} type="button" role="tab" aria-selected={c === crew} onClick={() => onView({ at: 'table', code: c.code })}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      <div className="cw-h">
        <span className="m2-sw" role="group" aria-label="The table of">
          <button type="button" aria-pressed={by === 'week'} onClick={() => setBy('week')}>
            This week
          </button>
          <button type="button" aria-pressed={by === 'day'} onClick={() => setBy('day')}>
            Today
          </button>
        </span>
        {crew.last && (
          <p>
            Last week: {crew.last.names.join(' and ')}, {Math.round(crew.last.points)} points
          </p>
        )}
      </div>
      <table className="cw-rows">
        <thead>
          <tr>
            <th colSpan={2} />
            {CREW_MODES.map((m) => (
              <th key={m.mode} scope="col">
                {m.name}
              </th>
            ))}
            <th scope="col">{by === 'week' ? 'Week' : 'Today'}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id} className={cx(m.me && 'me')}>
              <td>{placeOf(rows, m, by)}</td>
              <th scope="row">
                <span>
                  <b>{m.name}</b>
                  {m.crown && <Crown />}
                </span>
                {m.titles > 0 && (
                  <small>
                    {m.titles} {m.titles === 1 ? 'week' : 'weeks'} won
                  </small>
                )}
                {off && !m.me && (
                  <button type="button" className="lk-inline" onClick={() => setAsk({ id: m.id, name: m.name })}>
                    Remove
                  </button>
                )}
              </th>
              {CREW_MODES.map((x) => (
                <td key={x.mode}>{points(x.mode, m)}</td>
              ))}
              <td>{pointsOf(m, by)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="cw-note">{alone ? 'Nobody to beat yet. Send the link to your friends, twenty players can be in.' : 'The numbers in the middle are today’s dailies, up to 100 points each. The table starts again on Monday.'}</p>
      <div className="cw-do">
        {next && !alone && <Btn onClick={next.play}>{`Play ${next.name}`}</Btn>}
        <Btn kind={alone || !next ? 'go' : 'line'} onClick={send}>
          {sent === 'copied' ? 'Link copied' : 'Send the link'}
        </Btn>
      </div>
      {sent === 'shown' && <input className="cw-link" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="The link to the league" />}
      <div className="cw-more">
        {all.length < 5 && (
          <button type="button" className="lk-inline" onClick={() => onView({ at: 'new' })}>
            Start another league
          </button>
        )}
        {crew.host && !alone && (
          <button type="button" className="lk-inline" onClick={() => setOff(!off)}>
            {off ? 'Done' : 'Remove a player'}
          </button>
        )}
        <button type="button" className="lk-inline" onClick={() => setAsk({ name: '' })}>
          Leave
        </button>
        {crewGuest() && onlineEnabled && (
          <button type="button" className="lk-inline" onClick={() => signInFor()}>
            Sign in to keep your place on any device
          </button>
        )}
      </div>
    </Dialog>
  );
}
