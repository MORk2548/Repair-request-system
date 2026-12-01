-- A new comment becomes a ticket_events row (action 'comment'), so it reaches people through the same
-- notify_ticket_event trigger, Edge Function and notifications inbox as a status change.
create function public.ticket_comments_log_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ticket_events (ticket_id, actor_id, action)
  values (new.ticket_id, new.author_id, 'comment');
  return null;
end $$;

create trigger log_comment_event after insert on public.ticket_comments
for each row execute function public.ticket_comments_log_event();

revoke execute on function public.ticket_comments_log_event() from public, anon, authenticated;

drop trigger notify_ticket_event on public.ticket_events;
create trigger notify_ticket_event after insert on public.ticket_events
for each row when (new.to_status is not null or new.action = 'comment') execute function public.notify_ticket_event();
