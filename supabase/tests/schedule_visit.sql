begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000006a1', 'sch-rep@test.local'),
  ('00000000-0000-0000-0000-0000000006a2', 'sch-tech@test.local'),
  ('00000000-0000-0000-0000-0000000006a3', 'sch-tech2@test.local'),
  ('00000000-0000-0000-0000-0000000006a4', 'sch-admin@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000006a1', 'Sch Reporter', 'reporter'),
  ('00000000-0000-0000-0000-0000000006a2', 'Sch Tech', 'technician'),
  ('00000000-0000-0000-0000-0000000006a3', 'Sch Tech 2', 'technician'),
  ('00000000-0000-0000-0000-0000000006a4', 'Sch Admin', 'admin');
insert into public.categories (name) values ('sch-cat');
insert into public.tickets (id, client_request_id, title, description, category_id, location, status, reporter_id, assignee_id, created_at)
select v.id, gen_random_uuid(), v.title, 'd', (select id from public.categories where name = 'sch-cat'), 'L',
  v.status::public.ticket_status, '00000000-0000-0000-0000-0000000006a1', v.assignee_id, '2091-03-05 03:00+00'
from (values
  ('40000000-0000-0000-0000-000000000001'::uuid, 'sch assigned', 'assigned', '00000000-0000-0000-0000-0000000006a2'::uuid),
  ('40000000-0000-0000-0000-000000000002', 'sch new', 'new', null::uuid),
  ('40000000-0000-0000-0000-000000000003', 'sch done', 'done', '00000000-0000-0000-0000-0000000006a2'::uuid)
) as v(id, title, status, assignee_id);

create function pg_temp.sch(p_id uuid, p_version int, p_date date) returns public.tickets language sql as $$
  select public.schedule_ticket(p_id, p_version, p_date)
$$;
create function pg_temp.cal_day(p_title text) returns jsonb language sql as $$
  select jsonb_agg(t->>'day') from jsonb_array_elements(public.calendar_data('2091-03-01', '2091-04-30')->'tickets') t where t->>'title' = p_title
$$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000006a2');
select is((pg_temp.sch('40000000-0000-0000-0000-000000000001', 1, '2091-03-20')).scheduled_on, '2091-03-20'::date, 'the assignee schedules a visit');
select is(pg_temp.cal_day('sch assigned'), '["2091-03-20"]'::jsonb, 'the calendar shows the ticket only on its visit day');
select is(pg_temp.cal_day('sch new'), '["2091-03-05"]'::jsonb, 'an unscheduled ticket stays on its report day');
reset role;
select is(
  (select array[action::text, actor_id::text, detail] from public.ticket_events
   where ticket_id = '40000000-0000-0000-0000-000000000001' and action = 'scheduled'),
  array['scheduled', '00000000-0000-0000-0000-0000000006a2', '2091-03-20'],
  'a scheduled event keeps the day'
);

select pg_temp.act_as('00000000-0000-0000-0000-0000000006a2');
select is((pg_temp.sch('40000000-0000-0000-0000-000000000001', 2, '2091-03-20')).version, 2, 'the same day again changes nothing');
select throws_ok($$ select pg_temp.sch('40000000-0000-0000-0000-000000000001', 1, '2091-03-21') $$, 'P0001', 'version_conflict', 'a stale version is refused');
select throws_ok($$ select pg_temp.sch('40000000-0000-0000-0000-000000000001', 2, '2000-01-01') $$, 'P0001', 'invalid_date', 'a past day is refused');
select throws_ok($$ select pg_temp.sch('40000000-0000-0000-0000-000000000003', 1, '2091-03-21') $$, 'P0001', 'forbidden_schedule', 'a done ticket cannot be scheduled');
select throws_ok($$ select pg_temp.sch('40000000-0000-0000-0000-000000000002', 1, '2091-03-21') $$, 'P0001', 'forbidden_schedule', 'a ticket in the queue cannot be scheduled');

select pg_temp.act_as('00000000-0000-0000-0000-0000000006a3');
select throws_ok($$ select pg_temp.sch('40000000-0000-0000-0000-000000000001', 2, '2091-03-21') $$, 'P0001', 'forbidden_schedule', 'another technician cannot schedule it');
select pg_temp.act_as('00000000-0000-0000-0000-0000000006a1');
select throws_ok($$ select pg_temp.sch('40000000-0000-0000-0000-000000000001', 2, '2091-03-21') $$, 'P0001', 'forbidden_schedule', 'the reporter cannot schedule it');

select pg_temp.act_as('00000000-0000-0000-0000-0000000006a4');
select is((pg_temp.sch('40000000-0000-0000-0000-000000000001', 2, null)).scheduled_on, null, 'an admin clears the visit day');
select pg_temp.sch('40000000-0000-0000-0000-000000000001', 3, '2091-03-22');
select public.reassign_ticket('40000000-0000-0000-0000-000000000001', 4, '00000000-0000-0000-0000-0000000006a3', 'handover');
reset role;
select is((select scheduled_on from public.tickets where id = '40000000-0000-0000-0000-000000000001'), null, 'a handed over ticket loses its visit day');

select ok(not has_function_privilege('anon', 'public.schedule_ticket(uuid, int, date)', 'execute'), 'anon cannot call it');

select * from finish();
rollback;
