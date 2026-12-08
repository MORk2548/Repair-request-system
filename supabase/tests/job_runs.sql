begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'jr-admin@test.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'jr-tech@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'Admin', 'admin'),
  ('00000000-0000-0000-0000-0000000000a2', 'Tech', 'technician');

select results_eq(
  $$ select job from public.job_runs order by job $$,
  $$ values ('auto-close-done'), ('pm-reminders'), ('purge-closed-photos'), ('purge-read-notifications') $$,
  'every scheduled job has a row');

select public.record_job_run('pm-reminders', 'boom');
select results_eq(
  $$ select last_error, last_error_at is not null from public.job_runs where job = 'pm-reminders' $$,
  $$ values ('boom', true) $$,
  'a failure keeps its message and time');

update public.job_runs set last_ok_at = now() - interval '3 days' where job = 'pm-reminders';
select public.record_job_run('pm-reminders');
select ok((select last_ok_at > now() - interval '1 minute' and last_error = 'boom' from public.job_runs where job = 'pm-reminders'),
  'a success moves last_ok_at and keeps the last error to show');

select throws_ok($$ select public.record_job_run('no-such-job') $$, 'P0001', 'unknown_job', 'an unknown job name is refused');

select ok(
  (select command from cron.job where jobname = 'auto-close-done') like '%record_job_run(''auto-close-done'')%'
  and (select command from cron.job where jobname = 'purge-read-notifications') like '%record_job_run(''purge-read-notifications'')%',
  'the SQL jobs record their own success');

select ok(not has_function_privilege('authenticated', 'public.record_job_run(text, text)', 'execute'), 'clients cannot record a run');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select * from public.job_health() $$, 'P0001', 'forbidden', 'a technician cannot read job health');
select throws_ok($$ select * from public.job_runs $$, '42501', null, 'clients cannot read the table');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.job_health()), 4, 'an admin reads every job');
select is((select last_error from public.job_health() where job = 'pm-reminders'), 'boom', 'with its last error');

select * from finish();
rollback;
