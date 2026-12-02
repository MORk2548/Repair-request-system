import { expect, test } from 'vitest';
import { formatThaiTime, groupNotifications, notificationSections } from '../src/index';

const n = (id: number, ticketId: string, createdAt: string, readAt: string | null = null) => ({ id, ticketId, createdAt, readAt });

test('one group per ticket, headed by its newest notification, newest group first', () => {
  const groups = groupNotifications([
    n(5, 'a', '2026-12-02T03:00:00Z'),
    n(4, 'b', '2026-12-02T02:00:00Z', '2026-12-02T02:30:00Z'),
    n(3, 'a', '2026-12-02T01:00:00Z', '2026-12-02T01:30:00Z'),
    n(1, 'a', '2026-12-01T01:00:00Z'),
  ]);
  expect(groups.map((g) => [g.latest.id, g.count, g.unread])).toEqual([
    [5, 3, true],
    [4, 1, false],
  ]);
});

test('a group is unread while any of its notifications is unread, even an older one', () => {
  const [g] = groupNotifications([n(2, 'a', '2026-12-02T03:00:00Z', '2026-12-02T04:00:00Z'), n(1, 'a', '2026-12-02T01:00:00Z')]);
  expect(g).toMatchObject({ count: 2, unread: true });
});

test('the order does not depend on the input order', () =>
  expect(groupNotifications([n(1, 'a', '2026-12-01T00:00:00Z'), n(2, 'b', '2026-12-01T01:00:00Z')]).map((g) => g.latest.id)).toEqual([2, 1]));

test('sections split groups by the Bangkok day of their newest notification', () => {
  const now = new Date('2026-12-02T05:00:00Z'); // 12:00 in Bangkok
  const sections = notificationSections(
    [
      n(4, 'a', '2026-12-01T17:30:00Z'), // 00:30 on the 2nd in Bangkok
      n(3, 'b', '2026-12-01T16:30:00Z'), // 23:30 on the 1st
      n(2, 'c', '2026-11-28T03:00:00Z'),
      n(1, 'd', '2026-11-28T02:00:00Z'),
    ],
    now,
  );
  expect(sections.map((s) => [s.label, s.groups.map((g) => g.latest.id)])).toEqual([
    ['วันนี้', [4]],
    ['เมื่อวาน', [3]],
    ['28/11/2569', [2, 1]],
  ]);
});

test('a late delivery (a newer id on an older event) joins its own day, and days run newest first', () => {
  const now = new Date('2026-12-02T05:00:00Z');
  const sections = notificationSections([n(4, 'd', '2026-12-01T03:00:00Z'), n(3, 'a', '2026-12-02T03:00:00Z'), n(1, 'c', '2026-12-02T01:00:00Z')], now);
  expect(sections.map((s) => [s.label, s.groups.map((g) => g.latest.id)])).toEqual([
    ['วันนี้', [3, 1]],
    ['เมื่อวาน', [4]],
  ]);
});

test('no notifications, no sections', () => expect(notificationSections([], new Date())).toEqual([]));

test('formatThaiTime is the Bangkok clock time', () => expect(formatThaiTime('2026-12-01T17:30:00Z')).toBe('00:30'));
