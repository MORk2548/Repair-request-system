import { expect, test } from 'vitest';
import { ROLES, TICKET_STATUSES, TRANSITIONS, canEditTicket, canScheduleVisit, ticketActions, visitDaySchema, type Role, type TicketStatus } from '../src/index';

const reporter = { id: 'r1', role: 'reporter' as const };
const tech = { id: 't1', role: 'technician' as const };
const admin = { id: 'a1', role: 'admin' as const };

const ticket = (status: TicketStatus, assigneeId: string | null = null) => ({ status, reporterId: 'r1', assigneeId });
const labels = (status: TicketStatus, user: { id: string; role: Role }, assigneeId: string | null = null) =>
  ticketActions(ticket(status, assigneeId), user).map((a) => a.label);

test('reporter on their own done ticket can close or reopen it', () => {
  expect(ticketActions(ticket('done', 't1'), reporter)).toEqual([
    { kind: 'transition', to: 'closed', label: 'ปิดงาน' },
    { kind: 'transition', to: 'in_progress', label: 'ขอแก้ไขใหม่', needs: 'reason', reasonLabel: 'อาการที่ยังพบ' },
  ]);
});

test("reporter gets nothing on someone else's done ticket", () => {
  expect(labels('done', { id: 'r2', role: 'reporter' }, 't1')).toEqual([]);
});

test('closed and cancelled tickets have no actions for any role', () => {
  for (const status of ['closed', 'cancelled'] as const) {
    for (const role of ROLES) expect(labels(status, { id: role === 'technician' ? 't1' : 'r1', role }, 't1')).toEqual([]);
  }
});

test('technician on a new ticket can only take it', () => {
  expect(ticketActions(ticket('new'), tech)).toEqual([{ kind: 'take', label: 'รับงาน' }]);
});

test('technician who is not the assignee gets nothing on an assigned ticket', () => {
  expect(labels('assigned', tech, 't2')).toEqual([]);
});

test('the assigned technician on an in-progress ticket can finish, pause or hand it over', () => {
  expect(ticketActions(ticket('in_progress', 't1'), tech)).toEqual([
    { kind: 'transition', to: 'done', label: 'เสร็จงาน', needs: 'resolution' },
    { kind: 'transition', to: 'on_hold', label: 'พักงาน (รออะไหล่)', needs: 'reason', reasonLabel: 'สิ่งที่รอ เช่น อะไหล่' },
    { kind: 'reassign', label: 'ส่งต่อช่างคนอื่น' },
  ]);
});

test('admin on a new ticket can assign a technician or cancel', () => {
  expect(ticketActions(ticket('new'), admin)).toEqual([
    { kind: 'transition', to: 'assigned', label: 'มอบหมายช่าง', needs: 'assignee' },
    { kind: 'transition', to: 'cancelled', label: 'ยกเลิกใบแจ้ง' },
  ]);
});

test('admin may hand over any assigned ticket', () => {
  expect(labels('assigned', admin, 't2')).toEqual(['เริ่มงาน', 'ยกเลิกใบแจ้ง', 'คืนงานเข้าคิว', 'ส่งต่อช่างคนอื่น']);
});

test('every transition the table allows has a button label', () => {
  // a technician takes a new ticket through the take action, which has its own label
  for (const t of TRANSITIONS.filter((t) => !(t.role === 'technician' && t.from === 'new'))) {
    const actions = ticketActions({ status: t.from, reporterId: 'u', assigneeId: 'u' }, { id: 'u', role: t.role });
    expect(actions.find((a) => a.kind === 'transition' && a.to === t.to)?.label, `${t.from}>${t.to} ${t.role}`).toBeTruthy();
  }
});

test('an admin edits any ticket that is not closed or cancelled', () => {
  expect(TICKET_STATUSES.filter((st) => canEditTicket(ticket(st), admin))).toEqual(['new', 'assigned', 'in_progress', 'on_hold', 'done']);
});

test('a reporter edits only their own ticket, and only while it is new', () => {
  expect(TICKET_STATUSES.filter((st) => canEditTicket(ticket(st), { id: 'r1', role: 'reporter' }))).toEqual(['new']);
  expect(canEditTicket(ticket('new'), { id: 'r2', role: 'reporter' })).toBe(false);
});

test('a technician never edits ticket details', () => {
  expect(TICKET_STATUSES.some((st) => canEditTicket(ticket(st, 't1'), { id: 't1', role: 'technician' }))).toBe(false);
});

test('the assigned technician pauses work while waiting for parts, with what they wait for, and resumes it', () => {
  expect(ticketActions(ticket('in_progress', 't1'), tech)).toContainEqual({
    kind: 'transition',
    to: 'on_hold',
    label: 'พักงาน (รออะไหล่)',
    needs: 'reason',
    reasonLabel: 'สิ่งที่รอ เช่น อะไหล่',
  });
  expect(labels('on_hold', tech, 't1')).toEqual(['ทำงานต่อ', 'ส่งต่อช่างคนอื่น']);
});

test('the assigned technician returns a ticket they cannot do to the queue, with a reason', () => {
  expect(ticketActions(ticket('assigned', 't1'), tech)).toContainEqual({
    kind: 'transition',
    to: 'new',
    label: 'คืนงานเข้าคิว',
    needs: 'reason',
    reasonLabel: 'เหตุผลที่คืนงาน',
  });
  expect(labels('assigned', tech, 't2')).toEqual([]);
});

test('an admin may cancel a ticket at any open step, including during repair and while on hold', () => {
  for (const status of ['new', 'assigned', 'in_progress', 'on_hold'] as const) expect(labels(status, admin, 't1')).toContain('ยกเลิกใบแจ้ง');
  expect(labels('in_progress', tech, 't1')).not.toContain('ยกเลิกใบแจ้ง');
});

test('the assigned technician or an admin sets the visit day of open work', () => {
  expect(TICKET_STATUSES.filter((st) => canScheduleVisit(ticket(st, 't1'), tech))).toEqual(['assigned', 'in_progress', 'on_hold']);
  expect(TICKET_STATUSES.filter((st) => canScheduleVisit(ticket(st, 't2'), admin))).toEqual(['assigned', 'in_progress', 'on_hold']);
  expect(canScheduleVisit(ticket('assigned', 't2'), tech)).toBe(false);
  expect(canScheduleVisit(ticket('assigned', 't1'), reporter)).toBe(false);
});

test('a visit day cannot be before today', () => {
  expect(visitDaySchema('2026-12-03').safeParse('2026-12-03').success).toBe(true);
  expect(visitDaySchema('2026-12-03').safeParse('2026-12-02').error?.issues[0]?.message).toBe('วันนัดต้องไม่ก่อนวันนี้');
  expect(visitDaySchema('2026-12-03').safeParse('2026-02-30').success).toBe(false);
});
