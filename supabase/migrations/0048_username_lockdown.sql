-- A username, once set, changes only through admin-users, which writes the audit log: the same name in another
-- case still succeeds (a form can retry) but keeps the stored one. login_email gives nothing for an admin, so
-- guessing a username never hands out an admin's email; admins sign in with their email.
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
  update public.profiles set username = coalesce(v_current, p_username), phone = p_phone where id = auth.uid();
exception when unique_violation then
  raise exception using errcode = 'P0001', message = 'username_taken';
end $$;

create or replace function public.login_email(p_username text)
returns text language sql stable security definer set search_path = '' as $$
  select u.email::text
  from public.profiles p join auth.users u on u.id = p.id
  where lower(p.username) = lower(pg_catalog.btrim(p_username)) and p.is_active and p.role <> 'admin';
$$;
