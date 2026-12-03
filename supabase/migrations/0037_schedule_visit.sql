-- The day the technician plans to go and repair. One day per ticket; the calendar shows a scheduled ticket on that
-- day instead of its report day, so a ticket is never on the calendar twice.
alter table public.tickets add column scheduled_on date;

-- Like update_ticket_details(), the only writer: clients have no update on tickets.
create function public.schedule_ticket(p_ticket_id uuid, p_expected_version int, p_date date) returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := public.current_app_role();
  v_ticket public.tickets;
begin
  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if v_ticket.id is null or v_role is null
    or v_ticket.status not in ('assigned', 'in_progress', 'on_hold')
    or not (v_role = 'admin' or (v_role = 'technician' and v_ticket.assignee_id = auth.uid())) then
    raise exception using errcode = 'P0001', message = 'forbidden_schedule';
  end if;
  if v_ticket.version <> p_expected_version then
    raise exception using errcode = 'P0001', message = 'version_conflict';
  end if;
  if p_date < (pg_catalog.now() at time zone 'Asia/Bangkok')::date then
    raise exception using errcode = 'P0001', message = 'invalid_date';
  end if;
  if p_date is not distinct from v_ticket.scheduled_on then
    return v_ticket;
  end if;

  update public.tickets set scheduled_on = p_date, version = version + 1
  where id = p_ticket_id
  returning * into v_ticket;

  insert into public.ticket_events (ticket_id, actor_id, action, detail)
  values (p_ticket_id, auth.uid(), 'scheduled', pg_catalog.to_char(p_date, 'YYYY-MM-DD'));
  return v_ticket;
end $$;

revoke execute on function public.schedule_ticket(uuid, int, date) from public, anon;
grant execute on function public.schedule_ticket(uuid, int, date) to authenticated;

-- a ticket handed over or returned to the queue loses its visit day: the next technician sets their own
create function public.tickets_clear_schedule() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.scheduled_on := null;
  return new;
end $$;
revoke execute on function public.tickets_clear_schedule() from public, anon, authenticated;

create trigger clear_schedule before update of assignee_id on public.tickets
for each row when (new.assignee_id is distinct from old.assignee_id) execute function public.tickets_clear_schedule();

drop trigger notify_ticket_event on public.ticket_events;
create trigger notify_ticket_event after insert on public.ticket_events
for each row when (new.to_status is not null or new.action in ('comment', 'scheduled')) execute function public.notify_ticket_event();

-- as 0022_calendar.sql, with a ticket on its visit day when it has one
create or replace function public.calendar_data(p_from date, p_to date) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_today date := (pg_catalog.now() at time zone 'Asia/Bangkok')::date;
begin
  if public.current_app_role() is null or public.current_app_role() = 'reporter' then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if p_from > p_to or p_to - p_from > 100 then
    raise exception using errcode = 'P0001', message = 'invalid_range';
  end if;
  return pg_catalog.jsonb_build_object(
    'tickets', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', t.id, 'ticket_no', t.ticket_no, 'title', t.title, 'status', t.status, 'priority', t.priority,
        'branch_id', t.branch_id, 'created_at', t.created_at, 'scheduled_on', t.scheduled_on,
        'day', pg_catalog.to_char(t.day, 'YYYY-MM-DD')
      ) order by t.day, t.created_at)
      from (
        select x.*, coalesce(x.scheduled_on, (x.created_at at time zone 'Asia/Bangkok')::date) as day from public.tickets x
      ) t
      where t.day between p_from and p_to
    ), '[]'::jsonb),
    'pm', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'plan_id', p.id, 'due_date', d.due, 'equipment_label', e.asset_tag || ' ' || e.name, 'branch_id', e.branch_id,
        'check_type', c.name, 'assignee_id', p.assignee_id, 'assignee_name', pr.display_name,
        'status', case when i.id is not null then 'done' when d.due < v_today then 'overdue' else 'due' end,
        'result', i.result
      ) order by d.due, p.id)
      from public.maintenance_plans p
      join public.equipment e on e.id = p.equipment_id
      join public.check_types c on c.id = p.check_type_id
      left join public.profiles pr on pr.id = p.assignee_id
      cross join lateral public.pm_due_dates(p.start_date, p.unit, p.every, p_from, p_to) as d(due)
      left join public.inspections i on i.plan_id = p.id and i.due_date = d.due
      -- a paused plan shows only the rounds it recorded
      where p.is_active or i.id is not null
    ), '[]'::jsonb),
    'warranties', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'equipment_id', e.id, 'asset_tag', e.asset_tag, 'name', e.name, 'branch_id', e.branch_id, 'warranty_expires_on', e.warranty_expires_on
      ) order by e.warranty_expires_on)
      from public.equipment e
      where e.warranty_expires_on between p_from and p_to and e.status <> 'retired'
    ), '[]'::jsonb)
  );
end $$;
