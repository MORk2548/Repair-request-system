import { z } from 'zod';
import { requiredText } from './ticket.ts';

// Preventive maintenance: a plan checks one piece of equipment every N days, weeks or months from its start date.
// pm_due_dates() in 0020_pm_plans.sql computes the same rounds; pm.db.test.ts keeps the two equal.
export const PM_UNITS = ['day', 'week', 'month'] as const;
export type PmUnit = (typeof PM_UNITS)[number];
export const PM_UNIT_LABELS: Readonly<Record<PmUnit, string>> = { day: 'วัน', week: 'สัปดาห์', month: 'เดือน' };

export type PmSchedule = { startDate: string; unit: PmUnit; every: number };

const DAY_MS = 86_400_000;
const toTime = (d: string) => Date.parse(`${d}T00:00:00Z`);
const toDay = (t: number) => new Date(t).toISOString().slice(0, 10);
const daysInMonth = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();

// round k (0 is the start); a monthly round keeps the start's day, or the month's last day when the month is shorter
export function pmOccurrence({ startDate, unit, every }: PmSchedule, k: number): string {
  if (unit !== 'month') return toDay(toTime(startDate) + k * every * (unit === 'week' ? 7 : 1) * DAY_MS);
  const [y, m, d] = startDate.split('-').map(Number) as [number, number, number];
  const months = m - 1 + k * every;
  const year = y + Math.floor(months / 12);
  const m0 = months % 12;
  return toDay(Date.UTC(year, m0, Math.min(d, daysInMonth(year, m0))));
}

// the rounds from `from` to `to` (yyyy-MM-dd, both included), at most `limit`
export function pmOccurrencesBetween(plan: PmSchedule, from: string, to: string, limit = Infinity): string[] {
  const out: string[] = [];
  const span = plan.unit === 'month' ? 28 * plan.every : (plan.unit === 'week' ? 7 : 1) * plan.every;
  // start a little before `from`; the loop skips any round still before it
  let k = Math.max(0, Math.floor((toTime(from) - toTime(plan.startDate)) / DAY_MS / span) - 1);
  for (;;) {
    const due = pmOccurrence(plan, k);
    if (due > to || out.length >= limit) return out;
    if (due >= from) out.push(due);
    k += 1;
  }
}

export const pmNextDue = (plan: PmSchedule, today: string): string => pmOccurrencesBetween(plan, today, '9999-12-31', 1)[0]!;

export const checkTypeSchema = z.object({
  name: z.string().trim().min(1, 'กรุณากรอกชื่อประเภทการตรวจ').max(100, 'ชื่อประเภทการตรวจยาวได้ไม่เกิน 100 ตัวอักษร'),
  items: z
    .array(z.string().trim().max(200, 'รายการตรวจยาวได้ไม่เกิน 200 ตัวอักษร'))
    .transform((items) => items.filter(Boolean))
    .refine((items) => items.length > 0, 'กรุณาใส่รายการตรวจอย่างน้อย 1 ข้อ')
    .refine((items) => items.length <= 30, 'รายการตรวจได้ไม่เกิน 30 ข้อ'),
  isActive: z.boolean(),
});
export type CheckTypeInput = z.input<typeof checkTypeSchema>;

export const planSchema = z.object({
  equipmentId: z.int('กรุณาเลือกอุปกรณ์').positive('กรุณาเลือกอุปกรณ์'),
  checkTypeId: z.int('กรุณาเลือกประเภทการตรวจ').positive('กรุณาเลือกประเภทการตรวจ'),
  assigneeId: z.guid('กรุณาเลือกผู้รับผิดชอบ'),
  unit: z.enum(PM_UNITS, 'กรุณาเลือกหน่วย'),
  every: z.int('ความถี่ต้องเป็นจำนวนเต็ม 1–365').min(1, 'ความถี่ต้องเป็นจำนวนเต็ม 1–365').max(365, 'ความถี่ต้องเป็นจำนวนเต็ม 1–365'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'กรุณาเลือกวันเริ่ม'),
  note: z
    .string()
    .trim()
    .max(500, 'หมายเหตุยาวได้ไม่เกิน 500 ตัวอักษร')
    .nullable()
    .transform((s) => s || null),
  isActive: z.boolean(),
});
export type PlanInput = z.input<typeof planSchema>;

// record_inspection() in 0021_inspections.sql allows a round this many days before it is due
export const PM_EARLY_DAYS = 7;

export const INSPECTION_ERROR_MESSAGES = {
  invalid_due_date: 'วันที่ไม่ตรงกับรอบของแผน',
  too_early: `บันทึกผลล่วงหน้าได้ไม่เกิน ${PM_EARLY_DAYS} วัน`,
  incomplete_results: 'กรุณาบันทึกผลให้ครบทุกข้อ',
  already_recorded: 'รอบนี้บันทึกผลไปแล้ว',
  plan_inactive: 'แผนนี้ถูกพักไว้ บันทึกผลรอบใหม่ไม่ได้',
} as const;

// the ticket a failed inspection opens; the description is written by the database from the failed items
export const inspectionTicketSchema = z.object({
  title: requiredText('อาการสำหรับใบแจ้งซ่อม', 3, 100),
  categoryId: z.int('กรุณาเลือกหมวดหมู่').positive('กรุณาเลือกหมวดหมู่'),
});
