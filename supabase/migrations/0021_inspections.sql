-- Recording a PM round: one result per check item, at most 7 days before the round is due and once per round. A
-- failed check can open a repair ticket for the equipment at once, reported by the inspector.
create type public.inspection_result as enum ('pass', 'fail');

create table public.inspections (
  id bigint generated always as identity primary key,
  plan_id int not null references public.maintenance_plans,
  due_date date not null,
  results jsonb not null,
  result public.inspection_result not null,
  note text check (char_length(note) <= 500),
  inspected_by uuid not null references public.profiles,
  inspected_at timestamptz not null default now(),
  ticket_id uuid references public.tickets on delete set null,
  unique (plan_id, due_date)
);

alter table public.inspections enable row level security;
revoke all on public.inspections from anon, authenticated;
grant select on public.inspections to authenticated;
create policy inspections_select on public.inspections for select to authenticated
  using (
    public.current_app_role() = 'admin'
    or (public.current_app_role() = 'technician'
      and exists (select 1 from public.maintenance_plans p where p.id = plan_id and p.assignee_id = auth.uid()))
  );

create function public.record_inspection(p_plan_id int, p_due_date date, p_results boolean[], p_note text, p_ticket jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := public.current_app_role();
  v_plan public.maintenance_plans;
  v_type public.check_types;
  v_equipment public.equipment;
  v_results jsonb;
  v_failed text;
  v_result public.inspection_result;
  v_ticket public.tickets;
  v_id bigint;
begin
  select * into v_plan from public.maintenance_plans where id = p_plan_id;
  if v_plan.id is null or v_role is null or not (v_role = 'admin' or (v_role = 'technician' and v_plan.assignee_id = auth.uid())) then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if not exists (select 1 from public.pm_due_dates(v_plan.start_date, v_plan.unit, v_plan.every, p_due_date, p_due_date)) then
    raise exception using errcode = 'P0001', message = 'invalid_due_date';
  end if;
  if p_due_date > (pg_catalog.now() at time zone 'Asia/Bangkok')::date + 7 then
    raise exception using errcode = 'P0001', message = 'too_early';
  end if;
  select * into v_type from public.check_types where id = v_plan.check_type_id;
  if coalesce(pg_catalog.cardinality(p_results), 0) <> pg_catalog.cardinality(v_type.items) or pg_catalog.array_position(p_results, null) is not null then
    raise exception using errcode = 'P0001', message = 'incomplete_results';
  end if;
  if exists (select 1 from public.inspections where plan_id = p_plan_id and due_date = p_due_date) then
    raise exception using errcode = 'P0001', message = 'already_recorded';
  end if;

  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('item', v_type.items[i], 'ok', p_results[i]) order by i),
         pg_catalog.string_agg('- ' || v_type.items[i], E'\n' order by i) filter (where not p_results[i])
    into v_results, v_failed
  from pg_catalog.generate_subscripts(v_type.items, 1) as i;
  v_result := case when v_failed is null then 'pass' else 'fail' end;

  if v_result = 'fail' and p_ticket is not null then
    select * into v_equipment from public.equipment where id = v_plan.equipment_id;
    insert into public.tickets (client_request_id, title, description, category_id, equipment_id, priority, location, branch_id, reporter_id)
    values (
      gen_random_uuid(),
      p_ticket ->> 'title',
      'ผลตรวจ PM ' || v_type.name || ' รอบ ' || pg_catalog.to_char(p_due_date, 'YYYY-MM-DD') || E' ไม่ผ่าน:\n' || v_failed
        || coalesce(E'\n\nหมายเหตุ: ' || nullif(pg_catalog.btrim(p_note), ''), ''),
      (p_ticket ->> 'category_id')::int,
      v_equipment.id,
      'normal',
      coalesce(nullif(pg_catalog.btrim(v_equipment.install_location), ''), nullif(pg_catalog.btrim(v_equipment.host_name), ''), '-'),
      v_equipment.branch_id,
      auth.uid()
    ) returning * into v_ticket;
  end if;

  insert into public.inspections (plan_id, due_date, results, result, note, inspected_by, ticket_id)
  values (p_plan_id, p_due_date, v_results, v_result, nullif(pg_catalog.btrim(p_note), ''), auth.uid(), v_ticket.id)
  returning id into v_id;
  return pg_catalog.jsonb_build_object('inspection_id', v_id, 'result', v_result, 'ticket_id', v_ticket.id, 'ticket_no', v_ticket.ticket_no);
end $$;
revoke execute on function public.record_inspection(int, date, boolean[], text, jsonb) from public, anon;
grant execute on function public.record_inspection(int, date, boolean[], text, jsonb) to authenticated;
