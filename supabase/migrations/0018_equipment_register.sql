-- The IT asset register of the old system: equipment types, purchase and warranty dates, brand and host name, a
-- defect status, automatic AST-00001 tags and unique serial numbers. Technicians may register equipment and move it
-- (location, holder, department, note); everything else stays with admins.
alter type public.equipment_status add value if not exists 'defect';

create table public.equipment_types (
  id int generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  is_active boolean not null default true
);
create unique index equipment_types_name_key on public.equipment_types (pg_catalog.lower(pg_catalog.btrim(name)));
insert into public.equipment_types (name) values ('Desktop PC'), ('Notebook'), ('Monitor'), ('Printer / Scanner'), ('อุปกรณ์เครือข่าย');

alter table public.equipment_types enable row level security;
revoke all on public.equipment_types from anon, authenticated;
grant select, insert (name, is_active), update (name, is_active) on public.equipment_types to authenticated;
create policy equipment_types_select on public.equipment_types for select to authenticated
  using (public.current_app_role() is not null);
create policy equipment_types_insert on public.equipment_types for insert to authenticated
  with check (public.current_app_role() = 'admin');
create policy equipment_types_update on public.equipment_types for update to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

alter table public.equipment
  add column type_id int references public.equipment_types,
  add column brand text,
  add column host_name text,
  add column purchase_date date,
  add column warranty_expires_on date,
  add column note text check (char_length(note) <= 500),
  add column updated_at timestamptz not null default now();
create unique index equipment_serial_no_key on public.equipment (pg_catalog.lower(pg_catalog.btrim(serial_no)))
  where pg_catalog.btrim(serial_no) <> '';

create sequence public.equipment_asset_tag_seq;
revoke all on sequence public.equipment_asset_tag_seq from anon;
grant usage on sequence public.equipment_asset_tag_seq to authenticated;

-- security invoker on purpose: current_user then tells a client's own update from ticket sync inside an RPC
create function public.equipment_before_write() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_tag text;
begin
  if tg_op = 'INSERT' and coalesce(pg_catalog.btrim(new.asset_tag), '') = '' then
    loop
      v_tag := 'AST-' || pg_catalog.lpad(pg_catalog.nextval('public.equipment_asset_tag_seq')::text, 5, '0');
      exit when not exists (select 1 from public.equipment where asset_tag = v_tag);
    end loop;
    new.asset_tag := v_tag;
  end if;
  new.serial_no := nullif(pg_catalog.btrim(new.serial_no), '');
  if tg_op = 'UPDATE' then
    new.updated_at := pg_catalog.now();
    -- a technician's own update (not ticket sync inside an RPC, which runs as the function owner) may only move it
    if current_user = 'authenticated' and public.current_app_role() = 'technician'
      and (new.asset_tag, new.name, new.model, new.serial_no, new.monitor_model, new.monitor_serial_no, new.status, new.type_id,
           new.brand, new.host_name, new.purchase_date, new.warranty_expires_on, new.branch_id)
        is distinct from
          (old.asset_tag, old.name, old.model, old.serial_no, old.monitor_model, old.monitor_serial_no, old.status, old.type_id,
           old.brand, old.host_name, old.purchase_date, old.warranty_expires_on, old.branch_id) then
      raise exception using errcode = 'P0001', message = 'forbidden';
    end if;
  end if;
  return new;
end $$;
create trigger equipment_before_write before insert or update on public.equipment
for each row execute function public.equipment_before_write();
revoke execute on function public.equipment_before_write() from public, anon;

drop policy equipment_insert on public.equipment;
drop policy equipment_update on public.equipment;
create policy equipment_insert on public.equipment for insert to authenticated
  with check (public.current_app_role() in ('admin', 'technician'));
create policy equipment_update on public.equipment for update to authenticated
  using (public.current_app_role() in ('admin', 'technician')) with check (public.current_app_role() in ('admin', 'technician'));

-- retired and defect are set by people and stay until a person changes them
create or replace function public.sync_equipment_status(p_equipment_id int) returns void
language plpgsql set search_path = '' as $$
begin
  -- the lock makes a concurrent status change on another ticket of this equipment wait, and the next statement's snapshot then sees it
  perform 1 from public.equipment where id = p_equipment_id for update;
  update public.equipment
  set status = case
    when exists (select 1 from public.tickets where equipment_id = p_equipment_id and status = 'in_progress') then 'under_repair'
    else 'active'
  end::public.equipment_status
  where id = p_equipment_id and status::text not in ('retired', 'defect');
end $$;

-- every ticket of one piece of equipment, whoever may otherwise see it, with the total actual cost
create function public.equipment_history(p_equipment_id int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.current_app_role() is null or public.current_app_role() = 'reporter' then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  return (
    select pg_catalog.jsonb_build_object(
      'tickets', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', t.id, 'ticket_no', t.ticket_no, 'title', t.title, 'status', t.status, 'created_at', t.created_at,
        'resolved_at', t.resolved_at, 'repair_cost', t.repair_cost, 'assignee_name', p.display_name
      ) order by t.created_at desc), '[]'::jsonb),
      'total_cost', coalesce(pg_catalog.sum(t.repair_cost) filter (where t.status <> 'cancelled'), 0)
    )
    from public.tickets t left join public.profiles p on p.id = t.assignee_id
    where t.equipment_id = p_equipment_id
  );
end $$;
revoke execute on function public.equipment_history(int) from public, anon;
grant execute on function public.equipment_history(int) to authenticated;
