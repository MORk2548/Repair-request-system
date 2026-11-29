begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000005a1', 'cal-rep@test.local'),
  ('00000000-0000-0000-0000-0000000005a2', 'cal-tech@test.local'),
  ('00000000-0000-0000-0000-0000000005a3', 'cal-tech2@test.local'),
  ('00000000-0000-0000-0000-0000000005a4', 'cal-admin@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000005a1', 'Cal Reporter', 'reporter'),
  ('00000000-0000-0000-0000-0000000005a2', 'Cal Tech', 'technician'),
  ('00000000-0000-0000-0000-0000000005a3', 'Cal Tech 2', 'technician'),
  ('00000000-0000-0000-0000-0000000005a4', 'Cal Admin', 'admin');
insert into public.equipment (asset_tag, name, warranty_expires_on) values ('CAL-EQ-1', 'cal pc', '2091-03-10');
insert into public.check_types (name, items) values ('cal-check', array['a']);
insert into public.categories (name) values ('cal-cat');
insert into public.maintenance_plans (equipment_id, check_type_id, assignee_id, unit, every, start_date)
values ((select id from public.equipment where asset_tag = 'CAL-EQ-1'), (select id from public.check_types where name = 'cal-check'),
  '00000000-0000-0000-0000-0000000005a2', 'week', 1, '2091-03-01');
insert into public.inspections (plan_id, due_date, results, result, inspected_by)
values ((select id from public.maintenance_plans where check_type_id = (select id from public.check_types where name = 'cal-check')),
  '2091-03-08', '[{"item": "a", "ok": true}]', 'pass', '00000000-0000-0000-0000-0000000005a2');
insert into public.tickets (client_request_id, title, description, category_id, location, reporter_id, created_at)
values (gen_random_uuid(), 'cal ticket', 'd', (select id from public.categories where name = 'cal-cat'), 'L', '00000000-0000-0000-0000-0000000005a1', '2091-03-05 03:00+00');

create function pg_temp.c() returns jsonb language sql as $$ select public.calendar_data('2091-03-01', '2091-03-15') $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000005a1');
select throws_ok($$ select pg_temp.c() $$, 'P0001', 'forbidden', 'reporters have no calendar');

select pg_temp.act_as('00000000-0000-0000-0000-0000000005a4');
select throws_ok($$ select public.calendar_data('2091-01-01', '2091-04-15') $$, 'P0001', 'invalid_range', 'at most 100 days');
select is(
  (select jsonb_agg(p->>'due_date' order by p->>'due_date') from jsonb_array_elements(pg_temp.c()->'pm') p where p->>'check_type' = 'cal-check'),
  '["2091-03-01", "2091-03-08", "2091-03-15"]'::jsonb, 'weekly rounds in range');
select is(
  (select p->>'status' from jsonb_array_elements(pg_temp.c()->'pm') p where p->>'due_date' = '2091-03-08' and p->>'check_type' = 'cal-check'),
  'done', 'an inspected round is done');
select is(
  (select p->>'status' from jsonb_array_elements(pg_temp.c()->'pm') p where p->>'due_date' = '2091-03-15' and p->>'check_type' = 'cal-check'),
  'due', 'a future round is due');
select is(
  (select t->>'day' from jsonb_array_elements(pg_temp.c()->'tickets') t where t->>'title' = 'cal ticket'),
  '2091-03-05', 'tickets sit on their Bangkok report day');
select is(
  (select w->>'warranty_expires_on' from jsonb_array_elements(pg_temp.c()->'warranties') w where w->>'asset_tag' = 'CAL-EQ-1'),
  '2091-03-10', 'warranty expiries in range');

select pg_temp.act_as('00000000-0000-0000-0000-0000000005a3');
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.c()->'pm') p where p->>'check_type' = 'cal-check'),
  0, 'a technician sees only rounds of their own plans');
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.c()->'warranties') w where w->>'asset_tag' = 'CAL-EQ-1'),
  1, 'everyone with a calendar sees warranty expiries');

select * from finish();
rollback;
