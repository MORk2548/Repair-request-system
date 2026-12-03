import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { SignOutButton } from './SignOutButton';

const signOut = vi.fn().mockResolvedValue({ error: null });
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({ auth: { signOut } }) }));
vi.mock('../lib/webPush', () => ({ disablePush: vi.fn().mockResolvedValue(undefined) }));
const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

test('signing out ends only this browser session, other devices stay signed in', async () => {
  render(<SignOutButton />);
  await userEvent.click(screen.getByRole('button', { name: 'ออกจากระบบ' }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
  expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
});
