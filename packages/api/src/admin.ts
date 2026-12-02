import {
  IMPORT_SKIP_REASONS,
  type EquipmentCsvRow,
  type ImportSkipReason,
  categorySchema,
  createUserSchema,
  branchSchema,
  departmentSchema,
  equipmentSchema,
  equipmentTypeSchema,
  technicianEquipmentSchema,
  updateUserSchema,
  type AdminUser,
  type AdminUsersRequest,
  type CategoryInput,
  type CreateUserInput,
  type BranchInput,
  type DepartmentInput,
  type EquipmentInput,
  type EquipmentTypeInput,
  type TechnicianEquipmentInput,
  type UpdateUserInput,
} from '@repair/core';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Db } from './client';
import { AdminError, DuplicateAssetTagError, DuplicateNameError, DuplicateSerialError, throwDbError } from './errors';
import {
  toBranch,
  toCategory,
  toDepartment,
  toEquipment,
  toEquipmentType,
  type Branch,
  type Category,
  type Department,
  type Equipment,
  type EquipmentType,
} from './rows';

const FALLBACK = 'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง';

async function invokeAdminUsers<T>(db: Db, body: AdminUsersRequest): Promise<T> {
  const { data, error } = await db.functions.invoke<T>('admin-users', { body });
  if (!error) return data as T;
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response;
    const payload: unknown = await res.json().catch(() => null);
    const text = typeof payload === 'object' && payload !== null && 'error' in payload && typeof payload.error === 'string' ? payload.error : FALLBACK;
    throw new AdminError(text, res.status, { cause: error });
  }
  throw new AdminError(FALLBACK, 0, { cause: error });
}

export const adminListUsers = (db: Db): Promise<AdminUser[]> => invokeAdminUsers(db, { action: 'list' });

// Auth emails the user a link to /auth/confirm (supabase/templates/recovery.html), which leads to /set-password
export const adminSendPasswordReset = (db: Db, userId: string): Promise<{ email: string }> =>
  invokeAdminUsers(db, { action: 'sendPasswordReset', userId });

export const adminCreateUser = (db: Db, input: CreateUserInput): Promise<AdminUser> =>
  invokeAdminUsers(db, { action: 'create', ...createUserSchema.parse(input) });

export const adminUpdateUser = (db: Db, input: UpdateUserInput): Promise<Omit<AdminUser, 'email'>> =>
  invokeAdminUsers(db, { action: 'update', ...updateUserSchema.parse(input) });

type WithId<T> = T & { id?: number | undefined };

export async function saveDepartment(db: Db, { id, ...input }: WithId<DepartmentInput>): Promise<Department> {
  const v = departmentSchema.parse(input);
  const row = { name: v.name, is_active: v.isActive };
  const { data, error } = await (id === undefined
    ? db.from('departments').insert(row)
    : db.from('departments').update(row).eq('id', id)
  )
    .select()
    .single();
  if (error) throwDbError(error);
  return toDepartment(data);
}

export async function saveBranch(db: Db, { id, ...input }: WithId<BranchInput>): Promise<Branch> {
  const v = branchSchema.parse(input);
  const row = { name: v.name, is_active: v.isActive };
  const { data, error } = await (id === undefined ? db.from('branches').insert(row) : db.from('branches').update(row).eq('id', id))
    .select()
    .single();
  // 23505: branch names are unique ignoring case and surrounding spaces
  if (error?.code === '23505') throw new DuplicateNameError(error.message, { cause: error });
  if (error) throwDbError(error);
  return toBranch(data);
}

export async function saveCategory(db: Db, { id, ...input }: WithId<CategoryInput>): Promise<Category> {
  const v = categorySchema.parse(input);
  const row = { name: v.name, sort_order: v.sortOrder, is_active: v.isActive, ...(v.color !== undefined && { color: v.color }) };
  const { data, error } = await (id === undefined
    ? db.from('categories').insert(row)
    : db.from('categories').update(row).eq('id', id)
  )
    .select()
    .single();
  if (error) throwDbError(error);
  return toCategory(data);
}

