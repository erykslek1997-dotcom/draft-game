-- Draftverse online: the daily drafts' leaderboard (2026-11-11).
-- Paste the whole file into Supabase → SQL Editor → Run. Safe to run again.
--
-- Who can do what (Row Level Security):
--   * everyone, signed in or not, can READ profiles and scores (the leaderboard is public);
--   * a signed-in player can WRITE only his own profile and his own scores;
--   * a score is today's only; the same row is updated once the season adds its points.

-- A player's public name. id = the Google account's Supabase user id.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 2 and 24),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles are public" on public.profiles;
create policy "profiles are public" on public.profiles for select using (true);

drop policy if exists "own profile insert" on public.profiles;
create policy "own profile insert" on public.profiles for insert with check (auth.uid() = id);

drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- One result per player, mode and day (the same draft for everyone that day).
create table if not exists public.daily_scores (
  user_id uuid not null references auth.users (id) on delete cascade,
  mode text not null check (mode in ('mini', 'alltime', 'bomb')),
  day date not null,
  overall numeric(6, 2) not null check (overall between 0 and 150),
  place int not null check (place between 1 and 40),
  field int not null check (field between 2 and 40),
  points numeric(6, 1) not null default 0 check (points between 0 and 130),
  draft_points numeric(6, 1) not null default 0,
  season_points numeric(6, 1) not null default 0,
  streak_points numeric(6, 1) not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, mode, day)
);

-- Columns added after the first version (safe to run again).
alter table public.daily_scores add column if not exists points numeric(6, 1) not null default 0;
alter table public.daily_scores add column if not exists draft_points numeric(6, 1) not null default 0;
alter table public.daily_scores add column if not exists season_points numeric(6, 1) not null default 0;
alter table public.daily_scores add column if not exists streak_points numeric(6, 1) not null default 0;

create index if not exists daily_scores_board on public.daily_scores (mode, day, points desc);

alter table public.daily_scores enable row level security;

drop policy if exists "scores are public" on public.daily_scores;
create policy "scores are public" on public.daily_scores for select using (true);

-- Only your own score, only for today (a day either side for time zones).
drop policy if exists "own score insert" on public.daily_scores;
create policy "own score insert" on public.daily_scores for insert with check (
  auth.uid() = user_id
  and day between (now() at time zone 'utc')::date - 1 and (now() at time zone 'utc')::date + 1
);

-- The season is played after the draft: the same row gets its season points later that day.
drop policy if exists "own score update" on public.daily_scores;
create policy "own score update" on public.daily_scores for update using (
  auth.uid() = user_id
  and day between (now() at time zone 'utc')::date - 1 and (now() at time zone 'utc')::date + 1
) with check (auth.uid() = user_id);


-- This week's table: points summed per player and mode, Monday to Sunday (UTC).
create or replace view public.weekly_leaderboard
with (security_invoker = true) as
select s.mode, date_trunc('week', s.day)::date as week, s.user_id, p.nickname,
       sum(s.points) as points, count(*) as days
from public.daily_scores s
join public.profiles p on p.id = s.user_id
group by s.mode, date_trunc('week', s.day), s.user_id, p.nickname;

grant select on public.weekly_leaderboard to anon, authenticated;

-- 2026-11-11: the server check (scripts/verifyDaily.ts, hourly in GitHub Actions). The game sends
-- the draft's proof; only the checker (secret key) may set `verified`.
alter table public.daily_scores add column if not exists proof jsonb;
alter table public.daily_scores add column if not exists verified text not null default 'pending';

create or replace function public.daily_scores_keep_pending() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('request.jwt.claims', true)::json ->> 'role', '') <> 'service_role' then
    new.verified := 'pending';
  end if;
  return new;
end $$;

drop trigger if exists daily_scores_keep_pending on public.daily_scores;
create trigger daily_scores_keep_pending before insert or update on public.daily_scores
for each row execute function public.daily_scores_keep_pending();

-- The leaderboard as the game reads it: score + nickname in one query.
create or replace view public.daily_leaderboard
with (security_invoker = true) as
select s.mode, s.day, s.overall, s.place, s.field, s.points, s.draft_points, s.season_points, s.streak_points, s.created_at, s.user_id, p.nickname, s.verified
from public.daily_scores s
join public.profiles p on p.id = s.user_id;

grant select on public.daily_leaderboard to anon, authenticated;

