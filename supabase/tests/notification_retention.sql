begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

-- one user per row, since a user hears about an event only once
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'nr-1@test.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'nr-2@test.local'),
  ('00000000-0000-0000-0000-0000000000c3', 'nr-3@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'NR 1', 'reporter'),
  ('00000000-0000-0000-0000-0000000000c2', 'NR 2', 'reporter'),
  ('00000000-0000-0000-0000-0000000000c3', 'NR 3', 'reporter');
insert into public.categories (name) values ('nr-cat');
-- a trigger logs the ticket's creation event
insert into public.tickets (client_request_id, title, description, category_id, location, reporter_id) values
  ('20000000-0000-0000-0000-0000000000c1', 'title', 'description', (select id from public.categories where name = 'nr-cat'), 'L',
   '00000000-0000-0000-0000-0000000000c1');

insert into public.notifications (id, user_id, event_id, read_at) overriding system value
select n.id, n.user_id,
  (select e.id from public.ticket_events e join public.tickets t on t.id = e.ticket_id
   where t.client_request_id = '20000000-0000-0000-0000-0000000000c1'),
  n.read_at
from (values
  (910001, '00000000-0000-0000-0000-0000000000c1'::uuid, now() - interval '91 days'),
  (910002, '00000000-0000-0000-0000-0000000000c2'::uuid, now() - interval '89 days'),
  (910003, '00000000-0000-0000-0000-0000000000c3'::uuid, null::timestamptz)
) n(id, user_id, read_at);
-- an unread row stays however old it is
update public.notifications set created_at = now() - interval '400 days' where id = 910003;

select ok(not has_function_privilege('authenticated', 'public.purge_read_notifications()', 'execute'), 'clients cannot run the purge');
select cmp_ok(public.purge_read_notifications(), '>=', 1, 'it reports how many rows it deleted');
select results_eq(
  $$ select id from public.notifications where id between 910001 and 910003 order by id $$,
  $$ values (910002::bigint), (910003::bigint) $$,
  'only rows read more than 90 days ago are deleted');
select isnt_empty($$ select 1 from cron.job where jobname = 'purge-read-notifications' $$, 'pg_cron runs it daily');
select has_index('public', 'notifications', 'notifications_user_id_idx', 'the list pages on (user_id, id)');

select * from finish();
rollback;
