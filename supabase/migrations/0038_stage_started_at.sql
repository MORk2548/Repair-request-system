-- When a ticket reached its current status or technician, so accepted work can run late too (OVERDUE_RULES in @repair/core).
alter table public.tickets add column stage_started_at timestamptz not null default pg_catalog.now();

update public.tickets t set stage_started_at = coalesce((
  select pg_catalog.max(e.created_at) from public.ticket_events e
  where e.ticket_id = t.id and (e.to_status is not null or e.action in ('assigned', 'reassigned'))
), t.created_at);

create function public.tickets_stage_started() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.stage_started_at := pg_catalog.now();
  return new;
end $$;
revoke execute on function public.tickets_stage_started() from public, anon, authenticated;

create trigger stage_started before update of status, assignee_id on public.tickets
for each row when (new.status is distinct from old.status or new.assignee_id is distinct from old.assignee_id)
execute function public.tickets_stage_started();

-- the SQL copy of OVERDUE_RULES in @repair/core: a new ticket counts from its report, accepted work from its stage
create function public.ticket_overdue(p_status public.ticket_status, p_created_at timestamptz, p_stage_started_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select case p_status
    when 'new' then p_created_at < pg_catalog.now() - interval '24 hours'
    when 'assigned' then p_stage_started_at < pg_catalog.now() - interval '24 hours'
    when 'in_progress' then p_stage_started_at < pg_catalog.now() - interval '72 hours'
    else false
  end
$$;
revoke execute on function public.ticket_overdue(public.ticket_status, timestamptz, timestamptz) from public, anon, authenticated;

-- as 0032_hold_release_cancel.sql, with overdue from public.ticket_overdue
create or replace function public.ticket_summary(p_from date, p_to date, p_branch_id int default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_start timestamptz := p_from::timestamp at time zone 'Asia/Bangkok';
  v_end timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Bangkok';
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception using errcode = 'P0001', message = 'invalid_range';
  end if;

  return (
    with t as (
      select status, category_id, assignee_id, branch_id, repair_cost, created_at, stage_started_at, resolved_at - created_at as took
      from public.tickets
      where created_at >= v_start and created_at < v_end and (p_branch_id is null or branch_id = p_branch_id)
    )
    select pg_catalog.jsonb_build_object(
      'total', (select pg_catalog.count(*) from t),
      'total_cost', (select coalesce(pg_catalog.sum(repair_cost), 0) from t where status <> 'cancelled'),
      'by_status', (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object('status', s, 'count', (select pg_catalog.count(*) from t where t.status = s))
          order by s)
        from pg_catalog.unnest(pg_catalog.enum_range(null::public.ticket_status)) as s
      ),
      'by_category', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object('category_id', c.id, 'name', c.name, 'count', g.n)
          order by g.n desc, c.name)
        from (select category_id, pg_catalog.count(*) as n from t group by category_id) g
        join public.categories c on c.id = g.category_id
      ), '[]'),
      'by_assignee', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object('assignee_id', g.assignee_id, 'name', p.display_name, 'count', g.n)
          order by g.n desc, p.display_name nulls last)
        from (select assignee_id, pg_catalog.count(*) as n from t group by assignee_id) g
        left join public.profiles p on p.id = g.assignee_id
      ), '[]'),
      -- open is new, assigned, in progress or on hold; overdue follows public.ticket_overdue
      'by_branch', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object('branch_id', g.branch_id, 'name', b.name, 'count', g.n, 'open', g.open, 'overdue', g.overdue, 'cost', g.cost)
          order by g.n desc, b.name nulls last)
        from (
          select branch_id, pg_catalog.count(*) as n,
            pg_catalog.count(*) filter (where status in ('new', 'assigned', 'in_progress', 'on_hold')) as open,
            pg_catalog.count(*) filter (where public.ticket_overdue(status, created_at, stage_started_at)) as overdue,
            coalesce(pg_catalog.sum(repair_cost) filter (where status <> 'cancelled'), 0) as cost
          from t group by branch_id
        ) g
        left join public.branches b on b.id = g.branch_id
      ), '[]'),
      'avg_resolve_hours', (
        select pg_catalog.round((pg_catalog.avg(pg_catalog.date_part('epoch', took)) / 3600)::numeric, 1) from t where took is not null
      )
    )
  );
end $$;

-- as 0037_schedule_visit.sql, with the stage time for the overdue label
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
        'branch_id', t.branch_id, 'created_at', t.created_at, 'stage_started_at', t.stage_started_at, 'scheduled_on', t.scheduled_on,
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
