-- Fixing a ticket's details after it was filed. Like transition_ticket(), this RPC is the only writer: clients
-- still have no update on tickets. The edited event's detail lists the changed columns, which
-- @repair/core editedNote() turns into Thai labels.
alter type public.ticket_event_action add value 'edited';

create function public.update_ticket_details(
  p_ticket_id uuid,
  p_expected_version int,
  p_title text,
  p_description text,
  p_category_id int,
  p_priority public.ticket_priority,
  p_location text
) returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := public.current_app_role();
  v_ticket public.tickets;
  v_changed text[];
begin
  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  -- one error for missing, invisible and forbidden, as in transition_ticket()
  if v_ticket.id is null or v_role is null
    or not public.can_see_ticket_row(v_ticket.reporter_id, v_ticket.assignee_id, v_ticket.status)
    or not (
      (v_role = 'admin' and v_ticket.status not in ('closed', 'cancelled'))
      or (v_role = 'reporter' and v_ticket.reporter_id = auth.uid() and v_ticket.status = 'new')
    ) then
    raise exception using errcode = 'P0001', message = 'forbidden_edit';
  end if;
  if v_ticket.version <> p_expected_version then
    raise exception using errcode = 'P0001', message = 'version_conflict';
  end if;
  -- pickers offer only open categories; a ticket already in a closed one may keep it
  if p_category_id is distinct from v_ticket.category_id
    and not exists (select 1 from public.categories where id = p_category_id and is_active) then
    raise exception using errcode = 'P0001', message = 'invalid_category';
  end if;

  p_title := pg_catalog.btrim(p_title);
  p_description := pg_catalog.btrim(p_description);
  p_location := pg_catalog.btrim(p_location);
  v_changed := array_remove(array[
    case when p_title is distinct from v_ticket.title then 'title' end,
    case when p_description is distinct from v_ticket.description then 'description' end,
    case when p_category_id is distinct from v_ticket.category_id then 'category_id' end,
    case when p_priority is distinct from v_ticket.priority then 'priority' end,
    case when p_location is distinct from v_ticket.location then 'location' end
  ], null);
  if pg_catalog.cardinality(v_changed) = 0 then
    return v_ticket;
  end if;

  update public.tickets set
    title = p_title,
    description = p_description,
    category_id = p_category_id,
    priority = p_priority,
    location = p_location,
    version = version + 1
  where id = p_ticket_id
  returning * into v_ticket;

  insert into public.ticket_events (ticket_id, actor_id, action, detail)
  values (p_ticket_id, auth.uid(), 'edited', pg_catalog.array_to_string(v_changed, ','));
  return v_ticket;
end $$;

revoke execute on function public.update_ticket_details(uuid, int, text, text, int, public.ticket_priority, text) from public, anon;
grant execute on function public.update_ticket_details(uuid, int, text, text, int, public.ticket_priority, text) to authenticated;
