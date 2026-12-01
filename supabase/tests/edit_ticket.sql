begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rep-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rep-b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'tech-1@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'admin@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-00000000000a', 'Reporter A', 'reporter'),
  ('00000000-0000-0000-0000-00000000000b', 'Reporter B', 'reporter'),
  ('00000000-0000-0000-0000-00000000000c', 'Tech 1', 'technician'),
  ('00000000-0000-0000-0000-00000000000e', 'Admin', 'admin');
insert into public.categories (name) values ('edit-cat-1'), ('edit-cat-2');
insert into public.categories (name, is_active) values ('edit-cat-closed', false);

insert into public.tickets (id, client_request_id, title, description, category_id, location, status, reporter_id, assignee_id)
select v.id, gen_random_uuid(), 'Old title', 'Old description', (select id from public.categories where name = 'edit-cat-1'),
  'Old place', v.status::public.ticket_status, '00000000-0000-0000-0000-00000000000a', v.assignee_id
from (values
  ('30000000-0000-0000-0000-000000000001'::uuid, 'new', null::uuid),
  ('30000000-0000-0000-0000-000000000002', 'in_progress', '00000000-0000-0000-0000-00000000000c'::uuid),
  ('30000000-0000-0000-0000-000000000003', 'closed', '00000000-0000-0000-0000-00000000000c'::uuid)
) as v(id, status, assignee_id);

create function pg_temp.edit(p_id uuid, p_version int, p_title text, p_category text) returns public.tickets language sql as $$
  select public.update_ticket_details(p_id, p_version, p_title, 'Old description',
    (select id from public.categories where name = p_category), 'urgent', 'Old place')
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((pg_temp.edit('30000000-0000-0000-0000-000000000001', 1, '  New title ', 'edit-cat-2')).version, 2, 'the owner edits a new ticket and the version goes up');
reset role;
select is((select title from public.tickets where id = '30000000-0000-0000-0000-000000000001'), 'New title', 'the title is trimmed and saved');
select is(
  (select array[action::text, actor_id::text, detail] from public.ticket_events
   where ticket_id = '30000000-0000-0000-0000-000000000001' and action = 'edited'),
  array['edited', '00000000-0000-0000-0000-00000000000a', 'title,category_id,priority'],
  'an edited event names the changed fields'
);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((pg_temp.edit('30000000-0000-0000-0000-000000000001', 2, 'New title', 'edit-cat-2')).version, 2, 'saving without a change keeps the version');
reset role;
select is((select count(*)::int from public.ticket_events where ticket_id = '30000000-0000-0000-0000-000000000001' and action = 'edited'), 1, 'and adds no event');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select pg_temp.edit('30000000-0000-0000-0000-000000000001', 1, 'Again', 'edit-cat-1') $$, 'P0001', 'version_conflict', 'a stale version is refused');
select throws_ok($$ select pg_temp.edit('30000000-0000-0000-0000-000000000002', 1, 'Again', 'edit-cat-1') $$, 'P0001', 'forbidden_edit', 'the reporter cannot edit once work has started');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select pg_temp.edit('30000000-0000-0000-0000-000000000001', 2, 'Mine now', 'edit-cat-1') $$, 'P0001', 'forbidden_edit', 'another reporter cannot edit it');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select pg_temp.edit('30000000-0000-0000-0000-000000000002', 1, 'Tech edit', 'edit-cat-1') $$, 'P0001', 'forbidden_edit', 'the assigned technician cannot edit details');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is((pg_temp.edit('30000000-0000-0000-0000-000000000002', 1, 'Admin title', 'edit-cat-2')).category_id,
  (select id from public.categories where name = 'edit-cat-2'), 'an admin edits a ticket in progress');
select is((select status::text from public.tickets where id = '30000000-0000-0000-0000-000000000002'), 'in_progress', 'and its status stays');
select throws_ok($$ select pg_temp.edit('30000000-0000-0000-0000-000000000003', 1, 'Too late', 'edit-cat-1') $$, 'P0001', 'forbidden_edit', 'a closed ticket cannot be edited');
select throws_ok($$ select pg_temp.edit('30000000-0000-0000-0000-000000000002', 2, 'Admin title', 'edit-cat-closed') $$, 'P0001', 'invalid_category', 'a ticket cannot move into a closed category');
select throws_ok($$ select pg_temp.edit('30000000-0000-0000-0000-000000000002', 2, 'x', 'edit-cat-1') $$, '23514', null, 'a title shorter than 3 characters is refused');

reset role;
select ok(not has_function_privilege('anon', 'public.update_ticket_details(uuid, int, text, text, int, public.ticket_priority, text)', 'execute'), 'anon cannot call it');

select * from finish();
rollback;
