begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'new-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'new-b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'gone-c@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'boss-d@test.local');
insert into public.profiles (id, display_name, role, is_active, username) values
  ('00000000-0000-0000-0000-00000000000a', 'New A', 'reporter', true, null),
  ('00000000-0000-0000-0000-00000000000b', 'New B', 'reporter', true, null),
  ('00000000-0000-0000-0000-00000000000c', 'Gone C', 'reporter', false, 'gone.c'),
  ('00000000-0000-0000-0000-00000000000d', 'Boss D', 'admin', true, 'boss.d');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.complete_profile('New_A', '081-111 2222') $$, 'an invited user sets their username and phone');
reset role;
select is(
  (select array[username, phone] from public.profiles where id = '00000000-0000-0000-0000-00000000000a'),
  array['New_A', '081-111 2222'],
  'both are stored, the username as typed'
);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.complete_profile('new_a', '081-333 4444') $$, 'sending the same username again, in any case, succeeds, so a form can retry');
reset role;
select is(
  (select username from public.profiles where id = '00000000-0000-0000-0000-00000000000a'),
  'New_A',
  'but the stored username keeps its case: only an admin changes it'
);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.complete_profile('other_a', '081-333 4444') $$, 'P0001', 'username_set', 'but a different one cannot replace it');
select throws_ok($$ update public.profiles set username = 'sneaky' where id = '00000000-0000-0000-0000-00000000000a' $$, '42501', null, 'nor can a direct update');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.complete_profile('NEW_A', '081-555 6666') $$, 'P0001', 'username_taken', 'a username already in use is refused, whatever its case');
select throws_ok($$ select public.complete_profile('สมชาย', '081-555 6666') $$, '23514', null, 'Thai letters are refused');
select throws_ok($$ select public.complete_profile('ab', '081-555 6666') $$, '23514', null, 'fewer than 3 characters is refused');
select throws_ok($$ select public.complete_profile('new_b', 'call me') $$, '23514', null, 'a phone with letters is refused');
select lives_ok($$ select public.complete_profile('New.B', '081-555 6666') $$, 'upper case is allowed');

reset role;
set local role anon;
select is(public.login_email('new_a'), 'new-a@test.local', 'anyone may turn a username into an email');
select is(public.login_email(' NEW_a '), 'new-a@test.local', 'in any case');
select is(public.login_email('new.b'), 'new-b@test.local', 'also for a username stored with capitals');
select is(public.login_email('gone.c'), null, 'but not of a deactivated user');
select is(public.login_email('nobody'), null, 'an unknown username gives null');
select is(public.login_email('boss.d'), null, 'nor of an admin, who signs in with an email only');
reset role;

select * from finish();
rollback;
