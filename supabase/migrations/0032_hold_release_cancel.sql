-- A repair can wait for parts (on_hold), a technician can return a ticket they cannot do to the queue
-- (assigned -> new, which clears the assignee), and an admin can cancel during a repair. The rows below must match
-- TRANSITIONS in packages/core/src/status.ts (parity.db.test.ts). Each function is its latest definition with only
-- the on_hold and reason lines changed; supabase/tests/hold_release.sql covers the rules.
insert into public.status_transitions (from_status, to_status, role) values
  ('in_progress', 'on_hold', 'technician'),
  ('in_progress', 'on_hold', 'admin'),
  ('on_hold', 'in_progress', 'technician'),
  ('on_hold', 'in_progress', 'admin'),
  ('on_hold', 'cancelled', 'admin'),
  ('in_progress', 'cancelled', 'admin'),
  ('assigned', 'new', 'technician'),
  ('assigned', 'new', 'admin');

create or replace function public.transition_ticket(
  p_ticket_id uuid,
  p_to public.ticket_status,
  p_expected_version int,
  p_assignee uuid default null,
  p_resolution text default null,
  p_cost numeric default null
) returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := public.current_app_role();
  v_ticket public.tickets;
  v_from public.ticket_status;
begin
  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  -- one error for missing, invisible and forbidden so a caller cannot probe which tickets exist
  if v_ticket.id is null or v_role is null
    or not public.can_see_ticket_row(v_ticket.reporter_id, v_ticket.assignee_id, v_ticket.status) then
    raise exception using errcode = 'P0001', message = 'forbidden_transition';
  end if;
  if v_ticket.version <> p_expected_version then
    raise exception using errcode = 'P0001', message = 'version_conflict';
  end if;
  v_from := v_ticket.status;
  if not exists (
    select 1 from public.status_transitions
    where from_status = v_from and to_status = p_to and role = v_role
  ) then
    raise exception using errcode = 'P0001', message = 'forbidden_transition';
  end if;

  if v_from = 'new' and p_to = 'assigned' and not public.is_active_technician(p_assignee) then
    raise exception using errcode = 'P0001', message = 'assignee_required';
  end if;
  if (v_role = 'reporter' and v_ticket.reporter_id <> auth.uid())
    or (v_role = 'technician' and v_from = 'new' and p_assignee <> auth.uid())
    or (v_role = 'technician' and v_from <> 'new' and v_ticket.assignee_id is distinct from auth.uid()) then
    raise exception using errcode = 'P0001', message = 'forbidden_transition';
  end if;
  if p_to = 'done' and coalesce(pg_catalog.btrim(p_resolution), '') = '' then
    raise exception using errcode = 'P0001', message = 'resolution_required';
  end if;
  -- p_resolution carries the reason where one is required (REASON_PROMPTS in @repair/core): the symptom on a reopen,
  -- what a paused repair waits for, why a technician returns a ticket to the queue
  if (v_from::text || '>' || p_to::text) in ('done>in_progress', 'in_progress>on_hold', 'assigned>new') and coalesce(pg_catalog.btrim(p_resolution), '') = '' then
    raise exception using errcode = 'P0001', message = 'reason_required';
  end if;
  if p_cost is not null and (p_to <> 'done' or p_cost < 0 or p_cost >= 10000000000) then
    raise exception using errcode = 'P0001', message = 'invalid_cost';
  end if;

  -- a return to the queue writes its event first: notify_ticket_event() reads the ticket's assignee in this
  -- statement, so the technician who held it is still there and hears about it (RECIPIENTS.released in @repair/core)
  if p_to = 'new' then
    insert into public.ticket_events (ticket_id, actor_id, action, from_status, to_status, detail)
    values (
      p_ticket_id, auth.uid(),
      case when v_from = 'new' and p_to = 'assigned' then 'assigned' else 'status' end::public.ticket_event_action,
      v_from, p_to,
      case
        when (v_from::text || '>' || p_to::text) in ('done>in_progress', 'in_progress>on_hold', 'assigned>new') then pg_catalog.btrim(p_resolution)
        when p_to = 'done' or v_from = 'done' then v_ticket.resolution
      end
    );
  end if;

  update public.tickets set
    status = p_to,
    version = version + 1,
    assignee_id = case when v_from = 'new' and p_to = 'assigned' then p_assignee when p_to = 'new' then null else assignee_id end,
    resolution = case when p_to = 'done' then pg_catalog.btrim(p_resolution) else resolution end,
    resolved_at = case when p_to = 'done' then pg_catalog.now() when v_from = 'done' then null else resolved_at end,
    -- each finish sets the cost (null when none was given); a reopen keeps the last one for the record
    repair_cost = case when p_to = 'done' then pg_catalog.round(p_cost, 2) else repair_cost end
  where id = p_ticket_id
  returning * into v_ticket;

  if v_ticket.equipment_id is not null then
    perform public.sync_equipment_status(v_ticket.equipment_id);
  end if;

  if p_to <> 'new' then
    insert into public.ticket_events (ticket_id, actor_id, action, from_status, to_status, detail)
    values (
      p_ticket_id, auth.uid(),
      case when v_from = 'new' and p_to = 'assigned' then 'assigned' else 'status' end::public.ticket_event_action,
      v_from, p_to,
      case
        when (v_from::text || '>' || p_to::text) in ('done>in_progress', 'in_progress>on_hold', 'assigned>new') then pg_catalog.btrim(p_resolution)
        when p_to = 'done' or v_from = 'done' then v_ticket.resolution
      end
    );
  end if;
  return v_ticket;
