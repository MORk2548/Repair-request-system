import { checkTypeSchema, planSchema, pmNextDue, type CheckTypeInput, type PlanInput, type PmUnit } from '@repair/core';
import type { Db } from './client';
import { readAll } from './postgrest';
import { CheckTypeInUseError, DuplicatePlanError, InspectionError, throwDbError, type InspectionErrorReason } from './errors';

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
  const data = await readAll((from, to) =>
    db
      .from('maintenance_plans')
      .select('*, equipment(asset_tag, name), check_types(name), profiles(display_name)')
      .order('is_active', { ascending: false })
      .order('id')
      .range(from, to),
  );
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

export type Inspection = {
  id: number;
  planId: number;
  dueDate: string;
  results: { item: string; ok: boolean }[];
  result: 'pass' | 'fail';
  note: string | null;
  inspectorName: string;
  inspectedAt: string;
  ticketId: string | null;
  ticketNo: string | null;
};

const INSPECTION_REASONS: ReadonlySet<string> = new Set<InspectionErrorReason>(['invalid_due_date', 'too_early', 'incomplete_results', 'already_recorded', 'plan_inactive']);

// the assignee of the plan or an admin; up to 7 days early, once per round; a failed check may open a ticket at once
export async function recordInspection(
  db: Db,
  a: { planId: number; dueDate: string; results: boolean[]; note?: string; ticket?: { title: string; categoryId: number } },
): Promise<{ result: 'pass' | 'fail'; ticketId: string | null; ticketNo: string | null }> {
  const { data, error } = await db.rpc('record_inspection', {
    p_plan_id: a.planId,
    p_due_date: a.dueDate,
    p_results: a.results,
    p_note: a.note ?? '',
    p_ticket: a.ticket ? { title: a.ticket.title, category_id: a.ticket.categoryId } : null,
  });
  if (error && INSPECTION_REASONS.has(error.message)) throw new InspectionError(error.message as InspectionErrorReason, { cause: error });
  if (error) throwDbError(error);
  const r = data as { result: 'pass' | 'fail'; ticket_id: string | null; ticket_no: string | null };
  return { result: r.result, ticketId: r.ticket_id, ticketNo: r.ticket_no };
}

export async function getInspection(db: Db, planId: number, dueDate: string): Promise<Inspection | null> {
  const { data, error } = await db
    .from('inspections')
    .select('*, profiles(display_name), tickets(ticket_no)')
    .eq('plan_id', planId)
    .eq('due_date', dueDate)
    .maybeSingle();
  if (error) throwDbError(error);
  if (!data) return null;
  return {
    id: data.id,
    planId: data.plan_id,
    dueDate: data.due_date,
    results: data.results as { item: string; ok: boolean }[],
    result: data.result,
    note: data.note,
    inspectorName: data.profiles?.display_name ?? '-',
    inspectedAt: data.inspected_at,
    ticketId: data.ticket_id,
    ticketNo: data.tickets?.ticket_no ?? null,
  };
}
