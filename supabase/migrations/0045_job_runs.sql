-- When each scheduled job last finished. A job that stops (a failing function, a wrong secret, a missing Vault value)
-- shows as a last success older than its interval, whatever the cause; core JOBS holds the intervals.
create table public.job_runs (
  job text primary key,
  last_ok_at timestamptz not null default pg_catalog.now(),
  last_error text,
  last_error_at timestamptz
);
alter table public.job_runs enable row level security;
revoke all on public.job_runs from public, anon, authenticated;

-- now() as the starting success, so a fresh deploy does not warn before each job's first run
insert into public.job_runs (job) values ('auto-close-done'), ('purge-closed-photos'), ('pm-reminders'), ('purge-read-notifications');

create function public.record_job_run(p_job text, p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.job_runs set
    last_ok_at = case when p_error is null then pg_catalog.now() else last_ok_at end,
    last_error = coalesce(p_error, last_error),
    last_error_at = case when p_error is null then last_error_at else pg_catalog.now() end
  where job = p_job;
  if not found then
    raise exception using errcode = 'P0001', message = 'unknown_job';
  end if;
end $$;
revoke execute on function public.record_job_run(text, text) from public, anon, authenticated;
grant execute on function public.record_job_run(text, text) to service_role;

create function public.job_health()
returns table (job text, last_ok_at timestamptz, last_error text, last_error_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  return query select r.job, r.last_ok_at, r.last_error, r.last_error_at from public.job_runs r order by r.job;
end $$;
revoke execute on function public.job_health() from public, anon;
grant execute on function public.job_health() to authenticated;

-- the SQL jobs record their success in the same command; a failing first statement aborts the second
select cron.schedule('auto-close-done', '7 * * * *',
  'select public.auto_close_done_tickets(); select public.record_job_run(''auto-close-done'')');
select cron.schedule('purge-read-notifications', '37 19 * * *',
  'select public.purge_read_notifications(); select public.record_job_run(''purge-read-notifications'')');
