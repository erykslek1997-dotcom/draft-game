-- Run by scripts/testDatabase.sh. a, b: players with accounts; g, h: guests.
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-00000000000d');
create schema t; grant usage on schema t to public;
create function t.be(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case who
    when 'a' then '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}'
    when 'b' then '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}'
    when 'g' then '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated","is_anonymous":true}'
    when 'h' then '{"sub":"00000000-0000-0000-0000-00000000000d","role":"authenticated","is_anonymous":true}'
    when 'server' then '{"role":"service_role"}' else '{"role":"anon"}' end, false);
  execute 'set role ' || case who when 'anon' then 'anon' when 'server' then 'service_role' else 'authenticated' end;
end $$;
create function t.ok(good boolean, what text) returns void language plpgsql as $$
begin if good is not true then raise exception 'FAIL: %', what; end if; raise notice 'PASS: %', what; end $$;
-- the statement must be refused, or change nothing
create function t.no(q text, what text) returns void language plpgsql as $$
declare n int := 0;
begin
  begin execute q; get diagnostics n = row_count; exception when others then n := 0; end;
  perform t.ok(n = 0, what);
end $$;
create function t.me(x text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || x)::uuid $$;

-- profiles
select t.be('a'); insert into profiles (id, nickname) values (t.me('a'), 'Ann');
select t.be('b'); insert into profiles (id, nickname) values (t.me('b'), 'Bob');
select t.no($$update profiles set nickname = 'Hacked' where id = t.me('a')$$, 'nobody renames another player');
select t.no($$update profiles set nickname = 'ANN' where id = t.me('b')$$, 'a name is taken whatever its case');
select t.no($$update profiles set nickname = repeat('x', 25) where id = t.me('b')$$, 'a name is at most 24 letters');
select t.be('g'); select t.no($$insert into profiles (id, nickname) values (t.me('c'), 'Guest')$$, 'a guest has no profile');
select t.be('anon'); select t.no($$insert into profiles (id, nickname) values (t.me('c'), 'Anon')$$, 'a stranger writes no profile');

-- daily scores
select t.be('a');
insert into daily_scores (user_id, mode, day, overall, place, field, points, draft_points, season_points, streak_points, created_at)
  values (t.me('a'), 'alltime', current_date - 1, 80, 16, 16, 130, 100, 20, 10, now() + interval '9 years');
select t.ok((select points = 24 and draft_points = 4 and season_points = 20 and streak_points = 0 and created_at <= now() from daily_scores where user_id = t.me('a')), 'false points for the last place become 4 + the season');
insert into daily_scores (user_id, mode, day, overall, place, field, points, season_points) values (t.me('a'), 'alltime', current_date, 90, 1, 16, 130, 999);
select t.ok((select points = 102 and season_points = 60 and streak_points = 2 from daily_scores where user_id = t.me('a') and day = current_date), 'the season is at most 60 and the streak comes from the posted days');
insert into daily_scores (user_id, mode, day, overall, place, field, points, draft_points, season_points) values (t.me('a'), 'mini', current_date, 90, 2, 16, 130, 81.4, 60);
select t.ok((select points = 81.4 and season_points = 0 from daily_scores where user_id = t.me('a') and mode = 'mini'), 'Mini: the draft doubled plus the margin, no season');
update daily_scores set verified = 'ok' where user_id = t.me('a') and mode = 'mini';
select t.ok((select verified = 'pending' from daily_scores where user_id = t.me('a') and mode = 'mini'), 'a player can''t give himself the check mark');
select t.no($$insert into daily_scores (user_id, mode, day, overall, place, field) values (t.me('a'), 'bomb', current_date - 5, 90, 1, 16)$$, 'no score for an old day');
select t.no($$insert into daily_scores (user_id, mode, day, overall, place, field) values (t.me('a'), 'bomb', current_date, 90, 9, 8)$$, 'no 9th place of 8');
select t.no($$insert into daily_scores (user_id, mode, day, overall, place, field) values (t.me('b'), 'bomb', current_date, 90, 1, 16)$$, 'no score for another player');
select t.be('b'); select t.no($$update daily_scores set overall = 1 where user_id = t.me('a')$$, 'nobody changes another player''s score');
select t.no($$delete from daily_scores$$, 'players delete no scores');
select t.be('g'); select t.no($$insert into daily_scores (user_id, mode, day, overall, place, field) values (t.me('c'), 'bomb', current_date, 90, 1, 16)$$, 'a guest posts no score');
select t.be('server'); update daily_scores set verified = 'ok' where user_id = t.me('a') and mode = 'mini';
select t.ok((select verified = 'ok' and points = 81.4 from daily_scores where user_id = t.me('a') and mode = 'mini'), 'the checker gives the check mark and changes no points');

