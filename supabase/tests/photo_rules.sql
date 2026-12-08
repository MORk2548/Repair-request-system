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
  ('00000000-0000-0000-0000-0000000005a1', 'pr-rep@test.local'),
  ('00000000-0000-0000-0000-0000000005a2', 'pr-tech@test.local'),
  ('00000000-0000-0000-0000-0000000005a3', 'pr-other@test.local');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-0000000005a1', 'PR Reporter', 'reporter'),
  ('00000000-0000-0000-0000-0000000005a2', 'PR Tech', 'technician'),
  ('00000000-0000-0000-0000-0000000005a3', 'PR Other Tech', 'technician');
insert into public.categories (name) values ('pr-cat');
insert into public.tickets (id, client_request_id, title, description, category_id, location, status, reporter_id, assignee_id)
select v.id, gen_random_uuid(), 'pr ticket', 'd', (select id from public.categories where name = 'pr-cat'), 'L', v.status::public.ticket_status,
  '00000000-0000-0000-0000-0000000005a1', v.assignee_id
from (values
  ('00000000-0000-0000-0000-0000000005b1'::uuid, 'new', null::uuid),
  ('00000000-0000-0000-0000-0000000005b2', 'assigned', '00000000-0000-0000-0000-0000000005a2'),
  ('00000000-0000-0000-0000-0000000005b3', 'closed', '00000000-0000-0000-0000-0000000005a2')
) as v(id, status, assignee_id);

create function pg_temp.photo(p_ticket uuid) returns void language sql as $$
  insert into public.ticket_attachments (ticket_id, file_name, storage_path)
  values (p_ticket, 'p.jpg', p_ticket::text || '/' || gen_random_uuid() || '.jpg')
$$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000005a3');
select throws_ok($$ select pg_temp.photo('00000000-0000-0000-0000-0000000005b1') $$, '42501', null,
  'a technician cannot add a photo to a queued ticket of someone else');
select throws_ok($$ select pg_temp.photo('00000000-0000-0000-0000-0000000005b2') $$, '42501', null,
  'a technician cannot add a photo to a ticket assigned to another technician');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('ticket-photos', '00000000-0000-0000-0000-0000000005b1/x.jpg') $$,
  '42501', null, 'nor upload its file');

select pg_temp.act_as('00000000-0000-0000-0000-0000000005a2');
select lives_ok($$ select pg_temp.photo('00000000-0000-0000-0000-0000000005b2') $$, 'the assignee adds a before photo');
select throws_ok($$ select pg_temp.photo('00000000-0000-0000-0000-0000000005b3') $$, '42501', null,
  'nobody adds a photo to a closed ticket');

select pg_temp.act_as('00000000-0000-0000-0000-0000000005a1');
select lives_ok($$ select pg_temp.photo('00000000-0000-0000-0000-0000000005b1') $$, 'the reporter adds a photo to their new ticket');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('ticket-photos', '00000000-0000-0000-0000-0000000005b1/y.jpg') $$,
  'and uploads its file');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('ticket-photos', '00000000-0000-0000-0000-0000000005b3/z.jpg') $$,
  '42501', null, 'the reporter cannot upload to their closed ticket');

select * from finish();
rollback;
