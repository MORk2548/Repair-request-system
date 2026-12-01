import { countUnread, listNotifications, markNotificationsRead, type Notification } from '@repair/api';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import NotificationsScreen from '../app/(tabs)/notifications';
import TabsLayout from '../app/(tabs)/_layout';
import { UnreadProvider, useUnread } from '../lib/unread';
import { Text } from 'react-native';

jest.mock('@repair/api', () => ({ listNotifications: jest.fn(), countUnread: jest.fn(), markNotificationsRead: jest.fn() }));
jest.mock('../lib/supabase', () => ({ db: {} }));
jest.mock('../lib/useProfile', () => ({ useProfile: () => ({ userId: 'me', profile: { id: 'me', displayName: 'ฉัน', role: 'reporter', branchId: null } }) }));
jest.mock('../lib/push', () => ({ signOut: jest.fn() }));
// a plain function, so resetAllMocks keeps its subscription
jest.mock('expo-notifications', () => ({ addNotificationReceivedListener: () => ({ remove: () => {} }) }));
const mockRouter = { push: jest.fn() };
let mockPath = '/tickets';
jest.mock('expo-router', () => {
  const { Text: T } = require('react-native');
  const Tabs = ({ children }: { children: unknown }) => children;
  Tabs.Screen = ({ name, options }: { name: string; options: { tabBarBadge?: number } }) => <T>{`${name}:${options.tabBarBadge ?? '-'}`}</T>;
  return {
    Tabs,
    useRouter: () => mockRouter,
    usePathname: () => mockPath,
    useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
  };
});

const item = (id: number, over: Partial<Notification> = {}): Notification => ({
  id,
  ticketId: `ticket-${id}`,
  ticketNo: `RQ-2611-000${id}`,
  title: 'แอร์ไม่เย็น',
  kind: 'assigned',
  createdAt: '2026-11-10T04:30:00Z',
  readAt: null,
  ...over,
});

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(markNotificationsRead).mockResolvedValue();
});

test('lists each notification with its Thai message and marks the unread ones', async () => {
  jest.mocked(listNotifications).mockResolvedValue([item(2), item(1, { kind: 'comment', readAt: '2026-11-10T05:00:00Z' })]);
  await render(<NotificationsScreen />);
  expect(await screen.findByRole('button', { name: /มอบหมายงาน RQ-2611-0002 ยังไม่อ่าน/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /ความเห็นใหม่ RQ-2611-0001/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /ความเห็นใหม่ RQ-2611-0001 ยังไม่อ่าน/ })).toBeNull();
  expect(screen.getAllByText('10/11/2569 11:30')).toHaveLength(2);
});

test('tapping an unread one marks it read and opens its ticket', async () => {
  jest.mocked(listNotifications).mockResolvedValue([item(2)]);
  const user = userEvent.setup();
  await render(<NotificationsScreen />);
  await user.press(await screen.findByRole('button', { name: /มอบหมายงาน RQ-2611-0002/ }));
  expect(markNotificationsRead).toHaveBeenCalledWith({}, { ids: [2] });
  expect(mockRouter.push).toHaveBeenCalledWith('/tickets/ticket-2');
});

test('a failed mark still opens the ticket', async () => {
  jest.mocked(listNotifications).mockResolvedValue([item(2)]);
  jest.mocked(markNotificationsRead).mockRejectedValue(new Error('offline'));
  const user = userEvent.setup();
  await render(<NotificationsScreen />);
  await user.press(await screen.findByRole('button', { name: /มอบหมายงาน RQ-2611-0002/ }));
  expect(mockRouter.push).toHaveBeenCalledWith('/tickets/ticket-2');
});

test('"อ่านทั้งหมด" marks everything read and reloads; with nothing unread it is gone', async () => {
  jest.mocked(listNotifications).mockResolvedValueOnce([item(2)]).mockResolvedValueOnce([item(2, { readAt: '2026-11-10T06:00:00Z' })]);
  const user = userEvent.setup();
  await render(<NotificationsScreen />);
  await user.press(await screen.findByRole('button', { name: 'อ่านทั้งหมด' }));
  expect(markNotificationsRead).toHaveBeenCalledWith({}, 'all');
  await waitFor(() => expect(screen.queryByRole('button', { name: 'อ่านทั้งหมด' })).toBeNull());
});

test('an empty list says so, and a failed load says to pull to retry', async () => {
  jest.mocked(listNotifications).mockResolvedValueOnce([]);
  const { unmount } = await render(<NotificationsScreen />);
  expect(await screen.findByText('ยังไม่มีการแจ้งเตือน')).toBeTruthy();
  await unmount();
  jest.mocked(listNotifications).mockRejectedValueOnce(new Error('offline'));
  await render(<NotificationsScreen />);
  expect(await screen.findByText('โหลดการแจ้งเตือนไม่สำเร็จ ดึงลงเพื่อลองอีกครั้ง')).toBeTruthy();
});

test('the notifications tab shows the unread count, refreshed when the user moves between screens', async () => {
  jest.mocked(countUnread).mockResolvedValueOnce(3).mockResolvedValueOnce(0);
  const { rerender } = await render(<TabsLayout />);
  expect(await screen.findByText('notifications:3')).toBeTruthy();
  mockPath = '/notifications';
  await rerender(<TabsLayout />);
  expect(await screen.findByText('notifications:-')).toBeTruthy();
  expect(screen.getByText('tickets:-')).toBeTruthy();
});

function Badge() {
  return <Text>{`badge:${useUnread().count}`}</Text>;
}

test('"อ่านทั้งหมด" also clears the tab badge', async () => {
  jest.mocked(countUnread).mockResolvedValueOnce(1).mockResolvedValueOnce(0);
  jest.mocked(listNotifications).mockResolvedValue([item(2)]);
  const user = userEvent.setup();
  await render(
    <UnreadProvider>
      <Badge />
      <NotificationsScreen />
    </UnreadProvider>,
  );
  expect(await screen.findByText('badge:1')).toBeTruthy();
  await user.press(await screen.findByRole('button', { name: 'อ่านทั้งหมด' }));
  expect(await screen.findByText('badge:0')).toBeTruthy();
});
