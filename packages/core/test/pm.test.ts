import { expect, test } from 'vitest';
import { INSPECTION_ERROR_MESSAGES, PM_UNITS, PM_UNIT_LABELS, checkTypeSchema, inspectionTicketSchema, planSchema, pmNextDue, pmOccurrence, pmOccurrencesBetween } from '../src/index';

test('monthly rounds keep the start day and use the month end when the month is shorter', () => {
  const plan = { startDate: '2026-01-31', unit: 'month' as const, every: 1 };
  expect([0, 1, 2, 3].map((k) => pmOccurrence(plan, k))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  expect(pmOccurrence({ startDate: '2028-01-31', unit: 'month', every: 1 }, 1)).toBe('2028-02-29');
  expect(pmOccurrence({ startDate: '2026-11-15', unit: 'month', every: 3 }, 1)).toBe('2027-02-15');
});

test('day and week rounds step by the interval', () => {
  expect(pmOccurrence({ startDate: '2026-12-30', unit: 'day', every: 3 }, 1)).toBe('2027-01-02');
  expect(pmOccurrence({ startDate: '2026-11-02', unit: 'week', every: 2 }, 2)).toBe('2026-11-30');
});

test('pmOccurrencesBetween lists the rounds inside the range, both ends included, none before the start', () => {
  const plan = { startDate: '2026-11-10', unit: 'week' as const, every: 1 };
  expect(pmOccurrencesBetween(plan, '2026-11-01', '2026-11-24')).toEqual(['2026-11-10', '2026-11-17', '2026-11-24']);
  expect(pmOccurrencesBetween(plan, '2026-11-11', '2026-11-16')).toEqual([]);
  expect(pmOccurrencesBetween({ startDate: '2026-01-31', unit: 'month', every: 1 }, '2026-02-01', '2026-05-31')).toEqual([
    '2026-02-28',
    '2026-03-31',
    '2026-04-30',
    '2026-05-31',
  ]);
  expect(pmOccurrencesBetween(plan, '2026-11-01', '2027-11-01', 2)).toEqual(['2026-11-10', '2026-11-17']);
});

test('pmNextDue is the first round on or after today', () => {
  const plan = { startDate: '2026-11-10', unit: 'day' as const, every: 10 };
  expect(pmNextDue(plan, '2026-11-20')).toBe('2026-11-20');
  expect(pmNextDue(plan, '2026-11-21')).toBe('2026-11-30');
  expect(pmNextDue(plan, '2026-01-01')).toBe('2026-11-10');
});

test('units have Thai labels and the forms check their input in Thai', () => {
  expect(PM_UNITS.map((u) => PM_UNIT_LABELS[u])).toEqual(['วัน', 'สัปดาห์', 'เดือน']);
  const first = (s: { safeParse: (v: unknown) => { error?: { issues: { message: string }[] } } }, v: unknown) => s.safeParse(v).error?.issues[0]?.message;
  expect(first(checkTypeSchema, { name: 'ตรวจคอม', items: [' ', ''], isActive: true })).toBe('กรุณาใส่รายการตรวจอย่างน้อย 1 ข้อ');
  expect(checkTypeSchema.parse({ name: 'ตรวจคอม', items: [' ล้างฝุ่น ', '', 'เช็คพัดลม'], isActive: true }).items).toEqual(['ล้างฝุ่น', 'เช็คพัดลม']);
  const plan = { equipmentId: 1, checkTypeId: 2, assigneeId: '5eed0000-0000-0000-0000-000000000002', unit: 'month', every: 1, startDate: '2026-11-01', note: '', isActive: true };
  expect(planSchema.parse(plan).note).toBeNull();
  expect(first(planSchema, { ...plan, every: 0 })).toBe('ความถี่ต้องเป็นจำนวนเต็ม 1–365');
  expect(first(planSchema, { ...plan, startDate: '' })).toBe('กรุณาเลือกวันเริ่ม');
  expect(first(planSchema, { ...plan, equipmentId: null })).toBe('กรุณาเลือกอุปกรณ์');
});

test('inspection refusals and the ticket of a failed check are explained in Thai', () => {
  expect(INSPECTION_ERROR_MESSAGES.too_early).toBe('บันทึกผลล่วงหน้าได้ไม่เกิน 7 วัน');
  expect(inspectionTicketSchema.safeParse({ title: 'ab', categoryId: 1 }).error?.issues[0]?.message).toBe('อาการสำหรับใบแจ้งซ่อมต้องมีอย่างน้อย 3 ตัวอักษร');
  expect(inspectionTicketSchema.safeParse({ title: 'พัดลมเสีย', categoryId: 0 }).error?.issues[0]?.message).toBe('กรุณาเลือกหมวดหมู่');
});