-- 2026-11-12: every finished draft (dailies too) for the account's stats and XP; free drafts (not the
-- daily) also add a few points to the week's table, minus for the bottom half so grinding weak
-- drafts costs. Ids come from the game (one per draft and player), so a result is only counted once.
create table if not exists public.draft_results (
  id text not null check (char_length(id) between 8 and 80),
  user_id uuid not null references auth.users (id) on delete cascade,
  mode text not null check (mode in ('drawfive', 'mini', 'alltime', 'bomb')),
  daily boolean not null default false,
  place int not null check (place between 1 and 40),
  field int not null check (field between 2 and 40),
  overall numeric(6, 2) not null check (overall between 0 and 150),
  won boolean not null default false,
  title boolean not null default false,
  points numeric(4, 1) not null default 0 check (points between -8 and 8),
  xp int not null default 0 check (xp between 0 and 60),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists draft_results_user on public.draft_results (user_id, created_at);

alter table public.draft_results enable row level security;

drop policy if exists "results are public" on public.draft_results;
create policy "results are public" on public.draft_results for select using (true);

drop policy if exists "own result insert" on public.draft_results;
create policy "own result insert" on public.draft_results for insert with check (auth.uid() = user_id and created_at > now() - interval '1 hour');

-- The season (a title) comes after the draft: the same row is updated within the day.
drop policy if exists "own result update" on public.draft_results;
create policy "own result update" on public.draft_results for update using (auth.uid() = user_id and created_at > now() - interval '1 day') with check (auth.uid() = user_id);

-- No more than 40 drafts a day per player (a cap on farming).
create or replace function public.draft_results_daily_cap() returns trigger
language plpgsql as $$
begin
  if (select count(*) from public.draft_results where user_id = new.user_id and created_at > now() - interval '1 day') >= 40 then
    raise exception 'daily draft cap reached';
  end if;
  return new;
end $$;

drop trigger if exists draft_results_daily_cap on public.draft_results;
create trigger draft_results_daily_cap before insert on public.draft_results
for each row execute function public.draft_results_daily_cap();

-- The week's table: the dailies' points plus the free drafts' (same columns as before).
create or replace view public.weekly_leaderboard
with (security_invoker = true) as
select x.mode, x.week, x.user_id, p.nickname, sum(x.points) as points, count(*) filter (where x.daily_row) as days
from (
  select s.mode, date_trunc('week', s.day)::date as week, s.user_id, s.points, true as daily_row from public.daily_scores s
  union all
  select r.mode, date_trunc('week', r.created_at at time zone 'utc')::date, r.user_id, r.points, false from public.draft_results r where not r.daily
) x
join public.profiles p on p.id = x.user_id
group by x.mode, x.week, x.user_id, p.nickname;

-- 2026-11-12: limits on writes, so nobody can flood the server. Every write a player makes is logged
-- for a day; too many in a window and the write is refused ("rate limit"). The log is private (no
-- policies: only the functions below, running as the owner, can touch it).
create table if not exists public.rate_events (
  user_id uuid not null,
  kind text not null,
  at timestamptz not null default now()
);
create index if not exists rate_events_lookup on public.rate_events (user_id, kind, at);
alter table public.rate_events enable row level security;

create or replace function public.rate_check(p_kind text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  -- The checker (secret key) and SQL Editor have no user: not limited.
  if uid is null then return; end if;
  delete from rate_events where user_id = uid and at < now() - interval '1 day';
  if (select count(*) from rate_events where user_id = uid and kind = p_kind and at > now() - p_window) >= p_max then
    raise exception 'rate limit: too many % requests, try again later', p_kind using errcode = 'P0001';
  end if;
  insert into rate_events (user_id, kind) values (uid, p_kind);
end $$;

revoke all on function public.rate_check(text, int, interval) from public, anon, authenticated;

create or replace function public.rate_limit_writes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'daily_scores' then
    perform rate_check('score', 20, interval '10 minutes');
    perform rate_check('score_day', 120, interval '1 day');
  elsif tg_table_name = 'draft_results' then
    perform rate_check('draft', 15, interval '10 minutes');
  elsif tg_table_name = 'profiles' then
    perform rate_check('profile', 10, interval '1 day');
  end if;
  return new;
end $$;

drop trigger if exists daily_scores_rate on public.daily_scores;
create trigger daily_scores_rate before insert or update on public.daily_scores
for each row execute function public.rate_limit_writes();

drop trigger if exists draft_results_rate on public.draft_results;
create trigger draft_results_rate before insert or update on public.draft_results
for each row execute function public.rate_limit_writes();

drop trigger if exists profiles_rate on public.profiles;
create trigger profiles_rate before insert or update on public.profiles
for each row execute function public.rate_limit_writes();

-- Guests (anonymous sign-in, for multiplayer without an account) play but don't post: only real
-- accounts write profiles, scores and the career.
drop policy if exists "own profile insert" on public.profiles;
create policy "own profile insert" on public.profiles for insert with check (auth.uid() = id and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false);

drop policy if exists "own score insert" on public.daily_scores;
create policy "own score insert" on public.daily_scores for insert with check (
  auth.uid() = user_id
  and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  and day between (now() at time zone 'utc')::date - 1 and (now() at time zone 'utc')::date + 1
);

drop policy if exists "own result insert" on public.draft_results;
create policy "own result insert" on public.draft_results for insert with check (
  auth.uid() = user_id
  and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  and created_at > now() - interval '1 hour'
);

-- ============================================================================================
-- 2026-11-12: unique names and multiplayer (Mini Draft with friends). Safe to run again.
-- ============================================================================================

-- Names are unique, ignoring case. (If this fails, two profiles already share a name: rename one.)
create unique index if not exists profiles_nickname_unique on public.profiles (lower(nickname));

-- A room: a Mini Draft board (its seed) that up to max_players people draft together; the other
-- teams are CPU GMs. The code is what friends type or open as ?room=CODE.
create table if not exists public.mp_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z2-9]{5}$'),
  host uuid not null references auth.users (id) on delete cascade,
  seed bigint not null,
  max_players int not null default 4 check (max_players between 2 and 16),
  clock_s int not null default 120 check (clock_s between 15 and 600),
  status text not null default 'lobby' check (status in ('lobby', 'draft', 'done')),
  started_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.mp_members (
  room_id uuid not null references public.mp_rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 2 and 24),
  level int not null default 1 check (level between 1 and 999),
  slot int check (slot between 0 and 15),
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.mp_picks (
  room_id uuid not null references public.mp_rooms (id) on delete cascade,
  pick_no int not null check (pick_no between 1 and 80),
  player_id text not null check (char_length(player_id) <= 80),
  by_user uuid not null,
  made_at timestamptz not null default now(),
  primary key (room_id, pick_no)
);

alter table public.mp_rooms enable row level security;
alter table public.mp_members enable row level security;
alter table public.mp_picks enable row level security;

-- Only members see a room; every write goes through the functions below.
create or replace function public.mp_is_member(p_room uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from mp_members where room_id = p_room and user_id = auth.uid());
$$;

drop policy if exists "members read rooms" on public.mp_rooms;
create policy "members read rooms" on public.mp_rooms for select using (public.mp_is_member(id));
drop policy if exists "members read members" on public.mp_members;
create policy "members read members" on public.mp_members for select using (public.mp_is_member(room_id));
drop policy if exists "members read picks" on public.mp_picks;
create policy "members read picks" on public.mp_picks for select using (public.mp_is_member(room_id));

-- Live updates (Realtime) for picks, members and the room's status.
do $$ begin
  alter publication supabase_realtime add table public.mp_picks, public.mp_members, public.mp_rooms;
exception when duplicate_object then null; end $$;

-- How many people are in live rooms right now (the free plan holds 200 live connections).
create or replace function public.mp_live_players() returns int
language sql security definer stable set search_path = public as $$
  select count(*)::int from mp_members m join mp_rooms r on r.id = m.room_id
  where r.status <> 'done' and m.last_seen > now() - interval '1 minute';
$$;

-- 2026-11-12: a room is a Mini (16 teams) or a Duel (2 teams, one each).
alter table public.mp_rooms add column if not exists teams int not null default 16 check (teams in (2, 16));
alter table public.mp_rooms add column if not exists cap numeric not null default 70 check (cap between 40 and 120);
drop function if exists public.mp_create(bigint, text, int, int, int);
drop function if exists public.mp_create(bigint, text, int, int, int, int);
drop function if exists public.mp_create(bigint, text, int, int, int, int, numeric);
-- 2026-11-13: the All-Time Draft online (16 teams, 9 rounds, up to 8 people).
alter table public.mp_rooms add column if not exists rounds int not null default 5 check (rounds in (5, 9));
-- 2026-12-04: the ten-man roster — All-Time rooms play 10 rounds (16 × 10 picks); 9 stays valid for rooms made before.
alter table public.mp_rooms drop constraint if exists mp_rooms_rounds_check;
alter table public.mp_rooms add constraint mp_rooms_rounds_check check (rounds in (5, 9, 10));
alter table public.mp_picks drop constraint if exists mp_picks_pick_no_check;
alter table public.mp_picks add constraint mp_picks_pick_no_check check (pick_no between 1 and 160);
-- A player's final roster (spans) and rotation after the draft, for the shared season.
alter table public.mp_members add column if not exists final jsonb check (final is null or octet_length(final::text) < 8000);

create or replace function public.mp_create(p_seed bigint, p_nick text, p_level int, p_max int default 4, p_clock int default 120, p_teams int default 16, p_cap numeric default 70, p_rounds int default 5) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_code text;
  v_room uuid;
  i int;
begin
  if uid is null then raise exception 'not signed in' using errcode = 'P0001'; end if;
  perform rate_check('room', 10, interval '1 hour');
  if mp_live_players() >= 180 then raise exception 'server_full' using errcode = 'P0001'; end if;
  -- Old rooms go: nobody plays a Mini Draft for a day.
  delete from mp_rooms where created_at < now() - interval '1 day';
  for i in 1..20 loop
    v_code := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 5));
    begin
      insert into mp_rooms (code, host, seed, max_players, clock_s, teams, cap, rounds)
      values (v_code, uid, p_seed, case when p_teams = 2 then 2 else least(p_max, 8) end, p_clock, case when p_teams = 2 then 2 else 16 end, p_cap,
              case when p_rounds in (9, 10) and p_teams = 16 then p_rounds else 5 end) returning id into v_room;
      exit;
    exception when unique_violation then v_room := null;
    end;
  end loop;
  if v_room is null then raise exception 'no free code' using errcode = 'P0001'; end if;
  insert into mp_members (room_id, user_id, nickname, level) values (v_room, uid, left(trim(p_nick), 24), greatest(1, least(999, p_level)));
  return v_code;
