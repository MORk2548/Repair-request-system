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
  ('00000000-0000-0000-0000-0000000007a1', 'rx-rep@test.local'),
  ('00000000-0000-0000-0000-0000000007a2', 'rx-tech@test.local'),
  ('00000000-0000-0000-0000-0000000007a3', 'rx-admin@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000007a1', 'RX Reporter', 'reporter'),
  ('00000000-0000-0000-0000-0000000007a2', 'RX Tech', 'technician'),
  ('00000000-0000-0000-0000-0000000007a3', 'RX Admin', 'admin');
insert into public.branches (name) values ('rx-b1'), ('rx-b2');
insert into public.categories (name) values ('rx-cat');
insert into public.equipment (asset_tag, name, branch_id) values ('RX-EQ-1', 'rx pc', (select id from public.branches where name = 'rx-b1'));
insert into public.check_types (name, items) values ('rx-check', array['a']);

-- 2092 keeps these rows apart from everything else
insert into public.tickets (client_request_id, title, description, category_id, location, status, reporter_id, branch_id, equipment_id, repair_cost, created_at)
select gen_random_uuid(), 'rx ' || v.n, 'd', (select id from public.categories where name = 'rx-cat'), 'L', v.status::public.ticket_status,
  '00000000-0000-0000-0000-0000000007a1', (select id from public.branches where name = v.branch), v.eq, v.cost, '2092-03-10 03:00+00'
from (values
  (1, 'closed', 'rx-b1', (select id from public.equipment where asset_tag = 'RX-EQ-1'), 500.00),
  (2, 'new', 'rx-b1', (select id from public.equipment where asset_tag = 'RX-EQ-1'), null),
  (3, 'cancelled', 'rx-b1', (select id from public.equipment where asset_tag = 'RX-EQ-1'), 100.00),
  (4, 'in_progress', 'rx-b2', null, null)
) as v(n, status, branch, eq, cost);

-- weekly from 2092-03-01: rounds 1, 8, 15; 1 inspected on time (pass), 8 inspected late (fail), 15 pending
insert into public.maintenance_plans (equipment_id, check_type_id, assignee_id, unit, every, start_date)
values ((select id from public.equipment where asset_tag = 'RX-EQ-1'), (select id from public.check_types where name = 'rx-check'),
  '00000000-0000-0000-0000-0000000007a2', 'week', 1, '2092-03-01');
insert into public.inspections (plan_id, due_date, results, result, inspected_by, inspected_at)
select p.id, v.due::date, '[]', v.result::public.inspection_result, '00000000-0000-0000-0000-0000000007a2', v.at::timestamptz
from public.maintenance_plans p, (values ('2092-03-01', 'pass', '2092-03-01 10:00+07'), ('2092-03-08', 'fail', '2092-03-10 10:00+07')) as v(due, result, at)
where p.check_type_id = (select id from public.check_types where name = 'rx-check');

select pg_temp.act_as('00000000-0000-0000-0000-0000000007a2');
select throws_ok($$ select public.pm_report('2092-03-01', '2092-03-31') $$, 'P0001', 'forbidden', 'only admins read the PM report');

select pg_temp.act_as('00000000-0000-0000-0000-0000000007a3');
create function pg_temp.s(p_branch int default null) returns jsonb language sql as $$ select public.ticket_summary('2092-03-01', '2092-03-31', p_branch) $$;
select is((pg_temp.s()->>'total')::int, 4, 'all branches');
select is((pg_temp.s((select id from public.branches where name = 'rx-b2'))->>'total')::int, 1, 'one branch');
select is((pg_temp.s()->>'total_cost')::numeric, 500.00, 'the total cost leaves out cancelled tickets');
select is(
  (select b from jsonb_array_elements(pg_temp.s()->'by_branch') b where b->>'name' = 'rx-b1'),
  '{"branch_id": null, "name": "rx-b1", "count": 3, "open": 1, "overdue": 0, "cost": 500.00}'::jsonb - 'branch_id'
    || jsonb_build_object('branch_id', (select id from public.branches where name = 'rx-b1')),
  'per branch: count, open, overdue (none: the new ticket is not a day old yet) and cost');
select is(jsonb_array_length(public.ticket_rows('2092-03-01', '2092-03-31', null)), 4, 'the detail rows of the range');
select is((public.ticket_rows('2092-03-01', '2092-03-31', null)->0->>'category'), 'rx-cat', 'rows carry names, not ids');

create function pg_temp.pm() returns jsonb language sql as $$ select public.pm_report('2092-03-01', '2092-03-31', '2092-03-12') $$;
select is(
  (select jsonb_agg(jsonb_build_array(r->>'due_date', r->>'status', r->>'result', r->>'on_time') order by r->>'due_date')
   from jsonb_array_elements(pg_temp.pm()) r where r->>'check_type' = 'rx-check'),
  '[["2092-03-01", "done", "pass", "true"], ["2092-03-08", "done", "fail", "false"]]'::jsonb,
  'rounds up to today only; future rounds cannot be late yet');
select throws_ok($$ select public.pm_report('2091-01-01', '2092-03-31') $$, 'P0001', 'invalid_range', 'at most 366 days');
select throws_ok($$ select public.ticket_summary('2092-03-31', '2092-03-01', null) $$, 'P0001', 'invalid_range', 'from after to');

create function pg_temp.eq() returns jsonb language sql as $$
  select e from jsonb_array_elements(public.equipment_report('2092-03-01', '2092-03-31', null)) e where e->>'asset_tag' = 'RX-EQ-1'
$$;
select is((pg_temp.eq()->>'repairs')::int, 2, 'equipment repairs leave out cancelled tickets');
select is((pg_temp.eq()->>'cost')::numeric, 500.00, 'and their cost');
select is((pg_temp.eq()->>'pm_pass')::int, 1, 'PM passes in range');
select is((pg_temp.eq()->>'pm_fail')::int, 1, 'PM fails in range');

select * from finish();
rollback;
