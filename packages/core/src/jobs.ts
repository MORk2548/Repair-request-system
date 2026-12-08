const HOUR_MS = 60 * 60 * 1000;

// One row per pg_cron job that records its success in public.job_runs (0045_job_runs.sql). A job whose last success
// is older than maxAgeHours has stopped working: its interval plus slack for a slow or retried run.
export const JOBS = {
  'auto-close-done': { label: 'ปิดงานที่ผู้แจ้งไม่ยืนยันภายใน 7 วัน', maxAgeHours: 2 },
  'purge-closed-photos': { label: 'ลบรูปของใบงานที่ปิดหรือยกเลิกเกิน 30 วัน', maxAgeHours: 26 },
  'pm-reminders': { label: 'อีเมลเตือนงานตรวจเช็ค PM', maxAgeHours: 26 },
  'purge-read-notifications': { label: 'ลบการแจ้งเตือนที่อ่านแล้วเกิน 90 วัน', maxAgeHours: 26 },
} as const satisfies Record<string, { label: string; maxAgeHours: number }>;

export type JobId = keyof typeof JOBS;

export type JobRun = { job: string; lastOkAt: string; lastError: string | null; lastErrorAt: string | null };
export type StaleJob = { job: JobId; label: string; lastOkAt: string | null; lastError: string | null };

export function staleJobs(rows: readonly JobRun[], now: Date): StaleJob[] {
  const byJob = new Map(rows.map((r) => [r.job, r]));
  return (Object.keys(JOBS) as JobId[]).flatMap((job) => {
    const row = byJob.get(job);
    const ok = row && now.getTime() - Date.parse(row.lastOkAt) <= JOBS[job].maxAgeHours * HOUR_MS;
    return ok ? [] : [{ job, label: JOBS[job].label, lastOkAt: row?.lastOkAt ?? null, lastError: row?.lastError ?? null }];
  });
}
