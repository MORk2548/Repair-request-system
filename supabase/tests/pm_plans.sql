begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000003a1', 'pm-rep@test.local'),
  ('00000000-0000-0000-0000-0000000003a2', 'pm-tech@test.local'),
  ('00000000-0000-0000-0000-0000000003a3', 'pm-tech2@test.local'),
  ('00000000-0000-0000-0000-0000000003a4', 'pm-admin@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000003a1', 'PM Reporter', 'reporter'),
  ('00000000-0000-0000-0000-0000000003a2', 'PM Tech', 'technician'),
  ('00000000-0000-0000-0000-0000000003a3', 'PM Tech 2', 'technician'),
  ('00000000-0000-0000-0000-0000000003a4', 'PM Admin', 'admin');
insert into public.equipment (asset_tag, name) values ('PM-EQ-1', 'pm pc');

select isnt_empty($$ select 1 from public.check_types where name = 'Backup ข้อมูล' $$, 'the starting check types exist');
select is(
  array(select public.pm_due_dates('2026-01-31', 'month', 1, '2026-02-01', '2026-04-30')),
  array['2026-02-28', '2026-03-31', '2026-04-30']::date[],
  'monthly due dates fall back to the month end and return to the start day');

select pg_temp.act_as('00000000-0000-0000-0000-0000000003a4');
create function pg_temp.plan(p_assignee uuid) returns void language sql as $$
  insert into public.maintenance_plans (equipment_id, check_type_id, assignee_id, unit, every, start_date)
  values ((select id from public.equipment where asset_tag = 'PM-EQ-1'), (select id from public.check_types where name = 'Backup ข้อมูล'), p_assignee, 'week', 1, '2026-11-02')
$$;
select lives_ok($$ select pg_temp.plan('00000000-0000-0000-0000-0000000003a2') $$, 'an admin adds a plan');
select throws_ok($$ select pg_temp.plan('00000000-0000-0000-0000-0000000003a3') $$, '23505', null, 'one active plan per equipment and check type');
select throws_ok(
  $$ insert into public.maintenance_plans (equipment_id, check_type_id, assignee_id, unit, every, start_date)
     values ((select id from public.equipment where asset_tag = 'PM-EQ-1'), (select id from public.check_types where name like 'ตรวจเช็ค%'),
       '00000000-0000-0000-0000-0000000003a1', 'day', 1, '2026-11-02') $$,
  'P0001', 'assignee_required', 'the assignee must be an active technician or admin');
select throws_ok(
  $$ update public.check_types set is_active = false where name = 'Backup ข้อมูล' $$,
  'P0001', 'check_type_in_use', 'a check type with an active plan cannot be closed');

select pg_temp.act_as('00000000-0000-0000-0000-0000000003a2');
select is((select count(*)::int from public.maintenance_plans), 1, 'a technician sees their own plan');
select throws_ok($$ select pg_temp.plan('00000000-0000-0000-0000-0000000003a2') $$, '42501', null, 'a technician cannot add plans');
select isnt_empty($$ select 1 from public.check_types $$, 'a technician reads check types');

select pg_temp.act_as('00000000-0000-0000-0000-0000000003a3');
select is((select count(*)::int from public.maintenance_plans), 0, 'another technician does not see it');

select pg_temp.act_as('00000000-0000-0000-0000-0000000003a1');
select is_empty($$ select 1 from public.maintenance_plans $$, 'a reporter sees no plans');
select is_empty($$ select 1 from public.check_types $$, 'nor check types');

select * from finish();
rollback;
