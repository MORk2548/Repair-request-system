import { expect, test } from 'vitest';
import { addDays, calendarRange, monthGrid, shiftAnchor, weekDays } from '../src/index';

test('monthGrid lays a month out in Sunday-first weeks, crossing the year', () => {
  const g = monthGrid('2026-12-15');
  expect(g[0]).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  expect(g.at(-1)).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  expect(g).toHaveLength(5);
  expect(monthGrid('2026-02-01')).toHaveLength(4);
});

test('weekDays is the Sunday-first week of a day', () => {
  expect(weekDays('2026-11-25')).toEqual(['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28']);
});

test('calendarRange covers what each view shows, never more than 100 days', () => {
  expect(calendarRange('month', '2026-12-15')).toEqual({ from: '2026-11-29', to: '2027-01-02' });
  expect(calendarRange('week', '2026-11-25')).toEqual({ from: '2026-11-22', to: '2026-11-28' });
  expect(calendarRange('list', '2026-11-25')).toEqual({ from: '2026-11-25', to: '2026-12-24' });
});

test('shiftAnchor moves a month, a week or 30 days', () => {
  expect(shiftAnchor('month', '2026-01-31', 1)).toBe('2026-02-01');
  expect(shiftAnchor('month', '2026-01-31', -1)).toBe('2025-12-01');
  expect(shiftAnchor('week', '2026-11-25', -1)).toBe('2026-11-18');
  expect(shiftAnchor('list', '2026-11-25', 1)).toBe('2026-12-25');
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
});
