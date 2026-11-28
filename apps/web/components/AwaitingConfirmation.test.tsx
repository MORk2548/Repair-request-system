import { render, screen } from '@testing-library/react';
import type { Ticket } from '@repair/core';
import { expect, test } from 'vitest';
import { AwaitingConfirmation } from './AwaitingConfirmation';

const t = (over: Partial<Ticket>) => ({ id: 'x', ticketNo: 'RQ-2611-0001', title: 'จอดับ', status: 'done', resolvedAt: '2026-11-20T03:00:00Z', ...over }) as Ticket;

test('lists done tickets with the date they close by themselves', () => {
  render(<AwaitingConfirmation items={[t({}), t({ id: 'y', status: 'closed' })]} />);
  expect(screen.getByRole('heading').textContent).toBe('มี 1 ใบรอยืนยันผลการซ่อม');
  expect(screen.getByRole('listitem').textContent).toBe('RQ-2611-0001 จอดับ (ภายใน 27/11/2569 10:00)');
});

test('shows nothing when no ticket waits', () => {
  const { container } = render(<AwaitingConfirmation items={[t({ status: 'closed' })]} />);
  expect(container.textContent).toBe('');
});
