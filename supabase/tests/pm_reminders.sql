begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000006a1', 'rem-tech@test.local');
insert into public.profiles (id, display_name, role) values ('00000000-0000-0000-0000-0000000006a1', 'Rem Tech', 'technician');
insert into public.equipment (asset_tag, name) values ('REM-EQ-1', 'rem pc'), ('REM-EQ-2', 'rem pc 2');
insert into public.check_types (name, items) values ('rem-check', array['a']);
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Asia/Bangkok')::date $$;
-- daily from 40 days ago: rounds today and the last 30 days count; one inspected round drops out
insert into public.maintenance_plans (equipment_id, check_type_id, assignee_id, unit, every, start_date)
values ((select id from public.equipment where asset_tag = 'REM-EQ-1'), (select id from public.check_types where name = 'rem-check'),
  '00000000-0000-0000-0000-0000000006a1', 'day', 1, pg_temp.today() - 40);
insert into public.maintenance_plans (equipment_id, check_type_id, assignee_id, unit, every, start_date, is_active)
values ((select id from public.equipment where asset_tag = 'REM-EQ-2'), (select id from public.check_types where name = 'rem-check'),
  '00000000-0000-0000-0000-0000000006a1', 'day', 1, pg_temp.today() - 40, false);
insert into public.inspections (plan_id, due_date, results, result, inspected_by)
select id, pg_temp.today() - 1, '[]', 'pass', '00000000-0000-0000-0000-0000000006a1' from public.maintenance_plans where equipment_id = (select id from public.equipment where asset_tag = 'REM-EQ-1');


select is((select count(*)::int from public.pm_due_for_reminder() where assignee_id = '00000000-0000-0000-0000-0000000006a1'), 30,
  'today and the 30 days before, less the inspected one, of the active plan only');
select is((select min(due_date) from public.pm_due_for_reminder() where assignee_id = '00000000-0000-0000-0000-0000000006a1'), pg_temp.today() - 30, 'it looks back 30 days');
select ok(not exists (select 1 from public.pm_due_for_reminder() where assignee_id = '00000000-0000-0000-0000-0000000006a1' and due_date = pg_temp.today() - 1), 'an inspected round is left out');
select is((select overdue from public.pm_due_for_reminder() where assignee_id = '00000000-0000-0000-0000-0000000006a1' and due_date = pg_temp.today()), false, 'today is not overdue');
select ok(not has_function_privilege('authenticated', 'public.pm_due_for_reminder()', 'execute'), 'clients cannot read the reminder list');
select ok(not has_function_privilege('authenticated', 'public.request_pm_reminders()', 'execute'), 'clients cannot trigger the reminders');
select isnt_empty($$ select 1 from cron.job where jobname = 'pm-reminders' $$, 'pg_cron runs it every morning');

select * from finish();
rollback;
