import { TICKET_STATUSES, myProfileSchema, type MyProfileInput } from '@repair/core';
import { z } from 'zod';
import type { Db } from './client';
import { throwDbError } from './errors';
import { escapeRegex, quote, readAll } from './postgrest';
import {
  toAccount,
  toBranch,
  toEquipmentType,
  toCategory,
  toDepartment,
  toEquipment,
  toProfile,
  toTechnician,
  type Account,
  type Branch,
  type EquipmentType,
  type Category,
  type Department,
  type Equipment,
  type Profile,
  type Technician,
} from './rows';

// every active user may read inactive lookups (old tickets show their names); pickers leave them out here
type ListOptions = { includeInactive?: boolean };

export async function listCategories(db: Db, { includeInactive = false }: ListOptions = {}): Promise<Category[]> {
  let query = db.from('categories').select().order('sort_order').order('name');
  if (!includeInactive) query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error) throwDbError(error);
  return data.map(toCategory);
}

export async function listDepartments(db: Db, { includeInactive = false }: ListOptions = {}): Promise<Department[]> {
  let query = db.from('departments').select().order('name');
  if (!includeInactive) query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error) throwDbError(error);
  return data.map(toDepartment);
}

export async function listBranches(db: Db, { includeInactive = false }: ListOptions = {}): Promise<Branch[]> {
  let query = db.from('branches').select().order('name');
  if (!includeInactive) query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error) throwDbError(error);
  return data.map(toBranch);
}

export async function listEquipmentTypes(db: Db, { includeInactive = false }: ListOptions = {}): Promise<EquipmentType[]> {
  let query = db.from('equipment_types').select().order('name');
  if (!includeInactive) query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error) throwDbError(error);
  return data.map(toEquipmentType);
}

export async function getEquipment(db: Db, id: number): Promise<Equipment | null> {
  const { data, error } = await db.from('equipment').select().eq('id', id).maybeSingle();
  if (error) throwDbError(error);
  return data && toEquipment(data);
}

const historySchema = z
  .object({
    tickets: z.array(
      z.object({
        id: z.string(),
        ticket_no: z.string(),
        title: z.string(),
        status: z.enum(TICKET_STATUSES),
        created_at: z.string(),
        resolved_at: z.string().nullable(),
        repair_cost: z.number().nullable(),
        assignee_name: z.string().nullable(),
      }),
    ),
    total_cost: z.number(),
  })
  .transform((h) => ({
    totalCost: h.total_cost,
    tickets: h.tickets.map((t) => ({
      id: t.id,
      ticketNo: t.ticket_no,
      title: t.title,
      status: t.status,
      createdAt: t.created_at,
      resolvedAt: t.resolved_at,
      repairCost: t.repair_cost,
      assigneeName: t.assignee_name,
    })),
  }));
export type EquipmentHistory = z.output<typeof historySchema>;

// every ticket of the equipment, for admins and technicians, newest first; cancelled ones do not count toward the cost
export async function getEquipmentHistory(db: Db, id: number): Promise<EquipmentHistory> {
  const { data, error } = await db.rpc('equipment_history', { p_equipment_id: id });
  if (error) throwDbError(error);
  return historySchema.parse(data);
}

// PostgREST rewrites every * in an ilike pattern to %, so a literal * cannot be expressed there; an escaped regex can

// a search (the ticket form's picker) returns at most 20 matches; without q every row is listed
export async function listEquipment(db: Db, { q, includeInactive = false }: ListOptions & { q?: string }): Promise<Equipment[]> {
  const base = () => {
    const query = db.from('equipment').select().order('asset_tag');
    return includeInactive ? query : query.neq('status', 'retired');
  };
  const text = q?.trim();
  if (!text) return (await readAll((from, to) => base().range(from, to))).map(toEquipment);
  const pattern = quote(escapeRegex(text));
  const { data, error } = await base()
    .or(`asset_tag.imatch.${pattern},name.imatch.${pattern},serial_no.imatch.${pattern},host_name.imatch.${pattern},brand.imatch.${pattern}`)
    .limit(20);
  if (error) throwDbError(error);
  return data.map(toEquipment);
}

export async function getProfile(db: Db, id: string): Promise<Profile | null> {
  const { data, error } = await db.from('profiles').select('id, display_name, username, role, branch_id').eq('id', id).maybeSingle();
  if (error) throwDbError(error);
  return data && toProfile(data);
}

export async function getAccount(db: Db, id: string): Promise<Account | null> {
  const { data, error } = await db
    .from('profiles')
    .select('id, display_name, username, phone, role, branch_id, created_at, departments(name), branches(name)')
    .eq('id', id)
    .maybeSingle();
  if (error) throwDbError(error);
  return data && toAccount(data);
}

// RLS lets a user update only their own row, so another user's id changes nothing
export async function updateMyProfile(db: Db, userId: string, raw: MyProfileInput): Promise<void> {
  const input = myProfileSchema.parse(raw);
  const { error } = await db.from('profiles').update({ display_name: input.displayName, phone: input.phone }).eq('id', userId);
  if (error) throwDbError(error);
}

// a token belongs to one phone; claiming it takes it away from whoever signed in there before
export async function savePushToken(db: Db, userId: string, token: string | null): Promise<void> {
  const { error } = token
    ? await db.rpc('claim_push_token', { p_token: token })
    : await db.from('profiles').update({ expo_push_token: null }).eq('id', userId);
  if (error) throwDbError(error);
}

export async function listTechnicians(db: Db): Promise<Technician[]> {
  const { data, error } = await db.from('technician_options').select().order('display_name');
  if (error) throwDbError(error);
  return data.map(toTechnician);
}
