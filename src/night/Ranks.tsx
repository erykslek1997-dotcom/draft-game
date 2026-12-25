import { useEffect, useState } from 'react';
import { localDayKey } from '../components/dailyProgress';
import { leagueAt } from '../engine/leagues';
import { signInWithGoogle, useAccount } from '../online/account';
import { myStand } from '../online/career';
import { fetchDailyLeaderboard } from '../online/leaderboard';
import { fetchLadder, fetchLeagueWeek, type RankRow } from '../online/ladderBoard';
import { onlineEnabled } from '../online/supabase';
import { cx, Dialog } from './frame';
import './leagues.css';

/**
 * 2026-12-25 (the user: "główny powód do powrotu - leaderboardy"): the tables on the menu and after a league draft. The
 * ladder (everybody, by league), this week in your own league (new every Monday) and today's All-Time daily. Under the
 * leaders: you, and the one player right above you. A table that can't be read isn't drawn.
 */
type Table = { id: string; title: string; note: string; empty: string; rows: RankRow[] };

export function Ranks({ version = 0, daily = true, onShown }: { /** Bump to read again. */ version?: number; daily?: boolean; onShown?: (shown: boolean) => void }) {
  const { account } = useAccount();
  const [tables, setTables] = useState<Table[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const league = myStand().league;
  useEffect(() => {
    if (!onlineEnabled) return;
    let alive = true;
    const day = localDayKey();
    void Promise.all([
      fetchLadder(),
      fetchLeagueWeek(league, day),
      daily ? fetchDailyLeaderboard('alltime', day).then((l) => l?.map((r): RankRow => ({ userId: r.userId, nickname: r.nickname, value: r.points.toFixed(1) })) ?? null) : null,
    ]).then(([ladder, week, today]) => {
      if (!alive) return;
      const list: (Omit<Table, 'rows'> & { rows: RankRow[] | null })[] = [
        { id: 'ladder', title: 'The ladder', note: 'all leagues', empty: 'Nobody on it yet. One league draft puts you first.', rows: ladder },
        { id: 'week', title: `${leagueAt(league).name} this week`, note: 'new every Monday', empty: 'Nobody has played this week. The first draft leads.', rows: week },
        { id: 'today', title: 'Today’s daily', note: 'All-Time', empty: 'Nobody has posted today. Be the first.', rows: today },
      ];
      const read = list.filter((t): t is Table => t.rows !== null);
      setTables(read);
      onShown?.(read.length > 0);
    });
    return () => {
      alive = false;
    };
  }, [league, version, daily, account?.id, onShown]);
  if (!onlineEnabled || tables.length === 0) return null;
  const shown = tables.find((t) => t.id === open);
  return (
    <section className="ranks" id="ranks" aria-label="Leaderboards">
      <div className="f3-h">
        <span>Leaderboards</span>
        {account === null && (
          <button type="button" className="rk-in" onClick={() => void signInWithGoogle()}>
            Sign in to get on them →
          </button>
        )}
      </div>
      <div className="rk-cols">
        {tables.map((t) => (
          <div key={t.id} className="rk-t">
            <h3>
              {t.title} <small>{t.note}</small>
            </h3>
            {t.rows.length === 0 ? <p>{t.empty}</p> : <Rows rows={t.rows} me={account?.id} top={5} />}
            {t.rows.length > 5 && (
              <button type="button" className="lk-inline" onClick={() => setOpen(t.id)}>
                See all
              </button>
            )}
          </div>
        ))}
      </div>
      {shown && (
        <Dialog title={shown.title} small onClose={() => setOpen(null)}>
          <div className="rk-t rk-all">
            <Rows rows={shown.rows} me={account?.id} />
          </div>
        </Dialog>
      )}
    </section>
  );
}

function Rows({ rows, me, top }: { rows: RankRow[]; me?: string; top?: number }) {
  const mine = me ? rows.findIndex((r) => r.userId === me) : -1;
  // The leaders, then you with the one player to catch.
  const at = !top || rows.length <= top ? rows.map((_, i) => i) : mine < top ? [...Array(top).keys()] : [...new Set([...Array(top - 2).keys(), mine - 1, mine])];
  return (
    <ol className="rk-rows">
      {at.map((i, k) => (
        <li key={rows[i].userId} className={cx(i === mine && 'me', k > 0 && i > at[k - 1] + 1 && 'gap')}>
          <span>{i + 1}</span>
          <b>{rows[i].nickname}</b>
          {rows[i].tag && <small>{rows[i].tag}</small>}
          <em>{rows[i].value}</em>
        </li>
      ))}
    </ol>
  );
}
