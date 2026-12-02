import { bangkokToday, formatThaiDate } from './dates.ts';

type Item = { id: number; ticketId: string; createdAt: string; readAt: string | null };

export type NotificationGroup<T extends Item> = { latest: T; count: number; unread: boolean };
export type NotificationSection<T extends Item> = { label: string; groups: NotificationGroup<T>[] };

// groups only what was loaded, so a ticket may show again on the next page; ids grow with time
export function groupNotifications<T extends Item>(items: readonly T[]): NotificationGroup<T>[] {
  const byTicket = new Map<string, NotificationGroup<T>>();
  for (const item of items) {
    const g = byTicket.get(item.ticketId);
    if (!g) byTicket.set(item.ticketId, { latest: item, count: 1, unread: !item.readAt });
    else {
      if (item.id > g.latest.id) g.latest = item;
      g.count += 1;
      g.unread ||= !item.readAt;
    }
  }
  return [...byTicket.values()].sort((a, b) => b.latest.id - a.latest.id);
}

export function notificationSections<T extends Item>(items: readonly T[], now: Date): NotificationSection<T>[] {
  const today = bangkokToday(now);
  const yesterday = bangkokToday(new Date(now.getTime() - 86_400_000));
  const label = (day: string) => (day === today ? 'วันนี้' : day === yesterday ? 'เมื่อวาน' : formatThaiDate(day));
  // keyed and sorted by day: an event delivered late gets a newer id than events after it, so days can interleave
  const byDay = new Map<string, NotificationGroup<T>[]>();
  for (const g of groupNotifications(items)) {
    const day = bangkokToday(new Date(g.latest.createdAt));
    byDay.set(day, [...(byDay.get(day) ?? []), g]);
  }
  return [...byDay.keys()].sort().reverse().map((day) => ({ label: label(day), groups: byDay.get(day)! }));
}
