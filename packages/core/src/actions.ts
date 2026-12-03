import { canReassign, nextStatuses, type Role, type TicketStatus } from './status.ts';
import type { Ticket } from './ticket.ts';

export type TicketAction =
  | { kind: 'transition'; to: TicketStatus; label: string; needs?: 'assignee' | 'resolution' }
  | { kind: 'transition'; to: TicketStatus; label: string; needs: 'reason'; reasonLabel: string }
  | { kind: 'take'; label: 'รับงาน' }
  | { kind: 'reassign'; label: 'ส่งต่อช่างคนอื่น' };

type Move = `${TicketStatus}>${TicketStatus}`;

// the moves that need a reason and the Thai label of its field; transition_ticket() (0032_hold_release_cancel.sql)
// refuses them without one and keeps it as the event detail, which reasonNote() shows on the timeline
export const REASON_PROMPTS: Readonly<Partial<Record<Move, string>>> = {
  'done>in_progress': 'อาการที่ยังพบ',
  'in_progress>on_hold': 'สิ่งที่รอ เช่น อะไหล่',
  'assigned>new': 'เหตุผลที่คืนงาน',
};

const TRANSITION_BUTTONS: Partial<Record<Move, { label: string; needs?: 'assignee' | 'resolution' }>> = {
  'new>assigned': { label: 'มอบหมายช่าง', needs: 'assignee' },
  'new>cancelled': { label: 'ยกเลิกใบแจ้ง' },
  'assigned>in_progress': { label: 'เริ่มงาน' },
  'assigned>cancelled': { label: 'ยกเลิกใบแจ้ง' },
  'assigned>new': { label: 'คืนงานเข้าคิว' },
  'in_progress>done': { label: 'เสร็จงาน', needs: 'resolution' },
  'in_progress>on_hold': { label: 'พักงาน (รออะไหล่)' },
  'in_progress>cancelled': { label: 'ยกเลิกใบแจ้ง' },
  'on_hold>in_progress': { label: 'ทำงานต่อ' },
  'on_hold>cancelled': { label: 'ยกเลิกใบแจ้ง' },
  'done>closed': { label: 'ปิดงาน' },
  'done>in_progress': { label: 'ขอแก้ไขใหม่' },
};

// mirrors the ownership checks in transition_ticket() and reassign_ticket(); the database still decides
export function ticketActions(
  ticket: Pick<Ticket, 'status' | 'reporterId' | 'assigneeId'>,
  user: { id: string; role: Role },
): TicketAction[] {
  const { status } = ticket;
  const next = nextStatuses(status, user.role);
  if (user.role === 'reporter' && ticket.reporterId !== user.id) return [];
  if (user.role === 'technician' && status === 'new') return next.includes('assigned') ? [{ kind: 'take', label: 'รับงาน' }] : [];
  if (user.role === 'technician' && ticket.assigneeId !== user.id) return [];

  const actions: TicketAction[] = next.map((to): TicketAction => {
    const move: Move = `${status}>${to}`;
    const reasonLabel = REASON_PROMPTS[move];
    const button = TRANSITION_BUTTONS[move]!;
    return reasonLabel ? { kind: 'transition', to, label: button.label, needs: 'reason', reasonLabel } : { kind: 'transition', to, ...button };
  });
  if (canReassign(status, user.role)) actions.push({ kind: 'reassign', label: 'ส่งต่อช่างคนอื่น' });
  return actions;
}

// mirrors update_ticket_details() in 0028_edit_ticket.sql; the database still decides
// mirrors schedule_ticket(): only to hide the panel the database would refuse
export const canScheduleVisit = (ticket: Pick<Ticket, 'status' | 'assigneeId'>, user: { id: string; role: Role }): boolean =>
  ['assigned', 'in_progress', 'on_hold'].includes(ticket.status) &&
  (user.role === 'admin' || (user.role === 'technician' && ticket.assigneeId === user.id));

export const canEditTicket = (ticket: Pick<Ticket, 'status' | 'reporterId'>, user: { id: string; role: Role }): boolean =>
  (user.role === 'admin' && ticket.status !== 'closed' && ticket.status !== 'cancelled') ||
  (user.role === 'reporter' && ticket.reporterId === user.id && ticket.status === 'new');
