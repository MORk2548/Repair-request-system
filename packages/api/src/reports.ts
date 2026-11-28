import type { TicketStatus } from '@repair/core';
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
