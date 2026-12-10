import { UsernameTakenError, completeProfile } from '@repair/api';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { SetPasswordForm } from './SetPasswordForm';

vi.mock('@repair/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@repair/api')>()), completeProfile: vi.fn() }));

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const auth = vi.hoisted(() => ({ updateUser: vi.fn() }));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({ auth }) }));

beforeEach(() => {
  vi.resetAllMocks();
  auth.updateUser.mockResolvedValue({ error: null });
  vi.mocked(completeProfile).mockResolvedValue(undefined);
});

const fillProfile = (username: string, phone: string) => {
  fireEvent.change(screen.getByLabelText('ชื่อผู้ใช้'), { target: { value: username } });
  fireEvent.change(screen.getByLabelText('เบอร์โทร'), { target: { value: phone } });
};

const fill = (password: string, confirm = password) => {
  fireEvent.change(screen.getByLabelText('รหัสผ่านใหม่'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('ยืนยันรหัสผ่าน'), { target: { value: confirm } });
  fireEvent.click(screen.getByRole('button', { name: 'บันทึกรหัสผ่าน' }));
};

test('the rule list ticks off each rule as the password meets it', () => {
  render(<SetPasswordForm />);
  fireEvent.change(screen.getByLabelText('รหัสผ่านใหม่'), { target: { value: 'mangotree' } });
  const passed = screen.getAllByRole('listitem').filter((li) => li.className === 'rule-ok').map((li) => li.textContent);
  expect(passed).toEqual(['✓ ยาวอย่างน้อย 8 ตัวอักษร (ผ่านแล้ว)', '✓ มีตัวพิมพ์เล็ก (a-z) อย่างน้อย 1 ตัว (ผ่านแล้ว)', '✓ ไม่ใช่รหัสผ่านที่เดาง่าย เช่น Password1 หรือ Qwerty123 (ผ่านแล้ว)']);
});

test('a weak password is refused in Thai before anything is sent', () => {
  render(<SetPasswordForm />);
  fill('Password1');
  expect(screen.getByText('รหัสผ่านต้องไม่ใช่รหัสผ่านที่เดาง่าย เช่น Password1 หรือ Qwerty123')).toBeTruthy();
  expect(screen.getByLabelText('รหัสผ่านใหม่').getAttribute('aria-invalid')).toBe('true');
  expect(auth.updateUser).not.toHaveBeenCalled();
});

test('a strong password is saved', async () => {
  render(<SetPasswordForm />);
  fill('Mango7Tree');
  expect(auth.updateUser).toHaveBeenCalledWith({ password: 'Mango7Tree' });
  await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith('/tickets'));
});

test('each password field has its own show-password button', () => {
  render(<SetPasswordForm />);
  const confirm = screen.getByLabelText('ยืนยันรหัสผ่าน');
  const toggle = screen.getByRole('button', { name: 'แสดงรหัสผ่านยืนยัน' });
  expect(confirm.getAttribute('type')).toBe('password');
  fireEvent.click(toggle);
  expect(confirm.getAttribute('type')).toBe('text');
  expect(toggle.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByLabelText('รหัสผ่านใหม่').getAttribute('type')).toBe('password');
  fireEvent.click(screen.getByRole('button', { name: 'แสดงรหัสผ่านใหม่' }));
  expect(screen.getByLabelText('รหัสผ่านใหม่').getAttribute('type')).toBe('text');
});

test('a user who already has a username is asked only for a password', () => {
  render(<SetPasswordForm />);
  expect(screen.queryByLabelText('ชื่อผู้ใช้')).toBeNull();
  expect(screen.queryByLabelText('เบอร์โทร')).toBeNull();
});

test('an invited user must give a username and a phone, checked in Thai before anything is sent', () => {
  render(<SetPasswordForm needsProfile />);
  fillProfile('สมชาย', '');
  fill('Mango7Tree');
  expect(screen.getByText('ชื่อผู้ใช้ใช้ได้เฉพาะ A-Z a-z 0-9 . _ - ยาว 3–30 ตัว')).toBeTruthy();
  expect(screen.getByText('กรุณากรอกเบอร์โทร')).toBeTruthy();
  expect(screen.getByLabelText('ชื่อผู้ใช้').getAttribute('aria-invalid')).toBe('true');
  expect(completeProfile).not.toHaveBeenCalled();
  expect(auth.updateUser).not.toHaveBeenCalled();
});

test('an invited user saves the username and phone first, then the password', async () => {
  render(<SetPasswordForm needsProfile />);
  fillProfile('Somchai.K', '081-234 5678');
  fill('Mango7Tree');
  await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith('/tickets'));
  expect(completeProfile).toHaveBeenCalledWith(expect.anything(), { username: 'Somchai.K', phone: '081-234 5678' });
  expect(vi.mocked(completeProfile).mock.invocationCallOrder[0]).toBeLessThan(auth.updateUser.mock.invocationCallOrder[0]!);
});

test('a taken username is marked on its field and the password is not set', async () => {
  vi.mocked(completeProfile).mockRejectedValue(new UsernameTakenError('username_taken'));
  render(<SetPasswordForm needsProfile />);
  fillProfile('somchai', '081-234 5678');
  fill('Mango7Tree');
  expect(await screen.findByText('ชื่อผู้ใช้นี้มีคนใช้แล้ว')).toBeTruthy();
  expect(screen.getByLabelText('ชื่อผู้ใช้').getAttribute('aria-invalid')).toBe('true');
  expect(auth.updateUser).not.toHaveBeenCalled();
});
