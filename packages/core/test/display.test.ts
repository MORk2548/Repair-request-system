import { expect, test } from 'vitest';
import {
  EQUIPMENT_STATUSES,
  scheduleNote,
  thaiMonthLabel,
  EQUIPMENT_STATUS_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  ROLES,
  ROLE_LABELS,
  STATUS_LABELS,
  TICKET_STATUSES,
  editedNote,
  reasonNote,
  eventLabel,
  formatThaiDateTime,
} from '../src/index';

test('every status and priority has a Thai label', () => {
  expect(TICKET_STATUSES.map((s) => STATUS_LABELS[s])).toEqual(['ใหม่', 'มอบหมายแล้ว', 'กำลังดำเนินการ', 'รออะไหล่', 'แก้ไขเสร็จ', 'ปิดงาน', 'ยกเลิก']);
  expect(PRIORITIES.map((p) => PRIORITY_LABELS[p])).toEqual(['ต่ำ', 'ปกติ', 'ด่วน']);
});

test('every role and equipment status has a Thai label', () => {
  expect(ROLES.map((r) => ROLE_LABELS[r])).toEqual(['ผู้แจ้ง', 'ช่าง', 'ผู้ดูแลระบบ']);
  expect(EQUIPMENT_STATUSES.map((s) => EQUIPMENT_STATUS_LABELS[s])).toEqual(['ใช้งาน', 'กำลังซ่อม', 'ชำรุด', 'ปลดระวาง']);
});

test('formatThaiDateTime shows Bangkok time with a Buddhist-era year', () => {
  expect(formatThaiDateTime('2026-11-30T17:30:00Z')).toBe('01/12/2569 00:30');
  expect(formatThaiDateTime('2027-01-05T02:04:00+00:00')).toBe('05/01/2570 09:04');
});

test('eventLabel names timeline events, using the status label for a status change', () => {
  expect(eventLabel({ action: 'created', toStatus: 'new' })).toBe('แจ้งซ่อม');
  expect(eventLabel({ action: 'assigned', toStatus: 'assigned' })).toBe('มอบหมายงาน');
  expect(eventLabel({ action: 'reassigned', toStatus: 'assigned' })).toBe('ส่งต่องาน');
  expect(eventLabel({ action: 'comment', toStatus: null })).toBe('แสดงความคิดเห็น');
  expect(eventLabel({ action: 'status', toStatus: 'done' })).toBe('แก้ไขเสร็จ');
});

test('thaiMonthLabel shows a yyyy-MM month in Thai with the Buddhist year', () => {
  expect(thaiMonthLabel('2026-11')).toBe('พ.ย. 2569');
  expect(thaiMonthLabel('2027-01')).toBe('ม.ค. 2570');
});

test('an edited event is labelled, and its detail names the changed fields in Thai', () => {
  expect(eventLabel({ action: 'edited', toStatus: null })).toBe('แก้ไขรายละเอียด');
  expect(editedNote('title,category_id')).toBe('แก้ไข: หัวข้อ, หมวดหมู่');
  expect(editedNote('priority,location,description')).toBe('แก้ไข: ความเร่งด่วน, สถานที่, รายละเอียด');
  expect(editedNote(null)).toBeNull();
});

test('on hold reads as waiting for parts, and a return to the queue has its own label', () => {
  expect(STATUS_LABELS.on_hold).toBe('รออะไหล่');
  expect(eventLabel({ action: 'status', fromStatus: 'assigned', toStatus: 'new' })).toBe('คืนงานเข้าคิว');
  expect(eventLabel({ action: 'status', fromStatus: 'in_progress', toStatus: 'on_hold' })).toBe('รออะไหล่');
});

test('reasonNote labels the reason a transition was given with, and ignores other events', () => {
  const e = (fromStatus: 'done' | 'in_progress' | 'assigned', toStatus: 'in_progress' | 'on_hold' | 'new' | 'done', detail: string | null) => ({ action: 'status' as const, fromStatus, toStatus, detail });
  expect(reasonNote(e('done', 'in_progress', 'ยังมีน้ำหยด'))).toBe('อาการที่ยังพบ: ยังมีน้ำหยด');
  expect(reasonNote(e('in_progress', 'on_hold', 'คอมเพรสเซอร์'))).toBe('สิ่งที่รอ เช่น อะไหล่: คอมเพรสเซอร์');
  expect(reasonNote(e('assigned', 'new', 'ต้องใช้ช่างไฟฟ้า'))).toBe('เหตุผลที่คืนงาน: ต้องใช้ช่างไฟฟ้า');
  expect(reasonNote(e('in_progress', 'done', 'ล้างแผง'))).toBeNull();
  expect(reasonNote(e('assigned', 'new', null))).toBeNull();
});

test('a scheduled event shows the visit day, or that it was cleared', () => {
  expect(eventLabel({ action: 'scheduled', toStatus: null })).toBe('นัดวันเข้าซ่อม');
  expect(scheduleNote('2026-12-05')).toBe('วันนัด: 05/12/2569');
  expect(scheduleNote(null)).toBe('ยกเลิกวันนัด');
});
