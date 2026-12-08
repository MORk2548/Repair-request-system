begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'ob-rep@test.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'ob-off@test.local'),
  ('00000000-0000-0000-0000-0000000000c3', 'ob-tech@test.local'),
  ('00000000-0000-0000-0000-0000000000c4', 'ob-admin@test.local');
insert into public.branches (name) values ('ob-branch');
insert into public.profiles (id, display_name, role, is_active, branch_id) values
  ('00000000-0000-0000-0000-0000000000c1', 'OB Reporter', 'reporter', true, (select id from public.branches where name = 'ob-branch')),
  ('00000000-0000-0000-0000-0000000000c2', 'OB Inactive', 'reporter', false, null),
  ('00000000-0000-0000-0000-0000000000c3', 'OB Tech', 'technician', true, null),
  ('00000000-0000-0000-0000-0000000000c4', 'OB Admin', 'admin', true, null);
insert into public.categories (name) values ('ob-cat');
insert into public.categories (name, is_active) values ('ob-cat-closed', false);
insert into public.branches (name, is_active) values ('ob-branch-closed', false);
insert into public.equipment (asset_tag, name, status) values ('OB-RETIRED', 'ob retired', 'retired');

create function pg_temp.input(p_request text) returns jsonb language sql as $$
  select jsonb_build_object('client_request_id', p_request, 'title', 'จอดับ', 'description', 'โทรมาแจ้ง',
    'category_id', (select id from public.categories where name = 'ob-cat'), 'priority', 'urgent', 'location', 'ห้อง 3')
$$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select throws_ok(
  $$ select public.create_ticket_on_behalf('00000000-0000-0000-0000-0000000000c1', 'phone', pg_temp.input('00000000-0000-0000-0000-00000000c001')) $$,
  'P0001', 'forbidden', 'a technician cannot open a ticket for someone');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
select throws_ok(
  $$ select public.create_ticket_on_behalf('00000000-0000-0000-0000-0000000000c2', 'phone', pg_temp.input('00000000-0000-0000-0000-00000000c002')) $$,
  'P0001', 'reporter_inactive', 'the reporter must be active');
select throws_ok(
  $$ select public.create_ticket_on_behalf('00000000-0000-0000-0000-0000000000c1', 'self', pg_temp.input('00000000-0000-0000-0000-00000000c003')) $$,
  'P0001', 'invalid_channel', 'self is not a channel for someone else');
select throws_ok(
  $$ select public.create_ticket_on_behalf('00000000-0000-0000-0000-0000000000c1', 'phone',
       pg_temp.input('00000000-0000-0000-0000-00000000c007') || jsonb_build_object('category_id', (select id from public.categories where name = 'ob-cat-closed'))) $$,
  'P0001', 'invalid_category', 'an admin cannot open a ticket in a closed category');
select throws_ok(
  $$ select public.create_ticket_on_behalf('00000000-0000-0000-0000-0000000000c1', 'phone',
       pg_temp.input('00000000-0000-0000-0000-00000000c008') || jsonb_build_object('branch_id', (select id from public.branches where name = 'ob-branch-closed'))) $$,
  'P0001', 'invalid_branch', 'or on a closed branch');
select throws_ok(
  $$ select public.create_ticket_on_behalf('00000000-0000-0000-0000-0000000000c1', 'phone',
       pg_temp.input('00000000-0000-0000-0000-00000000c009') || jsonb_build_object('equipment_id', (select id from public.equipment where asset_tag = 'OB-RETIRED'))) $$,
  'P0001', 'retired_equipment', 'or on a retired machine');

select lives_ok(
  $$ select public.create_ticket_on_behalf('00000000-0000-0000-0000-0000000000c1', 'walk_in', pg_temp.input('00000000-0000-0000-0000-00000000c004')) $$,
  'an admin opens a ticket for an active reporter');
select results_eq(
  $$ select reporter_id, intake_channel::text, priority::text, branch_id from public.tickets where client_request_id = '00000000-0000-0000-0000-00000000c004' $$,
  $$ values ('00000000-0000-0000-0000-0000000000c1'::uuid, 'walk_in', 'urgent', (select id from public.branches where name = 'ob-branch')) $$,
  'the ticket belongs to the reporter, keeps the channel and takes the reporter''s branch');
select results_eq(
  $$ select actor_id, action::text, detail from public.ticket_events e join public.tickets t on t.id = e.ticket_id
     where t.client_request_id = '00000000-0000-0000-0000-00000000c004' $$,
  $$ values ('00000000-0000-0000-0000-0000000000c4'::uuid, 'created', 'walk_in') $$,
  'the created event names the admin as actor and the channel as detail');
select is(
  (select public.create_ticket_on_behalf('00000000-0000-0000-0000-0000000000c1', 'walk_in', pg_temp.input('00000000-0000-0000-0000-00000000c004'))).id,
  (select id from public.tickets where client_request_id = '00000000-0000-0000-0000-00000000c004'),
  'a retry with the same request id returns the same ticket');
select is((select count(*)::int from public.tickets where client_request_id = '00000000-0000-0000-0000-00000000c004'), 1, 'and creates no second one');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select isnt_empty($$ select 1 from public.tickets where client_request_id = '00000000-0000-0000-0000-00000000c004' $$, 'the reporter sees the ticket');

insert into public.tickets (client_request_id, title, description, category_id, location)
values ('00000000-0000-0000-0000-00000000c005', 'self ticket', 'd', (select id from public.categories where name = 'ob-cat'), 'L');
select results_eq(
  $$ select t.intake_channel::text, e.actor_id, e.detail from public.ticket_events e join public.tickets t on t.id = e.ticket_id
     where t.client_request_id = '00000000-0000-0000-0000-00000000c005' $$,
  $$ values ('self', '00000000-0000-0000-0000-0000000000c1'::uuid, null::text) $$,
  'a reporter''s own ticket is self with the reporter as actor and no detail');
select throws_ok(
  $$ insert into public.tickets (client_request_id, title, description, category_id, location, intake_channel)
     values ('00000000-0000-0000-0000-00000000c006', 'fake', 'd', (select id from public.categories where name = 'ob-cat'), 'L', 'phone') $$,
  '42501', null, 'a client cannot set the channel itself');

select * from finish();
rollback;
