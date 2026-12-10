import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { signIn as signInWith } from '@repair/api';
import { beforeEach, expect, test, vi } from 'vitest';
import { LoginForm } from './LoginForm';

const db = vi.hoisted(() => ({}));
vi.mock('@repair/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@repair/api')>()), signIn: vi.fn() }));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => db }));
const signInWithMock = vi.mocked(signInWith);
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => vi.resetAllMocks());

async function signIn(password: string, next?: string) {
  const user = userEvent.setup();
  render(<LoginForm {...(next && { next })} />);
  await user.type(screen.getByLabelText('ชื่อผู้ใช้หรืออีเมล'), 'admin');
  await user.type(screen.getByLabelText('รหัสผ่าน'), password);
  await user.click(screen.getByRole('button', { name: 'เข้าสู่ระบบ' }));
}

test('a failed sign-in shows one message that does not say which field is wrong', async () => {
  signInWithMock.mockResolvedValue(false);
  await signIn('wrong');

  expect((await screen.findByRole('alert')).textContent).toBe('ชื่อผู้ใช้ อีเมล หรือรหัสผ่านไม่ถูกต้อง');
  expect(signInWithMock).toHaveBeenCalledWith(db, 'admin', 'wrong');
  expect(router.replace).not.toHaveBeenCalled();
});

test('a sign-in that cannot reach the server says so', async () => {
  signInWithMock.mockRejectedValue(new TypeError('Failed to fetch'));
  await signIn('helpdesk-dev');

  expect((await screen.findByRole('alert')).textContent).toBe('เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง');
  expect(router.replace).not.toHaveBeenCalled();
});

test('the field takes a username, so the browser does not demand an email', () => {
  render(<LoginForm />);
  const field = screen.getByLabelText('ชื่อผู้ใช้หรืออีเมล');
  expect(field.getAttribute('type')).toBe('text');
  expect(field.getAttribute('autocomplete')).toBe('username');
});

test('a successful sign-in goes to /tickets', async () => {
  signInWithMock.mockResolvedValue(true);
  await signIn('helpdesk-dev');

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/tickets'));
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a successful sign-in returns to the page that asked for it', async () => {
  signInWithMock.mockResolvedValue(true);
  await signIn('helpdesk-dev', '/tickets/new?equipment=7');

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/tickets/new?equipment=7'));
});

test('the eye button shows and hides the password', async () => {
  const user = userEvent.setup();
  render(<LoginForm />);
  const password = screen.getByLabelText('รหัสผ่าน');
  const toggle = screen.getByRole('button', { name: 'แสดงรหัสผ่าน' });
  expect(password.getAttribute('type')).toBe('password');

  await user.click(toggle);
  expect(password.getAttribute('type')).toBe('text');
  expect(toggle.getAttribute('aria-pressed')).toBe('true');

  await user.click(toggle);
  expect(password.getAttribute('type')).toBe('password');
  expect(toggle.getAttribute('aria-pressed')).toBe('false');
});
