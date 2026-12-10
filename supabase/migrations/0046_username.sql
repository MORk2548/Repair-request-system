-- Users sign in with a username or their email. Auth knows only emails, so login_email() turns a username into one
-- before signInWithPassword; anyone who knows a username can learn its email, accepted for an internal system. An
-- invited user picks their username and phone on /set-password; only an admin (admin-users) changes it later.
alter table public.profiles
  add column username text constraint profiles_username_key unique
  constraint profiles_username_check check (username ~ '^[a-z0-9._-]{3,30}$');

-- existing users get their email's local part where it fits the rule and no one else shares it; the rest stay
-- empty and are sent to /set-password until an admin sets one
with candidate as (
  select p.id, lower(split_part(u.email, '@', 1)) as name
  from public.profiles p join auth.users u on u.id = p.id
)
update public.profiles p set username = c.name
from candidate c
where c.id = p.id
  and c.name ~ '^[a-z0-9._-]{3,30}$'
  and (select count(*) from candidate o where o.name = c.name) = 1;

-- sets the caller's username once; the same username again succeeds, so a form whose password step failed can retry
create function public.complete_profile(p_username text, p_phone text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_current text;
begin
  select username into v_current from public.profiles where id = auth.uid() for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if v_current is distinct from p_username and v_current is not null then
    raise exception using errcode = 'P0001', message = 'username_set';
  end if;
  update public.profiles set username = p_username, phone = p_phone where id = auth.uid();
exception when unique_violation then
  raise exception using errcode = 'P0001', message = 'username_taken';
end $$;

revoke all on function public.complete_profile(text, text) from public, anon;
grant execute on function public.complete_profile(text, text) to authenticated;

create function public.login_email(p_username text)
returns text language sql stable security definer set search_path = '' as $$
  select u.email::text
  from public.profiles p join auth.users u on u.id = p.id
  where p.username = lower(pg_catalog.btrim(p_username)) and p.is_active;
$$;

revoke all on function public.login_email(text) from public;
grant execute on function public.login_email(text) to anon, authenticated;
