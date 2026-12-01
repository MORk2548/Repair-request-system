import { expect, test } from 'vitest';
import { CONFIRM_DAYS, autoCloseNote, confirmDeadline, reasonSchema, ticketActions } from '../src/index';

test('a reporter has 7 days from the finish to confirm', () => {
  expect(CONFIRM_DAYS).toBe(7);
  expect(confirmDeadline('2026-11-20T03:00:00Z')).toBe('2026-11-27T03:00:00.000Z');
});

test('the auto close event reads as a Thai note and other details do not', () => {
  expect(autoCloseNote('auto_close')).toBe('ปิดอัตโนมัติ: ผู้แจ้งไม่ยืนยันผลภายใน 7 วัน');
  expect(autoCloseNote('fixed')).toBeNull();
  expect(autoCloseNote(null)).toBeNull();
});

test('sending a done ticket back needs the symptom that is still there', () => {
  expect(ticketActions({ status: 'done', reporterId: 'r', assigneeId: 't' }, { id: 'r', role: 'reporter' })).toContainEqual({
    kind: 'transition',
    to: 'in_progress',
    label: 'ขอแก้ไขใหม่',
    needs: 'reason',
    reasonLabel: 'อาการที่ยังพบ',
  });
  expect(reasonSchema('อาการที่ยังพบ').safeParse('  ').error?.issues[0]?.message).toBe('กรุณากรอกอาการที่ยังพบ');
});
