-- A new ticket may not use a closed category or branch or a retired machine (0040). The rule was in the
-- tickets_insert policy, which security definer RPCs skip, so create_ticket_on_behalf() and record_inspection()
-- could still open such tickets. A trigger holds for every writer and names what is wrong.
-- "not exists" leaves a missing id to its foreign key, which reports it as such.
create function public.tickets_open_lookups() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.categories where id = new.category_id and not is_active) then
    raise exception using errcode = 'P0001', message = 'invalid_category';
  end if;
  if exists (select 1 from public.branches where id = new.branch_id and not is_active) then
    raise exception using errcode = 'P0001', message = 'invalid_branch';
  end if;
  if exists (select 1 from public.equipment where id = new.equipment_id and status = 'retired') then
    raise exception using errcode = 'P0001', message = 'retired_equipment';
  end if;
  return new;
end $$;
revoke execute on function public.tickets_open_lookups() from public, anon, authenticated;

-- after ticket_default_branch, which fills branch_id from the reporter (trigger order is by name)
create trigger tickets_open_lookups before insert on public.tickets
for each row execute function public.tickets_open_lookups();

drop policy tickets_insert on public.tickets;
create policy tickets_insert on public.tickets for insert to authenticated
  with check (public.current_app_role() is not null and reporter_id = auth.uid());
