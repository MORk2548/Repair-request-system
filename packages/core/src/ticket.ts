import { z } from 'zod';
import { isoDate } from './dates.ts';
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

// the reason a transition in REASON_PROMPTS (actions.ts) is given with, named by its own field label
export const reasonSchema = (label: string) => requiredText(label, 1, 1000);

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
  // the day the technician plans to visit (yyyy-MM-dd); the calendar shows the ticket on it
  scheduledOn: string | null;
  stageStartedAt: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export const TICKET_EVENT_ACTIONS = ['created', 'status', 'assigned', 'reassigned', 'comment', 'edited', 'scheduled'] as const;
export type TicketEventAction = (typeof TICKET_EVENT_ACTIONS)[number];

// /tickets?q=&from=&to=&category=&branch= query strings; a blank value means no filter
const blank = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const filterId = z.preprocess(blank, z.coerce.number({ error: 'ตัวกรองไม่ถูกต้อง' }).int({ error: 'ตัวกรองไม่ถูกต้อง' }).positive({ error: 'ตัวกรองไม่ถูกต้อง' }).max(2_147_483_647, { error: 'ตัวกรองไม่ถูกต้อง' }).optional());

export const ticketSearchSchema = z
  .object({
    q: z.preprocess(blank, z.string().trim().max(100, 'คำค้นยาวได้ไม่เกิน 100 ตัวอักษร').optional()),
    from: z.preprocess(blank, isoDate.optional()),
    to: z.preprocess(blank, isoDate.optional()),
    categoryId: filterId,
    branchId: filterId,
  })
  .refine((s) => !s.from || !s.to || s.from <= s.to, { message: 'วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด', path: ['from'] });
export type TicketSearch = z.output<typeof ticketSearchSchema>;

// schedule_ticket() refuses a day before today (Bangkok) with invalid_date; today comes from core bangkokToday
export const visitDaySchema = (today: string) => isoDate.refine((d) => d >= today, 'วันนัดต้องไม่ก่อนวันนี้');
