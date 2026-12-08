import type { JobRun, Priority, TicketStatus } from '@repair/core';
import { z } from 'zod';
import type { Db } from './client';
import { throwDbError } from './errors';
import { toJobRun } from './rows';

const summarySchema = z
  .object({
    total: z.number(),
    by_status: z.array(z.object({ status: z.string(), count: z.number() })),
    by_category: z.array(z.object({ category_id: z.number(), name: z.string(), count: z.number() })),
    by_assignee: z.array(z.object({ assignee_id: z.string().nullable(), name: z.string().nullable(), count: z.number() })),
    by_branch: z.array(
      z.object({ branch_id: z.number().nullable(), name: z.string().nullable(), count: z.number(), open: z.number(), overdue: z.number(), cost: z.number() }),
    ),
    total_cost: z.number(),
    avg_resolve_hours: z.number().nullable(),
  })
  .transform((r) => ({
    total: r.total,
    byStatus: r.by_status.map((s) => ({ status: s.status as TicketStatus, count: s.count })),
    byCategory: r.by_category.map((c) => ({ categoryId: c.category_id, name: c.name, count: c.count })),
    byAssignee: r.by_assignee.map((a) => ({ assigneeId: a.assignee_id, name: a.name, count: a.count })),
    byBranch: r.by_branch.map((b) => ({ branchId: b.branch_id, name: b.name, count: b.count, open: b.open, overdue: b.overdue, cost: b.cost })),
    totalCost: r.total_cost,
    avgResolveHours: r.avg_resolve_hours,
  }));

export type TicketSummary = z.output<typeof summarySchema>;

type ReportRange = { from: string; to: string; branchId?: number | null };
const branchArg = (r: ReportRange) => (r.branchId ? { p_branch_id: r.branchId } : {});

export async function getTicketSummary(db: Db, range: ReportRange): Promise<TicketSummary> {
  const { data, error } = await db.rpc('ticket_summary', { p_from: range.from, p_to: range.to, ...branchArg(range) });
  if (error) throwDbError(error);
  return summarySchema.parse(data);
}

const dashboardSchema = z
  .object({
    total: z.number(),
    waiting: z.number(),
    in_progress: z.number(),
    completed: z.number(),
    by_category: z.array(z.object({ name: z.string(), color: z.string(), count: z.number() })),
    monthly: z.array(z.object({ month: z.string(), count: z.number() })),
  })
  .transform((r) => ({
    total: r.total,
    waiting: r.waiting,
    inProgress: r.in_progress,
    completed: r.completed,
    byCategory: r.by_category,
    monthly: r.monthly,
  }));

export type Dashboard = z.output<typeof dashboardSchema>;

// counts over the tickets the caller may see (a reporter: their own)
// when each scheduled job last succeeded (admin only); core staleJobs decides which ones are late
export async function getJobHealth(db: Db): Promise<JobRun[]> {
  const { data, error } = await db.rpc('job_health');
  if (error) throwDbError(error);
  return data.map(toJobRun);
}

export async function getDashboard(db: Db): Promise<Dashboard> {
  const { data, error } = await db.rpc('dashboard_summary');
  if (error) throwDbError(error);
  return dashboardSchema.parse(data);
}

const calendarSchema = z
  .object({
    tickets: z.array(
      z.object({
        id: z.string(),
        ticket_no: z.string(),
        title: z.string(),
        status: z.string(),
        priority: z.string(),
        branch_id: z.number().nullable(),
        created_at: z.string(),
        stage_started_at: z.string(),
        scheduled_on: z.string().nullable(),
        day: z.string(),
      }),
    ),
    pm: z.array(
      z.object({
        plan_id: z.number(),
        due_date: z.string(),
        equipment_label: z.string(),
        branch_id: z.number().nullable(),
        check_type: z.string(),
        assignee_id: z.string(),
        assignee_name: z.string().nullable(),
        status: z.enum(['done', 'overdue', 'due']),
        result: z.enum(['pass', 'fail']).nullable(),
      }),
    ),
    warranties: z.array(
      z.object({ equipment_id: z.number(), asset_tag: z.string(), name: z.string(), branch_id: z.number().nullable(), warranty_expires_on: z.string() }),
    ),
  })
  .transform((c) => ({
    tickets: c.tickets.map((t) => ({
      id: t.id,
      ticketNo: t.ticket_no,
      title: t.title,
      status: t.status as TicketStatus,
      priority: t.priority as Priority,
      branchId: t.branch_id,
      createdAt: t.created_at,
      stageStartedAt: t.stage_started_at,
      scheduledOn: t.scheduled_on,
      day: t.day,
    })),
    pm: c.pm.map((p) => ({
      planId: p.plan_id,
      dueDate: p.due_date,
      equipmentLabel: p.equipment_label,
      branchId: p.branch_id,
      checkType: p.check_type,
      assigneeId: p.assignee_id,
      assigneeName: p.assignee_name ?? '-',
      status: p.status,
      result: p.result,
    })),
    warranties: c.warranties.map((w) => ({ equipmentId: w.equipment_id, assetTag: w.asset_tag, name: w.name, branchId: w.branch_id, day: w.warranty_expires_on })),
  }));
