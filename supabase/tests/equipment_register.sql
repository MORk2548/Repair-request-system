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
  ('00000000-0000-0000-0000-0000000001a1', 'er-rep@test.local'),
  ('00000000-0000-0000-0000-0000000001a2', 'er-tech@test.local'),
  ('00000000-0000-0000-0000-0000000001a3', 'er-admin@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000001a1', 'ER Reporter', 'reporter'),
  ('00000000-0000-0000-0000-0000000001a2', 'ER Tech', 'technician'),
  ('00000000-0000-0000-0000-0000000001a3', 'ER Admin', 'admin');

select isnt_empty($$ select 1 from public.equipment_types where name = 'Notebook' $$, 'the starting equipment types exist');

select pg_temp.act_as('00000000-0000-0000-0000-0000000001a2');
select lives_ok(
  $$ insert into public.equipment (asset_tag, name, serial_no, type_id) values ('', 'er pc', 'ER-SN-1', (select id from public.equipment_types where name = 'Notebook')) $$,
  'a technician registers equipment without an asset tag');
select matches((select asset_tag from public.equipment where serial_no = 'ER-SN-1'), '^AST-[0-9]{5,}$', 'the asset tag is issued automatically');
select throws_ok(
  $$ insert into public.equipment (asset_tag, name, serial_no) values ('', 'er pc 2', ' er-sn-1 ') $$,
  '23505', null, 'serial numbers are unique ignoring case and spaces');
select lives_ok(
  $$ update public.equipment set install_location = 'ห้อง 5', user_name = 'คุณเอ', note = 'ย้ายแล้ว' where serial_no = 'ER-SN-1' $$,
  'a technician updates where it is and who holds it');
select throws_ok(
  $$ update public.equipment set brand = 'Dell' where serial_no = 'ER-SN-1' $$,
  'P0001', 'forbidden', 'a technician cannot change other columns');
select throws_ok(
  $$ update public.equipment set status = 'retired' where serial_no = 'ER-SN-1' $$,
  'P0001', 'forbidden', 'nor the status');

select pg_temp.act_as('00000000-0000-0000-0000-0000000001a1');
select throws_ok($$ insert into public.equipment (asset_tag, name) values ('', 'by reporter') $$, '42501', null, 'a reporter cannot register equipment');

select pg_temp.act_as('00000000-0000-0000-0000-0000000001a3');
select lives_ok(
  $$ update public.equipment set brand = 'Dell', purchase_date = '2025-01-15', warranty_expires_on = '2028-01-15', status = 'defect' where serial_no = 'ER-SN-1' $$,
  'an admin edits every column and marks it defect');
select is((select status::text from public.equipment where serial_no = 'ER-SN-1'), 'defect', 'defect is a status');

reset role;
insert into public.categories (name) values ('er-cat');
insert into public.tickets (client_request_id, title, description, category_id, location, status, reporter_id, assignee_id, equipment_id, repair_cost)
values
  (gen_random_uuid(), 'er t1', 'd', (select id from public.categories where name = 'er-cat'), 'L', 'in_progress',
    '00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a2', (select id from public.equipment where serial_no = 'ER-SN-1'), null),
  (gen_random_uuid(), 'er t2', 'd', (select id from public.categories where name = 'er-cat'), 'L', 'closed',
    '00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a2', (select id from public.equipment where serial_no = 'ER-SN-1'), 300);
select public.sync_equipment_status((select id from public.equipment where serial_no = 'ER-SN-1'));
select pg_temp.act_as('00000000-0000-0000-0000-0000000001a3');
select is((select status::text from public.equipment where serial_no = 'ER-SN-1'), 'defect', 'a defect status is not changed by ticket sync');

create function pg_temp.history() returns jsonb language sql as $$
  select public.equipment_history((select id from public.equipment where serial_no = 'ER-SN-1'))
$$;
select is(jsonb_array_length(pg_temp.history()->'tickets'), 2, 'the history lists every ticket of the equipment');
select is((pg_temp.history()->>'total_cost')::numeric, 300::numeric, 'and the total cost');

select pg_temp.act_as('00000000-0000-0000-0000-0000000001a1');
select throws_ok($$ select pg_temp.history() $$, 'P0001', 'forbidden', 'a reporter cannot read equipment history');

select * from finish();
rollback;
