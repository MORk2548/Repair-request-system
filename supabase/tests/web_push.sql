begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rep-a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rep-b@test.local'),
  ('00000000-0000-0000-0000-00000000000f', 'inactive@test.local');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-00000000000a', 'Reporter A', 'reporter', true),
  ('00000000-0000-0000-0000-00000000000b', 'Reporter B', 'reporter', true),
  ('00000000-0000-0000-0000-00000000000f', 'Inactive', 'reporter', false);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.save_web_push_subscription('https://fcm.googleapis.com/fcm/send/shared', 'p-a', 'auth-a');
select public.save_web_push_subscription('https://fcm.googleapis.com/fcm/send/only-a', 'p-a2', 'auth-a2');
select results_eq($$select endpoint from public.web_push_subscriptions order by endpoint$$,
  $$values ('https://fcm.googleapis.com/fcm/send/only-a'), ('https://fcm.googleapis.com/fcm/send/shared')$$, 'a user saves a subscription per browser');

select throws_ok(
  $$insert into public.web_push_subscriptions (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-00000000000a', 'https://fcm.googleapis.com/fcm/send/x', 'p', 'a')$$,
  '42501', null, 'a client cannot insert directly');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.save_web_push_subscription('https://fcm.googleapis.com/fcm/send/shared', 'p-b', 'auth-b');
select results_eq($$select endpoint, p256dh from public.web_push_subscriptions$$,
  $$values ('https://fcm.googleapis.com/fcm/send/shared', 'p-b')$$, 'the next user on a browser takes its endpoint over with new keys');

with d as (delete from public.web_push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/only-a' returning 1)
select is((select count(*) from d), 0::bigint, 'deleting another user''s subscription changes 0 rows');

select throws_ok($$update public.web_push_subscriptions set p256dh = 'x'$$, '42501', null, 'a client cannot update directly');

with d as (delete from public.web_push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/shared' returning 1)
select is((select count(*) from d), 1::bigint, 'a user deletes their own subscription');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select results_eq($$select endpoint from public.web_push_subscriptions$$,
  $$values ('https://fcm.googleapis.com/fcm/send/only-a')$$, 'the previous user lost the taken-over endpoint');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select throws_ok($$select public.save_web_push_subscription('https://fcm.googleapis.com/fcm/send/f', 'p', 'a')$$, 'P0001', 'forbidden', 'a deactivated user cannot subscribe');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$select public.save_web_push_subscription('http://kong:8000/functions/v1/x', 'p', 'a')$$, 'P0001', 'invalid_endpoint', 'an internal URL is refused');
select throws_ok($$select public.save_web_push_subscription('https://fcm.googleapis.com.evil.test/x', 'p', 'a')$$, 'P0001', 'invalid_endpoint', 'a look-alike host is refused');
select throws_ok($$select public.save_web_push_subscription('https://fcm.googleapis.com:8443/x', 'p', 'a')$$, 'P0001', 'invalid_endpoint', 'a port is refused');
select lives_ok($$select public.save_web_push_subscription('https://wns2-par02p.notify.windows.com/w/?token=x', 'p', 'a')$$, 'a Windows push endpoint is accepted');

reset role;
set local role anon;
select throws_ok($$select public.pm_due_dates('2026-01-01', 'day', 1, '2026-01-01', '2026-01-02')$$, '42501', null, 'anon cannot call pm_due_dates');

select * from finish();
rollback;
