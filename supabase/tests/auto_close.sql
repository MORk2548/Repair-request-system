begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'ac-rep@test.local'),
  ('00000000-0000-0000-0000-0000000000e2', 'ac-tech@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'AC Reporter', 'reporter'),
  ('00000000-0000-0000-0000-0000000000e2', 'AC Tech', 'technician');
insert into public.categories (name) values ('ac-cat');
insert into public.equipment (asset_tag, name, status) values ('AC-AUTO-1', 'auto close pc', 'active');

insert into public.tickets (id, client_request_id, title, description, category_id, location, status, reporter_id, assignee_id, resolution, resolved_at, version, equipment_id)
values
  ('00000000-0000-0000-0000-00000000e0a1', gen_random_uuid(), 'old done', 'd', (select id from public.categories where name = 'ac-cat'), 'L',
    'done', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2', 'fixed', now() - interval '7 days 1 minute', 4,
    (select id from public.equipment where asset_tag = 'AC-AUTO-1')),
  ('00000000-0000-0000-0000-00000000e0a2', gen_random_uuid(), 'young done', 'd', (select id from public.categories where name = 'ac-cat'), 'L',
    'done', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2', 'fixed', now() - interval '6 days', 4, null);

select ok(not has_function_privilege('authenticated', 'public.auto_close_done_tickets()', 'execute'), 'clients cannot run the auto close');
select ok(not has_function_privilege('anon', 'public.auto_close_done_tickets()', 'execute'), 'anon cannot run the auto close');

select cmp_ok(public.auto_close_done_tickets(), '>=', 1, 'it reports how many tickets it closed');
select results_eq(
  $$ select status::text, version from public.tickets where id = '00000000-0000-0000-0000-00000000e0a1' $$,
  $$ values ('closed', 5) $$,
  'a ticket done more than 7 days ago is closed and its version bumped');
select is((select status::text from public.tickets where id = '00000000-0000-0000-0000-00000000e0a2'), 'done', 'a ticket done 6 days ago stays done');
select results_eq(
  $$ select action::text, from_status::text, to_status::text, actor_id, detail from public.ticket_events
     where ticket_id = '00000000-0000-0000-0000-00000000e0a1' and action <> 'created' $$,
  $$ values ('status', 'done', 'closed', null::uuid, 'auto_close') $$,
  'the close is logged with no actor and the auto_close detail');
select is((select status::text from public.equipment where asset_tag = 'AC-AUTO-1'), 'active', 'the equipment is synced');
select isnt_empty($$ select 1 from cron.job where jobname = 'auto-close-done' $$, 'pg_cron runs it on a schedule');

select * from finish();
rollback;
