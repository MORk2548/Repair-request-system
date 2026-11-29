import { beforeAll, expect, test } from 'vitest';
import { ForbiddenError, ReporterInactiveError, createTicketOnBehalf, getTicket, listTickets } from '../src/index';
import { newCategory, newUser, service, ticketInput, type TestUser } from './helpers';

let reporter: TestUser, tech: TestUser, admin: TestUser;
let categoryId: number;

beforeAll(async () => {
  [reporter, tech, admin] = await Promise.all([newUser('reporter'), newUser('technician'), newUser('admin')]);
  categoryId = await newCategory();
});

test('an admin opens a ticket for a reporter; it is the reporter ticket and a retry returns it', async () => {
  const input = ticketInput(categoryId, { priority: 'urgent' });
  const t = await createTicketOnBehalf(admin.db, { reporterId: reporter.id, channel: 'phone' }, input);
  expect(t).toMatchObject({ reporterId: reporter.id, priority: 'urgent', status: 'new', title: input.title });
  expect((await createTicketOnBehalf(admin.db, { reporterId: reporter.id, channel: 'phone' }, input)).id).toBe(t.id);
  expect((await listTickets(reporter.db, {})).items.map((x) => x.id)).toContain(t.id);
  const detail = await getTicket(reporter.db, t.id);
  expect(detail?.events[0]).toMatchObject({ action: 'created', actorId: admin.id, detail: 'phone' });
  expect(detail?.people[admin.id]).toBeDefined();
});

test('only an admin may open a ticket for someone, and only for an active reporter', async () => {
  await expect(createTicketOnBehalf(tech.db, { reporterId: reporter.id, channel: 'email' }, ticketInput(categoryId))).rejects.toBeInstanceOf(ForbiddenError);
  const gone = await newUser('reporter');
  const off = await service.from('profiles').update({ is_active: false }).eq('id', gone.id);
  if (off.error) throw off.error;
  await expect(createTicketOnBehalf(admin.db, { reporterId: gone.id, channel: 'email' }, ticketInput(categoryId))).rejects.toBeInstanceOf(ReporterInactiveError);
});
