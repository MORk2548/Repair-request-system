import { beforeAll, expect, test } from 'vitest';
import { addComment, countUnread, createTicket, listNotifications, markNotificationsRead } from '../src/index';
import { newCategory, newUser, service, ticketInput, type TestUser } from './helpers';

let reporter: TestUser, other: TestUser;
let ticketId: string, ticketNo: string;
let eventIds: number[];

beforeAll(async () => {
  [reporter, other] = await Promise.all([newUser('reporter'), newUser('reporter')]);
  const t = await createTicket(reporter.db, ticketInput(await newCategory()));
  ({ id: ticketId, ticketNo } = t);
  // a second event on the same ticket, so there are two notifications to order
  const ev = await service.from('ticket_events').select('id').eq('ticket_id', ticketId);
  const first = ev.data![0]!.id;
  const second = await service.from('ticket_events').insert({ ticket_id: ticketId, actor_id: reporter.id, action: 'status', to_status: 'assigned' }).select('id').single();
  eventIds = [first, second.data!.id];
  const rows = [
    ...eventIds.map((event_id) => ({ user_id: reporter.id, event_id })),
    { user_id: other.id, event_id: first },
  ];
  const res = await service.from('notifications').insert(rows);
  if (res.error) throw res.error;
});

test('lists newest first with the ticket and status joined in', async () => {
  const { items: list } = await listNotifications(reporter.db);
  expect(list.map((n) => n.kind)).toEqual(['assigned', 'new']);
  expect(list[0]).toMatchObject({ ticketId, ticketNo, title: 'แอร์ไม่เย็น', readAt: null });
});

test('a notification whose ticket the caller cannot see is left out of the list and the count', async () => {
  expect(await listNotifications(other.db)).toEqual({ items: [], nextCursor: null });
  expect(await countUnread(other.db)).toBe(0);
});

test('reading lowers the count, and another user is untouched', async () => {
  expect(await countUnread(reporter.db)).toBe(2);
  const [newest] = (await listNotifications(reporter.db)).items;
  await markNotificationsRead(reporter.db, { ids: [newest!.id] });
  expect(await countUnread(reporter.db)).toBe(1);

  await markNotificationsRead(other.db, { ids: (await listNotifications(reporter.db)).items.map((n) => n.id) });
  expect(await countUnread(reporter.db)).toBe(1);

  await markNotificationsRead(reporter.db, { ticketId });
  expect(await countUnread(reporter.db)).toBe(0);
  const read = (await listNotifications(reporter.db)).items.find((n) => n.id === newest!.id);
  expect(read?.readAt).not.toBeNull();
});

test("'all' marks every unread row of the caller", async () => {
  const { error } = await service.from('notifications').update({ read_at: null }).eq('user_id', reporter.id);
  expect(error).toBeNull();
  expect(await countUnread(reporter.db)).toBe(2);
  await markNotificationsRead(reporter.db, 'all');
  expect(await countUnread(reporter.db)).toBe(0);
});

test('a comment makes a ticket event that lists as a comment notification', async () => {
  await addComment(reporter.db, ticketId, 'ยังไม่มีช่างติดต่อมา');
  const ev = await service.from('ticket_events').select('id, actor_id, to_status').eq('ticket_id', ticketId).eq('action', 'comment').single();
  if (ev.error) throw ev.error;
  expect(ev.data).toMatchObject({ actor_id: reporter.id, to_status: null });
  const res = await service.from('notifications').insert({ user_id: reporter.id, event_id: ev.data.id });
  if (res.error) throw res.error;
  expect((await listNotifications(reporter.db)).items[0]).toMatchObject({ kind: 'comment', ticketId });
});

test('pages by id with a cursor, and unreadOnly leaves read rows out', async () => {
  const all = (await listNotifications(reporter.db)).items;
  expect(all.length).toBeGreaterThanOrEqual(3);
  const first = await listNotifications(reporter.db, { limit: 2 });
  expect(first.items.map((n) => n.id)).toEqual(all.slice(0, 2).map((n) => n.id));
  expect(first.nextCursor).toBe(all[1]!.id);
  const second = await listNotifications(reporter.db, { limit: 2, before: first.nextCursor! });
  expect(second.items.map((n) => n.id)).toEqual(all.slice(2, 4).map((n) => n.id));
  expect(second.nextCursor).toBe(all.length > 4 ? all[3]!.id : null);

  await markNotificationsRead(reporter.db, 'all');
  await service.from('notifications').update({ read_at: null }).eq('id', all[1]!.id);
  expect((await listNotifications(reporter.db, { unreadOnly: true })).items.map((n) => n.id)).toEqual([all[1]!.id]);
});