end $$;

-- Joins by code; joining a room you are already in (a refresh) just says hello again.
create or replace function public.mp_join(p_code text, p_nick text, p_level int) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r mp_rooms;
begin
  if uid is null then raise exception 'not signed in' using errcode = 'P0001'; end if;
  select * into r from mp_rooms where code = upper(trim(p_code)) for update;
  if r.id is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  if exists (select 1 from mp_members where room_id = r.id and user_id = uid) then
    update mp_members set last_seen = now() where room_id = r.id and user_id = uid;
    return r.id;
  end if;
  perform rate_check('join', 30, interval '1 hour');
  if r.status <> 'lobby' then raise exception 'started' using errcode = 'P0001'; end if;
  if (select count(*) from mp_members where room_id = r.id) >= r.max_players then raise exception 'full' using errcode = 'P0001'; end if;
  if mp_live_players() >= 180 then raise exception 'server_full' using errcode = 'P0001'; end if;
  insert into mp_members (room_id, user_id, nickname, level) values (r.id, uid, left(trim(p_nick), 24), greatest(1, least(999, p_level)));
  return r.id;
end $$;

create or replace function public.mp_leave(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r mp_rooms;
begin
  select * into r from mp_rooms where id = p_room;
  if r.id is null then return; end if;
  -- In the lobby you simply leave (the host's leaving closes the room); once the draft is on,
  -- your team stays and the CPU drafts for it.
  if r.status = 'lobby' then
    if r.host = auth.uid() then delete from mp_rooms where id = p_room;
    else delete from mp_members where room_id = p_room and user_id = auth.uid();
    end if;
  else
    update mp_members set last_seen = now() - interval '1 hour' where room_id = p_room and user_id = auth.uid();
  end if;
end $$;

-- The host starts: every member gets a random team (draft slot) of the sixteen.
create or replace function public.mp_start(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r mp_rooms;
begin
  select * into r from mp_rooms where id = p_room for update;
  if r.id is null or r.host <> auth.uid() then raise exception 'not the host' using errcode = 'P0001'; end if;
  if r.status <> 'lobby' then return; end if;
  -- A shuffled list of the sixteen slots, one per member.
  with slots as (select g as slot, row_number() over (order by random()) as rn from generate_series(0, r.teams - 1) g),
       ppl as (select user_id, row_number() over (order by random()) as rn from mp_members where room_id = p_room)
  update mp_members m set slot = slots.slot from ppl join slots using (rn)
  where m.room_id = p_room and m.user_id = ppl.user_id;
  update mp_rooms set status = 'draft', started_at = now() where id = p_room;
end $$;

-- A pick. Your own team's whenever it's on the clock; a CPU team's (or a team whose player ran out
-- of time or left) by anyone in the room: the game picks for it the same way on every screen.
create or replace function public.mp_pick(p_room uuid, p_pick int, p_player text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r mp_rooms;
  v_done int;
  v_slot int;
  v_owner mp_members;
  v_since timestamptz;
begin
  select * into r from mp_rooms where id = p_room for update;
  if r.id is null or r.status <> 'draft' then return false; end if;
  if not exists (select 1 from mp_members where room_id = p_room and user_id = uid) then raise exception 'not in this room' using errcode = 'P0001'; end if;
  select count(*), max(made_at) into v_done, v_since from mp_picks where room_id = p_room;
  if p_pick <> v_done + 1 or p_pick > r.teams * r.rounds then return false; end if;
  -- The snake: rounds alternate direction.
  v_slot := case when ((p_pick - 1) / r.teams) % 2 = 0 then (p_pick - 1) % r.teams else r.teams - 1 - (p_pick - 1) % r.teams end;
  select * into v_owner from mp_members where room_id = p_room and slot = v_slot;
  if v_owner.user_id is not null and v_owner.user_id <> uid
     and coalesce(v_since, r.started_at) > now() - make_interval(secs => r.clock_s)
     and v_owner.last_seen > now() - interval '30 seconds' then
    return false;
  end if;
  insert into mp_picks (room_id, pick_no, player_id, by_user) values (p_room, p_pick, p_player, uid)
  on conflict do nothing;
  if not found then return false; end if;
  if p_pick = r.teams * r.rounds then update mp_rooms set status = 'done' where id = p_room; end if;
  return true;
end $$;

-- "Still here", every few seconds; returns the server's clock so every screen counts the same.
create or replace function public.mp_ping(p_room uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
begin
  update mp_members set last_seen = now() where room_id = p_room and user_id = auth.uid();
  return now();
end $$;

-- 2026-11-12: the tournament goes round by round for the whole room: each player's rounds seen.
alter table public.mp_members add column if not exists tourney int not null default 0 check (tourney between 0 and 10);

create or replace function public.mp_tourney(p_room uuid, p_rounds int) returns void
language plpgsql security definer set search_path = public as $$
begin
  update mp_members set tourney = greatest(tourney, least(p_rounds, 10)), last_seen = now()
  where room_id = p_room and user_id = auth.uid() and tourney < least(p_rounds, 10);
end $$;
revoke all on function public.mp_tourney(uuid, int) from public, anon;
grant execute on function public.mp_tourney(uuid, int) to authenticated;

revoke all on function public.mp_create(bigint, text, int, int, int, int, numeric, int), public.mp_join(text, text, int), public.mp_leave(uuid),
  public.mp_start(uuid), public.mp_pick(uuid, int, text), public.mp_ping(uuid), public.mp_live_players() from public, anon;
grant execute on function public.mp_create(bigint, text, int, int, int, int, numeric, int), public.mp_join(text, text, int), public.mp_leave(uuid),
  public.mp_start(uuid), public.mp_pick(uuid, int, text), public.mp_ping(uuid) to authenticated;

-- 2026-11-13: your final roster and rotation after an All-Time room's draft (everyone's season
-- needs everyone's five). Only your own row, only once the draft is over.
create or replace function public.mp_final(p_room uuid, p_final jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if octet_length(p_final::text) >= 8000 then raise exception 'too big' using errcode = 'P0001'; end if;
  update mp_members m set final = p_final, last_seen = now()
  from mp_rooms r
  where m.room_id = p_room and m.user_id = auth.uid() and r.id = p_room and r.status = 'done';
end $$;
revoke all on function public.mp_final(uuid, jsonb) from public, anon;
grant execute on function public.mp_final(uuid, jsonb) to authenticated;

-- 2026-11-13: years changed live in an All-Time room. A swap is logged with the number of picks
-- in when it was made; every screen replays it at that point, so the boards stay the same.
create table if not exists public.mp_swaps (
  id bigserial primary key,
  room_id uuid not null references public.mp_rooms (id) on delete cascade,
  at_pick int not null check (at_pick between 0 and 144),
  slot int not null check (slot between 0 and 15),
  player_name text not null check (char_length(player_name) <= 80),
  span_id text not null check (char_length(span_id) <= 80),
  made_at timestamptz not null default now()
);
create index if not exists mp_swaps_room on public.mp_swaps (room_id, id);
alter table public.mp_swaps enable row level security;
drop policy if exists "members read swaps" on public.mp_swaps;
create policy "members read swaps" on public.mp_swaps for select using (public.mp_is_member(room_id));
do $$ begin
  alter publication supabase_realtime add table public.mp_swaps;
exception when duplicate_object then null; end $$;

create or replace function public.mp_swap(p_room uuid, p_at int, p_player text, p_span text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_slot int;
begin
  select slot into v_slot from mp_members where room_id = p_room and user_id = auth.uid();
  if v_slot is null then return false; end if;
  if not exists (select 1 from mp_rooms where id = p_room and status = 'draft') then return false; end if;
  perform rate_check('swap', 60, interval '10 minutes');
  -- Logged at the board as it stands now (2026-11-13: no refusals to retry): a pick that slipped
  -- in first just means the swap goes in after it. Every screen checks it against the cap anyway.
  perform 1 from mp_rooms where id = p_room for update;
  insert into mp_swaps (room_id, at_pick, slot, player_name, span_id)
  values (p_room, (select count(*) from mp_picks where room_id = p_room), v_slot, p_player, p_span);
  return true;
end $$;
revoke all on function public.mp_swap(uuid, int, text, text) from public, anon;
grant execute on function public.mp_swap(uuid, int, text, text) to authenticated;

-- ============================================================================================
-- 2026-12-02: delete my account (GDPR) and anonymous game data. Safe to run again.
-- ============================================================================================

-- A signed-in player deletes their own account. Every table with a user_id cascades from
-- auth.users, so the profile, daily scores, draft results and the rooms they host go with it.
-- Picks in other players' rooms keep only the bare uuid (mp_picks.by_user, no link to anyone).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from public.rate_events where user_id = uid;
  delete from auth.users where id = uid;
  -- a league with nobody left in it
  delete from public.crews c where not exists (select 1 from public.crew_members m where m.crew_id = c.id);
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Anonymous game events (src/online/telemetry.ts): no user id, no device id. Anyone may add a
-- row; nobody can read them through the API (no select policy) — only the project owner, in the
-- dashboard or with the service role.
create table if not exists public.game_events (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('mode_open', 'draft_end')),
  mode text not null check (char_length(mode) <= 24),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 4096),
  created_at timestamptz not null default now()
);
alter table public.game_events enable row level security;
drop policy if exists "anyone adds game events" on public.game_events;
create policy "anyone adds game events" on public.game_events for insert to anon, authenticated with check (true);
create index if not exists game_events_kind_time on public.game_events (kind, created_at);

-- 2026-12-09 (the crest editor): each player's own team in a room, their name and crest, so every
-- screen shows it in place of the pool team the seed dealt to their seat. Only your own row; small.
alter table public.mp_members add column if not exists team jsonb;
create or replace function public.mp_team(p_room uuid, p_team jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_team is null or octet_length(p_team::text) >= 600 then raise exception 'too big' using errcode = 'P0001'; end if;
  update mp_members set team = p_team, last_seen = now() where room_id = p_room and user_id = auth.uid();
end $$;
revoke all on function public.mp_team(uuid, jsonb) from public, anon;
grant execute on function public.mp_team(uuid, jsonb) to authenticated;

-- ============================================================================================
-- 2026-12-24: before the launch. Safe to run again; no existing row is changed.
-- ============================================================================================

-- 1 · An All-Time room is 16 teams × 10 rounds = 160 picks; the limit was still 144 (nine rounds),
--     so the last round could not be finished. Its cap is 135 caps and the limit was 120, so such a
--     room could not even be opened.
alter table public.mp_rooms drop constraint if exists mp_rooms_cap_check;
alter table public.mp_rooms add constraint mp_rooms_cap_check check (cap between 40 and 200);
alter table public.mp_picks drop constraint if exists mp_picks_pick_no_check;
alter table public.mp_picks add constraint mp_picks_pick_no_check check (pick_no between 1 and 160);
alter table public.mp_swaps drop constraint if exists mp_swaps_at_pick_check;
alter table public.mp_swaps add constraint mp_swaps_at_pick_check check (at_pick between 0 and 160);

-- 2 · The points are worked out here, from the place, not taken from the browser (the same rules as
--     src/online/points.ts and careerPoints.ts; scripts/testDatabase.sh compares the two).
create or replace function public.js_round1(x double precision) returns numeric
language sql immutable as $$ select (floor(x * 10 + 0.5) / 10)::numeric $$;

create or replace function public.place_points(p_place int, p_field int) returns numeric
language sql immutable as $$
  select case
    when p_place <= 1 then 40
    when p_place = 2 then 34
    when p_place = 3 then 30
    else greatest(4, public.js_round1(30 - (p_place - 3) * (case when p_field > 3 then 26.0 / (p_field - 3) else 0 end)))
  end::numeric
$$;

create or replace function public.is_checker() returns boolean
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role', '') = 'service_role'
$$;

create or replace function public.daily_scores_points() returns trigger
language plpgsql set search_path = public as $$
declare
  v_place numeric;
  v_run int := 0;
begin
  if is_checker() then return new; end if;
  if new.place > new.field then raise exception 'place outside the field' using errcode = 'P0001'; end if;
  if tg_op = 'UPDATE' then new.created_at := old.created_at; else new.created_at := now(); end if;
  v_place := place_points(new.place, new.field);
  if new.mode = 'mini' then
    -- the draft counts double, with up to 10 for the margin over the day's median
    new.draft_points := greatest(v_place * 2, least(v_place * 2 + 20, new.draft_points));
    new.season_points := 0;
  else
    new.draft_points := v_place;
    new.season_points := greatest(0, least(60, new.season_points));
  end if;
  -- the streak: the days in a row posted on this account before this one, +2 each, up to +10
  while v_run < 5 and exists (select 1 from daily_scores where user_id = new.user_id and mode = new.mode and day = new.day - (v_run + 1)) loop
    v_run := v_run + 1;
  end loop;
  new.streak_points := v_run * 2;
  new.points := new.draft_points + new.season_points + new.streak_points;
  return new;
end $$;
drop trigger if exists daily_scores_points on public.daily_scores;
create trigger daily_scores_points before insert or update on public.daily_scores
for each row execute function public.daily_scores_points();

create or replace function public.draft_results_points() returns trigger
language plpgsql set search_path = public as $$
declare
  v_standing double precision;
  v_weight int;
begin
  if is_checker() then return new; end if;
  if tg_op = 'UPDATE' then
    -- only the win and the title come later; the draft itself stays as first posted
    new.id := old.id; new.user_id := old.user_id; new.mode := old.mode; new.daily := old.daily;
    new.place := old.place; new.field := old.field; new.overall := old.overall; new.created_at := old.created_at;
  else
    new.created_at := now();
  end if;
  if new.place > new.field then raise exception 'place outside the field' using errcode = 'P0001'; end if;
  if new.mode = 'drawfive' then new.title := false; else new.won := false; end if;
  v_weight := case new.mode when 'drawfive' then 2 when 'mini' then 3 else 5 end;
  v_standing := (new.field - new.place)::double precision / (new.field - 1);
  new.points := case when new.daily then 0 else js_round1((v_standing - 0.5) * 2 * v_weight + case when new.title then 2 else 0 end) end;
  new.xp := least(60, floor((10 + floor(10 * v_standing + 0.5) + case when new.won then 5 else 0 end + case when new.title then 15 else 0 end)
                            * (case when new.daily then 1.5 else 1 end) + 0.5))::int;
  return new;
end $$;
drop trigger if exists draft_results_points on public.draft_results;
create trigger draft_results_points before insert or update on public.draft_results
for each row execute function public.draft_results_points();

-- 3 · Anonymous game data can't fill the database: small rows, at most 600 a minute from everyone
--     together, and none once the table holds 150 MB. Over that a row is dropped without an error,
--     so the game never notices.
alter table public.game_events drop constraint if exists game_events_kind_check;
alter table public.game_events add constraint game_events_kind_check check (kind in ('mode_open', 'draft_end', 'crash'));
alter table public.game_events drop constraint if exists game_events_small;
alter table public.game_events add constraint game_events_small check (pg_column_size(data) < 2048) not valid;
create index if not exists game_events_time on public.game_events (created_at);
create or replace function public.game_events_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.created_at := now();
  if pg_total_relation_size('public.game_events') > 150 * 1024 * 1024 then return null; end if;
  if (select count(*) from (select 1 from game_events where created_at > now() - interval '1 minute' limit 600) x) >= 600 then return null; end if;
  return new;
end $$;
drop trigger if exists game_events_limit on public.game_events;
create trigger game_events_limit before insert on public.game_events
for each row execute function public.game_events_limit();
revoke all on function public.game_events_limit() from public, anon, authenticated;

-- 2026-12-25: the leagues. Each All-Time and Mini draft carries the league it was played in; the ladder is counted
-- here from the results (the same rules as src/online/ladder.ts; scripts/testDatabase.sh compares the two).
-- Players read the ladder and never write it.
alter table public.draft_results add column if not exists league int;
alter table public.draft_results drop constraint if exists draft_results_league_check;
alter table public.draft_results add constraint draft_results_league_check check (league is null or (league between 1 and 10 and mode in ('alltime', 'mini') and not daily));

create or replace function public.league_points(p_place int, p_field int, p_title boolean) returns int
language sql immutable as $$
  select (array[40, 32, 26, 20, 14, 10, 6, 3, 0, -4, -7, -10, -12, -14, -16, -18])[1 + greatest(0, least(15,
    case when p_field > 1 then floor((p_place - 1) * 15.0 / (p_field - 1) + 0.5)::int else 0 end))]
    + case when p_title then 25 else 0 end
$$;
-- A Mini Draft is half as long: half the points.
create or replace function public.league_gain(p_mode text, p_place int, p_field int, p_title boolean) returns int
language sql immutable as $$
  select case when p_mode = 'mini' then floor(league_points(p_place, p_field, p_title) / 2.0 + 0.5)::int else league_points(p_place, p_field, p_title) end
$$;

create table if not exists public.ladder (
  user_id uuid primary key references auth.users (id) on delete cascade,
  league int not null,
  points int not null,
  cold int not null default 0,
  best int not null,
  drafts int not null,
  titles int not null,
  updated_at timestamptz not null default now()
);
create index if not exists ladder_order on public.ladder (league desc, points desc);
alter table public.ladder enable row level security;
drop policy if exists "the ladder is public" on public.ladder;
create policy "the ladder is public" on public.ladder for select using (true);
revoke insert, update, delete on public.ladder from anon, authenticated;

create or replace function public.ladder_stand(p_user uuid) returns table (league int, points int, cold int, best int, drafts int, titles int)
language plpgsql stable set search_path = public as $$
declare
  v_need int[] := array[60, 70, 80, 90, 100, 110, 120, 130, 140];
  v_gain int;
  r record;
begin
  league := 1; points := 0; cold := 0; best := 1; drafts := 0; titles := 0;
  for r in select d.league as l, d.mode, d.place, d.field, d.title from draft_results d where d.user_id = p_user and d.league is not null order by d.created_at, d.id loop
    drafts := drafts + 1;
    if r.title then titles := titles + 1; end if;
    -- a guest who signs in keeps the league he played in, up to the fifth
    if least(r.l, 5) > league then league := least(r.l, 5); points := 0; cold := 0; best := greatest(best, league); end if;
    continue when r.l < league;
    v_gain := league_gain(r.mode, r.place, r.field, r.title);
    points := greatest(0, points + v_gain);
    cold := case when points = 0 and v_gain <= case when r.mode = 'mini' then -6 else -12 end then cold + 1 else 0 end;
    if league < 10 and points >= v_need[league] then
      league := league + 1; points := 0;
    elsif cold >= 3 and league > 1 then
      league := league - 1; points := floor(v_need[league] / 2.0 + 0.5); cold := 0;
    end if;
    best := greatest(best, league);
  end loop;
  return next;
end $$;

-- The league stays as first posted, like the place.
create or replace function public.draft_results_league() returns trigger
language plpgsql as $$ begin new.league := old.league; return new; end $$;
drop trigger if exists draft_results_league on public.draft_results;
create trigger draft_results_league before update on public.draft_results
for each row execute function public.draft_results_league();

create or replace function public.ladder_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.league is not null then
    insert into ladder (user_id, league, points, cold, best, drafts, titles)
      select new.user_id, s.league, s.points, s.cold, s.best, s.drafts, s.titles from ladder_stand(new.user_id) s
      on conflict (user_id) do update set league = excluded.league, points = excluded.points, cold = excluded.cold, best = excluded.best,
        drafts = excluded.drafts, titles = excluded.titles, updated_at = now();
  end if;
  return null;
end $$;
drop trigger if exists ladder_update on public.draft_results;
create trigger ladder_update after insert or update on public.draft_results
for each row execute function public.ladder_update();
revoke all on function public.ladder_update() from public, anon, authenticated;

create or replace view public.ladder_board
with (security_invoker = true) as
select l.user_id, p.nickname, l.league, l.points, l.best, l.drafts, l.titles, l.updated_at
from public.ladder l join public.profiles p on p.id = l.user_id;
grant select on public.ladder to anon, authenticated;
grant select on public.ladder_board to anon, authenticated;

-- This week in each league, Monday to Sunday (UTC): the ladder points won there, never under zero.
create or replace view public.league_week
with (security_invoker = true) as
select r.league, date_trunc('week', r.created_at at time zone 'utc')::date as week, r.user_id, p.nickname,
       greatest(0, sum(public.league_gain(r.mode, r.place, r.field, r.title))) as points, count(*) as drafts, count(*) filter (where r.title) as titles
from public.draft_results r join public.profiles p on p.id = r.user_id
where r.league is not null
group by r.league, date_trunc('week', r.created_at at time zone 'utc'), r.user_id, p.nickname;
grant select on public.league_week to anon, authenticated;

-- ============================================================================================
-- 2027-01-01: The Collection on the account. Safe to run again.
-- ============================================================================================

-- Every man a player has drafted, in one row: {"Kobe Bryant": {"d": first day, "n": drafted, "w": won, "t": titles,
-- "b": best night, "h": honors, "x": {special card: day}}}. Read by its owner only, written only by collection_add below.
create table if not exists public.collections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  men jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.collections enable row level security;
revoke insert, update, delete on public.collections from anon, authenticated;
grant select on public.collections to authenticated;
drop policy if exists "own collection" on public.collections;
create policy "own collection" on public.collections for select using (auth.uid() = user_id);

-- One man on two devices: the higher of each count, the better night, all of his cards. Nothing earned on either is lost,
-- and the same man sent twice changes nothing.
create or replace function public.collection_man(a jsonb, b jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select case when a is null then b when b is null then a else jsonb_strip_nulls(jsonb_build_object(
    'd', least(a ->> 'd', b ->> 'd'),
    'n', greatest((a ->> 'n')::int, (b ->> 'n')::int),
    'w', greatest((a ->> 'w')::int, (b ->> 'w')::int),
    't', greatest((a ->> 't')::int, (b ->> 't')::int),
    'b', case when a -> 'b' is null or (b #>> '{b,5}')::numeric > (a #>> '{b,5}')::numeric then b -> 'b' else a -> 'b' end,
    'h', (select jsonb_agg(distinct h) from jsonb_array_elements(coalesce(a -> 'h', '[]') || coalesce(b -> 'h', '[]')) h),
    'x', (select jsonb_object_agg(k, d) from (
            select k, min(d) as d from (
              select key as k, value as d from jsonb_each_text(coalesce(a -> 'x', '{}'))
              union all select key, value from jsonb_each_text(coalesce(b -> 'x', '{}'))) u group by k) m)
  )) end
$$;

-- Adds men to the caller's collection; answers how many it holds now.
create or replace function public.collection_add(p_men jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  old jsonb;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'not signed in'; end if;
  if jsonb_typeof(p_men) is distinct from 'object' or octet_length(p_men::text) > 600000 then raise exception 'bad collection'; end if;
  if exists (select 1 from jsonb_each(p_men) e where jsonb_typeof(e.value) <> 'object' or char_length(e.key) > 60 or octet_length(e.value::text) > 1500
             or jsonb_typeof(e.value -> 'n') is distinct from 'number' or coalesce(e.value ->> 'd', '') !~ '^\d{4}-\d\d-\d\d$') then
    raise exception 'bad collection';
  end if;
  perform rate_check('collection', 60, interval '10 minutes');
  insert into collections (user_id) values (uid) on conflict do nothing;
  select men into old from collections where user_id = uid for update;
  old := old || coalesce((select jsonb_object_agg(e.key, collection_man(old -> e.key, e.value)) from jsonb_each(p_men) e), '{}');
  -- the game has under 1,700 cards
  if (select count(*) from jsonb_object_keys(old)) > 2500 then raise exception 'bad collection'; end if;
  update collections set men = old, updated_at = now() where user_id = uid;
  return (select count(*) from jsonb_object_keys(old));
end $$;
revoke all on function public.collection_add(jsonb) from public, anon;
grant execute on function public.collection_add(jsonb) to authenticated;
revoke all on function public.collection_man(jsonb, jsonb) from public, anon, authenticated;

-- ============================================================================================
-- 2027-01-01: a league with friends. A name and a link; everybody in it is on one table, today's and the week's (Monday to
-- Sunday), counted from the three dailies, where everybody has the same cards. Guests play too, with a name of their own.
-- Nobody reads or writes these tables directly: everything goes through the functions below. Safe to run again.
-- ============================================================================================
create table if not exists public.crews (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z2-9]{6}$'),
  name text not null check (char_length(name) between 2 and 24),
  created_at timestamptz not null default now()
);
create table if not exists public.crew_members (
  id bigint generated always as identity primary key,
  crew_id uuid not null references public.crews (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- a guest's name; who has an account goes by his name on the leaderboards
  nickname text not null check (char_length(nickname) between 2 and 24),
  guest boolean not null default false,
  -- a guest's own secret: with it he takes his place along when he signs in
  key uuid not null default gen_random_uuid() unique,
  joined_at timestamptz not null default now(),
  unique (crew_id, user_id)
);
create index if not exists crew_members_user on public.crew_members (user_id);
-- One daily of one player: `draft` and `later` (the season, or Draw Five's game) make the points.
create table if not exists public.crew_scores (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  mode text not null check (mode in ('alltime', 'mini', 'five')),
  draft numeric(5, 1) not null check (draft between 0 and 100),
  later numeric(5, 1) not null default 0 check (later between 0 and 60),
  primary key (user_id, day, mode)
);
alter table public.crews enable row level security;
alter table public.crew_members enable row level security;
alter table public.crew_scores enable row level security;
revoke all on public.crews, public.crew_members, public.crew_scores from anon, authenticated;

create or replace function public.crew_guest() returns boolean
language sql stable as $$ select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) $$;

-- Puts the caller on the table. A guest brings a name, and no two players of a league share one.
create or replace function public.crew_enter(p_crew uuid, p_nick text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_nick text := btrim(regexp_replace(coalesce(p_nick, ''), '\s+', ' ', 'g'));
  v_key uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = 'P0001'; end if;
  -- one at a time: the last place can't be taken twice
  perform 1 from crews where id = p_crew for update;
  select key into v_key from crew_members where crew_id = p_crew and user_id = uid;
  if found then return v_key; end if;
  if not crew_guest() then select p.nickname into v_nick from profiles p where p.id = uid; end if;
  if v_nick is null or char_length(v_nick) not between 2 and 24 then raise exception 'bad_name' using errcode = 'P0001'; end if;
  if (select count(*) from crew_members where user_id = uid) >= 5 then raise exception 'too_many' using errcode = 'P0001'; end if;
  if (select count(*) from crew_members where crew_id = p_crew) >= 20 then raise exception 'full' using errcode = 'P0001'; end if;
  if crew_guest() and exists (select 1 from crew_members m left join profiles p on p.id = m.user_id
                              where m.crew_id = p_crew and lower(coalesce(p.nickname, m.nickname)) = lower(v_nick)) then
    raise exception 'taken' using errcode = 'P0001';
  end if;
  insert into crew_members (crew_id, user_id, nickname, guest) values (p_crew, uid, v_nick, crew_guest()) returning key into v_key;
  return v_key;
end $$;

create or replace function public.crew_make(p_name text, p_nick text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_id uuid;
  v_code text;
  v_key uuid;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = 'P0001'; end if;
  if char_length(v_name) not between 2 and 24 then raise exception 'bad_league' using errcode = 'P0001'; end if;
  perform rate_check('crew', 10, interval '1 day');
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') into v_code from generate_series(1, 6);
    insert into crews (code, name) values (v_code, v_name) on conflict (code) do nothing returning id into v_id;
    exit when v_id is not null;
  end loop;
  v_key := crew_enter(v_id, p_nick);
  return jsonb_build_object('code', v_code, 'key', v_key);
end $$;

-- What a link opens: the league's name and who is in it. No code: only whether this database has leagues at all.
create or replace function public.crew_look(p_code text) returns jsonb
language sql security definer stable set search_path = public as $$
  select jsonb_build_object('code', c.code, 'name', c.name, 'players', (select count(*) from crew_members where crew_id = c.id),
    'host', (select coalesce(p.nickname, m.nickname) from crew_members m left join profiles p on p.id = m.user_id where m.crew_id = c.id order by m.id limit 1),
    'mine', exists (select 1 from crew_members where crew_id = c.id and user_id = auth.uid()))
  from crews c where c.code = upper(p_code)
$$;

create or replace function public.crew_join(p_code text, p_nick text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform rate_check('crew_join', 30, interval '1 hour');
  select id into v_id from crews where code = upper(p_code);
  if v_id is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  return jsonb_build_object('code', upper(p_code), 'key', crew_enter(v_id, p_nick));
end $$;

-- You leave; or whoever started the league (after him, who has been in it longest) takes somebody off it.
create or replace function public.crew_leave(p_code text, p_member bigint default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_crew uuid;
  v_gone uuid;
begin
  select m.crew_id into v_crew from crew_members m join crews c on c.id = m.crew_id where c.code = upper(p_code) and m.user_id = uid;
  if v_crew is null then return; end if;
  if p_member is null then
    delete from crew_members where crew_id = v_crew and user_id = uid returning user_id into v_gone;
  elsif (select user_id from crew_members where crew_id = v_crew order by id limit 1) = uid then
    delete from crew_members where crew_id = v_crew and id = p_member returning user_id into v_gone;
  end if;
  delete from crews where id = v_crew and not exists (select 1 from crew_members where crew_id = v_crew);
  -- results are kept for a table somebody can see
  delete from crew_scores where user_id = v_gone and not exists (select 1 from crew_members where user_id = v_gone);
end $$;

-- The caller's dailies: [{"day", "mode", "place", "field", "draft", "later"}]. The first result of a day stays; what comes after
-- the draft (the season, the game) is added once. The points of a place are worked out here, as for the public tables.
create or replace function public.crew_post(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r record;
  v_draft numeric;
  n int := 0;
begin
  if uid is null or not exists (select 1 from crew_members where user_id = uid) then return 0; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 12 then raise exception 'bad results' using errcode = 'P0001'; end if;
  perform rate_check('crew_post', 60, interval '10 minutes');
  for r in select * from jsonb_to_recordset(p_rows) as x(day date, mode text, place int, field int, draft numeric, later numeric) loop
    continue when r.day is null or r.day not between (now() at time zone 'utc')::date - 2 and (now() at time zone 'utc')::date + 1;
    continue when r.mode is null or r.mode not in ('alltime', 'mini', 'five');
    if r.mode = 'five' then
      v_draft := least(50, greatest(0, coalesce(r.draft, 0)));
    else
      if r.place is null or r.field is null or r.field not between 2 and 40 or r.place not between 1 and r.field then raise exception 'bad results' using errcode = 'P0001'; end if;
      v_draft := place_points(r.place, r.field);
      if r.mode = 'mini' then v_draft := greatest(v_draft * 2, least(v_draft * 2 + 20, coalesce(r.draft, 0))); end if;
    end if;
    insert into crew_scores (user_id, day, mode, draft, later)
      values (uid, r.day, r.mode, v_draft, case r.mode when 'mini' then 0 when 'five' then least(50, greatest(0, coalesce(r.later, 0))) else least(60, greatest(0, coalesce(r.later, 0))) end)
      on conflict (user_id, day, mode) do update set later = excluded.later where crew_scores.later = 0 and excluded.later > 0;
    n := n + 1;
  end loop;
  delete from crew_scores where user_id = uid and day < current_date - 200;
  return n;
end $$;

-- Every league the caller is in, on his own date: the table of the day and of the week, and who won the weeks before.
create or replace function public.crew_mine(p_day date) returns jsonb
language sql security definer stable set search_path = public as $$
  with mine as (
    select c.* from crews c join crew_members m on m.crew_id = c.id where m.user_id = auth.uid()
  ), people as (
    select m.*, coalesce(p.nickname, m.nickname) as nick from crew_members m join mine c on c.id = m.crew_id left join profiles p on p.id = m.user_id
  ), weeks as (
    select m.crew_id, m.id, date_trunc('week', s.day)::date as week, sum(s.draft + s.later) as points
    from people m join mine c on c.id = m.crew_id join crew_scores s on s.user_id = m.user_id
    where s.day between date_trunc('week', greatest(c.created_at::date - 1, p_day - 182)::timestamp)::date and p_day + 1
    group by m.crew_id, m.id, week
  ), won as (
    select * from (select w.*, rank() over (partition by crew_id, week order by points desc) as at from weeks w where week < date_trunc('week', p_day::timestamp)::date and points > 0) x where at = 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'code', c.code, 'name', c.name,
    'host', (select m.user_id = auth.uid() from people m where m.crew_id = c.id order by m.id limit 1),
    'last', (select jsonb_build_object('points', w.points, 'names', jsonb_agg(m.nick order by m.id)) from won w join people m on m.id = w.id
             where w.crew_id = c.id and w.week = date_trunc('week', p_day::timestamp)::date - 7 group by w.points),
    'men', (select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.nick, 'me', m.user_id = auth.uid(),
        'day', coalesce((select jsonb_object_agg(s.mode, s.draft + s.later) from crew_scores s where s.user_id = m.user_id and s.day = p_day), '{}'),
        'week', coalesce((select w.points from weeks w where w.id = m.id and w.week = date_trunc('week', p_day::timestamp)::date), 0),
        'crown', exists (select 1 from won w where w.id = m.id and w.week = date_trunc('week', p_day::timestamp)::date - 7),
        'titles', (select count(*) from won w where w.id = m.id)) order by m.id) from people m where m.crew_id = c.id)
  ) order by c.created_at), '[]') from mine c
$$;

-- A guest signs in: his places and his results go to the account. Where the account already plays, its own stay.
create or replace function public.crew_claim(p_key uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_was uuid;
  n int;
begin
  if uid is null or crew_guest() then raise exception 'not signed in' using errcode = 'P0001'; end if;
  select user_id into v_was from crew_members where key = p_key and guest;
  if v_was is null or v_was = uid then return 0; end if;
  insert into crew_scores select uid, day, mode, draft, later from crew_scores where user_id = v_was on conflict do nothing;
  delete from crew_members m where m.user_id = v_was and exists (select 1 from crew_members x where x.crew_id = m.crew_id and x.user_id = uid);
  update crew_members set user_id = uid, guest = false, key = gen_random_uuid() where user_id = v_was;
  get diagnostics n = row_count;
  delete from crew_scores where user_id = v_was;
  return n;
end $$;

revoke all on function public.crew_enter(uuid, text) from public, anon, authenticated;
revoke all on function public.crew_make(text, text), public.crew_join(text, text), public.crew_leave(text, bigint), public.crew_post(jsonb), public.crew_mine(date), public.crew_claim(uuid), public.crew_look(text) from public, anon;
grant execute on function public.crew_make(text, text), public.crew_join(text, text), public.crew_leave(text, bigint), public.crew_post(jsonb), public.crew_mine(date), public.crew_claim(uuid) to authenticated;
-- a link is looked at before anybody signs in
grant execute on function public.crew_look(text) to anon, authenticated;
