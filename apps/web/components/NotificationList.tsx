'use client';

import { markNotificationsRead, type Notification } from '@repair/api';
import { formatThaiTime, messageFor, notificationSections, type NotificationGroup } from '@repair/core';
import { useRouter } from 'next/navigation';
import { createBrowserDb } from '../lib/supabase-browser';
import { ActionError, useAction } from './useAction';

// one ticket per row; opening it marks every notification of that ticket read, as the ticket page does
export function NotificationRow({ group, when, onOpen }: { group: NotificationGroup<Notification>; when: string; onOpen?: () => void }) {
  const router = useRouter();
  const n = group.latest;
  const m = messageFor(n.kind, n.ticketNo);

  async function open() {
    // failing to mark it read must not keep the user from the ticket
    if (group.unread) await markNotificationsRead(createBrowserDb(), { ticketId: n.ticketId }).catch(() => {});
    onOpen?.();
    router.push(`/tickets/${n.ticketId}`);
    // the badge lives in the layout, which a soft navigation does not re-render
    router.refresh();
  }

  return (
    <button type="button" className={group.unread ? 'notification notification-unread' : 'notification'} onClick={open}>
      <span className="notification-head">
        <strong>{m.title}</strong>
        {group.unread && <span className="visually-hidden"> (ยังไม่อ่าน)</span>}
        <time className="when" dateTime={n.createdAt}>
          {when}
        </time>
      </span>
      <span className="notification-body">
        {n.title}
        {group.count > 1 && ` · และอีก ${group.count - 1} ความเคลื่อนไหว`}
      </span>
    </button>
  );
}

export function ReadAllButton() {
  const all = useAction();
  return (
    <>
      <button type="button" className="button button-secondary" disabled={all.pending} onClick={() => all.run((db) => markNotificationsRead(db, 'all'))}>
        อ่านทั้งหมด
      </button>
      <ActionError error={all.error} />
    </>
  );
}

// now comes from the server so "วันนี้" and "เมื่อวาน" render the same on both sides
export function NotificationList({ items, now, empty }: { items: Notification[]; now: string; empty: string }) {
  if (items.length === 0) return <p className="panel">{empty}</p>;

  return (
    <section className="panel" aria-label="รายการแจ้งเตือน">
      {items.some((n) => !n.readAt) && (
        <div className="notification-tools">
          <ReadAllButton />
        </div>
      )}
      {notificationSections(items, new Date(now)).map((s) => (
        <div key={s.label} className="notification-day">
          <h2 id={`day-${s.label}`}>{s.label}</h2>
          <ul className="notification-list" aria-labelledby={`day-${s.label}`}>
            {s.groups.map((g) => (
              <li key={g.latest.id}>
                <NotificationRow group={g} when={formatThaiTime(g.latest.createdAt)} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
