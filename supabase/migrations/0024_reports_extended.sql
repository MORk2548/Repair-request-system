-- The old system's report tabs: repairs by branch with cost, PM compliance per round, and per equipment. All admin
-- only, all on Bangkok days with both ends included.
drop function public.ticket_summary(date, date);

create function public.ticket_summary(p_from date, p_to date, p_branch_id int default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_start timestamptz := p_from::timestamp at time zone 'Asia/Bangkok';
  v_end timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Bangkok';
  v_late timestamptz := pg_catalog.now() - interval '1 day';
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception using errcode = 'P0001', message = 'invalid_range';
  end if;

  return (
    with t as (
      select status, category_id, assignee_id, branch_id, repair_cost, created_at, resolved_at - created_at as took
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
      -- open is new, assigned or in progress; overdue is new for more than a day (OVERDUE_RULES in @repair/core)
      'by_branch', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object('branch_id', g.branch_id, 'name', b.name, 'count', g.n, 'open', g.open, 'overdue', g.overdue, 'cost', g.cost)
          order by g.n desc, b.name nulls last)
        from (
          select branch_id, pg_catalog.count(*) as n,
            pg_catalog.count(*) filter (where status in ('new', 'assigned', 'in_progress')) as open,
            pg_catalog.count(*) filter (where status = 'new' and created_at < v_late) as overdue,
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
revoke execute on function public.ticket_summary(date, date, int) from public, anon;
grant execute on function public.ticket_summary(date, date, int) to authenticated;

-- one row per ticket, with names, for the detail CSV
create function public.ticket_rows(p_from date, p_to date, p_branch_id int default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception using errcode = 'P0001', message = 'invalid_range';
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'ticket_no', t.ticket_no, 'created_at', t.created_at, 'title', t.title, 'category', c.name, 'branch', b.name,
      'location', t.location, 'priority', t.priority, 'status', t.status, 'reporter', r.display_name, 'assignee', a.display_name,
      'equipment', e.asset_tag, 'resolved_at', t.resolved_at, 'repair_cost', t.repair_cost
    ) order by t.created_at, t.ticket_no)
    from public.tickets t
    left join public.categories c on c.id = t.category_id
    left join public.branches b on b.id = t.branch_id
    left join public.profiles r on r.id = t.reporter_id
    left join public.profiles a on a.id = t.assignee_id
    left join public.equipment e on e.id = t.equipment_id
    where t.created_at >= p_from::timestamp at time zone 'Asia/Bangkok'
      and t.created_at < (p_to + 1)::timestamp at time zone 'Asia/Bangkok'
      and (p_branch_id is null or t.branch_id = p_branch_id)
  ), '[]'::jsonb);
end $$;
revoke execute on function public.ticket_rows(date, date, int) from public, anon;
grant execute on function public.ticket_rows(date, date, int) to authenticated;

-- PM rounds due from p_from up to the earlier of p_to and today: a round after today cannot be late yet. A paused plan
-- counts only rounds it recorded. on_time: recorded on or before the due day (Bangkok).
create function public.pm_report(p_from date, p_to date, p_today date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_until date := least(p_to, coalesce(p_today, (pg_catalog.now() at time zone 'Asia/Bangkok')::date));
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then
    raise exception using errcode = 'P0001', message = 'invalid_range';
  end if;
  if v_until < p_from then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'due_date', d.due, 'plan_id', p.id, 'equipment', e.asset_tag || ' ' || e.name, 'branch_id', e.branch_id,
      'check_type', c.name, 'assignee_id', p.assignee_id, 'assignee', pr.display_name,
      'status', case when i.id is null then 'pending' else 'done' end,
      'result', i.result, 'inspected_at', i.inspected_at, 'inspector', ip.display_name,
      'on_time', i.id is not null and (i.inspected_at at time zone 'Asia/Bangkok')::date <= d.due,
      'ticket_no', tk.ticket_no
    ) order by d.due, p.id)
    from public.maintenance_plans p
    join public.equipment e on e.id = p.equipment_id
    join public.check_types c on c.id = p.check_type_id
    left join public.profiles pr on pr.id = p.assignee_id
    cross join lateral public.pm_due_dates(p.start_date, p.unit, p.every, p_from, v_until) as d(due)
    left join public.inspections i on i.plan_id = p.id and i.due_date = d.due
    left join public.profiles ip on ip.id = i.inspected_by
    left join public.tickets tk on tk.id = i.ticket_id
    where p.is_active or i.id is not null
  ), '[]'::jsonb);
end $$;
revoke execute on function public.pm_report(date, date, date) from public, anon;
grant execute on function public.pm_report(date, date, date) to authenticated;

-- per equipment with any ticket (cancelled ones left out) or inspection in the range, most repaired first
create function public.equipment_report(p_from date, p_to date, p_branch_id int default null) returns jsonb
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
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'equipment_id', e.id, 'asset_tag', e.asset_tag, 'name', e.name, 'branch', b.name, 'status', e.status,
      'repairs', r.n, 'cost', r.cost, 'pm_pass', i.pass, 'pm_fail', i.fail
    ) order by r.n desc, r.cost desc, e.asset_tag)
    from public.equipment e
    left join public.branches b on b.id = e.branch_id
    cross join lateral (
      select pg_catalog.count(*) as n, coalesce(pg_catalog.sum(t.repair_cost), 0) as cost
      from public.tickets t
      where t.equipment_id = e.id and t.status <> 'cancelled' and t.created_at >= v_start and t.created_at < v_end
    ) r
    cross join lateral (
      select pg_catalog.count(*) filter (where x.result = 'pass') as pass, pg_catalog.count(*) filter (where x.result = 'fail') as fail
      from public.inspections x join public.maintenance_plans p on p.id = x.plan_id
      where p.equipment_id = e.id and x.due_date between p_from and p_to
    ) i
    where (p_branch_id is null or e.branch_id = p_branch_id) and (r.n > 0 or i.pass + i.fail > 0)
  ), '[]'::jsonb);
end $$;
revoke execute on function public.equipment_report(date, date, int) from public, anon;
grant execute on function public.equipment_report(date, date, int) to authenticated;
