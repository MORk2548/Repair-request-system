import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InspectionError, recordInspection } from '@repair/api';
import { beforeEach, expect, test, vi } from 'vitest';
import { InspectionForm } from './InspectionForm';

vi.mock('@repair/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@repair/api')>()), recordInspection: vi.fn() }));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => vi.resetAllMocks());

const categories = [{ id: 4, name: 'คอมพิวเตอร์', sortOrder: 0, isActive: true, color: '#2563EB' }];
const setup = () => {
  const u = userEvent.setup();
  render(<InspectionForm planId={1} dueDate="2026-11-30" items={['ล้างฝุ่น', 'เช็คพัดลม']} categories={categories} />);
  return u;
};
const mark = async (u: ReturnType<typeof userEvent.setup>, item: string, label: 'ผ่าน' | 'ไม่ผ่าน') =>
  u.click(within(screen.getByRole('radiogroup', { name: item })).getByRole('radio', { name: label }));

test('every item needs a result before anything is sent', async () => {
  const u = setup();
  await mark(u, 'ล้างฝุ่น', 'ผ่าน');
  await u.click(screen.getByRole('button', { name: 'บันทึกผลตรวจ' }));
  expect(screen.getByText('กรุณาบันทึกผลให้ครบทุกข้อ')).toBeTruthy();
  expect(recordInspection).not.toHaveBeenCalled();
});

test('a failed item opens a ticket with the given symptom and category', async () => {
  vi.mocked(recordInspection).mockResolvedValue({ result: 'fail', ticketId: 't-9', ticketNo: 'RQ-2611-0009' });
  const u = setup();
  await mark(u, 'ล้างฝุ่น', 'ผ่าน');
  await mark(u, 'เช็คพัดลม', 'ไม่ผ่าน');
  await u.type(screen.getByLabelText('อาการสำหรับใบแจ้งซ่อม'), 'พัดลมเสีย');
  await u.selectOptions(screen.getByLabelText('หมวดหมู่'), 'คอมพิวเตอร์');
  await u.click(screen.getByRole('button', { name: 'บันทึกผลตรวจ' }));
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('เปิดใบแจ้งซ่อม RQ-2611-0009 แล้ว'));
  expect(recordInspection).toHaveBeenCalledWith({}, { planId: 1, dueDate: '2026-11-30', results: [true, false], note: '', ticket: { title: 'พัดลมเสีย', categoryId: 4 } });
});

test('a round recorded meanwhile is explained in Thai', async () => {
  vi.mocked(recordInspection).mockRejectedValue(new InspectionError('already_recorded'));
  const u = setup();
  await mark(u, 'ล้างฝุ่น', 'ผ่าน');
  await mark(u, 'เช็คพัดลม', 'ผ่าน');
  await u.click(screen.getByRole('button', { name: 'บันทึกผลตรวจ' }));
  expect((await screen.findByRole('alert')).textContent).toBe('รอบนี้บันทึกผลไปแล้ว');
});
