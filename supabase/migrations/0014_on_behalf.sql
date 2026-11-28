-- An admin records a ticket for a reporter who called, walked in or emailed. The ticket belongs to the reporter;
-- its created event names the admin as actor and keeps the channel code as detail (labels live in @repair/core).
create type public.intake_channel as enum ('self', 'phone', 'walk_in', 'email');
alter table public.tickets add column intake_channel public.intake_channel not null default 'self';

create or replace function public.tickets_log_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ticket_events (ticket_id, actor_id, action, to_status, detail)
  values (
    new.id,
    case when new.intake_channel = 'self' then new.reporter_id else coalesce(auth.uid(), new.reporter_id) end,
    'created',
    'new',
    case when new.intake_channel = 'self' then null else new.intake_channel::text end
  );
  return null;
end $$;

create function public.create_ticket_on_behalf(p_reporter_id uuid, p_channel public.intake_channel, p_input jsonb)
returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare
  v public.tickets;
  v_request uuid := (p_input ->> 'client_request_id')::uuid;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if p_channel = 'self' then
    raise exception using errcode = 'P0001', message = 'invalid_channel';
  end if;
  if not exists (select 1 from public.profiles where id = p_reporter_id and is_active) then
    raise exception using errcode = 'P0001', message = 'reporter_inactive';
  end if;
  -- a retry finds its ticket here before the insert trigger uses up a ticket number
  select * into v from public.tickets where client_request_id = v_request;
  if found then
    return v;
  end if;
  insert into public.tickets (
    client_request_id, title, description, category_id, equipment_id, priority, location, branch_id, reporter_id, intake_channel
  ) values (
    v_request,
    p_input ->> 'title',
    p_input ->> 'description',
    (p_input ->> 'category_id')::int,
    (p_input ->> 'equipment_id')::int,
    coalesce((p_input ->> 'priority')::public.ticket_priority, 'normal'),
    p_input ->> 'location',
    (p_input ->> 'branch_id')::int,
    p_reporter_id,
    p_channel
  ) returning * into v;
  return v;
end $$;

revoke execute on function public.create_ticket_on_behalf(uuid, public.intake_channel, jsonb) from public, anon;
grant execute on function public.create_ticket_on_behalf(uuid, public.intake_channel, jsonb) to authenticated;
