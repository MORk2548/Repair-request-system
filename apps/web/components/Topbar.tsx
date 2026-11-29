'use client';

import { usePathname } from 'next/navigation';
import { activeLink, type NavLink } from './SideNav';

// today comes from the server so the server and client render the same date
export function Topbar({ links, name, today }: { links: NavLink[]; name: string; today: string }) {
  const page = activeLink(links, usePathname());
  return (
    <header className="topbar">
      <nav className="breadcrumb" aria-label="ตำแหน่งปัจจุบัน">
        <span>ระบบงาน</span>
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <b aria-current="page">{page?.label ?? 'ระบบแจ้งซ่อม'}</b>
      </nav>
      <div className="topbar-right">
        <span className="today-chip">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="4" y="5" width="16" height="15" rx="2" stroke="currentColor" strokeWidth="1.7" />
            <path d="M4 10h16M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          วันนี้ {today}
        </span>
        <span className="topbar-divider" aria-hidden="true" />
        <span className="top-user">
          <span className="top-user-name">{name}</span>
          <span className="top-avatar" aria-hidden="true">
            {Array.from(name)[0]}
          </span>
        </span>
      </div>
    </header>
  );
}
