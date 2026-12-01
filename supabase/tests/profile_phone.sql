begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rep-a@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'tech-1@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'admin@test.local');
insert into public.profiles (id, display_name, role, phone) values
  ('00000000-0000-0000-0000-00000000000a', 'Reporter A', 'reporter', null),
  ('00000000-0000-0000-0000-00000000000c', 'Tech 1', 'technician', null),
  ('00000000-0000-0000-0000-00000000000e', 'Admin', 'admin', '02-111-2222');
insert into public.categories (name) values ('phone-cat');
insert into public.tickets (id, client_request_id, title, description, category_id, location, reporter_id, assignee_id, status)
values ('40000000-0000-0000-0000-000000000001', gen_random_uuid(), 'Phone ticket', 'd', (select id from public.categories where name = 'phone-cat'),
  'Room 1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c', 'assigned');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.profiles set display_name = 'Reporter A2', phone = '081-234 5678' where id = '00000000-0000-0000-0000-00000000000a';
reset role;
select is(
  (select array[display_name, phone] from public.profiles where id = '00000000-0000-0000-0000-00000000000a'),
  array['Reporter A2', '081-234 5678'],
  'a user changes their own name and phone'
);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ update public.profiles set phone = 'call me' where id = '00000000-0000-0000-0000-00000000000a' $$, '23514', null, 'a phone with letters is refused');
select throws_ok($$ update public.profiles set display_name = '   ' where id = '00000000-0000-0000-0000-00000000000a' $$, '23514', null, 'a blank name is refused');
select throws_ok($$ update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000a' $$, '42501', null, 'a user cannot change their own role');
select throws_ok($$ update public.profiles set is_active = false where id = '00000000-0000-0000-0000-00000000000a' $$, '42501', null, 'or whether they are active');
update public.profiles set display_name = 'Hijacked' where id = '00000000-0000-0000-0000-00000000000c';
reset role;
select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-00000000000c'), 'Tech 1', 'another user''s row is untouched');

insert into public.ticket_comments (ticket_id, author_id, body)
values ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000e', 'admin note');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is((select phone from public.ticket_people('40000000-0000-0000-0000-000000000001') where id = '00000000-0000-0000-0000-00000000000a'), '081-234 5678', 'the technician on the ticket reads the reporter''s phone');
select is((select phone from public.ticket_people('40000000-0000-0000-0000-000000000001') where id = '00000000-0000-0000-0000-00000000000e'), null, 'but not the phone of an admin who only commented');
reset role;
select ok(not has_column_privilege('anon', 'public.profiles', 'phone', 'select'), 'anon cannot read phones');

select * from finish();
rollback;
