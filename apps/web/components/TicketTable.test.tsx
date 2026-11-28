import { render, screen } from '@testing-library/react';
import type { Ticket } from '@repair/core';
import { expect, test } from 'vitest';
import { TicketTable } from './TicketTable';

const ticket = (over: Partial<Ticket>): Ticket =>
  ({ id: 't', ticketNo: 'RQ-2611-0001', title: 'จอดับ', status: 'new', priority: 'normal', createdAt: '2026-11-18T00:00:00Z', ...over }) as Ticket;

test('a new ticket waiting over a day shows the overdue badge; others do not', () => {
  render(
    <TicketTable
      now={new Date('2026-11-20T00:00:00Z')}
      empty={null}
      items={[ticket({ id: 'a', ticketNo: 'RQ-2611-0001' }), ticket({ id: 'b', ticketNo: 'RQ-2611-0002', createdAt: '2026-11-19T12:00:00Z' })]}
    />,
  );
  const rows = screen.getAllByRole('row').slice(1);
  expect(rows[0]!.textContent).toContain('รอรับงานเกิน 1 วัน');
  expect(rows[1]!.textContent).not.toContain('รอรับงานเกิน 1 วัน');
});
