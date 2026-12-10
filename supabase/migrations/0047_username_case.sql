-- usernames keep the case they were typed in, but case never makes two names different: unique and sign-in compare
-- lower(). The index keeps the old constraint's name, which admin-users matches to answer 409.
alter table public.profiles
  drop constraint profiles_username_key,
  drop constraint profiles_username_check,
  add constraint profiles_username_check check (username ~ '^[A-Za-z0-9._-]{3,30}$');
create unique index profiles_username_key on public.profiles (lower(username));

create or replace function public.complete_profile(p_username text, p_phone text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_current text;
begin
  select username into v_current from public.profiles where id = auth.uid() for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if lower(v_current) is distinct from lower(p_username) and v_current is not null then
    raise exception using errcode = 'P0001', message = 'username_set';
  end if;
  update public.profiles set username = p_username, phone = p_phone where id = auth.uid();
exception when unique_violation then
  raise exception using errcode = 'P0001', message = 'username_taken';
end $$;

create or replace function public.login_email(p_username text)
returns text language sql stable security definer set search_path = '' as $$
  select u.email::text
  from public.profiles p join auth.users u on u.id = p.id
  where lower(p.username) = lower(pg_catalog.btrim(p_username)) and p.is_active;
$$;
