import { expect, test } from 'vitest';
import { messageFor, notifyKind, recipientsFor, ticketEventPayloadSchema, TICKET_STATUSES, type NotifyKind, type TicketPeople } from '../src/index';

const staff = { adminIds: ['a1', 'a2'], technicianIds: ['t1', 't2'] };
const ticket: TicketPeople = { reporterId: 'r1', assigneeId: 't1' };
const to = (kind: NotifyKind, actorId: string | null, t = ticket, s = staff) =>
  recipientsFor({ kind, actorId }, t, s).sort();

test('new ticket notifies all admins and technicians except the actor', () =>
  expect(recipientsFor({ kind: 'new', actorId: 'r1' }, { reporterId: 'r1', assigneeId: null }, { adminIds: ['a1', 'a2'], technicianIds: ['t1'] }).sort()).toEqual(['a1', 'a2', 't1']));

test('assigned notifies technician and reporter', () =>
  expect(recipientsFor({ kind: 'assigned', actorId: 'a1' }, { reporterId: 'r1', assigneeId: 't1' }, { adminIds: ['a1'], technicianIds: ['t1', 't2'] }).sort()).toEqual(['r1', 't1']));

test('technician taking a ticket themself notifies only the reporter', () => expect(to('assigned', 't1')).toEqual(['r1']));

test('reassign by the old technician notifies the new assignee and the reporter', () =>
  expect(to('assigned', 't1', { reporterId: 'r1', assigneeId: 't2' })).toEqual(['r1', 't2']));

test('starting work notifies the reporter', () => expect(to('in_progress', 't1')).toEqual(['r1']));

test('a reporter reopening a done ticket notifies the assignee', () => expect(to('in_progress', 'r1')).toEqual(['t1']));

test('done notifies the reporter and admins', () => expect(to('done', 't1')).toEqual(['a1', 'a2', 'r1']));

test('closed notifies the assignee and admins, and cancelled also the reporter', () => {
  expect(to('closed', 'r1')).toEqual(['a1', 'a2', 't1']);
  expect(to('cancelled', 'a1', { reporterId: 'r1', assigneeId: null })).toEqual(['a2', 'r1']);
});

test('no duplicates when reporter is also admin', () =>
  expect(to('done', 't1', { reporterId: 'a1', assigneeId: 't1' })).toEqual(['a1', 'a2']));

test('actor never notified of own action', () => {
  for (const s of TICKET_STATUSES) expect(to(s, 'a1')).not.toContain('a1');
});

test('a null actor removes nobody and a null assignee is dropped', () => {
  expect(to('closed', null, { reporterId: 'r1', assigneeId: null })).toEqual(['a1', 'a2']);
  expect(to('new', null)).toEqual(['a1', 'a2', 'r1', 't1', 't2']);
});

test('every status has a Thai message that names the ticket', () => {
  for (const s of TICKET_STATUSES) {
    const m = messageFor(s, 'RQ-2611-0001');
    expect(m.title).toContain('RQ-2611-0001');
    expect(m.body.length).toBeGreaterThan(0);
  }
  expect(messageFor('new', 'RQ-2611-0001').title).toBe('ใบแจ้งซ่อมใหม่ RQ-2611-0001');
});

test('the webhook payload parses a ticket_events row and refuses a bad one', () => {
  const row = { id: 7, ticket_id: '5eed0000-0000-0000-0000-000000000001', actor_id: null, action: 'created', to_status: 'new', reporter_id: '5eed0000-0000-0000-0000-000000000005', assignee_id: null };
  expect(ticketEventPayloadSchema.parse(row)).toEqual({ id: 7, ticket_id: row.ticket_id, actor_id: null, action: 'created', to_status: 'new', reporter_id: row.reporter_id, assignee_id: null, branch_id: null });
  expect(ticketEventPayloadSchema.safeParse({ ...row, action: 'lost' }).success).toBe(false);
  expect(ticketEventPayloadSchema.parse({ ...row, action: 'comment', to_status: null }).to_status).toBeNull();
  expect(ticketEventPayloadSchema.safeParse({ ...row, to_status: 'lost' }).success).toBe(false);
  expect(ticketEventPayloadSchema.safeParse({ ...row, ticket_id: 'x' }).success).toBe(false);
});

test('a new ticket of a branch notifies staff of that branch and staff without a branch', () => {
  const s = { adminIds: ['a1', 'a2'], technicianIds: ['t1', 't2', 't3'], branchOf: { a1: 1, a2: null, t1: 1, t2: 2 } };
  expect(recipientsFor({ kind: 'new', actorId: 'r1' }, { reporterId: 'r1', assigneeId: null, branchId: 1 }, s).sort()).toEqual(['a1', 'a2', 't1', 't3']);
});

