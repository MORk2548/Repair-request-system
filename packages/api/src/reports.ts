import type { Priority, TicketStatus } from '@repair/core';
import { z } from 'zod';
import type { Db } from './client';
import { throwDbError } from './errors';

const summarySchema = z
  .object({
    total: z.number(),
    by_status: z.array(z.object({ status: z.string(), count: z.number() })),
    by_category: z.array(z.object({ category_id: z.number(), name: z.string(), count: z.number() })),
    by_assignee: z.array(z.object({ assignee_id: z.string().nullable(), name: z.string().nullable(), count: z.number() })),
    avg_resolve_hours: z.number().nullable(),
  })
  .transform((r) => ({
    total: r.total,
    byStatus: r.by_status.map((s) => ({ status: s.status as TicketStatus, count: s.count })),
    byCategory: r.by_category.map((c) => ({ categoryId: c.category_id, name: c.name, count: c.count })),
    byAssignee: r.by_assignee.map((a) => ({ assigneeId: a.assignee_id, name: a.name, count: a.count })),
    avgResolveHours: r.avg_resolve_hours,
  }));

export type TicketSummary = z.output<typeof summarySchema>;

export async function getTicketSummary(db: Db, range: { from: string; to: string }): Promise<TicketSummary> {
  const { data, error } = await db.rpc('ticket_summary', { p_from: range.from, p_to: range.to });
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

// tickets by report day, PM rounds by due day and warranty expiries; admins and technicians, at most 100 days
export async function getCalendar(db: Db, range: { from: string; to: string }): Promise<CalendarData> {
  const { data, error } = await db.rpc('calendar_data', { p_from: range.from, p_to: range.to });
  if (error) throwDbError(error);
  return calendarSchema.parse(data);
}