-- free drafts
select t.be('a');
insert into draft_results (id, user_id, mode, place, field, overall, won, title, points, xp, created_at) values ('draft-0001', t.me('a'), 'alltime', 16, 16, 60, true, false, 8, 60, now() + interval '1 year');
select t.ok((select points = -5 and xp = 10 and not won and created_at <= now() from draft_results where id = 'draft-0001'), 'a last place is -5 whatever was sent');
insert into draft_results (id, user_id, mode, place, field, overall, title) values ('draft-0001', t.me('a'), 'alltime', 1, 16, 99, true)
  on conflict (user_id, id) do update set place = excluded.place, overall = excluded.overall, title = excluded.title;
select t.ok((select place = 16 and overall = 60 and title and points = -3 from draft_results where id = 'draft-0001'), 'the season adds the title, the place stays');
do $$ declare n int := 0; begin
  for i in 1..30 loop begin insert into draft_results (id, user_id, mode, place, field, overall) values ('flood-' || lpad(i::text, 4, '0'), t.me('a'), 'mini', 1, 16, 80); n := n + 1; exception when others then null; end; end loop;
  perform t.ok(n between 5 and 15, 'a flood of drafts stops at the limit (' || n || ')');
end $$;

-- the leagues
reset role; delete from draft_results; delete from rate_events; select t.be('a');
insert into draft_results (id, user_id, mode, place, field, overall, league) values ('league-001', t.me('a'), 'alltime', 1, 16, 90, 1);
select t.ok((select league = 1 and points = 40 and drafts = 1 from ladder where user_id = t.me('a')), 'a first place is 40 on the ladder');
insert into draft_results (id, user_id, mode, place, field, overall, title, league) values ('league-001', t.me('a'), 'alltime', 1, 16, 90, true, 9)
  on conflict (user_id, id) do update set title = excluded.title, league = excluded.league;
select t.ok((select league = 2 and points = 0 and titles = 1 from ladder where user_id = t.me('a')), 'the ring takes him up to the second league, not the ninth');
select t.no($$insert into ladder (user_id, league, points, best, drafts, titles) values (t.me('b'), 10, 999, 10, 1, 1)$$, 'nobody writes himself onto the ladder');
do $$ begin update ladder set points = 999; exception when others then null; end $$;
select t.ok((select points = 0 from ladder where user_id = t.me('a')), 'nor changes his points');
select t.no($$insert into draft_results (id, user_id, mode, place, field, overall, league) values ('league-005', t.me('a'), 'drawfive', 1, 2, 90, 1)$$, 'Draw Five has no league');
select t.no($$insert into draft_results (id, user_id, mode, place, field, overall, league) values ('league-002', t.me('a'), 'alltime', 1, 16, 90, 11)$$, 'there is no eleventh league');
select t.no($$insert into draft_results (id, user_id, mode, daily, place, field, overall, league) values ('league-003', t.me('a'), 'alltime', true, 1, 16, 90, 1)$$, 'a daily is not a league draft');
insert into draft_results (id, user_id, mode, place, field, overall) values ('league-004', t.me('a'), 'alltime', 16, 16, 60);
select t.ok((select drafts = 1 from ladder where user_id = t.me('a')), 'a draft without a league leaves the ladder alone');
select t.be('anon'); select t.ok((select count(*) = 1 from ladder_board) and (select points = 65 and titles = 1 from league_week where league = 1), 'everybody reads the ladder and the week');

