-- The actual repair cost is recorded when a ticket is finished, and photos are either before (the report) or
-- after (the repair). The assignee or an admin adds after photos while the ticket is in progress or done.
alter table public.tickets add column repair_cost numeric(12, 2) check (repair_cost >= 0);

alter table public.ticket_attachments add column kind text not null default 'before' check (kind in ('before', 'after'));
grant insert (kind) on public.ticket_attachments to authenticated;

drop policy ticket_attachments_insert on public.ticket_attachments;
create policy ticket_attachments_insert on public.ticket_attachments for insert to authenticated
  with check (
    uploader_id = auth.uid() and public.can_see_ticket(ticket_id)
    and (
      kind = 'before'
      or exists (
        select 1 from public.tickets t
        where t.id = ticket_id and t.status in ('in_progress', 'done')
          and (public.current_app_role() = 'admin' or t.assignee_id = auth.uid())
      )
    )
  );

-- five photos of each kind
create or replace function public.enforce_photo_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- the row lock serializes concurrent uploads so two of them cannot both see four photos
  perform 1 from public.tickets where id = new.ticket_id for update;
  if (select pg_catalog.count(*) from public.ticket_attachments where ticket_id = new.ticket_id and kind = new.kind) >= 5 then
    raise exception using errcode = 'P0001', message = 'photo_limit';
  end if;
  return new;
end $$;

drop function public.transition_ticket(uuid, public.ticket_status, int, uuid, text);

create function public.transition_ticket(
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
    case when p_to = 'done' or v_from = 'done' then v_ticket.resolution end
  );
  return v_ticket;
end $$;

revoke execute on function public.transition_ticket(uuid, public.ticket_status, int, uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.transition_ticket(uuid, public.ticket_status, int, uuid, text, numeric) to authenticated;
