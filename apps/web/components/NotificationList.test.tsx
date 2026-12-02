import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { markNotificationsRead, type Notification } from '@repair/api';
import { beforeEach, expect, test, vi } from 'vitest';
import { NotificationList } from './NotificationList';

vi.mock('@repair/api', () => ({ markNotificationsRead: vi.fn(), AdminError: class extends Error {} }));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const NOW = '2026-11-10T08:00:00Z'; // 15:00 in Bangkok
const ac = { ticketId: 'ticket-1', ticketNo: 'RQ-2611-0001', title: 'แอร์ไม่เย็น' };
const printer = { ticketId: 'ticket-2', ticketNo: 'RQ-2611-0002', title: 'เครื่องพิมพ์กระดาษติด' };
const items: Notification[] = [
  { id: 4, ...ac, kind: 'comment', createdAt: '2026-11-10T05:00:00Z', readAt: null },
  { id: 3, ...ac, kind: 'assigned', createdAt: '2026-11-10T04:30:00Z', readAt: null },
  { id: 2, ...ac, kind: 'new', createdAt: '2026-11-10T03:00:00Z', readAt: '2026-11-10T03:05:00Z' },
  { id: 1, ...printer, kind: 'done', createdAt: '2026-11-09T03:00:00Z', readAt: '2026-11-09T04:00:00Z' },
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(markNotificationsRead).mockResolvedValue();
});

const setup = (list = items) => {
  const user = userEvent.setup();
  render(<NotificationList items={list} now={NOW} empty="ยังไม่มีการแจ้งเตือน" />);
  return user;
};

test('one row per ticket under day headings, headed by its newest notification', () => {
  setup();
  const today = screen.getByRole('list', { name: 'วันนี้' });
  const row = within(today).getByRole('button');
  expect(row.textContent).toContain('ความเห็นใหม่ RQ-2611-0001');
  expect(row.textContent).toContain('แอร์ไม่เย็น');
  expect(row.textContent).toContain('และอีก 2 ความเคลื่อนไหว');
  expect(row.textContent).toContain('12:00');
  expect(row.textContent).toContain('ยังไม่อ่าน');

  const older = within(screen.getByRole('list', { name: 'เมื่อวาน' })).getByRole('button');
  expect(older.textContent).toContain('RQ-2611-0002');
  expect(older.textContent).not.toContain('และอีก');
  expect(older.textContent).not.toContain('ยังไม่อ่าน');
});

test('clicking an unread row marks its ticket read and opens the ticket', async () => {
  const user = setup();
  await user.click(screen.getByRole('button', { name: /ความเห็นใหม่ RQ-2611-0001/ }));
  expect(markNotificationsRead).toHaveBeenCalledWith({}, { ticketId: 'ticket-1' });
  expect(router.push).toHaveBeenCalledWith('/tickets/ticket-1');
});

test('a read row opens without a write, and a failed write still opens the ticket', async () => {
  const user = setup();
  await user.click(screen.getByRole('button', { name: /RQ-2611-0002/ }));
  expect(markNotificationsRead).not.toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledWith('/tickets/ticket-2');

  vi.mocked(markNotificationsRead).mockRejectedValue(new Error('offline'));
  await user.click(screen.getByRole('button', { name: /RQ-2611-0001/ }));
  await waitFor(() => expect(router.push).toHaveBeenCalledTimes(2));
});

test('อ่านทั้งหมด marks everything read and refreshes', async () => {
  const user = setup();
  await user.click(screen.getByRole('button', { name: 'อ่านทั้งหมด' }));
  expect(markNotificationsRead).toHaveBeenCalledWith({}, 'all');
  await waitFor(() => expect(router.refresh).toHaveBeenCalled());
});

test('no อ่านทั้งหมด button when everything is read, and an empty list shows the given message', () => {
  const { unmount } = render(<NotificationList items={[items[3]!]} now={NOW} empty="x" />);
  expect(screen.queryByRole('button', { name: 'อ่านทั้งหมด' })).toBeNull();
  unmount();
  render(<NotificationList items={[]} now={NOW} empty="ไม่มีการแจ้งเตือนที่ยังไม่อ่าน" />);
  expect(screen.getByText('ไม่มีการแจ้งเตือนที่ยังไม่อ่าน')).toBeTruthy();
});
