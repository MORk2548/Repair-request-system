import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { isConfirmType } from '../lib/confirmLink';
import { ConfirmLinkForm } from './ConfirmLinkForm';

const verifyOtp = vi.fn();
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({ auth: { verifyOtp } }) }));
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => vi.resetAllMocks());

test('opening the page uses no token; the click does, then goes to /set-password', async () => {
  verifyOtp.mockResolvedValue({ data: {}, error: null });
  render(<ConfirmLinkForm tokenHash="abc" type="invite" />);
  expect(screen.getByRole('heading').textContent).toBe('ยืนยันคำเชิญ');
  expect(verifyOtp).not.toHaveBeenCalled();

  await userEvent.setup().click(screen.getByRole('button', { name: 'ดำเนินการต่อ' }));

  expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'abc', type: 'invite' });
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/set-password'));
});

test('a used or expired token goes to the sign-in page with the link message', async () => {
  verifyOtp.mockResolvedValue({ data: {}, error: new Error('Token has expired or is invalid') });
  render(<ConfirmLinkForm tokenHash="old" type="recovery" />);
  expect(screen.getByRole('heading').textContent).toBe('ตั้งรหัสผ่านใหม่');

  await userEvent.setup().click(screen.getByRole('button', { name: 'ดำเนินการต่อ' }));

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login?error=link'));
});

test('only invite and recovery links are taken', () => {
  expect(isConfirmType('invite')).toBe(true);
  expect(isConfirmType('recovery')).toBe(true);
  for (const other of ['magiclink', 'email_change', 'signup', '', null, ['invite']]) expect(isConfirmType(other)).toBe(false);
});
