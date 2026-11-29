import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WrongPasswordError, changeMyPassword } from '@repair/api';
import { beforeEach, expect, test, vi } from 'vitest';
import { ChangePasswordForm } from './ChangePasswordForm';

vi.mock('@repair/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@repair/api')>()), changeMyPassword: vi.fn() }));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));

beforeEach(() => vi.resetAllMocks());

async function fill(current: string, password: string, confirm = password) {
  const u = userEvent.setup();
  render(<ChangePasswordForm email="me@test.local" />);
  await u.type(screen.getByLabelText('รหัสผ่านเดิม'), current);
  await u.type(screen.getByLabelText('รหัสผ่านใหม่'), password);
  await u.type(screen.getByLabelText('ยืนยันรหัสผ่านใหม่'), confirm);
  await u.click(screen.getByRole('button', { name: 'เปลี่ยนรหัสผ่าน' }));
}

test('a wrong current password is shown on that field', async () => {
  vi.mocked(changeMyPassword).mockRejectedValue(new WrongPasswordError('Invalid login credentials'));
  await fill('old-pass', 'Ward7plum!');
  await waitFor(() => expect(screen.getByLabelText('รหัสผ่านเดิม').getAttribute('aria-invalid')).toBe('true'));
  expect(screen.getByText('รหัสผ่านเดิมไม่ถูกต้อง')).toBeTruthy();
});

test('a weak new password is refused before anything is sent', async () => {
  await fill('old-pass', 'Password1');
  expect(screen.getByText('รหัสผ่านต้องไม่ใช่รหัสผ่านที่เดาง่าย เช่น Password1 หรือ Qwerty123')).toBeTruthy();
  expect(changeMyPassword).not.toHaveBeenCalled();
});

test('a successful change clears the form and says other devices were signed out', async () => {
  vi.mocked(changeMyPassword).mockResolvedValue();
  await fill('old-pass', 'Ward7plum!');
  expect((await screen.findByRole('status')).textContent).toBe('เปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นที่เข้าสู่ระบบบัญชีนี้ไว้ถูกออกจากระบบ');
  expect(changeMyPassword).toHaveBeenCalledWith({}, 'me@test.local', { current: 'old-pass', password: 'Ward7plum!', confirm: 'Ward7plum!' });
  expect((screen.getByLabelText('รหัสผ่านเดิม') as HTMLInputElement).value).toBe('');
});
