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
  ('00000000-0000-0000-0000-0000000000f1', 'deq-admin@test.local'),
  ('00000000-0000-0000-0000-0000000000f2', 'deq-tech@test.local');
insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Admin', 'admin', true),
  ('00000000-0000-0000-0000-0000000000f2', 'Tech', 'technician', true);
insert into public.categories (name) values ('deq-test-category');
insert into public.equipment (asset_tag, name) values ('DEQ-FREE', 'free'), ('DEQ-TICKET', 'ticket'), ('DEQ-PLAN', 'plan');
insert into public.tickets (client_request_id, title, description, category_id, equipment_id, location, reporter_id)
values (gen_random_uuid(), 'title', 'description', (select id from public.categories where name = 'deq-test-category'),
  (select id from public.equipment where asset_tag = 'DEQ-TICKET'), 'A', '00000000-0000-0000-0000-0000000000f1');
insert into public.maintenance_plans (equipment_id, check_type_id, assignee_id, unit, every, start_date)
values ((select id from public.equipment where asset_tag = 'DEQ-PLAN'), (select min(id) from public.check_types),
  '00000000-0000-0000-0000-0000000000f2', 'month', 1, current_date);

create temp table ids on commit drop as select asset_tag, id from public.equipment where asset_tag like 'DEQ-%';
grant select on ids to authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select throws_ok($$select public.delete_equipment((select id from ids where asset_tag = 'DEQ-FREE'))$$,
  'P0001', 'forbidden', 'a technician cannot delete equipment');
select throws_ok($$delete from public.equipment where asset_tag = 'DEQ-FREE'$$, '42501', null, 'clients have no direct delete');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select throws_ok($$select public.delete_equipment((select id from ids where asset_tag = 'DEQ-TICKET'))$$,
  'P0001', 'equipment_in_use', 'equipment with a ticket keeps its history');
select throws_ok($$select public.delete_equipment((select id from ids where asset_tag = 'DEQ-PLAN'))$$,
  'P0001', 'equipment_in_use', 'equipment with a PM plan keeps its history');
select lives_ok($$select public.delete_equipment((select id from ids where asset_tag = 'DEQ-FREE'))$$, 'an admin deletes unused equipment');
select throws_ok($$select public.delete_equipment((select id from ids where asset_tag = 'DEQ-FREE'))$$,
  'P0001', 'not_found', 'deleting it again is not_found');

reset role;
select is((select count(*) from public.equipment where asset_tag = 'DEQ-FREE'), 0::bigint, 'the row is gone');
select results_eq(
  $$select action, actor_id, detail->>'asset_tag' from public.admin_audit_log where target_id = (select id::text from ids where asset_tag = 'DEQ-FREE')$$,
  $$values ('equipment.delete', '00000000-0000-0000-0000-0000000000f1'::uuid, 'DEQ-FREE')$$,
  'the delete is in the audit log');

select * from finish();
rollback;
