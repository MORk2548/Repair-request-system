begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'ca-rep@test.local'),
  ('00000000-0000-0000-0000-0000000000d2', 'ca-tech@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'CA Reporter', 'reporter'),
  ('00000000-0000-0000-0000-0000000000d2', 'CA Tech', 'technician');
insert into public.categories (name) values ('ca-cat');
insert into public.tickets (id, client_request_id, title, description, category_id, location, status, reporter_id, assignee_id, version)
values ('00000000-0000-0000-0000-00000000d0a1', gen_random_uuid(), 'ca ticket', 'd', (select id from public.categories where name = 'ca-cat'), 'L',
  'in_progress', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2', 3);

create function pg_temp.photo(p_kind text, p_n int) returns void language sql as $$
  insert into public.ticket_attachments (ticket_id, file_name, storage_path, kind)
  values ('00000000-0000-0000-0000-00000000d0a1', 'p.jpg', '00000000-0000-0000-0000-00000000d0a1/' || p_kind || p_n || '.jpg', p_kind)
$$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$ select pg_temp.photo('after', 0) $$, '42501', null, 'the reporter cannot add an after-repair photo');
select lives_ok($$ select pg_temp.photo('before', 1) $$, 'the reporter can still add a before photo');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select lives_ok($$ select pg_temp.photo('after', 1), pg_temp.photo('after', 2), pg_temp.photo('after', 3), pg_temp.photo('after', 4), pg_temp.photo('after', 5) $$,
  'the assignee adds five after photos beside the before photo');
select throws_ok($$ select pg_temp.photo('after', 6) $$, 'P0001', 'photo_limit', 'a sixth after photo is refused');

select throws_ok(
  $$ select public.transition_ticket('00000000-0000-0000-0000-00000000d0a1', 'done', 3, null, 'เปลี่ยนสาย', -1) $$,
  'P0001', 'invalid_cost', 'a negative cost is refused');
select lives_ok(
  $$ select public.transition_ticket('00000000-0000-0000-0000-00000000d0a1', 'done', 3, null, 'เปลี่ยนสาย', 1250.5) $$,
  'the assignee finishes with a cost');
select is((select repair_cost from public.tickets where id = '00000000-0000-0000-0000-00000000d0a1'), 1250.50::numeric(12,2), 'the cost is stored');
select is((select kind from public.ticket_attachments where storage_path like '%after1.jpg'), 'after', 'the photo keeps its kind');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select lives_ok(
  $$ select public.transition_ticket('00000000-0000-0000-0000-00000000d0a1', 'in_progress', 4, null, 'ยังไม่หาย') $$,
  'the reporter reopens without a cost argument');
select is((select repair_cost from public.tickets where id = '00000000-0000-0000-0000-00000000d0a1'), 1250.50::numeric(12,2), 'reopening keeps the last cost');

select * from finish();
rollback;
