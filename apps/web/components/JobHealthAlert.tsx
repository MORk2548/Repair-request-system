import { formatThaiDateTime, staleJobs, type JobRun } from '@repair/core';

// admin dashboard only: a scheduled job that has not succeeded within its interval has stopped working
export function JobHealthAlert({ runs, now }: { runs: JobRun[]; now: Date }) {
  const stale = staleJobs(runs, now);
  if (stale.length === 0) return null;
  return (
    <section className="alert alert-error" role="alert" aria-labelledby="job-health">
      <h2 id="job-health">งานอัตโนมัติไม่ทำงานตามรอบ {stale.length} งาน</h2>
      <ul>
        {stale.map((j) => (
          <li key={j.job}>
            {j.label}: {j.lastOkAt ? `สำเร็จล่าสุด ${formatThaiDateTime(j.lastOkAt)}` : 'ยังไม่เคยทำงานสำเร็จ'}
            {j.lastError && ` ข้อผิดพลาดล่าสุด: ${j.lastError}`}
          </li>
        ))}
      </ul>
    </section>
  );
}
