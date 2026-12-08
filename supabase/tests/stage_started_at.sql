begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000008a1', 'st-rep@test.local'),
  ('00000000-0000-0000-0000-0000000008a2', 'st-tech@test.local'),
  ('00000000-0000-0000-0000-0000000008a3', 'st-tech2@test.local'),
  ('00000000-0000-0000-0000-0000000008a4', 'st-admin@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000008a1', 'ST Reporter', 'reporter'),
  ('00000000-0000-0000-0000-0000000008a2', 'ST Tech', 'technician'),
  ('00000000-0000-0000-0000-0000000008a3', 'ST Tech 2', 'technician'),
  ('00000000-0000-0000-0000-0000000008a4', 'ST Admin', 'admin');
insert into public.branches (name) values ('st-b1');
insert into public.categories (name) values ('st-cat');

-- stage_started_at is when the ticket reached its status; created_at is when it was reported
insert into public.tickets (id, client_request_id, title, description, category_id, location, status, reporter_id, assignee_id, branch_id, created_at, stage_started_at)
select v.id, gen_random_uuid(), 'st ' || v.n, 'd', (select id from public.categories where name = 'st-cat'), 'L', v.status::public.ticket_status,
  '00000000-0000-0000-0000-0000000008a1', v.assignee, (select id from public.branches where name = 'st-b1'),
  now() - interval '10 days', now() - v.stage
from (values
  ('50000000-0000-0000-0000-000000000001'::uuid, 1, 'new', null::uuid, interval '10 days'),
  ('50000000-0000-0000-0000-000000000002', 2, 'assigned', '00000000-0000-0000-0000-0000000008a2'::uuid, interval '25 hours'),
  ('50000000-0000-0000-0000-000000000003', 3, 'in_progress', '00000000-0000-0000-0000-0000000008a2', interval '2 days'),
  ('50000000-0000-0000-0000-000000000004', 4, 'in_progress', '00000000-0000-0000-0000-0000000008a2', interval '4 days'),
  ('50000000-0000-0000-0000-000000000005', 5, 'on_hold', '00000000-0000-0000-0000-0000000008a2', interval '10 days'),
  ('50000000-0000-0000-0000-000000000006', 6, 'assigned', '00000000-0000-0000-0000-0000000008a2', interval '5 hours')
) as v(id, n, status, assignee, stage);

select pg_temp.act_as('00000000-0000-0000-0000-0000000008a4');
select is(
  (select (j->>'overdue')::int from jsonb_array_elements(public.ticket_summary(current_date - 30, current_date + 1)->'by_branch') j where j->>'name' = 'st-b1'),
  3,
  'the branch report counts a new ticket a day old, assigned work a day old and a repair 3 days old as overdue, not on_hold'
);

reset role;
update public.tickets set title = 'st edited' where id = '50000000-0000-0000-0000-000000000004';
select is((select stage_started_at from public.tickets where id = '50000000-0000-0000-0000-000000000004'), now() - interval '4 days', 'an edit keeps the stage time');

select pg_temp.act_as('00000000-0000-0000-0000-0000000008a2');
select public.transition_ticket('50000000-0000-0000-0000-000000000006', 'in_progress', 1);
select is((select stage_started_at from public.tickets where id = '50000000-0000-0000-0000-000000000006'), now(), 'a status change restarts the stage time');

select pg_temp.act_as('00000000-0000-0000-0000-0000000008a4');
select public.reassign_ticket('50000000-0000-0000-0000-000000000002', 1, '00000000-0000-0000-0000-0000000008a3', 'busy');
select is((select stage_started_at from public.tickets where id = '50000000-0000-0000-0000-000000000002'), now(), 'a hand-over restarts the stage time');

select pg_temp.act_as('00000000-0000-0000-0000-0000000008a1');
select throws_ok(
  $$ update public.tickets set stage_started_at = now() - interval '9 days' where id = '50000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'a client cannot set the stage time'
);
select throws_ok(
  $$ insert into public.tickets (client_request_id, title, description, category_id, location, stage_started_at)
     values (gen_random_uuid(), 't', 'd', (select id from public.categories where name = 'st-cat'), 'L', now() - interval '9 days') $$,
  '42501', null, 'a client cannot insert a stage time'
);

select * from finish();
rollback;
