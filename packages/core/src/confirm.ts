import { requiredText } from './ticket.ts';

// a done ticket the reporter neither closes nor sends back closes by itself after this many days (0016_auto_close.sql)
export const CONFIRM_DAYS = 7;

export const confirmDeadline = (resolvedAt: string): string => new Date(Date.parse(resolvedAt) + CONFIRM_DAYS * 86_400_000).toISOString();

// auto_close_done_tickets() writes the closed event with no actor and this detail
export const autoCloseNote = (detail: string | null): string | null =>
  detail === 'auto_close' ? `ปิดอัตโนมัติ: ผู้แจ้งไม่ยืนยันผลภายใน ${CONFIRM_DAYS} วัน` : null;

export const reopenReasonSchema = requiredText('อาการที่ยังพบ', 1, 1000);
