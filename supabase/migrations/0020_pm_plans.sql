-- Preventive maintenance plans: a check type (a named list of items to check) applied to one piece of equipment every
-- N days, weeks or months from a start date, by one responsible technician or admin. Plans are paused, never deleted,
-- so their inspections keep their history.
create type public.pm_unit as enum ('day', 'week', 'month');

create table public.check_types (
  id int generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  items text[] not null check (pg_catalog.cardinality(items) between 1 and 30),
  is_active boolean not null default true
);
create unique index check_types_name_key on public.check_types (pg_catalog.lower(pg_catalog.btrim(name)));
insert into public.check_types (name, items) values
  ('ตรวจเช็คคอมพิวเตอร์ประจำเดือน', array['ทำความสะอาดเครื่องและพัดลม', 'ตรวจพื้นที่ว่างในดิสก์', 'อัปเดต Windows', 'สแกนไวรัส']),
  ('Backup ข้อมูล', array['สำรองข้อมูลสำเร็จ', 'ทดสอบเปิดไฟล์สำรอง', 'บันทึกตำแหน่งที่เก็บไฟล์สำรอง']);

create table public.maintenance_plans (
  id int generated always as identity primary key,
  equipment_id int not null references public.equipment,
  check_type_id int not null references public.check_types,
  assignee_id uuid not null references public.profiles,
  unit public.pm_unit not null,
  every int not null check (every between 1 and 365),
  start_date date not null,
  note text check (char_length(note) <= 500),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index maintenance_plans_active_key on public.maintenance_plans (equipment_id, check_type_id) where is_active;
create index maintenance_plans_assignee_idx on public.maintenance_plans (assignee_id);

alter table public.check_types enable row level security;
alter table public.maintenance_plans enable row level security;
revoke all on public.check_types, public.maintenance_plans from anon, authenticated;
grant select, insert (name, items, is_active), update (name, items, is_active) on public.check_types to authenticated;
grant select,
  insert (equipment_id, check_type_id, assignee_id, unit, every, start_date, note, is_active),
  update (equipment_id, check_type_id, assignee_id, unit, every, start_date, note, is_active)
  on public.maintenance_plans to authenticated;

create policy check_types_select on public.check_types for select to authenticated
  using (public.current_app_role() in ('admin', 'technician'));
create policy check_types_insert on public.check_types for insert to authenticated
  with check (public.current_app_role() = 'admin');
create policy check_types_update on public.check_types for update to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

create policy maintenance_plans_select on public.maintenance_plans for select to authenticated
  using (public.current_app_role() = 'admin' or (public.current_app_role() = 'technician' and assignee_id = auth.uid()));
create policy maintenance_plans_insert on public.maintenance_plans for insert to authenticated
  with check (public.current_app_role() = 'admin');
create policy maintenance_plans_update on public.maintenance_plans for update to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

create function public.maintenance_plans_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = new.assignee_id and is_active and role in ('admin', 'technician')) then
    raise exception using errcode = 'P0001', message = 'assignee_required';
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end $$;
create trigger maintenance_plans_check before insert or update on public.maintenance_plans
for each row execute function public.maintenance_plans_check();

create function public.check_type_close_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.maintenance_plans where check_type_id = new.id and is_active) then
    raise exception using errcode = 'P0001', message = 'check_type_in_use';
  end if;
  return new;
end $$;
create trigger check_type_close_guard before update of is_active on public.check_types
for each row when (old.is_active and not new.is_active) execute function public.check_type_close_guard();
revoke execute on function public.maintenance_plans_check(), public.check_type_close_guard() from public, anon, authenticated;

-- the due dates of a schedule between two days, both included; @repair/core pmOccurrencesBetween computes the same.
-- Adding k months to the start date (not month by month) keeps its day, or the month end when a month is shorter.
create function public.pm_due_dates(p_start date, p_unit public.pm_unit, p_every int, p_from date, p_to date)
returns setof date
language sql immutable set search_path = '' as $$
  select d from (
    select case p_unit
      when 'month' then (p_start + pg_catalog.make_interval(months => k * p_every))::date
      when 'week' then p_start + k * p_every * 7
      else p_start + k * p_every
    end as d
    from pg_catalog.generate_series(
      greatest(0, ((p_from - p_start) / (case p_unit when 'month' then 31 when 'week' then 7 else 1 end * p_every)) - 1),
      greatest(0, ((p_to - p_start) / (case p_unit when 'month' then 28 when 'week' then 7 else 1 end * p_every)) + 1)
    ) as k
  ) s
  where d between greatest(p_from, p_start) and p_to
  order by d
$$;
grant execute on function public.pm_due_dates(date, public.pm_unit, int, date, date) to authenticated;
