-- Branches (สาขา) are separate from departments: a user, a ticket and a piece of equipment each sit in one branch.
-- A null branch on a staff profile means the central team, which hears about new tickets of every branch.
create table public.branches (
  id int generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  is_active boolean not null default true
);
create unique index branches_name_key on public.branches (pg_catalog.lower(pg_catalog.btrim(name)));

alter table public.profiles add column branch_id int references public.branches;
alter table public.tickets add column branch_id int references public.branches;
alter table public.equipment add column branch_id int references public.branches;
create index tickets_branch_id_idx on public.tickets (branch_id);

alter table public.branches enable row level security;
revoke all on public.branches from anon, authenticated;
grant select, insert (name, is_active), update (name, is_active) on public.branches to authenticated;

-- names are not sensitive and old tickets must still show inactive ones, like departments since 0005_admin.sql
create policy branches_select on public.branches for select to authenticated
  using (public.current_app_role() is not null);
create policy branches_insert on public.branches for insert to authenticated
  with check (public.current_app_role() = 'admin');
create policy branches_update on public.branches for update to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

grant insert (branch_id) on public.tickets to authenticated;
grant insert (branch_id), update (branch_id) on public.equipment to authenticated;

create function public.ticket_default_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.branch_id is null then
    select branch_id into new.branch_id from public.profiles where id = new.reporter_id;
  end if;
  return new;
end $$;
create trigger ticket_default_branch before insert on public.tickets
for each row execute function public.ticket_default_branch();
revoke execute on function public.ticket_default_branch() from public, anon, authenticated;

create function public.branch_close_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where branch_id = new.id and is_active) then
    raise exception using errcode = 'P0001', message = 'branch_in_use';
  end if;
  return new;
end $$;
create trigger branch_close_guard before update of is_active on public.branches
for each row when (old.is_active and not new.is_active) execute function public.branch_close_guard();
revoke execute on function public.branch_close_guard() from public, anon, authenticated;

-- same as 0007_notify.sql plus branch_id, which picks the staff who hear about a new ticket
create or replace function public.notify_ticket_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  -- a notification problem must never roll back the ticket change that caused it
  begin
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'notify_function_url';
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notify_webhook_secret';
    if v_url is not null and v_secret is not null then
      perform net.http_post(
        url := v_url,
        body := (
          select pg_catalog.jsonb_build_object(
            'id', new.id, 'ticket_id', new.ticket_id, 'actor_id', new.actor_id,
            'action', new.action, 'to_status', new.to_status,
            -- read here, in the event's own transaction: by the time the function runs the ticket may have moved on
            'reporter_id', t.reporter_id, 'assignee_id', t.assignee_id, 'branch_id', t.branch_id
          )
          from public.tickets t where t.id = new.ticket_id
        ),
        headers := pg_catalog.jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret)
      );
    end if;
  exception when others then
    raise warning 'notify_ticket_event: %', sqlerrm;
  end;
  return null;
end $$;
revoke execute on function public.notify_ticket_event() from public, anon, authenticated;
