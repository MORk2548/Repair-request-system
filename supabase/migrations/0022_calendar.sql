-- The work calendar: tickets by report day, PM rounds by due day and warranty expiries, over at most 100 days.
-- security invoker, so RLS decides which tickets and plans (a technician: their own) the caller gets.
create function public.calendar_data(p_from date, p_to date) returns jsonb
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
        'branch_id', t.branch_id, 'created_at', t.created_at,
        'day', pg_catalog.to_char(t.created_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD')
      ) order by t.created_at)
      from public.tickets t
      where (t.created_at at time zone 'Asia/Bangkok')::date between p_from and p_to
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
revoke execute on function public.calendar_data(date, date) from public, anon;
grant execute on function public.calendar_data(date, date) to authenticated;