-- anonymous game data
select t.be('anon');
insert into game_events (kind, mode) values ('mode_open', 'mini');
select t.ok((select count(*) = 0 from game_events), 'strangers read no game data');
select t.no($$insert into game_events (kind, mode, data) select 'mode_open', 'mini', jsonb_build_object('x', string_agg(md5(i::text), '')) from generate_series(1, 200) i$$, 'no large rows');
insert into game_events (kind, mode, data) values ('crash', 'render', '{"message":"x"}');
do $$ begin for i in 1..700 loop insert into game_events (kind, mode) values ('mode_open', 'mini'); end loop; end $$;
reset role; select t.ok((select count(*) = 600 from game_events), 'a flood stops at 600 a minute, without an error');

-- private tables
select t.be('b'); select t.ok((select count(*) = 0 from rate_events), 'the write log is private');
select t.no($$select public.rate_check('x', 1, interval '1 hour')$$, 'the limiter can''t be called by players');

-- an All-Time room: 160 picks, to the end
select t.be('a'); select mp_create(1, 'Ann', 3, 8, 60, 16, :cap, :rounds) as code \gset
select id as room from mp_rooms \gset
select t.be('b'); select t.ok((select count(*) = 0 from mp_rooms), 'a room is hidden from others');
select t.no(format('select 1 from mp_pick(%L, 1, ''x'') p where p', :'room'), 'no pick in a stranger''s room');
select t.be('a'); select mp_start(:'room');
select set_config('t.room', :'room', false);
do $$ declare v uuid := current_setting('t.room')::uuid; begin
  for i in 1..160 loop if not mp_pick(v, i, 'player-' || i) then raise exception 'FAIL: pick % refused', i; end if; end loop;
  perform t.ok((select count(*) = 160 from mp_picks where room_id = v) and (select status = 'done' from mp_rooms where id = v), 'an All-Time room plays all 160 picks');
  perform t.ok(not mp_pick(v, 161, 'one-more'), 'and no 161st');
end $$;

-- leaving
-- The Collection: two devices of one player, nothing lost on either
select t.be('a');
select t.ok(collection_add('{"Kobe Bryant": {"d": "2027-01-02", "n": 3, "w": 1, "b": [40, 5, 5, 1, 0, 30.5, "2027-01-02"], "h": ["nba"], "x": {"night": "2027-01-02"}}, "Ray Allen": {"d": "2027-01-02", "n": 1}}') = 2, 'two men in the collection');
select t.ok(collection_add('{"Kobe Bryant": {"d": "2027-01-01", "n": 2, "t": 1, "b": [52, 7, 5, 1, 0, 44.1, "2027-01-03"], "h": ["mvp", "nba"], "x": {"night": "2027-01-04", "champion": "2027-01-04"}}, "Nene": {"d": "2027-01-03", "n": 1}}') = 3, 'the other device adds one');
select t.ok((select men -> 'Kobe Bryant' = '{"d": "2027-01-01", "n": 3, "w": 1, "t": 1, "b": [52, 7, 5, 1, 0, 44.1, "2027-01-03"], "h": ["mvp", "nba"], "x": {"night": "2027-01-02", "champion": "2027-01-04"}}' from collections), 'one man from two devices keeps the best of both');
select t.ok((select collection_add(men) = 3 from collections) and (select men -> 'Kobe Bryant' ->> 'n' = '3' from collections), 'the same again changes nothing');
select t.no($$select collection_add('{"x": 5}')$$, 'only men go in');
select t.no($$select collection_add('[1]')$$, 'only a collection goes in');
select t.no($$select collection_add((select jsonb_object_agg('man ' || i, '{"d": "2027-01-01", "n": 1}'::jsonb) from generate_series(1, 2600) i))$$, 'a collection has an end');
select t.no($$update collections set men = '{}'$$, 'nobody writes a collection directly');
select t.be('b'); select t.ok((select count(*) = 0 from collections), 'a collection is for its owner');
select t.be('g'); select t.no($$select collection_add('{"Nene": {"d": "2027-01-03", "n": 1}}')$$, 'a guest keeps his in the browser');
select t.be('anon'); select t.no($$select collection_add('{"Nene": {"d": "2027-01-03", "n": 1}}')$$, 'so does a stranger');

