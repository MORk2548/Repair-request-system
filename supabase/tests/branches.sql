begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into public.branches (name) values ('br-test-main'), ('br-test-empty');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'br-rep@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'br-admin@test.local');
insert into public.profiles (id, display_name, role, branch_id) values
  ('00000000-0000-0000-0000-0000000000b1', 'Br Reporter', 'reporter', (select id from public.branches where name = 'br-test-main')),
  ('00000000-0000-0000-0000-0000000000b2', 'Br Admin', 'admin', null);
insert into public.categories (name) values ('br-cat');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');

select isnt_empty($$ select 1 from public.branches where name = 'br-test-main' $$, 'a reporter reads branches');

insert into public.tickets (client_request_id, title, description, category_id, location)
values ('00000000-0000-0000-0000-00000000b001', 'br ticket default', 'd', (select id from public.categories where name = 'br-cat'), 'L');
select is(
  (select branch_id from public.tickets where client_request_id = '00000000-0000-0000-0000-00000000b001'),
  (select id from public.branches where name = 'br-test-main'),
  'a ticket without a branch takes the reporter''s branch');

insert into public.tickets (client_request_id, title, description, category_id, location, branch_id)
values ('00000000-0000-0000-0000-00000000b002', 'br ticket chosen', 'd', (select id from public.categories where name = 'br-cat'), 'L',
  (select id from public.branches where name = 'br-test-empty'));
select is(
  (select branch_id from public.tickets where client_request_id = '00000000-0000-0000-0000-00000000b002'),
  (select id from public.branches where name = 'br-test-empty'),
  'a chosen branch is kept');

select throws_ok($$ insert into public.branches (name) values ('br-by-reporter') $$, '42501', null, 'a reporter cannot add a branch');
update public.branches set is_active = false where name = 'br-test-empty';
select is((select is_active from public.branches where name = 'br-test-empty'), true, 'a reporter cannot change a branch');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');

select lives_ok($$ insert into public.branches (name) values ('br-by-admin') $$, 'an admin adds a branch');
select throws_ok($$ insert into public.branches (name) values ('  BR-BY-ADMIN ') $$, '23505', null, 'branch names are unique ignoring case and spaces');
select throws_ok(
  $$ update public.branches set is_active = false where name = 'br-test-main' $$,
  'P0001', 'branch_in_use', 'a branch with active users cannot be closed');
select lives_ok($$ update public.branches set is_active = false where name = 'br-test-empty' $$, 'an admin closes an unused branch');
select is((select is_active from public.branches where name = 'br-test-empty'), false, 'the closed branch is inactive');

select * from finish();
rollback;
