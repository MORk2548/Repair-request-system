-- Admins delete equipment registered by mistake. Equipment that any ticket or PM plan points at keeps its repair
-- history, so delete_equipment() refuses it (equipment_in_use) and it is retired instead.
alter table public.admin_audit_log drop constraint admin_audit_log_action_check;
alter table public.admin_audit_log add constraint admin_audit_log_action_check
  check (action in ('ticket.delete', 'user.create', 'user.update', 'user.password_reset', 'equipment.delete'));

create function public.delete_equipment(p_equipment_id int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_equipment public.equipment;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  if exists (select 1 from public.tickets where equipment_id = p_equipment_id)
    or exists (select 1 from public.maintenance_plans where equipment_id = p_equipment_id) then
    raise exception using errcode = 'P0001', message = 'equipment_in_use';
  end if;
  delete from public.equipment where id = p_equipment_id returning * into v_equipment;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_found';
  end if;
  insert into public.admin_audit_log (actor_id, action, target_id, detail)
  values (auth.uid(), 'equipment.delete', p_equipment_id::text, pg_catalog.jsonb_build_object(
    'asset_tag', v_equipment.asset_tag, 'name', v_equipment.name, 'serial_no', v_equipment.serial_no));
end $$;

revoke execute on function public.delete_equipment(int) from public, anon;
grant execute on function public.delete_equipment(int) to authenticated;
