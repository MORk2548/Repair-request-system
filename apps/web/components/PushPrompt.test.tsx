import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { PushPrompt } from './PushPrompt';

const push = vi.hoisted(() => ({ readPushState: vi.fn(), enablePush: vi.fn(), disablePush: vi.fn() }));
vi.mock('../lib/webPush', () => push);
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));
const nav = vi.hoisted(() => ({ pathname: '/tickets' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('./Toast', () => ({ toast }));

const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  nav.pathname = '/tickets';
});

test('turns notifications on from the banner, which then goes away', async () => {
  push.readPushState.mockResolvedValue('off');
  push.enablePush.mockResolvedValue('on');
  render(<PushPrompt />);
  fireEvent.click(await screen.findByRole('button', { name: 'เปิดการแจ้งเตือน' }));
  await vi.waitFor(() => expect(screen.queryByRole('region', { name: 'แจ้งเตือนขึ้นหน้าจอ' })).toBeNull());
  expect(toast).toHaveBeenCalledWith('เปิดการแจ้งเตือนบนอุปกรณ์นี้แล้ว');
});

test('a refused permission hides the banner', async () => {
  push.readPushState.mockResolvedValue('off');
  push.enablePush.mockResolvedValue('denied');
  render(<PushPrompt />);
  fireEvent.click(await screen.findByRole('button', { name: 'เปิดการแจ้งเตือน' }));
  await vi.waitFor(() => expect(screen.queryByRole('region')).toBeNull());
});

test('a failure keeps the banner and says so', async () => {
  push.readPushState.mockResolvedValue('off');
  push.enablePush.mockRejectedValue(new Error('x'));
  render(<PushPrompt />);
  fireEvent.click(await screen.findByRole('button', { name: 'เปิดการแจ้งเตือน' }));
  expect((await screen.findByRole('alert')).textContent).toBe('เปิดการแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง');
  expect(screen.getByRole('button', { name: 'เปิดการแจ้งเตือน' })).toBeTruthy();
});

test('ไว้ทีหลัง hides the banner for seven days', async () => {
  push.readPushState.mockResolvedValue('off');
  const { unmount } = render(<PushPrompt />);
  fireEvent.click(await screen.findByRole('button', { name: 'ไว้ทีหลัง' }));
  expect(screen.queryByRole('region')).toBeNull();
  unmount();

  render(<PushPrompt />);
  await Promise.resolve();
  expect(screen.queryByRole('region')).toBeNull();

  localStorage.setItem('push_prompt_dismissed_at', String(Date.now() - 7 * DAY - 1));
  render(<PushPrompt />);
  expect(await screen.findByRole('region', { name: 'แจ้งเตือนขึ้นหน้าจอ' })).toBeTruthy();
});

test('an iPhone outside the Home Screen app is sent to the settings page', async () => {
  push.readPushState.mockResolvedValue('home-screen');
  render(<PushPrompt />);
  expect((await screen.findByRole('link', { name: 'ดูวิธีเปิด' })).getAttribute('href')).toBe('/settings');
  expect(screen.queryByRole('button', { name: 'เปิดการแจ้งเตือน' })).toBeNull();
});

test('nothing shows when notifications are on, unsupported or blocked', async () => {
  for (const state of ['on', 'unsupported', 'denied']) {
    push.readPushState.mockResolvedValue(state);
    const { unmount } = render(<PushPrompt />);
    await vi.waitFor(() => expect(push.readPushState).toHaveBeenCalled());
    await Promise.resolve();
    expect(screen.queryByRole('region')).toBeNull();
    unmount();
  }
});

test('the settings page has its own switch, so no banner there', async () => {
  nav.pathname = '/settings';
  push.readPushState.mockResolvedValue('off');
  render(<PushPrompt />);
  await Promise.resolve();
  expect(screen.queryByRole('region')).toBeNull();
});
