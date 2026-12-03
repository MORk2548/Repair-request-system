import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { scheduleTicket } from '@repair/api';
import { beforeEach, expect, test, vi } from 'vitest';
import { ScheduleVisit } from './ScheduleVisit';

vi.mock('@repair/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@repair/api')>()),
  scheduleTicket: vi.fn(),
}));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));
const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => vi.resetAllMocks());

test('saves the picked day with the current version', async () => {
  vi.mocked(scheduleTicket).mockResolvedValue({} as never);
  const user = userEvent.setup();
  render(<ScheduleVisit ticket={{ id: 't-1', version: 4, scheduledOn: null }} />);
  await user.type(screen.getByLabelText('วันนัด'), '2091-01-02');
  await user.click(screen.getByRole('button', { name: 'บันทึกวันนัด' }));
  await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  expect(scheduleTicket).toHaveBeenCalledWith({}, { ticketId: 't-1', expectedVersion: 4, date: '2091-01-02' });
  expect(screen.queryByRole('button', { name: 'ยกเลิกวันนัด' })).toBeNull();
});

test('a past day shows the Thai rule and sends nothing', async () => {
  const user = userEvent.setup();
  render(<ScheduleVisit ticket={{ id: 't-1', version: 4, scheduledOn: null }} />);
  await user.type(screen.getByLabelText('วันนัด'), '2000-01-01');
  await user.click(screen.getByRole('button', { name: 'บันทึกวันนัด' }));
  expect(screen.getByLabelText('วันนัด').getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByText('วันนัดต้องไม่ก่อนวันนี้')).toBeTruthy();
  expect(scheduleTicket).not.toHaveBeenCalled();
});

test('a scheduled ticket can clear its day', async () => {
  vi.mocked(scheduleTicket).mockResolvedValue({} as never);
  const user = userEvent.setup();
  render(<ScheduleVisit ticket={{ id: 't-1', version: 5, scheduledOn: '2091-01-02' }} />);
  expect(screen.getByLabelText('วันนัด')).toHaveProperty('value', '2091-01-02');
  await user.click(screen.getByRole('button', { name: 'ยกเลิกวันนัด' }));
  await waitFor(() => expect(scheduleTicket).toHaveBeenCalledWith({}, { ticketId: 't-1', expectedVersion: 5, date: null }));
});
