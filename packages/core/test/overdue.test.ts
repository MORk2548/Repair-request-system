import { expect, test } from 'vitest';
import { compareOpenFirst, openWorkPage, overdueCutoff, overdueLabel, type Ticket } from '../src/index';

const now = new Date('2026-11-20T12:00:00Z');
const t = (over: Partial<Ticket>): Pick<Ticket, 'id' | 'status' | 'priority' | 'createdAt' | 'stageStartedAt'> => ({
  id: 'x',
  status: 'new',
  priority: 'normal',
  createdAt: '2026-11-20T00:00:00Z',
  stageStartedAt: '2026-11-20T00:00:00Z',
  ...over,
});

test('a new ticket waiting more than one day is overdue; exactly one day is not yet', () => {
  expect(overdueLabel(t({ createdAt: '2026-11-19T11:59:59Z' }), now)).toBe('รอรับงานเกิน 1 วัน');
  expect(overdueLabel(t({ createdAt: '2026-11-19T12:00:00Z' }), now)).toBeNull();
});

test('a new ticket counts from its report time, even when it went back to the queue later', () => {
  expect(overdueLabel(t({ createdAt: '2026-11-18T00:00:00Z', stageStartedAt: '2026-11-20T11:00:00Z' }), now)).toBe('รอรับงานเกิน 1 วัน');
});

test('accepted work counts from when it reached its status or technician, not from the report time', () => {
  const old = '2026-10-01T00:00:00Z';
  expect(overdueLabel(t({ status: 'assigned', createdAt: old, stageStartedAt: '2026-11-19T11:59:59Z' }), now)).toBe('รับงานแล้วยังไม่เริ่มเกิน 1 วัน');
  expect(overdueLabel(t({ status: 'assigned', createdAt: old, stageStartedAt: '2026-11-19T12:00:00Z' }), now)).toBeNull();
  expect(overdueLabel(t({ status: 'in_progress', createdAt: old, stageStartedAt: '2026-11-17T11:59:59Z' }), now)).toBe('ซ่อมนานเกิน 3 วัน');
  expect(overdueLabel(t({ status: 'in_progress', createdAt: old, stageStartedAt: '2026-11-18T00:00:00Z' }), now)).toBeNull();
});

test('waiting for parts and finished tickets are never overdue', () => {
  for (const status of ['on_hold', 'done', 'closed', 'cancelled'] as const) {
    expect(overdueLabel(t({ status, createdAt: '2026-10-01T00:00:00Z', stageStartedAt: '2026-10-01T00:00:00Z' }), now)).toBeNull();
  }
});

test('overdueCutoff is the newest created_at that is overdue for a status', () => {
  expect(overdueCutoff('new', now)).toBe('2026-11-19T12:00:00.000Z');
  expect(overdueCutoff('in_progress', now)).toBe('2026-11-17T12:00:00.000Z');
  expect(overdueCutoff('done', now)).toBeNull();
});

test('open tickets come first: overdue, then urgent, then oldest; finished ones last, newest first', () => {
  const rows = [
    t({ id: 'closed-new', status: 'closed', createdAt: '2026-11-20T10:00:00Z' }),
    t({ id: 'closed-old', status: 'cancelled', createdAt: '2026-11-01T10:00:00Z' }),
    t({ id: 'normal-young', createdAt: '2026-11-20T09:00:00Z' }),
    t({ id: 'urgent-young', priority: 'urgent', createdAt: '2026-11-20T11:00:00Z' }),
    t({ id: 'overdue', createdAt: '2026-11-18T00:00:00Z' }),
    t({ id: 'in-progress-old', status: 'in_progress', createdAt: '2026-11-15T00:00:00Z', stageStartedAt: '2026-11-19T00:00:00Z' }),
    t({ id: 'done', status: 'done', createdAt: '2026-11-19T00:00:00Z' }),
  ];
  expect([...rows].sort(compareOpenFirst(now)).map((r) => r.id)).toEqual([
    'overdue',
    'urgent-young',
    'in-progress-old',
    'normal-young',
    'closed-new',
    'done',
    'closed-old',
  ]);
});

test('a ticket on hold is open work and sorts before finished tickets', () => {
  const now = new Date('2026-11-20T00:00:00Z');
  const rows = [
    { status: 'done' as const, priority: 'normal' as const, createdAt: '2026-11-19T00:00:00Z', stageStartedAt: '2026-11-19T00:00:00Z' },
    { status: 'on_hold' as const, priority: 'normal' as const, createdAt: '2026-11-01T00:00:00Z', stageStartedAt: '2026-11-01T00:00:00Z' },
  ];
  expect([...rows].sort(compareOpenFirst(now)).map((r) => r.status)).toEqual(['on_hold', 'done']);
});

test('openWorkPage orders the whole set before cutting pages, so overdue work is never on a later page', () => {
  const rows = Array.from({ length: 45 }, (_, i) => t({ id: `young-${i}`, createdAt: '2026-11-20T11:00:00Z' }));
  rows.push(t({ id: 'overdue', createdAt: '2026-11-01T00:00:00Z' }));
  const first = openWorkPage(rows, now, null);
  expect(first).toMatchObject({ page: 1, pages: 3 });
  expect(first.items).toHaveLength(20);
  expect(first.items[0]!.id).toBe('overdue');
  expect(openWorkPage(rows, now, 3).items).toHaveLength(6);
});

test('openWorkPage turns a page past the end into the last page, and an empty list into one empty page', () => {
  const rows = Array.from({ length: 21 }, (_, i) => t({ id: `r${i}` }));
  expect(openWorkPage(rows, now, 9)).toMatchObject({ page: 2, pages: 2 });
  expect(openWorkPage([], now, 4)).toEqual({ items: [], page: 1, pages: 1 });
});
