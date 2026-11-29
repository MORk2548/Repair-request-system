-- A reporter has 7 days after a ticket is done to close it or send it back; after that it closes by itself, as in
-- the old system ("ไม่กดภายใน 7 วันถือว่ายืนยันแล้ว"). Sending it back now needs the symptom that is still there.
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
  -- p_resolution carries the reason on a reopen: the symptom the reporter still sees
  if v_from = 'done' and p_to = 'in_progress' and coalesce(pg_catalog.btrim(p_resolution), '') = '' then
    raise exception using errcode = 'P0001', message = 'reason_required';
  end if;
  if p_cost is not null and (p_to <> 'done' or p_cost < 0 or p_cost >= 10000000000) then
    raise exception using errcode = 'P0001', message = 'invalid_cost';
  end if;

  update public.tickets set
    status = p_to,
    version = version + 1,
    assignee_id = case when v_from = 'new' and p_to = 'assigned' then p_assignee else assignee_id end,
    resolution = case when p_to = 'done' then pg_catalog.btrim(p_resolution) else resolution end,
    resolved_at = case when p_to = 'done' then pg_catalog.now() when v_from = 'done' then null else resolved_at end,
    -- each finish sets the cost (null when none was given); a reopen keeps the last one for the record
    repair_cost = case when p_to = 'done' then pg_catalog.round(p_cost, 2) else repair_cost end
  where id = p_ticket_id
  returning * into v_ticket;

  if v_ticket.equipment_id is not null then
    perform public.sync_equipment_status(v_ticket.equipment_id);
  end if;

  insert into public.ticket_events (ticket_id, actor_id, action, from_status, to_status, detail)
  values (
    p_ticket_id, auth.uid(),
    case when v_from = 'new' and p_to = 'assigned' then 'assigned' else 'status' end::public.ticket_event_action,
    v_from, p_to,
    case
      when v_from = 'done' and p_to = 'in_progress' then pg_catalog.btrim(p_resolution)
      when p_to = 'done' or v_from = 'done' then v_ticket.resolution
    end
  );
  return v_ticket;
end $$;

create function public.auto_close_done_tickets() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_ticket public.tickets;
  v_count int := 0;
begin
  for v_ticket in
    update public.tickets set status = 'closed', version = version + 1
    where status = 'done' and resolved_at < pg_catalog.now() - interval '7 days'
    returning *
  loop
    insert into public.ticket_events (ticket_id, actor_id, action, from_status, to_status, detail)
    values (v_ticket.id, null, 'status', 'done', 'closed', 'auto_close');
    if v_ticket.equipment_id is not null then
      perform public.sync_equipment_status(v_ticket.equipment_id);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
revoke execute on function public.auto_close_done_tickets() from public, anon, authenticated;

select cron.schedule('auto-close-done', '7 * * * *', 'select public.auto_close_done_tickets()');
