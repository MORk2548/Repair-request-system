-- Photos of a cancelled ticket go 30 days after the cancel, like those of a closed ticket after its close
-- (decided 2026-12-08). Neither status changes again, so the latest event into it is when it ended.
-- The name stays because purge-photos calls it.
create or replace function public.expired_closed_photos(p_days int, p_limit int) returns table (id bigint, storage_path text)
language sql stable set search_path = '' as $$
  select a.id, a.storage_path
  from public.ticket_attachments a
  join public.tickets t on t.id = a.ticket_id
  where t.status in ('closed', 'cancelled')
    and (select pg_catalog.max(e.created_at) from public.ticket_events e where e.ticket_id = t.id and e.to_status = t.status)
      < pg_catalog.now() - pg_catalog.make_interval(days => p_days)
  order by a.id
  limit p_limit
$$;
