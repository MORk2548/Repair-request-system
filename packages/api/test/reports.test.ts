import { beforeAll, expect, test } from 'vitest';
import {
  ForbiddenError,
  InvalidRangeError,
  createTicket,
  getCalendar,
  getDashboard,
  getEquipmentReport,
  getJobHealth,
  getPmReport,
  getTicketRows,
  getTicketSummary,
} from '../src/index';
import { newCategory, newUser, service, ticketInput, type TestUser } from './helpers';

let admin: TestUser, reporter: TestUser, categoryId: number;
// a unique far-future day per run keeps other tests' tickets out of the totals
const day = `${3000 + Math.floor(Math.random() * 6000)}-06-15`;

beforeAll(async () => {
  [admin, reporter] = await Promise.all([newUser('admin'), newUser('reporter')]);
  categoryId = await newCategory();
  const tickets = await Promise.all([createTicket(reporter.db, ticketInput(categoryId)), createTicket(reporter.db, ticketInput(categoryId))]);
  for (const t of tickets) {
    const { error } = await service.from('tickets').update({ created_at: `${day}T05:00:00Z` }).eq('id', t.id);
    if (error) throw error;
  }
});

test('admin gets a camelCase summary of the range', async () => {
  const s = await getTicketSummary(admin.db, { from: day, to: day });
  expect(s.total).toBe(2);
  expect(s.byStatus).toHaveLength(7);
  expect(s.byStatus[0]).toEqual({ status: 'new', count: 2 });
  expect(s.byCategory).toEqual([{ categoryId, name: expect.any(String), count: 2 }]);
  expect(s.byAssignee).toEqual([{ assigneeId: null, name: null, count: 2 }]);
  expect(s.avgResolveHours).toBeNull();
});

test('a reporter is refused', async () => {
  await expect(getTicketSummary(reporter.db, { from: day, to: day })).rejects.toBeInstanceOf(ForbiddenError);
});

test('a reversed range is refused', async () => {
  await expect(getTicketSummary(admin.db, { from: '2026-12-31', to: '2026-01-01' })).rejects.toBeInstanceOf(InvalidRangeError);
});

test('getDashboard counts the caller own tickets and lists six months', async () => {
  const me = await newUser('reporter');
  const category = await newCategory();
  await createTicket(me.db, ticketInput(category));
  const d = await getDashboard(me.db);
  expect(d).toMatchObject({ total: 1, waiting: 1, inProgress: 0, completed: 0 });
  expect(d.monthly).toHaveLength(6);
  expect(d.monthly.at(-1)?.count).toBe(1);
  expect(d.byCategory).toEqual([{ name: expect.any(String), color: '#2563EB', count: 1 }]);
});

test('getCalendar returns the three layers for an admin and refuses a reporter or a long range', async () => {
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const me = await newUser('reporter');
  const t = await createTicket(me.db, ticketInput(categoryId));
  const c = await getCalendar(admin.db, { from: today, to: today });
  expect(c.tickets.find((x) => x.id === t.id)).toMatchObject({ ticketNo: t.ticketNo, status: 'new', day: today });
  await expect(getCalendar(reporter.db, { from: today, to: today })).rejects.toBeInstanceOf(ForbiddenError);
  await expect(getCalendar(admin.db, { from: '2026-01-01', to: '2026-12-31' })).rejects.toBeInstanceOf(InvalidRangeError);
});

test('the report tabs: summary by branch with cost, detail rows, PM rounds and equipment; admins only', async () => {
  const { data: b, error } = await service.from('branches').insert({ name: `rp-${day}` }).select('id').single();
  if (error) throw error;
  const t = await createTicket(reporter.db, ticketInput(categoryId, { branchId: b.id }));
  const moved = await service.from('tickets').update({ created_at: `${day}T05:00:00Z`, status: 'closed', repair_cost: 750 }).eq('id', t.id);
  if (moved.error) throw moved.error;
  const range = { from: day, to: day, branchId: b.id };
  const s = await getTicketSummary(admin.db, range);
  expect(s.total).toBe(1);
  expect(s.totalCost).toBe(750);
  expect(s.byBranch).toEqual([{ branchId: b.id, name: `rp-${day}`, count: 1, open: 0, overdue: 0, cost: 750 }]);
  expect((await getTicketRows(admin.db, range)).map((r) => [r.ticket_no, r.branch, r.repair_cost])).toEqual([[t.ticketNo, `rp-${day}`, 750]]);
  expect(await getPmReport(admin.db, range)).toEqual([]);
  expect(await getEquipmentReport(admin.db, range)).toEqual([]);
  await expect(getPmReport(reporter.db, range)).rejects.toBeInstanceOf(ForbiddenError);
});

test('job health lists every scheduled job for an admin and is refused to anyone else', async () => {
  const rows = await getJobHealth(admin.db);
  expect(rows.map((r) => r.job).sort()).toEqual(['auto-close-done', 'pm-reminders', 'purge-closed-photos', 'purge-read-notifications']);
  expect(rows.every((r) => !Number.isNaN(Date.parse(r.lastOkAt)))).toBe(true);
  await expect(getJobHealth(reporter.db)).rejects.toBeInstanceOf(ForbiddenError);
});
