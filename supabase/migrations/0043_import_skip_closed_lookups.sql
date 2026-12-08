-- import_equipment() as in 0019_import_equipment.sql, except that a row naming a closed branch, department or
-- equipment type is skipped (inactive_branch, inactive_department, inactive_type), as the equipment form's pickers
-- offer only open ones. IMPORT_SKIP_REASONS in @repair/core has the Thai text of each reason.
create or replace function public.import_equipment(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  v_type int;
  v_branch int;
  v_department int;
  v_serial text;
  v_inserted int := 0;
  v_skipped jsonb := '[]'::jsonb;
  v_reason text;
  v_open boolean;
  v_type_open boolean;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
  for r in select * from pg_catalog.jsonb_array_elements(p_rows) loop
    v_reason := null;
    v_serial := nullif(pg_catalog.btrim(r ->> 'serial_no'), '');
    select id, is_active into v_type, v_type_open from public.equipment_types where pg_catalog.lower(name) = pg_catalog.lower(pg_catalog.btrim(r ->> 'type_name'));
    v_branch := null;
    v_department := null;
    if nullif(pg_catalog.btrim(r ->> 'branch_name'), '') is not null then
      select id, is_active into v_branch, v_open from public.branches where pg_catalog.lower(name) = pg_catalog.lower(pg_catalog.btrim(r ->> 'branch_name'));
      if v_branch is null then v_reason := 'unknown_branch'; elsif not v_open then v_reason := 'inactive_branch'; end if;
    end if;
    if nullif(pg_catalog.btrim(r ->> 'department_name'), '') is not null then
      select id, is_active into v_department, v_open from public.departments where pg_catalog.lower(name) = pg_catalog.lower(pg_catalog.btrim(r ->> 'department_name'));
      if v_department is null then v_reason := coalesce(v_reason, 'unknown_department');
      elsif not v_open then v_reason := coalesce(v_reason, 'inactive_department'); end if;
    end if;
    if v_type is null then
      v_reason := 'unknown_type';
    elsif not v_type_open then
      v_reason := 'inactive_type';
    elsif v_serial is not null and exists (select 1 from public.equipment where pg_catalog.lower(pg_catalog.btrim(serial_no)) = pg_catalog.lower(v_serial)) then
      v_reason := 'duplicate_serial';
    elsif v_serial is null and exists (
      select 1 from public.equipment where pg_catalog.lower(name) = pg_catalog.lower(pg_catalog.btrim(r ->> 'name')) and type_id = v_type
    ) then
      v_reason := 'duplicate_name_type';
    elsif nullif(pg_catalog.btrim(r ->> 'asset_tag'), '') is not null
      and exists (select 1 from public.equipment where asset_tag = pg_catalog.btrim(r ->> 'asset_tag')) then
      v_reason := 'duplicate_tag';
    end if;
    if v_reason is null then
      begin
        insert into public.equipment (
          asset_tag, name, type_id, brand, model, serial_no, host_name, branch_id, install_location, user_name, department_id,
          purchase_date, warranty_expires_on, note
        ) values (
          coalesce(pg_catalog.btrim(r ->> 'asset_tag'), ''), pg_catalog.btrim(r ->> 'name'), v_type, r ->> 'brand', r ->> 'model', v_serial,
          r ->> 'host_name', v_branch, r ->> 'install_location', r ->> 'user_name', v_department,
          (r ->> 'purchase_date')::date, (r ->> 'warranty_expires_on')::date, r ->> 'note'
        );
        v_inserted := v_inserted + 1;
      exception when others then
        v_reason := 'invalid';
      end;
    end if;
    if v_reason is not null then
      v_skipped := v_skipped || pg_catalog.jsonb_build_object('line', (r ->> 'line')::int, 'reason', v_reason);
    end if;
  end loop;
  return pg_catalog.jsonb_build_object('inserted', v_inserted, 'skipped', v_skipped);
end $$;
