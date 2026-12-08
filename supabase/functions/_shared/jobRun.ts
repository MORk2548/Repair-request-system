// public.record_job_run through the service role; no argument is a success, a message is a failure
export type RecordRun = (error?: string) => Promise<void>;

// supabase-js errors are plain objects with a message, not Error instances
export const errorText = (e: unknown): string =>
  e instanceof Error ? e.message : typeof e === 'object' && e !== null && 'message' in e ? String(e.message) : String(e);

// a failed write only loses the health record, never the job's own answer
export async function recordRun(record: RecordRun, error?: string): Promise<void> {
  try {
    await (error === undefined ? record() : record(error));
  } catch (e) {
    console.error('record job run', e);
  }
}
