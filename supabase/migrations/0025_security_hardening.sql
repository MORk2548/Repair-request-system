-- Clients choose the Web Push endpoint, and notify-ticket-event POSTs to it, so only browser push services are
-- accepted (the same rule as isPushServiceEndpoint in supabase/functions/notify-ticket-event/process.ts).
-- Rows saved before this migration are left alone; the function skips any that break the rule.
create or replace function public.save_web_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.current_app_role() is null then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/' then
    raise exception using errcode = 'P0001', message = 'invalid_endpoint';
  end if;
  insert into public.web_push_subscriptions (user_id, endpoint, p256dh, auth)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

revoke execute on function public.save_web_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_web_push_subscription(text, text, text) to authenticated;

-- 0020 granted it to authenticated but never revoked the default grant to public, so anon could call it
revoke execute on function public.pm_due_dates(date, public.pm_unit, int, date, date) from public, anon;
