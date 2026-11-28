begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'db-rep@test.local'),
  ('00000000-0000-0000-0000-0000000000f2', 'db-other@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000000f1', 'DB Reporter', 'reporter'),
  ('00000000-0000-0000-0000-0000000000f2', 'DB Other', 'reporter');
insert into public.categories (name, color) values ('db-cat', '#0F766E');

insert into public.tickets (client_request_id, title, description, category_id, location, status, reporter_id, created_at)
select gen_random_uuid(), 'db ' || v.n, 'd', (select id from public.categories where name = 'db-cat'), 'L', v.status::public.ticket_status, v.reporter, v.created_at
from (values
  (1, 'new', '00000000-0000-0000-0000-0000000000f1'::uuid, now()),
  (2, 'assigned', '00000000-0000-0000-0000-0000000000f1', now()),
  (3, 'in_progress', '00000000-0000-0000-0000-0000000000f1', now()),
  (4, 'done', '00000000-0000-0000-0000-0000000000f1', now() - interval '2 months'),
  (5, 'closed', '00000000-0000-0000-0000-0000000000f1', now() - interval '2 months'),
  (6, 'cancelled', '00000000-0000-0000-0000-0000000000f1', now()),
  (7, 'new', '00000000-0000-0000-0000-0000000000f2', now())
) as v(n, status, reporter, created_at);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
create function pg_temp.d() returns jsonb language sql as $$ select public.dashboard_summary() $$;

select is((pg_temp.d()->>'total')::int, 6, 'a reporter counts only their own tickets');
select is((pg_temp.d()->>'waiting')::int, 2, 'waiting is new plus assigned');
select is((pg_temp.d()->>'in_progress')::int, 1, 'in progress');
select is((pg_temp.d()->>'completed')::int, 2, 'completed is done plus closed');
select is(
  (select c from jsonb_array_elements(pg_temp.d()->'by_category') c where c->>'name' = 'db-cat'),
  '{"name": "db-cat", "color": "#0F766E", "count": 6}'::jsonb,
  'by_category carries the category color');
select is(jsonb_array_length(pg_temp.d()->'monthly'), 6, 'six months are listed');
select is(
  (select (m->>'count')::int from jsonb_array_elements(pg_temp.d()->'monthly') m
   where m->>'month' = to_char((now() - interval '2 months') at time zone 'Asia/Bangkok', 'YYYY-MM')),
  2, 'tickets fall in their Bangkok month');
select is((pg_temp.d()->'monthly'->5->>'month'), to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM'), 'the last month is the current one');

select * from finish();
rollback;
