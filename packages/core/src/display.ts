import { formatThaiDate } from './dates.ts';
import type { EquipmentStatus } from './admin.ts';
import type { Role, TicketStatus } from './status.ts';
import { REASON_PROMPTS } from './actions.ts';
import type { Priority, TicketEventAction } from './ticket.ts';

export const STATUS_LABELS: Readonly<Record<TicketStatus, string>> = {
  new: 'ใหม่',
  assigned: 'มอบหมายแล้ว',
  in_progress: 'กำลังดำเนินการ',
  on_hold: 'รออะไหล่',
  done: 'แก้ไขเสร็จ',
  closed: 'ปิดงาน',
  cancelled: 'ยกเลิก',
};

export const PRIORITY_LABELS: Readonly<Record<Priority, string>> = {
  low: 'ต่ำ',
  normal: 'ปกติ',
  urgent: 'ด่วน',
};

export const ROLE_LABELS: Readonly<Record<Role, string>> = {
  reporter: 'ผู้แจ้ง',
  technician: 'ช่าง',
  admin: 'ผู้ดูแลระบบ',
};

export const EQUIPMENT_STATUS_LABELS: Readonly<Record<EquipmentStatus, string>> = {
  active: 'ใช้งาน',
  under_repair: 'กำลังซ่อม',
  defect: 'ชำรุด',
  retired: 'ปลดระวาง',
};

export const EVENT_LABELS: Readonly<Record<TicketEventAction, string>> = {
  created: 'แจ้งซ่อม',
  status: 'เปลี่ยนสถานะ',
  assigned: 'มอบหมายงาน',
  reassigned: 'ส่งต่องาน',
  comment: 'แสดงความคิดเห็น',
  edited: 'แก้ไขรายละเอียด',
  scheduled: 'นัดวันเข้าซ่อม',
};

// update_ticket_details() stores the changed columns, comma separated, as the edited event's detail
const EDITED_FIELD_LABELS: Readonly<Record<string, string>> = {
  title: 'หัวข้อ',
  description: 'รายละเอียด',
  category_id: 'หมวดหมู่',
  priority: 'ความเร่งด่วน',
  location: 'สถานที่',
};

export const editedNote = (detail: string | null): string | null =>
  detail ? `แก้ไข: ${detail.split(',').map((f) => EDITED_FIELD_LABELS[f] ?? f).join(', ')}` : null;

// schedule_ticket() stores the visit day as the scheduled event's detail, none when it was cleared
export const scheduleNote = (detail: string | null): string => (detail ? `วันนัด: ${formatThaiDate(detail)}` : 'ยกเลิกวันนัด');

type EventLike = { action: TicketEventAction; fromStatus?: TicketStatus | null; toStatus: TicketStatus | null };

export const eventLabel = (e: EventLike): string => {
  if (e.action !== 'status' || !e.toStatus) return EVENT_LABELS[e.action];
  return e.fromStatus === 'assigned' && e.toStatus === 'new' ? 'คืนงานเข้าคิว' : STATUS_LABELS[e.toStatus];
};

// the reason a move in REASON_PROMPTS was made with, as the timeline shows it
export const reasonNote = (e: EventLike & { detail: string | null }): string | null => {
  const label = e.action === 'status' && e.fromStatus && e.toStatus ? REASON_PROMPTS[`${e.fromStatus}>${e.toStatus}`] : undefined;
  return label && e.detail ? `${label}: ${e.detail}` : null;
};

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const two = (n: number) => String(n).padStart(2, '0');

// computed by hand, not with Intl: Bangkok is UTC+7 all year, and a phone's JS engine may lack the Buddhist calendar
export function formatThaiDateTime(iso: string): string {
  const d = new Date(new Date(iso).getTime() + BANGKOK_OFFSET_MS);
  return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear() + 543} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

export const formatThaiTime = (iso: string): string => formatThaiDateTime(iso).slice(-5);

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'] as const;

// a yyyy-MM month (as dashboard_summary returns it) as "พ.ย. 2569"
export const thaiMonthLabel = (month: string): string => {
  const [year, m] = month.split('-').map(Number) as [number, number];
  return `${THAI_MONTHS[m - 1]} ${year + 543}`;
};
