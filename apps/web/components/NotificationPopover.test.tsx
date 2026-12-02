import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { listNotifications, markNotificationsRead, type Notification } from '@repair/api';
import { beforeEach, expect, test, vi } from 'vitest';
import { NotificationPopover } from './NotificationPopover';

vi.mock('@repair/api', () => ({ listNotifications: vi.fn(), markNotificationsRead: vi.fn(), AdminError: class extends Error {} }));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));
const router = { push: vi.fn(), refresh: vi.fn() };
const nav = vi.hoisted(() => ({ path: '/tickets' }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => nav.path }));

// ten tickets with one notification each, newest first
const items: Notification[] = Array.from({ length: 10 }, (_, i) => ({
  id: 10 - i,
  ticketId: `t${10 - i}`,
  ticketNo: `RQ-2611-00${String(10 - i).padStart(2, '0')}`,
  title: `ใบที่ ${10 - i}`,
  kind: 'new',
  createdAt: '2026-11-10T05:00:00Z',
  readAt: null,
}));

beforeEach(() => {
  vi.resetAllMocks();
  nav.path = '/tickets';
  vi.mocked(listNotifications).mockResolvedValue({ items, nextCursor: null });
  vi.mocked(markNotificationsRead).mockResolvedValue();
});

const bell = () => screen.getByRole('button', { name: /การแจ้งเตือน/ });

test('the bell names the unread count and shows 99+ past 99', () => {
  const { rerender } = render(<NotificationPopover unread={3} />);
  expect(bell().getAttribute('aria-label')).toBe('การแจ้งเตือน ยังไม่อ่าน 3 รายการ');
  rerender(<NotificationPopover unread={150} />);
  expect(bell().textContent).toContain('99+');
  expect(bell().getAttribute('aria-label')).toBe('การแจ้งเตือน ยังไม่อ่าน 150 รายการ');
});

test('opening loads the latest and shows at most 8 tickets, with a link to the full page', async () => {
  const user = userEvent.setup();
  render(<NotificationPopover unread={10} />);
  expect(bell().getAttribute('aria-expanded')).toBe('false');
  await user.click(bell());
  expect(bell().getAttribute('aria-expanded')).toBe('true');
  await screen.findByText('ใบที่ 10');
  expect(screen.getAllByRole('button', { name: /ใบแจ้งซ่อมใหม่/ })).toHaveLength(8);
  expect(screen.queryByText('ใบที่ 2')).toBeNull();
  expect(screen.getByRole('link', { name: 'ดูทั้งหมด (10 ยังไม่อ่าน)' }).getAttribute('href')).toBe('/notifications');
});

test('Escape and a click outside close it', async () => {
  const user = userEvent.setup();
  render(
    <>
      <NotificationPopover unread={1} />
      <p>outside</p>
    </>,
  );
  await user.click(bell());
  await screen.findByText('ใบที่ 10');
  await user.keyboard('{Escape}');
  expect(bell().getAttribute('aria-expanded')).toBe('false');
  await user.click(bell());
  await user.click(screen.getByText('outside'));
  expect(bell().getAttribute('aria-expanded')).toBe('false');
});

test('clicking a row marks the ticket read, closes the panel and opens the ticket', async () => {
  const user = userEvent.setup();
  render(<NotificationPopover unread={1} />);
  await user.click(bell());
  await user.click(await screen.findByRole('button', { name: /RQ-2611-0010/ }));
  expect(markNotificationsRead).toHaveBeenCalledWith({}, { ticketId: 't10' });
  expect(router.push).toHaveBeenCalledWith('/tickets/t10');
  await waitFor(() => expect(bell().getAttribute('aria-expanded')).toBe('false'));
});

test('a failed load says so', async () => {
  vi.mocked(listNotifications).mockRejectedValue(new Error('offline'));
  const user = userEvent.setup();
  render(<NotificationPopover unread={0} />);
  await user.click(bell());
  expect(await screen.findByText('โหลดการแจ้งเตือนไม่สำเร็จ')).toBeTruthy();
});
