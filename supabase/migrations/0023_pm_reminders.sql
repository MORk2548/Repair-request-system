-- Every morning each assignee gets one email listing PM rounds due today or overdue within the last 30 days that have
-- no inspection yet. pg_cron asks the pm-reminders Edge Function, like request_photo_purge() in 0012.
create function public.pm_due_for_reminder()
returns table (assignee_id uuid, plan_id int, due_date date, equipment_label text, check_type text, overdue boolean)
language sql stable security definer set search_path = '' as $$
  select p.assignee_id, p.id, d.due, e.asset_tag || ' ' || e.name, c.name, d.due < (pg_catalog.now() at time zone 'Asia/Bangkok')::date
  from public.maintenance_plans p
  join public.equipment e on e.id = p.equipment_id
  join public.check_types c on c.id = p.check_type_id
  cross join lateral public.pm_due_dates(
    p.start_date, p.unit, p.every,
    (pg_catalog.now() at time zone 'Asia/Bangkok')::date - 30, (pg_catalog.now() at time zone 'Asia/Bangkok')::date
  ) as d(due)
  where p.is_active
    and not exists (select 1 from public.inspections i where i.plan_id = p.id and i.due_date = d.due)
  order by p.assignee_id, d.due
$$;
revoke execute on function public.pm_due_for_reminder() from public, anon, authenticated;
grant execute on function public.pm_due_for_reminder() to service_role;

create function public.request_pm_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'pm_reminders_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notify_webhook_secret';
  if v_url is not null and v_secret is not null then
    perform net.http_post(
      url := v_url,
      body := '{}'::jsonb,
      headers := pg_catalog.jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
      timeout_milliseconds := 60000
    );
  end if;
end $$;
revoke execute on function public.request_pm_reminders() from public, anon, authenticated;

-- 00:07 UTC is 07:07 in Bangkok
select cron.schedule('pm-reminders', '7 0 * * *', 'select public.request_pm_reminders()');
