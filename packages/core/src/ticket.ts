import { z } from 'zod';
import type { TicketStatus } from './status.ts';

export const PRIORITIES = ['low', 'normal', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const requiredText = (label: string, min: number, max: number) => {
  const required = `กรุณากรอก${label}`;
  return z
    .string(required)
    .trim()
    .superRefine((s, ctx) => {
      const n = [...s].length;
      if (n === 0) ctx.addIssue({ code: 'custom', message: required });
      else if (n < min) ctx.addIssue({ code: 'custom', message: `${label}ต้องมีอย่างน้อย ${min} ตัวอักษร` });
      else if (n > max) ctx.addIssue({ code: 'custom', message: `${label}ยาวได้ไม่เกิน ${max} ตัวอักษร` });
    });
};

const categoryRequired = 'กรุณาเลือกหมวดหมู่';

export const createTicketSchema = z.object({
  title: requiredText('หัวข้อ', 3, 100),
  description: requiredText('รายละเอียด', 1, 2000),
  location: requiredText('สถานที่', 1, 100),
  categoryId: z.int(categoryRequired).positive(categoryRequired),
  priority: z.enum(PRIORITIES).default('normal'),
  equipmentId: z.int().positive().nullable().default(null),
  // null takes the reporter's branch (ticket_default_branch in 0013_branches.sql)
  branchId: z.int().positive().nullable().default(null),
  clientRequestId: z.uuid(),
});
export type CreateTicketInput = z.output<typeof createTicketSchema>;

// what update_ticket_details() (0028_edit_ticket.sql) may change after a ticket is filed
export const editTicketSchema = createTicketSchema.pick({ title: true, description: true, location: true, categoryId: true, priority: true });
export type EditTicketInput = z.output<typeof editTicketSchema>;

export const resolutionSchema = requiredText('วิธีแก้ไข', 1, 1000);

export const commentSchema = requiredText('ความคิดเห็น', 1, 1000);

const COST_FORMAT = 'ค่าใช้จ่ายต้องเป็นตัวเลขไม่ติดลบ ทศนิยมไม่เกิน 2 ตำแหน่ง';

// the actual repair cost typed when finishing a ticket; empty means none (numeric(12, 2) in 0015_cost_after_photos.sql)
export const costSchema = z
  .string()
  .transform((s) => s.trim().replace(/,/g, ''))
  .refine((s) => s === '' || /^\d+(\.\d{1,2})?$/.test(s), COST_FORMAT)
  .transform((s) => (s === '' ? null : Number(s)))
  .refine((n) => n === null || n < 10_000_000_000, 'ค่าใช้จ่ายต้องไม่เกิน 9,999,999,999.99 บาท');

// computed by hand like formatThaiDateTime: a phone's JS engine may lack full Intl number data
export const formatBaht = (n: number): string => {
  const [whole, cents] = (Math.round(n * 100) / 100).toFixed(2).split('.') as [string, string];
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents} บาท`;
};

export type Ticket = {
  id: string;
  ticketNo: string;
  title: string;
  description: string;
  categoryId: number;
  equipmentId: number | null;
  branchId: number | null;
  priority: Priority;
  location: string;
  status: TicketStatus;
  reporterId: string;
  assigneeId: string | null;
  resolution: string | null;
  resolvedAt: string | null;
  repairCost: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export const TICKET_EVENT_ACTIONS = ['created', 'status', 'assigned', 'reassigned', 'comment', 'edited'] as const;
export type TicketEventAction = (typeof TICKET_EVENT_ACTIONS)[number];