test('a new ticket without a branch notifies every admin and technician', () => {
  const s = { adminIds: ['a1'], technicianIds: ['t1', 't2'], branchOf: { a1: 1, t1: 2 } };
  expect(recipientsFor({ kind: 'new', actorId: 'r1' }, { reporterId: 'r1', assigneeId: null, branchId: null }, s).sort()).toEqual(['a1', 't1', 't2']);
});

test('branches only narrow new tickets; later statuses still reach every admin', () => {
  const s = { adminIds: ['a1', 'a2'], technicianIds: ['t1'], branchOf: { a1: 1, a2: 2 } };
  expect(recipientsFor({ kind: 'done', actorId: 't1' }, { reporterId: 'r1', assigneeId: 't1', branchId: 1 }, s).sort()).toEqual(['a1', 'a2', 'r1']);
});

test('the payload branch_id is optional and nullable', () => {
  const base = { id: 1, ticket_id: '00000000-0000-0000-0000-000000000001', actor_id: null, action: 'created', to_status: 'new', reporter_id: '00000000-0000-0000-0000-000000000002', assignee_id: null };
  expect(ticketEventPayloadSchema.parse(base).branch_id).toBeNull();
  expect(ticketEventPayloadSchema.parse({ ...base, branch_id: 3 }).branch_id).toBe(3);
});

test('a comment notifies the reporter and the assignee, never its author', () => {
  expect(to('comment', 'r1')).toEqual(['t1']);
  expect(to('comment', 't1')).toEqual(['r1']);
  expect(to('comment', 'a1')).toEqual(['r1', 't1']);
});

test('a comment on a ticket with no technician yet reaches the admins', () =>
  expect(to('comment', 'r1', { reporterId: 'r1', assigneeId: null })).toEqual(['a1', 'a2']));

test('notifyKind is the status of a status event, comment for a comment, and nothing otherwise', () => {
  expect(notifyKind('created', 'new')).toBe('new');
  expect(notifyKind('status', 'done')).toBe('done');
  expect(notifyKind('comment', null)).toBe('comment');
  expect(notifyKind('status', null)).toBeNull();
});

test('a comment message names the ticket and never carries the comment', () =>
  expect(messageFor('comment', 'RQ-2611-0001')).toEqual({ title: 'ความเห็นใหม่ RQ-2611-0001', body: 'มีความเห็นใหม่ในใบแจ้งซ่อม' }));

test('a status event back to new is a return to the queue, not a new ticket', () => {
  expect(notifyKind('created', 'new')).toBe('new');
  expect(notifyKind('status', 'new')).toBe('released');
});

test('a ticket back in the queue reaches staff like a new one and tells its reporter, never the technician who returned it', () => {
  // the event carries the technician who held the ticket; they are the actor when they return it themself
  expect(to('released', 't1')).toEqual(['a1', 'a2', 'r1', 't2']);
  expect(to('released', 'a1')).toEqual(['a2', 'r1', 't1', 't2']);
  expect(messageFor('released', 'RQ-2611-0001')).toEqual({ title: 'งานกลับเข้าคิว RQ-2611-0001', body: 'ใบแจ้งซ่อมนี้ถูกคืนเข้าคิว รอช่างรับงานใหม่' });
  expect(messageFor('released', 'RQ-2611-0001', 'reporter').body).toBe('ใบแจ้งซ่อมของคุณกลับเข้าคิว รอช่างรับงานใหม่');
});

test('a paused repair tells the reporter, the admins and the technician when an admin paused it', () => {
  expect(to('on_hold', 't1')).toEqual(['a1', 'a2', 'r1']);
  expect(to('on_hold', 'a1')).toEqual(['a2', 'r1', 't1']);
  expect(messageFor('on_hold', 'RQ-2611-0001').title).toBe('รออะไหล่ RQ-2611-0001');
});

test('a visit day reaches the reporter and the technician, never who set it', () => {
  expect(notifyKind('scheduled', null)).toBe('scheduled');
  expect(to('scheduled', 't1')).toEqual(['r1']);
  expect(to('scheduled', 'a1')).toEqual(['r1', 't1']);
  expect(messageFor('scheduled', 'RQ-2611-0001').title).toBe('นัดเข้าซ่อม RQ-2611-0001');
});
