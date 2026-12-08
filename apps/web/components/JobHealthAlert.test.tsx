import { render, screen } from '@testing-library/react';
import { JOBS, type JobRun } from '@repair/core';
import { expect, test } from 'vitest';
import { JobHealthAlert } from './JobHealthAlert';

const now = new Date('2026-12-08T05:00:00Z');
const fresh: JobRun[] = Object.keys(JOBS).map((job) => ({ job, lastOkAt: '2026-12-08T04:30:00Z', lastError: null, lastErrorAt: null }));

test('shows nothing while every job runs on time', () => {
  const { container } = render(<JobHealthAlert runs={fresh} now={now} />);
  expect(container.textContent).toBe('');
});

test('names each late job with its last success and last error', () => {
  const runs = fresh.map((r) =>
    r.job === 'purge-closed-photos' ? { ...r, lastOkAt: '2026-12-06T19:00:00Z', lastError: 'storage down', lastErrorAt: '2026-12-07T19:00:00Z' } : r,
  );
  render(<JobHealthAlert runs={runs} now={now} />);
  expect(screen.getByRole('heading').textContent).toBe('งานอัตโนมัติไม่ทำงานตามรอบ 1 งาน');
  expect(screen.getByRole('listitem').textContent).toBe(
    `${JOBS['purge-closed-photos'].label}: สำเร็จล่าสุด 07/12/2569 02:00 ข้อผิดพลาดล่าสุด: storage down`,
  );
});

test('a job with no row at all says it has never succeeded', () => {
  render(<JobHealthAlert runs={fresh.filter((r) => r.job !== 'pm-reminders')} now={now} />);
  expect(screen.getByRole('listitem').textContent).toBe(`${JOBS['pm-reminders'].label}: ยังไม่เคยทำงานสำเร็จ`);
});
