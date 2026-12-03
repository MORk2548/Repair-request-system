import { z } from 'zod';
import { TICKET_STATUSES, type TicketStatus } from './status.ts';
import { TICKET_EVENT_ACTIONS, type TicketEventAction } from './ticket.ts';

// branchOf maps a staff id to their branch; a missing or null branch is the central team, who hear about every branch
export type Staff = { adminIds: string[]; technicianIds: string[]; branchOf?: Readonly<Record<string, number | null>> };
export type TicketPeople = { reporterId: string; assigneeId: string | null; branchId?: number | null };
export type NotifyMessage = { title: string; body: string };

// what an event tells people about: a move to a status, a ticket back in the queue, a new comment or a visit day
export type NotifyKind = TicketStatus | 'released' | 'comment' | 'scheduled';

export const notifyKind = (action: TicketEventAction, toStatus: TicketStatus | null): NotifyKind | null => {
  if (action === 'comment' || action === 'scheduled') return action;
  // a status move to new can only be a technician or admin returning the ticket; a created event is a new ticket
  return action === 'status' && toStatus === 'new' ? 'released' : toStatus;
};

// the assignee is on in_progress so a reporter's reopen (done -> in_progress) reaches the technician
const inBranch = (t: TicketPeople, s: Staff) => (id: string) => {
  const b = s.branchOf?.[id] ?? null;
  return t.branchId == null || b === null || b === t.branchId;
};

const RECIPIENTS: Readonly<Record<NotifyKind, (t: TicketPeople, s: Staff) => (string | null)[]>> = {
  // the reporter is the actor of their own ticket and drops out; a ticket an admin opened for them reaches them
  new: (t, s) => [...[...s.adminIds, ...s.technicianIds].filter(inBranch(t, s)), t.reporterId],
  assigned: (t) => [t.assigneeId, t.reporterId],
  in_progress: (t) => [t.reporterId, t.assigneeId],
  on_hold: (t, s) => [t.reporterId, t.assigneeId, ...s.adminIds],
  done: (t, s) => [t.reporterId, ...s.adminIds],
  closed: (t, s) => [t.assigneeId, ...s.adminIds],
  cancelled: (t, s) => [t.reporterId, t.assigneeId, ...s.adminIds],
  // transition_ticket() writes this event before clearing the assignee, so assigneeId is the technician who held the ticket
  released: (t, s) => [...[...s.adminIds, ...s.technicianIds].filter(inBranch(t, s)), t.reporterId, t.assigneeId],
  // until a technician holds the ticket, admins answer the reporter
  comment: (t, s) => [t.reporterId, ...(t.assigneeId ? [t.assigneeId] : s.adminIds)],
  scheduled: (t) => [t.reporterId, t.assigneeId],
};

export const recipientsFor = (
  e: { kind: NotifyKind; actorId: string | null },
  t: TicketPeople,
  staff: Staff,
): string[] =>
  [...new Set(RECIPIENTS[e.kind](t, staff))].filter((id): id is string => id !== null && id !== e.actorId);

const MESSAGES: Readonly<Record<NotifyKind, NotifyMessage>> = {
  new: { title: 'ใบแจ้งซ่อมใหม่', body: 'มีใบแจ้งซ่อมใหม่รอรับงาน' },
  assigned: { title: 'มอบหมายงาน', body: 'ใบแจ้งซ่อมได้รับการมอบหมายช่างแล้ว' },
  in_progress: { title: 'เริ่มดำเนินการ', body: 'ใบแจ้งซ่อมอยู่ระหว่างดำเนินการแก้ไข' },
  on_hold: { title: 'รออะไหล่', body: 'ช่างพักงานไว้ระหว่างรออะไหล่หรือสิ่งที่ต้องใช้' },
  done: { title: 'แก้ไขเสร็จ', body: 'ช่างแก้ไขเสร็จแล้ว กรุณาตรวจสอบและปิดงาน' },
  closed: { title: 'ปิดงาน', body: 'ใบแจ้งซ่อมนี้ปิดงานแล้ว' },
  cancelled: { title: 'ยกเลิกใบแจ้ง', body: 'ใบแจ้งซ่อมนี้ถูกยกเลิกแล้ว' },
  comment: { title: 'ความเห็นใหม่', body: 'มีความเห็นใหม่ในใบแจ้งซ่อม' },
  scheduled: { title: 'นัดเข้าซ่อม', body: 'ช่างนัดวันเข้าซ่อมหรือเปลี่ยนวันนัด ดูวันนัดในใบแจ้งซ่อม' },
  released: { title: 'งานกลับเข้าคิว', body: 'ใบแจ้งซ่อมนี้ถูกคืนเข้าคิว รอช่างรับงานใหม่' },
};

// what a reporter reads instead, where it differs from the staff message
const REPORTER_MESSAGES: Readonly<Partial<Record<NotifyKind, NotifyMessage>>> = {
  new: { title: 'เปิดงานแจ้งซ่อมให้คุณแล้ว', body: 'เจ้าหน้าที่เปิดใบแจ้งซ่อมแทนคุณแล้ว ติดตามสถานะได้ในระบบ' },
  released: { title: 'งานกลับเข้าคิว', body: 'ใบแจ้งซ่อมของคุณกลับเข้าคิว รอช่างรับงานใหม่' },
};

export type Audience = 'staff' | 'reporter';

export const messageFor = (kind: NotifyKind, ticketNo: string, audience: Audience = 'staff'): NotifyMessage => {
  const m = (audience === 'reporter' && REPORTER_MESSAGES[kind]) || MESSAGES[kind];
  return { title: `${m.title} ${ticketNo}`, body: m.body };
};

// the body notify_ticket_event() (0007_notify.sql) posts for each ticket_events row
export const ticketEventPayloadSchema = z.object({
  id: z.int(),
  ticket_id: z.guid(),
  actor_id: z.guid().nullable(),
  action: z.enum(TICKET_EVENT_ACTIONS),
  to_status: z.enum(TICKET_STATUSES).nullable(),
  reporter_id: z.guid(),
  assignee_id: z.guid().nullable(),
  // events queued before 0013_branches.sql have no branch_id
  branch_id: z.int().nullable().default(null),
});
export type TicketEventPayload = z.infer<typeof ticketEventPayloadSchema>;