// an admin saves every field; a technician may only insert (equipment_before_write refuses their other updates)
export async function saveEquipment(db: Db, { id, ...input }: WithId<EquipmentInput>): Promise<Equipment> {
  const v = equipmentSchema.parse(input);
  const row = {
    asset_tag: v.assetTag,
    name: v.name,
    type_id: v.typeId,
    brand: v.brand,
    model: v.model,
    serial_no: v.serialNo,
    host_name: v.hostName,
    monitor_model: v.monitorModel,
    monitor_serial_no: v.monitorSerialNo,
    user_name: v.userName,
    department_id: v.departmentId,
    branch_id: v.branchId,
    install_location: v.installLocation,
    purchase_date: v.purchaseDate,
    warranty_expires_on: v.warrantyExpiresOn,
    note: v.note,
    status: v.status,
  };
  const { data, error } = await (id === undefined ? db.from('equipment').insert(row) : db.from('equipment').update(row).eq('id', id))
    .select()
    .single();
  throwEquipmentError(error);
  return toEquipment(data!);
}

// what a technician changes when equipment moves: where it is, who holds it, the department and a note
export async function updateEquipmentPlacement(db: Db, id: number, input: TechnicianEquipmentInput): Promise<Equipment> {
  const v = technicianEquipmentSchema.parse(input);
  const { data, error } = await db
    .from('equipment')
    .update({ install_location: v.installLocation, user_name: v.userName, department_id: v.departmentId, note: v.note })
    .eq('id', id)
    .select()
    .single();
  throwEquipmentError(error);
  return toEquipment(data!);
}

function throwEquipmentError(error: { code?: string; message: string } | null): void {
  if (!error) return;
  // 23505: asset_tag or the serial number (equipment_serial_no_key) is taken
  if (error.code === '23505' && error.message.includes('serial_no')) throw new DuplicateSerialError(error.message, { cause: error });
  if (error.code === '23505') throw new DuplicateAssetTagError(error.message, { cause: error });
  throwDbError(error);
}

// Admin only. Equipment that a ticket or PM plan uses is refused with EquipmentInUseError; retire it instead.
export async function deleteEquipment(db: Db, id: number): Promise<void> {
  const { error } = await db.rpc('delete_equipment', { p_equipment_id: id });
  if (error) throwDbError(error);
}

export async function saveEquipmentType(db: Db, { id, ...input }: WithId<EquipmentTypeInput>): Promise<EquipmentType> {
  const v = equipmentTypeSchema.parse(input);
  const row = { name: v.name, is_active: v.isActive };
  const { data, error } = await (id === undefined ? db.from('equipment_types').insert(row) : db.from('equipment_types').update(row).eq('id', id))
    .select()
    .single();
  if (error?.code === '23505') throw new DuplicateNameError(error.message, { cause: error });
  if (error) throwDbError(error);
  return toEquipmentType(data);
}

const importResultSchema = z.object({
  inserted: z.number(),
  skipped: z.array(z.object({ line: z.number(), reason: z.enum(Object.keys(IMPORT_SKIP_REASONS) as [ImportSkipReason, ...ImportSkipReason[]]) })),
});
export type ImportResult = { inserted: number; skipped: { line: number; reason: ImportSkipReason; message: string }[] };

// rows from @repair/core parseEquipmentCsv; admins only (import_equipment refuses anyone else with forbidden)
export async function importEquipment(db: Db, rows: EquipmentCsvRow[]): Promise<ImportResult> {
  const { data, error } = await db.rpc('import_equipment', {
    p_rows: rows.map((r) => ({
      line: r.line,
      asset_tag: r.assetTag,
      name: r.name,
      type_name: r.typeName,
      brand: r.brand,
      model: r.model,
      serial_no: r.serialNo,
      host_name: r.hostName,
      branch_name: r.branchName,
      install_location: r.installLocation,
      user_name: r.userName,
      department_name: r.departmentName,
      purchase_date: r.purchaseDate,
      warranty_expires_on: r.warrantyExpiresOn,
      note: r.note,
    })),
  });
  if (error) throwDbError(error);
  const result = importResultSchema.parse(data);
  return { inserted: result.inserted, skipped: result.skipped.map((s) => ({ ...s, message: IMPORT_SKIP_REASONS[s.reason] })) };
}
