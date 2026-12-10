import { countUnread } from '@repair/api';
import { bangkokToday, formatThaiDate, ROLE_LABELS } from '@repair/core';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { NotificationBell } from '../../components/NotificationBell';
import { PushPrompt } from '../../components/PushPrompt';
import { SideNav, type NavLink } from '../../components/SideNav';
import { SidebarMenu } from '../../components/SidebarMenu';
import { SignOutButton } from '../../components/SignOutButton';
import { Toaster } from '../../components/Toast';
import { Topbar } from '../../components/Topbar';
import { getSession } from '../../lib/session';
import { createServerDb } from '../../lib/supabase-server';

const ADMIN_LINKS: NavLink[] = [
  { href: '/admin/users', label: 'ผู้ใช้', icon: 'users' },
  { href: '/admin/lists', label: 'สาขา แผนก และหมวด', icon: 'lists' },
  { href: '/admin/reports', label: 'รายงาน', icon: 'reports' },
];

export default async function SignedInLayout({ children }: { children: ReactNode }) {
  // the count needs no profile, so it runs beside the session lookup; a failed count only hides the badge
  const [{ user, profile, role }, unread] = await Promise.all([
    getSession(),
    createServerDb().then(countUnread).catch(() => 0),
  ]);
  // an invited user who left /set-password early still has to pick a username before using anything
  if (profile && profile.username === null) redirect('/set-password');
  const name = profile?.displayName ?? user.email ?? '';
  const links: NavLink[] = [
    { href: '/dashboard', label: 'ภาพรวม', icon: 'dashboard' },
    { href: '/tickets/new', label: role === 'admin' ? 'เปิดงานแทนผู้แจ้ง' : 'แจ้งซ่อม', icon: 'new' },
    { href: '/tickets', label: role === 'reporter' ? 'ใบแจ้งซ่อมของฉัน' : 'ใบแจ้งซ่อม', icon: 'tickets' },
    { href: '/notifications', label: 'การแจ้งเตือน', icon: 'bell', badge: unread },
    ...(role === 'reporter'
      ? []
      : ([
          { href: '/equipment', label: 'ทะเบียนทรัพย์สิน', icon: 'equipment' },
          { href: '/maintenance', label: 'แผนบำรุงรักษา', icon: 'maintenance' },
          { href: '/calendar', label: 'ปฏิทินงาน', icon: 'calendar' },
        ] satisfies NavLink[])),
    ...(role === 'admin' ? ADMIN_LINKS : []),
    { href: '/account', label: 'บัญชีของฉัน', icon: 'account' },
    { href: '/settings', label: 'ตั้งค่า', icon: 'settings' },
  ];

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        ข้ามไปยังเนื้อหาหลัก
      </a>
      <aside className="sidebar" aria-label="แถบด้านข้าง">
        <Link href="/tickets" className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path
                d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span>
            <span className="brand-name">ระบบแจ้งซ่อม</span>
            <span className="brand-caption">แจ้งและติดตามงานซ่อม</span>
          </span>
        </Link>
        <SidebarMenu unread={unread}>
          <div className="user-chip">
            <span className="avatar" aria-hidden="true">
              {Array.from(name)[0]}
            </span>
            <span className="user-meta">
              <span className="user-name">{name}</span>
              <span className="user-role">{ROLE_LABELS[role]}</span>
            </span>
            <span className="online-dot" aria-hidden="true" />
          </div>
          <div className="nav-label" aria-hidden="true">
            เมนูหลัก
          </div>
          <SideNav links={links} />
          <div className="sidebar-bottom">
            <SignOutButton />
          </div>
        </SidebarMenu>
      </aside>
      <NotificationBell userId={user.id} />
      <Toaster />
      <div className="main-area">
        <Topbar links={links} today={formatThaiDate(bangkokToday(new Date()))} unread={unread} />
        <main id="main" tabIndex={-1}>
          <PushPrompt />
          {children}
        </main>
      </div>
    </div>
  );
}