-- a league with friends
reset role; create table t.l (who text primary key, code text, key uuid); grant all on t.l to public;
create function t.mine(d date default current_date) returns jsonb language sql as $$ select crew_mine(d) $$;
create function t.man(l jsonb, who text) returns jsonb language sql as $$ select m from jsonb_array_elements(l -> 0 -> 'men') m where m ->> 'name' = who $$;
select t.be('anon'); select t.ok(crew_look('') is null, 'a database with leagues says so to a stranger');
select t.no($$select crew_make('Strangers', 'Nobody')$$, 'a stranger starts no league');
select t.be('a'); insert into t.l select 'a', x ->> 'code', (x ->> 'key')::uuid from crew_make('  Friday   Hoops ', null) x;
select t.ok(t.mine() -> 0 ->> 'name' = 'Friday Hoops' and (t.mine() -> 0 ->> 'host')::boolean and t.man(t.mine(), 'Ann') is not null, 'who starts a league is in it, under his account''s name');
select t.no($$select crew_make('x', null)$$, 'a league has a name');
select t.be('anon'); select t.ok((select crew_look(lower(code)) @> '{"name": "Friday Hoops", "host": "Ann", "players": 1, "mine": false}' from t.l), 'the link shows whose league it is');
select t.be('g'); select t.no($$select crew_join((select code from t.l where who = 'a'), 'ANN')$$, 'a guest can''t be a second Ann');
select t.no($$select crew_join('AAAAAA', 'Gus')$$, 'no league, no place');
select t.no($$select crew_join((select code from t.l where who = 'a'), 'G')$$, 'a guest needs a name');
insert into t.l select 'g', x ->> 'code', (x ->> 'key')::uuid from crew_join((select code from t.l where who = 'a'), 'Gus') x;
select t.ok(jsonb_array_length(t.mine() -> 0 -> 'men') = 2 and not (t.mine() -> 0 ->> 'host')::boolean, 'a guest is on the table');
select t.ok((select crew_join(code, 'Other') ->> 'key' = key::text from t.l where who = 'g') and t.man(t.mine(), 'Gus') is not null, 'joining twice changes nothing');
select t.no($$select * from crews$$, 'nobody reads the leagues'' table');
select t.no($$select * from crew_members$$, 'or the secrets of its players');
select t.no($$insert into crew_scores values (t.me('c'), current_date, 'five', 50, 50)$$, 'or writes results directly');
select t.ok(crew_post(format('[{"day": "%s", "mode": "alltime", "place": 2, "field": 16, "draft": 100, "later": 0}, {"day": "%s", "mode": "five", "draft": 999, "later": 31}, {"day": "%s", "mode": "mini", "place": 16, "field": 16, "draft": 100}]', current_date, current_date, current_date)::jsonb) = 3, 'three dailies go in');
select t.ok(t.man(t.mine(), 'Gus') -> 'day' = '{"alltime": 34, "five": 81, "mini": 28}', 'the points of a place are worked out on the server');
select crew_post(format('[{"day": "%s", "mode": "alltime", "place": 1, "field": 16, "later": 44.5}, {"day": "%s", "mode": "five", "draft": 50, "later": 50}]', current_date, current_date)::jsonb);
select t.ok(t.man(t.mine(), 'Gus') -> 'day' = '{"alltime": 78.5, "five": 81, "mini": 28}', 'the season is added once, the draft stays as first played');
select t.ok(crew_post(format('[{"day": "%s", "mode": "five", "draft": 50, "later": 50}]', current_date - 5)::jsonb) = 0, 'nothing for an old day');
select t.no($$select crew_post('[{"day": "' || current_date || '", "mode": "mini", "place": 9, "field": 8}]')$$, 'no 9th place of 8');
select t.be('b'); select t.ok(crew_post('[]') = 0 and t.mine() = '[]', 'who is in no league sends nothing and sees nothing');
select t.be('g'); select crew_leave((select code from t.l where who = 'a'), (t.man(t.mine(), 'Ann') ->> 'id')::bigint); select t.ok(jsonb_array_length(t.mine() -> 0 -> 'men') = 2, 'only who started it takes somebody off');
-- the week before: Gus won it, and the week begins again on Monday
reset role; insert into crew_scores values (t.me('c'), date_trunc('week', current_date)::date - 3, 'five', 50, 31), (t.me('a'), date_trunc('week', current_date)::date - 3, 'five', 40, 0);
update crews set created_at = now() - interval '9 days';
select t.be('a'); select t.ok(t.mine() -> 0 -> 'last' = '{"names": ["Gus"], "points": 81}' and (t.man(t.mine(), 'Gus') ->> 'crown')::boolean and not (t.man(t.mine(), 'Ann') ->> 'crown')::boolean and t.man(t.mine(), 'Gus') ->> 'titles' = '1' and t.man(t.mine(), 'Ann') ->> 'week' = '0', 'last week''s winner wears the crown and the week starts from nothing');
-- the guest signs in as Bob, who has played today's Draw Five on his account already
select t.be('h'); select t.no($$select crew_claim((select key from t.l where who = 'g'))$$, 'a guest takes over nobody');
select t.be('b'); select crew_join((select code from t.l where who = 'a'), null); select crew_post(format('[{"day": "%s", "mode": "five", "draft": 10, "later": 5}]', current_date)::jsonb);
select t.no($$select crew_claim((select key from t.l where who = 'a')) where (select crew_claim((select key from t.l where who = 'a'))) > 0$$, 'an account can''t be taken over');
select crew_claim((select key from t.l where who = 'g'));
select t.ok(jsonb_array_length(t.mine() -> 0 -> 'men') = 2 and t.man(t.mine(), 'Bob') -> 'day' = '{"alltime": 78.5, "five": 15, "mini": 28}' and (t.man(t.mine(), 'Bob') ->> 'titles') = '1', 'a guest who signs in keeps his place, his results and his title');
-- a full league, five leagues, the last one out
reset role; insert into auth.users select ('00000000-0000-0000-0001-' || lpad(i::text, 12, '0'))::uuid from generate_series(1, 18) i;
insert into crew_members (crew_id, user_id, nickname, guest) select (select id from crews), ('00000000-0000-0000-0001-' || lpad(i::text, 12, '0'))::uuid, 'Man ' || i, true from generate_series(1, 18) i;
select t.be('h'); select t.no($$select crew_join((select code from t.l where who = 'a'), 'Late')$$, 'twenty is a full league');
select t.be('a'); select crew_leave((select code from t.l where who = 'a'), (t.man(t.mine(), 'Man 7') ->> 'id')::bigint); select t.ok(t.man(t.mine(), 'Man 7') is null, 'who started it takes a player off');
select t.be('b'); select crew_make('League ' || i, null) from generate_series(1, 4) i; select t.no($$select crew_make('One more', null)$$, 'five leagues a player');
reset role; select t.ok((select count(*) = 5 from crews), 'a league that could not start leaves nothing behind');
select t.be('a'); select crew_leave((select code from t.l where who = 'a')); select t.ok(t.mine() = '[]', 'you can leave');
reset role; select t.ok((select count(*) = 0 from crew_scores where user_id = t.me('a')), 'and your results go with you');
select t.be('b'); select t.ok((t.mine() -> 0 ->> 'host')::boolean, 'the next one in looks after the league'); select crew_leave(l ->> 'code') from jsonb_array_elements(t.mine()) l where l ->> 'name' <> 'Friday Hoops';
reset role; select t.ok((select count(*) = 1 from crews), 'an empty league is gone');

select t.be('a'); select delete_my_account();
reset role; select t.ok((select count(*) = 0 from daily_scores) and (select count(*) = 0 from draft_results) and (select count(*) = 0 from ladder) and not exists (select 1 from profiles where nickname = 'Ann'), 'deleting the account takes its results along');
