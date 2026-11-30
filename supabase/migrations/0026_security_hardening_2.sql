-- What admins changed, kept even when the thing itself is gone (a deleted ticket takes its events with it).
-- Only delete_ticket() and the admin-users Edge Function (service role) write here; admins read it.
create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- no foreign key, so a row outlives the profile it names
  actor_id uuid not null,
  action text not null check (action in ('ticket.delete', 'user.create', 'user.update', 'user.password_reset')),
  target_id text not null,
  detail jsonb not null default '{}'
);
create index admin_audit_log_created_at_idx on public.admin_audit_log (created_at desc);

alter table public.admin_audit_log enable row level security;
revoke all on public.admin_audit_log from public, anon, authenticated;
grant select on public.admin_audit_log to authenticated;
create policy admin_audit_log_select on public.admin_audit_log for select to authenticated
  using (public.current_app_role() = 'admin');

create or replace function public.delete_ticket(p_ticket_id uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  v_ticket public.tickets;
  v_paths text[];
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  select coalesce(pg_catalog.array_agg(storage_path order by id), '{}') into v_paths
  from public.ticket_attachments where ticket_id = p_ticket_id;
  delete from public.tickets where id = p_ticket_id returning * into v_ticket;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_found';
  end if;
  insert into public.admin_audit_log (actor_id, action, target_id, detail)
  values (auth.uid(), 'ticket.delete', p_ticket_id::text, pg_catalog.jsonb_build_object(
    'ticket_no', v_ticket.ticket_no, 'title', v_ticket.title, 'status', v_ticket.status, 'reporter_id', v_ticket.reporter_id));
  if v_ticket.equipment_id is not null then
    perform public.sync_equipment_status(v_ticket.equipment_id);
  end if;
  return v_paths;
end $$;

revoke execute on function public.delete_ticket(uuid) from public, anon;
grant execute on function public.delete_ticket(uuid) to authenticated;

-- Files in a ticket's photo folder, attached or not. security definer so the count includes files the caller
-- cannot select, and an upload cannot dodge the cap by hiding behind RLS.
create function public.ticket_photo_object_count(p_ticket_id text) returns int
language sql stable security definer set search_path = '' as $$
  select pg_catalog.count(*)::int from storage.objects
  where bucket_id = 'ticket-photos' and pg_catalog.split_part(name, '/', 1) = p_ticket_id
$$;
revoke execute on function public.ticket_photo_object_count(text) from public, anon;
grant execute on function public.ticket_photo_object_count(text) to authenticated;

-- attachPhoto checks the five-per-kind limit before uploading, but a client calling Storage directly could upload
-- without ever attaching. Five before, five after and two in flight at once is the most an honest client needs.
drop policy ticket_photos_insert on storage.objects;
create policy ticket_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'ticket-photos'
    and case when split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_see_ticket(split_part(name, '/', 1)::uuid)
        and public.ticket_photo_object_count(split_part(name, '/', 1)) < 12
      else false end
  );
