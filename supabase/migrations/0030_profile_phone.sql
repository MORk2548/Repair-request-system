-- Each user keeps their own contact details: a display name and an optional phone. Clients may update only
-- these two columns, and RLS profiles_update (0002_rls.sql) keeps it to their own row; role, branch and
-- is_active still change only through the admin-users Edge Function.
alter table public.profiles
  add column phone text constraint profiles_phone_check check (phone ~ '^[0-9+() -]{9,20}$');
-- not valid: names written before this rule are not re-checked; every write from now on is
alter table public.profiles
  add constraint profiles_display_name_check check (char_length(pg_catalog.btrim(display_name)) between 1 and 100) not valid;

grant update (display_name, phone) on public.profiles to authenticated;

-- the people on a ticket, now with a phone for its reporter and technician only, so whoever works the ticket
-- can call them; admins and others who only commented or acted keep theirs to themselves
create or replace view public.ticket_people as
  select p.id, p.display_name,
    case when p.id in (
      select t.reporter_id from public.tickets t where public.can_see_ticket(t.id)
      union select t.assignee_id from public.tickets t where public.can_see_ticket(t.id)
    ) then p.phone end as phone
  from public.profiles p
  where p.id in (
    select t.reporter_id from public.tickets t where public.can_see_ticket(t.id)
    union select t.assignee_id from public.tickets t where public.can_see_ticket(t.id)
    union select e.actor_id from public.ticket_events e where public.can_see_ticket(e.ticket_id)
    union select c.author_id from public.ticket_comments c where public.can_see_ticket(c.ticket_id)
  );
