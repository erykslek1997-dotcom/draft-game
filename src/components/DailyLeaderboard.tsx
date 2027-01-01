import { useEffect, useState } from 'react';
import type { DailyDraftMode } from '../dailyDraftDay';
import { setNickname, signInWithGoogle, signOut, useAccount } from '../online/account';
import { fetchDailyLeaderboard, fetchWeeklyLeaderboard, submitDailyScore, type LeaderboardRow } from '../online/leaderboard';
import { postDailies } from '../online/crews';
import { dailyPoints, type PointsBreakdown } from '../online/points';
import type { DailyProof } from '../online/verifyDaily';
import { onlineEnabled } from '../online/supabase';
import { dailyDraftResult, dailyDraftStreak } from './dailyDraftProgress';
import './DailyLeaderboard.css';

/**
 * 2026-11-11, the daily drafts' leaderboard (Supabase, Google sign-in). The day's first result is
 * already kept in this browser (dailyDraftProgress.ts); signed in, it is sent once and the table
 * shows everyone who played the same draft today. Signing in leaves the page and comes back to the
 * menu, so the result is sent the next time the table is shown, not only right after the draft.
 * Without the online build settings this renders nothing.
 */
export function DailyLeaderboard({ mode, day, testing, version = 0, proof }: { mode: DailyDraftMode; day: string; testing?: boolean; /** Bump when the saved result changes (the season was played) to resend. */ version?: number; /** The draft itself, for the server check. */ proof?: DailyProof }) {
  const { account, refresh } = useAccount();
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<'idle' | 'sending' | 'saved' | 'error'>('idle');
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<'day' | 'week'>('day');
  const [mine, setMine] = useState<PointsBreakdown | null>(null);
  const [name, setName] = useState('');

  useEffect(() => {
    if (!onlineEnabled || testing) return;
    let alive = true;
    postDailies();
    void (async () => {
      const result = dailyDraftResult(mode, day);
      const points = result ? dailyPoints({ mode, ...result, streak: dailyDraftStreak(mode, day) }) : null;
      if (alive) setMine(points);
      if (account && result && points) {
        setStatus('sending');
        const r = await submitDailyScore(account.id, mode, day, result, points, proof);
        if (alive) setStatus(r === 'error' ? 'error' : 'saved');
      }
      const board = tab === 'day' ? await fetchDailyLeaderboard(mode, day) : await fetchWeeklyLeaderboard(mode, day);
      if (alive) {
        setRows(board);
        setLoaded(true);
      }
    })();
    return () => {
      alive = false;
    };
    // `proof` is rebuilt every render; the result it belongs to is keyed by mode, day and version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, mode, day, testing, tab, version]);

  if (!onlineEnabled || testing) return null;
  const myIndex = account ? (rows ?? []).findIndex((r) => r.userId === account.id) : -1;
  // 2026-12-24: the server works the points out itself (its streak counts the days posted), so once your row is in
  // the table your line says what the table says
  const posted = tab === 'day' ? rows?.[myIndex] : undefined;
  const own: PointsBreakdown | null = posted?.breakdown ? { ...posted.breakdown, total: posted.points } : mine;

  return (
    <section className="dlb" aria-label="Today's leaderboard">
      <div className="dlb-head">
        <h3>Leaderboard</h3>
        <span className="dlb-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'day'} className={tab === 'day' ? 'is-on' : undefined} onClick={() => setTab('day')}>Today</button>
          <button type="button" role="tab" aria-selected={tab === 'week'} className={tab === 'week' ? 'is-on' : undefined} onClick={() => setTab('week')}>This week</button>
        </span>
        {account ? (
          <span className="dlb-me">
            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void setNickname(account.id, name).then((r) => {
                    if (r === 'ok') {
                      setEditing(false);
                      refresh();
                    }
                  });
                }}
              >
                <input id="dlb-nick" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} aria-label="Your name on the leaderboard" />
                <button type="submit" className="dlb-link">Save</button>
              </form>
            ) : (
              <>
                {account.nickname}
                <button type="button" className="dlb-link" onClick={() => { setName(account.nickname); setEditing(true); }}>Rename</button>
                <button type="button" className="dlb-link" onClick={() => void signOut()}>Sign out</button>
              </>
            )}
          </span>
        ) : account === null ? (
          <button type="button" className="dlb-google" onClick={() => void signInWithGoogle()}>
            Sign in to post your score
          </button>
        ) : null}
      </div>
      {own && tab === 'day' && (
        <p className="dlb-mine">
          Your points today: <b>{own.total.toFixed(1)}</b>
          <span>, draft {own.draft.toFixed(1)}{mode !== 'mini' ? own.season ? `, season ${own.season.toFixed(1)}` : ', season not played yet (up to 60)' : ''}{own.streak ? `, streak +${own.streak}` : ''}</span>
        </p>
      )}
      {status === 'error' && <p className="dlb-note">Your score didn’t go through. It is saved here and will be sent next time.</p>}
      {rows === null ? (
        <p className="dlb-note">{loaded ? 'The leaderboard is offline right now. Your result is saved here.' : 'Loading…'}</p>
      ) : rows.length === 0 ? (
        <p className="dlb-note">Nobody has posted today yet. Be the first.</p>
      ) : (
        <ol className="dlb-rows">
          {rows.slice(0, 10).map((r, i) => (
            <li key={r.userId} className={i === myIndex ? 'is-me' : undefined}>
              <span className="dlb-rank">{i + 1}</span>
              <span className="dlb-name">{r.nickname}{r.verified ? <span className="dlb-ok" title="Checked by the server"> ✓</span> : null}</span>
              <span className="dlb-score">{r.points.toFixed(1)}{r.days !== undefined ? <small>, {r.days}d</small> : null}</span>
            </li>
          ))}
          {myIndex >= 10 && rows[myIndex] && (
            <li className="is-me">
              <span className="dlb-rank">{myIndex + 1}</span>
              <span className="dlb-name">{rows[myIndex].nickname}</span>
              <span className="dlb-score">{rows[myIndex].points.toFixed(1)}</span>
            </li>
          )}
        </ol>
      )}
    </section>
  );
}
