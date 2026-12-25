import { placePoints } from '../src/online/points';
import { draftPoints, draftXp, type CareerMode } from '../src/online/careerPoints';

// 2026-12-24: every place in every field through the game's own point rules, as SQL that compares them
// with the database's (scripts/testDatabase.sh). A rule changed on one side only fails here.
const rows: string[] = [];
for (let field = 2; field <= 40; field++) for (let place = 1; place <= field; place++) rows.push(`(${place},${field},${placePoints(place, field)})`);
console.log(`do $$ declare n int; begin select count(*) into n from (values ${rows.join(',')}) v(p,f,x) where public.place_points(p,f) <> x; if n > 0 then raise exception 'place points differ in % cases', n; end if; raise notice 'PASS: place points, ${rows.length} cases'; end $$;`);
const drafts: string[] = [];
const modes: CareerMode[] = ['drawfive', 'mini', 'alltime', 'bomb'];
for (const mode of modes) for (const field of mode === 'drawfive' ? [2] : [2, 8, 16]) for (let place = 1; place <= field; place++) for (const daily of [false, true]) for (const extra of [false, true]) {
  const r = { mode, daily, place, field, won: extra && mode === 'drawfive', title: extra && mode !== 'drawfive' };
  drafts.push(`('${mode}',${daily},${place},${field},${r.won},${r.title},${draftPoints(r)},${draftXp(r)})`);
}
console.log(`
insert into auth.users values ('00000000-0000-0000-0000-0000000000ff');
alter table public.draft_results disable trigger draft_results_daily_cap;
do $$ declare n int; begin
  create temp table want as select row_number() over () as i, v.* from (values ${drafts.join(',')}) v(mode,daily,place,field,won,title,points,xp);
  insert into public.draft_results (id, user_id, mode, daily, place, field, overall, won, title, points, xp)
    select 'case-' || lpad(i::text, 6, '0'), '00000000-0000-0000-0000-0000000000ff', mode, daily, place, field, 80, won, title, 8, 60 from want;
  select count(*) into n from want w join public.draft_results r on r.id = 'case-' || lpad(w.i::text, 6, '0') where r.points <> w.points or r.xp <> w.xp;
  if n > 0 then raise exception 'draft points differ in % cases', n; end if;
  raise notice 'PASS: draft points and XP, ${drafts.length} cases';
end $$;
delete from public.draft_results;
alter table public.draft_results enable trigger draft_results_daily_cap;`);

// 2026-12-25: 300 made-up players' whole ladders, the game's count against the database's.
import { leaguePoints, standAfter } from '../src/online/ladder';
import { mulberry32 } from '../src/engine/rng';
const rng = mulberry32(5);
const played: string[] = [], stands: string[] = [];
for (let u = 0; u < 300; u++) {
  const id = `00000000-0000-0000-0001-${String(u).padStart(12, '0')}`;
  // from hopeless to unbeatable, each in the league he stands in, sometimes one he has left or came in with as a guest
  const skill = u / 300, results: { league: number; place: number; field: number; title: boolean; mini: boolean }[] = [];
  for (let k = 0; k < 40; k++) {
    const at = standAfter(results).league;
    const league = rng() < 0.08 ? 1 + Math.floor(rng() * 10) : at;
    const place = 1 + Math.floor(16 * Math.min(0.999, rng() * (1.6 - 1.5 * skill)));
    results.push({ league, place, field: 16, title: place < 5 && rng() < 0.3, mini: rng() < 0.4 });
    const r = results[k];
    played.push(`('case-${id.slice(-4)}-${String(k).padStart(3, '0')}','${id}'::uuid,${league},${place},16,${r.title},${k},'${r.mini ? 'mini' : 'alltime'}')`);
  }
  const s = standAfter(results);
  stands.push(`('${id}'::uuid,${s.league},${s.points},${s.cold},${s.best})`);
}
const places: string[] = [];
for (let field = 1; field <= 40; field++) for (let place = 1; place <= field; place++) for (const title of [false, true]) for (const mini of [false, true]) places.push(`('${mini ? 'mini' : 'alltime'}',${place},${field},${title},${leaguePoints({ place, field, title, mini })})`);
console.log(`
do $$ declare n int; begin select count(*) into n from (values ${places.join(',')}) v(m,p,f,t,x) where public.league_gain(m,p,f,t) <> x; if n > 0 then raise exception 'league points differ in % cases', n; end if; raise notice 'PASS: league points, ${places.length} cases'; end $$;
create temp table played as select * from (values ${played.join(',')}) v(id,u,league,place,field,title,k,mode);
insert into auth.users select distinct u from played;
alter table public.draft_results disable trigger all;
insert into public.draft_results (id, user_id, mode, place, field, overall, title, league, created_at) select id, u, mode, place, field, 80, title, league, now() - interval '50 days' + k * interval '1 day' from played;
do $$ declare n int; begin
  select count(*) into n from (values ${stands.join(',')}) w(u,league,points,cold,best), lateral public.ladder_stand(w.u) s where (s.league,s.points,s.cold,s.best) is distinct from (w.league,w.points,w.cold,w.best);
  if n > 0 then raise exception 'the ladder differs for % players', n; end if;
  raise notice 'PASS: 300 ladders of 40 drafts';
end $$;
delete from public.draft_results;
alter table public.draft_results enable trigger all;
delete from auth.users where id in (select u from played);`);
