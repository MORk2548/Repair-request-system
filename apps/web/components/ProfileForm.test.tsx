import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { updateMyProfile } from '@repair/api';
import { beforeEach, expect, test, vi } from 'vitest';
import { ProfileForm } from './ProfileForm';

vi.mock('@repair/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@repair/api')>()), updateMyProfile: vi.fn() }));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));
const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => vi.resetAllMocks());

const setup = () => {
  const user = userEvent.setup();
  render(<ProfileForm userId="u-1" displayName="สมชาย" phone={null} />);
  return user;
};

test('saves the name and phone for the signed-in user and refreshes the page', async () => {
  vi.mocked(updateMyProfile).mockResolvedValue();
  const user = setup();
  await user.type(screen.getByLabelText('เบอร์โทร (ไม่บังคับ)'), '081-234 5678');
  await user.click(screen.getByRole('button', { name: 'บันทึกข้อมูลติดต่อ' }));
  await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  expect(updateMyProfile).toHaveBeenCalledWith({}, 'u-1', { displayName: 'สมชาย', phone: '081-234 5678' });
});

test('a phone with letters shows the Thai rule on the field and sends nothing', async () => {
  const user = setup();
  await user.type(screen.getByLabelText('เบอร์โทร (ไม่บังคับ)'), 'โทรหาฉัน');
  await user.click(screen.getByRole('button', { name: 'บันทึกข้อมูลติดต่อ' }));
  expect(screen.getByLabelText('เบอร์โทร (ไม่บังคับ)').getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByText('เบอร์โทรใช้ได้เฉพาะตัวเลข เว้นวรรค ขีด วงเล็บ หรือ + ยาว 9–20 ตัว')).toBeTruthy();
  expect(updateMyProfile).not.toHaveBeenCalled();
});

test('a failed save says so and keeps what was typed', async () => {
  vi.mocked(updateMyProfile).mockRejectedValue(new Error('network'));
  const user = setup();
  await user.clear(screen.getByLabelText('ชื่อที่แสดง'));
  await user.type(screen.getByLabelText('ชื่อที่แสดง'), 'สมชาย ใจดี');
  await user.click(screen.getByRole('button', { name: 'บันทึกข้อมูลติดต่อ' }));
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง');
  expect(screen.getByLabelText('ชื่อที่แสดง')).toHaveProperty('value', 'สมชาย ใจดี');
});
