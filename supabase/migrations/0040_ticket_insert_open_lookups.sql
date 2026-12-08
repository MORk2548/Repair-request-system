-- A new ticket may not use a closed category or branch or a retired machine, the same rule the pickers and
-- update_ticket_details() follow. The lookup rows are readable to every active user, so the policy can check them.
-- "not exists" leaves a missing id to its foreign key, which reports it as such.
drop policy tickets_insert on public.tickets;
create policy tickets_insert on public.tickets for insert to authenticated
  with check (
    public.current_app_role() is not null and reporter_id = auth.uid()
    and not exists (select 1 from public.categories c where c.id = category_id and not c.is_active)
    and not exists (select 1 from public.branches b where b.id = branch_id and not b.is_active)
    and not exists (select 1 from public.equipment e where e.id = equipment_id and e.status = 'retired')
  );