export type CalendarData = z.output<typeof calendarSchema>;

// tickets by visit day (else report day), PM rounds by due day and warranty expiries; admins and technicians, at most 100 days
export async function getCalendar(db: Db, range: { from: string; to: string }): Promise<CalendarData> {
  const { data, error } = await db.rpc('calendar_data', { p_from: range.from, p_to: range.to });
  if (error) throwDbError(error);
  return calendarSchema.parse(data);
}

const ticketRowsSchema = z.array(
  z.object({
    ticket_no: z.string(),
    created_at: z.string(),
    title: z.string(),
    category: z.string().nullable(),
    branch: z.string().nullable(),
    location: z.string(),
    priority: z.string(),
    status: z.string(),
    reporter: z.string().nullable(),
    assignee: z.string().nullable(),
    equipment: z.string().nullable(),
    resolved_at: z.string().nullable(),
    repair_cost: z.number().nullable(),
  }),
);
export type TicketReportRow = z.output<typeof ticketRowsSchema>[number];

// one row per ticket with names, for the detail CSV of the repairs tab
export async function getTicketRows(db: Db, range: ReportRange): Promise<TicketReportRow[]> {
  const { data, error } = await db.rpc('ticket_rows', { p_from: range.from, p_to: range.to, ...branchArg(range) });
  if (error) throwDbError(error);
  return ticketRowsSchema.parse(data);
}

const pmReportSchema = z.array(
  z.object({
    due_date: z.string(),
    plan_id: z.number(),
    equipment: z.string(),
    branch_id: z.number().nullable(),
    check_type: z.string(),
    assignee_id: z.string(),
    assignee: z.string().nullable(),
    status: z.enum(['done', 'pending']),
    result: z.enum(['pass', 'fail']).nullable(),
    inspected_at: z.string().nullable(),
    inspector: z.string().nullable(),
    on_time: z.boolean(),
    ticket_no: z.string().nullable(),
  }),
);
export type PmReportRow = {
  dueDate: string;
  planId: number;
  equipment: string;
  branchId: number | null;
  checkType: string;
  assigneeId: string;
  assignee: string;
  status: 'done' | 'pending';
  result: 'pass' | 'fail' | null;
  inspectedAt: string | null;
  inspector: string | null;
  onTime: boolean;
  ticketNo: string | null;
};

// PM rounds due in the range up to today (at most 366 days), recorded or not
export async function getPmReport(db: Db, range: ReportRange): Promise<PmReportRow[]> {
  const { data, error } = await db.rpc('pm_report', { p_from: range.from, p_to: range.to });
  if (error) throwDbError(error);
  return pmReportSchema
    .parse(data)
    .map((r) => ({
      dueDate: r.due_date,
      planId: r.plan_id,
      equipment: r.equipment,
      branchId: r.branch_id,
      checkType: r.check_type,
      assigneeId: r.assignee_id,
      assignee: r.assignee ?? '-',
      status: r.status,
      result: r.result,
      inspectedAt: r.inspected_at,
      inspector: r.inspector,
      onTime: r.on_time,
      ticketNo: r.ticket_no,
    }))
    .filter((r) => !range.branchId || r.branchId === range.branchId);
}

const equipmentReportSchema = z.array(
  z.object({
    equipment_id: z.number(),
    asset_tag: z.string(),
    name: z.string(),
    branch: z.string().nullable(),
    status: z.string(),
    repairs: z.number(),
    cost: z.number(),
    pm_pass: z.number(),
    pm_fail: z.number(),
  }),
);
export type EquipmentReportRow = {
  equipmentId: number;
  assetTag: string;
  name: string;
  branch: string | null;
  repairs: number;
  cost: number;
  pmPass: number;
  pmFail: number;
};

// per equipment with repairs (not cancelled) or inspections in the range, most repaired first
export async function getEquipmentReport(db: Db, range: ReportRange): Promise<EquipmentReportRow[]> {
  const { data, error } = await db.rpc('equipment_report', { p_from: range.from, p_to: range.to, ...branchArg(range) });
  if (error) throwDbError(error);
  return equipmentReportSchema.parse(data).map((r) => ({
    equipmentId: r.equipment_id,
    assetTag: r.asset_tag,
    name: r.name,
    branch: r.branch,
    repairs: r.repairs,
    cost: r.cost,
    pmPass: r.pm_pass,
    pmFail: r.pm_fail,
  }));
}
