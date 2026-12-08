begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000004a1', 'in-tech@test.local'),
  ('00000000-0000-0000-0000-0000000004a2', 'in-tech2@test.local'),
  ('00000000-0000-0000-0000-0000000004a3', 'in-admin@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000004a1', 'IN Tech', 'technician'),
  ('00000000-0000-0000-0000-0000000004a2', 'IN Tech 2', 'technician'),
  ('00000000-0000-0000-0000-0000000004a3', 'IN Admin', 'admin');
insert into public.branches (name) values ('in-branch');
insert into public.equipment (asset_tag, name, install_location, branch_id) values ('IN-EQ-1', 'in pc', 'ห้อง 7', (select id from public.branches where name = 'in-branch'));
insert into public.check_types (name, items) values ('in-check', array['ข้อหนึ่ง', 'ข้อสอง']);
insert into public.categories (name) values ('in-cat');
insert into public.categories (name, is_active) values ('in-cat-closed', false);
-- a daily plan started 20 days ago, so yesterday and today are rounds
insert into public.maintenance_plans (equipment_id, check_type_id, assignee_id, unit, every, start_date)
values ((select id from public.equipment where asset_tag = 'IN-EQ-1'), (select id from public.check_types where name = 'in-check'),
  '00000000-0000-0000-0000-0000000004a1', 'day', 1, (now() at time zone 'Asia/Bangkok')::date - 20);

create function pg_temp.plan_id() returns int language sql as $$ select id from public.maintenance_plans where check_type_id = (select id from public.check_types where name = 'in-check') $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Asia/Bangkok')::date $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000004a2');
select throws_ok($$ select public.record_inspection(pg_temp.plan_id(), pg_temp.today(), array[true, true], null, null) $$,
  'P0001', 'forbidden', 'another technician cannot record this plan');

select pg_temp.act_as('00000000-0000-0000-0000-0000000004a1');
select throws_ok($$ select public.record_inspection(pg_temp.plan_id(), pg_temp.today() - 30, array[true, true], null, null) $$,
  'P0001', 'invalid_due_date', 'a day before the plan starts is not a round');
select throws_ok($$ select public.record_inspection(pg_temp.plan_id(), pg_temp.today() + 8, array[true, true], null, null) $$,
  'P0001', 'too_early', 'more than 7 days early is refused');
select throws_ok($$ select public.record_inspection(pg_temp.plan_id(), pg_temp.today(), array[true], null, null) $$,
  'P0001', 'incomplete_results', 'every item needs a result');
select lives_ok($$ select public.record_inspection(pg_temp.plan_id(), pg_temp.today() + 7, array[true, true], 'ok', null) $$,
  'seven days early is allowed');
select is((select result::text from public.inspections where plan_id = pg_temp.plan_id() and due_date = pg_temp.today() + 7), 'pass', 'all items ok is a pass');
select throws_ok($$ select public.record_inspection(pg_temp.plan_id(), pg_temp.today() + 7, array[true, true], null, null) $$,
  'P0001', 'already_recorded', 'a round is recorded once');

create temp table rec as
select public.record_inspection(pg_temp.plan_id(), pg_temp.today() - 1, array[true, false], 'พัดลมเสีย',
  jsonb_build_object('title', 'พัดลมเครื่องเสีย', 'category_id', (select id from public.categories where name = 'in-cat'))) as r;
select is((select r->>'result' from rec), 'fail', 'a failed item makes a fail');
select results_eq(
  $$ select t.title, t.equipment_id, t.location, t.branch_id, t.reporter_id, t.description
     from public.tickets t where t.id = (select (r->>'ticket_id')::uuid from rec) $$,
  $$ values ('พัดลมเครื่องเสีย', (select id from public.equipment where asset_tag = 'IN-EQ-1'), 'ห้อง 7',
       (select id from public.branches where name = 'in-branch'), '00000000-0000-0000-0000-0000000004a1'::uuid,
       'ผลตรวจ PM in-check รอบ ' || to_char(pg_temp.today() - 1, 'YYYY-MM-DD') || E' ไม่ผ่าน:\n- ข้อสอง\n\nหมายเหตุ: พัดลมเสีย') $$,
  'a fail can open a ticket for the equipment listing the failed items');
select is((select ticket_id from public.inspections where plan_id = pg_temp.plan_id() and due_date = pg_temp.today() - 1), (select (r->>'ticket_id')::uuid from rec),
  'the inspection links the ticket');
select is((select results from public.inspections where plan_id = pg_temp.plan_id() and due_date = pg_temp.today() - 1),
  '[{"item": "ข้อหนึ่ง", "ok": true}, {"item": "ข้อสอง", "ok": false}]'::jsonb, 'the results keep each item');
select throws_ok($$ insert into public.inspections (plan_id, due_date, results, result) values (pg_temp.plan_id(), pg_temp.today() - 2, '[]', 'pass') $$,
  '42501', null, 'clients cannot insert inspections directly');

select pg_temp.act_as('00000000-0000-0000-0000-0000000004a2');
select is_empty($$ select 1 from public.inspections where plan_id = pg_temp.plan_id() $$, 'another technician does not see them');

select pg_temp.act_as('00000000-0000-0000-0000-0000000004a1');
select throws_ok($$ select public.record_inspection(pg_temp.plan_id(), pg_temp.today() - 2, array[true, false], null,
    jsonb_build_object('title', 'พัดลมเสียอีกเครื่อง', 'category_id', (select id from public.categories where name = 'in-cat-closed'))) $$,
  'P0001', 'invalid_category', 'a failed round cannot open a ticket in a closed category');
select is_empty($$ select 1 from public.inspections where plan_id = pg_temp.plan_id() and due_date = pg_temp.today() - 2 $$,
  'and records nothing');

reset role;
update public.maintenance_plans set is_active = false where id = pg_temp.plan_id();
select pg_temp.act_as('00000000-0000-0000-0000-0000000004a1');
select throws_ok($$ select public.record_inspection(pg_temp.plan_id(), pg_temp.today() - 2, array[true, true], null, null) $$,
  'P0001', 'plan_inactive', 'a paused plan takes no new rounds');

select * from finish();
rollback;
