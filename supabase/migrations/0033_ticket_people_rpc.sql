-- The view ticket_people scanned every ticket, event and comment and called can_see_ticket() on each row, on every
-- ticket page. This function looks at one ticket: its reporter, technician, event actors and comment authors, with a
-- phone for the reporter and technician only (the rule of 0030_profile_phone.sql), and nobody when the caller cannot
-- see the ticket. Security definer, as the view ran as its owner: profiles RLS hides other users' rows.
drop view public.ticket_people;

create function public.ticket_people(p_ticket_id uuid)
returns table (id uuid, display_name text, phone text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, case when p.id in (t.reporter_id, t.assignee_id) then p.phone end
  from public.tickets t
  join public.profiles p on p.id in (
    select t.reporter_id
    union select t.assignee_id
    union select e.actor_id from public.ticket_events e where e.ticket_id = t.id
    union select c.author_id from public.ticket_comments c where c.ticket_id = t.id
  )
  where t.id = p_ticket_id and public.can_see_ticket(t.id);
$$;

revoke all on function public.ticket_people(uuid) from public, anon;
grant execute on function public.ticket_people(uuid) to authenticated;

-- equipment history, equipment status sync and the reports look tickets up by equipment; the list filters by category
create index tickets_equipment_id_idx on public.tickets (equipment_id);
create index tickets_category_id_idx on public.tickets (category_id);
