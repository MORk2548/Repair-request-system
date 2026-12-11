import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { SideNav, type NavLink } from './SideNav';

const nav = vi.hoisted(() => ({ path: '/', pendingHref: null as string | null }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }));
// the real hook reads the status of the Link it sits in; here the Link's href decides
vi.mock('next/link', async () => {
  const { createContext, useContext } = await import('react');
  const Href = createContext('');
  return {
    default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
      <Href.Provider value={href}>
        <a href={href} {...rest}>
          {children}
        </a>
      </Href.Provider>
    ),
    useLinkStatus: () => ({ pending: useContext(Href) === nav.pendingHref }),
  };
});

const LINKS: NavLink[] = [
  { href: '/tickets/new', label: 'แจ้งซ่อม', icon: 'new' },
  { href: '/tickets', label: 'ใบแจ้งซ่อม', icon: 'tickets' },
  { href: '/notifications', label: 'การแจ้งเตือน', icon: 'bell', badge: 3 },
  { href: '/settings', label: 'ตั้งค่า', icon: 'settings' },
];

const current = () => screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page').map((l) => l.textContent);

test.each([
  ['/tickets', ['ใบแจ้งซ่อม']],
  ['/tickets/5eed0000-0000-0000-0000-000000000001', ['ใบแจ้งซ่อม']],
  ['/tickets/new', ['แจ้งซ่อม']],
  ['/settings', ['ตั้งค่า']],
  ['/ticketsx', []],
])('on %s marks %j as the current page', (path, expected) => {
  nav.path = path;
  render(<SideNav links={LINKS} />);
  expect(current()).toEqual(expected);
});

test('the notifications link shows the unread count and is named for it', () => {
  nav.path = '/';
  render(<SideNav links={LINKS} />);
  expect(screen.getByRole('link', { name: 'การแจ้งเตือน ยังไม่อ่าน 3 รายการ' })).toBeTruthy();
});

test('only the link being opened shows the loading spinner', () => {
  nav.path = '/tickets';
  nav.pendingHref = '/settings';
  const { container } = render(<SideNav links={LINKS} />);
  expect([...container.querySelectorAll('.nav-pending')].map((s) => s.closest('a')?.getAttribute('href'))).toEqual(['/settings']);
  nav.pendingHref = null;
});

test('no badge and a plain name when nothing is unread', () => {
  render(<SideNav links={[{ href: '/notifications', label: 'การแจ้งเตือน', icon: 'bell', badge: 0 }]} />);
  expect(screen.getByRole('link', { name: 'การแจ้งเตือน' }).textContent).toBe('การแจ้งเตือน');
});
