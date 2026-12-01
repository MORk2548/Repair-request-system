import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VersionConflictError, updateTicketDetails, type Category } from '@repair/api';
import { beforeEach, expect, test, vi } from 'vitest';
import { EditTicketForm } from './EditTicketForm';

vi.mock('@repair/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@repair/api')>()),
  updateTicketDetails: vi.fn(),
}));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));
const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const categories: Category[] = [
  { id: 1, name: 'เครื่องปรับอากาศ', sortOrder: 1, isActive: true, color: '#3366ff' },
  { id: 2, name: 'คอมพิวเตอร์', sortOrder: 2, isActive: true, color: '#33aa66' },
];
const ticket = {
  id: 't-1',
  version: 3,
  title: 'แอร์ไม่เย็น',
  description: 'มีน้ำหยด',
  categoryId: 1,
  categoryName: 'เครื่องปรับอากาศ',
  priority: 'normal' as const,
  location: 'อาคาร A',
};

beforeEach(() => vi.resetAllMocks());

async function open() {
  const user = userEvent.setup();
  render(<EditTicketForm ticket={ticket} categories={categories} />);
  await user.click(screen.getByRole('button', { name: 'แก้ไขรายละเอียด' }));
  return user;
}

test('opens prefilled and saves the changed fields with the current version', async () => {
  vi.mocked(updateTicketDetails).mockResolvedValue({} as never);
  const user = await open();
  expect(screen.getByLabelText('หัวข้อ')).toHaveProperty('value', 'แอร์ไม่เย็น');
  await user.selectOptions(screen.getByLabelText('หมวดหมู่'), 'คอมพิวเตอร์');
  await user.selectOptions(screen.getByLabelText('ความเร่งด่วน'), 'ด่วน');
  await user.click(screen.getByRole('button', { name: 'บันทึกการแก้ไข' }));
  await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  expect(updateTicketDetails).toHaveBeenCalledWith(
    {},
    { ticketId: 't-1', expectedVersion: 3, title: 'แอร์ไม่เย็น', description: 'มีน้ำหยด', categoryId: 2, priority: 'urgent', location: 'อาคาร A' },
  );
});

test('an empty title shows the Thai rule on the field and sends nothing', async () => {
  const user = await open();
  await user.clear(screen.getByLabelText('หัวข้อ'));
  await user.click(screen.getByRole('button', { name: 'บันทึกการแก้ไข' }));
  expect(screen.getByLabelText('หัวข้อ').getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByText(/หัวข้อ/, { selector: '.field-error' })).toBeTruthy();
  expect(updateTicketDetails).not.toHaveBeenCalled();
});

test('a newer version on the server asks the user to reload', async () => {
  vi.mocked(updateTicketDetails).mockRejectedValue(new VersionConflictError('version_conflict'));
  const user = await open();
  await user.click(screen.getByRole('button', { name: 'บันทึกการแก้ไข' }));
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'มีผู้อื่นอัปเดตใบนี้แล้ว กรุณาโหลดหน้าใหม่ก่อนแก้ไข');
});

test('cancel closes the form without saving', async () => {
  const user = await open();
  await user.click(screen.getByRole('button', { name: 'ยกเลิก' }));
  expect(screen.queryByLabelText('หัวข้อ')).toBeNull();
  expect(updateTicketDetails).not.toHaveBeenCalled();
});
