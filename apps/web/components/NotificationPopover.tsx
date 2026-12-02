'use client';

import { listNotifications, type Notification } from '@repair/api';
import { bangkokToday, formatThaiDate, formatThaiTime, groupNotifications } from '@repair/core';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createBrowserDb } from '../lib/supabase-browser';
import { NotificationRow, ReadAllButton } from './NotificationList';

const SHOWN = 8;

// the time for today, the date before that: short enough that the ticket number in the title is not cut off
const shortWhen = (iso: string, today: string) => {
  const day = bangkokToday(new Date(iso));
  return day === today ? formatThaiTime(iso) : formatThaiDate(day);
};

// 30 notifications are enough to fill 8 ticket rows on any busy day; the full page pages through the rest
export function NotificationPopover({ unread }: { unread: number }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[] | 'failed' | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);

  // reloads while open when the unread count changes (Realtime refreshes the layout that passes it)
  useEffect(() => {
    if (!open) return;
    let stale = false;
    listNotifications(createBrowserDb(), { limit: 30 }).then(
      (r) => !stale && setItems(r.items),
      () => !stale && setItems('failed'),
    );
    return () => {
      stale = true;
    };
  }, [open, unread]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  return (
    <div className="bell" ref={root}>
      <button
        type="button"
        className="bell-button"
        aria-expanded={open}
        aria-controls="bell-panel"
        aria-label={unread > 0 ? `การแจ้งเตือน ยังไม่อ่าน ${unread} รายการ` : 'การแจ้งเตือน'}
        onClick={() => setOpen((o) => !o)}
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6 9a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21a2 2 0 0 0 4 0"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {unread > 0 && (
          <span className="nav-badge" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div id="bell-panel" className="bell-panel" role="region" aria-label="การแจ้งเตือนล่าสุด">
          <div className="bell-head">
            <strong>การแจ้งเตือน</strong>
            {unread > 0 && <ReadAllButton />}
          </div>
          {items === null ? (
            <p className="bell-note">กำลังโหลด…</p>
          ) : items === 'failed' ? (
            <p className="bell-note">โหลดการแจ้งเตือนไม่สำเร็จ</p>
          ) : items.length === 0 ? (
            <p className="bell-note">ยังไม่มีการแจ้งเตือน</p>
          ) : (
            <ul className="notification-list">
              {groupNotifications(items)
                .slice(0, SHOWN)
                .map((g) => (
                  <li key={g.latest.id}>
                    <NotificationRow group={g} when={shortWhen(g.latest.createdAt, bangkokToday(new Date()))} onOpen={() => setOpen(false)} />
                  </li>
                ))}
            </ul>
          )}
          <Link className="bell-all" href="/notifications">
            {unread > 0 ? `ดูทั้งหมด (${unread} ยังไม่อ่าน)` : 'ดูทั้งหมด'}
          </Link>
        </div>
      )}
    </div>
  );
}
