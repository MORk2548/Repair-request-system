import { expect, test } from 'vitest';
import { JOBS, staleJobs, type JobRun } from '../src/index';

const now = new Date('2026-12-08T12:00:00Z');
const run = (job: string, lastOkAt: string, lastError: string | null = null): JobRun => ({ job, lastOkAt, lastError, lastErrorAt: lastError ? lastOkAt : null });
const fresh = Object.keys(JOBS).map((job) => run(job, '2026-12-08T11:30:00Z'));

test('every job has a Thai label and an interval', () => {
  for (const j of Object.values(JOBS)) {
    expect(j.label).toMatch(/[ก-๙]/);
    expect(j.maxAgeHours).toBeGreaterThan(0);
  }
});

test('jobs that succeeded within their interval are not stale', () => {
  expect(staleJobs(fresh, now)).toEqual([]);
});

test('a daily job is stale after 26 hours, the hourly one after 2, with its label and last error', () => {
  const rows = fresh.map((r) =>
    r.job === 'purge-closed-photos' ? run(r.job, '2026-12-07T09:59:59Z', 'boom') : r.job === 'auto-close-done' ? run(r.job, '2026-12-08T09:59:59Z') : r,
  );
  expect(staleJobs(rows, now)).toEqual([
    { job: 'auto-close-done', label: JOBS['auto-close-done'].label, lastOkAt: '2026-12-08T09:59:59Z', lastError: null },
    { job: 'purge-closed-photos', label: JOBS['purge-closed-photos'].label, lastOkAt: '2026-12-07T09:59:59Z', lastError: 'boom' },
  ]);
});

test('exactly at the interval is not yet stale', () => {
  const rows = fresh.map((r) => (r.job === 'pm-reminders' ? run(r.job, '2026-12-07T10:00:00Z') : r));
  expect(staleJobs(rows, now)).toEqual([]);
});

test('a job the database does not know about is ignored, and a known job with no row is stale', () => {
  const rows = [...fresh.filter((r) => r.job !== 'pm-reminders'), run('retired-job', '2020-01-01T00:00:00Z')];
  expect(staleJobs(rows, now)).toEqual([{ job: 'pm-reminders', label: JOBS['pm-reminders'].label, lastOkAt: null, lastError: null }]);
});
