-- Staff hear about every new ticket, so the table grows by tens of rows a day per person. Rows read more than
-- 90 days ago go; unread rows stay however old, because the badge still counts them.
create function public.purge_read_notifications() returns int
language sql security definer set search_path = '' as $$
  with gone as (
    delete from public.notifications where read_at < pg_catalog.now() - interval '90 days' returning 1
  )
  select pg_catalog.count(*)::int from gone;
$$;

revoke execute on function public.purge_read_notifications() from public, anon, authenticated;

select cron.schedule('purge-read-notifications', '37 19 * * *', 'select public.purge_read_notifications()');

-- the list pages by id (keyset), not by created_at
drop index public.notifications_user_created_idx;
create index notifications_user_id_idx on public.notifications (user_id, id desc);
