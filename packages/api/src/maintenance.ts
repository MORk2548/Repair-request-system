import { checkTypeSchema, planSchema, pmNextDue, type CheckTypeInput, type PlanInput, type PmUnit } from '@repair/core';
import type { Db } from './client';
import { CheckTypeInUseError, DuplicatePlanError, throwDbError } from './errors';

export type CheckType = { id: number; name: string; items: string[]; isActive: boolean };
export type Plan = {
  id: number;
  equipmentId: number;
  equipmentLabel: string;
  checkTypeId: number;
  checkTypeName: string;
  assigneeId: string;
  assigneeName: string;
  unit: PmUnit;
  every: number;
  startDate: string;
  note: string | null;
  isActive: boolean;
  // the first round on or after today (Asia/Bangkok, from the caller)
  nextDue: string;
};

type WithId<T> = T & { id?: number | undefined };

export async function listCheckTypes(db: Db, { includeInactive = false }: { includeInactive?: boolean } = {}): Promise<CheckType[]> {
  let query = db.from('check_types').select().order('name');
  if (!includeInactive) query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error) throwDbError(error);
  return data.map((r) => ({ id: r.id, name: r.name, items: r.items, isActive: r.is_active }));
}

export async function saveCheckType(db: Db, { id, ...input }: WithId<CheckTypeInput>): Promise<CheckType> {
  const v = checkTypeSchema.parse(input);
  const row = { name: v.name, items: v.items, is_active: v.isActive };
  const { data, error } = await (id === undefined ? db.from('check_types').insert(row) : db.from('check_types').update(row).eq('id', id))
    .select()
    .single();
  if (error?.message === 'check_type_in_use') throw new CheckTypeInUseError(error.message, { cause: error });
  if (error) throwDbError(error);
  return { id: data.id, name: data.name, items: data.items, isActive: data.is_active };
}

// RLS gives a technician only the plans they are responsible for
export async function listPlans(db: Db, { today }: { today: string }): Promise<Plan[]> {
  const { data, error } = await db
    .from('maintenance_plans')
    .select('*, equipment(asset_tag, name), check_types(name), profiles(display_name)')
    .order('is_active', { ascending: false })
    .order('id');
  if (error) throwDbError(error);
  return data.map((r) => {
    const schedule = { startDate: r.start_date, unit: r.unit, every: r.every };
    return {
      id: r.id,
      equipmentId: r.equipment_id,
      equipmentLabel: r.equipment ? `${r.equipment.asset_tag} ${r.equipment.name}` : '-',
      checkTypeId: r.check_type_id,
      checkTypeName: r.check_types?.name ?? '-',
      assigneeId: r.assignee_id,
      assigneeName: r.profiles?.display_name ?? '-',
      unit: r.unit,
      every: r.every,
      startDate: r.start_date,
      note: r.note,
      isActive: r.is_active,
      nextDue: pmNextDue(schedule, today),
    };
  });
}

export async function savePlan(db: Db, { id, ...input }: WithId<PlanInput>): Promise<Omit<Plan, 'equipmentLabel' | 'checkTypeName' | 'assigneeName' | 'nextDue'>> {
  const v = planSchema.parse(input);
  const row = {
    equipment_id: v.equipmentId,
    check_type_id: v.checkTypeId,
    assignee_id: v.assigneeId,
    unit: v.unit,
    every: v.every,
    start_date: v.startDate,
    note: v.note,
    is_active: v.isActive,
  };
  const { data, error } = await (id === undefined ? db.from('maintenance_plans').insert(row) : db.from('maintenance_plans').update(row).eq('id', id))
    .select()
    .single();
  // 23505: the equipment already has an active plan of this check type
  if (error?.code === '23505') throw new DuplicatePlanError(error.message, { cause: error });
  if (error) throwDbError(error);
  return {
    id: data.id,
    equipmentId: data.equipment_id,
    checkTypeId: data.check_type_id,
    assigneeId: data.assignee_id,
    unit: data.unit,
    every: data.every,
    startDate: data.start_date,
    note: data.note,
    isActive: data.is_active,
  };
}
