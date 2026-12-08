import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import type { NavLink } from './SideNav';
import { Topbar } from './Topbar';

const nav = vi.hoisted(() => ({ path: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useRouter: () => ({}) }));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));

const LINKS: NavLink[] = [
  { href: '/tickets/new', label: 'แจ้งซ่อม', icon: 'new' },
  { href: '/tickets', label: 'ใบแจ้งซ่อม', icon: 'tickets' },
];

test.each([
  ['/tickets/new', 'แจ้งซ่อม'],
  ['/tickets/5eed0000-0000-0000-0000-000000000001', 'ใบแจ้งซ่อม'],
  ['/somewhere', 'ระบบแจ้งซ่อม'],
])('on %s the breadcrumb ends at %s', (path, label) => {
  nav.path = path;
  render(<Topbar links={LINKS} today="29/11/2569" unread={0} />);
  const crumb = screen.getByRole('navigation', { name: 'ตำแหน่งปัจจุบัน' });
  expect(crumb.querySelector('[aria-current="page"]')?.textContent).toBe(label);
});

test('shows today but not the signed-in user, which the sidebar already shows', () => {
  const { container } = render(<Topbar links={LINKS} today="29/11/2569" unread={0} />);
  expect(screen.getByText('วันนี้ 29/11/2569')).toBeTruthy();
  expect(container.querySelectorAll('.topbar-divider')).toHaveLength(1);
});
