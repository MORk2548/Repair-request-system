begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000002a1', 'ie-tech@test.local'),
  ('00000000-0000-0000-0000-0000000002a2', 'ie-admin@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000002a1', 'IE Tech', 'technician'),
  ('00000000-0000-0000-0000-0000000002a2', 'IE Admin', 'admin');
insert into public.branches (name) values ('ie-branch');
insert into public.branches (name, is_active) values ('ie-closed-branch', false);
insert into public.departments (name, is_active) values ('ie-closed-dept', false);
insert into public.equipment_types (name, is_active) values ('ie-closed-type', false);
insert into public.equipment (asset_tag, name, serial_no, type_id) values
  ('IE-OLD-1', 'ie existing', 'IE-SN-OLD', null),
  ('IE-OLD-2', 'ie no serial', null, (select id from public.equipment_types where name = 'Monitor'));

create function pg_temp.rows() returns jsonb language sql as $$ select '[
  {"line": 2, "asset_tag": "", "name": "ie new 1", "type_name": "notebook", "serial_no": "IE-SN-1", "branch_name": "IE-BRANCH", "purchase_date": "2025-01-15"},
  {"line": 3, "asset_tag": "", "name": "ie dup serial", "type_name": "Notebook", "serial_no": "ie-sn-old"},
  {"line": 4, "asset_tag": "", "name": "ie no serial", "type_name": "Monitor", "serial_no": null},
  {"line": 5, "asset_tag": "", "name": "ie bad type", "type_name": "Toaster"},
  {"line": 6, "asset_tag": "IE-OLD-1", "name": "ie dup tag", "type_name": "Notebook"},
  {"line": 7, "asset_tag": "", "name": "ie dup in file", "type_name": "Notebook", "serial_no": "IE-SN-1"},
  {"line": 8, "asset_tag": "", "name": "ie bad branch", "type_name": "Notebook", "branch_name": "nowhere"},
  {"line": 9, "asset_tag": "", "name": "ie closed branch", "type_name": "Notebook", "branch_name": "ie-closed-branch"},
  {"line": 10, "asset_tag": "", "name": "ie closed dept", "type_name": "Notebook", "department_name": "ie-closed-dept"},
  {"line": 11, "asset_tag": "", "name": "ie closed type", "type_name": "ie-closed-type"}
]'::jsonb $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000002a1');
select throws_ok($$ select public.import_equipment(pg_temp.rows()) $$, 'P0001', 'forbidden', 'only an admin imports');

select pg_temp.act_as('00000000-0000-0000-0000-0000000002a2');
create temp table result as select public.import_equipment(pg_temp.rows()) as r;
select is((select (r->>'inserted')::int from result), 1, 'one row is new');
select is(
  (select r->'skipped' from result),
  '[{"line": 3, "reason": "duplicate_serial"}, {"line": 4, "reason": "duplicate_name_type"}, {"line": 5, "reason": "unknown_type"},
    {"line": 6, "reason": "duplicate_tag"}, {"line": 7, "reason": "duplicate_serial"}, {"line": 8, "reason": "unknown_branch"},
    {"line": 9, "reason": "inactive_branch"}, {"line": 10, "reason": "inactive_department"}, {"line": 11, "reason": "inactive_type"}]'::jsonb,
  'every other row is skipped with its line and reason, closed branches, departments and types included');
select results_eq(
  $$ select t.name, b.name, e.purchase_date from public.equipment e join public.equipment_types t on t.id = e.type_id
     left join public.branches b on b.id = e.branch_id where e.serial_no = 'IE-SN-1' $$,
  $$ values ('Notebook', 'ie-branch', '2025-01-15'::date) $$,
  'names are matched ignoring case and the row is stored with its dates');
select matches((select asset_tag from public.equipment where serial_no = 'IE-SN-1'), '^AST-', 'a blank tag gets an AST tag');
select is((select (public.import_equipment(pg_temp.rows())->>'inserted')::int), 0, 'importing the same file again adds nothing');
select is((select count(*)::int from public.equipment where name like 'ie %'), 3, 'only the one new row was added');

select * from finish();
rollback;
