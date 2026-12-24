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
