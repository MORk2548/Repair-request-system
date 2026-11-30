begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'sec-admin@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'sec-tech@test.local'),
  ('00000000-0000-0000-0000-0000000000b3', 'sec-rep@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000000b1', 'Admin', 'admin'),
  ('00000000-0000-0000-0000-0000000000b2', 'Tech', 'technician'),
  ('00000000-0000-0000-0000-0000000000b3', 'Rep', 'reporter');
insert into public.categories (name) values ('sec-test-category');
insert into public.tickets (id, client_request_id, title, description, category_id, location, reporter_id)
select v.id, gen_random_uuid(), v.title, 'description', (select id from public.categories where name = 'sec-test-category'), 'A',
  '00000000-0000-0000-0000-0000000000b3'
from (values
  ('10000000-0000-0000-0000-0000000000e1'::uuid, 'to be deleted'),
  ('10000000-0000-0000-0000-0000000000e2'::uuid, 'photos')
) v(id, title);

-- L-4: deleting a ticket leaves a trace that outlives its events
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select public.delete_ticket('10000000-0000-0000-0000-0000000000e1');
select results_eq(
  $$select actor_id, action, target_id, detail->>'title', detail->>'status', detail->>'reporter_id'
    from public.admin_audit_log where target_id = '10000000-0000-0000-0000-0000000000e1'$$,
  $$values ('00000000-0000-0000-0000-0000000000b1'::uuid, 'ticket.delete', '10000000-0000-0000-0000-0000000000e1',
    'to be deleted', 'new', '00000000-0000-0000-0000-0000000000b3')$$,
  'deleting a ticket records who deleted which ticket');
select ok((select detail->>'ticket_no' from public.admin_audit_log where target_id = '10000000-0000-0000-0000-0000000000e1') like 'RQ-%',
  'the record keeps the ticket number');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select is((select count(*) from public.admin_audit_log), 0::bigint, 'a technician reads no audit rows');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b3');
select is((select count(*) from public.admin_audit_log), 0::bigint, 'a reporter reads no audit rows');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$insert into public.admin_audit_log (actor_id, action, target_id) values (auth.uid(), 'user.update', 'x')$$,
  '42501', null, 'even an admin cannot write audit rows directly');
select throws_ok($$delete from public.admin_audit_log$$, '42501', null, 'even an admin cannot delete audit rows');

-- L-3: a ticket's photo folder holds at most 12 files, attached or not
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b3');
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id)
  select 'ticket-photos', '10000000-0000-0000-0000-0000000000e2/' || i || '.png', auth.uid()::text from generate_series(1, 12) i$$,
  'twelve files fit in a ticket''s folder');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id)
  values ('ticket-photos', '10000000-0000-0000-0000-0000000000e2/13.png', auth.uid()::text)$$,
  '42501', null, 'the thirteenth file is refused');

select * from finish();
rollback;