end $$;

create or replace function public.reassign_ticket(
  p_ticket_id uuid,
  p_expected_version int,
  p_assignee uuid,
  p_reason text
) returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := public.current_app_role();
  v_ticket public.tickets;
  v_from public.ticket_status;
begin
  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if v_ticket.id is null or v_role is null
    or not public.can_see_ticket_row(v_ticket.reporter_id, v_ticket.assignee_id, v_ticket.status) then
    raise exception using errcode = 'P0001', message = 'forbidden_transition';
  end if;
  if v_ticket.version <> p_expected_version then
    raise exception using errcode = 'P0001', message = 'version_conflict';
  end if;
  v_from := v_ticket.status;
  if not (v_role = 'admin' or (v_role = 'technician' and v_ticket.assignee_id = auth.uid()))
    or v_from not in ('assigned', 'in_progress', 'on_hold') then
    raise exception using errcode = 'P0001', message = 'forbidden_transition';
  end if;
  if coalesce(pg_catalog.btrim(p_reason), '') = '' then
    raise exception using errcode = 'P0001', message = 'reason_required';
  end if;
  if not public.is_active_technician(p_assignee) or p_assignee = v_ticket.assignee_id then
    raise exception using errcode = 'P0001', message = 'assignee_required';
  end if;

  update public.tickets set assignee_id = p_assignee, status = 'assigned', version = version + 1
  where id = p_ticket_id
  returning * into v_ticket;

  if v_ticket.equipment_id is not null then
    perform public.sync_equipment_status(v_ticket.equipment_id);
  end if;

  insert into public.ticket_events (ticket_id, actor_id, action, from_status, to_status, detail)
  values (p_ticket_id, auth.uid(), 'reassigned', v_from, 'assigned', pg_catalog.btrim(p_reason));
  return v_ticket;
end $$;

create or replace function public.sync_equipment_status(p_equipment_id int) returns void
language plpgsql set search_path = '' as $$
begin
  -- the lock makes a concurrent status change on another ticket of this equipment wait, and the next statement's snapshot then sees it
  perform 1 from public.equipment where id = p_equipment_id for update;
  update public.equipment
  set status = case
    when exists (select 1 from public.tickets where equipment_id = p_equipment_id and status in ('in_progress', 'on_hold')) then 'under_repair'
    else 'active'
  end::public.equipment_status
  where id = p_equipment_id and status::text not in ('retired', 'defect');
end $$;

create or replace function public.dashboard_summary() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with t as (
    select status, category_id, created_at from public.tickets
  ), months as (
    select pg_catalog.to_char(pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'Asia/Bangkok') - (i || ' months')::interval, 'YYYY-MM') as month, i
    from pg_catalog.generate_series(5, 0, -1) as i
  )
  select pg_catalog.jsonb_build_object(
    'total', (select pg_catalog.count(*) from t),
    'waiting', (select pg_catalog.count(*) from t where status in ('new', 'assigned')),
    'in_progress', (select pg_catalog.count(*) from t where status in ('in_progress', 'on_hold')),
    'completed', (select pg_catalog.count(*) from t where status in ('done', 'closed')),
    'by_category', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('name', c.name, 'color', c.color, 'count', n) order by n desc, c.name)
      from (select category_id, pg_catalog.count(*) as n from t group by category_id) g
      join public.categories c on c.id = g.category_id
    ), '[]'::jsonb),
    'monthly', (
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'month', m.month,
        'count', (select pg_catalog.count(*) from t where pg_catalog.to_char(t.created_at at time zone 'Asia/Bangkok', 'YYYY-MM') = m.month)
      ) order by m.i desc)
      from months m
    )
  )
$$;

create or replace function public.ticket_summary(p_from date, p_to date, p_branch_id int default null) returns jsonb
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
      -- open is new, assigned, in progress or on hold; overdue is new for more than a day (OVERDUE_RULES in @repair/core)
      'by_branch', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object('branch_id', g.branch_id, 'name', b.name, 'count', g.n, 'open', g.open, 'overdue', g.overdue, 'cost', g.cost)
          order by g.n desc, b.name nulls last)
        from (
          select branch_id, pg_catalog.count(*) as n,
            pg_catalog.count(*) filter (where status in ('new', 'assigned', 'in_progress', 'on_hold')) as open,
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
