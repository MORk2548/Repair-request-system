begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create function pg_temp.ticket(p_id uuid) returns public.tickets language sql as $$
  select * from public.tickets where id = p_id
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rep-a@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'tech-1@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'tech-2@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'admin@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-00000000000a', 'Reporter A', 'reporter'),
  ('00000000-0000-0000-0000-00000000000c', 'Tech 1', 'technician'),
  ('00000000-0000-0000-0000-00000000000d', 'Tech 2', 'technician'),
  ('00000000-0000-0000-0000-00000000000e', 'Admin', 'admin');
insert into public.categories (name) values ('hold-cat');
insert into public.equipment (asset_tag, name, status) values ('TEST-EQ-HOLD', 'Pump', 'under_repair'), ('TEST-EQ-CANCEL', 'Fan', 'under_repair');

insert into public.tickets (id, client_request_id, title, description, category_id, equipment_id, location, status, reporter_id, assignee_id)
select v.id, gen_random_uuid(), 'Hold ticket', 'd', (select id from public.categories where name = 'hold-cat'),
  (select id from public.equipment where asset_tag = v.tag), 'Room 1', v.status::public.ticket_status,
  '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c'
from (values
  ('50000000-0000-0000-0000-000000000001'::uuid, 'in_progress', 'TEST-EQ-HOLD'),
  ('50000000-0000-0000-0000-000000000002', 'assigned', null),
  ('50000000-0000-0000-0000-000000000003', 'in_progress', 'TEST-EQ-CANCEL')
) as v(id, status, tag);

-- pausing for parts
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.transition_ticket('50000000-0000-0000-0000-000000000001', 'on_hold', 1) $$, 'P0001', 'reason_required', 'pausing needs what the work waits for');
select is((public.transition_ticket('50000000-0000-0000-0000-000000000001', 'on_hold', 1, null, '  compressor  ')).status::text, 'on_hold', 'the assignee pauses the repair');
reset role;
select is(
  (select array[from_status::text, to_status::text, detail] from public.ticket_events where ticket_id = '50000000-0000-0000-0000-000000000001' and to_status = 'on_hold'),
  array['in_progress', 'on_hold', 'compressor'],
  'the event keeps the trimmed reason'
);
select is((select status::text from public.equipment where asset_tag = 'TEST-EQ-HOLD'), 'under_repair', 'equipment waiting for parts stays under repair');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.transition_ticket('50000000-0000-0000-0000-000000000001', 'in_progress', 2) $$, 'P0001', 'forbidden_transition', 'the reporter cannot resume it');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is((public.reassign_ticket('50000000-0000-0000-0000-000000000001', 2, '00000000-0000-0000-0000-00000000000d', 'Tech 1 is away')).assignee_id,
  '00000000-0000-0000-0000-00000000000d'::uuid, 'an admin hands a paused ticket to another technician');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select lives_ok($$ select public.transition_ticket('50000000-0000-0000-0000-000000000001', 'in_progress', 3) $$, 'the new assignee starts it again');
select is((public.transition_ticket('50000000-0000-0000-0000-000000000001', 'on_hold', 4, null, 'still waiting')).status::text, 'on_hold', 'and pauses it again');
select is((public.transition_ticket('50000000-0000-0000-0000-000000000001', 'in_progress', 5)).status::text, 'in_progress', 'and resumes it');

-- returning to the queue
reset role;
delete from vault.secrets where name in ('notify_function_url', 'notify_webhook_secret');
select vault.create_secret('http://kong:8000/functions/v1/notify-ticket-event', 'notify_function_url');
select vault.create_secret('test-secret', 'notify_webhook_secret');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ select public.transition_ticket('50000000-0000-0000-0000-000000000002', 'new', 1, null, 'not mine') $$, 'P0001', 'forbidden_transition', 'another technician cannot return it');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.transition_ticket('50000000-0000-0000-0000-000000000002', 'new', 1) $$, 'P0001', 'reason_required', 'returning needs a reason');
select is(
  (select array[t.status::text, coalesce(t.assignee_id::text, '-')] from public.transition_ticket('50000000-0000-0000-0000-000000000002', 'new', 1, null, 'needs an electrician') t),
  array['new', '-'],
  'the assignee returns it to the queue and is cleared from it'
);
select is((select count(*)::int from public.tickets where id = '50000000-0000-0000-0000-000000000002'), 1, 'and still sees it in the queue');
reset role;
select is(
  (select pg_catalog.convert_from(body, 'UTF8')::jsonb ->> 'assignee_id' from net.http_request_queue
   where pg_catalog.convert_from(body, 'UTF8')::jsonb ->> 'ticket_id' = '50000000-0000-0000-0000-000000000002'
   order by id desc limit 1),
  '00000000-0000-0000-0000-00000000000c',
  'the return notification still names the technician who held the ticket'
);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');

-- cancelling during a repair
select throws_ok($$ select public.transition_ticket('50000000-0000-0000-0000-000000000003', 'cancelled', 1) $$, 'P0001', 'forbidden_transition', 'a technician cannot cancel a repair');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is((public.transition_ticket('50000000-0000-0000-0000-000000000003', 'cancelled', 1)).status::text, 'cancelled', 'an admin cancels a ticket in progress');
reset role;
select is((select status::text from public.equipment where asset_tag = 'TEST-EQ-CANCEL'), 'active', 'and its equipment is active again');

select * from finish();
rollback;
